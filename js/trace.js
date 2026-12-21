// Ślad trasy pokolorowany według krętości: mapa, miniatury na listach i obrazek do wysłania
/* global L */
import { resample, bearing, lineLength, fmtKm, fmtTime, haversine } from './geo.js';

// Od prostej (chłodny) do serpentyny (gorący)
export const LEVELS = [
  { name: 'prosto', color: '#7C93C4' },
  { name: 'łagodnie', color: '#FFC247' },
  { name: 'kręto', color: '#FF7A1A' },
  { name: 'serpentyny', color: '#F5295F' },
];
const STEP = 40;      // m między próbkami
const WIN = 7;        // najmniejsze okno: próbek w każdą stronę
const cache = new WeakMap();

const turn = (a, b) => { let d = b - a; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };

/** Analiza geometrii: próbki co 40 m, zmiana kierunku, poziom krętości i liczba zakrętów */
export function traceOf(coords) {
  if (cache.has(coords)) return cache.get(coords);
  const len = lineLength(coords);
  // bardzo długie lub sztucznie proste odcinki próbkujemy rzadziej, żeby nie zamulić telefonu
  const pts = resample(coords, Math.max(STEP, len / 9000));
  const n = pts.length;
  const head = new Array(n).fill(0), dTurn = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) head[i] = bearing(pts[i], pts[i + 1]);
  if (n > 1) head[n - 1] = head[n - 2];
  for (let i = 1; i < n; i++) { const d = turn(head[i - 1], head[i]); dTurn[i] = Math.abs(d) > 120 ? 0 : d; }
  const step = n > 1 ? len / (n - 1) : STEP;
  // dwa przejścia średniej kroczącej: okno rośnie z długością trasy, żeby kolory nie migotały
  const win = Math.max(WIN, Math.round((len * 0.004) / step));
  const smooth = (v) => { const c = [0]; v.forEach((x) => c.push(c[c.length - 1] + x)); return v.map((_, i) => { const a = Math.max(0, i - win), e = Math.min(n, i + win + 1); return (c[e] - c[a]) / (e - a); }); };
  const raw = dTurn.map((d) => (Math.abs(d) >= 3 ? Math.abs(d) : 0) / (step / 1000));
  const level = smooth(smooth(raw)).map((dpk) => (dpk < 70 ? 0 : dpk < 150 ? 1 : dpk < 270 ? 2 : 3));
  // zakręt = ciągły skręt w jedną stronę o co najmniej 30°
  let bends = 0, acc = 0;
  for (let i = 1; i < n; i++) {
    const d = dTurn[i];
    if (Math.abs(d) < 2 || (acc && Math.sign(d) !== Math.sign(acc))) { if (Math.abs(acc) >= 30) bends++; acc = Math.abs(d) < 2 ? 0 : d; } else acc += d;
  }
  if (Math.abs(acc) >= 30) bends++;
  const t = { pts, head, dTurn, level, bends, step, len };
  cache.set(coords, t);
  return t;
}

/** Ciągłe odcinki o tym samym poziomie: [{level, from, to}] */
export function runs(level) {
  const out = [];
  let from = 0;
  for (let i = 1; i <= level.length; i++) {
    if (i === level.length || level[i] !== level[from]) { out.push({ level: level[from], from, to: Math.min(i, level.length - 1) }); from = i; }
  }
  return out;
}

/** Trasa na mapie Leaflet; zwraca linię bazową (do dopasowania widoku) */
export function drawTrace(layer, coords, { weight = 6 } = {}) {
  const t = traceOf(coords);
  const ll = t.pts.map((c) => [c[1], c[0]]);
  const casing = L.polyline(ll, { color: '#0B0C0F', weight: weight + 5, opacity: 0.72, interactive: false }).addTo(layer);
  runs(t.level).forEach((r) => L.polyline(ll.slice(r.from, r.to + 1), { color: LEVELS[r.level].color, weight, interactive: false, lineCap: 'round' }).addTo(layer));
  return casing;
}

/** Rzut na prostokąt w×h z marginesem, z zachowaniem proporcji */
function project(pts, w, h, pad) {
  const lat0 = (pts[0][1] * Math.PI) / 180, k = Math.cos(lat0);
  const xs = pts.map((p) => p[0] * k), ys = pts.map((p) => -p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min((w - 2 * pad) / Math.max(1e-6, x1 - x0), (h - 2 * pad) / Math.max(1e-6, y1 - y0));
  const ox = (w - (x1 - x0) * s) / 2, oy = (h - (y1 - y0) * s) / 2;
  return pts.map((_, i) => [ox + (xs[i] - x0) * s, oy + (ys[i] - y0) * s]);
}

function thin(t, max) {
  const k = Math.max(1, Math.ceil(t.pts.length / max));
  const keep = t.pts.map((_, i) => i).filter((i) => i % k === 0 || i === t.pts.length - 1);
  return { pts: keep.map((i) => t.pts[i]), level: keep.map((i) => t.level[i]) };
}

/** Miniatura SVG śladu na listy */
export function traceSvg(coords, { w = 96, h = 96, pad = 12, sw = 3.4, cls = '' } = {}) {
  if (!coords || coords.length < 2) return '';
  const t = thin(traceOf(coords), 260);
  const p = project(t.pts, w, h, pad);
  const line = (a) => a.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ');
  const e = p[p.length - 1];
  return `<svg class="trace ${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">
    ${runs(t.level).map((r) => `<polyline points="${line(p.slice(r.from, r.to + 1))}" stroke="${LEVELS[r.level].color}" stroke-width="${sw}"/>`).join('')}
    <circle cx="${p[0][0].toFixed(1)}" cy="${p[0][1].toFixed(1)}" r="${sw * 1.3}" fill="#4CD787" stroke="var(--card)" stroke-width="1.5"/>
    ${haversine(t.pts[0], t.pts[t.pts.length - 1]) > 400 ? `<circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="${sw * 1.3}" fill="#FF5C5C" stroke="var(--card)" stroke-width="1.5"/>` : ''}
  </svg>`;
}

export function legend() {
  return `<div class="tr-legend" aria-label="Kolory krętości">${LEVELS.map((l) => `<span><i style="background:${l.color}"></i>${l.name}</span>`).join('')}</div>`;
}

const loadImg = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });

