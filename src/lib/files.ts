import type { Tool } from '@/tools/types';

export const extOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';

/** HEIC는 브라우저가 MIME을 비워두는 경우가 많아 확장자도 함께 검사 */
export const matchesTool = (tool: Tool, file: File) =>
  tool.accept.exts.includes(extOf(file.name)) || tool.accept.mimes.includes(file.type);

export const replaceExt = (name: string, ext: string) => name.replace(/\.[^.]+$/, '') + '.' + ext;

export const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** 긴 작업 사이에 UI가 그려질 틈을 준다 */
export const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
