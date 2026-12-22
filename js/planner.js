// Ekran planowania: mapa, wybór punktów, warianty tras, ciekawe miejsca, eksport, zapis i przejazdy
/* global L */
import { ic } from './icons.js';
import { $, $$, esc, toast, errMsg, modal, winkles, loading } from './ui.js';
import { createMap, pinIcon, poiIcon, drawRoute, LAYERS, store } from './map.js';
import { search, reverse } from './geocode.js';
import { planAB, planLoop, routeThrough, insertionIndex, STYLES } from './routing.js';
import { findPois, CATEGORIES, wikiUrl, SERVICE_CATS } from './pois.js';
import { googleMapsUrl, mapyComUrl, toGpx, shareOrDownloadGpx } from './export.js';
import { fmtKm, fmtTime, simplify, nearestIndex, haversine, curvature, winkleRating } from './geo.js';
import * as api from './supa.js';
import * as settings from './settings.js';
import { REQ } from './intercom.js';
import { startNav } from './nav.js';
import { myCrews, hasCrew, proposePlan, linkPlan } from './crew.js';
import { drawTrace, traceOf, legend, shareCard } from './trace.js';
import { mountMemories, flyPhotos } from './memories.js';
import { rideWeather, weatherHtml, elevation, elevationHtml, bindElevation } from './weather.js';
import { startFlyover, stopFlyover } from './flyover.js';
import { bikeStyle, mascotSvg } from './mascot.js';

const ME = () => ({ isMe: true, name: 'Moja lokalizacja' });

const P = {
  map: null, routeLayer: null, markerLayer: null, poiLayer: null, meMarker: null,
  mode: 'ab', wxWhen: 'tomorrow',
  points: [ME(), null],          // [start, ...przystanki, cel]
  loopStart: ME(),
  loopKind: 'distance', loopValues: { distance: 150, time: 180, radius: 50 }, loopDir: null,
  style: 'curvy',
  results: [], sel: 0,
  pois: [], poiFilter: 'all', addedPois: [],
  me: null,
  saved: null, // zapisany rekord trasy (jeśli już zapisana)
  ctx: null,   // { user, profile, openRide }
};

const LOOP_RANGES = {
  distance: { min: 30, max: 500, step: 10, fmt: (v) => `${v} km` },
  time: { min: 30, max: 600, step: 15, fmt: (v) => (v >= 60 ? `${Math.floor(v / 60)} h${v % 60 ? ' ' + (v % 60) : ''}` : `${v} min`) },
  radius: { min: 10, max: 150, step: 5, fmt: (v) => `${v} km` },
};

export function initPlanner(ctx) {
  P.ctx = ctx;
  P.map = createMap($('#map'));
  P.map.setLayer(settings.get('map.layer'));
  if (!settings.get('loc.useMe')) { P.points[0] = null; P.loopStart = null; }
  P.loopValues.distance = +settings.get('plan.loopKm') || 150;
  $('#avoid-tolls').checked = !!settings.get('plan.avoidTolls');
  $('#avoid-ferries').checked = !!settings.get('plan.avoidFerries');
  settings.onChange(onSetting);
  if (!matchMedia('(pointer: coarse)').matches) L.control.zoom({ position: 'bottomleft' }).addTo(P.map);
  P.routeLayer = L.layerGroup().addTo(P.map);
  P.markerLayer = L.layerGroup().addTo(P.map);
  P.poiLayer = L.layerGroup().addTo(P.map);

  // Tryb
  $$('#plan-mode button').forEach((b) => b.addEventListener('click', () => {
    P.mode = b.dataset.mode;
    $$('#plan-mode button').forEach((x) => x.classList.toggle('on', x === b));
    $('#ab-fields').hidden = P.mode !== 'ab';
    $('#loop-fields').hidden = P.mode !== 'loop';
    $('#planner').classList.remove('collapsed');
    renderMarkers();
  }));
  $('#planner-toggle').addEventListener('click', () => $('#planner').classList.toggle('collapsed'));

  // Styl
  const savedStyle = settings.get('plan.style');
  if (savedStyle && STYLES[savedStyle]) P.style = savedStyle;
  $$('#style button').forEach((b) => {
    b.classList.toggle('on', b.dataset.style === P.style);
    b.addEventListener('click', () => {
      P.style = b.dataset.style;
      $$('#style button').forEach((x) => x.classList.toggle('on', x === b));
    });
  });

  // Pętla
  $$('#loop-kind button').forEach((b) => b.addEventListener('click', () => {
    P.loopKind = b.dataset.kind;
    $$('#loop-kind button').forEach((x) => x.classList.toggle('on', x === b));
    syncSlider();
  }));
  $('#loop-value').addEventListener('input', (e) => {
    P.loopValues[P.loopKind] = +e.target.value;
    $('#loop-out').textContent = LOOP_RANGES[P.loopKind].fmt(+e.target.value);
  });
  $$('#loop-dir button').forEach((b) => b.addEventListener('click', () => {
    P.loopDir = b.dataset.dir === '' ? null : +b.dataset.dir;
    $$('#loop-dir button').forEach((x) => x.classList.toggle('on', x === b));
  }));
  syncSlider();

  $('#add-stop').addEventListener('click', () => {
    P.points.splice(P.points.length - 1, 0, null);
    renderPoints();
    const inputs = $$('#points input');
    inputs[inputs.length - 2]?.focus();
  });
  $('#go').addEventListener('click', go);
  $('#swap').addEventListener('click', () => { P.points.reverse(); renderPoints(); renderMarkers(); });
  $$('#quick-loops button').forEach((b) => b.addEventListener('click', () => {
    P.loopKind = 'distance'; P.loopValues.distance = +b.dataset.q;
    $$('#loop-kind button').forEach((x) => x.classList.toggle('on', x.dataset.kind === 'distance'));
    syncSlider(); go();
  }));
  $('#locate').addEventListener('click', () => locate(true));
  $('#layers').addEventListener('click', chooseLayer);
  bindSheet();
  // palec na mapie: koniec śledzenia pozycji, a panel zwija się, żeby było widać trasę
  P.map.on('dragstart', () => { P.moved = true; if (P.results.length && !narrowOff()) sheetSize('mini'); });

  P.map.on('click', onMapClick);

  renderPoints();
  renderLoopStart();
  locate(false);
  if (settings.get('loc.follow')) startFollow();
  if (settings.get('map.wakeLock')) wake(true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && settings.get('map.wakeLock')) wake(true); });
}

// ---------------- Reakcja na zmiany ustawień ----------------
function onSetting(path, v) {
  if (path === 'map.layer') P.map.setLayer(v);
  else if (path === 'plan.style' && STYLES[v]) { P.style = v; $$('#style button').forEach((x) => x.classList.toggle('on', x.dataset.style === v)); }
  else if (path === 'plan.avoidTolls') $('#avoid-tolls').checked = !!v;
  else if (path === 'plan.avoidFerries') $('#avoid-ferries').checked = !!v;
  else if (path === 'plan.loopKm') { P.loopValues.distance = +v; if (P.loopKind === 'distance') syncSlider(); }
  else if (path === 'loc.follow') { if (v) startFollow(); else stopFollow(); }
  else if (path === 'map.wakeLock') wake(v);
  else if (path === 'loc.position') { setMe(v); P.map.setView([v[1], v[0]], 12); }
  else if (path === 'loc.useMe') {
    if (v) { if (!P.points[0]) P.points[0] = ME(); if (!P.loopStart) P.loopStart = ME(); }
    renderPoints(); renderLoopStart();
  }
}

function setMe(me) {
  P.me = me;
  if (!P.meMarker) P.meMarker = L.marker([me[1], me[0]], { icon: L.divIcon({ className: 'me-dot', iconSize: null }), interactive: false }).addTo(P.map);
  else P.meMarker.setLatLng([me[1], me[0]]);
}

let watchId = null;
function startFollow() {
  if (!navigator.geolocation || watchId != null) return;
  watchId = navigator.geolocation.watchPosition(
    (p) => { setMe([p.coords.longitude, p.coords.latitude]); if (!$('#view-plan').hidden && !P.moved && !P.results.length) P.map.panTo([p.coords.latitude, p.coords.longitude], { animate: true }); },
    () => {}, { enableHighAccuracy: true, maximumAge: 5000 },
  );
}
function stopFollow() { if (watchId != null) navigator.geolocation.clearWatch(watchId); watchId = null; }