/** Obrazek 1080×1350 z trasą – do wysłania na WhatsApp, Instagram itp. */
export async function routeCard({ name, coords, distance, duration, winkle, sub = '', mascot = '' }) {
  const W = 1080, H = 1350;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  try { await Promise.all([document.fonts.load('700 100px "Barlow Condensed"'), document.fonts.load('600 40px Inter')]); } catch { /* zastępcza czcionka */ }
  g.fillStyle = '#0B0C0F'; g.fillRect(0, 0, W, H);
  // warstwice w tle
  g.strokeStyle = '#1A1D24'; g.lineWidth = 3;
  for (let r = 1; r < 13; r++) { g.beginPath(); for (let a = 0; a <= 64; a++) { const th = (a / 64) * 2 * Math.PI; const rr = r * 78 * (1 + 0.13 * Math.sin(3 * th + r * 0.35) + 0.07 * Math.cos(5 * th)); const x = 760 + rr * Math.cos(th), y = 420 + rr * Math.sin(th) * 0.9; if (a) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
  const t = thin(traceOf(coords), 1400);
  const p = project(t.pts, W - 120, 760, 40).map(([x, y]) => [x + 60, y + 70]);
  g.lineCap = g.lineJoin = 'round';
  const stroke = (a, b, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let i = a; i <= b; i++) { if (i === a) g.moveTo(p[i][0], p[i][1]); else g.lineTo(p[i][0], p[i][1]); } g.stroke(); };
  stroke(0, p.length - 1, '#0B0C0F', 30);
  runs(t.level).forEach((r) => stroke(r.from, r.to, LEVELS[r.level].color, 15));
  const dot = (q, c) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(q[0], q[1], 19, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(q[0], q[1], 12, 0, 7); g.fill(); };
  dot(p[p.length - 1], '#FF5C5C'); dot(p[0], '#4CD787');
  // nazwa (do 2 linii)
  g.fillStyle = '#F3F4F6'; g.textBaseline = 'alphabetic';
  let size = 92; const fit = () => { g.font = `700 ${size}px "Barlow Condensed", sans-serif`; const words = name.split(' '), lines = ['']; words.forEach((w) => { const c = lines[lines.length - 1]; const nx = c ? c + ' ' + w : w; if (g.measureText(nx).width > W - 140 && c) lines.push(w); else lines[lines.length - 1] = nx; }); return lines; };
  let lines = fit(); while ((lines.length > 2 || lines.some((l) => g.measureText(l).width > W - 140)) && size > 48) { size -= 6; lines = fit(); }
  let y = 960 + (lines.length === 1 ? 40 : 0);
  lines.slice(0, 2).forEach((l) => { g.fillText(l, 70, y); y += size * 0.98; });
  if (sub) { g.fillStyle = '#A0A6B4'; g.font = '500 34px Inter, sans-serif'; g.fillText(sub, 70, y - size * 0.98 + 56); }
  // liczby
  const st = [[fmtKm(distance), 'dystans'], [fmtTime(duration), 'jazdy'], [String(traceOf(coords).bends), 'zakrętów'], [`${String(winkle ?? '–').replace('.', ',')}/5`, 'krętość']];
  const wid = st.map(([v, l]) => { g.font = '700 66px "Barlow Condensed", sans-serif'; const a = g.measureText(v).width; g.font = '500 28px Inter, sans-serif'; return Math.max(a, g.measureText(l).width); });
  const gap = Math.min(64, (800 - wid.reduce((a, b) => a + b, 0)) / 3);
  let sx = 70;
  st.forEach(([v, l], i) => { const x = sx; sx += wid[i] + gap; g.fillStyle = '#F3F4F6'; g.font = '700 66px "Barlow Condensed", sans-serif'; g.fillText(v, x, 1228); g.fillStyle = '#A0A6B4'; g.font = '500 28px Inter, sans-serif'; g.fillText(l, x, 1272); });
  if (mascot) { const im = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(mascot)); if (im) g.drawImage(im, 900, 1150, 130, 107); }
  g.fillStyle = '#FF7A1A'; g.font = '700 38px "Barlow Condensed", sans-serif'; g.textAlign = 'right'; g.fillText('NA MOTO', 1018, 1296);
  return new Promise((res) => cv.toBlob(res, 'image/png'));
}

export async function shareCard(opts, { onSaved } = {}) {
  const blob = await routeCard(opts);
  const file = new File([blob], `${opts.name.replace(/[^\p{L}\d]+/gu, '_').slice(0, 60) || 'trasa'}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [file], title: opts.name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  onSaved?.();
}
