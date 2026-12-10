import { PDFDocument } from 'pdf-lib';
import { defineTool } from '../types';
import { toFileName, yieldToUi } from '@/lib/files';

export default defineTool({
  id: 'pdf-merge',
  name: 'PDF 병합',
  description: '여러 PDF를 목록 순서대로 하나로 합칩니다. 끌어서 순서를 바꿀 수 있어요.',
  order: 20,
  ordered: true,
  runLabel: 'PDF 병합',
  accept: { exts: ['pdf'], mimes: ['application/pdf'] },
  options: [
    {
      id: 'fileName',
      label: '합친 PDF 파일명',
      type: 'text',
      default: '',
      placeholder: '비우면 merged-날짜',
    },
  ],
  async run(files, opts, ctx) {
    if (files.length < 2) throw new Error('병합하려면 PDF를 2개 이상 올려 주세요.');

    const merged = await PDFDocument.create();
    let mergedFiles = 0;

    for (let i = 0; i < files.length; i++) {
      try {
        const src = await PDFDocument.load(await files[i].arrayBuffer(), { updateMetadata: false });
        // 페이지 회전·크기 등 속성은 copyPages가 그대로 가져온다
        const pages = await merged.copyPages(src, src.getPageIndices());
        pages.forEach((page) => merged.addPage(page));
        mergedFiles++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        ctx.warn(`${files[i].name}: ${/encrypt/i.test(msg) ? '암호가 걸린 PDF는 병합할 수 없어요' : msg}`);
      }
      ctx.onProgress(i + 1, files.length);
      await yieldToUi();
    }

    if (mergedFiles === 0) throw new Error('병합할 수 있는 PDF가 없어요.');
    const date = new Date().toISOString().slice(0, 10);
    const bytes = await merged.save();
    return [
      {
        name: toFileName(String(opts.fileName ?? ''), `merged-${date}`, 'pdf'),
        blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }),
      },
    ];
  },
});
