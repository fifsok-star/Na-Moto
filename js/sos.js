// SOS: ktoś ma awarię, wysyła pozycję do ekipy, a inni mogą do niego pojechać
/* global L */
import { $, $$, esc, toast, errMsg } from './ui.js';
import { ic } from './icons.js';
import { avatarHtml } from './avatars.js';
import { createMap } from './map.js';
import { haversine, fmtKm } from './geo.js';
import { googleNavTo } from './export.js';
import { startNav, stopNav } from './nav.js';
import { sb } from './supa.js';

export const SOS_KINDS = {
  breakdown: { label: 'Awaria', icon: /*ic*/ 'wrench' },
  tire: { label: 'Kapeć', icon: /*ic*/ 'life-buoy' },
  fuel: { label: 'Brak paliwa', icon: /*ic*/ 'fuel' },
  crash: { label: 'Wypadek', icon: /*ic*/ 'triangle-alert' },
  other: { label: 'Inne', icon: /*ic*/ 'circle-help' },
};
const S = { ctx: null, list: [], me: null, watch: null, sent: 0, sentPos: null, map: null, marks: {}, kind: 'breakdown', busy: false, ready: false, box: null, formWatch: null };
const MAX_AGE = 12 * 3600e3;
const uid = () => S.ctx.user.id;
const mine = () => S.list.find((s) => s.user_id === uid());
const kindOf = (s) => SOS_KINDS[s.kind] || SOS_KINDS.other;
const nameOf = (s) => s.profile?.display_name || 'Ktoś z ekipy';
const hasPos = (s) => s.lat != null && s.lon != null;
const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - new Date(t)) / 60000)); return m < 1 ? 'przed chwilą' : m < 60 ? `${m} min temu` : `${Math.floor(m / 60)} h ${m % 60} min temu`; };
const distTo = (s) => (S.me && hasPos(s) ? haversine([S.me.lon, S.me.lat], [s.lon, s.lat]) : null);
const noTable = (e) => /sos|schema cache|PGRST20|42P01/i.test(`${e?.code || ''} ${e?.message || ''}`) && /schema cache|does not exist|PGRST20|42P01/i.test(`${e?.code || ''} ${e?.message || ''}`);

export function initSos(ctx) {
  S.ctx = ctx;
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-sos]')) (mine() ? openSos() : openForm()); });
  let t;
  const soon = () => { clearTimeout(t); t = setTimeout(load, 300); };
  sb.channel('sos-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sos' }, soon)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_helpers' }, soon)
    .subscribe();
  load();
  setInterval(load, 30000); // także gdy kanał na żywo się zerwie
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
  window.addEventListener('online', load);
}

// ---------------- Dane ----------------
async function load() {
  if (S.busy) { S.again = true; return; }
  S.busy = true;
  try {
    const { data, error } = await sb.from('sos')
      .select('*, profile:profiles!sos_user_id_fkey(display_name,avatar,bike), helpers:sos_helpers(user_id,dist_m,created_at,profile:profiles!sos_helpers_user_id_fkey(display_name,avatar))')
      .is('resolved_at', null).order('created_at', { ascending: false });
    if (error) throw error;
    changed(data.filter((s) => Date.now() - new Date(s.created_at) < MAX_AGE));
  } catch { /* bez sieci albo brak tabeli: spróbujemy za chwilę */ }
  S.busy = false;
  if (S.again) { S.again = false; load(); }
}

function changed(list) {
  const old = S.list, my = mine();
  S.list = list;
  // ktoś ruszył z pomocą do mnie
  const now = mine();
  if (S.ready && my && now) now.helpers.filter((h) => !my.helpers.some((o) => o.user_id === h.user_id)).forEach((h) => { toast(`${h.profile?.display_name || 'Ktoś'} jedzie do Ciebie z pomocą`, false, 6000); alarm(1); });
  // jechałem do kogoś, a SOS odwołane
  old.filter((s) => s.helpers.some((h) => h.user_id === uid()) && !list.some((x) => x.id === s.id)).forEach((s) => toast(`SOS odwołane: ${nameOf(s)}`, false, 6000));
  // nowy sygnał: dźwięk i wibracja raz na urządzeniu
  let seen = []; try { seen = JSON.parse(localStorage.getItem('nm_sos_seen') || '[]'); } catch { /* brak */ }
  const fresh = list.filter((s) => s.user_id !== uid() && !seen.includes(s.id));
  if (fresh.length) { alarm(3); try { localStorage.setItem('nm_sos_seen', JSON.stringify([...seen, ...fresh.map((s) => s.id)].slice(-30))); } catch { /* brak */ } }
  S.ready = true;
  bar(); track();
  if (S.box?.dataset.v === 'list') { if (list.length) renderList(); else closeBox(); }
}

