// Maskotka Na Moto (motocykl od przodu) do wstawiania w różnych miejscach + scena zbiórki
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
  return `<svg class="mascot-mini ${mood === 'alert' ? 'blink' : ''} ${cls}" viewBox="0 0 220 180" width="${size}" height="${Math.round(size * 0.82)}" aria-hidden="true"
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

let sid = 0;
// Motocykl z boku (naked) – zbiornik i owiewki w kolorze właściciela
function bikeSvg(color) {
  const id = 'b' + (++sid);
  const wheel = (cx) => {
    let spokes = '';
    for (let a = 0; a < 12; a++) {
      const x = cx + 10.5 * Math.cos(a * 0.5236), y = 70 + 10.5 * Math.sin(a * 0.5236);
      spokes += `<line x1="${cx}" y1="70" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#7d8594" stroke-width=".8"/>`;
    }
    return `<circle cx="${cx}" cy="70" r="16.5" fill="#0D0E12"/><circle cx="${cx}" cy="70" r="12.5" fill="none" stroke="#2A2E39" stroke-width="2.2"/>
      <circle cx="${cx}" cy="70" r="11" fill="none" stroke="url(#${id}c)" stroke-width="1.6"/>${spokes}
      <circle cx="${cx}" cy="70" r="6" fill="none" stroke="#9AA3B5" stroke-width="1.6"/><circle cx="${cx}" cy="70" r="2.4" fill="#C9CED8"/>`;
  };
  return `<svg class="sc-bike" viewBox="0 0 150 92" aria-hidden="true">
    <defs>
      <linearGradient id="${id}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4F6FA"/><stop offset=".55" stop-color="#8E97A8"/><stop offset="1" stop-color="#DDE2EA"/></linearGradient>
      <linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
    </defs>
    <ellipse cx="86" cy="87" rx="58" ry="4" fill="#000" opacity=".45"/>
    ${wheel(48)}
    <path d="M48 70 L80 64" stroke="#2A2E39" stroke-width="5" stroke-linecap="round"/>
    <path d="M40 51 L66 50" stroke="#2A2E39" stroke-width="3" stroke-linecap="round"/>
    <path d="M58 50 L64 63" stroke="#C9A23A" stroke-width="3.4" stroke-linecap="round"/><path d="M58 50 L64 63" stroke="#111" stroke-width="1" stroke-dasharray="1.6 1.6"/>
    <path d="M84 72 C 76 76 62 76 56 72" stroke="url(#${id}c)" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <path d="M40 60 L58 66 L60 72 L40 66 Z" fill="url(#${id}c)"/><path d="M38.5 60.5 L40.5 66.5" stroke="#3A3F4D" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M72 54 L94 52 L98 66 L90 76 L76 76 L70 66 Z" fill="#30343F"/>
    <path d="M75 57 H93 M74 61 H95 M75 65 H95 M77 69 H93" stroke="#4A505E" stroke-width="1.3"/><circle cx="81" cy="71" r="3.4" fill="#5A606E"/>
    <path d="M66 50 L96 50 L112 36" stroke="#2A2E39" stroke-width="3.2" fill="none" stroke-linejoin="round"/>
    <path d="M32 44 L56 46 L58 52 L40 51 Z" fill="${color}"/><path d="M30 43.5 L34 44 L33.5 47 L29.5 46.5 Z" fill="#E53935" class="tl"/>
    <path d="M48 44.5 C 54 42 66 42.5 72 44 L 72 48.5 L 52 49 Z" fill="#14161B"/>
    <path d="M68 43 C 70 33 90 30 102 35 L 104 42 L 98 49 L 70 49 Z" fill="${color}"/>
    <path d="M68 43 C 70 33 90 30 102 35 L 104 42 L 98 49 L 70 49 Z" fill="url(#${id}t)"/>
    <path d="M76 38 C 84 34 94 34 99 36.5" stroke="#fff" stroke-opacity=".5" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    ${wheel(124)}
    <path d="M110 34 L124 70" stroke="url(#${id}c)" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M112 54 C 118 48 132 50 138 60" stroke="${color}" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M104 29 L114 27 L118 24" stroke="#1B1E26" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M110 27 L108 19" stroke="#8E97A8" stroke-width="1.4"/><ellipse cx="107.5" cy="17.5" rx="3.6" ry="2.4" fill="#2A2E39" stroke="#8E97A8" stroke-width="1"/>
    <circle cx="117" cy="37" r="5.2" fill="#2A2E39"/><circle cx="118" cy="37" r="3.8" fill="#FFF1C2" class="sc-light"/><circle cx="117.2" cy="35.8" r="1.2" fill="#fff"/>
  </svg>`;
}

