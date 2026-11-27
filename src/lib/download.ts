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

function uniqueName(name: string, used: Set<string>) {
  let candidate = name;
  let n = 1;
  while (used.has(candidate)) {
    const dot = name.lastIndexOf('.');
    candidate = dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
    n++;
  }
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
