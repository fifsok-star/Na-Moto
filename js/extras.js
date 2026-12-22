// Dodatki: kolor aplikacji, garaż ze statystykami, najbliższy przejazd na mapie, klakson maskotki, wibracje
import { $, esc } from './ui.js';
import { ic } from './icons.js';
import * as api from './supa.js';
import * as settings from './settings.js';
import { traceSvg } from './trace.js';
import { paintCase, visitCountries } from './stickers.js';
import { ranksHtml, showRanks } from './ranks.js';

const X = { ctx: null };
export const ACCENTS = ['#FF7A1A', '#FFC400', '#B6F23C', '#2EE6A6', '#35C9FF', '#A78BFF', '#FF7AB8', '#FF6B5E'];

export function applyAccent(c) {
  const ok = /^#[0-9a-f]{6}$/i.test(c || '') ? c : ACCENTS[0];
  document.documentElement.style.setProperty('--accent', ok);
  try { localStorage.setItem('nm_accent', ok); } catch { /* brak */ }
}

export function initExtras(ctx) {
  X.ctx = ctx;
  applyAccent(settings.get('ui.accent') || ACCENTS[0]);
  const paint = () => {
    const cur = (settings.get('ui.accent') || ACCENTS[0]).toLowerCase();
    $('#accent-colors').innerHTML = ACCENTS.map((c) => `<button type="button" class="sw ${c.toLowerCase() === cur ? 'on' : ''}" data-ac="${c}" style="background:${c}" aria-label="Kolor ${c}"></button>`).join('');
  };
  $('#accent-colors').addEventListener('click', (e) => { const b = e.target.closest('[data-ac]'); if (!b) return; settings.set('ui.accent', b.dataset.ac); applyAccent(b.dataset.ac); paint(); });
  paint();
  renderGarage();
  document.addEventListener('statschange', renderGarage);
  document.addEventListener('tripdone', (e) => visitCountries(e.detail?.trail));
  $('#ranks').addEventListener('click', (e) => { const b = e.target.closest('[data-rank]'); if (b) showRanks(b.dataset.rank, settings.get('stats') || {}); });
  nextRide();
  setInterval(() => { if (!document.hidden) nextRide(); }, 120000);
  $('#next-ride').addEventListener('click', () => { const id = $('#next-ride').dataset.id; if (id) { ctx.goView('rides'); ctx.openRide(id); } });

  // klakson: stuknij dowolną maskotkę
  document.addEventListener('click', (e) => {
    const m = e.target.closest?.('.mascot-mini, #mascot'); if (!m) return;
    honk();
    m.classList.remove('honk'); void m.getBoundingClientRect(); m.classList.add('honk');
  });
  // delikatna wibracja przy głównych przyciskach (Android)
  document.addEventListener('click', (e) => { if (e.target.closest?.('.btn.primary, .tabbar button, .btn.nav-btn')) navigator.vibrate?.(8); }, { passive: true });
}

let ac = null, honks = 0;
function honk() {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    ac.resume?.();
    const beep = (t0, len) => [392, 494].forEach((f) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sawtooth'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.05, t0 + 0.02); g.gain.setValueAtTime(0.05, t0 + len - 0.04); g.gain.linearRampToValueAtTime(0, t0 + len);
      o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + len);
    });
    const t = ac.currentTime + 0.01;
    beep(t, 0.12); beep(t + 0.17, ++honks % 5 === 0 ? 0.7 : 0.22);
  } catch { /* bez dźwięku */ }
}

export function renderGarage() {
  const st = settings.get('stats') || {};
  const p = X.ctx?.profile; if (!p) return;
  const km = Math.round(st.km || 0);
  const goals = [100, 500, 1000, 2500, 5000, 10000, 20000, 40075];
  const goal = goals.find((g) => g > km) || 40075;
  const num = (v) => v.toLocaleString('pl-PL');
  $('#garage').innerHTML = `<div class="gr-km"><b>${num(km)}</b><span>km z nawigacją Na Moto</span></div>
    <div class="gr-bar" role="img" aria-label="Postęp do ${goal} km"><i style="width:${Math.min(100, (km / goal) * 100)}%"></i></div>
    <div class="gr-goal small">${km ? `Do ${goal === 40075 ? 'okrążenia Ziemi' : num(goal) + ' km'} brakuje ${num(goal - km)} km` : 'Włącz nawigację na trasie, a licznik ruszy.'}</div>
    <div class="gr-row"><div><b>${num(st.rides || 0)}</b><span>tras</span></div><div><b>${num(st.bends || 0)}</b><span>zakrętów</span></div><div><b>${(st.h || 0) < 1 ? Math.round((st.h || 0) * 60) + ' min' : Math.round(st.h) + ' h'}</b><span>w siodle</span></div><div><b>${st.lean ? '~' + st.lean + '°' : '–'}</b><span>pochylenie</span></div></div>`;
  $('#ranks').innerHTML = ranksHtml(st);
  paintCase($('#case'));
}

const inText = (t) => { const s = (new Date(t) - Date.now()) / 1000; if (s < 0) return 'w trasie'; const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return d ? `za ${d} d ${h} h` : h ? `za ${h} h ${m} min` : `za ${m} min`; };

/** Kafelek z najbliższym moim przejazdem na ekranie mapy */
export async function nextRide() {
  const el = $('#next-ride'); if (!el || !X.ctx) return;
  try {
    const rides = await api.listRides();
    const uid = X.ctx.user.id;
    const r = rides.find((x) => x.ride_participants?.some((p) => p.user_id === uid) && new Date(x.depart_at) > Date.now() - 6 * 3600e3);
    el.hidden = !r;
    if (!r) return;
    const g = (await api.routeShapes([r.route_id]).catch(() => null))?.get(r.route_id);
    el.dataset.id = r.id;
    el.innerHTML = `${g ? traceSvg(g, { w: 48, h: 48, pad: 6, sw: 3 }) : ic('motorbike')}<span class="nr-tx"><small>Twój najbliższy przejazd</small><b>${esc(r.title)}</b></span><span class="nr-in">${inText(r.depart_at)}</span>`;
  } catch { el.hidden = true; }
}
