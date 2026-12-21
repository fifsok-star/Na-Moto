// Awatary: gotowe wzory (kaski, motocykle) albo własne zdjęcie (zmniejszone do 256×256)
import { esc } from './ui.js';
import { helmetSvg, parseHelmet } from './helmets.js';

const HELMETS = [
  { id: 'h-orange', a: '#FF7A1A', b: '#FFB547', deco: 'stripe' },
  { id: 'h-blue', a: '#2F7BFF', b: '#8EC5FF', deco: 'stripe' },
  { id: 'h-red', a: '#E53935', b: '#FFCDD2', deco: 'flame' },
  { id: 'h-green', a: '#2E9E5B', b: '#B9F6CA', deco: 'star' },
  { id: 'h-black', a: '#2A2E39', b: '#FFB547', deco: 'flame' },
  { id: 'h-white', a: '#E8ECF3', b: '#FF7A1A', deco: 'stripe' },
  { id: 'h-purple', a: '#7E57C2', b: '#E1BEE7', deco: 'star' },
  { id: 'h-yellow', a: '#FFC400', b: '#2A2E39', deco: 'checker' },
];

function helmet({ a, b, deco }) {
  const decos = {
    stripe: `<path d="M50 14 C 56 14 60 30 60 52 L 52 52 C 52 32 50 20 50 14Z" fill="${b}"/>`,
    flame: `<path d="M22 62 C 26 48 32 54 34 44 C 38 52 42 46 44 38 C 48 50 52 44 54 50 L 50 66 Z" fill="${b}" opacity=".95"/>`,
    star: `<path d="M38 26 l3.5 7 7.7 1.1-5.6 5.4 1.3 7.7-6.9-3.6-6.9 3.6 1.3-7.7-5.6-5.4 7.7-1.1Z" fill="${b}"/>`,
    checker: `<g fill="${b}"><rect x="46" y="16" width="6" height="6"/><rect x="52" y="22" width="6" height="6"/><rect x="46" y="28" width="6" height="6"/><rect x="52" y="34" width="6" height="6"/><rect x="46" y="40" width="6" height="6"/></g>`,
  };
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <rect width="100" height="100" rx="50" fill="#1C2029"/>
    <path d="M18 64 C 14 34 32 14 54 14 C 76 14 88 32 86 56 L 84 76 C 70 84 40 84 24 78 Z" fill="${a}"/>
    ${decos[deco]}
    <path d="M40 44 C 58 38 80 40 86 50 L 85 62 C 72 58 54 58 40 62 Z" fill="#111" />
    <path d="M46 46 C 60 42 74 43 82 49" stroke="#ffffff55" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M26 78 C 42 84 70 84 84 76 L 82 84 C 66 90 42 90 28 86Z" fill="#111" opacity=".85"/>
  </svg>`;
}

function bike(color, chopper) {
  const body = chopper
    ? `<path d="M30 62 L44 52 L62 52 L70 46 L78 46" stroke="${color}" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
       <path d="M44 52 C 46 44 58 44 60 52Z" fill="${color}"/><path d="M78 46 L72 64" stroke="#C9CED8" stroke-width="3"/>`
    : `<path d="M28 60 L40 48 L58 46 L70 40 L76 50 L66 58 L46 60 Z" fill="${color}"/>
       <path d="M58 46 L64 36 L72 38" stroke="#C9CED8" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <rect width="100" height="100" rx="50" fill="#1C2029"/>
    <circle cx="30" cy="64" r="12" fill="none" stroke="#E8ECF3" stroke-width="5"/>
    <circle cx="72" cy="64" r="12" fill="none" stroke="#E8ECF3" stroke-width="5"/>
    ${body}
    <circle cx="30" cy="64" r="3" fill="#E8ECF3"/><circle cx="72" cy="64" r="3" fill="#E8ECF3"/>
  </svg>`;
}

export const PRESETS = [
  ...HELMETS.map((h) => ({ id: h.id, svg: helmet(h) })),
  { id: 'b-sport', svg: bike('#FF7A1A', false) },
  { id: 'b-sport2', svg: bike('#2F7BFF', false) },
  { id: 'b-chopper', svg: bike('#E53935', true) },
  { id: 'b-chopper2', svg: bike('#9AA3B5', true) },
];

const COLORS = ['#FF7A1A', '#FFB547', '#4FC3F7', '#81C784', '#CE93D8', '#F48FB1', '#FFD54F', '#4DB6AC'];

// HTML awatara: zdjęcie, gotowiec albo litera
export function avatarHtml(name, id = '', avatar = null, size = 30) {
  const st = `width:${size}px;height:${size}px`;
  if (avatar?.startsWith('data:image/')) return `<img class="avatar" style="${st}" src="${esc(avatar)}" alt="">`;
  if (avatar?.startsWith('helmet:')) return `<span class="avatar svg" style="${st}">${helmetSvg(parseHelmet(avatar))}</span>`;
  if (avatar?.startsWith('preset:')) {
    const p = PRESETS.find((x) => x.id === avatar.slice(7));
    if (p) return `<span class="avatar svg" style="${st}">${p.svg}</span>`;
  }
  let h = 0;
  for (const c of id || name || '?') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="avatar" style="${st};font-size:${Math.round(size * 0.46)}px;background:${COLORS[h % COLORS.length]}">${esc((name || '?').trim()[0]?.toUpperCase() || '?')}</span>`;
}

// Zdjęcie → kwadrat 256×256 JPEG (ok. 15–40 KB), środek kadru
export function photoToAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!file?.type?.startsWith('image/')) return reject(new Error('Wybierz plik ze zdjęciem'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 256, 256);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Nie udało się wczytać zdjęcia (spróbuj JPG lub PNG)')); };
    img.src = url;
  });
}
