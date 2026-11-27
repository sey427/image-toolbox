import type { Tool } from './types';

// src/tools/<폴더>/index.ts 가 default export로 Tool을 내보내면 자동 등록된다.
const modules = import.meta.glob<{ default: Tool }>('./*/index.ts', { eager: true });

export const tools: Tool[] = Object.values(modules)
  .map((m) => m.default)
  .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
