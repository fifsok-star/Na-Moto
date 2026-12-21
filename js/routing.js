// Planowanie tras „pod motocykl”.
// OpenRouteService nie ma profilu motocyklowego ani wagi krętości, więc:
//  1) liczymy kilka wariantów (bezpośredni + objazdy przez przesunięte punkty),
//  2) każdy oceniamy: krętość, udział autostrad/ekspresówek, szutry, jazda po mieście, nadłożona droga,
//  3) pokazujemy najlepsze. Pętle („przejażdżka z domu”) generujemy sami na elipsie wokół startu.

import { orsDirections } from './supa.js';
import { haversine, bearing, destination, curvature, winkleRating, lineLength } from './geo.js';

export const STYLES = {
  fast:   { label: 'Najszybciej', avoidHighways: false, detour: 0,    maxExtra: 0.0 },
  curvy:  { label: 'Kręto',       avoidHighways: true,  detour: 0.18, maxExtra: 0.45 },
  extra:  { label: 'Bardzo kręto', avoidHighways: true, detour: 0.32, maxExtra: 0.9 },
};

function buildBody(coords, prefs, radiuses) {
  const avoid = [];
  if (prefs.avoidHighways) avoid.push('highways');
  if (prefs.avoidTolls) avoid.push('tollways');
  if (prefs.avoidFerries) avoid.push('ferries');
  const body = {
    coordinates: coords,
    instructions: false,
    preference: 'recommended',
    extra_info: ['waycategory', 'waytype', 'surface'],
    radiuses: radiuses ?? coords.map(() => 2000),
  };
  if (avoid.length) body.options = { avoid_features: avoid };
  return body;
}

// Udział długości (0–1) fragmentów spełniających warunek na podstawie extras ORS
function shareOf(extra, coords, pred) {
  if (!extra?.values) return 0;
  let hit = 0, all = 0;
  for (const [from, to, v] of extra.values) {
    let len = 0;
    for (let i = from + 1; i <= to && i < coords.length; i++) len += haversine(coords[i - 1], coords[i]);
    all += len;
    if (pred(v)) hit += len;
  }
  return all ? hit / all : 0;
}

export function analyse(feature) {
  const coords = feature.geometry.coordinates;
  const p = feature.properties;
  const ex = p.extras || {};
  const curv = curvature(coords);
  const highway = shareOf(ex.waycategory, coords, (v) => v & 1);
  const unpaved = shareOf(ex.waycategory, coords, (v) => (v & 8) || (v & 16));
  const street = shareOf(ex.waytype, coords, (v) => v === 3);
  const ferry = shareOf(ex.waycategory, coords, (v) => v & 4);
  return {
    coords,
    distance: p.summary.distance,
    duration: p.summary.duration,
    curvature: curv,
    winkle: winkleRating(curv),
    highway, unpaved, street, ferry,
    wayPoints: p.way_points,
  };
}

function score(r, baseDistance, style) {
  const extra = baseDistance ? Math.max(0, r.distance / baseDistance - 1) : 0;
  let s = r.curvature * (1 - 0.85 * r.highway) * (1 - 0.5 * r.street);
  s -= r.unpaved * 250;
  if (style !== 'fast') s -= Math.max(0, extra - STYLES[style].maxExtra * 0.5) * 120;
  else s = -r.duration;
  return s;
}

async function tryRoute(coords, prefs, radiuses) {
  const fc = await orsDirections(buildBody(coords, prefs, radiuses));
  if (!fc?.features?.length) throw new Error(fc?.error?.message || 'Brak trasy');
  const r = analyse(fc.features[0]);
  r.input = coords;
  r.radiuses = radiuses ?? coords.map(() => 2000);
  return r;
}

// Gdzie wstawić nowy punkt (np. ciekawe miejsce), żeby pasował do kolejności jazdy
export function insertionIndex(route, p, nearestIdxFn) {
  const gi = nearestIdxFn(route.coords, p);
  const wp = route.wayPoints || [];
  let at = 1;
  for (let k = 0; k < wp.length - 1; k++) if (wp[k] <= gi) at = k + 1;
  return Math.min(at, route.input.length - 1);
}

// Przesunięcie punktu prostopadle do odcinka a→b
function offsetPoint(a, b, t, frac, side) {
  const len = haversine(a, b);
  const br = bearing(a, b);
  const base = destination(a, br, len * t);
  return destination(base, br + 90 * side, len * frac);
}

