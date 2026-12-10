import type { PDFDocumentProxy } from 'pdfjs-dist';
import { defineTool, type ToolResult } from '../types';
import { parsePageRange } from '@/lib/pageRange';
import { getPdfjs } from '@/lib/pdfjs';
import { yieldToUi } from '@/lib/files';

const MAX_PIXELS = 64_000_000; // 초대형 페이지로 메모리가 부족해지는 것을 방지

interface Job {
  doc: PDFDocumentProxy;
  base: string;
  digits: number;
  pages: number[]; // 1부터 시작하는 페이지 번호
}

export default defineTool({
  id: 'pdf-to-jpg',
  name: 'PDF → JPG 변환',
  description: 'PDF의 각 페이지를 JPG 이미지로 추출합니다.',
  order: 10,
  runLabel: '추출하기',
  accept: { exts: ['pdf'], mimes: ['application/pdf'] },
  options: [
    {
      id: 'dpi',
      label: '해상도',
      type: 'select',
      default: '300',
      choices: [
        { value: '72', label: '72 DPI (화면 크기)' },
        { value: '150', label: '150 DPI (권장)' },
        { value: '200', label: '200 DPI' },
        { value: '300', label: '300 DPI (인쇄용)' },
      ],
    },
    { id: 'quality', label: 'JPG 품질 (10~100)', type: 'number', default: 100, min: 10, max: 100, step: 5 },
    { id: 'pages', label: '추출할 페이지 (비우면 전체)', type: 'text', default: '', placeholder: '예: 1,3-5' },
  ],
  async run(files, opts, ctx) {
    // PDF 엔진은 이 도구를 실제로 쓸 때만 불러온다 (앱 첫 로딩을 가볍게)
    const pdfjs = await getPdfjs();

    const dpi = Number(opts.dpi) || 150;
    const quality = Math.min(Math.max(Number(opts.quality) || 90, 10), 100) / 100;
    const range = String(opts.pages ?? '');

    // 1단계: 모든 PDF를 열고 변환할 페이지 목록 만들기
    const jobs: Job[] = [];
    for (const file of files) {
      try {
        const doc = await pdfjs.getDocument({
          data: new Uint8Array(await file.arrayBuffer()),
          isEvalSupported: false, // MV3 CSP(unsafe-eval 금지) 대응
        }).promise;
        const target = parsePageRange(range, doc.numPages);
        const pages = Array.from({ length: doc.numPages }, (_, i) => i + 1).filter((n) => !target || target.has(n - 1));
        jobs.push({ doc, base: file.name.replace(/\.[^.]+$/, ''), digits: String(doc.numPages).length, pages });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        ctx.warn(`${file.name}: ${e instanceof Error && e.name === 'PasswordException' ? '암호가 걸린 PDF는 처리할 수 없어요' : msg}`);
      }
    }

    // 2단계: 페이지를 이미지로 렌더링
    const total = jobs.reduce((sum, j) => sum + j.pages.length, 0);
    const results: ToolResult[] = [];
    let done = 0;
    try {
      for (const job of jobs) {
        for (const n of job.pages) {
          try {
            const page = await job.doc.getPage(n);
            const base = page.getViewport({ scale: 1 });
            const scale = Math.min(dpi / 72, Math.sqrt(MAX_PIXELS / (base.width * base.height)));
            const viewport = page.getViewport({ scale });

            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.floor(viewport.width));
            canvas.height = Math.max(1, Math.floor(viewport.height));
            await page.render({
              canvasContext: canvas.getContext('2d')!,
              viewport,
              background: '#ffffff', // JPG는 투명을 지원하지 않으므로 흰 배경
            }).promise;

            const blob = await new Promise<Blob>((resolve, reject) =>
              canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('JPG로 만들지 못했어요'))), 'image/jpeg', quality),
            );
            results.push({ name: `${job.base}-${String(n).padStart(job.digits, '0')}.jpg`, blob });
            canvas.width = canvas.height = 0;
            page.cleanup();
          } catch (e) {
            ctx.warn(`${job.base} ${n}쪽: 변환하지 못했어요 (${e instanceof Error ? e.message : e})`);
          }
          ctx.onProgress(++done, total);
          await yieldToUi();
        }
      }
    } finally {
      await Promise.all(jobs.map((j) => j.doc.destroy()));
    }

    if (results.length === 0) throw new Error('추출된 이미지가 없어요.');
    return results;
  },
});
