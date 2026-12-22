// Ekipa na żywo: pozycje uczestników przejazdu, tylko między ich telefonami (nic nie trafia do bazy)
/* global L */
import { feedBorder } from './borders.js';
import { keepAwake } from './awake.js';
import { $, esc, toast } from './ui.js';
import { avatarHtml } from './avatars.js';
import { haversine } from './geo.js';
import { ic } from './icons.js';
import { sb } from './supa.js';

const V = { me: null, rideId: null, title: '', ch: null, ready: null, sharing: false, watch: null, last: 0, lastPos: null, stopAt: 0, crew: {}, layers: new Set(), subs: new Set(), timer: null };
const STALE = 90e3, GONE = 10 * 60e3, EVERY = 5000, MAX_H = 8;

export function initLive(ctx) {
  V.me = { id: ctx.user.id, name: ctx.profile.display_name, avatar: ctx.profile.avatar };
  V.ctx = ctx;
}

/** Podłącz się do kanału przejazdu (tylko uczestnicy – pilnuje tego baza) */
export function watchRide(rideId, title) {
  if (V.rideId === rideId && V.ch) return V.ready;
  if (V.sharing) return Promise.resolve(false); // udostępniasz w innym przejeździe – nie przełączamy po cichu
  leaveChannel();
  V.rideId = rideId; V.title = title; V.crew = {};
  V.ready = (async () => {
    try {
      await sb.realtime?.setAuth?.();
      const ch = sb.channel('live:' + rideId, { config: { private: true, broadcast: { self: false } } });
      V.ch = ch;
      ch.on('broadcast', { event: 'pos' }, ({ payload: p }) => {
        if (!p || typeof p.id !== 'string' || !isFinite(p.lat) || !isFinite(p.lon) || p.id === V.me.id) return;
        V.crew[p.id] = { lat: +p.lat, lon: +p.lon, t: Date.now() }; changed();
      });
      ch.on('broadcast', { event: 'bye' }, ({ payload: p }) => { delete V.crew[p?.id]; changed(); });
      ch.on('broadcast', { event: 'hi' }, () => { if (V.sharing && V.lastPos) send(true); });
      return await new Promise((res) => {
        const t = setTimeout(() => res(false), 9000);
        ch.subscribe((st) => {
          if (st === 'SUBSCRIBED') { clearTimeout(t); ch.send({ type: 'broadcast', event: 'hi', payload: {} }); res(true); }
          if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { clearTimeout(t); res(false); }
        });
      });
    } catch { return false; }
  })();
  clearInterval(V.timer);
  V.timer = setInterval(changed, 15000);
  return V.ready;
}

function leaveChannel() {
  clearInterval(V.timer);
  if (V.ch) { try { sb.removeChannel(V.ch); } catch { /* już zamknięty */ } }
  V.ch = null; V.rideId = null; V.ready = null; V.crew = {};
}
/** Wyjście z ekranu przejazdu: rozłącz, chyba że udostępniasz pozycję */
export function unwatch() { if (!V.sharing) leaveChannel(); }

export const isSharing = (rideId) => V.sharing && V.rideId === rideId;

export async function startSharing(rideId, title, departAt) {
  if (!navigator.geolocation) return toast('To urządzenie nie udostępnia lokalizacji', true), false;
  if (V.sharing && V.rideId !== rideId) stopSharing();
  const ok = await watchRide(rideId, title);
  if (!ok) { toast('Nie udało się połączyć z kanałem ekipy. Admin musi uruchomić w Supabase plik 009.', true, 7000); return false; }
  V.sharing = true; V.last = 0; keepAwake('share', true);
  V.stopAt = Math.max(Date.now(), new Date(departAt || 0).getTime()) + MAX_H * 3600e3;
  V.watch = navigator.geolocation.watchPosition((p) => {
    V.lastPos = { lat: p.coords.latitude, lon: p.coords.longitude };
    if (Date.now() > V.stopAt) { stopSharing(); toast('Udostępnianie pozycji wyłączyło się samo'); return; }
    send(); changed(); feedBorder(V.lastPos.lat, V.lastPos.lon, p.coords.accuracy);
  }, (e) => { if (e.code === 1) { toast('Zezwól na lokalizację, żeby ekipa Cię widziała', true, 5000); stopSharing(); } }, { enableHighAccuracy: true, maximumAge: 3000 });
  pill(); changed();
  return true;
}

