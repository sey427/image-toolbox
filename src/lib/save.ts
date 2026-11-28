import { downloadBlob, withSuffix } from './download';
import type { ToolResult } from '@/tools/types';

// File System Access API (Chrome). 별도 권한 없이 사용자가 직접 고른 위치에만 쓴다.
// TS 기본 lib에 없는 부분이 있어 필요한 모양만 직접 정의한다.
interface Writable {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}
interface FileHandle {
  createWritable(): Promise<Writable>;
}
interface DirHandle {
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandle>;
}
interface PickerWindow {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<FileHandle>;
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<DirHandle>;
}

const picker = () => window as unknown as PickerWindow;
const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const isNotFound = (e: unknown) => e instanceof DOMException && e.name === 'NotFoundError';

async function writeTo(handle: FileHandle, blob: Blob) {
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

/** "다른 이름으로 저장" 대화상자로 위치와 파일명을 정해 저장. 사용자 클릭 직후에 호출해야 한다. */
export async function saveFile(blob: Blob, suggestedName: string): Promise<'saved' | 'cancelled'> {
  const p = picker();
  if (!p.showSaveFilePicker) {
    downloadBlob(blob, suggestedName); // 미지원 환경: 기본 다운로드 폴더
    return 'saved';
  }
  try {
    const ext = suggestedName.includes('.') ? suggestedName.split('.').pop()! : '';
    const handle = await p.showSaveFilePicker({
      suggestedName,
      types: ext
        ? [{ description: ext.toUpperCase(), accept: { [blob.type || 'application/octet-stream']: ['.' + ext] } }]
        : undefined,
    });
    await writeTo(handle, blob);
    return 'saved';
  } catch (e) {
    if (isAbort(e)) return 'cancelled';
    throw e;
  }
}

/** 이미 있는 파일을 덮어쓰지 않도록 "이름 (1).확장자" 형태로 빈 이름을 찾는다 */
async function freeName(dir: DirHandle, name: string, used: Set<string>) {
  for (let n = 0; ; n++) {
    const candidate = n === 0 ? name : withSuffix(name, n);
    if (used.has(candidate)) continue;
    try {
      await dir.getFileHandle(candidate); // 존재하면 다음 후보
    } catch (e) {
      if (isNotFound(e)) {
        used.add(candidate);
        return candidate;
      }
      throw e;
    }
  }
}

/** 폴더를 골라 결과 파일을 모두 저장 */
export async function saveToFolder(
  results: ToolResult[],
): Promise<{ status: 'saved' | 'cancelled' | 'unsupported'; count: number }> {
  const p = picker();
  if (!p.showDirectoryPicker) return { status: 'unsupported', count: 0 };

  let dir: DirHandle;
  try {
    dir = await p.showDirectoryPicker({ mode: 'readwrite' });
  } catch (e) {
    if (isAbort(e)) return { status: 'cancelled', count: 0 };
    throw e;
  }

  const used = new Set<string>();
  for (const r of results) {
    const name = await freeName(dir, r.name, used);
    await writeTo(await dir.getFileHandle(name, { create: true }), r.blob);
  }
  return { status: 'saved', count: results.length };
}
