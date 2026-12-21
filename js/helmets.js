// Kreator kasków (awatary). Zapis: "helmet:typ|kolor|dodatek|wzór|szyba"
let sid = 0;

export const HELMET_TYPES = {
  full: 'Integralny', race: 'Sportowy', modular: 'Szczękowy', jet: 'Otwarty', cross: 'Cross', adv: 'Adventure', retro: 'Retro',
};
export const PATTERNS = {
  none: 'Gładki', stripe: 'Pas', stripes: 'Dwa pasy', flames: 'Płomienie', star: 'Gwiazda', checker: 'Szachownica',
  bolt: 'Błyskawica', number: 'Numer', split: 'Dwukolor', dots: 'Kropki',
};
export const VISORS = { smoke: 'Ciemna', iridium: 'Lustrzana niebieska', gold: 'Złota', red: 'Czerwona', clear: 'Przezroczysta' };
export const HELMET_COLORS = ['#FF7A1A', '#E53935', '#FFC400', '#C6FF00', '#2E9E5B', '#00ACC1', '#2F7BFF', '#3949AB', '#7E57C2', '#F06292', '#EDEFF3', '#9AA3B5', '#3A3F4D', '#1B1E26', '#7A4A2A', '#C9A23A'];

const VISOR_FILL = {
  smoke: ['#14161B', '#3A3F4D'], iridium: ['#1E3A8A', '#4FC3F7'], gold: ['#7A4A00', '#FFC400'], red: ['#5B0F12', '#FF5C5C'], clear: ['#9FD3FF', '#E6F6FF'],
};

export function parseHelmet(str) {
  const [type, color, accent, pattern, visor] = String(str || '').replace(/^helmet:/, '').split('|');
  return {
    type: HELMET_TYPES[type] ? type : 'full',
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#FF7A1A',
    accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#1B1E26',
    pattern: PATTERNS[pattern] ? pattern : 'stripe',
    visor: VISORS[visor] ? visor : 'smoke',
  };
}
export const helmetCode = (h) => `helmet:${h.type}|${h.color}|${h.accent}|${h.pattern}|${h.visor}`;

export function randomHelmet() {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const c = pick(HELMET_COLORS);
  let a = pick(HELMET_COLORS); if (a === c) a = '#1B1E26';
  return { type: pick(Object.keys(HELMET_TYPES)), color: c, accent: a, pattern: pick(Object.keys(PATTERNS)), visor: pick(Object.keys(VISORS)) };
}

// Kształty skorup (kask zwrócony w prawo), viewBox 100×100
const SHELL = {
  full: 'M18 66 C 12 36 32 14 56 14 C 78 14 90 32 88 56 L 86 76 C 70 85 40 85 24 79 Z',
  race: 'M18 66 C 12 36 32 14 56 14 C 78 14 90 32 88 56 L 86 76 C 70 85 40 85 24 79 Z',
  modular: 'M18 66 C 12 36 32 14 56 14 C 78 14 90 32 88 56 L 86 76 C 70 85 40 85 24 79 Z',
  jet: 'M18 66 C 12 36 32 14 56 14 C 78 14 90 32 88 54 L 82 58 L 76 60 L 64 64 L 60 80 C 46 84 32 83 24 79 Z',
  cross: 'M20 66 C 14 38 32 18 54 18 C 74 18 86 32 86 50 L 92 74 C 80 84 46 86 26 80 Z',
  adv: 'M18 66 C 12 38 32 16 56 16 C 76 16 88 32 88 52 L 90 76 C 72 85 42 85 24 80 Z',
  retro: 'M20 62 C 16 34 34 18 54 18 C 74 18 86 32 86 52 L 84 60 C 80 70 70 74 60 74 L 54 82 C 40 84 30 82 24 78 Z',
};

function visorPath(t) {
  return {
    full: 'M40 44 C 58 38 80 40 87 50 L 86 62 C 72 58 54 58 40 62 Z',
    race: 'M42 44 C 60 37 82 40 88 50 L 87 61 C 74 57 56 57 42 61 Z',
    modular: 'M40 44 C 58 38 80 40 87 50 L 86 62 C 72 58 54 58 40 62 Z',
    jet: 'M44 40 C 60 34 82 38 90 50 L 90 70 C 78 66 62 66 50 70 Z',
    cross: null,
    adv: 'M42 46 C 58 40 78 42 86 52 L 85 64 C 72 60 56 60 42 64 Z',
    retro: null,
  }[t];
}

