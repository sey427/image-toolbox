import { PDFDocument, degrees } from 'pdf-lib';
import { defineTool, type ToolResult } from '../types';
import { yieldToUi } from '@/lib/files';

export default defineTool({
  id: 'pdf-rotate',
  name: 'PDF 돌리기',
  description:
    '페이지 미리보기를 보면서 페이지별 또는 전체를 왼쪽/오른쪽 90°로 돌려 저장합니다. 한 페이지짜리 PDF도 돌릴 수 있어요.',
  order: 40,
  pdfPages: true,
  runLabel: '회전 적용해서 PDF 만들기',
  accept: { exts: ['pdf'], mimes: ['application/pdf'] },
  async run(files, _opts, ctx) {
    const results: ToolResult[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
        let changed = 0;

        pdf.getPages().forEach((page, index) => {
          const delta = ctx.pageRotationOf(file, index); // 미리보기에서 지정한 시계 방향 회전
          if (!delta) return;
          const current = ((page.getRotation().angle % 360) + 360) % 360;
          page.setRotation(degrees((current + delta) % 360));
          changed++;
        });

        if (changed === 0) {
          ctx.warn(`${file.name}: 회전한 페이지가 없어서 건너뛰었어요`);
        } else {
          const bytes = await pdf.save();
          results.push({
            name: `${file.name.replace(/\.[^.]+$/, '')}-rotated.pdf`,
            blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }),
          });
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        ctx.warn(`${file.name}: ${/encrypt/i.test(msg) ? '암호가 걸린 PDF는 처리할 수 없어요' : msg}`);
      }
      ctx.onProgress(i + 1, files.length);
      await yieldToUi();
    }

    if (results.length === 0) throw new Error('회전한 페이지가 없어요. 페이지의 ↺ ↻ 버튼으로 먼저 돌려 주세요.');
    return results;
  },
});
