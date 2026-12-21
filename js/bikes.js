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
    ${wheel(id, 46, 69, 17)}
    <path d="M24 60 C 24 46 40 44 58 50" stroke="url(#${id}c)" stroke-width="4.4" fill="none" stroke-linecap="round"/>
    <path d="M46 69 L78 65" stroke="#2A2E39" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M44 48 L52 66" stroke="url(#${id}c)" stroke-width="3.2" stroke-linecap="round"/><path d="M44 48 L52 66" stroke="#7d8594" stroke-width="1" stroke-dasharray="1.4 1.4"/>
    <path d="M96 66 C 84 64 64 62 40 54" stroke="url(#${id}c)" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <path d="M40 54 L22 50" stroke="url(#${id}c)" stroke-width="4.4" stroke-linecap="round"/>
    <path d="M70 52 L96 52 L98 70 L74 72 Z" fill="#3A3F4D"/>
    <path d="M74 52 V70 M78 52 V71 M82 52 V71 M86 52 V71 M90 52 V71 M94 52 V70" stroke="url(#${id}c)" stroke-width="1.6"/>
    <circle cx="80" cy="66" r="4.5" fill="url(#${id}c)"/>
    <path d="M36 44 L74 44 L74 49 L38 50 Q 34 49 36 44 Z" fill="#6B3F22"/>
    <path d="M38 45.5 H72" stroke="#8B5A35" stroke-width="1" stroke-dasharray="2 1.6"/>
    <path d="M64 48 L98 48 L110 34" stroke="#2A2E39" stroke-width="3" fill="none" stroke-linejoin="round"/>
    <path d="M70 42 C 70 32 92 30 102 36 C 104 40 102 45 96 47 L 74 47 Z" fill="${c}"/>
    <path d="M70 42 C 70 32 92 30 102 36 C 104 40 102 45 96 47 L 74 47 Z" fill="url(#${id}t)"/>
    <path d="M73 40 C 80 36 92 35 100 38" stroke="#fff" stroke-width="2.4" fill="none" opacity=".85"/>
    <ellipse cx="86" cy="42" rx="5" ry="3.4" fill="#1B1E26"/><ellipse cx="86" cy="42" rx="3.2" ry="2" fill="url(#${id}c)"/>
    ${wheel(id, 124, 69, 17)}
    <path d="M110 36 L124 69" stroke="url(#${id}c)" stroke-width="4" stroke-linecap="round"/>
    <path d="M110 58 C 116 50 132 50 140 60" stroke="url(#${id}c)" stroke-width="3.4" fill="none" stroke-linecap="round"/>
    <path d="M100 26 C 104 24 112 24 114 30" stroke="#1B1E26" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <circle cx="100" cy="25" r="2.6" fill="url(#${id}c)"/>
    <circle cx="116" cy="36" r="7.2" fill="url(#${id}c)"/><circle cx="117" cy="36" r="5.6" fill="#FFF1C2" class="sc-light"/><circle cx="116" cy="34.5" r="1.6" fill="#fff"/>`,

  naked: (id, c) => `
    ${wheel(id, 46, 70, 16.5, { spokes: false })}
    <circle cx="46" cy="70" r="12.3" fill="none" stroke="${c}" stroke-width="1.2" opacity=".9"/>
    <path d="M46 70 L80 62" stroke="#14161B" stroke-width="6" stroke-linecap="round"/>
    <path d="M60 50 L68 62" stroke="#E53935" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M86 74 L74 76 L70 70 L84 68 Z" fill="#14161B"/><path d="M74 70 L68 73" stroke="url(#${id}c)" stroke-width="3" stroke-linecap="round"/>
    <path d="M70 50 L96 48 L100 64 L90 74 L76 72 L70 62 Z" fill="#1E2129"/>
    <path d="M74 54 L96 52 M73 58 L98 56 M75 62 L97 60" stroke="#3A3F4D" stroke-width="1.4"/>
    <path d="M98 44 L108 46 L108 62 L100 64 Z" fill="#14161B"/><path d="M100 48 H107 M100 52 H107 M100 56 H107 M100 60 H107" stroke="#3A3F4D" stroke-width="1"/>
    <path d="M26 30 L44 38 L60 44 L46 46 L30 36 Z" fill="${c}"/>
    <path d="M22 28 L28 30 L28 33 L23 31.5 Z" fill="#E53935"/>
    <path d="M44 38 C 52 37 60 38 64 40 L 62 45 L 48 44 Z" fill="#14161B"/>
    <path d="M62 42 L66 33 L82 28 L100 30 L108 38 L102 46 L66 48 Z" fill="${c}"/>
    <path d="M62 42 L66 33 L82 28 L100 30 L108 38 L102 46 L66 48 Z" fill="url(#${id}t)"/>
    <path d="M82 28 L88 44 L100 30" fill="#000" opacity=".25"/>
    <path d="M70 34 L80 30.5" stroke="#fff" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round"/>
    ${wheel(id, 124, 70, 16.5, { spokes: false })}
    <circle cx="124" cy="70" r="12.3" fill="none" stroke="${c}" stroke-width="1.2" opacity=".9"/>
    <path d="M110 34 L124 70" stroke="#C9A23A" stroke-width="5.2" stroke-linecap="round"/>
    <path d="M116 56 C 121 52 128 53 132 58" stroke="#14161B" stroke-width="3.4" fill="none" stroke-linecap="round"/>
    <path d="M100 26 L118 24" stroke="#14161B" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M110 30 L124 31 L122 40 L112 39 Z" fill="#14161B"/>
    <path d="M113 32.5 L122 33.2 M113 36.5 L121 37" stroke="#BFE8FF" stroke-width="1.8" stroke-linecap="round" class="sc-light"/>`,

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
    <path d="M46 68 L80 60" stroke="#2A2E39" stroke-width="5" stroke-linecap="round"/>
    <path d="M56 44 L64 60" stroke="#C9A23A" stroke-width="3.6" stroke-linecap="round"/>
    <rect x="16" y="40" width="30" height="24" rx="3" fill="#B9C0CC"/><rect x="16" y="40" width="30" height="24" rx="3" fill="url(#${id}t)" opacity=".7"/>
    <path d="M16 46 H46 M30 40 V64" stroke="#8E97A8" stroke-width="1.2"/><rect x="27" y="50" width="6" height="4" rx="1" fill="#3A3F4D"/>
    <rect x="20" y="22" width="22" height="16" rx="3" fill="#B9C0CC"/><path d="M20 28 H42" stroke="#8E97A8" stroke-width="1.2"/>
    <path d="M28 38 L60 40 L62 44 L32 44 Z" fill="${c}"/>
    <path d="M42 34 C 50 32 64 32 70 34 L 70 40 L 44 40 Z" fill="#14161B"/>
    <path d="M70 54 L96 52 L100 66 L92 74 L76 74 L70 64 Z" fill="#30343F"/>
    <path d="M68 74 L98 74 L102 66 L96 66 L92 70 L72 70 Z" fill="#8E97A8"/>
    <path d="M100 44 C 110 52 108 64 98 70" stroke="#3A3F4D" stroke-width="2.6" fill="none"/>
    <path d="M84 76 C 72 78 62 74 56 66 L 46 56" stroke="url(#${id}c)" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M66 36 C 66 26 90 20 104 26 L 110 38 L 102 52 L 70 54 Z" fill="${c}"/>
    <path d="M66 36 C 66 26 90 20 104 26 L 110 38 L 102 52 L 70 54 Z" fill="url(#${id}t)"/>
    <path d="M84 40 L100 38 L102 50 L88 52 Z" fill="#14161B" opacity=".55"/>
    ${shine('M72 30 C 80 25 94 23 102 26')}
    <path d="M104 26 L110 8 L120 10 L114 28 Z" fill="#9FD3FF" opacity=".5" stroke="#9FD3FF" stroke-opacity=".7"/>
    <path d="M100 22 L114 20" stroke="#1B1E26" stroke-width="3" stroke-linecap="round"/>
    <path d="M112 18 L118 16 L119 22 Z" fill="${c}"/>
    ${wheel(id, 127, 68, 19.5)}
    <path d="M110 28 L127 68" stroke="#C9A23A" stroke-width="4.6" stroke-linecap="round"/>
    <path d="M108 40 L134 44 L124 48 Z" fill="${c}"/>
    <path d="M106 30 L118 32 L118 42 L108 41 Z" fill="#2A2E39"/>
    <circle cx="112" cy="34.5" r="2.6" fill="#FFF1C2" class="sc-light"/><circle cx="114" cy="39" r="1.8" fill="#FFF1C2" class="sc-light"/>`,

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