/**
 * Trasa z A do B (z opcjonalnymi przystankami).
 * points: [[lon,lat], ...] (min. 2), style: fast|curvy|extra
 * Zwraca do 3 wariantów posortowanych od najlepszego.
 */
export async function planAB(points, style, prefs, onProgress) {
  const st = STYLES[style];
  const p = { ...prefs, avoidHighways: prefs.avoidHighways ?? st.avoidHighways };
  onProgress?.('Liczę trasę bazową…');
  const userRad = points.map(() => 1500);
  const base = await tryRoute(points, p, userRad);
  base.label = style === 'fast' ? 'Najszybsza' : 'Bezpośrednia';
  base.shaping = [];
  if (style === 'fast') return [base];

  // Warianty z objazdami na najdłuższym odcinku
  let li = 0, best = 0;
  for (let i = 1; i < points.length; i++) {
    const d = haversine(points[i - 1], points[i]);
    if (d > best) { best = d; li = i; }
  }
  const variants = [];
  if (best > 12000) {
    const a = points[li - 1], b = points[li];
    const f = st.detour;
    const plans = [
      { label: 'Objazd w lewo',   via: [offsetPoint(a, b, 0.5, f, -1)] },
      { label: 'Objazd w prawo',  via: [offsetPoint(a, b, 0.5, f, 1)] },
      { label: 'Zygzak',          via: [offsetPoint(a, b, 0.3, f * 0.8, -1), offsetPoint(a, b, 0.7, f * 0.8, 1)] },
      { label: 'Zygzak odwrotny', via: [offsetPoint(a, b, 0.3, f * 0.8, 1), offsetPoint(a, b, 0.7, f * 0.8, -1)] },
    ];
    onProgress?.('Szukam krętych wariantów…');
    const results = await Promise.allSettled(plans.map(async (pl) => {
      const coords = [...points.slice(0, li), ...pl.via, ...points.slice(li)];
      const rad = [...userRad.slice(0, li), ...pl.via.map(() => 6000), ...userRad.slice(li)];
      const r = await tryRoute(coords, p, rad);
      r.label = pl.label;
      r.shaping = pl.via;
      r.insertAt = li;
      return r;
    }));
    for (const res of results) if (res.status === 'fulfilled') variants.push(res.value);
  }

  const all = [base, ...variants]
    .filter((r) => r === base || r.distance <= base.distance * (1 + st.maxExtra))
    .filter((r) => !hasBacktrack(r.coords));
  all.forEach((r) => { r.score = score(r, base.distance, style); });
  all.sort((x, y) => y.score - x.score);
  return dedupe(all).slice(0, 3);
}

/**
 * Pętla z punktu startowego.
 * mode: 'distance' (km) | 'time' (min) | 'radius' (km – najdalszy punkt od startu)
 * direction: null (dowolny) albo azymut w stopniach
 */
