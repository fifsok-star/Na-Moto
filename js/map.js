// Mapa (Leaflet + darmowe podkłady OpenStreetMap)
/* global L */
import { ic } from './icons.js';
import { DEFAULT_CENTER, DEFAULT_ZOOM } from './config.js';

export const LAYERS = {
  osm: {
    name: 'Drogowa', desc: 'OpenStreetMap – czytelne drogi i miejscowości',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    opts: { maxZoom: 19, attribution: '© OpenStreetMap' },
  },
  dark: {
    name: 'Ciemna', desc: 'OpenStreetMap w trybie nocnym',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    opts: { maxZoom: 19, attribution: '© OpenStreetMap', className: 'tiles-dark' },
  },
  topo: {
    name: 'Teren', desc: 'Poziomice i góry (OpenTopoMap)',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    opts: { subdomains: 'abc', maxZoom: 17, attribution: '© OpenStreetMap, SRTM, © OpenTopoMap' },
  },
};

export function createMap(el, { interactive = true } = {}) {
  const map = L.map(el, { zoomControl: false, attributionControl: true, tap: true }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
  let key = localStorageGet('layer') || 'osm';
  if (!LAYERS[key]) key = 'osm';
  let tl = L.tileLayer(LAYERS[key].url, LAYERS[key].opts).addTo(map);
  map.setLayer = (k) => {
    if (!LAYERS[k]) return;
    map.removeLayer(tl);
    tl = L.tileLayer(LAYERS[k].url, LAYERS[k].opts).addTo(map);
    map.layerKey = k;
    localStorageSet('layer', k);
  };
  map.layerKey = key;
  if (!interactive) { map.dragging.disable(); map.scrollWheelZoom.disable(); }
  return map;
}

export function pinIcon(type) {
  return L.divIcon({ className: `pin ${type}`, iconSize: null });
}

export function poiIcon(emoji, color) {
  return L.divIcon({ className: 'poi-marker', html: `<span style="filter:drop-shadow(0 0 2px ${color})">${emoji}</span>`, iconSize: null });
}

// Linia trasy z obwódką
export function drawRoute(layer, coords, { active = true, onClick } = {}) {
  const latlngs = coords.map((c) => [c[1], c[0]]);
  const casing = L.polyline(latlngs, { color: active ? '#4A1E00' : '#000', weight: active ? 9 : 7, opacity: active ? 0.75 : 0.35, interactive: false });
  const line = L.polyline(latlngs, { color: active ? '#FF7A1A' : '#8C96AA', weight: active ? 5 : 4, opacity: active ? 1 : 0.75, dashArray: active ? null : '6 8' });
  if (onClick) line.on('click', onClick);
  layer.addLayer(casing);
  layer.addLayer(line);
  return line;
}

function localStorageGet(k) { try { return localStorage.getItem('nm_' + k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem('nm_' + k, v); } catch { /* brak */ } }
export const store = { get: localStorageGet, set: localStorageSet };

/**
 * Mapa wewnątrz przewijanej strony: palec i kółko myszy przewijają stronę,
 * a mapa rusza się dopiero po stuknięciu. Stuknięcie obok albo odjechanie od mapy znów ją blokuje.
 * Dwa palce (przybliżanie) działają zawsze.
 */
export function guardMap(map) {
  const box = map.getContainer();
  const touch = matchMedia('(pointer: coarse)').matches;
  const tip = document.createElement('button');
  tip.type = 'button'; tip.className = 'map-guard';
  box.appendChild(tip);
  L.DomEvent.disableClickPropagation(tip);
  let on = null;
  const set = (v) => {
    if (on === v) return;
    on = v;
    if (touch) map.dragging[v ? 'enable' : 'disable']();
    map.scrollWheelZoom[v ? 'enable' : 'disable']();
    box.classList.toggle('map-on', v);
    tip.innerHTML = v ? `${ic('check')} Gotowe` : `${ic('hand')} ${touch ? 'Stuknij, aby przesuwać mapę' : 'Kliknij, aby przybliżać kółkiem'}`;
  };
  set(false);
  tip.addEventListener('click', () => set(!on));
  box.addEventListener('click', (e) => { if (!tip.contains(e.target)) set(true); });
  const outside = (e) => { if (on && !box.contains(e.target)) set(false); };
  document.addEventListener('pointerdown', outside, true);
  const seen = new IntersectionObserver(([x]) => { if (!x.isIntersecting) set(false); }, { threshold: 0.15 });
  seen.observe(box);
  map.on('unload', () => { document.removeEventListener('pointerdown', outside, true); seen.disconnect(); tip.remove(); });
}
