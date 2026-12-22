// Ciekawe miejsca przy trasie wspólnego przejazdu: na mapie i na liście, tak jak przy planowaniu
/* global L */
import { $, $$, esc, toast, errMsg, loading } from './ui.js';
import { ic } from './icons.js';
import { findPois, CATEGORIES, SERVICE_CATS, wikiUrl } from './pois.js';
import { poiIcon } from './map.js';
import { haversine, fmtKm } from './geo.js';
import { startNav } from './nav.js';
import * as settings from './settings.js';

const cache = new Map(); // routeId → { sights, services }
const SHORT = 5;

/** route: rekord trasy, layer: warstwa mapy, onList: aktualna lista atrakcji (np. dla podglądu jazdy) */
export async function mountRidePois(box, route, map, onList) {
  if (!box) return;
  const coords = route.geometry, inRoute = new Set((route.pois || []).flatMap((p) => [p.id, p.name].filter(Boolean)));
  const store = cache.get(route.id) || {}; cache.set(route.id, store);
  const layer = L.layerGroup().addTo(map), marks = new Map();
  let filter = 'all', all = false;
  const cum = [0]; for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  const prep = (l) => l.filter((p) => !inRoute.has(p.id) && !inRoute.has(p.name)).map((p) => ({ ...p, km: cum[p.idx] / 1000 }));

  box.innerHTML = `<label class="switch rp-switch"><span>${ic('sparkles')} Pokaż ciekawe miejsca</span><input type="checkbox" id="rp-on"></label>
    <div id="rp-body" hidden><div class="chips" id="rp-filter"><button type="button" data-f="all" class="on">Wszystko</button>${Object.entries(CATEGORIES).map(([k, c]) => `<button type="button" data-f="${k}">${c.icon} ${esc(c.label)}</button>`).join('')}</div>
    <div id="rp-list">${loading('Szukam ciekawych miejsc wzdłuż trasy…')}</div></div>`;
  const list = $('#rp-list', box), sw = $('#rp-on', box), alive = () => box.isConnected && sw.checked;
  const pool = () => (SERVICE_CATS.includes(filter) ? (store.services || []) : (store.sights || [])).filter((p) => filter === 'all' || p.cat === filter);

  const popup = (p) => {
    const c = CATEGORIES[p.cat], el = document.createElement('div');
    el.innerHTML = `<b>${c.icon} ${esc(p.name)}</b><br><span class="small muted">${esc(c.label)}${p.ele ? ` · ${esc(p.ele)} m n.p.m.` : ''} · ${Math.round(p.km)}. km trasy</span>
      ${p.desc ? `<p class="small">${esc(p.desc.slice(0, 160))}</p>` : ''}
      <div class="row" style="margin-top:8px">${p.wiki ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(wikiUrl(p.wiki))}">Wikipedia</a>` : ''}<button type="button" class="btn sm primary">${ic('navigation')} Nawiguj</button></div>`;
    $('button', el).addEventListener('click', () => navigator.geolocation?.getCurrentPosition(
      (g) => startNav({ input: [[g.coords.longitude, g.coords.latitude], [p.lon, p.lat]], radiuses: [200, 2000], prefs: { avoidHighways: false, avoidTolls: false }, title: p.name }),
      () => toast('Zezwól na lokalizację, żeby nawigować', true), { enableHighAccuracy: true, timeout: 10000 }));
    return el;
  };
  const draw = () => {
    if (!alive()) return;
    const l = pool();
    layer.clearLayers(); marks.clear();
    l.forEach((p) => { const c = CATEGORIES[p.cat]; marks.set(p.id, L.marker([p.lat, p.lon], { icon: poiIcon(c.icon, c.color), alt: p.name }).bindPopup(() => popup(p)).addTo(layer)); });
    if (!l.length) { list.innerHTML = `<p class="small muted">${filter === 'all' ? 'Brak oznaczonych atrakcji przy tej trasie. Sprawdź kategorie wyżej.' : 'Brak miejsc w tej kategorii.'}</p>`; return; }
    // skrót: najciekawsze, ale w kolejności jazdy
    const show = all || l.length <= SHORT + 1 ? l : [...l].sort((a, b) => (b.rank || 0) - (a.rank || 0)).slice(0, SHORT).sort((a, b) => a.idx - b.idx);
    list.innerHTML = show.map((p) => { const c = CATEGORIES[p.cat]; return `<div class="poi" data-id="${esc(p.id)}" role="button" tabindex="0"><div class="ic" style="color:${c.color}">${c.icon}</div><div class="tx"><b>${esc(p.name)}</b><small>${Math.round(p.km)}. km trasy · ${p.off < 1000 ? `${Math.round(p.off)} m` : fmtKm(p.off)} obok</small></div>${ic('map-pin')}</div>`; }).join('')
      + (l.length > show.length ? `<button type="button" class="link rp-more">Pokaż wszystkie (${l.length})</button>` : '');
    $('.rp-more', list)?.addEventListener('click', () => { all = true; draw(); });
    $$('.poi', list).forEach((row) => {
      const go = () => {
        const p = l.find((x) => x.id === row.dataset.id), m = marks.get(p.id);
        map.getContainer().scrollIntoView({ behavior: 'smooth', block: 'center' });
        map.setView([p.lat, p.lon], 14, { animate: false }); m?.openPopup();
      };
      row.addEventListener('click', go); row.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    });
  };
  const load = async () => {
    const svc = SERVICE_CATS.includes(filter), key = svc ? 'services' : 'sights';
    if (!store[key]) {
      list.innerHTML = loading(svc ? 'Szukam stacji i kawiarni przy trasie…' : 'Szukam ciekawych miejsc wzdłuż trasy…');
      try { store[key] = prep(await findPois(coords, svc ? { radius: 1000, include: SERVICE_CATS } : { radius: route.distance_m > 250000 ? 2000 : 3000 })); }
      catch (e) {
        if (!alive() || SERVICE_CATS.includes(filter) !== svc) return;
        list.innerHTML = `<p class="small muted">Nie udało się pobrać miejsc (${esc(errMsg(e))}). <button type="button" class="link">Spróbuj ponownie</button></p>`;
        $('button', list).addEventListener('click', load); return;
      }
    }
    if (!alive()) return;
    if (key === 'sights') onList?.(store.sights);
    if (SERVICE_CATS.includes(filter) === svc) draw();
  };
  $$('#rp-filter button', box).forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f; all = false;
    $$('#rp-filter button', box).forEach((x) => x.classList.toggle('on', x === b));
    load();
  }));
  // przełącznik: domyślnie wyłączony, wybór zapamiętany na koncie; bez niego niczego nie pobieramy
  const toggle = () => {
    $('#rp-body', box).hidden = !sw.checked;
    if (sw.checked) load(); else { layer.clearLayers(); marks.clear(); map.closePopup(); onList?.([]); }
  };
  sw.checked = settings.get('map.ridePois') === true;
  sw.addEventListener('change', () => { settings.set('map.ridePois', sw.checked); toggle(); });
  toggle();
}