let wakeLock = null;
async function wake(on) {
  try {
    if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    else { await wakeLock?.release(); wakeLock = null; }
  } catch { /* nieobsługiwane */ }
}

export function invalidate() { setTimeout(() => P.map?.invalidateSize(), 50); }

function syncSlider() {
  const r = LOOP_RANGES[P.loopKind];
  const s = $('#loop-value');
  s.min = r.min; s.max = r.max; s.step = r.step; s.value = P.loopValues[P.loopKind];
  $('#loop-out').textContent = r.fmt(+s.value);
}

// ---------------- Lokalizacja ----------------
function getPosition(timeout = 10000) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Brak GPS w tej przeglądarce'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve([p.coords.longitude, p.coords.latitude]),
      (e) => reject(new Error(e.code === 1 ? 'Lokalizacja jest zablokowana – włącz ją w Ustawienia → Lokalizacja' : 'Nie udało się ustalić lokalizacji – sprawdź GPS')),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 },
    );
  });
}

async function locate(fly) {
  try {
    setMe(await getPosition());
    if (fly) P.moved = false;
    if (fly || (!P.results.length && !P.moved)) P.map.setView([P.me[1], P.me[0]], fly ? 13 : 10);
  } catch (e) { if (fly) toast(e.message, true); }
}

async function resolvePoint(p) {
  if (!p) return null;
  if (p.isMe) {
    const me = P.me || (P.me = await getPosition());
    const lbl = await reverse(me[0], me[1]);
    return { ...p, name: lbl.name, lon: me[0], lat: me[1] };
  }
  return p;
}

// ---------------- Pola wyboru miejsc ----------------
function placeField({ value, placeholder, dot, removable, onPick, onRemove }) {
  const wrap = document.createElement('div');
  wrap.className = 'place-field';
  wrap.innerHTML = `<span class="dot ${dot}"></span>
    <input type="search" enterkeyhint="search" placeholder="${esc(placeholder)}" value="${esc(value?.name || '')}">
    <button class="gps" type="button" title="Moja lokalizacja">${ic('locate-fixed')}</button>
    ${removable ? `<button class="x" type="button" title="Usuń">${ic('x')}</button>` : ''}`;
  const input = $('input', wrap);
  let timer, list;
  const close = () => { list?.remove(); list = null; };
  const show = (items) => {
    close();
    if (!items.length) return;
    list = document.createElement('div');
    list.className = 'suggest';
    list.innerHTML = items.map((it, i) => `<button type="button" data-i="${i}">${esc(it.name)}<small>${esc(it.sub)}</small></button>`).join('');
    list.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const it = items[+b.dataset.i];
      input.value = it.name; close(); onPick(it);
    });
    wrap.appendChild(list);
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 3) return close();
    timer = setTimeout(async () => {
      try { show(await search(q, P.me || mapCenter())); } catch { /* cisza */ }
    }, 350);
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('focus', () => { if (value?.isMe) input.select(); });
  $('.gps', wrap).addEventListener('click', () => { input.value = 'Moja lokalizacja'; onPick(ME()); });
  $('.x', wrap)?.addEventListener('click', onRemove);
  return wrap;
}

const mapCenter = () => { const c = P.map.getCenter(); return [c.lng, c.lat]; };

function renderPoints() {
  const box = $('#points');
  box.innerHTML = '';
  P.points.forEach((p, i) => {
    const first = i === 0, last = i === P.points.length - 1;
    box.appendChild(placeField({
      value: p,
      placeholder: first ? 'Start' : last ? 'Dokąd jedziemy?' : 'Przystanek',
      dot: first ? 'start' : last ? 'end' : 'stop',
      removable: !first && !last,
      onPick: (it) => { P.points[i] = it; renderMarkers(); focusPoint(it); if (last) askPoiPlan(); },
      onRemove: () => { P.points.splice(i, 1); renderPoints(); renderMarkers(); },
    }));
  });
}

function renderLoopStart() {
  const box = $('[data-role="loopstart"]');
  const field = placeField({
    value: P.loopStart, placeholder: 'Skąd startujesz?', dot: 'start',
    onPick: (it) => { P.loopStart = it; renderMarkers(); focusPoint(it); },
  });
  field.dataset.role = 'loopstart';
  box.replaceWith(field);
}

function focusPoint(p) { if (p && !p.isMe) P.map.setView([p.lat, p.lon], Math.max(P.map.getZoom(), 11)); }

function renderMarkers() {
  P.markerLayer.clearLayers();
  const add = (p, type) => { if (p && !p.isMe && p.lat != null) L.marker([p.lat, p.lon], { icon: pinIcon(type) }).bindTooltip(esc(p.name)).addTo(P.markerLayer); };
  if (P.mode === 'ab') P.points.forEach((p, i) => add(p, i === 0 ? 'start' : i === P.points.length - 1 ? 'end' : 'stop'));
  else add(P.loopStart, 'start');
}

async function onMapClick(e) {
  const { lat, lng } = e.latlng;
  const btns = P.mode === 'ab'
    ? `<button class="btn sm" data-set="start"><i class="dotc start"></i> Start</button><button class="btn sm" data-set="stop"><i class="dotc stop"></i> Przystanek</button><button class="btn sm primary" data-set="end"><i class="dotc end"></i> Cel</button>`
    : `<button class="btn sm primary" data-set="loop"><i class="dotc start"></i> Start pętli</button>`;
  const div = document.createElement('div');
  div.innerHTML = `<div class="small muted" style="margin-bottom:8px">${lat.toFixed(5)}, ${lng.toFixed(5)}</div><div class="row wrap">${btns}</div>`;
  const pop = L.popup({ closeButton: false }).setLatLng(e.latlng).setContent(div).openOn(P.map);
  div.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-set]'); if (!b) return;
    P.map.closePopup(pop);
    const lbl = await reverse(lng, lat);
    const pt = { name: lbl.name, sub: lbl.sub, lon: lng, lat };
    const k = b.dataset.set;
    if (k === 'start') P.points[0] = pt;
    else if (k === 'end') { P.points[P.points.length - 1] = pt; setTimeout(askPoiPlan, 50); }
    else if (k === 'stop') P.points.splice(P.points.length - 1, 0, pt);
    else P.loopStart = pt;
    if (k === 'loop') renderLoopStart(); else renderPoints();
    renderMarkers();
  });
}

function chooseLayer() {
  const html = `<h3>Podkład mapy</h3>` + Object.entries(LAYERS).map(([k, l]) =>
    `<div class="layer-opt ${P.map.layerKey === k ? 'on' : ''}" data-result="${k}"><b>${esc(l.name)}</b><span class="small muted">${esc(l.desc)}</span></div>`).join('');
  modal(html).then((k) => { if (k) { P.map.setLayer(k); settings.set('map.layer', k); const sel = $('[data-set="map.layer"]'); if (sel) sel.value = k; } });
}

// ---------------- Wyznaczanie trasy ----------------
function prefs() {
  return { avoidTolls: $('#avoid-tolls').checked, avoidFerries: $('#avoid-ferries').checked };
}

function openSheet(html) {
  if ($('#sheet').hidden) sheetSize('mid');
  $('#sheet').hidden = false;
  $('#sheet-content').innerHTML = html;
  $('#view-plan').classList.add('has-sheet');
}
// Zamknięcie trasy i start nowego planowania
export function resetPlan(keepStart = true, focus = true) {
  stopFlyover();
  poiToken++;
  P.results = []; P.sel = 0; P.pois = []; P.addedPois = []; P.saved = null; P.poiPlan = null; P.editRide = null;
  $('#planner').classList.remove('editing');
  P.routeLayer.clearLayers(); P.poiLayer.clearLayers();
  const start = keepStart ? P.points[0] : (settings.get('loc.useMe') ? ME() : null);
  P.points = [start, null];
  renderPoints();
  renderMarkers();
  closeSheet();
  $('#planner').classList.remove('collapsed');
  if (focus && P.mode === 'ab') setTimeout(() => $$('#points input')[1]?.focus(), 50);
}