function send(force) {
  const now = Date.now();
  if (!V.lastPos || !V.ch || (!force && now - V.last < EVERY)) return;
  V.last = now;
  V.ch.send({ type: 'broadcast', event: 'pos', payload: { id: V.me.id, lat: +V.lastPos.lat.toFixed(5), lon: +V.lastPos.lon.toFixed(5) } });
}

export function stopSharing() {
  if (!V.sharing) return;
  V.sharing = false; keepAwake('share', false);
  if (V.watch != null) navigator.geolocation.clearWatch(V.watch);
  V.watch = null; V.lastPos = null;
  try { V.ch?.send({ type: 'broadcast', event: 'bye', payload: { id: V.me.id } }); } catch { /* rozłączony */ }
  pill();
  if ($('#ride')?.hidden) setTimeout(() => { if (!V.sharing && $('#ride')?.hidden) leaveChannel(); }, 800);
  changed();
}

// stale widoczny znacznik, że udostępniasz pozycję
function pill() {
  let el = $('#live-pill');
  if (!V.sharing) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('button');
    el.id = 'live-pill'; el.type = 'button';
    el.addEventListener('click', () => { stopSharing(); toast('Nie udostępniasz już pozycji'); });
    document.body.appendChild(el);
  }
  el.innerHTML = `<i class="live-dot"></i><span>Ekipa widzi Twoją pozycję</span><b>Wyłącz</b>`;
}

/** Kto teraz jedzie: [{id, lat, lon, stale, dist}] */
export function crew() {
  const now = Date.now();
  Object.entries(V.crew).forEach(([id, c]) => { if (now - c.t > GONE) delete V.crew[id]; });
  return Object.entries(V.crew).map(([id, c]) => ({ id, ...c, stale: now - c.t > STALE, dist: V.lastPos ? haversine([V.lastPos.lon, V.lastPos.lat], [c.lon, c.lat]) : null }));
}

export const onCrew = (fn) => { V.subs.add(fn); return () => V.subs.delete(fn); };

/** Znaczniki ekipy na dowolnej mapie; zwraca funkcję sprzątającą */
export function crewLayer(map, people) {
  const layer = L.layerGroup().addTo(map);
  const marks = {};
  const draw = () => {
    const list = crew();
    Object.keys(marks).forEach((id) => { if (!list.some((c) => c.id === id)) { layer.removeLayer(marks[id]); delete marks[id]; } });
    list.forEach((c) => {
      const p = people(c.id);
      if (!marks[c.id]) marks[c.id] = L.marker([c.lat, c.lon], { zIndexOffset: 900, icon: L.divIcon({ className: 'crew-mark', iconSize: null, html: `${avatarHtml(p.name, c.id, p.avatar, 36)}<span>${esc(p.name)}</span>` }) }).addTo(layer);
      else marks[c.id].setLatLng([c.lat, c.lon]);
      marks[c.id].getElement()?.classList.toggle('stale', c.stale);
    });
  };
  draw();
  const off = onCrew(draw);
  return () => { off(); try { map.removeLayer(layer); } catch { /* mapa usunięta */ } };
}

function changed() { V.subs.forEach((f) => { try { f(); } catch { /* widok zamknięty */ } }); }

export function liveCard(ride) {
  return `<section class="live-card" id="live-card"><div class="live-main"><span class="live-ic">${ic('radio')}</span><div><b>Ekipa na żywo</b><small id="live-txt">Zobaczcie się nawzajem na mapie</small></div></div>
    <button class="btn sm" id="live-btn" data-ride="${ride.id}"></button></section>
    <button class="btn block sos-line" type="button" data-sos>${ic('triangle-alert')} Awaria? Wezwij pomoc</button>`;
}
