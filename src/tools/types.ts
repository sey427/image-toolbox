export type ToolOpts = Record<string, string | number | boolean>;

export interface ToolOption {
  id: string;
  label: string;
  type: 'select' | 'number' | 'checkbox' | 'text';
  default: string | number | boolean;
  choices?: { value: string; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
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
  /** 사용자가 미리보기에서 지정한 이 파일의 회전 각도 (시계 방향 0/90/180/270) */
  rotationOf(file: File): number;
  /** PDF 페이지 미리보기에서 지정한 해당 페이지(0부터)의 회전 각도 (시계 방향 0/90/180/270) */
  pageRotationOf(file: File, pageIndex: number): number;
}

export interface Tool {
  id: string;
  name: string;
  description: string;
  /** 메뉴 정렬 순서 (작을수록 위) */
  order?: number;
  /** true면 파일 순서가 결과에 영향 → 순서 변경 UI 노출 */
  ordered?: boolean;
  /** 실행 버튼 문구 */
  runLabel?: string;
  /** true면 이미지별 회전 버튼과 PDF 페이지 미리보기를 표시 */
  pagePreview?: boolean;
  /** true면 PDF 페이지 썸네일 미리보기와 페이지별 회전 UI를 표시 */
  pdfPages?: boolean;
  accept: { exts: string[]; mimes: string[] };
  options?: ToolOption[];
  run(files: File[], opts: ToolOpts, ctx: ToolContext): Promise<ToolResult[]>;
}

export const defineTool = (tool: Tool): Tool => tool;