export function closeSheet() {
  $('#sheet').hidden = true;
  $('#view-plan').classList.remove('has-sheet', 'sheet-mini');
}

async function go() {
  const btn = $('#go');
  btn.disabled = true;
  P.saved = null;
  P.addedPois = [];
  P.pois = [];
  P.poiLayer.clearLayers();
  const progress = (t) => { openSheet(loading(t)); };
  try {
    progress('Ustalam punkty…');
    let results;
    if (P.mode === 'ab') {
      const pts = await Promise.all(P.points.map(resolvePoint));
      if (pts.some((p) => !p)) throw new Error('Uzupełnij start i cel (albo usuń pusty przystanek)');
      P.resolved = pts;
      results = await planAB(pts.map((p) => [p.lon, p.lat]), P.style, prefs(), progress);
      results.forEach((r) => { r.kind = 'ab'; r.stops = pts; });
    } else {
      const s = await resolvePoint(P.loopStart);
      if (!s) throw new Error('Wybierz miejsce startu');
      P.resolved = [s];
      results = await planLoop([s.lon, s.lat], P.loopKind, P.loopValues[P.loopKind], P.style, prefs(), P.loopDir, progress);
      results.forEach((r) => { r.kind = 'loop'; r.stops = [s]; });
    }
    if (!results.length) throw new Error('Nie znalazłem trasy');
    P.results = results;
    P.sel = 0;
    $('#planner').classList.add('collapsed');
    drawResults(true);
    renderSheet();
    loadPois();
  } catch (e) {
    openSheet(`<div class="sheet-top"><span class="muted small">Nie udało się</span><button class="icon-btn" id="close-route" aria-label="Zamknij">${ic('x')}</button></div><div class="notice">${esc(errMsg(e))}</div>`);
    $('#close-route').addEventListener('click', closeSheet);
  } finally {
    btn.disabled = false;
  }
}

function drawResults(fit) {
  hover(null);
  P.routeLayer.clearLayers();
  P.results.forEach((r, i) => { if (i !== P.sel) drawRoute(P.routeLayer, r.coords, { active: false, onClick: () => select(i) }); });
  const cur = P.results[P.sel];
  const line = drawTrace(P.routeLayer, cur.coords);
  P.line = line;
  if (fit) fitRoute();
  // znaczniki: start/meta/przystanki + dodane miejsca
  P.markerLayer.clearLayers();
  const s = cur.coords[0], e = cur.coords[cur.coords.length - 1];
  L.marker([s[1], s[0]], { icon: pinIcon('start') }).addTo(P.markerLayer);
  if (cur.kind === 'ab') L.marker([e[1], e[0]], { icon: pinIcon('end') }).addTo(P.markerLayer);
  (cur.stops || []).slice(1, -1).forEach((p) => L.marker([p.lat, p.lon], { icon: pinIcon('stop') }).bindTooltip(esc(p.name)).addTo(P.markerLayer));
}

// ---------------- Wysokość panelu z trasą (telefon): mini / normalna / pełna ----------------
const narrowOff = () => window.innerWidth >= 900;
function sheetSize(size) {
  const sh = $('#sheet');
  sh.classList.toggle('mini', size === 'mini');
  sh.classList.toggle('full', size === 'full');
  $('#view-plan').classList.toggle('sheet-mini', size === 'mini');
  if (size === 'mini') sh.scrollTop = 0;
}
function bindSheet() {
  const grab = $('#sheet .grab'), order = ['mini', 'mid', 'full'];
  const cur = () => ($('#sheet').classList.contains('mini') ? 0 : $('#sheet').classList.contains('full') ? 2 : 1);
  let y0 = null;
  grab.addEventListener('pointerdown', (e) => { y0 = e.clientY; grab.setPointerCapture(e.pointerId); });
  grab.addEventListener('pointercancel', () => { y0 = null; });
  grab.addEventListener('pointerup', (e) => {
    if (y0 == null) return;
    const d = e.clientY - y0; y0 = null;
    if (Math.abs(d) < 12) sheetSize(cur() === 1 ? 'full' : 'mid');
    else sheetSize(order[Math.max(0, Math.min(2, cur() + (d < 0 ? 1 : -1)))]);
  });
}
// Ile dołu mapy zasłania panel (docelowo, po animacji)
function sheetCover() {
  const sh = $('#sheet');
  const max = parseFloat(getComputedStyle(sh).getPropertyValue('--mini')) || 270;
  return !sh.hidden && sh.classList.contains('mini') ? max : window.innerHeight * 0.5;
}

function fitRoute() {
  const wide = narrowOff();
  P.map.stop();
  P.map.fitBounds(P.line.getBounds(), { paddingTopLeft: wide ? [470, 40] : [30, 90], paddingBottomRight: wide ? [470, 40] : [30, sheetCover() + 20] });
}
// Punkt na środek widocznej części mapy, a nie pod panelem
function showPoint(lat, lon, zoom) {
  P.map.stop();
  const dy = narrowOff() ? 0 : (sheetCover() - 80) / 2;
  P.map.setView(P.map.unproject(P.map.project([lat, lon], zoom).add([0, dy]), zoom), zoom);
}

function select(i) {
  stopFlyover();
  if ($('#sheet').classList.contains('full')) sheetSize('mid');
  if (i === P.sel) return fitRoute();
  const left = $('.variants')?.scrollLeft || 0;
  P.sel = i;
  P.saved = null;
  P.addedPois = [];
  drawResults(true);
  renderSheet();
  const row = $('.variants'), on = $('.variant.on');
  if (row && on) { row.scrollLeft = left; row.scrollTo({ left: on.offsetLeft - row.offsetLeft - 20, behavior: 'smooth' }); }
  loadPois();
}

function cumulative(coords) {
  const c = [0];
  for (let i = 1; i < coords.length; i++) c.push(c[i - 1] + haversine(coords[i - 1], coords[i]));
  return c;
}

