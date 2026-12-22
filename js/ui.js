// Drobne narzędzia interfejsu
import { dropKeyboard } from './viewport.js';
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer;
export function toast(msg, isErr = false, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = isErr ? 'err' : '';
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

export function errMsg(e) {
  const m = e?.message || String(e);
  const map = {
    'Invalid login credentials': 'Zły e-mail lub hasło',
    'Email not confirmed': 'Potwierdź e-mail – link jest w skrzynce',
    'User already registered': 'Konto z tym e-mailem już istnieje',
    'Failed to fetch': 'Brak połączenia z internetem',
    'Password should': 'Hasło jest za słabe: min. 8 znaków, duża litera, cyfra i znak specjalny',
    'weak': 'Hasło jest za słabe: min. 8 znaków, duża litera, cyfra i znak specjalny',
    'rate limit': 'Za dużo prób – odczekaj chwilę (limit maili Supabase)',
    'permission denied': 'Brak uprawnień w bazie – admin musi uruchomić plik supabase/migrations/002 w Supabase',
    'Unable to validate email': 'Niepoprawny adres e-mail',
  };
  for (const k in map) if (m.includes(k)) return map[k];
  return m;
}

// Modal: zwraca Promise rozwiązywany przez przycisk z data-result
export function modal(html, { onOpen } = {}) {
  const m = $('#modal');
  const body = $('#modal-body');
  body.innerHTML = html;
  m.hidden = false;
  return new Promise((resolve) => {
    const close = (v) => { dropKeyboard(m); m.hidden = true; m.removeEventListener('click', onClick); resolve(v); };
    const onClick = (e) => {
      if (e.target === m) return close(null);
      const b = e.target.closest('[data-result]');
      if (b) { e.preventDefault(); close(b.dataset.result); }
    };
    m.addEventListener('click', onClick);
    onOpen?.(body, close);
  });
}

export async function confirmBox(title, text, okLabel = 'Tak', danger = false) {
  const r = await modal(`<h3>${esc(title)}</h3><p class="muted">${esc(text)}</p>
    <div class="modal-actions"><button class="btn" data-result="no">Anuluj</button>
    <button class="btn ${danger ? 'danger' : 'primary'}" data-result="ok">${esc(okLabel)}</button></div>`);
  return r === 'ok';
}

// Ikonki krętości (pół-winkle obsługiwane)
const W_ON = '#FF7A1A', W_OFF = 'var(--line)';
function wIcon(fill, half) {
  const id = 'h' + Math.random().toString(36).slice(2, 7);
  const grad = half ? `<defs><linearGradient id="${id}"><stop offset=".5" stop-color="${W_ON}"/><stop offset=".5" stop-color="${W_OFF}"/></linearGradient></defs>` : '';
  const col = half ? `url(#${id})` : fill;
  return `<svg viewBox="0 0 24 24">${grad}<path d="M5 22c0-5 12-5 12-9S7 9 7 6s6-3 8-4" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round"/></svg>`;
}
export function winkles(r) {
  let s = '';
  for (let i = 1; i <= 5; i++) {
    if (r >= i) s += wIcon(W_ON);
    else if (r >= i - 0.5) s += wIcon(null, true);
    else s += wIcon(W_OFF);
  }
  return `<span class="winkles" title="Krętość ${String(r).replace('.', ',')}/5">${s}</span>`;
}

const COLORS = ['#FF7A1A', '#FFB547', '#4FC3F7', '#81C784', '#CE93D8', '#F48FB1', '#FFD54F', '#4DB6AC'];
export function avatar(name, id = '') {
  let h = 0;
  for (const c of id || name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="avatar" style="background:${COLORS[h % COLORS.length]}">${esc((name || '?').trim()[0]?.toUpperCase() || '?')}</span>`;
}

export function fmtDate(d, opts = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) {
  return new Date(d).toLocaleString('pl-PL', opts);
}

export function loading(text = 'Ładuję…') {
  return `<div class="loading"><div class="spinner"></div><span>${esc(text)}</span></div>`;
}
