// Maskotka Na Moto (motocykl od przodu) do wstawiania w różnych miejscach + scena zbiórki
import { ic } from './icons.js';
import { esc } from './ui.js';
import { avatarHtml } from './avatars.js';

let uid = 0;
/**
 * mood: 'happy' (obie lampy), 'wink' (jedna lampa), 'sleep' (zgaszone, zamknięte), 'alert' (mruga)
 */
export function mascotSvg({ size = 90, mood = 'happy', lean = 0, cls = '' } = {}) {
  const id = 'm' + (++uid);
  const on = (side) => mood === 'happy' || mood === 'alert' || (mood === 'wink' && side === 'l');
  const lamp = (x, side) => `
    <g transform="translate(${x} 84)">
      ${on(side) ? `<circle r="30" fill="url(#${id}g)"/>` : ''}
      <circle r="20" fill="url(#${id}c)"/>
      <circle r="15" fill="${on(side) ? '#FFF1C2' : '#2A2E39'}"/>
      <circle r="7" fill="${on(side) ? '#fff' : '#3A3F4D'}"/>
      ${on(side) ? '<circle cx="-5" cy="-6" r="3" fill="#fff"/>' : ''}
      ${!on(side) ? '<path d="M-16 0 Q0 -12 16 0 L16 -16 L-16 -16 Z" fill="#FF7A1A"/>' : ''}
    </g>`;
  const smile = mood === 'sleep' ? 'M98 106 Q110 103 122 106' : 'M96 103 Q110 114 124 103';
  return `<svg class="mascot-mini ${mood === 'alert' ? 'blink' : ''} ${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 180" width="${size}" height="${Math.round(size * 0.82)}" aria-hidden="true"
      style="--ml:${lean}deg">
    <defs>
      <radialGradient id="${id}g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF4C9" stop-opacity=".9"/><stop offset="1" stop-color="#FFB547" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F2F4F8"/><stop offset=".5" stop-color="#9AA3B5"/><stop offset="1" stop-color="#E3E7EE"/></linearGradient>
    </defs>
    <g class="mm-body">
      <rect x="96" y="118" width="28" height="58" rx="13" fill="#15171D"/>
      <path d="M92 124 C 96 112 124 112 128 124 L 124 132 C 116 126 104 126 96 132 Z" fill="#FF7A1A"/>
      <rect x="86" y="104" width="7" height="32" rx="3" fill="url(#${id}c)"/><rect x="127" y="104" width="7" height="32" rx="3" fill="url(#${id}c)"/>
      <path d="M30 62 C 60 54 160 54 190 62" stroke="#2A2E39" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M46 58 L34 30" stroke="#9AA3B5" stroke-width="3"/><path d="M174 58 L186 30" stroke="#9AA3B5" stroke-width="3"/>
      <ellipse cx="32" cy="24" rx="13" ry="9" fill="#2A2E39" stroke="#9AA3B5" stroke-width="2"/>
      <ellipse cx="188" cy="24" rx="13" ry="9" fill="#2A2E39" stroke="#9AA3B5" stroke-width="2"/>
      <path d="M76 52 L84 14 L136 14 L144 52 Z" fill="#9FD3FF" opacity=".35"/>
      <path d="M60 64 C 70 50 150 50 160 64 L 156 104 C 140 116 80 116 64 104 Z" fill="#FF7A1A"/>
      <path d="${smile}" stroke="#4A1E00" stroke-width="4" fill="none" stroke-linecap="round"/>
      ${lamp(84, 'l')}${lamp(136, 'r')}
      ${mood === 'sleep' ? '<text x="168" y="40" font-size="26" fill="#9AA3B5" font-family="sans-serif">z</text><text x="184" y="22" font-size="18" fill="#9AA3B5" font-family="sans-serif">z</text>' : ''}
    </g>
  </svg>`;
}

export function mascotSays(text, opts = {}) {
  return `<div class="mascot-says ${opts.cls || ''}">${mascotSvg({ size: opts.size || 74, mood: opts.mood || 'happy', lean: opts.lean || 0 })}
    <div class="bubble">${text}</div></div>`;
}

