// Motocykle z boku: 5 typów, kolor wybiera właściciel. viewBox 150×92, ziemia na y≈87.
let sid = 0;

export const BIKE_TYPES = {
  classic:{ label: 'Klasyk' },
  naked:  { label: 'Naked' },
  sport:  { label: 'Sport' },
  cruiser:{ label: 'Cruiser' },
  adv:    { label: 'Adventure' },
  cross:  { label: 'Cross' },
};

export const JACKET_COLORS = ['#1B1E26', '#3A3F4D', '#7A4A2A', '#E53935', '#FF7A1A', '#FFC400', '#2E9E5B', '#2F7BFF', '#3949AB', '#7E57C2', '#F06292', '#EDEFF3'];
export const BIKE_COLORS = ['#FF7A1A', '#E53935', '#FFC400', '#2E9E5B', '#00ACC1', '#2F7BFF', '#3949AB', '#7E57C2', '#F06292', '#EDEFF3', '#9AA3B5', '#1B1E26'];

function defs(id) {
  return `<defs>
    <linearGradient id="${id}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4F6FA"/><stop offset=".55" stop-color="#8E97A8"/><stop offset="1" stop-color="#DDE2EA"/></linearGradient>
    <linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
  </defs>`;
}

function wheel(id, cx, cy, r, { spokes = true, knobby = false, fat = false } = {}) {
  let sp = '';
  if (spokes) {
    for (let a = 0; a < 14; a++) {
      const x = cx + (r - 6) * Math.cos(a * 0.4488), y = cy + (r - 6) * Math.sin(a * 0.4488);
      sp += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#7d8594" stroke-width=".7"/>`;
    }
  } else {
    for (let a = 0; a < 5; a++) {
      const x = cx + (r - 6) * Math.cos(a * 1.2566 - 1.57), y = cy + (r - 6) * Math.sin(a * 1.2566 - 1.57);
      sp += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#4A505E" stroke-width="2.6" stroke-linecap="round"/>`;
    }
  }
  let knobs = '';
  if (knobby) {
    for (let a = 0; a < 22; a++) {
      const x = cx + (r + 0.6) * Math.cos(a * 0.2856), y = cy + (r + 0.6) * Math.sin(a * 0.2856);
      knobs += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.5" fill="#0D0E12"/>`;
    }
  }
  const tire = fat ? 5.5 : 4.2;
  return `${knobs}<circle cx="${cx}" cy="${cy}" r="${r}" fill="#0D0E12"/>
    <circle cx="${cx}" cy="${cy}" r="${r - tire}" fill="#22252E" stroke="url(#${id}c)" stroke-width="1.6"/>${sp}
    <circle cx="${cx}" cy="${cy}" r="${Math.max(4, r * 0.36)}" fill="none" stroke="#9AA3B5" stroke-width="1.5"/>
    <circle cx="${cx}" cy="${cy}" r="2.4" fill="#C9CED8"/>`;
}