function renderSheet() {
  const r = P.results[P.sel];
  const variants = P.results.length > 1 ? `<div class="variants">${P.results.map((v, i) => `
    <button class="variant ${i === P.sel ? 'on' : ''}" data-v="${i}">
      <b>${esc(v.label)}</b>
      <div class="meta">${fmtKm(v.distance)} · ${fmtTime(v.duration)}</div>
      ${winkles(v.winkle)}
    </button>`).join('')}</div>` : `<h3 style="margin-bottom:8px">${esc(r.label)}</h3>`;

  const pct = (x) => `${Math.round(x * 100)}%`;
  const ed = P.editRide;
  const diffKm = ed ? (r.distance - ed.baseDistance) / 1000 : 0;
  const editBanner = ed ? `<div class="edit-banner">${ic('pencil')} <b>Edytujesz trasę przejazdu „${esc(ed.title)}”</b>
      <span>Dodaj przystanki w panelu u góry (albo kliknij mapę) i naciśnij „Wyznacz trasę”, albo dodaj ciekawe miejsca poniżej.
      ${Math.abs(diffKm) >= 0.5 ? `<br>Względem obecnej trasy: <b>${diffKm > 0 ? '+' : ''}${Math.round(diffKm)} km</b>` : '<br>Na razie bez zmian względem obecnej trasy.'}</span></div>` : '';
  const html = `${editBanner}<div class="sheet-top"><span class="muted small">${r.kind === 'loop' ? `${ic('repeat')} Pętla` : `${ic('flag')} Trasa do celu`}</span>
      <span class="row"><button class="btn sm" id="new-route">${ic('plus')} Nowa trasa</button><button class="icon-btn" id="close-route" aria-label="Zamknij trasę">${ic('x')}</button></span></div>
    ${variants}
    <div class="big-stats">
      <div><b>${fmtKm(r.distance)}</b><span>dystans</span></div>
      <div><b>${fmtTime(r.duration)}</b><span>czas jazdy</span></div>
      <div><b>${traceOf(r.coords).bends}</b><span>zakrętów</span></div>
      <div><b>${String(r.winkle).replace('.', ',')}<i>/5</i></b><span>krętość</span></div>
    </div>
    ${r.unpaved > 0.03 ? `<div class="notice small" style="margin-bottom:10px">Uwaga: ok. ${pct(r.unpaved)} trasy to drogi nieutwardzone.</div>` : ''}
    ${fuelHint(r)}
    <div class="cta">
      <button class="btn nav-btn" id="nav-start">${ic('navigation')} Nawiguj</button>
      <button class="btn" id="fly-start">${ic('play')} Podgląd jazdy</button>
    </div>
    ${P.editRide ? `<div class="cta"><button class="btn" id="edit-cancel">Anuluj edycję</button>
      <button class="btn primary" id="edit-submit">${P.editRide.organizer ? 'Zapisz trasę' : 'Zaproponuj zmianę'}</button></div>`
    : `<button class="btn primary block" id="make-ride">${ic('motorbike')} Utwórz wspólny przejazd</button>${hasCrew() ? `<button class="btn block" id="propose-crew" style="margin-top:8px">${ic('users')} Zaproponuj ekipie</button>` : ''}`}
    <div class="tiles">
      <a target="_blank" rel="noopener" id="ex-google">${ic('map')}<span>Google</span></a>
      <a target="_blank" rel="noopener" id="ex-mapy">${ic('map-pinned')}<span>Mapy.com</span></a>
      <button id="ex-gpx">${ic('download')}<span>GPX</span></button>
      <button id="ex-img">${ic('image-down')}<span>Obrazek</span></button>
      ${P.editRide ? '' : `<button id="save-route" class="${P.saved ? 'on' : ''}">${ic(P.saved ? /*ic*/'check' : 'star')}<span>${P.saved ? 'Zapisana' : 'Zapisz'}</span></button>`}
    </div>
    ${P.saved?.id && !P.editRide ? '<div id="route-mem"></div>' : ''}
    ${legend()}
    <div id="elev-box" class="sk-box"></div>
    <div class="section-title"><span>${ic('cloud-sun')} Pogoda na trasie</span></div>
    <div class="chips" id="wx-when">${WX_WHEN.map(([k, l]) => `<button data-w="${k}" class="${P.wxWhen === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="wx-box"></div>
    <div class="section-title"><span>${ic('sparkles')} Ciekawe po drodze</span>${r.kind === 'ab' ? `<button class="link" id="poi-plan">${poiPlan().mode === 'none' ? 'ustaw' : `do +${poiPlan().km} km`} ${ic('pencil')}</button>` : ''}</div>
    <div class="chips" id="poi-filter">
      <button data-f="all" class="${P.poiFilter === 'all' ? 'on' : ''}">Wszystko</button>
      ${Object.entries(CATEGORIES).map(([k, c]) => `<button data-f="${k}" class="${P.poiFilter === k ? 'on' : ''}">${c.icon} ${esc(c.label)}</button>`).join('')}
    </div>
    <div id="poi-list">${P.pois.length ? '' : loading('Szukam ciekawych miejsc wzdłuż trasy…')}</div>`;
  openSheet(html);
  P.shots = [];
  if (P.saved?.id && !P.editRide) mountMemories($('#route-mem'), { route: P.saved.id, coords: r.coords }, P.routeLayer, (l) => { P.shots = l; });

  $$('.variant').forEach((b) => b.addEventListener('click', () => select(+b.dataset.v)));
  $('#close-route').addEventListener('click', () => resetPlan(true));
  $('#new-route').addEventListener('click', () => resetPlan(true));
  updateExportLinks();
  $('#ex-gpx').addEventListener('click', () => {
    const name = routeName();
    shareOrDownloadGpx(name, toGpx(name, r, r.stops.slice(1, r.kind === 'ab' ? -1 : undefined), P.addedPois));
  });
  $('#save-route')?.addEventListener('click', () => saveCurrent(true));
  $('#make-ride')?.addEventListener('click', makeRide);
  $('#propose-crew')?.addEventListener('click', async () => { const r = await saveCurrent(false); if (r) proposePlan(r); });
  $('#edit-submit')?.addEventListener('click', submitEdit);
  $('#ex-img').addEventListener('click', async () => {
    const b = $('#ex-img'); b.disabled = true;
    try { await shareCard({ name: routeName(), coords: r.coords, distance: r.distance, duration: r.duration, winkle: r.winkle, mascot: mascotSvg({ size: 220 }) }, { onSaved: () => toast('Obrazek zapisany') }); }
    catch (e) { toast(errMsg(e), true); } finally { b.disabled = false; }
  });
  $('#fly-start').addEventListener('click', () => {
    $('#view-plan').classList.add('flying');
    P.map.invalidateSize();
    startFlyover(P.map, r.coords, { color: bikeStyle(P.ctx.profile).color,
      pois: [...flyPhotos(P.shots), ...(P.addedPois.length ? P.addedPois : P.pois.filter((p) => p.off < 1200)).map((p) => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon, icon: CATEGORIES[p.cat]?.icon }))],
      onEnd: () => { $('#view-plan').classList.remove('flying'); if (P.results.length) fitRoute(); } });
  });
  $('#fuel-find')?.addEventListener('click', () => { P.poiFilter = 'fuel'; $(`#poi-filter [data-f="fuel"]`)?.click(); $('#poi-filter')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $$('#wx-when button').forEach((b) => b.addEventListener('click', () => { P.wxWhen = b.dataset.w; $$('#wx-when button').forEach((x) => x.classList.toggle('on', x === b)); loadWeather(r); }));
  loadWeather(r); loadElevation(r);
  $('#nav-start').addEventListener('click', () => startNav({ input: r.input, radiuses: r.radiuses, prefs: { ...prefs(), avoidHighways: P.style !== 'fast' }, title: routeName() }));
  $('#edit-cancel')?.addEventListener('click', cancelEdit);
  $('#poi-plan')?.addEventListener('click', () => askPoiPlan(true));
  $$('#poi-filter button').forEach((b) => b.addEventListener('click', () => {
    P.poiFilter = b.dataset.f;
    if (SERVICE_CATS.includes(P.poiFilter) && !P.servicesLoaded) loadServices();
    $$('#poi-filter button').forEach((x) => x.classList.toggle('on', x === b));
    renderPois();
  }));
  if (P.pois.length) renderPois();
}

function mustStops() {
  const r = P.results[P.sel];
  const stops = r.kind === 'ab' ? r.stops.slice(1, -1) : [];
  return [...stops.map((s) => [s.lon, s.lat]), ...P.addedPois.map((p) => [p.lon, p.lat])];
}

// Podpowiedź tankowania na podstawie zasięgu z ustawień
function fuelHint(r) {
  const tank = +settings.get('plan.tankKm') || 0;
  const km = r.distance / 1000;
  if (!tank || km < tank * 0.85) return '';
  const n = Math.max(1, Math.ceil(km / (tank * 0.85)) - 1);
  return `<button class="fuel-hint" id="fuel-find">${ic('fuel')}<span>Przy zasięgu ${tank} km zaplanuj <b>${n} ${n === 1 ? 'tankowanie' : n < 5 ? 'tankowania' : 'tankowań'}</b>, pierwsze przed ${Math.round(tank * 0.85)}. km</span><b>Stacje</b></button>`;
}

