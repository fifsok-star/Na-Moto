// Pogoda na trasie o godzinie przejazdu i profil wysokości (Open-Meteo, bez klucza)
import { traceOf, runs, LEVELS } from './trace.js';
import { ic } from './icons.js';

const API = 'https://api.open-meteo.com/v1';
const memo = new Map();
const once = (k, fn) => { if (!memo.has(k)) memo.set(k, fn().catch((e) => { memo.delete(k); throw e; })); return memo.get(k); };
async function getJson(url) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('Serwer pogody nie odpowiada'); return await r.json(); }
  finally { clearTimeout(t); }
}
const pick = (coords, n) => Array.from({ length: n }, (_, i) => coords[Math.round((i * (coords.length - 1)) / (n - 1))]);

function look(code) {
  if (code >= 95) return ['cloud-lightning', 'burza'];
  if ([71, 73, 75, 77, 85, 86].includes(code)) return ['cloud-snow', 'śnieg'];
  if ([56, 57, 66, 67].includes(code)) return ['cloud-hail', 'marznący deszcz'];
  if (code >= 80 || (code >= 61 && code <= 65)) return ['cloud-rain', 'deszcz'];
  if (code >= 51) return ['cloud-drizzle', 'mżawka'];
  if (code >= 45) return ['cloud-fog', 'mgła'];
  if (code === 3) return ['cloud', 'pochmurno'];
  if (code === 2) return ['cloud-sun', 'częściowe chmury'];
  return ['sun', 'słonecznie'];
}

/** Prognoza w 5 miejscach trasy, każde o godzinie, o której tam będziesz */
export async function rideWeather(coords, duration, depart) {
  const start = new Date(depart).getTime();
  const now = Date.now();
  if (start < now - 3 * 3600e3) return { state: 'past' };
  if (start > now + 14.5 * 86400e3) return { state: 'far' };
  const pts = pick(traceOf(coords).pts, 5); // równo co 1/4 trasy
  const times = pts.map((_, i) => start + (i / 4) * duration * 1000);
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  const q = `latitude=${pts.map((p) => p[1].toFixed(3))}&longitude=${pts.map((p) => p[0].toFixed(3))}`
    + `&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_gusts_10m&daily=sunset&timeformat=unixtime&timezone=GMT&start_date=${day(start)}&end_date=${day(times[4] + 3600e3)}`;
  const raw = await once(q, () => getJson(`${API}/forecast?${q}`));
  const list = Array.isArray(raw) ? raw : [raw];
  const at = list.map((d, i) => {
    const h = d.hourly; const s = times[i] / 1000;
    let k = 0; h.time.forEach((t, j) => { if (Math.abs(t - s) < Math.abs(h.time[k] - s)) k = j; });
    const [icon, text] = look(h.weather_code[k]);
    return { time: times[i], temp: Math.round(h.temperature_2m[k]), prob: h.precipitation_probability[k] ?? 0, mm: h.precipitation[k] ?? 0, gust: Math.round(h.wind_gusts_10m[k] ?? 0), code: h.weather_code[k], icon, text };
  });
  const sunsets = list[list.length - 1].daily?.sunset || [];
  const sunset = sunsets.map((x) => x * 1000).find((x) => x > start) || null;
  return { state: 'ok', at, sunset, arrive: times[4], ...verdict(at) };
}

function verdict(at) {
  const min = Math.min(...at.map((a) => a.temp)), max = Math.max(...at.map((a) => a.temp));
  const gust = Math.max(...at.map((a) => a.gust));
  const wet = at.some((a) => a.prob >= 55 || a.mm >= 0.3);
  if (at.some((a) => a.code >= 95)) return { tone: 'bad', msg: 'Burze na trasie. Lepiej wybrać inny termin.' };
  if (min <= 3 || at.some((a) => ['śnieg', 'marznący deszcz'].includes(a.text))) return { tone: 'bad', msg: `Od ${min}°C. Uwaga, może być ślisko.` };
  if (gust >= 65) return { tone: 'bad', msg: `Porywy wiatru do ${gust} km/h. Trzymaj mocno kierownicę.` };
  if (wet) return { tone: 'mid', msg: 'Zabierz przeciwdeszczówkę.' };
  if (min < 12) return { tone: 'mid', msg: `Chłodno, od ${min}°C. Przyda się podpinka.` };
  if (max >= 31) return { tone: 'mid', msg: `Upał do ${max}°C. Pij wodę i rób postoje.` };
  if (gust >= 45) return { tone: 'mid', msg: `Wietrznie, porywy do ${gust} km/h.` };
  return { tone: 'good', msg: 'Idealnie na moto.' };
}

