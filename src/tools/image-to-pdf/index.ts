import { PDFDocument, degrees, type PDFImage } from 'pdf-lib';
import { defineTool, type ToolOpts, type ToolResult } from '../types';
import { readJpegOrientation } from '@/lib/exif';
import { computeLayout } from '@/lib/layout';
import { replaceExt, toFileName, yieldToUi } from '@/lib/files';

/** 브라우저 디코더로 읽어 흰 배경 위에 그린 뒤 JPEG으로 재인코딩 (EXIF 회전 반영, 투명 → 흰색) */
async function rasterizeToJpeg(file: Blob): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(file);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
  return new Uint8Array(await blob.arrayBuffer());
}

/** 확장자가 아니라 파일 내용(매직 바이트)으로 JPG/PNG를 구분해서 PDF에 삽입 */
async function embedImage(pdf: PDFDocument, file: File): Promise<PDFImage> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isJpg = head[0] === 0xff && head[1] === 0xd8;

  if (isPng) {
    try {
      return await pdf.embedPng(new Uint8Array(await file.arrayBuffer()));
    } catch {
      return pdf.embedJpg(await rasterizeToJpeg(file)); // 특수한 PNG는 재인코딩으로 우회
    }
  }
  if (isJpg) {
    const orientation = await readJpegOrientation(file);
    const needsRotation = orientation >= 2 && orientation <= 8;
    return pdf.embedJpg(needsRotation ? await rasterizeToJpeg(file) : new Uint8Array(await file.arrayBuffer()));
  }
  return pdf.embedJpg(await rasterizeToJpeg(file));
}

/** 미리보기와 같은 배치(computeLayout)로 그리고, 사용자가 지정한 회전을 무손실로 적용 */
function addImagePage(pdf: PDFDocument, img: PDFImage, opts: ToolOpts, rotation: number) {
  const L = computeLayout(img.width, img.height, rotation, opts);
  const theta = (-rotation * Math.PI) / 180; // PDF는 반시계가 +, 사용자 회전은 시계 방향
  // drawImage는 (x, y)를 기준으로 회전하므로, 회전 후 이미지 중심이 페이지 중앙에 오도록 기준점을 역산
  const x = L.cx - ((L.w / 2) * Math.cos(theta) - (L.h / 2) * Math.sin(theta));
  const y = L.cy - ((L.w / 2) * Math.sin(theta) + (L.h / 2) * Math.cos(theta));
  pdf.addPage([L.pageW, L.pageH]).drawImage(img, { x, y, width: L.w, height: L.h, rotate: degrees(-rotation) });
}

const pdfBlob = (bytes: Uint8Array) => new Blob([bytes as BlobPart], { type: 'application/pdf' });

export default defineTool({
  id: 'image-to-pdf',
  name: 'JPG → PDF 변환',
  description: 'JPG·PNG 이미지를 하나의 PDF로 합치거나 개별 PDF로 변환합니다. 미리보기에서 회전한 모양 그대로 저장돼요.',
  order: 30,
  ordered: true,
  pagePreview: true,
  runLabel: 'PDF로 변환',
  accept: { exts: ['jpg', 'jpeg', 'png'], mimes: ['image/jpeg', 'image/png'] },
  options: [
    {
      id: 'outputMode',
      label: '변환 방식',
      type: 'select',
      default: 'merge',
      choices: [
        { value: 'merge', label: '하나의 PDF로 합치기' },
        { value: 'separate', label: '이미지마다 개별 PDF (원래 이름 유지)' },
      ],
    },
    {
      id: 'fileName',
      label: '합친 PDF 파일명',
      type: 'text',
      default: '',
      placeholder: '비우면 images-날짜',
      visibleWhen: (o) => o.outputMode === 'merge',
    },
    {
      id: 'pageSize',
      label: '페이지 크기',
      type: 'select',
      default: 'fit',
      choices: [
        { value: 'a4', label: 'A4 (여백 포함)' },
        { value: 'fit', label: '이미지 비율에 맞춤' },
      ],
    },
    {
      id: 'orientation',
      label: '용지 방향',
      type: 'select',
      default: 'auto',
      choices: [
        { value: 'auto', label: '자동 (이미지 방향에 맞춤)' },
        { value: 'portrait', label: '세로' },
        { value: 'landscape', label: '가로' },
      ],
      visibleWhen: (o) => o.pageSize === 'a4',
    },
    {
      id: 'margin',
      label: '여백 (mm)',
      type: 'number',
      default: 10,
      min: 0,
      max: 50,
      step: 1,
      visibleWhen: (o) => o.pageSize === 'a4',
    },
  ],
  async run(files, opts, ctx) {
    const separate = opts.outputMode === 'separate';
    const results: ToolResult[] = [];
    const merged = separate ? null : await PDFDocument.create();

    for (let i = 0; i < files.length; i++) {
      try {
        const pdf = merged ?? (await PDFDocument.create());
        addImagePage(pdf, await embedImage(pdf, files[i]), opts, ctx.rotationOf(files[i]));
        if (separate) {
          results.push({ name: replaceExt(files[i].name, 'pdf'), blob: pdfBlob(await pdf.save()) });
        }
      } catch (e) {
        ctx.warn(`${files[i].name}: 변환하지 못했어요 (${e instanceof Error ? e.message : e})`);
      }
      ctx.onProgress(i + 1, files.length);
      await yieldToUi();
    }

    if (merged) {
      if (merged.getPageCount() === 0) throw new Error('PDF에 넣을 수 있는 이미지가 없어요.');
      const date = new Date().toISOString().slice(0, 10);
      results.push({
        name: toFileName(String(opts.fileName ?? ''), `images-${date}`, 'pdf'),
        blob: pdfBlob(await merged.save()),
      });
    }
    if (results.length === 0) throw new Error('변환된 PDF가 없어요.');
    return results;
  },
});
