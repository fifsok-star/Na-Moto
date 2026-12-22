// Garaż: pojazdy użytkownika, przebieg, terminy serwisowe i historia (widzi je tylko właściciel)
import { $, $$, esc, toast, errMsg, modal, confirmBox } from './ui.js';
import { ic } from './icons.js';
import * as api from './supa.js';
import { mascotSays, bikeStyle } from './mascot.js';
import { bikeSvg } from './bikes.js';
import { renderGarage } from './extras.js';

const G = { ctx: null, list: null, cur: null, all: false };

// Odstępy to typowe wartości startowe – każdy może je zmienić według instrukcji swojego motocykla
export const KINDS = {
  chain_lube: { label: 'Smarowanie łańcucha', icon: /*ic*/ 'droplet', km: 500, chain: true, on: true },
  chain_tension: { label: 'Naciąg łańcucha', icon: /*ic*/ 'link-2', km: 1000, chain: true, on: true },
  service: { label: 'Przegląd okresowy', icon: /*ic*/ 'wrench', km: 10000, months: 12, on: true },
  oil: { label: 'Olej i filtr', icon: /*ic*/ 'filter', km: 6000, months: 12, on: true },
  pads: { label: 'Klocki hamulcowe', icon: /*ic*/ 'disc-3', km: 5000, on: true },
  tech: { label: 'Badanie techniczne', icon: /*ic*/ 'clipboard-check', date: true, on: true },
  oc: { label: 'Ubezpieczenie OC', icon: /*ic*/ 'shield', date: true, on: true },
  pressure: { label: 'Ciśnienie w oponach', icon: /*ic*/ 'gauge', months: 1 },
  tires: { label: 'Wymiana opon', icon: /*ic*/ 'life-buoy', km: 10000 },
  brake_fluid: { label: 'Płyn hamulcowy', icon: /*ic*/ 'circle-dot', months: 24 },
  air: { label: 'Filtr powietrza', icon: /*ic*/ 'wind', km: 12000 },
  coolant: { label: 'Płyn chłodniczy', icon: /*ic*/ 'thermometer', months: 24 },
  valves: { label: 'Luzy zaworowe', icon: /*ic*/ 'cog', km: 24000 },
  battery: { label: 'Akumulator', icon: /*ic*/ 'battery-charging', months: 6 },
  custom: { label: 'Własna czynność', icon: /*ic*/ 'wrench', km: 5000 },
};
const kindOf = (i) => KINDS[i.kind] || KINDS.custom;
const num = (v) => Math.round(v).toLocaleString('pl-PL');
const pl = (n, a, b, c) => (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
const iso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (s) => new Date(s + 'T12:00:00');
const nice = (s) => day(s).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' });
const daysTo = (d) => Math.round((d - day(iso())) / 86400e3);
const plusMonths = (s, m) => { const d = day(s), n = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + m); d.setDate(Math.min(n, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d; };
const inDays = (n) => (n === 0 ? 'dzisiaj' : n < 0 ? `${num(-n)} ${pl(-n, 'dzień', 'dni', 'dni')} po terminie` : `za ${num(n)} ${pl(n, 'dzień', 'dni', 'dni')}`);

/** Stan czynności: { state: ok|mid|bad|none, main, sub, frac (0–1 zużycia) } */
export function status(i, odo) {
  if (kindOf(i).date) {
    if (!i.due_at) return { state: 'none', main: 'podaj termin', frac: 0 };
    const n = daysTo(day(i.due_at));
    return { state: n < 0 ? 'bad' : n <= 30 ? 'mid' : 'ok', main: inDays(n), sub: `do ${nice(i.due_at)}`, frac: Math.min(1, Math.max(0, 1 - n / 365)) };
  }
  const parts = [];
  if (i.km && i.last_km != null) {
    const left = i.last_km + i.km - odo;
    parts.push({ frac: 1 - left / i.km, bad: left < 0, mid: left <= Math.max(50, i.km * 0.15), text: left < 0 ? `${num(-left)} km po terminie` : `za ${num(left)} km` });
  }
  if (i.months && i.last_at) {
    const end = plusMonths(i.last_at, i.months), n = daysTo(end);
    parts.push({ frac: 1 - n / Math.max(1, i.months * 30.4), bad: n < 0, mid: n <= Math.min(14, i.months * 5), text: inDays(n) });
  }
  if (!parts.length) return { state: 'none', main: 'kiedy ostatnio?', frac: 0 };
  parts.sort((a, b) => b.frac - a.frac);
  const last = [i.last_km != null ? `przy ${num(i.last_km)} km` : '', i.last_at ? nice(i.last_at) : ''].filter(Boolean).join(', ');
  return { state: parts.some((p) => p.bad) ? 'bad' : parts.some((p) => p.mid) ? 'mid' : 'ok', main: parts[0].text,
    sub: [parts[1] ? `lub ${parts[1].text}` : '', last ? `ostatnio ${last}` : ''].filter(Boolean).join(' · '), frac: Math.min(1, Math.max(0, parts[0].frac)) };
}
const RANK = { bad: 0, mid: 1, ok: 2, none: 3 };

// ---------------- Dane ----------------
export function initGarage(ctx) {
  G.ctx = ctx;
  $('#garage-add').addEventListener('click', () => editVehicle(null));
  document.addEventListener('tripdone', (e) => addTrip(e.detail?.km));
  load().then(() => { if (G.list?.length) document.dispatchEvent(new Event('garagechange')); }).catch(() => {});
}
async function load() {
  G.list = await api.myVehicles(G.ctx.user.id);
  let id = null; try { id = localStorage.getItem('nm_vehicle'); } catch { /* brak */ }
  G.cur = G.list.find((v) => v.id === (G.cur || id))?.id || G.list[0]?.id || null;
}
const cur = () => G.list?.find((v) => v.id === G.cur);
async function save(v, patch) {
  const row = await api.saveVehicle(v.id, patch);
  Object.assign(v, patch, row || {});
  render(); document.dispatchEvent(new Event('garagechange'));
}
function pick(id) { G.cur = id; G.all = false; try { localStorage.setItem('nm_vehicle', id); } catch { /* brak */ } render(); }

// kilometry z nawigacji doliczają się do wybranego pojazdu
async function addTrip(km) {
  km = Math.round(km || 0);
  if (km < 1) return;
  try {
    if (!G.list) await load();
    const v = cur();
    if (!v || !v.auto_km) return;
    await save(v, { odometer: v.odometer + km, odometer_at: new Date().toISOString() });
    toast(`Doliczyłem ${km} km do: ${v.name}`);
  } catch { /* bez sieci: przebieg poprawisz ręcznie */ }
}

/** Pozycje do dzwonka: terminy, które minęły albo się zbliżają */
export function garageAlerts() {
  let seen = {}; try { seen = JSON.parse(localStorage.getItem('nm_garage_due') || '{}'); } catch { /* brak */ }
  const keep = {}, out = [];
  (G.list || []).forEach((v) => v.items.forEach((i) => {
    const s = status(i, v.odometer);
    if (s.state !== 'bad' && s.state !== 'mid') return;
    const k = `${v.id}:${i.id}:${s.state}:${i.last_km ?? ''}:${i.last_at ?? i.due_at ?? ''}`;
    keep[k] = seen[k] || new Date().toISOString();
    out.push({ t: keep[k], icon: ic(kindOf(i).icon), who: v.name, id: v.id, av: null, text: `<b>${esc(i.label)}</b>: ${esc(s.main)}`, sub: esc(v.name), go: { garage: v.id } });
  }));
  try { localStorage.setItem('nm_garage_due', JSON.stringify(keep)); } catch { /* brak */ }
  return out;
}

// ---------------- Widok ----------------
export async function openGarage(id) {
  renderGarage();
  const box = $('#garage-body');
  if (id && G.list?.some((v) => v.id === id)) G.cur = id;
  if (G.list) render(); else box.innerHTML = '<div class="sk" style="height:240px"></div>';
  try { await load(); render(); } catch (e) {
    const no = /vehicles|schema cache|PGRST205|42P01/i.test(`${e.code || ''} ${e.message || ''}`);
    box.innerHTML = `<div class="notice">${no ? 'Garaż jeszcze nie działa: admin musi uruchomić w Supabase plik 010_garaz.sql.' : esc(errMsg(e))}</div>`;
  }
}

const odoHtml = (km) => { const d = String(km).padStart(6, '0'); return `<span class="odo" role="img" aria-label="${num(km)} km">${[...d].map((c, i) => `<i class="${i < d.length - String(km).length ? 'z' : ''}">${c}</i>`).join('')}<em>km</em></span>`; };

function render() {
  const box = $('#garage-body');
  if (!box || !G.list) return;
  if (!G.list.length) {
    box.innerHTML = `<div class="empty">${mascotSays('Garaż stoi pusty! Wstaw swoją maszynę.', { mood: 'wink', cls: 'center' })}
      <p>Dodaj motocykl, a przypilnuję łańcucha, przeglądów i terminów.</p><button class="btn primary" id="g-first">${ic('plus')} Dodaj pojazd</button></div>`;
    $('#g-first').addEventListener('click', () => editVehicle(null));
    return;
  }
  const v = cur(), st = bikeStyle(G.ctx.profile);
  const items = v.items.map((i) => ({ i, s: status(i, v.odometer) })).sort((a, b) => RANK[a.s.state] - RANK[b.s.state] || b.s.frac - a.s.frac);
  const old = Math.floor((Date.now() - new Date(v.odometer_at)) / 86400e3);
  const log = v.log.slice().sort((a, b) => (b.at || '').localeCompare(a.at || '') || (b.km || 0) - (a.km || 0));
  const yr = String(new Date().getFullYear()), cost = log.filter((l) => l.at?.startsWith(yr)).reduce((a, l) => a + (+l.cost || 0), 0);
  box.innerHTML = `
    ${G.list.length > 1 ? `<div class="chips g-pick">${G.list.map((x) => `<button data-v="${x.id}" class="${x.id === v.id ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>` : ''}
    <div class="g-cols"><div>
      <section class="g-hero ${v.photo ? '' : 'nophoto'}">
        ${v.photo ? `<img src="${esc(v.photo)}" alt="Zdjęcie: ${esc(v.name)}">` : bikeSvg(st.type, st.color)}
        <div class="g-tools"><label class="icon-btn" title="Zdjęcie">${ic('camera')}<span class="sr">Zmień zdjęcie</span><input type="file" id="g-photo" accept="image/*"></label>
          <button class="icon-btn" id="g-edit" aria-label="Edytuj pojazd">${ic('pencil')}</button></div>
        <div class="g-name"><h3>${esc(v.name)}</h3>${v.year ? `<span>${v.year}</span>` : ''}</div>
      </section>
      <section class="card g-odo"><div>${odoHtml(v.odometer)}<small class="muted">${old > 0 ? `wpisany ${old} ${pl(old, 'dzień', 'dni', 'dni')} temu` : 'aktualny na dziś'}</small></div>
        <button class="btn ${old > 21 ? 'primary' : ''}" id="g-km">${ic('gauge')} Zmień</button></section>
    </div><div>
      <div class="section-title"><span>Serwis i terminy</span><button class="link" id="g-item">${ic('plus')} Dodaj</button></div>
      <div class="g-list">${items.map(({ i, s }) => `<article class="g-item ${s.state}" data-i="${esc(i.id)}">
        <button class="g-main" data-open="${esc(i.id)}"><span class="g-ic">${ic(kindOf(i).icon)}</span>
          <span class="g-tx"><b>${esc(i.label)}</b><strong>${esc(s.main)}</strong>${s.sub ? `<small>${esc(s.sub)}</small>` : ''}</span></button>
        <button class="btn sm ${s.state === 'bad' ? 'primary' : ''}" data-done="${esc(i.id)}">${s.state === 'none' ? 'Uzupełnij' : kindOf(i).date ? 'Odnów' : 'Zrobione'}</button>
        ${s.state === 'none' ? '' : `<span class="g-bar"><i style="width:${Math.max(3, Math.round(s.frac * 100))}%"></i></span>`}</article>`).join('') || '<p class="muted">Brak czynności. Dodaj pierwszą.</p>'}</div>
      <div class="section-title"><span>Historia</span>${cost ? `<span class="muted small g-cost">${yr}: ${num(cost)} zł</span>` : ''}</div>
      ${log.length ? `<div class="card g-log">${log.slice(0, G.all ? 300 : 6).map((l) => `<div><span class="g-ic">${ic(kindOf(l).icon)}</span><span class="g-tx"><b>${esc(l.label)}</b><small>${[l.at ? nice(l.at) : '', l.km != null ? num(l.km) + ' km' : '', l.cost ? num(l.cost) + ' zł' : ''].filter(Boolean).join(' · ')}</small>${l.note ? `<small>${esc(l.note)}</small>` : ''}</span><button class="icon-btn" data-dl="${esc(l.id)}" aria-label="Usuń wpis">${ic('trash-2')}</button></div>`).join('')}
        ${log.length > 6 && !G.all ? `<button class="link" id="g-all">Pokaż wszystkie (${log.length})</button>` : ''}</div>` : '<p class="muted small">Po kliknięciu „Zrobione” wpisy pojawią się tutaj.</p>'}
    </div></div>`;
  const item = (id) => v.items.find((i) => i.id === id);
  $$('.g-pick button', box).forEach((b) => b.addEventListener('click', () => pick(b.dataset.v)));
  $$('[data-done]', box).forEach((b) => b.addEventListener('click', () => { const i = item(b.dataset.done); if (status(i, v.odometer).state === 'none') editItem(v, i); else done(v, i); }));
  $$('[data-open]', box).forEach((b) => b.addEventListener('click', () => editItem(v, item(b.dataset.open))));
  $$('[data-dl]', box).forEach((b) => b.addEventListener('click', async () => { if (await confirmBox('Usunąć wpis?', 'Zniknie tylko z historii.', 'Usuń', true)) tryIt(() => save(v, { log: v.log.filter((l) => l.id !== b.dataset.dl) })); }));
  $('#g-all')?.addEventListener('click', () => { G.all = true; render(); });
  $('#g-item').addEventListener('click', () => addItem(v));
  $('#g-edit').addEventListener('click', () => editVehicle(v));
  $('#g-km').addEventListener('click', () => setKm(v));
  $('#g-photo').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) tryIt(async () => { await save(v, { photo: await photo(f) }); toast('Zdjęcie zapisane'); }); });
}
const tryIt = async (fn) => { try { await fn(); return true; } catch (e) { toast(errMsg(e), true); return false; } };
const int = (t) => { const n = parseInt(String(t ?? '').replace(/\s/g, ''), 10); return Number.isFinite(n) && n >= 0 ? Math.min(n, 2e6) : null; };

/** Formularz w oknie; wartości czytamy, zanim okno zniknie */
async function form(html, ok = 'Zapisz', extra = '') {
  let vals = null;
  const res = await modal(`<form class="stack" id="g-form">${html}<div class="modal-actions">${extra}<button class="btn" type="button" data-result="">Anuluj</button><button class="btn primary" type="submit" data-result="ok" id="g-ok">${ok}</button></div></form>`, {
    onOpen: (b, close) => {
      const f = $('#g-form', b);
      const read = () => { vals = Object.fromEntries(new FormData(f)); };
      f.addEventListener('submit', (e) => { e.preventDefault(); if (f.reportValidity()) { read(); close('ok'); } });
      $('#g-ok', b).addEventListener('click', (e) => { if (!f.checkValidity()) { e.stopPropagation(); e.preventDefault(); f.reportValidity(); } else read(); });
      f.dispatchEvent(new CustomEvent('ready'));
    } });
  return res === 'ok' ? vals : res || null;
}

async function setKm(v) {
  const r = await form(`<h3>${ic('gauge')} Przebieg</h3><label>Stan licznika (km)<input name="km" type="number" inputmode="numeric" min="0" max="2000000" required value="${v.odometer}"></label>
    <label class="switch"><span>Doliczaj kilometry z nawigacji Na Moto</span><input type="checkbox" name="auto" ${v.auto_km ? 'checked' : ''}></label>`);
  if (!r || typeof r === 'string') return;
  const km = int(r.km);
  if (km < v.odometer && !(await confirmBox('Cofnąć licznik?', `Było ${num(v.odometer)} km, wpisujesz ${num(km)} km.`, 'Tak, popraw'))) return;
  tryIt(() => save(v, { odometer: km, odometer_at: new Date().toISOString(), auto_km: !!r.auto }));
}

async function done(v, i) {
  const d = kindOf(i).date;
  const next = d ? iso(plusMonths(i.due_at && daysTo(day(i.due_at)) > -60 ? i.due_at : iso(), 12)) : '';
  const r = await form(`<h3>${ic(kindOf(i).icon)} ${esc(i.label)}</h3>
    ${d ? `<label>Nowy termin<input name="due" type="date" required value="${next}"></label>` : ''}
    <div class="g-two"><label>Data<input name="at" type="date" required max="${iso()}" value="${iso()}"></label><label>Przebieg (km)<input name="km" type="number" inputmode="numeric" min="0" max="2000000" ${d ? '' : 'required'} value="${v.odometer}"></label></div>
    <div class="g-two"><label>Koszt (zł)<input name="cost" type="number" inputmode="decimal" min="0" max="1000000" step="0.01" placeholder="opcjonalnie"></label><label>Notatka<input name="note" maxlength="140" placeholder="np. Motul C4"></label></div>`, 'Zapisz');
  if (!r || typeof r === 'string') return;
  const km = int(r.km);
  const upd = d ? { ...i, due_at: r.due } : { ...i, last_km: km, last_at: r.at };
  const patch = { items: v.items.map((x) => (x.id === i.id ? upd : x)),
    log: [...v.log, { id: crypto.randomUUID(), kind: i.kind, label: i.label, km, at: r.at, cost: +r.cost || null, note: r.note.trim() || null }].slice(-300) };
  if (km > v.odometer) Object.assign(patch, { odometer: km, odometer_at: new Date().toISOString() });
  if (await tryIt(() => save(v, patch))) toast(d ? `Zapisane, następny termin ${nice(r.due)}` : `Zapisane, następne ${status(upd, Math.max(km, v.odometer)).main}`);
}

async function editItem(v, i) {
  const d = kindOf(i).date;
  const r = await form(`<h3>${ic(kindOf(i).icon)} ${esc(i.label)}</h3>
    <label>Nazwa<input name="label" maxlength="50" required value="${esc(i.label)}"></label>
    ${d ? `<label>Ważne do<input name="due" type="date" required value="${esc(i.due_at || '')}"></label>` : `
    <div class="vis-label">Kiedy ostatnio?</div>
    <div class="g-two"><label>Przy przebiegu (km)<input name="last_km" type="number" inputmode="numeric" min="0" max="2000000" value="${i.last_km ?? ''}" placeholder="np. ${v.odometer}"></label><label>Dnia<input name="last_at" type="date" max="${iso()}" value="${esc(i.last_at || '')}"></label></div>
    <div class="vis-label">Jak często?</div>
    <div class="g-two"><label>Co ile km<input name="km" type="number" inputmode="numeric" min="1" max="200000" value="${i.km ?? ''}" placeholder="bez limitu"></label><label>Co ile miesięcy<input name="months" type="number" inputmode="numeric" min="1" max="120" value="${i.months ?? ''}" placeholder="bez limitu"></label></div>
    <p class="small muted">Właściwe odstępy znajdziesz w instrukcji motocykla.</p>`}`, 'Zapisz', `<button class="btn danger" type="button" data-result="del" aria-label="Usuń czynność">${ic('trash-2')}</button>`);
  if (r === 'del') { if (await confirmBox(`Usunąć „${i.label}”?`, 'Przestanę pilnować tego terminu. Historia zostanie.', 'Usuń', true)) tryIt(() => save(v, { items: v.items.filter((x) => x.id !== i.id) })); return; }
  if (!r || typeof r === 'string') return;
  const n = d ? { ...i, label: r.label.trim() || i.label, due_at: r.due } : { ...i, label: r.label.trim() || i.label, last_km: int(r.last_km), last_at: r.last_at || null, km: int(r.km) || null, months: int(r.months) || null };
  if (!d && !n.km && !n.months) return toast('Podaj, co ile km albo co ile miesięcy', true);
  const patch = { items: v.items.map((x) => (x.id === i.id ? n : x)) };
  if (n.last_km > v.odometer) Object.assign(patch, { odometer: n.last_km, odometer_at: new Date().toISOString() });
  tryIt(() => save(v, patch));
}

const newItem = (kind) => { const k = KINDS[kind]; return { id: crypto.randomUUID(), kind, label: k.label, ...(k.date ? { due_at: null } : { km: k.km || null, months: k.months || null, last_km: null, last_at: null }) }; };
async function addItem(v) {
  const free = Object.entries(KINDS).filter(([k, x]) => k === 'custom' || (!v.items.some((i) => i.kind === k) && (!x.chain || v.drive === 'chain')));
  const k = await modal(`<h3>Czego pilnować?</h3><div class="pick two">${free.map(([id, x]) => `<button type="button" data-result="${id}">${ic(x.icon)}<span><b>${x.label}</b></span></button>`).join('')}</div>`);
  if (!KINDS[k]) return;
  const i = newItem(k);
  if (await tryIt(() => save(v, { items: [...v.items, i] }))) editItem(v, v.items.find((x) => x.id === i.id));
}

async function editVehicle(v) {
  let ph = v?.photo || null;
  const p = form(`<h3>${ic('motorbike')} ${v ? 'Edytuj pojazd' : 'Nowy pojazd'}</h3>
    <label class="g-drop" id="g-drop">${ph ? `<img src="${esc(ph)}" alt="">` : `${ic('camera')}<span>Dodaj zdjęcie</span>`}<input type="file" accept="image/*" id="g-file"></label>
    <label>Marka i model<input name="name" maxlength="60" required value="${esc(v?.name || (G.list?.length ? '' : G.ctx.profile.bike) || '')}" placeholder="np. Yamaha MT-07"></label>
    <div class="g-two"><label>Rocznik<input name="year" type="number" inputmode="numeric" min="1900" max="${new Date().getFullYear() + 1}" value="${v?.year ?? ''}" placeholder="opcjonalnie"></label>
      <label>Przebieg (km)<input name="km" type="number" inputmode="numeric" min="0" max="2000000" required value="${v?.odometer ?? ''}" placeholder="np. 24500"></label></div>
    <label>Napęd<select name="drive">${[['chain', 'Łańcuch'], ['belt', 'Pasek'], ['shaft', 'Wał kardana']].map(([k, l]) => `<option value="${k}" ${v?.drive === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`,
  v ? 'Zapisz' : 'Wstaw do garażu', v ? `<button class="btn danger" type="button" data-result="del" aria-label="Usuń pojazd">${ic('trash-2')}</button>` : '');
  $('#g-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { ph = await photo(f); const d = $('#g-drop'); if (!d) return; d.querySelectorAll(':scope > :not(input)').forEach((x) => x.remove()); d.insertAdjacentHTML('afterbegin', `<img src="${ph}" alt="">`); } catch (err) { toast(errMsg(err), true); }
  });
  const r = await p;
  if (r === 'del') {
    if (await confirmBox(`Usunąć ${v.name}?`, 'Znikną też terminy i cała historia serwisowa tego pojazdu. Tego nie da się cofnąć.', 'Usuń pojazd', true))
      tryIt(async () => { await api.deleteVehicle(v.id); G.list = G.list.filter((x) => x !== v); G.cur = G.list[0]?.id || null; render(); document.dispatchEvent(new Event('garagechange')); });
    return;
  }
  if (!r || typeof r === 'string') return;
  const base = { name: r.name.trim().slice(0, 60) || 'Mój motocykl', year: int(r.year) || null, drive: r.drive, photo: ph };
  const km = int(r.km);
  if (v) {
    const patch = { ...base };
    if (km !== v.odometer) Object.assign(patch, { odometer: km, odometer_at: new Date().toISOString() });
    if (r.drive !== v.drive) { // łańcuch ma sens tylko przy napędzie łańcuchowym
      patch.items = r.drive === 'chain' ? [...v.items, ...['chain_lube', 'chain_tension'].filter((k) => !v.items.some((i) => i.kind === k)).map(newItem)] : v.items.filter((i) => !kindOf(i).chain);
    }
    tryIt(() => save(v, patch));
    return;
  }
  const items = Object.entries(KINDS).filter(([, x]) => x.on && (!x.chain || r.drive === 'chain')).map(([k]) => newItem(k));
  tryIt(async () => {
    const row = await api.addVehicle({ ...base, odometer: km, odometer_at: new Date().toISOString(), auto_km: true, items, log: [] });
    G.list = [...(G.list || []), row]; pick(row.id);
    toast('Maszyna w garażu! Uzupełnij, kiedy ostatnio co robiłeś.', false, 4500);
  });
}

// Zmniejszone zdjęcie (canvas przy okazji usuwa z niego lokalizację i inne dane)
function photo(file) {
  return new Promise((resolve, reject) => {
    if (!file?.type?.startsWith('image/')) return reject(new Error('Wybierz plik ze zdjęciem'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let max = 1200, q = 0.8, out = '';
      do {
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', q); max *= 0.8; q -= 0.06;
      } while (out.length > 480000 && max > 400);
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Nie udało się wczytać zdjęcia (spróbuj JPG lub PNG)')); };
    img.src = url;
  });
}
