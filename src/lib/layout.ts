import type { ToolOpts } from '@/tools/types';

export const A4 = { w: 595.28, h: 841.89 }; // pt
export const MM = 72 / 25.4;

export interface PageLayout {
  pageW: number;
  pageH: number;
  /** 이미지 중심 (페이지 중앙) */
  cx: number;
  cy: number;
  /** 회전 전 이미지가 그려질 크기 */
  w: number;
  h: number;
}

/**
 * 이미지(iw×ih px)를 rotation(시계 방향 0/90/180/270°)만큼 돌렸을 때의 페이지 배치를 계산한다.
 * PDF 생성과 화면 미리보기가 이 함수를 함께 사용해서 결과가 항상 일치한다.
 */
export function computeLayout(iw: number, ih: number, rotation: number, opts: ToolOpts): PageLayout {
  const sideways = rotation % 180 !== 0;
  const ew = sideways ? ih : iw; // 회전 후 보이는 크기
  const eh = sideways ? iw : ih;

  let pageW: number, pageH: number, s: number;
  if (opts.pageSize === 'a4') {
    const landscape =
      opts.orientation === 'landscape' ? true : opts.orientation === 'portrait' ? false : ew > eh;
    pageW = landscape ? A4.h : A4.w;
    pageH = landscape ? A4.w : A4.h;
    const margin = Math.min(Math.max(Number(opts.margin) || 0, 0), 50) * MM;
    s = Math.min((pageW - 2 * margin) / ew, (pageH - 2 * margin) / eh);
  } else {
    s = A4.h / Math.max(ew, eh);
    pageW = ew * s;
    pageH = eh * s;
  }
  return { pageW, pageH, cx: pageW / 2, cy: pageH / 2, w: iw * s, h: ih * s };
}
