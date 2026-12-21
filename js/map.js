// Mapa (Leaflet + darmowe podkłady OpenStreetMap)
/* global L */
import { DEFAULT_CENTER, DEFAULT_ZOOM } from './config.js';

export const LAYERS = {
  voyager: {
    name: 'Drogowa', desc: 'Czytelne drogi (CARTO Voyager)',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    opts: { subdomains: 'abcd', maxZoom: 19, attribution: '© OpenStreetMap, © CARTO' },
  },
  dark: {
    name: 'Ciemna', desc: 'Na noc (CARTO Dark)',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    opts: { subdomains: 'abcd', maxZoom: 19, attribution: '© OpenStreetMap, © CARTO' },
  },
  osm: {
    name: 'OpenStreetMap', desc: 'Klasyczna, dużo szczegółów',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    opts: { maxZoom: 19, attribution: '© OpenStreetMap' },
  },
  topo: {
    name: 'Teren', desc: 'Poziomice i góry (OpenTopoMap)',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    opts: { subdomains: 'abc', maxZoom: 17, attribution: '© OpenStreetMap, SRTM, © OpenTopoMap' },
  },
};

export function createMap(el, { interactive = true } = {}) {
  const map = L.map(el, { zoomControl: false, attributionControl: true, tap: true }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
  let key = localStorageGet('layer') || 'voyager';
  if (!LAYERS[key]) key = 'voyager';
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
