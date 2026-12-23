/** 화면 본문(.app-body)을 맨 위로 — 문서 자체는 고정돼 있어 window 는 스크롤되지 않는다 */
export function scrollTop(): void {
  document.querySelector('.app-body')?.scrollTo({ top: 0 });
}