// ---------------- Pasek na górze ----------------
function bar() {
  let el = $('#sos-bar');
  const s = S.list.find((x) => x.user_id !== uid()) || S.list[0];
  document.documentElement.classList.toggle('has-sos', !!s);
  if (!s) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('button'); el.id = 'sos-bar'; el.type = 'button';
    el.addEventListener('click', openSos);
    document.body.appendChild(el);
  }
  const me = s.user_id === uid(), d = distTo(s), n = s.helpers.length, more = S.list.length - 1;
  const text = me ? `<b>Twoje SOS jest aktywne</b><small>${n ? `Jedzie do Ciebie: ${s.helpers.map((h) => esc(h.profile?.display_name || '?')).join(', ')}` : 'Ekipa widzi Twoją pozycję'}</small>`
    : `<b>${esc(nameOf(s))}: ${kindOf(s).label.toLowerCase()}</b><small>${[d != null ? `${fmtKm(d)} od Ciebie` : ago(s.created_at), n ? `pomoc w drodze: ${n}` : 'nikt jeszcze nie jedzie', more ? `i jeszcze ${more}` : ''].filter(Boolean).join(' · ')}</small>`;
  el.innerHTML = `<span class="sos-tag">SOS</span><span class="sos-tx">${text}</span><span class="sos-go">${me || s.helpers.some((h) => h.user_id === uid()) ? 'Pokaż' : 'Pomóż'}</span>`;
  el.setAttribute('aria-live', 'assertive');
}

