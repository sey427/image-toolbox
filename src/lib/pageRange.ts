/** "1,3-5" → 0부터 시작하는 페이지 인덱스 집합. 비어 있으면 null(전체) */
export function parsePageRange(input: string, pageCount: number): Set<number> | null {
  const text = input.trim();
  if (!text) return null;
  const set = new Set<number>();
  for (const raw of text.split(',')) {
    const part = raw.trim();
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw new Error(`페이지 범위를 이해하지 못했어요: "${part}" (예: 1,3-5)`);
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    if (from < 1 || to < from || to > pageCount) {
      throw new Error(`문서는 ${pageCount}쪽까지예요: "${part}"`);
    }
    for (let p = from; p <= to; p++) set.add(p - 1);
  }
  return set;
}
