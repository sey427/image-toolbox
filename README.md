# Image Toolbox (Chrome Extension, MV3)

JPG → PDF 합치기 / HEIC → JPG 변환. 모든 처리는 브라우저 안에서 수행 (서버 없음).

## 시작
```bash
npm install        # 이후 생성되는 package-lock.json 도 커밋 (CI에서 npm ci 사용)
npm run dev        # 확장이 로드된 Chrome이 열림, 코드 수정 시 자동 반영
npm run build      # .output/chrome-mv3 (chrome://extensions → 압축해제된 확장 로드)
npm run zip        # .output/image-toolbox-<version>-chrome.zip (스토어 업로드용)
```

## 새 기능 추가
1. `src/tools/<새-도구>/index.ts` 생성 후 `defineTool({...})` 을 default export
2. 끝. `registry.ts`가 폴더를 자동 탐색하고, UI(메뉴/옵션/진행률/다운로드)는 자동 생성됩니다.

참고: `src/tools/heic-to-jpg/index.ts`(옵션 있는 변환), `jpg-to-pdf/index.ts`(여러 파일 → 1개 결과)

## 릴리스
```bash
npm version patch          # package.json 버전 증가 + git tag (manifest 버전은 여기서 자동 반영)
git push --follow-tags     # GitHub Actions가 zip 빌드 → Releases에 첨부
```
받은 zip을 Chrome 웹 스토어 개발자 대시보드 → 항목 → 패키지 → 새 패키지 업로드.

## 스토어 제출 체크리스트
- [ ] 스크린샷 1280×800 (또는 640×400) 1장 이상, 아이콘 128px (public/icon/128.png 포함됨)
- [ ] 개인정보처리방침 URL (PRIVACY.md를 GitHub Pages/저장소 URL로 공개)
- [ ] 단일 목적 설명: "이미지 파일 변환 및 PDF 병합"
- [ ] 권한 없음 → 개인정보 탭에서 "원격 코드 사용 안 함", 데이터 수집 없음으로 응답
