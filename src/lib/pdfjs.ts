// pdf.js는 무거워서 필요할 때 한 번만 불러온다 (앱 첫 화면은 가볍게 유지)
let cached: Promise<typeof import('pdfjs-dist')> | undefined;

export function getPdfjs() {
  cached ??= (async () => {
    const pdfjs = await import('pdfjs-dist');
    const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
    return pdfjs;
  })();
  return cached;
}
