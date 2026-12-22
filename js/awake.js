// Ekran nie gaśnie: podczas nawigacji i udostępniania pozycji zawsze, a z włączoną opcją w całej aplikacji.
// iOS zabiera blokadę po każdym wyjściu z aplikacji i bywa, że oddaje ją dopiero po dotknięciu ekranu, dlatego prosimy też przy dotyku.
import { isIOS, isStandalone } from './push.js';

const A = { why: new Set(), lock: null, busy: false, denied: false };
const has = () => 'wakeLock' in navigator;
// w aplikacji z ekranu początkowego blokada działa od iOS 18.4 (WebKit 254545); null = nie wiadomo
export function oldIOS() {
  const m = navigator.userAgent.match(/(?:iPhone|CPU) OS (\d+)[_.](\d+)/);
  return isIOS() && isStandalone() && !!m && (+m[1] < 18 || (+m[1] === 18 && +m[2] < 4));
}

export function keepAwake(why, on) {
  if (on) A.why.add(why); else A.why.delete(why);
  sync();
}
export const awake = () => !!A.lock;

async function sync() {
  if (A.busy) return;
  const want = A.why.size > 0;
  if (want === !!A.lock || (want && (!has() || document.visibilityState !== 'visible'))) { tell(); return; }
  A.busy = true;
  try {
    if (want) {
      const l = await navigator.wakeLock.request('screen');
      A.lock = l; A.denied = false;
      l.addEventListener('release', () => { if (A.lock === l) { A.lock = null; tell(); if (document.visibilityState === 'visible' && !A.busy) setTimeout(sync, 300); } });
    } else { const l = A.lock; A.lock = null; await l.release(); }
  } catch { A.denied = want; }
  A.busy = false;
  tell();
  if ((A.why.size > 0) !== want) sync();
}

function tell() {
  const el = document.querySelector('#awake-status'); if (!el) return;
  const opt = A.why.has('app');
  el.textContent = !has() ? (isIOS() ? 'Ten system nie pozwala aplikacji podtrzymać ekranu. Zaktualizuj iOS do wersji 18.4 lub nowszej.' : 'Ta przeglądarka nie pozwala podtrzymać ekranu.')
    : oldIOS() ? 'Aplikacja z ekranu początkowego podtrzymuje ekran od iOS 18.4. Zaktualizuj iPhone’a, a do tego czasu otwieraj Na Moto w Safari.'
      : A.lock ? 'Działa: ekran teraz nie zgaśnie.'
        : A.why.size && A.denied ? 'Telefon na razie odmówił. Dotknij ekranu, a jeśli to nie pomoże, wyłącz tryb niskiego zużycia energii.'
          : opt ? 'Włączam…' : 'Wyłączone. W nawigacji i przy udostępnianiu pozycji ekran i tak nie gaśnie.';
  el.classList.toggle('ok', !!A.lock && !oldIOS());
}

export function initAwake(on) {
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', sync);
  ['pointerup', 'touchend', 'click'].forEach((e) => document.addEventListener(e, () => { if (A.why.size && !A.lock) sync(); }, { capture: true, passive: true }));
  keepAwake('app', on);
}