const hm = (t) => new Date(t).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });

export function weatherHtml(w) {
  if (w.state === 'far') return `<p class="small muted wx-note">Prognoza pojawi się na ok. 2 tygodnie przed wyjazdem.</p>`;
  if (w.state !== 'ok') return '';
  const late = w.sunset && w.arrive > w.sunset;
  return `<div class="wx-verdict ${w.tone}">${ic(w.at.slice().sort((a, b) => b.code - a.code)[0].icon)}<b>${w.msg}</b></div>
    <div class="wx-row">${w.at.map((a, i) => `<div class="wx-col" title="${a.text}"><small>${i === 0 ? 'start' : i === 4 ? 'meta' : hm(a.time)}</small>${ic(a.icon)}<b>${a.temp}°</b><small class="${a.prob >= 55 ? 'wet' : ''}">${a.prob}%</small></div>`).join('')}</div>
    <div class="wx-foot small muted"><span>${ic('wind')} porywy do ${Math.max(...w.at.map((a) => a.gust))} km/h</span>${w.sunset ? `<span class="${late ? 'late' : ''}">${ic('sunset')} ${late ? `dojazd po zachodzie słońca (${hm(w.sunset)})` : `zachód ${hm(w.sunset)}`}</span>` : ''}</div>`;
}

// ---------- profil wysokości ----------
export async function elevation(coords) {
  const even = traceOf(coords).pts;
  const pts = pick(even, Math.min(100, even.length));
  const q = `latitude=${pts.map((p) => p[1].toFixed(4))}&longitude=${pts.map((p) => p[0].toFixed(4))}`;
  const d = await once('e' + q, () => getJson(`${API}/elevation?${q}`));
  if (!d.elevation?.length) throw new Error('Brak danych o wysokości');
  return d.elevation;
}

/** Suma podjazdów i zjazdów; wahania poniżej 10 m pomijamy, bo to szum danych o terenie */
export function climb(el) {
  let up = 0, down = 0, ref = el[0];
  for (const e of el) if (Math.abs(e - ref) >= 10) { if (e > ref) up += e - ref; else down += ref - e; ref = e; }
  return { up: Math.round(up / 10) * 10, down: Math.round(down / 10) * 10 };
}

export function elevationHtml(el, coords, distance) {
  const W = 400, H = 96, base = 78;
  const lo = Math.min(...el), hi = Math.max(...el);
  const span = Math.max(80, hi - lo);
  const xy = el.map((e, i) => [(i * W) / (el.length - 1), base - 6 - ((e - lo) / span) * 62]);
  const c = climb(el);
  const top = xy.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' L');
  const t = traceOf(coords), n = t.level.length - 1;
  const strip = runs(t.level).map((r) => `<rect x="${((r.from / n) * W).toFixed(1)}" y="84" width="${(((r.to - r.from + 1) / n) * W + 0.5).toFixed(1)}" height="7" fill="${LEVELS[r.level].color}"/>`).join('');
  return `<div class="elev" data-km="${distance / 1000}">
    <div class="elev-head"><b>${Math.round(hi)} m</b><span class="small muted">najwyższy punkt</span><span class="elev-read small" id="elev-read">przesuń po wykresie</span></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="M${top} L${W},${base} L0,${base} Z" class="el-fill"/><path d="M${top}" class="el-line"/>${strip}
    <line class="el-cur" x1="-9" x2="-9" y1="4" y2="92"/></svg>
    <div class="elev-sum"><span>${ic('trending-up')} <b>${c.up} m</b> w górę</span><span>${ic('trending-down')} <b>${c.down} m</b> w dół</span><span class="muted">najniżej ${Math.round(lo)} m</span></div></div>`;
}

/** Przesuwanie po profilu → punkt na mapie. onMove(ułamek trasy lub null) */
export function bindElevation(root, el, onMove) {
  const box = root.querySelector('.elev'); if (!box) return;
  const svg = box.querySelector('svg'), cur = box.querySelector('.el-cur'), read = box.querySelector('.elev-read');
  const km = +box.dataset.km;
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    cur.setAttribute('x1', f * 400); cur.setAttribute('x2', f * 400);
    read.textContent = `${Math.round(f * km)} km · ${Math.round(el[Math.round(f * (el.length - 1))])} m n.p.m.`;
    onMove(f);
  };
  svg.addEventListener('pointerdown', (e) => { svg.setPointerCapture(e.pointerId); move(e); });
  svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) move(e); });
  svg.addEventListener('pointerleave', () => { cur.setAttribute('x1', -9); cur.setAttribute('x2', -9); onMove(null); });
}