function pattern(p, a, id) {
  switch (p) {
    case 'stripe': return `<path d="M48 10 C 56 10 62 30 62 60 L 52 62 C 52 34 48 20 44 12 Z" fill="${a}"/>`;
    case 'stripes': return `<path d="M42 11 C 50 14 54 34 54 62 L 48 63 C 48 36 44 20 38 13 Z M56 11 C 64 14 68 34 68 60 L 62 61 C 62 36 58 20 52 13 Z" fill="${a}"/>`;
    case 'flames': return `<path d="M14 70 C 22 56 30 64 32 50 C 38 60 42 48 46 40 C 50 52 56 44 58 52 C 62 46 66 50 64 60 L 60 82 L 16 82 Z" fill="${a}"/>`;
    case 'star': return `<path d="M36 30 l4 8.4 9.2 1.3-6.7 6.5 1.6 9.2-8.1-4.3-8.2 4.3 1.6-9.2-6.7-6.5 9.3-1.3Z" fill="${a}"/>`;
    case 'checker': {
      let r = '';
      for (let y = 0; y < 8; y++) for (let x = 0; x < 3; x++) if ((x + y) % 2 === 0) r += `<rect x="${44 + x * 6}" y="${10 + y * 6}" width="6" height="6" fill="${a}"/>`;
      return r;
    }
    case 'bolt': return `<path d="M44 14 L 30 44 L 42 44 L 32 72 L 58 36 L 46 36 L 56 14 Z" fill="${a}"/>`;
    case 'number': return `<circle cx="34" cy="44" r="12" fill="${a}"/><text x="34" y="49.5" font-size="15" font-weight="800" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" stroke="#000" stroke-width=".6" paint-order="stroke">46</text>`;
    case 'split': return `<path d="M0 0 H 100 V 47 C 70 40 40 44 0 58 Z" fill="${a}"/>`;
    case 'dots': return [[30, 30], [40, 22], [26, 46], [38, 40], [50, 30], [32, 60], [46, 52]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${a}"/>`).join('');
    default: return '';
  }
}

export function helmetSvg(h, { bg = true, cls = '' } = {}) {
  const id = 'hm' + (++sid);
  const shell = SHELL[h.type];
  const [v1, v2] = VISOR_FILL[h.visor];
  const vp = visorPath(h.type);
  const extra = {
    race: `<path d="M20 30 C 26 22 34 18 40 18 L 30 34 Z" fill="${h.accent}"/><path d="M14 40 L 26 30 L 30 36 L 18 44 Z" fill="${h.accent}"/><path d="M66 72 h12 M68 76 h10" stroke="#000" stroke-opacity=".5" stroke-width="2.4" stroke-linecap="round"/>`,
    modular: `<path d="M48 62 C 60 60 76 60 86 64" stroke="#000" stroke-opacity=".45" stroke-width="1.6" fill="none"/><circle cx="46" cy="66" r="3.4" fill="#3A3F4D" stroke="#9AA3B5" stroke-width="1"/>`,
    jet: `<path d="M60 66 C 66 64 72 64 78 66 L 74 80 C 70 82 64 82 60 80 Z" fill="#E8C4A0"/><path d="M60 66 L 64 64" stroke="#1B1E26" stroke-width="2"/>`,
    cross: `<path d="M36 22 C 52 10 80 12 98 26 L 94 32 C 78 24 56 24 40 30 Z" fill="${h.accent}"/>
      <rect x="44" y="40" width="40" height="17" rx="7" fill="#1B1E26"/><rect x="47" y="42.5" width="34" height="12" rx="5.5" fill="url(#${id}v)"/>
      <path d="M20 48 C 30 44 40 44 46 46" stroke="#1B1E26" stroke-width="5" fill="none"/>
      <path d="M70 62 L 94 74 L 90 80 L 66 72 Z" fill="${h.accent}"/><path d="M72 66 h10 M74 70 h10" stroke="#000" stroke-opacity=".5" stroke-width="1.6"/>`,
    adv: `<path d="M38 24 C 54 12 80 14 98 28 L 94 34 C 78 26 56 26 42 32 Z" fill="${h.accent}"/>`,
    retro: `<path d="M22 46 C 34 42 48 42 56 44" stroke="#7A4A2A" stroke-width="4.5" fill="none"/>
      <circle cx="64" cy="46" r="9" fill="#C9A23A"/><circle cx="64" cy="46" r="6.5" fill="url(#${id}v)"/>
      <circle cx="80" cy="47" r="8" fill="#C9A23A"/><circle cx="80" cy="47" r="5.6" fill="url(#${id}v)"/>
      <path d="M58 76 C 66 80 76 78 82 72" stroke="#7A4A2A" stroke-width="2.4" fill="none"/>`,
  }[h.type] || '';
  return `<svg class="${cls}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <clipPath id="${id}s"><path d="${shell}"/></clipPath>
      <linearGradient id="${id}v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v2}"/><stop offset=".55" stop-color="${v1}"/><stop offset="1" stop-color="${v1}"/></linearGradient>
      <radialGradient id="${id}g" cx=".35" cy=".25" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></radialGradient>
    </defs>
    ${bg ? '<rect width="100" height="100" rx="50" fill="#1C2029"/>' : ''}
    <path d="${shell}" fill="${h.color}"/>
    <g clip-path="url(#${id}s)">${pattern(h.pattern, h.accent, id)}</g>
    <path d="${shell}" fill="url(#${id}g)"/>
    ${vp ? `<path d="${vp}" fill="url(#${id}v)"/><path d="${vp}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.2"/>
      <path d="M48 46 C 60 42 74 43 82 48" stroke="#fff" stroke-opacity=".45" stroke-width="2.4" fill="none" stroke-linecap="round"/>` : ''}
    ${h.type !== 'jet' && h.type !== 'retro' && h.type !== 'cross' ? `<path d="M26 79 C 42 84 70 84 86 76 L 84 84 C 66 90 42 90 28 86 Z" fill="#111" opacity=".85"/>` : ''}
    ${extra}
  </svg>`;
}