export async function planLoop(start, mode, value, style, prefs, direction, onProgress) {
  const st = STYLES[style === 'fast' ? 'curvy' : style];
  const p = { ...prefs, avoidHighways: prefs.avoidHighways ?? true };
  const avgSpeed = style === 'extra' ? 50 : 58; // km/h na krętych drogach lokalnych
  const roadFactor = 1.3;

  // Elipsa przechodząca przez start; d = długość osi głównej (najdalszy punkt od startu)
  let targetKm;
  let d;
  const aspect = 0.62;
  const perimeterFactor = Math.PI * (0.5 + 0.5 * aspect); // obwód elipsy ≈ π(a+b) dla a=d/2, b=aspect·d/2
  if (mode === 'radius') {
    d = value;
    targetKm = d * perimeterFactor * roadFactor;
  } else {
    targetKm = mode === 'time' ? (value / 60) * avgSpeed : value;
    d = targetKm / (perimeterFactor * roadFactor);
  }

  const seedBase = direction ?? Math.random() * 360;
  const dirs = direction != null ? [direction - 25, direction, direction + 25] : [seedBase, seedBase + 120, seedBase + 240];

  onProgress?.('Układam pętle w różnych kierunkach…');
  const make = async (dir, dKm, label) => {
    const via = ellipsePoints(start, dir, dKm * 1000, aspect, dKm > 120 ? 7 : dKm > 50 ? 6 : 5);
    const coords = [start, ...via, start];
    const rad = coords.map((_, i) => (i === 0 || i === coords.length - 1 ? 1500 : Math.min(15000, 2000 + dKm * 60)));
    const r = await tryRoute(coords, p, rad);
    r.label = label;
    r.shaping = via;
    r.dir = dir;
    r.dKm = dKm;
    return r;
  };
  const names = (b) => `Pętla na ${compass(b)}`;
  const first = await Promise.allSettled(dirs.map((dir) => make(dir, d, names(dir))));
  let loops = first.filter((x) => x.status === 'fulfilled').map((x) => x.value);
  if (!loops.length) {
    const reason = first.find((x) => x.status === 'rejected')?.reason?.message;
    throw new Error('Nie udało się ułożyć pętli' + (reason ? `: ${reason}` : ''));
  }

  const targetM = mode === 'time' ? null : targetKm * 1000;
  const targetS = mode === 'time' ? value * 60 : null;
  const off = (r) => (targetS ? r.duration / targetS : r.distance / targetM);

  // Korekta długości dla najlepszych kierunków
  loops.forEach((r) => { r.score = score(r, 0, 'curvy') - Math.abs(off(r) - 1) * 150; });
  loops.sort((a, b) => b.score - a.score);
  const toFix = loops.filter((r) => Math.abs(off(r) - 1) > 0.15).slice(0, 2);
  if (toFix.length) {
    onProgress?.('Dopasowuję długość pętli…');
    const fixed = await Promise.allSettled(toFix.map((r) => make(r.dir, r.dKm / Math.max(0.5, Math.min(2, off(r))), r.label)));
    for (const f of fixed) {
      if (f.status !== 'fulfilled') continue;
      const i = loops.findIndex((r) => r.label === f.value.label);
      if (i >= 0 && Math.abs(off(f.value) - 1) < Math.abs(off(loops[i]) - 1)) loops[i] = f.value;
    }
  }
  if (mode === 'radius') {
    // nie wyjeżdżaj wyraźnie poza promień
    loops = loops.filter((r) => maxDistFrom(start, r.coords) <= value * 1000 * 1.25 || loops.length === 1);
  }
  loops.forEach((r) => {
    r.score = score(r, 0, 'curvy') - Math.abs(off(r) - 1) * 150 - (hasBacktrack(r.coords) ? 80 : 0);
  });
  loops.sort((a, b) => b.score - a.score);
  return dedupe(loops).slice(0, 3);
}

function ellipsePoints(start, dir, d, aspect, n) {
  // Elipsa o osi głównej d, start na jednym końcu osi; punkty rozłożone równomiernie po kącie
  const a = d / 2, b = (aspect * d) / 2;
  const center = destination(start, dir, a);
  const pts = [];
  const side = Math.random() < 0.5 ? 1 : -1;
  for (let k = 1; k <= n; k++) {
    const t = Math.PI + side * (2 * Math.PI * k) / (n + 1); // zaczynamy od startu (t=π)
    const x = a * Math.cos(t), y = b * Math.sin(t);
    const dist = Math.hypot(x, y);
    const ang = (Math.atan2(y, x) * 180) / Math.PI; // względem osi głównej
    pts.push(destination(center, dir + ang, dist));
  }
  return pts;
}

function maxDistFrom(p, coords) {
  let m = 0;
  for (let i = 0; i < coords.length; i += 5) m = Math.max(m, haversine(p, coords[i]));
  return m;
}

// Wykrywa „ślepe zaułki” – jazda tą samą drogą tam i z powrotem do punktu pośredniego
function hasBacktrack(coords) {
  const step = Math.max(1, Math.floor(coords.length / 300));
  const seen = new Map();
  let dup = 0, total = 0;
  for (let i = 0; i < coords.length; i += step) {
    const key = coords[i][0].toFixed(3) + ',' + coords[i][1].toFixed(3);
    total++;
    const prev = seen.get(key);
    if (prev !== undefined && i - prev > 20 * step) dup++;
    else seen.set(key, i);
  }
  return total > 0 && dup / total > 0.12;
}

function dedupe(list) {
  const out = [];
  for (const r of list) {
    if (!out.some((o) => Math.abs(o.distance - r.distance) / r.distance < 0.02 && Math.abs(o.curvature - r.curvature) < 8)) out.push(r);
  }
  return out;
}

export function compass(b) {
  const names = ['północ', 'północny wschód', 'wschód', 'południowy wschód', 'południe', 'południowy zachód', 'zachód', 'północny zachód'];
  return names[Math.round((((b % 360) + 360) % 360) / 45) % 8];
}

// Ponowne przeliczenie trasy przez konkretne punkty (np. po dodaniu ciekawego miejsca)
export async function routeThrough(points, prefs, radiuses) {
  return tryRoute(points, prefs, radiuses);
}

export { lineLength };