// Motocyklista stojący obok – kurtka w jego kolorze, kask pod pachą
function riderSvg(color) {
  const id = 'r' + (++sid);
  return `<svg class="sc-body" viewBox="0 0 46 92" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset=".5" stop-color="#fff" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs>
    <ellipse cx="20" cy="88" rx="14" ry="3" fill="#000" opacity=".45"/>
    <path d="M12 58 L11.5 84 L18.5 84 L19.5 62 L21 62 L22 84 L29 84 L28 58 Z" fill="#2B3445"/>
    <path d="M10 82 H19.5 V88 H8.5 Q8.5 84 10 82 Z M21 82 H30.5 Q32 84 32 88 H21 Z" fill="#111"/>
    <path d="M8 34 C 8 28 13 26 20 26 C 27 26 32 28 32 34 L 33 58 C 26 61 14 61 7 58 Z" fill="${color}"/>
    <path d="M8 34 C 8 28 13 26 20 26 C 27 26 32 28 32 34 L 33 58 C 26 61 14 61 7 58 Z" fill="url(#${id})"/>
    <path d="M20 28 V59" stroke="#000" stroke-opacity=".35" stroke-width="1"/>
    <path d="M10 36 H16 M24 36 H30" stroke="#fff" stroke-opacity=".35" stroke-width="1.4"/>
    <path d="M8 34 C 4 42 4 50 6 57" stroke="${color}" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M32 34 C 36 42 36 50 34 54" stroke="${color}" stroke-width="6" fill="none" stroke-linecap="round"/>
    <circle cx="6" cy="58" r="2.8" fill="#111"/>
    <path d="M30 48 C 30 41 42 40 43 48 C 43 54 40 57 35 57 C 31 57 30 53 30 48 Z" fill="#1B1E26"/>
    <path d="M35 47 C 38 45 42 46 43 49 L 42.5 52 C 40 50 37 50 35 51 Z" fill="#9FD3FF" opacity=".55"/>
  </svg>`;
}

// Esri World Imagery – zdjęcie satelitarne miejsca (bez klucza, z podpisem źródła)
function satTiles(lat, lon, z = 18) {
  const n = 2 ** z;
  const xf = ((lon + 180) / 360) * n;
  const yf = ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const x0 = Math.floor(xf), y0 = Math.floor(yf);
  const offX = (xf - x0) * 256, offY = (yf - y0) * 256;
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) {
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
  const order = [...ps].sort((a, b) => (a.user_id === ride.organizer ? -1 : b.user_id === ride.organizer ? 1 : 0));
  const riders = order.map((p, i) => {
    const name = p.profile?.display_name || '?';
    const color = colorFor(p.user_id);
    const org = p.user_id === ride.organizer;
    const conf = p.confirmed_at || org;
    return `<div class="sc-rider ${conf ? '' : 'waiting'}" style="--i:${i}">
      <div class="sc-unit">
        <div class="sc-man">${riderSvg(color)}<span class="sc-head">${avatarHtml(name, p.user_id, p.profile?.avatar, 26)}</span>
          ${org ? '<span class="sc-crown" title="Organizator">👑</span>' : conf ? '' : '<span class="sc-wait" title="Czeka na potwierdzenie">⏳</span>'}</div>
        ${bikeSvg(color)}
      </div>
      <div class="sc-name">${esc(name)}</div>
    </div>`;
  }).join('');
  const ghosts = Array.from({ length: Math.min(free, 2) }, (_, k) => `<div class="sc-rider ghost" style="--i:${ps.length + k}">
      <div class="sc-unit"><div class="sc-man"></div>${bikeSvg('#9AA3B5')}</div><div class="sc-name">wolne miejsce</div></div>`).join('');
  const bubble = past ? 'Jedziemy! Szerokości 🤘'
    : waiting.length ? `Zbieramy się! Czekamy na potwierdzenie: <b>${esc(waiting.slice(0, 3).join(', '))}${waiting.length > 3 ? ` +${waiting.length - 3}` : ''}</b>`
      : ps.length > 1 ? 'Ekipa w komplecie – wszyscy potwierdzili! 🔥' : 'Czekam na ekipę – zaproś znajomych!';
  return `<div class="meet-scene">
    <div class="sc-sat">${satTiles(ride.meet_lat, ride.meet_lon)}</div>
    <div class="sc-shade"></div>
    <div class="sc-pin">📍 <b>${esc(ride.meet_name)}</b></div>
    <div class="sc-count" data-depart="${esc(ride.depart_at)}">${countdown(ride.depart_at)}</div>
    <div class="sc-host">${mascotSvg({ size: 72, mood: past ? 'happy' : waiting.length ? 'alert' : 'happy' })}<div class="bubble">${bubble}</div></div>
    <div class="sc-lot">${riders}${ghosts}</div>
    <div class="sc-attr">Zdjęcie: Esri, Maxar, Earthstar Geographics</div>
  </div>`;
}

export function tickCountdowns(root = document) {
  root.querySelectorAll('.sc-count[data-depart]').forEach((el) => { el.textContent = countdown(el.dataset.depart); });
}
