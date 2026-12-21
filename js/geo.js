// Geometria: odległości, krętość, upraszczanie linii, wybór punktów kształtujących.
// Współrzędne zawsze jako [lon, lat] (jak w GeoJSON).

const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function haversine(a, b) {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a, b) {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) -
    Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

// Punkt w odległości dist (m) od p w kierunku brng (stopnie)
export function destination(p, brng, dist) {
  const d = dist / R, b = rad(brng), la1 = rad(p[1]), lo1 = rad(p[0]);
  const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(b));
  const lo2 = lo1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la1), Math.cos(d) - Math.sin(la1) * Math.sin(la2));
  return [((deg(lo2) + 540) % 360) - 180, deg(la2)];
}

export function lineLength(coords) {
  let s = 0;
  for (let i = 1; i < coords.length; i++) s += haversine(coords[i - 1], coords[i]);
  return s;
}

// Punkty co `step` metrów wzdłuż linii (z interpolacją)
export function resample(coords, step) {
  if (coords.length < 2) return coords.slice();
  const out = [coords[0]];
  let carry = 0;
  for (let i = 1; i < coords.length; i++) {
    let a = coords[i - 1];
    const b = coords[i];
    let seg = haversine(a, b);
    while (carry + seg >= step) {
      const t = (step - carry) / seg;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      out.push(p);
      seg -= step - carry;
      a = p;
      carry = 0;
    }
    carry += seg;
  }
  const last = coords[coords.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

// Krętość: suma zmian kierunku (stopnie) na kilometr, liczona co 40 m.
// Ignoruje zawracanie i szum GPS. Typowo: autostrada ~10–30, zwykła droga 40–90,
// kręta droga 120–250, przełęcze górskie 300+.
export function curvature(coords) {
  const pts = resample(coords, 40);
  if (pts.length < 3) return 0;
  let total = 0;
  for (let i = 2; i < pts.length; i++) {
    const b1 = bearing(pts[i - 2], pts[i - 1]);
    const b2 = bearing(pts[i - 1], pts[i]);
    let d = Math.abs(b2 - b1);
    if (d > 180) d = 360 - d;
    if (d >= 4 && d <= 120) total += d;
  }
  const km = lineLength(coords) / 1000;
  return km > 0 ? total / km : 0;
}

// Ocena krętości 1–5 (jak „winkle” w aplikacjach motocyklowych)
export function winkleRating(degPerKm) {
  const steps = [[35, 1], [65, 1.5], [95, 2], [125, 2.5], [160, 3], [200, 3.5], [250, 4], [310, 4.5]];
  for (const [lim, r] of steps) if (degPerKm < lim) return r;
  return 5;
}

// Douglas–Peucker (tolerancja w metrach, przybliżenie płaskie)
export function simplify(coords, tol) {
  if (coords.length <= 2) return coords.slice();
  const lat0 = rad(coords[0][1]);
  const kx = 111320 * Math.cos(lat0), ky = 110540;
  const P = coords.map((c) => [c[0] * kx, c[1] * ky]);
  const keep = new Uint8Array(coords.length);
  keep[0] = keep[coords.length - 1] = 1;
  const stack = [[0, coords.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD = 0, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = segDist(P[i], P[s], P[e]);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return coords.filter((_, i) => keep[i]);
}

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1];
  return Math.sqrt(x * x + y * y);
}

// Indeks punktu linii najbliższego do p
export function nearestIndex(coords, p) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const d = (coords[i][0] - p[0]) ** 2 + ((coords[i][1] - p[1]) * 1.6) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// Wybiera punkty pośrednie, które zmuszą inną nawigację (Google, Mapy.com)
// do poprowadzenia tą samą drogą. fixed = punkty obowiązkowe (np. przystanki użytkownika).
// Zwraca listę [lon,lat] bez startu i mety, w kolejności jazdy, max `max` sztuk.
export function shapingPoints(coords, fixed, max) {
  if (coords.length < 3 || max <= 0) return [];
  const n = coords.length;
  const chosen = new Set([0, n - 1]);
  const fixedIdx = [];
  for (const f of fixed) {
    const i = nearestIndex(coords, f);
    if (i > 0 && i < n - 1) { chosen.add(i); fixedIdx.push(i); }
  }
  const lat0 = rad(coords[0][1]);
  const kx = 111320 * Math.cos(lat0), ky = 110540;
  const P = coords.map((c) => [c[0] * kx, c[1] * ky]);
  const cumul = [0];
  for (let i = 1; i < n; i++) cumul.push(cumul[i - 1] + haversine(coords[i - 1], coords[i]));

  // Iteracyjnie dodaj punkt, który najbardziej odbiega od dotychczasowego przybliżenia,
  // a przy remisie preferuj długie odcinki bez punktu.
  while (chosen.size - 2 < max) {
    const sorted = [...chosen].sort((a, b) => a - b);
    let best = -1, bestScore = 0;
    for (let k = 1; k < sorted.length; k++) {
      const s = sorted[k - 1], e = sorted[k];
      if (e - s < 2) continue;
      const span = cumul[e] - cumul[s];
      let maxD = 0, idx = -1;
      const stride = Math.max(1, Math.floor((e - s) / 400));
      for (let i = s + 1; i < e; i += stride) {
        const d = segDist(P[i], P[s], P[e]);
        if (d > maxD) { maxD = d; idx = i; }
      }
      // Na długich prostych odcinkach i tak warto wstawić punkt w połowie
      if (maxD < 300 && span > 40000) {
        const mid = cumul[s] + span / 2;
        idx = s + 1; while (idx < e - 1 && cumul[idx] < mid) idx++;
        maxD = 300;
      }
      const score = maxD * Math.sqrt(span / 1000 + 1);
      if (idx > 0 && score > bestScore) { bestScore = score; best = idx; }
    }
    if (best < 0 || bestScore < 150) break;
    chosen.add(best);
  }
  // Jeśli punktów obowiązkowych jest więcej niż limit, bierz równomiernie
  let inner = [...chosen].filter((i) => i !== 0 && i !== n - 1).sort((a, b) => a - b);
  if (inner.length > max) {
    const must = new Set(fixedIdx);
    const opt = inner.filter((i) => !must.has(i));
    while (inner.length > max && opt.length) {
      opt.splice(Math.floor(opt.length / 2), 1);
      inner = [...must, ...opt].sort((a, b) => a - b);
    }
    if (inner.length > max) {
      const step = inner.length / max;
      inner = Array.from({ length: max }, (_, k) => inner[Math.floor(k * step + step / 2)]);
    }
  }
  return inner.map((i) => coords[i]);
}

// Punkty co ~`step` m (do zapytań POI)
export function samplePoints(coords, maxPts) {
  const len = lineLength(coords);
  const step = Math.max(500, len / maxPts);
  return resample(coords, step);
}

export function bbox(coords) {
  let w = 180, s = 90, e = -180, n = -90;
  for (const [x, y] of coords) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return [w, s, e, n];
}

export function fmtKm(m) {
  return m >= 10000 ? `${Math.round(m / 1000)} km` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

export function fmtTime(s) {
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}
