// 아이콘 클릭 시 새 탭에서 앱을 연다.
// (popup은 파일 선택창이 뜨면 닫혀버리므로 사용하지 않는다)
export default defineBackground(() => {
  browser.action.onClicked.addListener(() => {
    browser.tabs.create({ url: browser.runtime.getURL('/app.html') });
  });
});