// ---------------- Pogoda i wysokość ----------------
const WX_WHEN = [['now', 'Teraz'], ['tomorrow', 'Jutro 9:00'], ['sat', 'Sobota 9:00']];
function wxDate() {
  const d = new Date();
  if (P.wxWhen === 'tomorrow') { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); }
  if (P.wxWhen === 'sat') return new Date(nextSaturday());
  return d;
}
async function loadWeather(r) {
  const box = $('#wx-box'), when = P.wxWhen;
  if (!box) return;
  box.innerHTML = '<div class="sk" style="height:118px"></div>';
  try {
    const w = await rideWeather(r.coords, r.duration, wxDate());
    if (box.isConnected && when === P.wxWhen) box.innerHTML = weatherHtml(w);
  } catch { if (box.isConnected) box.innerHTML = '<p class="small muted">Prognoza jest chwilowo niedostępna.</p>'; }
}
async function loadElevation(r) {
  const box = $('#elev-box');
  if (!box) return;
  box.innerHTML = '<div class="sk" style="height:110px"></div>';
  try {
    const el = await elevation(r.coords);
    if (!box.isConnected) return;
    box.innerHTML = elevationHtml(el, r.coords, r.distance);
    const t = traceOf(r.coords);
    bindElevation(box, el, (f) => hover(f == null ? null : t.pts[Math.round(f * (t.pts.length - 1))]));
  } catch { box.remove(); }
}
let hoverDot = null;
function hover(c) {
  if (!c) { hoverDot?.remove(); hoverDot = null; return; }
  if (!hoverDot) hoverDot = L.circleMarker([c[1], c[0]], { radius: 9, color: '#0B0C0F', weight: 3, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(P.map);
  else hoverDot.setLatLng([c[1], c[0]]);
}

function updateExportLinks() {
  const r = P.results[P.sel];
  const g = $('#ex-google'), m = $('#ex-mapy');
  if (g) g.href = googleMapsUrl(r, mustStops());
  if (m) m.href = mapyComUrl(r, mustStops());
}

function routeName() {
  const r = P.results[P.sel];
  if (r.title) return r.title;
  const a = r.stops[0]?.name || 'Start';
  if (r.kind === 'loop') return `Pętla ${fmtKm(r.distance)} z ${a}`;
  return `${a} → ${r.stops[r.stops.length - 1]?.name || 'Cel'}`;
}

// ---------------- Ciekawe miejsca ----------------
const SIGHT_CATS = ['pass', 'view', 'castle', 'history', 'nature', 'museum'];

function poiPlan() {
  const p = P.poiPlan || {
    mode: settings.get('plan.poiMode'),
    km: +settings.get('plan.poiDetour'),
    cats: settings.get('plan.poiCats') || SIGHT_CATS,
  };
  if (p.cats.includes('view') && !p.cats.includes('pass')) p.cats = ['pass', ...p.cats];
  return p;
}

// Pytanie przy wyborze celu: czy dodać ciekawe miejsca i ile można nadłożyć
async function askPoiPlan(force = false) {
  if (P.mode !== 'ab') return;
  if (!force && !settings.get('plan.poiAsk')) { P.poiPlan = null; return; }
  const cur = poiPlan();
  let km = cur.km || 15;
  const cats = new Set(cur.cats);
  const res = await modal(`<h3>${ic('sparkles')} Ciekawe miejsca po drodze?</h3>
    <p class="small muted" style="margin:-6px 0 10px">Mogę wyszukać widoki, zamki i inne atrakcje przy trasie.</p>
    <label>Mogę nadłożyć łącznie do
      <div class="slider"><input type="range" id="pp-km" min="5" max="100" step="5" value="${km}"><output id="pp-out">${km} km</output></div></label>
    <p class="small muted" style="margin:8px 0 6px">Co Cię interesuje?</p>
    <div class="chips" id="pp-cats">${SIGHT_CATS.map((c) => `<button type="button" data-c="${c}" class="${cats.has(c) ? 'on' : ''}">${CATEGORIES[c].icon} ${esc(CATEGORIES[c].label)}</button>`).join('')}</div>
    <div class="stack" style="margin-top:16px">
      <button class="btn primary" data-result="auto">Dodaj najciekawsze automatycznie</button>
      <button class="btn" data-result="suggest">Pokaż propozycje – wybiorę sam</button>
      <button class="btn ghost" data-result="none">Nie, tylko trasa</button>
    </div>
    <label class="check small" style="margin-top:12px"><input type="checkbox" id="pp-remember"> Zapamiętaj i nie pytaj więcej (zmienisz w Ustawieniach)</label>`,
  {
    onOpen: (body) => {
      $('#pp-km', body).addEventListener('input', (e) => { km = +e.target.value; $('#pp-out', body).textContent = `${km} km`; });
      $$('#pp-cats button', body).forEach((b) => b.addEventListener('click', () => {
        if (cats.has(b.dataset.c) && cats.size > 1) cats.delete(b.dataset.c); else cats.add(b.dataset.c);
        b.classList.toggle('on', cats.has(b.dataset.c));
      }));
    },
  });
  const remember = $('#pp-remember')?.checked;
  if (!res) return;
  P.poiPlan = { mode: res, km, cats: [...cats] };
  settings.set('plan.poiDetour', km);
  settings.set('plan.poiCats', [...cats]);
  if (remember) { settings.set('plan.poiMode', res); settings.set('plan.poiAsk', false); syncSettingInputs(); }
  if (P.results.length && P.results[0].kind === 'ab') loadPois(true);
}

function syncSettingInputs() {
  $$('[data-set]').forEach((el) => { const v = settings.get(el.dataset.set); if (el.type === 'checkbox') el.checked = !!v; else el.value = v; });
}

let poiToken = 0;
async function loadPois(force) {
  const token = ++poiToken;
  const r = P.results[P.sel];
  P.pois = [];
  P.poiLayer.clearLayers();
  const plan = r.kind === 'ab' ? poiPlan() : null;
  if (plan?.mode === 'none' && !force && !r.poiForce) {
    const box = $('#poi-list');
    if (box) {
      box.innerHTML = `<button class="btn block" id="poi-search">${ic('search')} Szukaj ciekawych miejsc przy trasie</button>`;
      $('#poi-search').addEventListener('click', () => { r.poiForce = true; box.innerHTML = loading('Szukam…'); loadPois(true); });
    }
    return;
  }
  // promień poszukiwań: połowa zgody na nadłożenie drogi (tam i z powrotem)
  const radius = plan ? Math.round(Math.min(15000, Math.max(1500, (plan.km * 1000) / 2.6))) : (r.distance > 250000 ? 2000 : 3000);
  try {
    const pois = await findPois(r.coords, { radius, include: plan?.cats || SIGHT_CATS });
    if (token !== poiToken) return;
    const cum = cumulative(r.coords);
    pois.forEach((p) => { p.km = cum[p.idx] / 1000; p.detour = estDetour(p); });
    P.poiSource = pois.source;
    P.pois = plan ? pois.filter((p) => p.detour <= plan.km) : pois;
    P.servicesLoaded = false;
    renderPois();
    if (plan?.mode === 'auto' && !r.autoDone && !P.addedPois.length) { r.autoDone = true; autoAddPois(plan); }
  } catch (e) {
    if (token !== poiToken) return;
    const box = $('#poi-list');
    if (box) box.innerHTML = `<p class="small muted">Nie udało się pobrać miejsc (${esc(errMsg(e))}). <button class="link" id="poi-retry">Spróbuj ponownie</button></p>`;
    $('#poi-retry')?.addEventListener('click', () => { $('#poi-list').innerHTML = loading('Szukam…'); loadPois(true); });
  }
}

async function loadServices() {
  const r = P.results[P.sel];
  P.servicesLoaded = true;
  const box = $('#poi-list');
  if (box) box.innerHTML = loading('Szukam stacji i kawiarni przy trasie…');
  try {
    const extra = await findPois(r.coords, { radius: 1000, include: SERVICE_CATS });
    const cum = cumulative(r.coords);
    extra.forEach((p) => { p.km = cum[p.idx] / 1000; p.detour = estDetour(p); });
    const ids = new Set(P.pois.map((p) => p.id));
    P.pois = [...P.pois, ...extra.filter((p) => !ids.has(p.id))].sort((a, b) => a.idx - b.idx);
  } catch (e) { P.servicesLoaded = false; toast('Nie udało się pobrać: ' + errMsg(e), true); }
  renderPois();
}

// Szacunkowe nadłożenie drogi (km): dojazd i powrót drogami są ok. 1,3× dłuższe niż w linii prostej
const estDetour = (p) => Math.max(0.2, (2 * p.off * 1.3) / 1000);

// Automatycznie: najciekawsze miejsca rozłożone po trasie, w limicie nadłożonych km
async function autoAddPois(plan) {
  const r = P.results[P.sel];
  const cand = P.pois.filter((p) => plan.cats.includes(p.cat)).sort((a, b) => b.rank - a.rank);
  const picked = [];
  let used = 0;
  const minGap = Math.max(5, r.distance / 1000 / 8); // nie za gęsto
  for (const p of cand) {
    if (picked.length >= 6) break;
    if (used + p.detour > plan.km) continue;
    if (picked.some((q) => Math.abs(q.km - p.km) < minGap)) continue;
    picked.push(p);
    used += p.detour;
  }
  if (!picked.length) { toast(`Brak atrakcji w zasięgu ${plan.km} km nadłożenia – zwiększ limit`, false, 4000); return; }
  toast(`Dodaję ${picked.length} ${picked.length === 1 ? 'miejsce' : picked.length < 5 ? 'miejsca' : 'miejsc'} po drodze…`, false, 2000);
  let list = picked.slice();
  for (let attempt = 0; attempt < 3 && list.length; attempt++) {
    const n = await routeWithPois(r, list);
    if (!n) return;
    const extra = (n.distance - r.distance) / 1000;
    if (extra <= plan.km * 1.15 || list.length === 1) {
      if (extra > plan.km * 1.15) { toast(`Najbliższa atrakcja wymaga +${Math.round(extra)} km – pomijam`, false, 4000); return; }
      applyRoute(r, n, list);
      toast(`Dodano ${list.length} ${list.length === 1 ? 'miejsce' : list.length < 5 ? 'miejsca' : 'miejsc'}: +${Math.round(extra)} km do trasy`, false, 4000);
      return;
    }
    // za dużo – usuń najmniej ciekawe
    list = list.sort((a, b) => b.rank - a.rank).slice(0, -1);
  }
}

// Przelicza trasę z wieloma nowymi punktami wstawionymi w kolejności jazdy
async function routeWithPois(r, pois) {
  const wp = r.wayPoints || r.input.map((c) => nearestIndex(r.coords, c));
  const input = [], rad = [];
  const sorted = pois.slice().sort((a, b) => a.idx - b.idx);
  let k = 0;
  r.input.forEach((c, i) => {
    if (i > 0) while (k < sorted.length && sorted[k].idx <= wp[i]) { input.push([sorted[k].lon, sorted[k].lat]); rad.push(300); k++; }
    input.push(c); rad.push(r.radiuses[i]);
  });
  try {
    return await routeThrough(input, { ...prefs(), avoidHighways: P.style !== 'fast' }, rad);
  } catch (e) { toast(errMsg(e), true); return null; }
}

function applyRoute(r, n, added) {
  Object.assign(n, { label: r.label, kind: r.kind, stops: r.stops, shaping: r.shaping, autoDone: true });
  P.results[P.sel] = n;
  P.saved = null;
  P.addedPois.push(...added);
  const cum = cumulative(n.coords);
  P.pois.forEach((x) => { x.idx = nearestIndex(n.coords, [x.lon, x.lat]); x.km = cum[x.idx] / 1000; x.off = haversine(n.coords[x.idx], [x.lon, x.lat]); });
  drawResults(false);
  const scroll = $('#sheet').scrollTop;
  renderSheet();
  $('#sheet').scrollTop = scroll;
}

function renderPois() {
  const box = $('#poi-list');
  if (!box) return;
  P.poiLayer.clearLayers();
  const list = P.pois.filter((p) => (P.poiFilter === 'all' ? !['fuel', 'food'].includes(p.cat) : p.cat === P.poiFilter));
  list.forEach((p) => {
    const c = CATEGORIES[p.cat];
    L.marker([p.lat, p.lon], { icon: poiIcon(c.icon, c.color) })
      .bindPopup(poiPopup(p)).on('popupopen', (e) => bindPoiPopup(e.popup, p))
      .addTo(P.poiLayer);
  });
  if (!list.length) {
    box.innerHTML = `<p class="small muted">${P.poiFilter === 'all' ? 'Brak oznaczonych atrakcji przy tej trasie. Sprawdź kategorie wyżej.' : 'Brak miejsc w tej kategorii.'}</p>`;
    return;
  }
  const note = P.poiSource === 'wiki' ? '<p class="small muted">ℹ️ Serwer OpenStreetMap jest chwilowo przeciążony – pokazuję miejsca z Wikipedii.</p>' : '';
  box.innerHTML = note + list.map((p) => {
    const c = CATEGORIES[p.cat];
    const added = P.addedPois.some((a) => a.id === p.id);
    return `<div class="poi ${added ? 'added' : ''}" data-id="${esc(p.id)}">
      <div class="ic" style="color:${c.color}">${c.icon}</div>
      <div class="tx"><b>${esc(p.name)}</b><small>${Math.round(p.km)}. km trasy · ${p.off < 1000 ? Math.round(p.off) + ' m' : fmtKm(p.off)} obok${added ? '' : ` · ${p.detour < 1 ? 'po drodze' : `+${Math.round(p.detour)} km`}`}</small></div>
      <button class="btn sm ${added ? '' : 'primary'}" data-add="${esc(p.id)}">${added ? ic('check') : 'Dodaj'}</button>
    </div>`;
  }).join('');
  $$('.poi', box).forEach((row) => row.addEventListener('click', (e) => {
    const p = P.pois.find((x) => x.id === row.dataset.id);
    if (e.target.closest('[data-add]')) return togglePoi(p);
    if ($('#sheet').classList.contains('full')) sheetSize('mid');
    showPoint(p.lat, p.lon, 14);
    P.poiLayer.eachLayer((m) => { const ll = m.getLatLng(); if (ll.lat === p.lat && ll.lng === p.lon) m.openPopup(); });
  }));
}

function poiPopup(p) {
  const c = CATEGORIES[p.cat];
  const added = P.addedPois.some((a) => a.id === p.id);
  return `<b>${c.icon} ${esc(p.name)}</b><br><span class="small muted">${esc(c.label)}${p.ele ? ' · ' + esc(p.ele) + ' m n.p.m.' : ''}</span>
    ${p.desc ? `<p class="small">${esc(p.desc.slice(0, 160))}</p>` : ''}
    <div class="row" style="margin-top:8px">${p.wiki ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(wikiUrl(p.wiki))}">Wikipedia</a>` : ''}
    <button class="btn sm ${added ? '' : 'primary'}" data-padd>${added ? 'Usuń z trasy' : '+ Dodaj do trasy'}</button></div>`;
}
function bindPoiPopup(popup, p) {
  popup.getElement()?.querySelector('[data-padd]')?.addEventListener('click', () => { P.map.closePopup(); togglePoi(p); });
}

async function togglePoi(p) {
  const r = P.results[P.sel];
  const idx = P.addedPois.findIndex((a) => a.id === p.id);
  let input = r.input.slice(), radiuses = r.radiuses.slice();
  if (idx >= 0) {
    // usuń punkt z wejścia
    const k = input.findIndex((c) => Math.abs(c[0] - p.lon) < 1e-7 && Math.abs(c[1] - p.lat) < 1e-7);
    if (k > 0) { input.splice(k, 1); radiuses.splice(k, 1); }
    P.addedPois.splice(idx, 1);
  } else {
    const at = insertionIndex(r, [p.lon, p.lat], nearestIndex);
    input.splice(at, 0, [p.lon, p.lat]);
    radiuses.splice(at, 0, 300);
    P.addedPois.push(p);
  }
  toast('Przeliczam trasę…', false, 1500);
  try {
    const n = await routeThrough(input, { ...prefs(), avoidHighways: P.style !== 'fast' }, radiuses);
    Object.assign(n, { label: r.label, kind: r.kind, stops: r.stops, shaping: r.shaping });
    P.results[P.sel] = n;
    P.saved = null;
    // pozycje miejsc względem nowej linii
    const cum = cumulative(n.coords);
    P.pois.forEach((x) => { x.idx = nearestIndex(n.coords, [x.lon, x.lat]); x.km = cum[x.idx] / 1000; x.off = haversine(n.coords[x.idx], [x.lon, x.lat]); });
    drawResults(false);
    const scroll = $('#sheet').scrollTop;
    renderSheet();
    $('#sheet').scrollTop = scroll;
    toast(idx >= 0 ? 'Usunięto z trasy' : `Dodano: ${p.name} (+${fmtKm(Math.max(0, n.distance - r.distance))})`);
  } catch (e) {
    if (idx >= 0) P.addedPois.splice(idx, 0, p); else P.addedPois.pop();
    toast(errMsg(e), true);
  }
}

// ---------------- Zapis i wspólne przejazdy ----------------
function serialize(name) {
  const r = P.results[P.sel];
  return {
    name,
    kind: r.kind,
    points: { stops: r.stops.map(({ name: n, sub, lon, lat }) => ({ name: n, sub, lon, lat })), input: r.input, radiuses: r.radiuses },
    geometry: simplify(r.coords, 8).map((c) => [+c[0].toFixed(6), +c[1].toFixed(6)]),
    distance_m: Math.round(r.distance),
    duration_s: Math.round(r.duration),
    winkle: r.winkle,
    pois: P.addedPois.map(({ id, name: n, cat, lat, lon }) => ({ id, name: n, cat, lat, lon })),
  };
}

async function saveCurrent(ask) {
  if (P.saved) return P.saved;
  let name = routeName();
  if (ask) {
    const res = await modal(`<h3>Zapisz trasę</h3><label>Nazwa<input id="rn" maxlength="120" value="${esc(name)}"></label>
      <div class="modal-actions"><button class="btn" data-result="">Anuluj</button><button class="btn primary" data-result="ok">Zapisz</button></div>`,
    { onOpen: (b) => { const i = $('#rn', b); i.focus(); i.addEventListener('input', () => { name = i.value; }); } });
    if (res !== 'ok') return null;
  }
  try {
    P.saved = await api.saveRoute(serialize(name.trim() || routeName()));
    const b = $('#save-route'); if (b) { b.classList.add('on'); b.innerHTML = `${ic('check')}<span>Zapisana</span>`; }
    if (ask) toast('Trasa zapisana w „Trasy”');
    return P.saved;
  } catch (e) { toast(errMsg(e), true); return null; }
}

function nextSaturday() {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  d.setHours(9, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T09:00`;
}

const localInput = (iso) => { const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); };
/** Przejazd z propozycji ekipy: z trasą od razu formularz, bez trasy dopiero po jej wybraniu */
export async function rideFromPlan(plan) {
  P.crewPlan = plan;
  if (plan?.route_id && await showRouteById(plan.route_id)) makeRide();
}
export async function showRouteById(id) {
  try { const rec = await api.getRoute(id); P.ctx.goView('plan'); showSavedRoute(rec); return true; }
  catch { toast('Ta trasa nie jest już dostępna', true); return false; }
}

