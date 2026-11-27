import { PDFDocument } from 'pdf-lib';
import { defineTool } from '../types';
import { readJpegOrientation } from '@/lib/exif';
import { yieldToUi } from '@/lib/files';

const A4 = { w: 595.28, h: 841.89 }; // pt
const MM = 72 / 25.4;

/** EXIF 회전 정보가 있으면 회전을 픽셀에 반영해 재인코딩, 없으면 원본 그대로(화질 유지) */
async function normalizeJpeg(file: File): Promise<Uint8Array> {
  const orientation = await readJpegOrientation(file);
  if (orientation < 2 || orientation > 8) {
    return new Uint8Array(await file.arrayBuffer());
  }
  const bitmap = await createImageBitmap(file); // 기본값으로 EXIF 회전 적용
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
  return new Uint8Array(await blob.arrayBuffer());
}

export default defineTool({
  id: 'jpg-to-pdf',
  name: 'JPG → PDF 합치기',
  description: '여러 JPG를 순서대로 하나의 PDF로 합칩니다.',
  order: 10,
  ordered: true,
  accept: { exts: ['jpg', 'jpeg'], mimes: ['image/jpeg'] },
  options: [
    {
      id: 'pageSize',
      label: '페이지 크기',
      type: 'select',
      default: 'a4',
      choices: [
        { value: 'a4', label: 'A4 (여백 포함)' },
        { value: 'fit', label: '이미지 비율에 맞춤' },
      ],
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
    const pdf = await PDFDocument.create();
    const margin = Math.min(Math.max(Number(opts.margin) || 0, 0), 50) * MM;

    for (let i = 0; i < files.length; i++) {
      try {
        const img = await pdf.embedJpg(await normalizeJpeg(files[i]));
        const { width: iw, height: ih } = img;
        let pw: number, ph: number, x: number, y: number, w: number, h: number;

        if (opts.pageSize === 'a4') {
          const landscape = iw > ih;
          pw = landscape ? A4.h : A4.w;
          ph = landscape ? A4.w : A4.h;
          const s = Math.min((pw - 2 * margin) / iw, (ph - 2 * margin) / ih);
          w = iw * s;
          h = ih * s;
          x = (pw - w) / 2;
          y = (ph - h) / 2;
        } else {
          const s = A4.h / Math.max(iw, ih);
          w = pw = iw * s;
          h = ph = ih * s;
          x = y = 0;
        }
        pdf.addPage([pw, ph]).drawImage(img, { x, y, width: w, height: h });
      } catch (e) {
        ctx.warn(`${files[i].name}: 추가하지 못했어요 (${e instanceof Error ? e.message : e})`);
      }
      ctx.onProgress(i + 1, files.length);
      await yieldToUi();
    }

    if (pdf.getPageCount() === 0) throw new Error('PDF에 넣을 수 있는 이미지가 없어요.');
    const bytes = await pdf.save();
    const date = new Date().toISOString().slice(0, 10);
    return [{ name: `images-${date}.pdf`, blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }) }];
  },
});
