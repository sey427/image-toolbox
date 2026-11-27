import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifest: {
    name: 'Image Toolbox',
    description: 'JPG를 PDF로 합치고 HEIC를 JPG로 변환합니다. 모든 처리는 내 브라우저 안에서만 이뤄집니다.',
    // 필요한 권한 없음 (파일은 사용자가 직접 선택/드롭)
    permissions: [],
    action: { default_title: 'Image Toolbox 열기' },
    // WASM(HEIC 디코더) 실행에 필요
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
  },
});