async function makeRide() {
  const plan = P.crewPlan, crews = myCrews();
  const r = P.results[P.sel];
  const s = r.stops[0] || { isMe: true };
  let meet = { name: s.isMe ? 'Start trasy' : s.name, lat: r.coords[0][1], lon: r.coords[0][0] };
  if (s.isMe) reverse(meet.lon, meet.lat).then((l) => { meet.name = l.name; const i = $('#meet-name'); if (i && i.value === 'Start trasy') i.value = l.name; });

  const res = await modal(`<h3>${ic('motorbike')} Wspólny przejazd</h3>
    <form class="stack" id="ride-form">
      <div class="vis-label">Kto może zobaczyć i dołączyć?</div>
      <div class="vis-cards">
        <label class="vis-card public"><input type="radio" name="vis" value="public" ${plan ? '' : 'checked'}>
          <span class="vc-ic">${ic('globe')}</span><b>Publiczny</b><small>Widzą wszyscy w aplikacji</small></label>
        <label class="vis-card private"><input type="radio" name="vis" value="link" ${plan ? 'checked' : ''}>
          <span class="vc-ic">${ic('lock')}</span><b>Prywatny</b><small>Tylko z linkiem lub zaproszeniem</small></label>
      </div>
      ${crews.length ? `<div class="vis-label">${ic('users')} Zaproś od razu całą ekipę</div>${crews.map((c) => `<label class="crew-all"><input type="checkbox" name="crew" value="${c.id}" ${plan?.crew_id === c.id ? 'checked' : ''}><span><b>${esc(c.name)}</b><small>${c.ids.length} ${c.ids.length === 1 ? 'osoba' : c.ids.length < 5 ? 'osoby' : 'osób'}</small></span></label>`).join('')}` : ''}
      ${plan ? `<label class="crew-all"><input type="checkbox" name="plan" value="1" checked><span><b>Połącz z propozycją</b><small>${esc(plan.title)}</small></span></label>` : ''}
      <label>Nazwa przejazdu<input name="title" required maxlength="120" value="${esc(plan?.title || routeName())}"></label>
      <label>Miejsce zbiórki
        <div class="place-field" id="meet-field"><span class="dot start"></span><input id="meet-name" value="${esc(meet.name)}" required></div>
      </label>
      <p class="small muted" style="margin:-6px 0 0">Domyślnie start trasy. Wpisz inne miejsce, żeby je zmienić (np. stacja paliw).</p>
      <label>Data i godzina wyjazdu<input type="datetime-local" name="depart" required value="${plan?.start_at ? localInput(plan.start_at) : nextSaturday()}"></label>
      <label>Opis (tempo, przerwy, co zabrać)<textarea name="desc" maxlength="2000" placeholder="np. Spokojne tempo, przerwa na kawę w połowie">${esc(plan?.note || '')}</textarea></label>
      <label>Limit osób (puste = bez limitu)<input type="number" name="max" min="2" max="100" inputmode="numeric"></label>
      <div class="vis-label">${ic('headphones')} Interkom na tym przejeździe</div>
      <div class="pill-radio">${Object.entries(REQ).map(([k, v], i) => `<label class="${v.cls}"><input type="radio" name="ic" value="${k}" ${i === 0 ? 'checked' : ''}><span>${v.icon} ${v.label}</span></label>`).join('')}</div>
      <label>${ic('headphones')} Link do połączenia Cardo (opcjonalnie)<input name="cardo" type="url" inputmode="url" placeholder="https://… – link zaproszenia do grupy z Cardo Connect"></label>
      <label>Inne info o łączności (opcjonalnie)<input name="icnote" maxlength="200" placeholder="np. Sena Mesh – kanał 3"></label>
    </form>
    <div class="modal-actions"><button class="btn" data-result="">Anuluj</button><button class="btn primary" data-result="ok" id="ride-ok">Opublikuj</button></div>`,
  {
    onOpen: (body) => {
      const input = $('#meet-name', body);
      let timer, list;
      input.addEventListener('input', () => {
        clearTimeout(timer);
        const q = input.value.trim();
        if (q.length < 3) return;
        timer = setTimeout(async () => {
          const items = await search(q, [meet.lon, meet.lat]).catch(() => []);
          list?.remove();
          list = document.createElement('div');
          list.className = 'suggest';
          list.innerHTML = items.map((it, i) => `<button type="button" data-i="${i}">${esc(it.name)}<small>${esc(it.sub)}</small></button>`).join('');
          list.addEventListener('click', (e) => {
            const b = e.target.closest('button'); if (!b) return;
            const it = items[+b.dataset.i];
            meet = { name: it.name, lat: it.lat, lon: it.lon };
            input.value = it.name; list.remove();
          });
          $('#meet-field', body).appendChild(list);
        }, 350);
      });
    },
  });
  if (res !== 'ok') { P.crewPlan = null; return; }
  const f = $('#ride-form');
  // dane formularza czytamy zanim modal zniknie z DOM (modal tylko się ukrywa)
  const fd = new FormData(f);
  const cardo = (fd.get('cardo') || '').toString().trim();
  if (cardo && !/^https:\/\//i.test(cardo)) return toast('Link Cardo musi zaczynać się od https://', true);
  const depart = new Date(fd.get('depart'));
  if (isNaN(depart)) return toast('Podaj datę wyjazdu', true);
  try {
    const route = await saveCurrent(false);
    if (!route) return;
    const ride = await api.createRide({
      route_id: route.id,
      title: (fd.get('title') || routeName()).toString().trim(),
      description: (fd.get('desc') || '').toString().trim() || null,
      meet_name: ($('#meet-name').value || meet.name).trim(),
      meet_lat: meet.lat, meet_lon: meet.lon,
      depart_at: depart.toISOString(),
      max_riders: fd.get('max') ? +fd.get('max') : null,
      visibility: fd.get('vis') === 'link' ? 'link' : 'public',
      intercom: REQ[fd.get('ic')] ? fd.get('ic') : 'none',
      cardo_link: /^https:\/\//i.test((fd.get('cardo') || '').trim()) ? fd.get('cardo').trim() : null,
      intercom_note: (fd.get('icnote') || '').toString().trim() || null,
    });
    P.crewPlan = null;
    const people = [...new Set(crews.filter((c) => fd.getAll('crew').includes(c.id)).flatMap((c) => c.ids))];
    let invited = false, fail = null;
    try { if (people.length) { await api.inviteUsers(ride.id, people, P.ctx.user.id); invited = true; } } catch (e) { fail = e; }
    try { if (plan && fd.get('plan')) await linkPlan(plan.id, ride.id); } catch (e) { fail ||= e; }
    if (fail) toast(`Przejazd jest gotowy, ale nie wszystko się udało: ${errMsg(fail)}`, true, 6000);
    else toast(invited ? 'Przejazd gotowy, cała ekipa dostała zaproszenie' : ride.visibility === 'link' ? '🔒 Prywatny przejazd gotowy – zaproś znajomych' : 'Przejazd opublikowany – chat gotowy!');
    await P.ctx.openRide(ride.id, 'chat');
    if (ride.visibility === 'link' && !invited) P.ctx.openInvite(ride.id);
  } catch (e) { toast(errMsg(e), true); }
}

// ---------------- Otwieranie zapisanej trasy ----------------
export function showSavedRoute(rec) {
  const coords = rec.geometry;
  const curv = curvature(coords);
  const pts = rec.points || {};
  const r = {
    label: rec.name, kind: rec.kind, coords,
    distance: rec.distance_m, duration: rec.duration_s,
    curvature: curv, winkle: rec.winkle ?? winkleRating(curv),
    highway: 0, unpaved: 0, street: 0,
    input: pts.input || [coords[0], coords[coords.length - 1]],
    radiuses: pts.radiuses || [2000, 2000],
    stops: pts.stops || [],
    wayPoints: null,
  };
  // wayPoints odtwarzamy w przybliżeniu (potrzebne do wstawiania miejsc)
  r.wayPoints = r.input.map((c) => nearestIndex(coords, c));
  P.results = [r];
  P.sel = 0;
  P.saved = !rec.owner || rec.owner === P.ctx.user.id ? rec : null; // cudzą trasę zapisujemy jako własną kopię
  P.addedPois = (rec.pois || []).slice();
  $('#planner').classList.add('collapsed');
  drawResults(true);
  renderSheet();
  loadPois();
}

// ---------------- Import (link lub plik) ----------------
export const myPosition = async () => P.me || (P.me = await getPosition());
// import w trakcie edycji przejazdu ma ją kontynuować, a nie kończyć
function resetKeepEdit() {
  const ed = P.editRide, plan = P.poiPlan;
  resetPlan(true, false);
  if (ed) { P.editRide = ed; P.poiPlan = plan; $('#planner').classList.add('editing'); }
}
export function fillPlan(points) {
  resetKeepEdit();
  setPlanMode('ab');
  P.points = points.map((p, i) => p || (i === 0 ? P.points[0] || ME() : null));
  renderPoints(); renderMarkers();
  focusPoint(P.points[P.points.length - 1]);
}
export function showImported(r, forRide = false) {
  resetKeepEdit();
  // pola planera pokazują przystanki, więc trasę można dalej zmieniać
  setPlanMode(r.kind === 'loop' && r.stops.length < 2 ? 'loop' : 'ab');
  if (P.mode === 'ab') { P.points = r.stops.map((s) => ({ name: s.name || `${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}`, lon: s.lon, lat: s.lat })); renderPoints(); }
  else { P.loopStart = { ...r.stops[0] }; renderLoopStart(); }
  r.wayPoints = r.wayPoints || r.input.map((c) => nearestIndex(r.coords, c));
  P.resolved = r.stops;
  P.results = [r]; P.sel = 0;
  $('#planner').classList.add('collapsed');
  drawResults(true);
  renderSheet();
  loadPois();
  if (P.editRide) toast(P.editRide.organizer ? 'Sprawdź trasę i kliknij „Zapisz trasę”' : 'Sprawdź trasę i kliknij „Zaproponuj zmianę”', false, 5000);
  else if (forRide) { toast('Sprawdź trasę i kliknij „Utwórz wspólny przejazd”', false, 5000); $('#make-ride')?.classList.add('pulse'); }
  else toast('Trasa zaimportowana');
}
function setPlanMode(mode) {
  P.mode = mode;
  $$('#plan-mode button').forEach((x) => x.classList.toggle('on', x.dataset.mode === mode));
  $('#ab-fields').hidden = mode !== 'ab';
  $('#loop-fields').hidden = mode !== 'loop';
}

// ---------------- Edycja trasy wspólnego przejazdu ----------------
export function editRideRoute(ride, isOrganizer) {
  const rec = ride.route;
  if (!rec) return toast('Ten przejazd nie ma trasy do edycji', true);
  resetPlan(true);
  const stops = (rec.points?.stops || []).filter((x) => x && x.lat != null);
  const g = rec.geometry;
  const mode = rec.kind === 'loop' ? 'loop' : 'ab';
  $$('#plan-mode button').forEach((x) => x.classList.toggle('on', x.dataset.mode === mode));
  P.mode = mode;
  $('#ab-fields').hidden = mode !== 'ab';
  $('#loop-fields').hidden = mode !== 'loop';
  const fromG = (c, name) => ({ name, lon: c[0], lat: c[1] });
  if (mode === 'ab') {
    P.points = stops.length >= 2 ? stops.map((x) => ({ ...x })) : [fromG(g[0], 'Start'), fromG(g[g.length - 1], 'Cel')];
    renderPoints();
  } else {
    P.loopStart = stops[0] ? { ...stops[0] } : fromG(g[0], 'Start');
    renderLoopStart();
  }
  showSavedRoute(rec);
  P.saved = null;
  P.editRide = { id: ride.id, title: ride.title, organizer: isOrganizer, baseDistance: rec.distance_m };
  P.poiPlan = { mode: 'suggest', km: +settings.get('plan.poiDetour') || 15, cats: settings.get('plan.poiCats') || SIGHT_CATS };
  $('#planner').classList.add('editing');
  $('#planner').classList.remove('collapsed');
  renderSheet();
  toast(isOrganizer ? '✏️ Edytujesz trasę – zmiany zapiszesz od razu' : '✏️ Zmień trasę i wyślij propozycję twórcy', false, 3500);
}

async function submitEdit() {
  const e = P.editRide;
  const r = P.results[P.sel];
  const diff = (r.distance - e.baseDistance) / 1000;
  const res = await modal(`<h3>${e.organizer ? `${ic('circle-check')} Zapisać nową trasę?` : `${ic('square-pen')} Propozycja zmiany trasy`}</h3>
    <p class="muted small" style="margin:-6px 0 10px">Nowa trasa: <b>${fmtKm(r.distance)}</b>, ${fmtTime(r.duration)} (${diff >= 0 ? '+' : ''}${Math.round(diff)} km względem obecnej).
    ${e.organizer ? 'Uczestnicy zobaczą informację w czacie.' : 'Twórca przejazdu zobaczy ją i zaakceptuje albo odrzuci.'}</p>
    <label>${e.organizer ? 'Co zmieniasz? (opcjonalnie)' : 'Co zmieniasz i dlaczego?'}<textarea id="ed-note" maxlength="500" placeholder="np. Dorzuciłem Przełęcz Snozka i kawę w Krościenku"></textarea></label>
    <div class="modal-actions"><button class="btn" data-result="">Wróć</button><button class="btn primary" data-result="ok">${e.organizer ? 'Zapisz trasę' : 'Wyślij propozycję'}</button></div>`,
  { onOpen: (b) => $('#ed-note', b).focus() });
  if (res !== 'ok') return;
  const note = $('#ed-note').value.trim();
  try {
    const prop = await api.proposeRoute(e.id, serialize(e.title), note || null);
    if (e.organizer) {
      await api.acceptProposal(prop.id);
      toast('✅ Trasa przejazdu zaktualizowana');
    } else {
      await api.sendMessage(e.id, P.ctx.user.id, `📝 Proponuję zmianę trasy (${diff >= 0 ? '+' : ''}${Math.round(diff)} km)${note ? ': ' + note : ''}. Szczegóły w zakładce Info → Propozycje zmian.`);
      toast('📝 Propozycja wysłana do twórcy przejazdu');
    }
    const id = e.id;
    resetPlan(true);
    P.ctx.openRide(id, e.organizer ? 'info' : 'chat');
  } catch (err) { toast(errMsg(err), true); }
}

function cancelEdit() {
  const id = P.editRide?.id;
  resetPlan(true);
  if (id) P.ctx.openRide(id, 'info');
}
