// Podgląd przejazdu: motocykl jedzie po trasie na mapie, a maskotka składa się w zakręty
/* global L */
import { $, esc } from './ui.js';
import { traceOf, LEVELS } from './trace.js';
import { mascotSvg } from './mascot.js';
import { ic } from './icons.js';
import { createMap, pinIcon } from './map.js';
import { drawTrace } from './trace.js';

let F = null;
export const flying = () => !!F;

const topBike = (color) => `<svg viewBox="0 0 40 72" width="30" height="54"><ellipse cx="20" cy="38" rx="11" ry="31" fill="#0006"/>
  <rect x="16.5" y="3" width="7" height="17" rx="3.5" fill="#0B0C0F"/><rect x="16" y="51" width="8" height="18" rx="4" fill="#0B0C0F"/>
  <path d="M5 19 Q20 12 35 19" stroke="#D5DAE3" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M13 16 Q20 9 27 16 L28 36 Q20 41 12 36 Z" fill="${color}" stroke="#fff" stroke-width="1.6"/>
  <path d="M14 38 h12 l-2 19 q-4 3 -8 0 Z" fill="#23262F" stroke="#fff" stroke-width="1.2"/><circle cx="20" cy="34" r="7.5" fill="#F3F4F6"/><path d="M14 31 q6 -5 12 0" stroke="#23262F" stroke-width="3.4" fill="none"/></svg>`;

export function startFlyover(map, coords, { color = '#FF7A1A', pois = [], onEnd } = {}) {
  stopFlyover();
  const t = traceOf(coords);
  const n = t.pts.length;
  if (n < 10) return;
  // wygładzony skręt → pochylenie; na krętych odcinkach jedziemy wolniej
  const lean = t.dTurn.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += t.dTurn[i + k] || 0; return Math.max(-34, Math.min(34, s * 0.75)); });
  const cost = t.level.map((l) => 1 + l * 0.7);
  const total = cost.reduce((a, b) => a + b, 0);
  const secs = Math.min(75, Math.max(18, (t.len / 1000) * 0.4));
  const rate = total / secs;
  const pass = pois.map((p) => { let b = 0, d = Infinity; t.pts.forEach((c, i) => { const q = (c[0] - p.lon) ** 2 * 0.42 + (c[1] - p.lat) ** 2; if (q < d) { d = q; b = i; } }); return { ...p, i: b }; }).sort((a, b) => a.i - b.i);
  const ll = t.pts.map((c) => [c[1], c[0]]);
  const icon = L.divIcon({ className: 'fly-bike', iconSize: null, html: `<div class="fb-in">${topBike(color)}</div>` });
  const mark = L.marker(ll[0], { icon, zIndexOffset: 2000, interactive: false }).addTo(map);
  const hud = document.createElement('div');
  hud.id = 'fly';
  hud.innerHTML = `<div class="fly-poi" id="fly-poi" hidden></div><div class="fly-box"><div class="fly-m">${mascotSvg({ size: 84 })}</div>
    <div class="fly-mid"><b id="fly-km">0 km</b><span id="fly-lvl">prosto</span><input type="range" id="fly-pos" min="0" max="1000" value="0" aria-label="Miejsce na trasie"></div>
    <div class="fly-btns"><button class="icon-btn" id="fly-play" aria-label="Pauza">${ic('pause')}</button><button class="icon-btn" id="fly-speed" aria-label="Tempo">1×</button><button class="icon-btn" id="fly-stop" aria-label="Zamknij">${ic('x')}</button></div></div>`;
  (map.getContainer().parentElement || document.body).appendChild(hud);
  document.documentElement.classList.add('is-flying');
  map.setView(ll[0], t.len > 60000 ? 13 : 14, { animate: false });
  F = { map, mark, hud, i: 0, raf: 0, on: true, speed: 1, slow: 1, onEnd, prev: performance.now(), shown: '', ang: t.head[0], lean: 0 };
  const m = $('.mascot-mini', hud), bike = () => mark.getElement()?.querySelector('.fb-in');
  $('.mm-body', hud).style.animation = 'none';
  const paint = () => {
    const i = Math.min(n - 1, Math.floor(F.i));
    const f = F.i - i, a = ll[i], b = ll[Math.min(n - 1, i + 1)];
    const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    mark.setLatLng(p);
    map.setView(p, map.getZoom(), { animate: false });
    let d = t.head[i] - F.ang; d = ((d + 540) % 360) - 180; F.ang += d * 0.25;
    F.lean += (lean[i] - F.lean) * 0.16;
    const el = bike(); if (el) el.style.transform = `rotate(${F.ang}deg)`;
    m.style.setProperty('--ml', `${F.lean}deg`);
    $('#fly-km', hud).textContent = `${((i * t.step) / 1000).toFixed(1).replace('.', ',')} km`;
    const L0 = LEVELS[t.level[i]]; const lv = $('#fly-lvl', hud); lv.textContent = L0.name; lv.style.color = L0.color;
    if (document.activeElement !== $('#fly-pos', hud) || F.on) $('#fly-pos', hud).value = Math.round((i / (n - 1)) * 1000);
    const near = pass.find((q) => Math.abs(q.i - i) < Math.max(12, n / 60));
    F.slow = near?.photo ? 0.35 : 1; // przy zdjęciu zwolnij, żeby zdążyć je obejrzeć
    const box = $('#fly-poi', hud);
    if (near && F.shown !== near.id) { F.shown = near.id; box.innerHTML = `${near.icon || ''} <b>${esc(near.name)}</b>`; box.hidden = false; }
    if (!near) { box.hidden = true; F.shown = ''; }
  };
  const tick = (now) => {
    if (!F) return;
    const dt = Math.max(0, Math.min(0.1, (now - F.prev) / 1000)); F.prev = now;
    if (F.on) {
      F.i += (rate * F.speed * F.slow * dt) / cost[Math.min(n - 1, Math.floor(F.i))];
      if (F.i >= n - 1) { F.i = n - 1; F.on = false; $('#fly-play', hud).innerHTML = ic('rotate-ccw'); }
      paint();
    }
    F.raf = requestAnimationFrame(tick);
  };
  $('#fly-play', hud).addEventListener('click', () => { if (F.i >= n - 1) F.i = 0; F.on = !F.on; $('#fly-play', hud).innerHTML = ic(F.on ? 'pause' : 'play'); });
  $('#fly-speed', hud).addEventListener('click', (e) => { F.speed = F.speed === 1 ? 2 : F.speed === 2 ? 4 : 1; e.currentTarget.textContent = `${F.speed}×`; });
  $('#fly-stop', hud).addEventListener('click', stopFlyover);
  $('#fly-pos', hud).addEventListener('input', (e) => { F.i = (+e.target.value / 1000) * (n - 1); paint(); });
  paint();
  F.raf = requestAnimationFrame(tick);
}

