// Przekroczenie granicy z włączoną aplikacją: rozpoznaje państwo i sam dokleja wlepkę na kufrze
import { $, esc } from './ui.js';
import { haversine } from './geo.js';
import * as settings from './settings.js';
import { addCountries, flagSrc, countryName } from './stickers.js';

const B = { uid: null, last: null, busy: false, cand: null, look: 0, st: {} };
const STEP = 3000, RETRY = 500, GAP = 20000; // metry między sprawdzeniami i minimalny odstęp w ms
const key = () => `nm_border_${B.uid}`;
const keep = () => { try { localStorage.setItem(key(), JSON.stringify(B.st)); } catch { /* brak */ } };
const on = () => settings.get('loc.borders') !== false;

/** Kod państwa w tym miejscu (granice z OpenStreetMap); null = np. morze; rzuca błąd bez sieci */
async function countryAt(lat, lon) {
  const ok = (c) => (/^[A-Z]{2}$/.test(c || '') ? c : null);
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}&zoom=3`);
    if (r.ok) return ok((await r.json()).address?.country_code?.toUpperCase());
  } catch { /* spróbuj drugiego serwera */ }
  const r = await fetch(`https://photon.komoot.io/reverse?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}&limit=1&radius=5`);
  if (!r.ok) throw new Error('photon');
  return ok((await r.json()).features?.[0]?.properties?.countrycode?.toUpperCase());
}
/** Czy 1,5 km dookoła też jest to państwo (droga wzdłuż granicy to jeszcze nie przekroczenie) */
async function inside(c, lat, lon) {
  const dy = 0.0135, dx = dy / Math.max(0.2, Math.cos(lat * Math.PI / 180));
  for (const [a, b] of [[dy, 0], [-dy, 0], [0, dx], [0, -dx]]) {
    await new Promise((r) => setTimeout(r, 1100)); // serwer prosi o najwyżej jedno zapytanie na sekundę
    const x = await countryAt(lat + a, lon + b); if (x && x !== c) return false;
  }
  return true;
}
const known = (c) => (settings.get('countries') || []).includes(c);

/** Pozycja z nawigacji, udostępniania, mapy albo z własnego nasłuchu */
export async function feedBorder(lat, lon, acc = 0) {
  if (!B.uid || !on() || acc > 3000 || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const now = Date.now();
  if (B.busy || (B.last && (now - B.last.t < GAP || haversine([B.last.lon, B.last.lat], [lon, lat]) < (B.cand ? RETRY : STEP)))) return;
  B.busy = true; B.last = { lat, lon, t: now };
  try {
    const c = await countryAt(lat, lon);
    // nowe państwo: pewne po drugim odczycie z rzędu albo gdy jesteśmy w głębi kraju
    if (!c || c === B.st.cc || known(c)) { B.cand = null; if (c) arrived(c); }
    else if (B.cand === c || await inside(c, lat, lon)) { B.cand = null; arrived(c); }
    else B.cand = c;
    await flush();
  } catch { // brak zasięgu: sprawdzimy to miejsce, gdy wróci internet
    const w = B.st.wait ||= [], z = w[w.length - 1];
    if (!z || haversine([z[1], z[0]], [lon, lat]) >= STEP) { w.push([+lat.toFixed(3), +lon.toFixed(3)]); B.st.wait = w.slice(-40); keep(); }
  }
  B.busy = false;
}
// Miejsca minięte bez zasięgu
let flushing = false;
async function flush() {
  if (flushing) return; flushing = true;
  try {
    while (B.st.wait?.length) {
      const [la, lo] = B.st.wait[0]; await new Promise((r) => setTimeout(r, 1100));
      const c = await countryAt(la, lo), good = c && (known(c) || await inside(c, la, lo));
      B.st.wait.shift(); keep(); if (good) arrived(c);
    }
  } finally { flushing = false; }
}

function arrived(c) {
  const from = B.st.cc; if (from === c) return;
  B.st.cc = c; keep();
  if (!addCountries([c]).length) return;
  // zapas na wypadek, gdyby ustawienia nie zdążyły się zapisać bez zasięgu
  B.st.fresh = [...new Set([...(B.st.fresh || []), c])]; keep();
  celebrate(c, !!from);
}

async function celebrate(c, crossed) {
  const n = countryName(c), title = crossed ? 'Granica przekroczona!' : 'Nowa wlepka!', body = `${n}: nowa wlepka na Twoim kufrze.`;
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.([120, 80, 120]);
  $('#flag-pop')?.remove();
  const el = document.createElement('button');
  el.id = 'flag-pop'; el.type = 'button';
  el.innerHTML = `<img src="${await flagSrc(c)}" alt=""><span role="status"><b>${title}</b><small>${esc(body)}</small></span>`;
  el.addEventListener('click', () => el.remove());
  document.body.append(el); setTimeout(() => el.remove(), 9000);
  try {
    if (window.Notification?.permission === 'granted') (await navigator.serviceWorker.ready).showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/favicon.png', tag: 'flag-' + c, data: { url: './#garage' } });
  } catch { /* zostaje komunikat w aplikacji */ }
}

// Własne sprawdzenie co kilka minut, tylko gdy lokalizacja jest już dozwolona (nigdy nie wywołuje pytania o zgodę).
// Pojedyncze odczyty zamiast stałego nasłuchu: oszczędzają baterię i nie przeszkadzają nawigacji ani SOS.
async function look() {
  if (!on() || document.visibilityState !== 'visible' || !navigator.geolocation || $('#sos') || Date.now() - B.look < 120000) return;
  try { if ((await navigator.permissions.query({ name: 'geolocation' })).state !== 'granted') return; } catch { return; }
  B.look = Date.now();
  navigator.geolocation.getCurrentPosition((p) => feedBorder(p.coords.latitude, p.coords.longitude, p.coords.accuracy), () => {}, { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 });
}

export function initBorders(ctx) {
  B.uid = ctx.user.id;
  try { B.st = JSON.parse(localStorage.getItem(key()) || '{}') || {}; } catch { B.st = {}; }
  if (B.st.fresh?.length) { addCountries(B.st.fresh); B.st.fresh = []; keep(); }
  document.addEventListener('visibilitychange', look);
  setInterval(look, 180000);
  window.addEventListener('online', () => flush().catch(() => {}));
  settings.onChange((p) => { if (p === 'loc.borders') look(); });
  if (navigator.onLine) flush().catch(() => {});
  look();
}
