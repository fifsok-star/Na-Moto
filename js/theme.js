// Tryb jasny / ciemny / jak w systemie
import { $, $$ } from './ui.js';

const KEY = 'nm_theme';
const get = () => { try { return localStorage.getItem(KEY) || 'dark'; } catch { return 'dark'; } };
const resolve = (t) => (t === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : t);

export function applyTheme(t = get()) {
  try { localStorage.setItem(KEY, t); } catch { /* brak */ }
  const d = resolve(t);
  document.documentElement.dataset.theme = d;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = d === 'light' ? '#EEF0F4' : '#0E1014';
  $$('#theme-seg button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  $$('.theme-quick, .theme-quick-side').forEach((b) => { b.textContent = d === 'light' ? '☀️' : '🌙'; });
  document.dispatchEvent(new CustomEvent('themechange', { detail: d }));
}

export function initTheme() {
  $$('#theme-seg button').forEach((b) => b.addEventListener('click', () => applyTheme(b.dataset.t)));
  $$('.theme-quick, .theme-quick-side').forEach((b) => b.addEventListener('click', () => applyTheme(resolve(get()) === 'light' ? 'dark' : 'light')));
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (get() === 'auto') applyTheme('auto'); });
  applyTheme(get());
}
