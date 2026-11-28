import { getPdfjs } from './pdfjs';

export interface PdfPageThumb {
  /** 페이지가 화면에 보이는 원래 크기(pt, 파일에 저장된 회전 반영) */
  w: number;
  h: number;
  /** 썸네일 이미지 (object URL) */
  url: string;
}

export interface ThumbHandlers {
  isCancelled(): boolean;
  onOpen(totalPages: number): void;
  onPage(index: number, page: PdfPageThumb): void;
}

const THUMB_LONG_SIDE = 240; // 썸네일 렌더링 긴 변(px)

/** PDF를 열어 페이지별 썸네일을 차례로 만든다. 파일이 목록에서 사라지면 중단한다. */
export async function loadPdfThumbs(file: File, handlers: ThumbHandlers): Promise<void> {
  const pdfjs = await getPdfjs();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false, // MV3 CSP 대응
  }).promise;

  try {
    handlers.onOpen(doc.numPages);
    for (let n = 1; n <= doc.numPages; n++) {
      if (handlers.isCancelled()) return;
      try {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(THUMB_LONG_SIDE / base.width, THUMB_LONG_SIDE / base.height);
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        await page.render({ canvasContext: canvas.getContext('2d')!, viewport, background: '#ffffff' }).promise;
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
        canvas.width = canvas.height = 0;
        page.cleanup();

        if (handlers.isCancelled()) return;
        if (blob) handlers.onPage(n - 1, { w: base.width, h: base.height, url: URL.createObjectURL(blob) });
      } catch {
        /* 한 페이지의 미리보기 실패는 건너뛴다 (회전 자체는 가능) */
      }
      await new Promise<void>((r) => setTimeout(r, 0)); // UI가 멈추지 않게 양보
    }
  } finally {
    await doc.destroy();
  }
}