// ---------------- Moja pozycja, dopóki SOS trwa ----------------
function track() {
  const my = mine();
  if (!my) { if (S.watch != null) navigator.geolocation?.clearWatch(S.watch); S.watch = null; return; }
  if (S.watch != null || !navigator.geolocation) return;
  S.watch = navigator.geolocation.watchPosition(async (p) => {
    S.me = pos(p);
    const s = mine(); if (!s) return;
    const moved = S.sentPos ? haversine([S.sentPos.lon, S.sentPos.lat], [S.me.lon, S.me.lat]) : hasPos(s) ? haversine([s.lon, s.lat], [S.me.lon, S.me.lat]) : 1e9;
    const since = Date.now() - S.sent, better = S.me.accuracy < (s.accuracy ?? 1e9) * 0.6;
    if (since < 15000 || (moved < 25 && !better && since < 120000)) return;
    S.sent = Date.now(); S.sentPos = S.me;
    await sb.from('sos').update({ ...S.me, pos_at: new Date().toISOString() }).eq('id', s.id);
  }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
}
const pos = (p) => ({ lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), accuracy: Math.round(p.coords.accuracy || 0) });
const coordText = (p) => `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
const smsHref = (kind, p) => `sms:?&body=${encodeURIComponent(`SOS! ${S.ctx.profile.display_name}: ${SOS_KINDS[kind].label.toLowerCase()}.${p ? ` Jestem tutaj: https://www.google.com/maps?q=${p.lat},${p.lon}` : ''}`)}`;

// ---------------- Okno ----------------
function openBox(view) {
  closeBox();
  const b = document.createElement('section');
  b.id = 'sos'; b.dataset.v = view; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'SOS');
  document.body.appendChild(b); S.box = b;
  document.addEventListener('keydown', onKey);
  return b;
}
function closeBox() {
  if (S.formWatch != null) navigator.geolocation?.clearWatch(S.formWatch);
  S.formWatch = null;
  try { S.map?.stop(); S.map?.remove(); } catch { /* już usunięta */ }
  S.map = null; S.marks = {};
  document.removeEventListener('keydown', onKey);
  S.box?.remove(); S.box = null;
}
const onKey = (e) => { if (e.key === 'Escape') closeBox(); };
const call112 = `<a class="sos-112" href="tel:112">${ic('phone')}<span><b>Zadzwoń 112</b><small>Ktoś ranny albo zagrożenie? Najpierw 112. Aplikacja nie wzywa służb.</small></span></a>`;

function openForm() {
  S.kind = 'breakdown';
  let phone = ''; try { phone = localStorage.getItem('nm_phone') || ''; } catch { /* brak */ }
  const b = openBox('form');
  b.innerHTML = `<div class="sos-in"><header class="sos-head"><h2>Potrzebuję pomocy</h2><button class="icon-btn" type="button" id="sos-x" aria-label="Zamknij">${ic('x')}</button></header>
    ${call112}
    <div class="sos-pos" id="sos-pos">${ic('locate-fixed')}<span><b>Ustalam Twoją pozycję…</b></span></div>
    <div class="vis-label">Co się stało?</div>
    <div class="sos-kinds" role="radiogroup">${Object.entries(SOS_KINDS).map(([k, v]) => `<button type="button" role="radio" data-k="${k}" aria-checked="${k === S.kind}" class="${k === S.kind ? 'on' : ''}">${ic(v.icon)}<span>${v.label}</span></button>`).join('')}</div>
    <label>Szczegóły (opcjonalnie)<textarea id="sos-note" maxlength="300" rows="2" placeholder="np. Zerwany łańcuch, stoję przy zatoczce"></textarea></label>
    <label>Twój telefon (opcjonalnie)<input id="sos-phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${esc(phone)}" placeholder="Żeby ekipa mogła zadzwonić"></label>
    <button class="btn block big sos-send" type="button" id="sos-send">Wyślij SOS do ekipy</button>
    <p class="small muted">Twoją pozycję zobaczą wszyscy zatwierdzeni użytkownicy, dopóki nie odwołasz SOS (najdłużej 12 godzin).</p>
    <a class="btn block" id="sos-sms" href="${smsHref(S.kind, null)}">${ic('message-circle')} Nie ma internetu? Wyślij SMS z pozycją</a></div>`;
  let here = null;
  const show = (p) => {
    here = p; S.me = p;
    $('#sos-pos', b).innerHTML = `${ic('map-pin')}<span><b>${coordText(p)}</b><small>dokładność ok. ${p.accuracy} m, możesz podać te liczby przez telefon</small></span><button class="btn sm" type="button" id="sos-copy">Kopiuj</button>`;
    $('#sos-copy', b).addEventListener('click', async () => { try { await navigator.clipboard.writeText(coordText(p)); toast('Pozycja skopiowana'); } catch { toast('Nie udało się skopiować', true); } });
    $('#sos-sms', b).href = smsHref(S.kind, p);
  };
  const fail = (e) => { if (!here) $('#sos-pos', b).innerHTML = `${ic('triangle-alert')}<span><b>Nie mam Twojej pozycji</b><small>${e?.code === 1 ? 'Zezwól na lokalizację w telefonie' : 'Wyjdź na otwartą przestrzeń'} albo opisz niżej, gdzie jesteś.</small></span>`; };
  if (navigator.geolocation) S.formWatch = navigator.geolocation.watchPosition((p) => { const q = pos(p); if (!here || q.accuracy <= here.accuracy * 1.5) show(q); }, fail, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  else fail();
  $('#sos-x', b).addEventListener('click', closeBox);
  $$('.sos-kinds button', b).forEach((x) => x.addEventListener('click', () => {
    S.kind = x.dataset.k;
    $$('.sos-kinds button', b).forEach((y) => { y.classList.toggle('on', y === x); y.setAttribute('aria-checked', y === x); });
    $('#sos-sms', b).href = smsHref(S.kind, here);
  }));
  $('#sos-send', b).addEventListener('click', async (e) => {
    const note = $('#sos-note', b).value.trim(), tel = $('#sos-phone', b).value.trim();
    if (!here && !note) { $('#sos-note', b).focus(); return toast('Nie mam pozycji, więc opisz, gdzie jesteś', true, 5000); }
    if (tel && !/^[0-9+ ]{5,20}$/.test(tel)) { $('#sos-phone', b).focus(); return toast('Numer może mieć tylko cyfry, spacje i +', true); }
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Wysyłam…';
    try {
      const { error } = await sb.from('sos').insert({ kind: S.kind, note: note || null, phone: tel || null, ...(here ? { ...here, pos_at: new Date().toISOString() } : {}) });
      if (error && error.code !== '23505') throw error; // 23505: moje SOS już trwa
      try { localStorage.setItem('nm_phone', tel); } catch { /* brak */ }
      S.sent = Date.now(); S.sentPos = here;
      await load();
      openSos(); toast('SOS wysłane do ekipy', false, 5000);
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Wyślij SOS do ekipy';
      toast(noTable(err) ? 'SOS nie jest jeszcze włączone: admin musi uruchomić w Supabase plik 012. Wyślij SMS albo zadzwoń.' : `Nie wysłano: ${errMsg(err)}. Wyślij SMS albo zadzwoń.`, true, 9000);
    }
  });
}

export async function openSos() {
  if (!S.list.length) await load();
  if (!S.list.length) return toast('Nikt teraz nie potrzebuje pomocy');
  const b = openBox('list');
  b.innerHTML = `<header class="sos-head over"><h2>SOS</h2><button class="icon-btn" type="button" id="sos-x" aria-label="Zamknij">${ic('x')}</button></header><div id="sos-map"></div><div id="sos-cards"></div>`;
  $('#sos-x', b).addEventListener('click', closeBox);
  S.map = createMap($('#sos-map', b));
  renderList(true);
  if (!S.me) navigator.geolocation?.getCurrentPosition((p) => { S.me = pos(p); bar(); if (S.box === b) renderList(true); }, () => {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}

function renderList(fit) {
  const b = S.box, my = uid();
  // znaczniki
  const pts = S.list.filter(hasPos);
  Object.keys(S.marks).forEach((id) => { if (id !== 'me' && !pts.some((s) => s.id === id)) { S.marks[id].remove(); delete S.marks[id]; } });
  pts.forEach((s) => {
    if (S.marks[s.id]) S.marks[s.id].setLatLng([s.lat, s.lon]);
    else { S.marks[s.id] = L.marker([s.lat, s.lon], { zIndexOffset: 900, icon: L.divIcon({ className: 'sos-mark', iconSize: null, html: `<i></i>${avatarHtml(nameOf(s), s.user_id, s.profile?.avatar, 44)}<span>${esc(nameOf(s))}</span>` }) }).addTo(S.map); fit = true; }
  });
  const others = S.list.some((s) => s.user_id !== my);
  if (S.me && others && !mine()) { if (S.marks.me) S.marks.me.setLatLng([S.me.lat, S.me.lon]); else S.marks.me = L.circleMarker([S.me.lat, S.me.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#4FC3F7', fillOpacity: 1 }).addTo(S.map); }
  // karty
  const box = $('#sos-cards', b), top = box.scrollTop;
  box.innerHTML = [...S.list].sort((x, y) => (y.user_id === my) - (x.user_id === my)).map((s) => {
    const me = s.user_id === my, d = distTo(s), going = s.helpers.some((h) => h.user_id === my), tel = s.phone?.replace(/ /g, '');
    return `<article class="sos-card" data-id="${s.id}"><div class="sos-who">${avatarHtml(nameOf(s), s.user_id, s.profile?.avatar, 48)}<div><b>${me ? 'Twoje SOS' : esc(nameOf(s))}</b><small>${esc([kindOf(s).label, ago(s.created_at), !me && s.profile?.bike].filter(Boolean).join(' · '))}</small></div>${!me && d != null ? `<strong>${fmtKm(d)}</strong>` : ''}</div>
      ${s.note ? `<p>${esc(s.note)}</p>` : ''}
      <small class="muted">${hasPos(s) ? `${coordText(s)}, pozycja ${ago(s.pos_at || s.created_at)}` : 'Pozycja nieznana'}</small>
      <div class="sos-help">${s.helpers.length ? s.helpers.map((h) => `<span class="person">${avatarHtml(h.profile?.display_name, h.user_id, h.profile?.avatar, 26)}<span>${h.user_id === my ? 'Jedziesz' : `${esc(h.profile?.display_name || '?')} jedzie`}${h.dist_m && h.user_id !== my ? ` z odległości ${fmtKm(h.dist_m)}` : ''}</span></span>`).join('') : `<span class="muted">${me ? 'Czekaj na potwierdzenie, że ktoś jedzie.' : 'Nikt jeszcze nie jedzie.'}</span>`}</div>
      ${me ? `${call112}<a class="btn block" href="${smsHref(s.kind, hasPos(s) ? s : null)}">${ic('message-circle')} Wyślij też SMS</a><button class="btn block big primary" type="button" data-act="done">${ic('circle-check')} Już w porządku, odwołaj SOS</button>`
        : `<button class="btn block big ${going ? '' : 'sos-send'}" type="button" data-act="${going ? 'cancel' : 'go'}">${going ? 'Jednak nie jadę' : 'Jadę pomóc'}</button>
        <div class="sos-acts">${hasPos(s) ? `<button class="btn nav-btn" type="button" data-act="nav">${ic('navigation')} Nawiguj</button><a class="btn" target="_blank" rel="noopener" href="${googleNavTo(s.lat, s.lon)}">${ic('map')} Google</a>` : ''}${tel ? `<a class="btn" href="tel:${esc(tel)}">${ic('phone')} Zadzwoń</a>` : ''}</div>`}</article>`;
  }).join('');
  box.scrollTop = top;
  // karty zmieniły wysokość mapy: dopasuj ją, zanim wyśrodkujesz
  S.map.invalidateSize({ animate: false });
  if (fit) {
    const all = Object.values(S.marks).map((m) => m.getLatLng());
    if (all.length > 1) S.map.fitBounds(L.latLngBounds(all), { padding: [60, 60], maxZoom: 15, animate: false }); else if (all.length) S.map.setView(all[0], 15, { animate: false });
  }
  $$('[data-act]', box).forEach((x) => x.addEventListener('click', () => act(x, S.list.find((s) => s.id === x.closest('.sos-card').dataset.id))));
}

async function act(btn, s) {
  if (!s) return;
  const a = btn.dataset.act;
  if (a === 'nav') {
    closeBox(); if ($('#nav')) stopNav();
    navigator.geolocation?.getCurrentPosition((p) => startNav({ input: [[p.coords.longitude, p.coords.latitude], [s.lon, s.lat]], radiuses: [200, 2000], prefs: { avoidHighways: false, avoidTolls: false }, title: `Pomoc: ${nameOf(s)}` }),
      () => toast('Zezwól na lokalizację, żeby nawigować', true), { enableHighAccuracy: true, timeout: 10000 });
    return;
  }
  if (a === 'done' && !btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = 'Stuknij jeszcze raz, żeby odwołać'; return; }
  btn.disabled = true;
  try {
    const d = distTo(s);
    const { error } = a === 'done' ? await sb.from('sos').update({ resolved_at: new Date().toISOString() }).eq('id', s.id)
      : a === 'go' ? await sb.from('sos_helpers').insert({ sos_id: s.id, dist_m: d == null ? null : Math.round(d) })
        : await sb.from('sos_helpers').delete().eq('sos_id', s.id).eq('user_id', uid());
    if (error && error.code !== '23505') throw error;
    if (a === 'done') { S.list = S.list.filter((x) => x.id !== s.id); toast('SOS odwołane. Dobrze, że już w porządku!'); }
    if (a === 'go') toast(`${nameOf(s)} wie, że jedziesz`);
    await load();
    if (a === 'done') changed(S.list);
  } catch (e) { btn.disabled = false; toast(errMsg(e), true, 5000); }
}

// ---------------- Dźwięk ----------------
let ac = null;
function alarm(times) {
  try { navigator.vibrate?.(Array.from({ length: times }, () => [400, 150]).flat()); } catch { /* brak */ }
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.();
    for (let k = 0; k < times; k++) [880, 660].forEach((f, j) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + 0.05 + k * 0.7 + j * 0.28;
      o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.linearRampToValueAtTime(0.0001, t + 0.26);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.28);
    });
  } catch { /* bez dźwięku */ }
}