// ---------- scena zbiórki ----------
const COLORS = ['#FF7A1A', '#2F7BFF', '#E53935', '#2E9E5B', '#7E57C2', '#FFC400', '#00ACC1', '#F06292'];
const colorFor = (id) => { let h = 0; for (const c of id || '?') h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };

import { bikeSvg, riderSvg } from './bikes.js';

export function bikeStyle(p) {
  const b = p?.profile?.settings?.bike || p?.settings?.bike || {};
  const id = p?.user_id || p?.id || '';
  return { type: b.type || 'classic', color: b.color || colorFor(id), jacket: b.jacket || colorFor(id + 'j') };
}

// Esri World Imagery – zdjęcie satelitarne miejsca (bez klucza, z podpisem źródła)
function satTiles(lat, lon, z = 18) {
  const n = 2 ** z;
  const xf = ((lon + 180) / 360) * n;
  const yf = ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const x0 = Math.floor(xf), y0 = Math.floor(yf);
  const offX = (xf - x0) * 256, offY = (yf - y0) * 256;
  const tiles = [];
  for (let dy = -1; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      tiles.push(`<img alt="" loading="lazy" src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y0 + dy}/${x0 + dx}"
        style="left:calc(50% + ${dx * 256 - offX}px);top:calc(50% + ${dy * 256 - offY}px)">`);
    }
  }
  return tiles.join('');
}

function countdown(t) {
  const s = (new Date(t) - Date.now()) / 1000;
  if (s <= 0) return s > -6 * 3600 ? '🏁 W trasie!' : 'Przejazd zakończony';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return `Odjazd za ${d ? d + ' d ' : ''}${h ? h + ' h ' : ''}${d ? '' : m + ' min'}`.trim();
}

/** Scena: miejsce zbiórki (zdjęcie satelitarne) + uczestnicy przy motocyklach */
export function meetScene(ride) {
  const ps = ride.ride_participants || [];
  const waiting = ps.filter((p) => !p.confirmed_at && p.user_id !== ride.organizer).map((p) => p.profile?.display_name).filter(Boolean);
  const free = ride.max_riders ? Math.max(0, ride.max_riders - ps.length) : 0;
  const past = new Date(ride.depart_at) < Date.now();
  // szyk jak na drodze: prowadzący na czele, zamykający na końcu
  const pos = (p) => (p.user_id === ride.leader ? 0 : p.user_id === ride.sweep ? 3 : p.user_id === ride.organizer ? 1 : 2);
  const order = [...ps].sort((a, b) => pos(a) - pos(b));
  const riders = order.map((p, i) => {
    const name = p.profile?.display_name || '?';
    const st = bikeStyle(p);
    const org = p.user_id === ride.organizer;
    const conf = p.confirmed_at || org;
    return `<div class="sc-rider ${conf ? '' : 'waiting'}" style="--i:${i}">
      <div class="sc-unit">
        <div class="sc-man">${riderSvg(st.jacket)}<span class="sc-head">${avatarHtml(name, p.user_id, p.profile?.avatar, 26)}</span>
          ${org ? '<span class="sc-crown" title="Organizator">👑</span>' : conf ? '' : '<span class="sc-wait" title="Czeka na potwierdzenie">⏳</span>'}</div>
        ${bikeSvg(st.type, st.color)}
      </div>
      <div class="sc-name ${p.user_id === ride.leader ? 'lead' : p.user_id === ride.sweep ? 'sweep' : ''}">${esc(name)}${p.user_id === ride.leader ? '<small>prowadzi</small>' : p.user_id === ride.sweep ? '<small>zamyka</small>' : ''}</div>
    </div>`;
  }).join('');
  const ghosts = Array.from({ length: Math.min(free, 2, Math.max(0, 4 - ps.length)) }, (_, k) => `<div class="sc-rider ghost" style="--i:${ps.length + k}">
      <div class="sc-unit"><div class="sc-man"></div>${bikeSvg('classic', '#9AA3B5')}</div><div class="sc-name">wolne miejsce</div></div>`).join('');
  const bubble = past ? ride.finished_at ? 'Było super! Do następnego razu 🤘' : 'Jedziemy! Szerokości 🤘'
    : waiting.length ? `Zbieramy się! Czekamy na potwierdzenie: <b>${esc(waiting.slice(0, 3).join(', '))}${waiting.length > 3 ? ` +${waiting.length - 3}` : ''}</b>`
      : ps.length > 1 ? 'Ekipa w komplecie – wszyscy potwierdzili! 🔥' : 'Czekam na ekipę – zaproś znajomych!';
  return `<div class="meet-scene">
    <div class="sc-sat">${satTiles(ride.meet_lat, ride.meet_lon)}</div>
    <div class="sc-shade"></div>
    <div class="sc-target" title="Dokładne miejsce zbiórki"><span class="sc-ring"></span><span class="sc-ring r2"></span>
      <svg class="sc-pinmark" viewBox="0 0 40 52" aria-hidden="true"><path d="M20 50 C 20 50 4 30 4 18 A16 16 0 0 1 36 18 C 36 30 20 50 20 50 Z" fill="#FF7A1A" stroke="#fff" stroke-width="3"/><circle cx="20" cy="18" r="6.5" fill="#fff"/></svg>
      <span class="sc-tlabel">Zbiórka tutaj</span></div>
    <div class="sc-pin">${ic('map-pin')} <b>${esc(ride.meet_name)}</b></div>
    <div class="sc-count" ${ride.finished_at ? '' : `data-depart="${esc(ride.depart_at)}"`}>${ride.finished_at ? '🏁 Przejazd zakończony' : countdown(ride.depart_at)}</div>
    <div class="sc-host">${mascotSvg({ size: 72, mood: past ? 'happy' : waiting.length ? 'alert' : 'happy' })}<div class="bubble">${bubble}</div></div>
    <div class="sc-lot">${riders}${ghosts}</div>
    <div class="sc-attr">Zdjęcie: Esri, Maxar, Earthstar Geographics</div>
  </div>`;
}

