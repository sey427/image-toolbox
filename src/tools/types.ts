export type ToolOpts = Record<string, string | number | boolean>;

export interface ToolOption {
  id: string;
  label: string;
  type: 'select' | 'number' | 'checkbox';
  default: string | number | boolean;
  choices?: { value: string; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  /** 다른 옵션 값에 따라 표시 여부 결정 */
  visibleWhen?: (opts: ToolOpts) => boolean;
}

export interface ToolResult {
  name: string;
  blob: Blob;
}

export interface ToolContext {
  onProgress(done: number, total: number): void;
  /** 일부 파일 실패 등 사용자에게 알릴 경고 */
  warn(message: string): void;
}

export interface Tool {
  id: string;
  name: string;
  description: string;
  /** 메뉴 정렬 순서 (작을수록 위) */
  order?: number;
  /** true면 파일 순서가 결과에 영향 → 순서 변경 UI 노출 */
  ordered?: boolean;
  accept: { exts: string[]; mimes: string[] };
  options?: ToolOption[];
  run(files: File[], opts: ToolOpts, ctx: ToolContext): Promise<ToolResult[]>;
}

export const defineTool = (tool: Tool): Tool => tool;
