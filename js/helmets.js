// Kreator kasków (awatary). Zapis: "helmet:typ|kolor|dodatek|wzór|szyba"
let sid = 0;

export const HELMET_TYPES = {
  full: 'Integralny', race: 'Sportowy', modular: 'Szczękowy', flipback: 'Flip-back', jet: 'Otwarty', cross: 'Cross', adv: 'Adventure', retro: 'Retro',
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

// Kształty (kask zwrócony w prawo), viewBox 100×100
const FULL = 'M22 74 C 13 60 13 36 29 24 C 41 14 63 11 77 19 C 88 25 93 37 93 50 L 93 62 C 93 70 89 76 82 79 C 66 85 40 85 22 74 Z';
const OPEN = 'M22 74 C 13 60 13 36 29 24 C 41 14 63 11 77 19 C 88 25 92 36 92 46 L 84 48 C 70 44 56 46 46 52 L 44 66 L 40 78 C 32 78 26 77 22 74 Z';
const CHIN = 'M46 52 C 56 46 72 46 92 48 L 93 62 C 93 70 89 76 82 79 C 68 84 52 84 42 80 L 44 66 Z';
const SHELL = {
  full: FULL, race: FULL, adv: FULL,
  modular: OPEN, flipback: OPEN, jet: OPEN,
  cross: 'M22 74 C 13 60 14 38 29 26 C 41 16 62 14 76 21 C 86 27 90 38 90 48 L 96 74 C 94 80 86 82 78 82 C 62 86 40 85 22 74 Z',
  retro: 'M24 70 C 16 52 18 32 34 22 C 48 14 68 15 80 25 C 88 32 91 42 90 52 L 86 56 C 76 52 62 53 54 58 L 52 74 C 42 78 30 76 24 70 Z',
};
const PORT = 'M44 44 C 57 39 77 39 92 45 L 92 60 C 78 57 58 57 46 62 C 41 58 41 50 44 44 Z';
const VISOR = 'M41 41.5 C 56 35.5 79 36 93 43.5 L 93.5 60.5 C 78 57 58 57 44.5 62.5 C 39 57 38.5 48 41 41.5 Z';
const VISOR_SHORT = 'M42 41 C 57 35 79 36 92 43 L 92.5 54 C 78 50 58 51 45 55 C 40 51 40 46 42 41 Z';
const FACE = 'M46 50 C 58 46 74 46 90 49 L 86 66 C 76 72 58 74 48 70 Z';

function pattern(p, a) {
  switch (p) {
    case 'stripe': return `<path d="M46 6 C 56 8 64 28 66 58 L 56 60 C 54 34 50 18 42 9 Z" fill="${a}"/>`;
    case 'stripes': return `<path d="M38 8 C 47 11 52 30 54 60 L 48 61 C 46 36 42 20 34 11 Z M54 6 C 64 9 70 30 71 56 L 65 57 C 63 34 59 19 50 9 Z" fill="${a}"/>`;
    case 'flames': return `<path d="M12 72 C 20 58 28 66 30 52 C 36 62 40 50 44 42 C 48 54 54 46 56 54 C 60 48 64 52 62 62 L 60 86 L 14 86 Z" fill="${a}"/>`;
    case 'star': return `<path d="M33 28 l4.3 8.8 9.6 1.4-7 6.8 1.7 9.6-8.6-4.5-8.6 4.5 1.7-9.6-7-6.8 9.6-1.4Z" fill="${a}"/>`;
    case 'checker': { let r = ''; for (let y = 0; y < 9; y++) for (let x = 0; x < 3; x++) if ((x + y) % 2 === 0) r += `<rect x="${42 + x * 6}" y="${8 + y * 6}" width="6" height="6" fill="${a}"/>`; return r; }
    case 'bolt': return `<path d="M44 12 L 28 44 L 41 44 L 30 74 L 58 36 L 45 36 L 56 12 Z" fill="${a}"/>`;
    case 'number': return `<circle cx="32" cy="46" r="12" fill="${a}"/><text x="32" y="51.5" font-size="15" font-weight="800" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" stroke="#000" stroke-width=".6" paint-order="stroke">46</text>`;
    case 'split': return `<path d="M0 0 H 100 V 40 C 70 34 40 40 0 56 Z" fill="${a}"/>`;
    case 'dots': return [[28, 30], [40, 20], [24, 46], [36, 38], [52, 26], [30, 60], [44, 52], [20, 62]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${a}"/>`).join('');
    default: return '';
  }
}

function chinBar(id, h, withVisor) {
  return `<path d="${CHIN}" fill="${h.color}" stroke="#0A0B0E" stroke-width="2"/><path d="${CHIN}" fill="#000" opacity=".18"/><path d="${CHIN}" fill="url(#${id}g)"/>
    <path d="M78 70 h8 M79 74 h7" stroke="#000" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>
    ${withVisor ? `<path d="${VISOR}" fill="url(#${id}v)" opacity=".92"/>` : ''}`;
}

export function helmetSvg(h, { bg = true, cls = '' } = {}) {
  const id = 'hm' + (++sid);
  const t = h.type;
  const shell = SHELL[t];
  const [v1, v2] = VISOR_FILL[h.visor];
  const open = ['modular', 'flipback', 'jet'].includes(t);
  const face = open || t === 'retro' ? `<path d="${t === 'retro' ? 'M54 58 C 64 54 78 54 88 56 L 84 70 C 76 76 62 78 54 74 Z' : FACE}" fill="#14161B"/>
      <path d="${t === 'retro' ? 'M58 60 C 66 58 78 58 86 60 L 83 70 C 76 74 64 75 58 72 Z' : 'M50 54 C 60 51 74 51 86 53 L 83 65 C 74 70 60 71 52 68 Z'}" fill="#E2B48E"/>
      <path d="M62 60 h5 M74 60 h5" stroke="#3A2A1E" stroke-width="1.6" stroke-linecap="round"/>` : `<path d="${PORT}" fill="#0A0B0E"/>`;
  let visor = '';
  if (t === 'full' || t === 'race' || t === 'adv') visor = `<path d="${VISOR}" fill="url(#${id}v)"/><path d="${VISOR}" fill="none" stroke="#000" stroke-opacity=".4" stroke-width="1.2"/>
      <path d="M49 44.5 C 61 40.5 75 41 84 45" stroke="#fff" stroke-opacity=".5" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
  if (t === 'jet') visor = `<path d="${VISOR_SHORT}" fill="url(#${id}v)" opacity=".85"/><path d="${VISOR_SHORT}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.1"/>`;
  const pivot = `<circle cx="41" cy="52" r="4.6" fill="#2A2E39"/><circle cx="41" cy="52" r="2.2" fill="#8E97A8"/>`;
  const neck = `<path d="M22 74 C 36 82 54 84 70 82 L 68 88 C 52 90 34 88 24 82 Z" fill="#14161B"/>`;
  const EXTRA = {
    race: `<path d="M16 34 C 20 26 28 20 36 18 L 30 32 Z" fill="${h.accent}"/><path d="M12 46 L 24 36 L 28 42 L 16 50 Z" fill="${h.accent}"/>
      <path d="M62 16 L 70 14 L 70 19 L 63 20 Z" fill="#1B1E26"/>`,
    modular: `
      <path d="M49 50 C 45 40 46 24 54 17 C 62 11 76 11 86 18 L 82 22 C 73 16 62 16 56 21 C 50 27 49 40 52 48 Z" fill="url(#${id}v)"/>
      <path d="M40 54 C 26 40 26 14 44 3 C 58 -5 80 -4 94 6 L 86 18 C 76 11 62 11 54 17 C 46 24 45 40 49 50 Z" fill="${h.color}" stroke="#0A0B0E" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M40 54 C 26 40 26 14 44 3 C 58 -5 80 -4 94 6 L 86 18 C 76 11 62 11 54 17 C 46 24 45 40 49 50 Z" fill="#000" opacity=".12"/><path d="M40 54 C 26 40 26 14 44 3 C 58 -5 80 -4 94 6 L 86 18 C 76 11 62 11 54 17 C 46 24 45 40 49 50 Z" fill="url(#${id}g)"/>
      <path d="M33 36 C 32 24 37 14 46 8" stroke="#fff" stroke-opacity=".4" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <path d="M82 2 l5 6 M76 0 l5 6" stroke="#000" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/>`,
    flipback: `
      <path d="${VISOR_SHORT}" fill="url(#${id}v)" opacity=".85"/><path d="${VISOR_SHORT}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.1"/>`,
    flipbackBar: `
      <path d="M32 18 C 12 24 1 46 5 66 C 7 76 14 84 26 88 L 31 78 C 23 75 18 68 16 60 C 13 46 21 31 36 26 Z" fill="${h.color}" stroke="#0A0B0E" stroke-width="1.6"/>
      <path d="M32 18 C 12 24 1 46 5 66 C 7 76 14 84 26 88 L 31 78 C 23 75 18 68 16 60 C 13 46 21 31 36 26 Z" fill="url(#${id}g)"/>
      <path d="M8 58 l6 -1 M8 63 l6 -1" stroke="#000" stroke-opacity=".5" stroke-width="1.8" stroke-linecap="round"/>`,
    cross: `<path d="M34 22 C 50 8 82 10 100 24 L 96 31 C 80 22 56 22 38 29 Z" fill="${h.accent}"/>
      <path d="M44 41 h40 a7 7 0 0 1 7 7 v3 a7 7 0 0 1 -7 7 h-40 a6 6 0 0 1 -6 -6 v-5 a6 6 0 0 1 6 -6 Z" fill="#1B1E26"/>
      <rect x="46" y="44" width="40" height="11" rx="5" fill="url(#${id}v)"/>
      <path d="M16 46 C 28 42 38 43 44 46" stroke="#1B1E26" stroke-width="5" fill="none"/>
      <path d="M68 62 L 96 74 L 92 81 L 64 72 Z" fill="${h.accent}"/><path d="M72 67 h12 M74 71 h11" stroke="#000" stroke-opacity=".5" stroke-width="1.8"/>`,
    adv: `<path d="M38 26 C 54 12 82 13 100 27 L 96 33 C 80 25 58 25 42 31 Z" fill="${h.accent}"/>
      <path d="M82 66 L 94 70 L 92 76 L 80 72 Z" fill="#14161B"/>`,
    retro: `<path d="M18 44 C 32 40 46 40 56 43" stroke="#7A4A2A" stroke-width="5" fill="none"/>
      <circle cx="64" cy="45" r="9.5" fill="#C9A23A"/><circle cx="64" cy="45" r="7" fill="url(#${id}v)"/>
      <circle cx="81" cy="46" r="8.5" fill="#C9A23A"/><circle cx="81" cy="46" r="6" fill="url(#${id}v)"/>
      <path d="M60 41 l3 -2 M77 42 l3 -2" stroke="#fff" stroke-opacity=".7" stroke-width="1.6" stroke-linecap="round"/>`,
  };
  const extra = EXTRA[t] || '';
  const flipbackBehind = t === 'flipback' ? EXTRA.flipbackBar : '';
  const front = extra;
  return `<svg class="${cls}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <clipPath id="${id}s"><path d="${shell}"/></clipPath>
      <linearGradient id="${id}v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v2}"/><stop offset=".55" stop-color="${v1}"/><stop offset="1" stop-color="${v1}"/></linearGradient>
      <radialGradient id="${id}g" cx=".35" cy=".22" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></radialGradient>
    </defs>
    ${bg ? '<rect width="100" height="100" rx="50" fill="#1C2029"/>' : ''}
    ${flipbackBehind}
    ${neck}
    ${face}
    <path d="${shell}" fill="${h.color}" ${open ? 'fill-rule="evenodd"' : ''}/>
    <g clip-path="url(#${id}s)">${pattern(h.pattern, h.accent)}</g>
    <path d="${shell}" fill="url(#${id}g)"/>
    <path d="M30 28 C 40 20 56 17 68 20" stroke="#fff" stroke-opacity=".35" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    ${t === 'full' || t === 'race' || t === 'adv' || t === 'modular' || t === 'flipback' ? `<path d="M56 15 L 64 14 L 64 18 L 57 19 Z" fill="#1B1E26" opacity=".8"/>` : ''}
    ${t === 'full' || t === 'race' || t === 'adv' ? `<path d="M80 68 h8 M81 72 h7" stroke="#000" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>` : ''}
    ${visor}
    ${t !== 'cross' && t !== 'retro' ? pivot : ''}
    ${front}
  </svg>`;
}
