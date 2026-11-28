// 'heic-to/csp'는 unsafe-eval 없이 동작하는 빌드 (MV3 CSP 대응)
import { heicTo } from 'heic-to/csp';
import { defineTool } from '../types';
import { replaceExt, yieldToUi } from '@/lib/files';

export default defineTool({
  id: 'heic-to-jpg',
  name: 'HEIC → JPG 변환',
  description: 'iPhone 등의 HEIC/HEIF 사진을 JPG로 변환합니다.',
  order: 50,
  runLabel: '변환하기',
  accept: { exts: ['heic', 'heif'], mimes: ['image/heic', 'image/heif'] },
  options: [
    {
      id: 'quality',
      label: 'JPG 품질 (10~100)',
      type: 'number',
      default: 90,
      min: 10,
      max: 100,
      step: 5,
    },
  ],
  async run(files, opts, ctx) {
    const quality = Math.min(Math.max(Number(opts.quality) || 90, 10), 100) / 100;
    const results = [];

    for (let i = 0; i < files.length; i++) {
      try {
        const blob = await heicTo({ blob: files[i], type: 'image/jpeg', quality });
        results.push({ name: replaceExt(files[i].name, 'jpg'), blob });
      } catch (e) {
        ctx.warn(`${files[i].name}: 변환하지 못했어요 (${e instanceof Error ? e.message : e})`);
      }
      ctx.onProgress(i + 1, files.length);
      await yieldToUi();
    }

    if (results.length === 0) throw new Error('변환된 파일이 없어요.');
    return results;
  },
});
