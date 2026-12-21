// Ciekawe miejsca wzdłuż trasy (OpenStreetMap / Overpass API – bez klucza)
import { samplePoints, nearestIndex, haversine } from './geo.js';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export const CATEGORIES = {
  view:    { label: 'Punkty widokowe', icon: '🏔️', color: '#4FC3F7' },
  castle:  { label: 'Zamki i ruiny',   icon: '🏰', color: '#FFB74D' },
  history: { label: 'Zabytki',         icon: '🏛️', color: '#CE93D8' },
  nature:  { label: 'Przyroda',        icon: '🌲', color: '#81C784' },
  museum:  { label: 'Muzea',           icon: '🖼️', color: '#F48FB1' },
  food:    { label: 'Kawa i jedzenie', icon: '☕', color: '#BCAAA4' },
  fuel:    { label: 'Stacje paliw',    icon: '⛽', color: '#90A4AE' },
};

function classify(t) {
  if (t.tourism === 'viewpoint' || t.man_made === 'observation_tower' || t.natural === 'peak') return 'view';
  if (t.historic === 'castle' || t.historic === 'ruins' || t.historic === 'fort' || t.historic === 'manor') return 'castle';
  if (t.historic) return 'history';
  if (t.natural || t.leisure === 'nature_reserve' || t.boundary === 'national_park') return 'nature';
  if (t.tourism === 'museum') return 'museum';
  if (t.amenity === 'fuel') return 'fuel';
  if (t.amenity) return 'food';
  if (t.tourism === 'attraction') return 'history';
  return 'history';
}

export async function findPois(coords, { radius = 2500, include = ['view', 'castle', 'history', 'nature', 'museum'] } = {}) {
  const pts = samplePoints(coords, 45);
  const poly = pts.map((p) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`).join(',');
  const A = `(around:${radius},${poly})`;
  const A2 = `(around:${Math.min(radius, 800)},${poly})`;
  const parts = [];
  if (include.includes('view')) parts.push(`nwr${A}["tourism"="viewpoint"];`, `nwr${A}["man_made"="observation_tower"]["tourism"];`, `node${A}["natural"="peak"]["name"]["wikidata"];`);
  if (include.includes('castle')) parts.push(`nwr${A}["historic"~"^(castle|ruins|fort|manor)$"]["name"];`);
  if (include.includes('history')) parts.push(`nwr${A}["historic"~"^(monument|memorial|archaeological_site|church|monastery|city_gate|tower)$"]["name"]["wikidata"];`, `nwr${A}["tourism"="attraction"]["name"];`);
  if (include.includes('nature')) parts.push(`nwr${A}["natural"~"^(waterfall|cave_entrance|rock|gorge|spring|arch)$"]["name"];`, `nwr${A}["waterway"="waterfall"]["name"];`);
  if (include.includes('museum')) parts.push(`nwr${A}["tourism"="museum"]["name"];`);
  if (include.includes('food')) parts.push(`nwr${A2}["amenity"~"^(cafe|restaurant)$"]["name"];`);
  if (include.includes('fuel')) parts.push(`nwr${A2}["amenity"="fuel"];`);
  const q = `[out:json][timeout:40];(${parts.join('')});out center tags 400;`;

  let data, lastErr;
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (!res.ok) throw new Error('Overpass ' + res.status);
      data = await res.json();
      break;
    } catch (e) { lastErr = e; }
  }
  if (!data) throw lastErr || new Error('Brak odpowiedzi Overpass');

  const seen = new Set();
  const out = [];
  for (const el of data.elements || []) {
    const t = el.tags || {};
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    if (lat == null) continue;
    const cat = classify(t);
    const name = t['name:pl'] || t.name || (cat === 'view' ? 'Punkt widokowy' : cat === 'fuel' ? (t.brand || 'Stacja paliw') : null);
    if (!name) continue;
    const key = name.toLowerCase() + Math.round(lat * 200) + Math.round(lon * 200);
    if (seen.has(key)) continue;
    seen.add(key);
    const idx = nearestIndex(coords, [lon, lat]);
    const off = haversine(coords[idx], [lon, lat]);
    if (off > radius * 1.6) continue;
    let rank = 0;
    if (t.wikipedia || t.wikidata) rank += 3;
    if (t.tourism === 'viewpoint') rank += 2;
    if (cat === 'castle') rank += 2;
    if (t.website) rank += 1;
    if (t.description) rank += 1;
    rank -= off / 2000;
    out.push({
      id: el.type + el.id, name, cat, lat, lon, off, idx, rank,
      desc: t['description:pl'] || t.description || '',
      wiki: t.wikipedia || '',
      ele: t.ele || '',
    });
  }
  // Najciekawsze, ale rozłożone po całej trasie
  out.sort((a, b) => b.rank - a.rank);
  const picked = [];
  const bucket = new Map();
  const nb = Math.max(1, Math.floor(coords.length / 12));
  for (const p of out) {
    const b = Math.floor(p.idx / nb);
    const c = bucket.get(b) || 0;
    if (c >= 4 && !['fuel', 'food'].includes(p.cat)) continue;
    bucket.set(b, c + 1);
    picked.push(p);
    if (picked.length >= 60) break;
  }
  return picked.sort((a, b) => a.idx - b.idx);
}

export function wikiUrl(w) {
  if (!w) return '';
  const [lang, ...rest] = w.split(':');
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(rest.join(':').replace(/ /g, '_'))}`;
}
