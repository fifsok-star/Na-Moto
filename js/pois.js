// Ciekawe miejsca wzdłuż trasy (OpenStreetMap / Overpass API – bez klucza)
// Szybka metoda: trasa dzielona na odcinki, dla każdego prostokąt (bbox) – takie zapytania Overpass liczy błyskawicznie.
// Odległość od trasy liczymy już w przeglądarce. Pytamy 2 serwery naraz i bierzemy szybszą odpowiedź.
import { nearestIndex, haversine, lineLength, resample } from './geo.js';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export const CATEGORIES = {
  pass:    { label: 'Przełęcze',       icon: '⛰️', color: '#FFD54F' },
  view:    { label: 'Punkty widokowe', icon: '🏔️', color: '#4FC3F7' },
  castle:  { label: 'Zamki i ruiny',   icon: '🏰', color: '#FFB74D' },
  history: { label: 'Zabytki',         icon: '🏛️', color: '#CE93D8' },
  nature:  { label: 'Przyroda',        icon: '🌲', color: '#81C784' },
  museum:  { label: 'Muzea',           icon: '🖼️', color: '#F48FB1' },
  food:    { label: 'Kawa i jedzenie', icon: '☕', color: '#BCAAA4' },
  fuel:    { label: 'Stacje paliw',    icon: '⛽', color: '#90A4AE' },
};
export const SERVICE_CATS = ['food', 'fuel'];

function classify(t) {
  if (t.mountain_pass === 'yes') return 'pass';
  if (t.tourism === 'viewpoint' || t.man_made === 'observation_tower' || t.natural === 'peak') return 'view';
  if (['castle', 'ruins', 'fort', 'manor'].includes(t.historic)) return 'castle';
  if (t.tourism === 'museum') return 'museum';
  if (t.amenity === 'fuel') return 'fuel';
  if (t.amenity === 'cafe' || t.amenity === 'restaurant') return 'food';
  if (t.natural || t.waterway === 'waterfall') return 'nature';
  return 'history';
}

// Odcinki trasy → prostokąty powiększone o promień
function boxes(coords, radius) {
  const len = lineLength(coords);
  const step = Math.max(15000, len / 14);
  const pts = resample(coords, step);
  const out = [];
  const dLat = radius / 111000;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dLon = radius / (111000 * Math.cos((a[1] * Math.PI) / 180));
    out.push([
      Math.min(a[1], b[1]) - dLat, Math.min(a[0], b[0]) - dLon,
      Math.max(a[1], b[1]) + dLat, Math.max(a[0], b[0]) + dLon,
    ].map((x) => x.toFixed(4)).join(','));
  }
  return out;
}

function sightFilters(include) {
  const f = [];
  if (include.includes('pass')) f.push('node{B}["mountain_pass"="yes"]["name"];');
  if (include.includes('view')) f.push('node{B}["tourism"="viewpoint"];', 'nwr{B}["man_made"="observation_tower"]["name"];', 'node{B}["natural"="peak"]["name"]["wikidata"];');
  if (include.includes('castle')) f.push('nwr{B}["historic"~"^(castle|ruins|fort|manor)$"]["name"];');
  if (include.includes('history')) f.push('nwr{B}["tourism"="attraction"]["name"];', 'nwr{B}["historic"~"^(monastery|archaeological_site|monument|city_gate|church|wayside_shrine)$"]["name"]["wikidata"];');
  if (include.includes('nature')) f.push('node{B}["natural"~"^(waterfall|cave_entrance|arch|rock|gorge)$"]["name"];', 'node{B}["waterway"="waterfall"]["name"];');
  if (include.includes('museum')) f.push('nwr{B}["tourism"="museum"]["name"];');
  if (include.includes('food')) f.push('node{B}["amenity"="cafe"]["name"];', 'node{B}["amenity"="restaurant"]["name"]["cuisine"];');
  if (include.includes('fuel')) f.push('node{B}["amenity"="fuel"];');
  return f;
}