const lamp = (x, y, r = 3.8) => `<circle cx="${x - 0.8}" cy="${y}" r="${r + 1.4}" fill="#2A2E39"/><circle cx="${x}" cy="${y}" r="${r}" fill="#FFF1C2" class="sc-light"/><circle cx="${x - 0.6}" cy="${y - 1.2}" r="${r * 0.3}" fill="#fff"/>`;
const shine = (d) => `<path d="${d}" stroke="#fff" stroke-opacity=".5" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;

const DRAW = {
  classic: (id, c) => `
    ${wheel(id, 48, 70, 16.5)}
    <path d="M48 70 L80 64" stroke="#2A2E39" stroke-width="5" stroke-linecap="round"/>
    <path d="M40 51 L66 50" stroke="#2A2E39" stroke-width="3" stroke-linecap="round"/>
    <path d="M58 50 L64 63" stroke="#C9A23A" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M84 72 C 76 76 62 76 56 72" stroke="url(#${id}c)" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <path d="M40 60 L58 66 L60 72 L40 66 Z" fill="url(#${id}c)"/>
    <path d="M72 54 L94 52 L98 66 L90 76 L76 76 L70 66 Z" fill="#30343F"/>
    <path d="M75 57 H93 M74 61 H95 M75 65 H95 M77 69 H93" stroke="#4A505E" stroke-width="1.3"/><circle cx="81" cy="71" r="3.4" fill="#5A606E"/>
    <path d="M66 50 L96 50 L112 36" stroke="#2A2E39" stroke-width="3.2" fill="none" stroke-linejoin="round"/>
    <path d="M32 44 L56 46 L58 52 L40 51 Z" fill="${c}"/><path d="M30 43.5 L34 44 L33.5 47 L29.5 46.5 Z" fill="#E53935"/>
    <path d="M48 44.5 C 54 42 66 42.5 72 44 L 72 48.5 L 52 49 Z" fill="#14161B"/>
    <path d="M68 43 C 70 33 90 30 102 35 L 104 42 L 98 49 L 70 49 Z" fill="${c}"/>
    <path d="M68 43 C 70 33 90 30 102 35 L 104 42 L 98 49 L 70 49 Z" fill="url(#${id}t)"/>
    ${shine('M76 38 C 84 34 94 34 99 36.5')}
    ${wheel(id, 124, 70, 16.5)}
    <path d="M110 34 L124 70" stroke="url(#${id}c)" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M112 54 C 118 48 132 50 138 60" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M104 29 L114 27 L118 24" stroke="#1B1E26" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M110 27 L108 19" stroke="#8E97A8" stroke-width="1.4"/><ellipse cx="107.5" cy="17.5" rx="3.6" ry="2.4" fill="#2A2E39" stroke="#8E97A8" stroke-width="1"/>
    ${lamp(118, 37)}`,

  naked: (id, c) => `
    ${wheel(id, 46, 70, 16.5, { spokes: false })}
    <path d="M46 70 L80 63" stroke="#2A2E39" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M56 50 L64 63" stroke="#C9A23A" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M30 40 L56 45 L60 50 L44 50 Z" fill="${c}"/><path d="M28 39.5 L32 40.2 L31.6 43 L27.8 42.4 Z" fill="#E53935"/>
    <path d="M46 43 C 52 41 62 41.5 66 43 L 66 47.5 L 50 48 Z" fill="#14161B"/>
    <path d="M84 74 L60 66 L56 60 L64 60 L88 70 Z" fill="url(#${id}c)"/>
    <path d="M70 52 L94 50 L98 64 L90 74 L76 74 L70 64 Z" fill="#30343F"/>
    <path d="M74 56 H94 M73 60 H96 M75 64 H95" stroke="#4A505E" stroke-width="1.3"/>
    <path d="M96 46 L106 46 L108 60 L98 62 Z" fill="#1B1E26"/><path d="M98 49 H106 M98 53 H107 M98 57 H107" stroke="#3A3F4D" stroke-width="1"/>
    <path d="M64 44 L70 34 L96 31 L106 38 L102 46 L68 49 Z" fill="${c}"/>
    <path d="M64 44 L70 34 L96 31 L106 38 L102 46 L68 49 Z" fill="url(#${id}t)"/>
    <path d="M86 40 L100 38 L98 45 L88 46 Z" fill="#000" opacity=".22"/>
    ${shine('M72 36 L94 33')}
    ${wheel(id, 124, 70, 16.5, { spokes: false })}
    <path d="M110 34 L124 70" stroke="#C9A23A" stroke-width="4.6" stroke-linecap="round"/>
    <path d="M114 56 C 120 50 130 52 136 60" stroke="${c}" stroke-width="3.6" fill="none" stroke-linecap="round"/>
    <path d="M102 28 L114 26" stroke="#1B1E26" stroke-width="3" stroke-linecap="round"/>
    <path d="M112 32 L122 34 L120 42 L112 40 Z" fill="#2A2E39"/><path d="M114 34 L121 35.4 L120 40.4 L114 39 Z" fill="#FFF1C2" class="sc-light"/>`,

  sport: (id, c) => `
    ${wheel(id, 46, 70, 16.5, { spokes: false })}
    <path d="M46 70 L78 63" stroke="#2A2E39" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M78 74 L54 64 L50 58 L58 58 L82 68 Z" fill="url(#${id}c)"/>
    <path d="M28 40 L52 44 L60 50 L40 50 Z" fill="${c}"/><path d="M26 39 L31 40 L31 43 L26.5 42 Z" fill="#E53935"/>
    <path d="M48 43 C 54 41 62 41.5 66 43 L 66 47 L 50 47.5 Z" fill="#14161B"/>
    <path d="M64 44 C 66 35 84 31 96 34 L 100 40 L 94 47 L 66 48 Z" fill="${c}"/>
    <path d="M66 50 L100 44 L118 38 C 124 44 124 54 118 62 L 98 72 L 76 74 L 66 64 Z" fill="${c}"/>
    <path d="M66 50 L100 44 L118 38 C 124 44 124 54 118 62 L 98 72 L 76 74 L 66 64 Z" fill="url(#${id}t)"/>
    <path d="M80 56 L102 52 M84 62 L104 58" stroke="#000" stroke-opacity=".25" stroke-width="1.6"/>
    <path d="M100 40 L112 30 L120 36 L118 40 Z" fill="#9FD3FF" opacity=".55"/>
    <path d="M100 41 L104 39" stroke="#1B1E26" stroke-width="3" stroke-linecap="round"/>
    ${shine('M70 38 C 78 34 88 33 94 35')}
    ${wheel(id, 124, 70, 16.5, { spokes: false })}
    <path d="M112 40 L124 70" stroke="#C9A23A" stroke-width="4.6" stroke-linecap="round"/>
    <path d="M112 56 C 118 50 130 52 136 60" stroke="${c}" stroke-width="3.6" fill="none" stroke-linecap="round"/>
    ${lamp(119, 45, 3)}`,

  cruiser: (id, c) => `
    ${wheel(id, 40, 69, 17.5, { fat: true })}
    <path d="M22 62 C 22 46 40 44 56 50 L 58 56 L 30 60 Z" fill="${c}"/>
    <path d="M22 62 C 22 46 40 44 56 50 L 58 56 L 30 60 Z" fill="url(#${id}t)"/>
    <path d="M40 69 L70 66" stroke="#2A2E39" stroke-width="5" stroke-linecap="round"/>
    <path d="M100 74 C 80 78 48 80 26 76" stroke="url(#${id}c)" stroke-width="3.4" fill="none" stroke-linecap="round"/>
    <path d="M100 70 C 82 74 52 76 30 72" stroke="url(#${id}c)" stroke-width="3.4" fill="none" stroke-linecap="round"/>
    <path d="M70 56 L80 44 L88 46 L84 60 Z M84 58 L96 46 L104 48 L94 62 Z" fill="url(#${id}c)"/>
    <path d="M70 58 L100 56 L102 70 L74 72 Z" fill="#3A3F4D"/>
    <circle cx="86" cy="66" r="5" fill="url(#${id}c)"/>
    <path d="M44 50 C 50 44 62 46 68 50 L 66 54 L 46 54 Z" fill="#3B2A1E"/>
    <path d="M70 44 C 74 34 96 32 104 40 L 100 46 L 72 48 Z" fill="${c}"/>
    <path d="M70 44 C 74 34 96 32 104 40 L 100 46 L 72 48 Z" fill="url(#${id}t)"/>
    ${shine('M78 38 C 86 34 96 35 100 38')}
    <path d="M66 50 L104 46" stroke="#2A2E39" stroke-width="3"/>
    ${wheel(id, 130, 70, 16.5)}
    <path d="M108 32 L130 70" stroke="url(#${id}c)" stroke-width="4" stroke-linecap="round"/>
    <path d="M118 54 C 124 50 136 52 142 60" stroke="${c}" stroke-width="3.6" fill="none" stroke-linecap="round"/>
    <path d="M98 24 C 104 22 110 24 110 30" stroke="url(#${id}c)" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    ${lamp(115, 38, 4.4)}`,

  adv: (id, c) => `
    ${wheel(id, 46, 68, 17)}
    <path d="M46 68 L80 62" stroke="#2A2E39" stroke-width="5" stroke-linecap="round"/>
    <rect x="22" y="44" width="26" height="20" rx="3" fill="#3A3F4D"/><rect x="22" y="44" width="26" height="5" rx="2" fill="#2A2E39"/>
    <path d="M26 52 H44" stroke="#5A606E" stroke-width="1.4"/>
    <path d="M30 40 L58 42 L62 48 L36 46 Z" fill="${c}"/>
    <path d="M44 38 C 54 36 66 37 72 39 L 72 44 L 46 44 Z" fill="#14161B"/>
    <path d="M70 58 L94 56 L98 70 L76 72 Z" fill="#30343F"/>
    <path d="M70 56 L68 46 M98 56 C 104 62 102 68 98 70" stroke="#5A606E" stroke-width="2.2" fill="none"/>
    <path d="M86 74 C 74 76 60 74 54 66 L 42 58" stroke="url(#${id}c)" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M68 40 C 70 30 92 26 104 32 L 106 42 L 98 52 L 70 52 Z" fill="${c}"/>
    <path d="M68 40 C 70 30 92 26 104 32 L 106 42 L 98 52 L 70 52 Z" fill="url(#${id}t)"/>
    <path d="M86 44 L96 42 L100 52 L90 54 Z" fill="#1B1E26" opacity=".5"/>
    ${shine('M74 34 C 82 30 94 29 100 32')}
    <path d="M104 22 L114 14 L118 18 L110 30 Z" fill="#9FD3FF" opacity=".55"/>
    <path d="M100 28 L110 26" stroke="#1B1E26" stroke-width="3" stroke-linecap="round"/>
    ${wheel(id, 126, 68, 18.5)}
    <path d="M110 30 L126 68" stroke="#C9A23A" stroke-width="4.4" stroke-linecap="round"/>
    <path d="M112 40 L132 48 L118 50 Z" fill="${c}"/>
    ${lamp(114, 36, 3.4)}`,

  cross: (id, c) => `
    ${wheel(id, 44, 66, 17, { knobby: true })}
    <path d="M44 66 L76 56" stroke="#2A2E39" stroke-width="5" stroke-linecap="round"/>
    <path d="M60 44 L66 58" stroke="#C9A23A" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M24 34 L62 38 L58 44 L34 42 Z" fill="${c}"/>
    <path d="M42 36 C 56 32 76 32 86 34 L 86 38 L 46 40 Z" fill="#14161B"/>
    <path d="M72 50 L90 48 L92 60 L76 62 Z" fill="#30343F"/>
    <path d="M88 54 C 100 50 98 42 86 40 L 62 34" stroke="url(#${id}c)" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M30 34 L60 34" stroke="url(#${id}c)" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M78 36 L100 32 L104 44 L92 50 L80 46 Z" fill="${c}"/>
    <path d="M78 36 L100 32 L104 44 L92 50 L80 46 Z" fill="url(#${id}t)"/>
    <path d="M70 42 L92 40 L96 50 L74 52 Z" fill="${c}"/>
    <path d="M104 22 L116 20 L118 32 L106 34 Z" fill="#EDEFF3"/><text x="111" y="30.5" font-size="8" font-weight="800" fill="#1B1E26" text-anchor="middle" font-family="sans-serif">1</text>
    <path d="M100 18 L112 16" stroke="#1B1E26" stroke-width="3" stroke-linecap="round"/>
    <path d="M106 20 L128 66" stroke="url(#${id}c)" stroke-width="4.4" stroke-linecap="round"/>
    <path d="M112 36 L134 34 L130 40 Z" fill="${c}"/>
    ${wheel(id, 128, 66, 18, { knobby: true })}`,
};

export function bikeSvg(type = 'classic', color = '#FF7A1A', cls = 'sc-bike') {
  const id = 'bk' + (++sid);
  const draw = DRAW[type] || DRAW.classic;
  return `<svg class="${cls}" viewBox="0 0 150 92" aria-hidden="true">${defs(id)}
    <ellipse cx="86" cy="87" rx="60" ry="4" fill="#000" opacity=".45"/>${draw(id, color)}</svg>`;
}

export function riderSvg(color) {
  const id = 'rd' + (++sid);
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
