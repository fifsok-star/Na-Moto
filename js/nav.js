// Nawigacja w aplikacji: wskazówki zakręt po zakręcie (OpenRouteService, po polsku), głos, śledzenie pozycji,
// automatyczne przeliczenie po zjechaniu z trasy.
/* global L */
import { $, esc, toast, errMsg } from './ui.js';
import { createMap, pinIcon } from './map.js';
import { ic } from './icons.js';
import { drawTrace } from './trace.js';
import { crewLayer } from './live.js';
import { mascotSays } from './mascot.js';
import { modal } from './ui.js';
import { newRanks } from './ranks.js';
import * as settings from './settings.js';
import { orsDirections } from './supa.js';
import { haversine, fmtKm, fmtTime, nearestIndex } from './geo.js';

const ARROWS = { 0: '↰', 1: '↱', 2: '⬉', 3: '⬈', 4: '↖', 5: '↗', 6: '↑', 7: '⟳', 8: '⟳', 9: '↶', 10: '🏁', 11: '🏍️', 12: '↖', 13: '↗' };
const N = { map: null, watch: null, route: null, steps: [], cum: [], pos: null, idx: 0, off: 0, voice: true, spoken: {}, wake: null, input: null, prefs: null, rerouting: false, me: null, follow: true, line: null, layer: null };