const cache = new Map();

async function overpass(q) {
  if (cache.has(q)) return cache.get(q);
  const ctrls = [];
  const ask = (url) => {
    const ctrl = new AbortController();
    ctrls.push(ctrl);
    const timer = setTimeout(() => ctrl.abort(), 30000);
    return fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctrl.signal })
      .then(async (res) => {
        clearTimeout(timer);
        if (!res.ok) throw new Error('Overpass ' + res.status);
        const j = await res.json();
        if (j.remark && /runtime error|timed out/i.test(j.remark) && !j.elements?.length) throw new Error('Overpass: przekroczony czas');
        return j;
      });
  };
  let data;
  try {
    // dwa serwery naraz – bierzemy szybszy
    data = await Promise.any([ask(ENDPOINTS[0]), ask(ENDPOINTS[1])]);
  } catch {
    data = await ask(ENDPOINTS[2]);
  }
  ctrls.forEach((c) => { try { c.abort(); } catch { /* ok */ } });
  cache.set(q, data);
  return data;
}

export async function findPois(coords, { radius = 3000, include = ['pass', 'view', 'castle', 'history', 'nature', 'museum'] } = {}) {
  const filters = sightFilters(include);
  if (!filters.length) return [];
  const bs = boxes(coords, radius);
  const body = bs.map((b) => filters.map((f) => f.replaceAll('{B}', `(${b})`)).join('')).join('');
  const data = await overpass(`[out:json][timeout:25];(${body});out center tags qt 1500;`);

  // indeks trasy co ~150 m – szybkie liczenie odległości
  const thin = resample(coords, 150);
  const seen = new Set();
  const out = [];
  for (const el of data.elements || []) {
    const t = el.tags || {};
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    if (lat == null) continue;
    const cat = classify(t);
    if (!include.includes(cat) && !(cat === 'view' && include.includes('pass'))) continue;
    const name = t['name:pl'] || t.name || (cat === 'view' ? 'Punkt widokowy' : cat === 'fuel' ? (t.brand || t.operator || 'Stacja paliw') : null);
    if (!name) continue;
    const key = name.toLowerCase() + Math.round(lat * 200) + Math.round(lon * 200);
    if (seen.has(key)) continue;
    seen.add(key);
    const ti = nearestIndex(thin, [lon, lat]);
    const off = haversine(thin[ti], [lon, lat]);
    const maxOff = SERVICE_CATS.includes(cat) ? Math.min(radius, 1200) : radius;
    if (off > maxOff) continue;
    const idx = nearestIndex(coords, thin[ti]);
    let rank = 0;
    if (t.wikipedia || t.wikidata) rank += 3;
    if (cat === 'pass') rank += 4;
    if (cat === 'view') rank += 2;
    if (cat === 'castle') rank += 2;
    if (t.website) rank += 1;
    if (t.description) rank += 1;
    if (t.ele) rank += 0.5;
    rank -= off / 2500;
    out.push({
      id: el.type + el.id, name, cat, lat, lon, off, idx, rank,
      desc: t['description:pl'] || t.description || '',
      wiki: t.wikipedia || '',
      ele: t.ele || '',
    });
  }
  // najciekawsze, rozłożone po całej trasie
  out.sort((a, b) => b.rank - a.rank);
  const picked = [];
  const bucket = new Map();
  const nb = Math.max(1, Math.floor(coords.length / 14));
  for (const p of out) {
    const b = Math.floor(p.idx / nb);
    const c = bucket.get(b) || 0;
    const svc = SERVICE_CATS.includes(p.cat);
    if (c >= 5 && !svc) continue;
    bucket.set(b, c + 1);
    picked.push(p);
    if (picked.length >= 90) break;
  }
  return picked.sort((a, b) => a.idx - b.idx);
}

export function wikiUrl(w) {
  if (!w) return '';
  const [lang, ...rest] = w.split(':');
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(rest.join(':').replace(/ /g, '_'))}`;
}
