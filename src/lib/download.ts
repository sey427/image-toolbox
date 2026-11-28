import { zipSync } from 'fflate';
import type { ToolResult } from '@/tools/types';

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** "a.pdf" → "a (1).pdf" */
export function withSuffix(name: string, n: number) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
}

export function uniqueName(name: string, used: Set<string>) {
  let candidate = name;
  let n = 0;
  while (used.has(candidate)) candidate = withSuffix(name, ++n);
  used.add(candidate);
  return candidate;
}

export async function downloadZip(results: ToolResult[], zipName: string) {
  const used = new Set<string>();
  const entries: Record<string, Uint8Array> = {};
  for (const r of results) {
    entries[uniqueName(r.name, used)] = new Uint8Array(await r.blob.arrayBuffer());
  }
  const zipped = zipSync(entries, { level: 0 }); // 이미지/PDF는 이미 압축됨
  downloadBlob(new Blob([zipped as BlobPart], { type: 'application/zip' }), zipName);
}