function speak(t) {
  if (!N.voice || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = 'pl-PL'; u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch { /* brak głosu */ }
}

function cumulative(c) {
  const out = [0];
  for (let i = 1; i < c.length; i++) out.push(out[i - 1] + haversine(c[i - 1], c[i]));
  return out;
}

async function fetchRoute(input, radiuses, prefs) {
  const avoid = [];
  if (prefs?.avoidHighways) avoid.push('highways');
  if (prefs?.avoidTolls) avoid.push('tollways');
  if (prefs?.avoidFerries) avoid.push('ferries');
  const body = { coordinates: input, instructions: true, language: 'pl', units: 'm', preference: 'recommended', radiuses };
  if (avoid.length) body.options = { avoid_features: avoid };
  const fc = await orsDirections(body);
  const f = fc.features[0];
  const steps = [];
  (f.properties.segments || []).forEach((sg) => (sg.steps || []).forEach((st) => steps.push(st)));
  return { coords: f.geometry.coordinates, distance: f.properties.summary.distance, duration: f.properties.summary.duration, steps };
}

const fmtDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1).replace('.', ',')} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`);

/**
 * Start nawigacji. input – punkty trasy [[lon,lat]…] (te same co przy wyznaczaniu), radiuses – promienie dopasowania.
 */
export async function startNav({ input, radiuses, prefs, title, people }) {
  if (!navigator.geolocation) return toast('To urządzenie nie udostępnia lokalizacji', true);
  N.input = input; N.radiuses = radiuses || input.map(() => 2000); N.prefs = prefs || { avoidHighways: true, avoidTolls: true };
  const ov = document.createElement('div');
  ov.id = 'nav';
  ov.innerHTML = `
    <div id="nav-map"></div>
    <div class="nav-top"><div class="nav-arrow" id="nav-arrow">🏍️</div><div class="nav-text"><b id="nav-dist">Ładuję trasę…</b><span id="nav-instr">${esc(title || '')}</span></div></div>
    <div class="nav-next" id="nav-next" hidden></div>
    <button class="fab sos-fab nav-sos" type="button" data-sos aria-label="SOS, potrzebuję pomocy">SOS</button>
    <div class="nav-bottom">
      <div class="nav-stat"><b id="nav-left">–</b><span>do celu</span></div>
      <div class="nav-stat"><b id="nav-eta">–</b><span>przyjazd</span></div>
      <div class="nav-stat"><b id="nav-speed">–</b><span>km/h</span></div>
      <button class="icon-btn" id="nav-voice" title="Głos" aria-label="Głos">${ic('volume-2')}</button>
      <button class="icon-btn" id="nav-center" title="Wyśrodkuj" aria-label="Wyśrodkuj">${ic('locate-fixed')}</button>
      <button class="btn danger" id="nav-stop">Zakończ</button>
    </div>`;
  document.body.appendChild(ov);
  N.map = createMap($('#nav-map'));
  N.layer = L.layerGroup().addTo(N.map);
  N.offCrew = people ? crewLayer(N.map, people) : null;
  N.trip = { t0: Date.now(), dist: 0, moving: 0, bends: 0, lean: 0, last: null, turn: 0 };
  N.map.on('dragstart', () => { N.follow = false; $('#nav-center').classList.add('on'); });
  $('#nav-stop').addEventListener('click', finish);
  $('#nav-voice').addEventListener('click', () => { N.voice = !N.voice; $('#nav-voice').innerHTML = ic(N.voice ? 'volume-2' : 'volume-x'); if (!N.voice) speechSynthesis?.cancel(); });
  $('#nav-center').addEventListener('click', () => { N.follow = true; $('#nav-center').classList.remove('on'); if (N.pos) N.map.setView([N.pos[1], N.pos[0]], 16); });
  try { N.wake = await navigator.wakeLock?.request('screen'); } catch { /* brak */ }
  document.addEventListener('visibilitychange', rewake);

  // jeśli jesteś daleko od startu – najpierw dojazd do trasy
  try {
    const me = await new Promise((res) => navigator.geolocation.getCurrentPosition((p) => res([p.coords.longitude, p.coords.latitude]), () => res(null), { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 }));
    if (me && haversine(me, input[0]) > 300) { N.input = [me, ...input]; N.radiuses = [100, ...N.radiuses]; }
  } catch { /* bez pozycji startujemy od początku trasy */ }
  try {
    setRoute(await fetchRoute(N.input, N.radiuses, N.prefs));
  } catch (e) { toast('Nie udało się pobrać wskazówek: ' + errMsg(e), true, 6000); stopNav(); return; }
  speak('Ruszamy. ' + (N.steps[0]?.instruction || ''));
  N.watch = navigator.geolocation.watchPosition(onPos, (e) => {
    if (e.code === 1) { toast('Zezwól na lokalizację, żeby nawigować', true, 6000); stopNav(); }
  }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}

function setRoute(rt) {
  N.route = rt;
  N.steps = rt.steps;
  N.cum = cumulative(rt.coords);
  N.idx = 0; N.spoken = {}; N.off = 0;
  N.layer.clearLayers();
  N.line = drawTrace(N.layer, rt.coords, { weight: 8 });
  const e = rt.coords[rt.coords.length - 1];
  L.marker([e[1], e[0]], { icon: pinIcon('end') }).addTo(N.layer);
  if (!N.pos) N.map.fitBounds(N.line.getBounds(), { padding: [40, 40] });
  updateUi();
}

// Zapis przejazdu: dystans, czas w ruchu, zakręty i pochylenie szacowane z GPS (prędkość × tempo skrętu)
function track(p) {
  const T = N.trip; if (!T || p.coords.accuracy > 60) return;
  const cur = { c: [p.coords.longitude, p.coords.latitude], t: p.timestamp || Date.now(), v: p.coords.speed, h: p.coords.heading };
  const a = T.last; T.last = cur;
  if (!a) return;
  const dt = (cur.t - a.t) / 1000, d = haversine(a.c, cur.c);
  if (dt <= 0 || dt > 30 || d / dt > 85) return; // przerwa albo skok GPS
  const v = cur.v ?? d / dt;
  if (v < 1.5) return;
  T.dist += d; T.moving += dt;
  // co ok. 15 km zapamiętaj punkt, żeby rozpoznać odwiedzone państwa
  if (!T.trail?.length || haversine(T.trail[T.trail.length - 1], cur.c) > 15000) (T.trail ||= []).push(cur.c);
  if (cur.h == null || a.h == null || isNaN(cur.h) || isNaN(a.h) || v < 5) { T.turn = 0; return; }
  let dh = cur.h - a.h; if (dh > 180) dh -= 360; if (dh < -180) dh += 360;
  const lean = (Math.atan((v * Math.abs(dh) * Math.PI) / 180 / dt / 9.81) * 180) / Math.PI;
  if (dt < 3 && lean < 55) { T.buf = [...(T.buf || []), lean].slice(-3); if (T.buf.length === 3) T.lean = Math.max(T.lean, T.buf.reduce((x, y) => x + y) / 3); }
  if (Math.abs(dh) < 2 || Math.sign(dh) !== Math.sign(T.turn || dh)) { if (Math.abs(T.turn) >= 30) T.bends++; T.turn = 0; } else T.turn += dh;
}

async function finish() {
  const T = N.trip;
  stopNav();
  if (!T || T.dist < 1000) return;
  if (T.last) (T.trail ||= []).push(T.last.c);
  const st = settings.get('stats') || {};
  const lean = Math.round(T.lean);
  const next = { km: Math.round(((st.km || 0) + T.dist / 1000) * 10) / 10, rides: (st.rides || 0) + 1, bends: (st.bends || 0) + T.bends, lean: Math.max(st.lean || 0, lean), h: Math.round(((st.h || 0) + T.moving / 3600) * 100) / 100 };
  settings.set('stats', next);
  const up = newRanks(st, next);
  document.dispatchEvent(new Event('statschange'));
  document.dispatchEvent(new CustomEvent('tripdone', { detail: { km: T.dist / 1000, trail: T.trail } }));
  await modal(`${mascotSays('Dobra jazda! Dopisuję do Twojego garażu.', { size: 92, cls: 'center' })}
    <h3 style="text-align:center">Koniec trasy</h3>
    <div class="big-stats"><div><b>${fmtKm(T.dist)}</b><span>przejechane</span></div><div><b>${fmtTime(T.moving)}</b><span>w ruchu</span></div><div><b>${T.bends}</b><span>zakrętów</span></div><div><b>${lean ? '~' + lean + '°' : '–'}</b><span>pochylenie</span></div></div>
    ${up.map((r) => `<div class="rk-up">${ic(r.icon)}<span><small>Nowa ranga!</small><b>${esc(r.name)}</b></span></div>`).join('')}
    <p class="small muted" style="text-align:center">Pochylenie to szacunek z GPS.</p>
    <div class="modal-actions"><button class="btn primary" data-result="ok">Super</button></div>`);
}

async function rewake() { if (document.visibilityState === 'visible' && $('#nav')) { try { N.wake = await navigator.wakeLock?.request('screen'); } catch { /* brak */ } } }

function onPos(p) {
  const pos = [p.coords.longitude, p.coords.latitude];
  N.pos = pos;
  track(p);
  if (!N.me) N.me = L.marker([pos[1], pos[0]], { icon: L.divIcon({ className: 'nav-me', html: '<i></i>', iconSize: null }), zIndexOffset: 1000 }).addTo(N.map);
  else N.me.setLatLng([pos[1], pos[0]]);
  if (p.coords.heading != null && !isNaN(p.coords.heading)) N.me.getElement()?.style.setProperty('--hd', `${p.coords.heading}deg`);
  $('#nav-speed').textContent = p.coords.speed != null ? Math.round(p.coords.speed * 3.6) : '–';
  if (N.follow) N.map.setView([pos[1], pos[0]], Math.max(N.map.getZoom(), 15), { animate: true });
  if (!N.route) return;

  // pozycja na trasie: szukamy w oknie przed nami (żeby pętle i przecięcia nie myliły)
  const c = N.route.coords;
  const from = Math.max(0, N.idx - 20), to = Math.min(c.length, N.idx + 400);
  let best = N.idx, bd = Infinity;
  for (let i = from; i < to; i++) { const d = haversine(c[i], pos); if (d < bd) { bd = d; best = i; } }
  if (bd > 300) { const gi = nearestIndex(c, pos); const gd = haversine(c[gi], pos); if (gd < bd) { bd = gd; best = gi; } }
  N.idx = Math.max(N.idx, best);

  // zjechanie z trasy → przelicz
  N.off = bd > 70 ? N.off + 1 : 0;
  if (N.off >= 4 && !N.rerouting) reroute(pos);
  updateUi();
}

async function reroute(pos) {
  N.rerouting = true;
  $('#nav-instr').textContent = 'Przeliczam trasę…';
  speak('Przeliczam trasę');
  try {
    // zostaw punkty trasy, których jeszcze nie minęliśmy
    const c = N.route.coords;
    const rest = N.input.filter((pt, i) => i > 0 && nearestIndex(c, pt) > N.idx);
    const input = [pos, ...(rest.length ? rest : [N.input[N.input.length - 1]])];
    N.input = input;
    N.radiuses = input.map((_, i) => (i === 0 ? 100 : 1500));
    setRoute(await fetchRoute(input, N.radiuses, N.prefs));
  } catch (e) { toast('Nie udało się przeliczyć: ' + errMsg(e), true); }
  N.rerouting = false; N.off = 0;
}

function updateUi() {
  const rt = N.route;
  if (!rt) return;
  const done = N.cum[N.idx] || 0;
  const left = Math.max(0, rt.distance - done);
  $('#nav-left').textContent = fmtKm(left);
  const eta = new Date(Date.now() + (rt.duration * left) / Math.max(1, rt.distance) * 1000);
  $('#nav-eta').textContent = eta.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  // następny manewr: pierwszy krok kończący się przed nami
  let k = N.steps.findIndex((st) => st.way_points[0] >= N.idx && st.type !== 11);
  if (k < 0) k = N.steps.length - 1;
  const st = N.steps[k];
  if (!st) return;
  const dist = Math.max(0, (N.cum[st.way_points[0]] || 0) - done);
  const arrive = st.type === 10;
  $('#nav-arrow').textContent = ARROWS[st.type] ?? '↑';
  $('#nav-dist').textContent = arrive && dist < 40 ? 'Jesteś na miejscu!' : fmtDist(dist);
  $('#nav-instr').textContent = st.instruction || '';
  const nx = N.steps[k + 1];
  const nb = $('#nav-next');
  if (nx && nx.type !== 10 && (nx.way_points[0] - st.way_points[0]) < 60 && dist < 600) { nb.hidden = false; nb.textContent = `Potem ${ARROWS[nx.type] || ''} ${nx.instruction}`; }
  else nb.hidden = true;
  // komunikaty głosowe: 800 m, 250 m, teraz
  const key = (t) => `${k}-${t}`;
  if (dist < 900 && dist > 600 && !N.spoken[key('far')] && !arrive) { N.spoken[key('far')] = 1; speak(`Za ${fmtDist(dist)}: ${st.instruction}`); }
  else if (dist < 300 && dist > 120 && !N.spoken[key('near')]) { N.spoken[key('near')] = 1; speak(`Za ${fmtDist(dist)}: ${st.instruction}`); }
  else if (dist <= 60 && !N.spoken[key('now')]) { N.spoken[key('now')] = 1; speak(arrive ? 'Jesteś na miejscu. Szerokości!' : st.instruction); }
}

export function stopNav() {
  if (N.watch != null) navigator.geolocation.clearWatch(N.watch);
  N.watch = null;
  try { speechSynthesis?.cancel(); } catch { /* brak */ }
  try { N.wake?.release(); } catch { /* brak */ }
  document.removeEventListener('visibilitychange', rewake);
  N.offCrew?.(); N.offCrew = null; N.trip = null;
  try { N.map?.remove(); } catch { /* brak */ }
  N.map = null; N.me = null; N.route = null; N.pos = null; N.follow = true;
  $('#nav')?.remove();
}
