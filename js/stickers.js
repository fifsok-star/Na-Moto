// Wlepki na kufrze: flagi odwiedzonych państw. Flagi: country-flag-icons (MIT).
import { $, $$, esc, modal, toast } from './ui.js';
import { ic } from './icons.js';
import { avatarHtml } from './avatars.js';
import { ranksOf, RANKS } from './ranks.js';
import * as settings from './settings.js';

let flags = null;
const loadFlags = () => (flags ||= fetch('img/flags.json').then((r) => { if (!r.ok) throw new Error('flagi'); return r.json(); }).catch((e) => { flags = null; throw e; }));
const names = (() => { try { return new Intl.DisplayNames(['pl'], { type: 'region' }); } catch { return null; } })();
export const countryName = (c) => { try { return names?.of(c) || c; } catch { return c; } };
const valid = (a) => [...new Set((Array.isArray(a) ? a : []).filter((c) => /^[A-Z]{2}$/.test(c)))].slice(0, 250);
const mine = () => valid(settings.get('countries'));
const src = (F, c) => `data:image/svg+xml,${encodeURIComponent((F[c] || '').replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice"'))}`;
const plural = (n) => (n === 1 ? 'państwo' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'państwa' : 'państw');
// stały „los” dla państwa: ta sama wlepka zawsze wygląda i leży tak samo
const hash = (c, k) => { let h = 7 + k * 131; for (const x of c) h = (h * 33 + x.charCodeAt(0)) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

function sticker(F, c, i) {
  const kind = ['rect', 'round', 'oval', 'name', 'shield'][(Math.floor(hash(c, 1) * 5) + i) % 5];
  const rot = (hash(c, 2) * 26 - 13).toFixed(1), dx = (hash(c, 3) * 10 - 5).toFixed(0), dy = (hash(c, 4) * 12 - 6).toFixed(0);
  const img = `<img src="${src(F, c)}" alt="">`, n = esc(countryName(c));
  const inner = kind === 'oval' ? `<b>${c}</b>${img}` : kind === 'name' ? `${img}<b>${n}</b>` : img;
  return `<span class="st st-${kind}" style="--r:${rot}deg;--x:${dx}px;--y:${dy}px;--i:${Math.min(i, 20)}" title="${n}">${inner}</span>`;
}

function caseHtml(F, list, empty) {
  const size = list.length > 30 ? 50 : list.length > 12 ? 62 : 78;
  return `<span class="kf-handle"></span><span class="kf-body" style="--s:${size}px"><span class="kf-lid"></span><i class="kf-lock l"></i><i class="kf-lock r"></i>
    <span class="kf-st">${list.length ? list.map((c, i) => sticker(F, c, i)).join('') : `<span class="kf-empty">${empty}</span>`}</span></span>`;
}

/** Kufer w garażu, stuknięcie otwiera wybór państw */
export async function paintCase(box) {
  if (!box) return;
  let F; try { F = await loadFlags(); } catch { box.innerHTML = '<p class="small muted">Wlepki wczytają się, gdy wróci internet.</p>'; return; }
  const list = mine().filter((c) => F[c]);
  box.innerHTML = `<button type="button" class="kufer" aria-label="Zmień wlepki na kufrze">${caseHtml(F, list, 'Czysty kufer! Naklej flagi państw, w których już jeździłeś.')}</button>
    <div class="kf-foot"><span class="muted small">${list.length ? `${list.length} ${plural(list.length)}` : 'Państwa z tras z nawigacją dokleją się same'}</span><button type="button" class="btn sm" data-k="add">${ic('plus')} Naklej flagę</button></div>`;
  $$('button', box).forEach((b) => b.addEventListener('click', () => picker(F, box)));
}

const NEAR = ['PL', 'CZ', 'SK', 'DE', 'AT', 'HU', 'SI', 'HR', 'RO', 'IT', 'CH', 'UA', 'LT'];
async function picker(F, box) {
  const on = new Set(mine());
  const all = Object.keys(F).map((c) => ({ c, n: countryName(c) })).filter((x) => x.n !== x.c).sort((a, b) => a.n.localeCompare(b.n, 'pl'));
  const cell = ({ c, n }) => `<button type="button" data-c="${c}" class="${on.has(c) ? 'on' : ''}" aria-pressed="${on.has(c)}"><img src="${src(F, c)}" alt="" loading="lazy"><span>${esc(n)}</span></button>`;
  const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
  const res = await modal(`<h3>Gdzie już jeździłeś?</h3><input id="kf-q" type="search" placeholder="Szukaj państwa" autocomplete="off" aria-label="Szukaj państwa">
    <div class="kf-grid" id="kf-grid"></div><div class="modal-actions"><button class="btn" data-result="">Anuluj</button><button class="btn primary" data-result="ok" id="kf-ok">Naklej</button></div>`, {
    onOpen: (b) => {
      const grid = $('#kf-grid', b);
      const draw = () => {
        const q = plain($('#kf-q', b).value.trim());
        const l = q ? all.filter((x) => plain(x.n).includes(q) || x.c.toLowerCase() === q) : [...all.filter((x) => on.has(x.c)), ...NEAR.filter((c) => !on.has(c)).map((c) => all.find((x) => x.c === c)), ...all.filter((x) => !on.has(x.c) && !NEAR.includes(x.c))].filter(Boolean);
        grid.innerHTML = l.map(cell).join('') || '<p class="muted small">Nie ma takiego państwa</p>'; grid.scrollTop = 0;
      };
      $('#kf-q', b).addEventListener('input', draw);
      grid.addEventListener('click', (e) => {
        const x = e.target.closest('[data-c]'); if (!x) return;
        const c = x.dataset.c, add = !on.has(c); if (add) on.add(c); else on.delete(c);
        x.classList.toggle('on', add); x.setAttribute('aria-pressed', add);
      });
      draw();
    } });
  if (res !== 'ok') return;
  settings.set('countries', [...on]); paintCase(box);
}

/** Po trasie z nawigacją: dolicz państwa, przez które prowadziła */
export async function visitCountries(trail) {
  if (!trail?.length) return;
  const step = Math.max(1, Math.ceil(trail.length / 12));
  const pts = trail.filter((_, i) => i % step === 0 || i === trail.length - 1), found = new Set();
  for (const [lon, lat] of pts) {
    try { const j = await (await fetch(`https://photon.komoot.io/reverse?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}&limit=1`)).json(); const c = j.features?.[0]?.properties?.countrycode?.toUpperCase(); if (/^[A-Z]{2}$/.test(c || '')) found.add(c); } catch { /* bez sieci: dokleisz ręcznie */ }
  }
  const have = mine(), fresh = [...found].filter((c) => !have.includes(c));
  if (!fresh.length) return;
  settings.set('countries', [...have, ...fresh]);
  paintCase($('#case'));
  toast(`Nowa wlepka na kufrze: ${fresh.map(countryName).join(', ')}`, false, 6000);
}

/** Wizytówka kolegi z ekipy: rangi i kufer */
export async function showRider(id, p) {
  const F = await loadFlags().catch(() => null), s = p.settings || {}, r = ranksOf(s.stats || {});
  const list = F ? valid(s.countries).filter((c) => F[c]) : [];
  return modal(`<div class="rider-top">${avatarHtml(p.display_name, id, p.avatar, 72)}<div><h3>${esc(p.display_name || '?')}</h3>${p.bike ? `<span class="muted">${esc(p.bike)}</span>` : ''}</div></div>
    <div class="rider-ranks">${s.stats?.km >= 1 ? Object.entries(RANKS).filter(([k]) => r[k].v != null).map(([k, d]) => `<span>${ic(d.icon)} ${esc(r[k].name)}</span>`).join('') : '<span>Jeszcze bez rang</span>'}</div>
    <div class="kufer">${caseHtml(F || {}, list, 'Kufer jeszcze bez wlepek')}</div>${list.length ? `<p class="small muted">${list.length} ${plural(list.length)}: ${esc(list.map(countryName).join(', '))}</p>` : ''}
    <div class="modal-actions"><button class="btn primary" data-result="ok">Zamknij</button></div>`);
}