export function stopFlyover() {
  if (!F) return;
  const f = F; F = null;
  cancelAnimationFrame(f.raf);
  try { f.map.removeLayer(f.mark); } catch { /* mapa usunięta */ }
  f.hud.remove();
  document.documentElement.classList.remove('is-flying');
  f.onEnd?.();
}

/** Podgląd na pełnym ekranie z własną mapą (np. z widoku wspólnego przejazdu) */
export function openFlyover(coords, { title = '', ...opts } = {}) {
  if (!coords || coords.length < 10 || $('#fly-full')) return;
  const box = document.createElement('div');
  box.id = 'fly-full';
  box.innerHTML = `<div class="fly-map"></div>${title ? `<div class="fly-title">${esc(title)}</div>` : ''}`;
  document.body.appendChild(box);
  const map = createMap($('.fly-map', box));
  const layer = L.layerGroup().addTo(map);
  drawTrace(layer, coords);
  const a = coords[0], b = coords[coords.length - 1];
  L.marker([a[1], a[0]], { icon: pinIcon('start') }).addTo(layer);
  L.marker([b[1], b[0]], { icon: pinIcon('end') }).addTo(layer);
  const onKey = (e) => { if (e.key === 'Escape') stopFlyover(); };
  document.addEventListener('keydown', onKey);
  startFlyover(map, coords, { ...opts, onEnd: () => {
    document.removeEventListener('keydown', onKey);
    try { map.stop(); map.remove(); } catch { /* już usunięta */ }
    box.remove();
  } });
  if (!flying()) { document.removeEventListener('keydown', onKey); map.remove(); box.remove(); }
}
