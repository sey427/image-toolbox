# Image Toolbox

이미지·PDF 변환 도구 모음 Chrome 확장 프로그램 (Manifest V3).
**모든 처리는 브라우저 안에서만 이뤄지며 파일은 서버로 전송되지 않습니다.**

## 기능

| 도구 | 설명 |
|---|---|
| 이미지 → PDF 변환 | JPG·PNG를 하나로 합치거나 개별 PDF로 변환. 합칠 때만 파일명 지정, 개별 변환은 원래 이름 유지. 드래그로 순서 변경, 이미지별 회전(PDF 페이지 미리보기로 확인), A4(용지 방향·여백) / 이미지 비율 맞춤 |
| PDF 병합 | 여러 PDF를 올려 목록 순서대로 하나로 합침 (드래그로 순서 변경, 파일명 지정) |
| PDF → JPG 추출 | PDF 각 페이지를 JPG로 (해상도·품질·페이지 지정) |
| HEIC → JPG 변환 | HEIC/HEIF를 JPG로 (품질 조절) |
| PDF 가로/세로 바꾸기 | PDF 페이지 썸네일 미리보기를 보며 페이지별/파일별/전체를 왼쪽·오른쪽 90°로 회전 (한 페이지짜리 PDF도 가능) |

결과 저장은 **저장 위치 선택 대화상자**(File System Access API)를 사용하며, 여러 파일은 폴더를 골라 한 번에 저장하거나 ZIP으로 받을 수 있습니다. 별도 권한은 필요 없습니다.

## 기술 스택

- [WXT](https://wxt.dev) + Vite + TypeScript (MV3)
- `pdf-lib` (PDF 생성·편집), `pdfjs-dist` (PDF 렌더링), `heic-to` (HEIC 디코딩, WASM), `fflate` (ZIP)
- UI는 프레임워크 없이 바닐라 TypeScript

## 폴더 구조

```
src/
  entrypoints/
    background.ts        # 아이콘 클릭 → 새 탭으로 앱 열기
    app/                 # 앱 화면 (index.html, main.ts, style.css)
  tools/
    types.ts             # Tool 인터페이스
    registry.ts          # tools/*/index.ts 자동 등록
    image-to-pdf/  pdf-merge/  pdf-to-jpg/  heic-to-jpg/  pdf-rotate/
  lib/                   # 공통 유틸 (files, download, exif)
public/icon/             # 확장 아이콘 16/32/48/128
```

## 시작하기

```bash
npm install        # package-lock.json 도 반드시 커밋 (CI가 npm ci 사용)
npm run dev        # 확장이 로드된 Chrome이 열리고 저장 시 자동 반영
npm run typecheck  # 타입 검사
npm run build      # .output/chrome-mv3 생성
npm run zip        # .output/image-toolbox-<version>-chrome.zip (스토어 업로드용)
```

빌드 결과 직접 로드: `chrome://extensions` → 개발자 모드 → **압축해제된 확장 프로그램을 로드** → `.output/chrome-mv3`

## 새 도구 추가하기

1. `src/tools/<도구-이름>/index.ts` 를 만들고 `defineTool({...})` 을 default export
2. 끝. `registry.ts` 가 폴더를 자동 탐색하고, 메뉴·옵션·진행률·다운로드 UI는 자동 생성됩니다.

`Tool` 주요 필드: `id`, `name`, `description`, `accept`(확장자/MIME), `options`(select·number·checkbox·text, `visibleWhen` 으로 조건부 표시), `ordered`(순서 변경 UI), `runLabel`(실행 버튼 문구), `pagePreview`(이미지 회전 + PDF 페이지 미리보기), `pdfPages`(PDF 페이지 썸네일 + 페이지별 회전), `run(files, opts, ctx)`

참고 구현: `heic-to-jpg`(파일별 결과), `image-to-pdf`(여러 파일 → 1개 또는 파일별 결과), `pdf-to-jpg`(PDF 한 개 → 여러 결과), `pdf-rotate`(옵션 여러 개)

## 개발 워크플로 (기능 추가 시)

```bash
# 1. 브랜치
git switch main && git pull
git switch -c feat/기능이름

# 2. 코드 작성 후 검증
npm run typecheck        # 오류 없이 끝나야 함
npm run dev              # 직접 눌러서 확인 (아래 체크리스트)
npm run build            # 릴리스 전에는 .output/chrome-mv3 로 한 번 더 확인

# 3. 커밋 & push
git add -A
git commit -m "feat: 설명"
git push -u origin feat/기능이름
```

**확인 체크리스트**
- [ ] 새 기능이 동작하고 결과 파일이 정상적으로 열린다
- [ ] 잘못된 입력·지원하지 않는 파일에서 오류 문구가 뜬다
- [ ] 기존 도구도 여전히 동작한다
- [ ] 앱 화면 F12 → Console 에 오류가 없다

## Merge

### A. GitHub PR로 merge (권장)

웹에서 **Compare & pull request → Merge**, 또는 GitHub CLI:

```bash
gh pr create --fill                          # PR 생성
gh pr checks                                 # CI 결과 확인
gh pr merge --squash --delete-branch         # 커밋 하나로 합치고 원격 브랜치 삭제

git switch main && git pull                  # 로컬 main 최신화
git branch -D feat/기능이름                   # squash merge 후에는 -D 필요
```

### B. 로컬에서 merge

```bash
git switch main
git pull
git merge --no-ff feat/기능이름               # 병합 커밋을 남김 (이력 보존)
npm run typecheck                            # merge 후 한 번 더 확인
git push

git branch -d feat/기능이름                   # 로컬 브랜치 삭제
git push origin --delete feat/기능이름        # 원격 브랜치 삭제
```

커밋 하나로 합치려면 `git merge --squash feat/기능이름` 후 `git commit -m "feat: ..."`.

### 충돌(conflict)이 났을 때

```bash
git status                  # 충돌 파일 확인 (<<<<<<< ======= >>>>>>> 표시)
# 파일을 열어 표시를 지우고 원하는 내용만 남김
git add <수정한 파일>
git commit                  # merge 마무리
# 도저히 못 풀겠으면 처음 상태로 취소
git merge --abort
```

## 릴리스

스토어에 반영할 때만 진행합니다. 기능을 모아서 한 번에 내도 됩니다.

```bash
git switch main && git pull
npm version minor           # 기능 추가 0.1.0→0.2.0 / 버그 수정은 patch / 큰 변경은 major
git push --follow-tags      # v* 태그 push → GitHub Actions 가 zip 빌드 → Releases 에 첨부
```

1. **Actions** 탭에서 Release 워크플로가 성공했는지 확인
2. **Releases** 에서 `image-toolbox-<version>-chrome.zip` 다운로드
3. Chrome 웹 스토어 개발자 대시보드 → 항목 → **Package → Upload new package** → **Submit for review**

스토어에 올린 버전보다 항상 커야 하며, 반려 후 재제출도 새 버전으로 올립니다.

## 주의

- **권한을 추가**하는 기능은 기존 사용자에게 경고·비활성화를 유발하고 심사도 길어집니다. Privacy practices 탭의 권한 사유와 `PRIVACY.md` 를 함께 수정하세요.
- **외부 서버로 파일을 보내는 기능**을 넣으면 "서버 전송 없음" 문구가 거짓이 되므로 스토어 설명, 방침, Privacy practices 를 모두 고쳐야 합니다.
- HEIC 변환은 `heic-to/csp` 를 사용합니다 (MV3 CSP 대응). 빌드 후 HEIC 동작은 꼭 직접 확인하세요.