// Cała ekipa mieści się na zdjęciu: dobieramy liczbę rzędów i wielkość motocykli do szerokości ekranu
const UNIT = 112, ROW = 124; // szerokość miejsca i wysokość rzędu przy skali 1
export function sceneLayout(n, width, max = 1) {
  const scale = (rows) => Math.min(rows > 1 ? max * 0.85 : max, width / (Math.ceil(n / rows) * UNIT + 40));
  let rows = 1;
  while (rows < 6 && rows < n && scale(rows) < (max > 1 ? 1 : 0.64)) rows++;
  return { rows, per: Math.ceil(n / rows), zoom: scale(rows), extra: (rows - 1) * ROW * scale(rows) };
}
let sceneWatch = null;
export function fitScene(root) {
  sceneWatch?.disconnect(); sceneWatch = null;
  const scene = root.querySelector('.meet-scene'), lot = scene?.querySelector('.sc-lot');
  if (!lot) return;
  const riders = [...lot.querySelectorAll('.sc-rider')];
  let last = 0;
  const fit = () => {
    const w = scene.clientWidth;
    if (!w || w === last || !riders.length) return;
    last = w;
    const l = sceneLayout(riders.length, w, innerWidth >= 1500 ? 2 : innerWidth >= 900 ? 1.75 : 1);
    lot.replaceChildren(...Array.from({ length: l.rows }, (_, r) => {
      const row = document.createElement('div'); row.className = 'sc-row';
      row.append(...riders.slice(r * l.per, (r + 1) * l.per)); return row;
    }));
    lot.style.zoom = l.zoom;
    lot.style.bottom = `${18 / l.zoom}px`; // nad podpisem autora zdjęcia
    scene.style.setProperty('--extra', `${Math.round(l.extra)}px`);
  };
  fit();
  sceneWatch = new ResizeObserver(fit); sceneWatch.observe(scene);
}

export function tickCountdowns(root = document) {
  root.querySelectorAll('.sc-count[data-depart]').forEach((el) => { el.textContent = countdown(el.dataset.depart); });
}

// Podgląd „Ty na zbiórce” do ustawień profilu
export function riderPreview(profile, st) {
  return `<div class="sc-rider solo"><div class="sc-unit">
      <div class="sc-man">${riderSvg(st.jacket)}<span class="sc-head">${avatarHtml(profile.display_name, profile.id, profile.avatar, 26)}</span></div>
      ${bikeSvg(st.type, st.color)}</div><div class="sc-name">${esc(profile.display_name || '')}</div></div>`;
}
