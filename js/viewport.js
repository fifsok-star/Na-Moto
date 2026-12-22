// Klawiatura na telefonie. iOS potrafi po jej schowaniu zostawić ekran przesunięty: widać jedno, a dotyk trafia w coś innego
// (developer.apple.com/forums/thread/800125). Dlatego po każdym pisaniu wymuszamy powrót ekranu na miejsce.
const TYPE = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not([type=color]), textarea, select';
const typing = () => !!document.activeElement?.matches?.(TYPE);
let timers = [];

function reset() {
  if (typing()) return;
  const root = document.documentElement, el = document.scrollingElement || root;
  // 1 px ruchu zmusza Safari do przeliczenia położenia strony i pól dotyku
  root.style.height = 'calc(100% + 1px)'; window.scrollTo(0, 1); void root.offsetHeight;
  root.style.height = ''; window.scrollTo(0, 0); el.scrollTop = 0; document.body.scrollTop = 0;
}
export function settle() { timers.forEach(clearTimeout); timers = [0, 120, 350, 700].map((ms) => setTimeout(reset, ms)); }

/** Zamyka klawiaturę, zanim pole zniknie ze strony (inaczej iOS nie cofa przesunięcia) */
export function dropKeyboard(box) {
  const a = document.activeElement;
  if (a && a !== document.body && (!box || box.contains(a))) a.blur();
}

export function initViewport() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  document.addEventListener('focusout', (e) => { if (e.target.matches?.(TYPE)) settle(); });
  // zapas: dotknięcie, gdy nikt nie pisze, a ekran nadal jest przesunięty
  document.addEventListener('touchstart', () => { const v = window.visualViewport; if (!typing() && (window.scrollY || (v && v.scale === 1 && v.offsetTop > 1))) settle(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') settle(); });
}
