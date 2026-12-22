// Import trasy: link z Google Maps / Mapy.com albo plik GPX / KML
import { $, esc, toast, errMsg, modal } from './ui.js';
import { ic } from './icons.js';
import * as api from './supa.js';
import { findLink, source, parseLink, parseTrackFile } from './linkparse.js';
import { search, reverse } from './geocode.js';
import { routeThrough } from './routing.js';
import { lineLength, simplify, curvature, winkleRating, shapingPoints, haversine } from './geo.js';
import { showImported, fillPlan, myPosition } from './planner.js';

const PREFS = { avoidHighways: false, avoidTolls: false, avoidFerries: false }; // ktoś już wybrał tę drogę
const SRC = { google: 'Google Maps', mapy: 'Mapy.com' };
let go = () => {};
let forRide = false; // po imporcie prowadź do utworzenia przejazdu

export function initImporter(ctx) {
  go = ctx.goView;
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-import]')) openImport(); });
  // „Udostępnij → Na Moto” na Androidzie
  try {
    const t = sessionStorage.getItem('nm_shared');
    if (t) { sessionStorage.removeItem('nm_shared'); if (findLink(t)) importText(t); else toast('W udostępnionej treści nie ma linku do mapy', true); }
  } catch { /* brak */ }
}

/** ride: import do nowego przejazdu; before: wywoływane tuż przed wczytaniem (np. wejście w edycję przejazdu) */
export async function openImport({ ride = false, before, title = 'Importuj trasę' } = {}) {
  let file = null;
  const done = modal(`<h3>${ic('import')} ${esc(title)}</h3>
    <label>Link z Google Maps albo Mapy.com
      <textarea id="im-text" rows="3" placeholder="Wklej tu link skopiowany przez Udostępnij" autocapitalize="off" spellcheck="false"></textarea></label>
    <button class="btn block" type="button" id="im-paste">${ic('clipboard-paste')} Wklej ze schowka</button>
    <label class="btn block im-file">${ic('file-up')} Wybierz plik GPX lub KML<input type="file" id="im-file" accept=".gpx,.kml,application/gpx+xml,application/vnd.google-earth.kml+xml,application/xml,text/xml"></label>
    <p class="small muted">Plik GPX wczytuje dokładnie tę samą drogę. Z linku biorę punkty i wyznaczam trasę między nimi, więc sprawdź ją na mapie.</p>
    <div class="modal-actions"><button class="btn" data-result="">Anuluj</button><button class="btn primary" data-result="ok" id="im-ok">Importuj</button></div>`);
  const ta = $('#im-text');
  $('#im-paste').addEventListener('click', async () => {
    try { ta.value = await navigator.clipboard.readText(); } catch { ta.focus(); toast('Przytrzymaj pole i wybierz „Wklej”'); }
  });
  $('#im-file').addEventListener('change', (e) => { file = e.target.files[0]; if (file) $('#im-ok').click(); });
  let text = ''; ta.addEventListener('input', () => { text = ta.value; });
  $('#im-ok').addEventListener('click', () => { text = ta.value; }, true);
  if ((await done) !== 'ok') return;
  if (!file && !text.trim()) return toast('Wklej link albo wybierz plik', true);
  if (!file && !findLink(text)) return toast('Nie widzę tu linku z Google Maps ani Mapy.com', true, 5000);
  before?.();
  forRide = ride;
  if (file) return importFile(file);
  return importText(text);
}

async function run(title, fn) {
  go('plan');
  const box = document.createElement('div');
  box.id = 'im-busy'; box.innerHTML = `<div class="spinner"></div><b>${esc(title)}</b>`;
  document.body.appendChild(box);
  try { await fn((t) => { $('b', box).textContent = t; }); } catch (e) { toast(errMsg(e), true, 7000); } finally { box.remove(); forRide = false; }
}

export function importText(text) {
  return run('Czytam link…', async (step) => {
    let url = findLink(text);
    if (!url) throw new Error('Nie widzę tu linku z Google Maps ani Mapy.com');
    if (/-short$/.test(source(url))) { step('Rozwijam krótki link…'); url = await api.expandLink(url); }
    let pts = parseLink(url);
    const label = SRC[source(url)] || 'link';
    if (!pts.length) throw new Error(`W tym linku nie ma trasy. Otwórz w ${label} wyznaczoną trasę i skopiuj link przez Udostępnij.`);
    if (pts.length > 50) { const n = pts.length; pts = Array.from({ length: 50 }, (_, i) => pts[Math.round((i * (n - 1)) / 49)]); toast('Wczytuję 50 punktów, bo tyle mieści jedna trasa'); }
    step('Szukam miejsc…');
    const full = await resolve(pts);
    if (full.length === 1) { fillPlan([null, full[0]]); toast(`Cel ustawiony: ${full[0].name}`); return; }
    step('Wyznaczam trasę…');
    await fromPoints(full, `Z ${label}`);
  });
}

// Nazwy → współrzędne, współrzędne → nazwy (tylko przystanki, punkty kształtujące nazwy nie potrzebują)
async function resolve(pts) {
  const out = [];
  for (const p of pts) {
    if (p.me) { const me = await myPosition(); out.push({ lon: me[0], lat: me[1], name: 'Moja lokalizacja' }); continue; }
    if (p.lon == null) {
      const prev = out[out.length - 1];
      const hit = (await search(p.name, prev ? [prev.lon, prev.lat] : null))[0];
      if (!hit) throw new Error(`Nie znalazłem miejsca „${p.name}”`);
      out.push({ ...hit, name: hit.name || p.name, guessed: true }); continue;
    }
    out.push({ ...p });
  }
  await Promise.all(out.filter((p) => !p.name && !p.via).slice(0, 12).map(async (p) => { p.name = (await reverse(p.lon, p.lat)).name; }));
  return out;
}

async function fromPoints(pts, label, title) {
  // identyczne sąsiednie punkty psują wyznaczanie
  const list = pts.filter((p, i) => !i || haversine([p.lon, p.lat], [pts[i - 1].lon, pts[i - 1].lat]) > 15);
  if (list.length < 2) throw new Error('Start i cel są w tym samym miejscu');
  const input = list.map((p) => [p.lon, p.lat]);
  const r = await routeThrough(input, PREFS, input.map(() => 3000));
  if (!r) throw new Error('Nie udało się wyznaczyć trasy przez te punkty');
  finish(r, { label, title, stops: list.filter((p, i) => !p.via || !i || i === list.length - 1), input, radiuses: input.map(() => 3000) });
  const g = list.filter((p) => p.guessed).map((p) => p.name);
  if (g.length) toast(`Sprawdź na mapie, czy to te miejsca: ${g.slice(0, 3).join(', ')}`, false, 6000);
}

function finish(r, { label, title, stops, input, radiuses }) {
  const a = r.coords[0], b = r.coords[r.coords.length - 1];
  const loop = haversine(a, b) < 400;
  showImported({ ...r, label, title, kind: loop ? 'loop' : 'ab', stops: loop && stops.length === 2 ? [stops[0]] : stops, input, radiuses }, forRide);
}

export function importFile(file) {
  return run('Czytam plik…', async (step) => {
    if (/\.kmz$/i.test(file.name)) throw new Error('Plik KMZ jest spakowany. Wyeksportuj trasę jako KML albo GPX.');
    if (file.size > 25e6) throw new Error('Ten plik jest za duży');
    const { name, line, stops } = parseTrackFile(await file.text());
    const title = name || file.name.replace(/\.[^.]+$/, '').slice(0, 80);
    if (line.length < 2) { step('Wyznaczam trasę…'); return fromPoints(stops.slice(0, 50), 'Z pliku', title); }
    let coords = line;
    for (let tol = 4; coords.length > 6000; tol *= 2) coords = simplify(line, tol);
    step('Liczę czas jazdy…');
    const a = coords[0], b = coords[coords.length - 1];
    const input = [a, ...shapingPoints(coords, stops.map((s) => [s.lon, s.lat]), 23), b];
    const distance = lineLength(coords);
    if (distance < 200) throw new Error('Trasa w tym pliku jest za krótka');
    const curv = curvature(coords), winkle = winkleRating(curv);
    // droga zostaje dokładnie z pliku; serwer tras służy tylko do oszacowania czasu
    let duration = (distance / 1000 / Math.max(42, 66 - winkle * 5)) * 3600;
    try { const r = await routeThrough(input, PREFS, input.map(() => 3000)); if (r && r.distance > distance * 0.6 && r.distance < distance * 1.6) duration = (r.duration / r.distance) * distance; } catch { /* zostaje szacunek */ }
    const [sa, sb] = await Promise.all([reverse(a[0], a[1]), reverse(b[0], b[1])]);
    finish({ coords, distance, duration, curvature: curv, winkle, highway: 0, unpaved: 0, street: 0, ferry: 0 },
      { label: 'Z pliku', title, input, radiuses: input.map(() => 3000), stops: [{ name: sa.name, lon: a[0], lat: a[1] }, { name: sb.name, lon: b[0], lat: b[1] }] });
  });
}
