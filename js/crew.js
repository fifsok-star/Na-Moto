// Moja ekipa: znajomi, szukanie po ksywce i stały wspólny czat (niezależny od przejazdów)
import { $, $$, esc, toast, errMsg, modal, confirmBox, loading } from './ui.js';
import { ic } from './icons.js';
import { avatarHtml } from './avatars.js';
import { mascotSays } from './mascot.js';
import { showRider } from './stickers.js';
import { rankLine } from './ranks.js';
import { linkify, newRide } from './rides.js';
import { sb, myRoutes, routeShapes } from './supa.js';
import { traceSvg } from './trace.js';
import { fmtKm, fmtTime } from './geo.js';

const C = { plans: [], noPlans: false, ctx: null, list: [], last: {}, cur: null, open: null, names: {}, avatars: {}, missing: false, loaded: false, timer: null, shown: new Set(), day: '' };
const uid = () => C.ctx.user.id;
const missing = (e) => /schema cache|does not exist|PGRST20|42P01/i.test(`${e?.code || ''} ${e?.message || ''}`);
const seenKey = () => `nm_crewseen_${uid()}`;
const seen = () => { try { return JSON.parse(localStorage.getItem(seenKey()) || '{}'); } catch { return {}; } };
const markSeen = (id) => { const s = seen(); s[id] = new Date().toISOString(); try { localStorage.setItem(seenKey(), JSON.stringify(s)); } catch { /* brak */ } };
const meIn = (c) => c.members.find((m) => m.user_id === uid());
const joined = () => C.list.filter((c) => meIn(c)?.joined_at);
const invites = () => C.list.filter((c) => meIn(c) && !meIn(c).joined_at);
const unread = (c) => (C.last[c.id] || []).filter((m) => m.user_id !== uid() && m.created_at > (seen()[c.id] || meIn(c)?.joined_at || '')).length;
/** Osoby z moich ekip (do zapraszania na przejazd) */
export const crewIds = () => new Set(joined().flatMap((c) => c.members.map((m) => m.user_id)).filter((i) => i !== uid()));

/** Moje ekipy z innymi osobami: [{ id, name, ids }] (do zaproszenia całej ekipy naraz, także osób, które jeszcze nie przyjęły zaproszenia do ekipy) */
export const myCrews = () => joined().map((c) => ({ id: c.id, name: c.name, ids: c.members.map((m) => m.user_id).filter((i) => i !== uid()) })).filter((c) => c.ids.length);
/** Czeka na pierwsze wczytanie ekip (np. po wejściu prosto z powiadomienia) */
export async function crewReady() { for (let i = 0; i < 25 && !C.loaded; i++) await new Promise((r) => setTimeout(r, 150)); }
export const hasCrew = () => joined().length > 0 && !C.noPlans;

export function initCrew(ctx) {
  C.ctx = ctx;
  let t; const soon = () => { clearTimeout(t); t = setTimeout(load, 250); };
  sb.channel('crew-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crew_members' }, soon)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'crew_messages' }, soon)
    .subscribe();
  // osobny kanał: gdyby plik 015 nie był uruchomiony, czat dalej działa na żywo
  sb.channel('crew-plans-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crew_plans' }, soon)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crew_plan_votes' }, soon)
    .subscribe();
  load();
  setInterval(load, 45000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
  $('#cc-close').addEventListener('click', () => closeCrewChat());
  $('#cc-form').addEventListener('submit', send);
  window.addEventListener('popstate', () => { if (!$('#crew-chat').hidden) closeCrewChat(true); });
}

async function load() {
  if (C.busy) { C.again = true; return; }
  C.busy = true;
  try {
    const { data, error } = await sb.from('crews')
      .select('id, name, owner, created_at, members:crew_members(user_id, joined_at, invited_by, created_at, profile:profiles!crew_members_user_id_fkey(display_name,avatar,bike,settings))').order('created_at');
    if (error) throw error;
    C.list = data; C.missing = false;
    data.forEach((c) => c.members.forEach((m) => { C.names[m.user_id] = m.profile?.display_name || '?'; C.avatars[m.user_id] = m.profile?.avatar || null; }));
    const ids = joined().map((c) => c.id), last = {};
    if (ids.length) {
      const r = await sb.from('crew_messages').select('id, crew_id, user_id, body, created_at').in('crew_id', ids).order('created_at', { ascending: false }).limit(200);
      if (r.error) throw r.error;
      r.data.forEach((m) => (last[m.crew_id] ||= []).push(m));
    }
    if (ids.length) {
      const r = await sb.from('crew_plans').select('id, crew_id, user_id, title, note, start_at, route_id, ride_id, created_at, route:routes(name, distance_m, duration_s, winkle, kind), votes:crew_plan_votes(user_id, vote)').in('crew_id', ids).order('created_at', { ascending: false }).limit(60);
      if (r.error && !missing(r.error)) throw r.error;
      C.noPlans = !!r.error; C.plans = r.data || [];
    } else C.plans = [];
    C.last = last; C.loaded = true;
    if (!joined().some((c) => c.id === C.cur)) C.cur = joined()[0]?.id || null;
    // wiadomości do otwartego czatu
    if (C.open) { if (!ids.includes(C.open)) closeCrewChat(); else { (last[C.open] || []).slice().reverse().forEach(append); if (document.visibilityState === 'visible') markSeen(C.open); } }
  } catch (e) { C.missing = missing(e); C.loaded = true; }
  C.busy = false;
  badge(); render();
  document.dispatchEvent(new Event('crewchange'));
  if (C.again) { C.again = false; load(); }
}

function badge() {
  const n = invites().length + joined().reduce((a, c) => a + unread(c), 0);
  ['#crew-tab-badge'].forEach((s) => { const b = $(s); if (b) { b.textContent = n > 99 ? '99+' : n; b.hidden = !n; } });
}

/** Pozycje do dzwonka: zaproszenia i ostatnia nieprzeczytana wiadomość */
export function crewFeed() {
  return [...invites().map((c) => { const by = meIn(c).invited_by; return { t: meIn(c).created_at, icon: ic('users'), who: C.names[by], id: by || c.id, av: C.avatars[by], text: `<b>${esc(C.names[by] || 'Ktoś')}</b> zaprasza Cię do ekipy <b>${esc(c.name)}</b>`, sub: '', go: { crew: c.id } }; }),
    ...joined().flatMap((c) => { const m = (C.last[c.id] || []).find((x) => x.user_id !== uid()); return m ? [{ t: m.created_at, icon: ic('message-circle'), who: C.names[m.user_id], id: m.user_id, av: C.avatars[m.user_id], text: `<b>${esc(C.names[m.user_id] || 'Ktoś')}</b> na czacie „${esc(c.name)}”`, sub: esc(m.body.slice(0, 90)), go: { crew: c.id, tab: 'chat' } }] : []; })];
}

// ---------------- Widok ----------------
export function showCrew(on) { C.visible = on; if (on) { if (!C.loaded) $('#crew-box').innerHTML = loading('Wczytuję ekipę…'); else render(); load(); } }
const person = (m, c) => `<button type="button" class="person ${m.joined_at ? 'conf' : 'wait'}" data-u="${esc(m.user_id)}">${avatarHtml(m.profile?.display_name, m.user_id, m.profile?.avatar, 34)}<span>${esc(m.profile?.display_name || '?')}${m.user_id === c.owner ? ' <span class="role">założyciel</span>' : ''}${m.joined_at ? (rankLine(m.profile?.settings) ? `<br><small class="rk-line">${esc(rankLine(m.profile.settings))}</small>` : '') : '<br><small class="muted">zaproszony</small>'}</span></button>`;

function render() {
  const box = $('#crew-box'); if (!C.visible || !box) return;
  if (C.missing) { box.innerHTML = `<div class="notice">${C.ctx.profile.is_admin ? 'Ekipa czeka na włączenie: uruchom w Supabase plik 014_moja_ekipa.sql.' : 'Ekipa będzie dostępna, gdy admin ją włączy.'}</div>`; return; }
  const inv = invites(), mine = joined(), c = mine.find((x) => x.id === C.cur) || mine[0];
  const msg = c && C.last[c.id]?.[0], n = c ? unread(c) : 0;
  box.innerHTML = `${inv.map((x) => `<article class="card crew-inv"><div>${ic('mail')} <b>${esc(C.names[meIn(x).invited_by] || 'Ktoś')}</b> zaprasza Cię do ekipy <b>${esc(x.name)}</b></div><div class="row"><button class="btn sm primary" data-yes="${x.id}">Dołączam</button><button class="btn sm" data-no="${x.id}">Nie, dzięki</button></div></article>`).join('')}
    ${mine.length > 1 ? `<div class="chips crew-pick">${mine.map((x) => `<button data-c="${x.id}" class="${x.id === c.id ? 'on' : ''}">${esc(x.name)}${unread(x) ? ` <i class="badge">${unread(x)}</i>` : ''}</button>`).join('')}</div>` : ''}
    ${c ? `<section class="card crew-card"><div class="crew-head"><h3>${esc(c.name)}</h3><button class="icon-btn" data-a="menu" aria-label="Ustawienia ekipy">${ic('settings-2')}</button></div>
      <button class="crew-chat-btn" data-a="chat"><span class="live-ic">${ic('message-circle')}</span><span class="cc-tx"><b>Czat ekipy</b><small>${msg ? `${msg.user_id === uid() ? 'Ty' : esc(C.names[msg.user_id] || '?')}: ${esc(msg.body.slice(0, 80))}` : 'Napisz pierwszą wiadomość'}</small></span>${n ? `<i class="badge">${n}</i>` : ic('chevron-right')}</button>
      <div class="people">${[...c.members].sort((a, b) => (b.user_id === c.owner) - (a.user_id === c.owner) || !!b.joined_at - !!a.joined_at).map((m) => person(m, c)).join('')}</div>
      <button class="btn block" data-a="add">${ic('plus')} Dodaj znajomego</button></section>${plansHtml(c)}`
      : `<div class="empty">${mascotSays('Zbierz swoją ekipę! Jeden czat na wszystkie wypady.', { mood: 'wink', cls: 'center' })}<p>Znajdź znajomych po ksywce i dodaj ich do ekipy.</p><button class="btn primary" data-a="add">${ic('search')} Znajdź znajomych</button></div>`}
    ${c ? `<button class="link center" data-a="new">Załóż kolejną ekipę</button>` : ''}`;
  $$('[data-yes]', box).forEach((b) => b.addEventListener('click', () => answer(b, b.dataset.yes, true)));
  $$('[data-no]', box).forEach((b) => b.addEventListener('click', () => answer(b, b.dataset.no, false)));
  $$('[data-c]', box).forEach((b) => b.addEventListener('click', () => { C.cur = b.dataset.c; render(); }));
  $$('[data-u]', box).forEach((b) => b.addEventListener('click', () => { const m = c.members.find((x) => x.user_id === b.dataset.u); showRider(m.user_id, m.profile || {}); }));
  if (c) bindPlans(box, c);
  $$('[data-a]', box).forEach((b) => b.addEventListener('click', () => ({ chat: () => openCrewChat(c.id), add: () => addFriends(c), plan: () => proposePlan(null, c.id), menu: () => menu(c), new: newCrew }[b.dataset.a]())));
}
const check = ({ data, error }) => { if (error) throw error; return data; };
async function tryIt(fn, ok) { try { await fn(); if (ok) toast(ok); } catch (e) { toast(missing(e) ? 'Ta część ekipy nie jest jeszcze włączona: admin musi uruchomić w Supabase pliki 014 i 015.' : errMsg(e), true, 5000); } await load(); }

const answer = (b, id, yes) => { b.disabled = true; return tryIt(async () => {
  check(yes ? await sb.from('crew_members').update({ joined_at: new Date().toISOString() }).eq('crew_id', id).eq('user_id', uid()) : await sb.from('crew_members').delete().eq('crew_id', id).eq('user_id', uid()));
  if (yes) C.cur = id;
}, yes ? 'Jesteś w ekipie!' : 'Zaproszenie odrzucone'); };
const create = async (name) => { const c = check(await sb.from('crews').insert({ name }).select('id').single()); C.cur = c.id; return c.id; };

async function askName(title, value) {
  let v = value;
  const r = await modal(`<h3>${title}</h3><label>Nazwa ekipy<input id="cr-n" maxlength="40" value="${esc(value)}"></label><div class="modal-actions"><button class="btn" data-result="">Anuluj</button><button class="btn primary" data-result="ok">Zapisz</button></div>`, { onOpen: (b) => $('#cr-n', b).addEventListener('input', (e) => { v = e.target.value; }) });
  return r === 'ok' && v.trim() ? v.trim() : null;
}
async function newCrew() { const n = await askName('Nowa ekipa', ''); if (n) tryIt(() => create(n), 'Ekipa założona, dodaj znajomych'); }

async function menu(c) {
  const own = c.owner === uid(), others = c.members.filter((m) => m.user_id !== uid());
  const r = await modal(`<h3>${esc(c.name)}</h3><div class="stack">${own ? `<button class="btn" data-result="name">${ic('pencil')} Zmień nazwę</button>
      ${others.length ? `<div class="vis-label">Usuń z ekipy</div>${others.map((m) => `<button class="btn" data-result="rm:${esc(m.user_id)}">${ic('x')} ${esc(m.profile?.display_name || '?')}</button>`).join('')}` : ''}
      <button class="btn danger-outline" data-result="del">${ic('trash-2')} Usuń całą ekipę</button>` : `<button class="btn danger-outline" data-result="leave">Opuść ekipę</button>`}<button class="btn ghost" data-result="">Zamknij</button></div>`);
  if (!r) return;
  if (r === 'name') { const n = await askName('Zmień nazwę', c.name); if (n) tryIt(async () => check(await sb.from('crews').update({ name: n }).eq('id', c.id)), 'Nazwa zmieniona'); return; }
  if (r === 'del') { if (await confirmBox(`Usunąć ekipę ${c.name}?`, 'Zniknie dla wszystkich razem z czatem. Tego nie da się cofnąć.', 'Usuń', true)) tryIt(async () => check(await sb.from('crews').delete().eq('id', c.id)), 'Ekipa usunięta'); return; }
  const id = r === 'leave' ? uid() : r.slice(3);
  if (await confirmBox(r === 'leave' ? `Opuścić ekipę ${c.name}?` : `Usunąć z ekipy: ${C.names[id]}?`, 'Dostęp do czatu zniknie. Można zaprosić ponownie.', r === 'leave' ? 'Opuść' : 'Usuń', true)) tryIt(async () => check(await sb.from('crew_members').delete().eq('crew_id', c.id).eq('user_id', id)), r === 'leave' ? 'Opuściłeś ekipę' : 'Usunięto z ekipy');
}

// ---------------- Propozycje wypadów ----------------
const VOTES = [['yes', 'Jadę', /*ic*/'check'], ['maybe', 'Może', /*ic*/'circle-help'], ['no', 'Nie tym razem', /*ic*/'x']];
const whenTxt = (t) => new Date(t).toLocaleString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const livePlans = (c) => C.plans.filter((p) => p.crew_id === c.id && (p.start_at ? new Date(p.start_at) > Date.now() - 12 * 3600e3 : new Date(p.created_at) > Date.now() - 60 * 864e5));

function plansHtml(c) {
  if (C.noPlans) return C.ctx.profile.is_admin ? '<div class="notice" style="margin-top:12px">Propozycje wypadów czekają na włączenie: uruchom w Supabase plik 015_propozycje_ekipy.sql.</div>' : '';
  const here = new Set(c.members.filter((m) => m.joined_at).map((m) => m.user_id));
  const card = (p) => {
    const votes = p.votes.filter((v) => here.has(v.user_id)), mine = votes.find((v) => v.user_id === uid())?.vote, yes = votes.filter((v) => v.vote === 'yes');
    return `<article class="card plan-card" data-plan="${p.id}">
      <div class="plan-top">${p.route ? `<button type="button" class="plan-trace" data-p="route" data-rid="${p.route_id}" aria-label="Pokaż trasę na mapie"></button>` : ''}<div class="plan-tx"><h3>${esc(p.title)}</h3>
        <div class="plan-when">${ic('calendar')} ${p.start_at ? esc(whenTxt(p.start_at)) : 'Termin do ustalenia'}</div>
        <small class="muted">${p.route ? `${fmtKm(p.route.distance_m)}, ${fmtTime(p.route.duration_s)}` : 'Trasa do ustalenia'} · ${p.user_id === uid() ? 'Twoja propozycja' : `proponuje ${esc(C.names[p.user_id] || 'ktoś z ekipy')}`}</small></div>
        ${p.user_id === uid() || c.owner === uid() ? `<button type="button" class="icon-btn" data-p="del" aria-label="Usuń propozycję">${ic('trash-2')}</button>` : ''}</div>
      ${p.note ? `<p class="plan-note">${linkify(esc(p.note))}</p>` : ''}
      ${p.ride_id ? '' : `<div class="plan-votes" role="group" aria-label="Czy jedziesz?">${VOTES.map(([k, l, i]) => { const n = votes.filter((v) => v.vote === k).length; return `<button type="button" data-v="${k}" class="${k} ${mine === k ? 'on' : ''}" aria-pressed="${mine === k}">${ic(i)}<span>${l}</span>${n ? `<b>${n}</b>` : ''}</button>`; }).join('')}</div>`}
      ${yes.length && !p.ride_id ? `<div class="plan-who"><span class="plan-av">${yes.slice(0, 6).map((v) => avatarHtml(C.names[v.user_id], v.user_id, C.avatars[v.user_id], 28)).join('')}</span><small>${esc(yes.map((v) => (v.user_id === uid() ? 'Ty' : C.names[v.user_id])).join(', '))}</small></div>` : ''}
      ${p.ride_id ? `<button type="button" class="btn block primary" data-p="open">${ic('motorbike')} Zobacz przejazd</button>`
        : `<button type="button" class="btn block primary" data-p="ride">${ic('motorbike')} Utwórz przejazd dla ekipy</button>`}</article>`;
  };
  const list = livePlans(c).sort((a, b) => !!a.ride_id - !!b.ride_id);
  return `<div class="section-title plan-title"><span>Propozycje wypadów</span></div>
    ${list.map(card).join('') || '<p class="muted small">Rzuć pomysł na trasę albo termin. Ekipa zaznaczy, kto jedzie, a potem jednym kliknięciem zrobicie z tego przejazd.</p>'}
    <button type="button" class="btn block ${list.length ? '' : 'primary'}" data-a="plan">${ic('plus')} Zaproponuj wypad</button>`;
}

function bindPlans(box, c) {
  const traces = $$('[data-rid]', box);
  if (traces.length) routeShapes(traces.map((t) => t.dataset.rid)).then((m) => traces.forEach((t) => { const g = m.get(t.dataset.rid); if (g) t.innerHTML = traceSvg(g, { w: 84, h: 84, pad: 10 }); })).catch(() => {});
  $$('[data-plan]', box).forEach((el) => {
    const p = C.plans.find((x) => x.id === el.dataset.plan);
    $$('[data-v]', el).forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.v, old = p.votes.find((x) => x.user_id === uid());
      if (old?.vote === v) return;
      if (old) old.vote = v; else p.votes.push({ user_id: uid(), vote: v });
      render();
      tryIt(async () => check(await sb.from('crew_plan_votes').upsert({ plan_id: p.id, user_id: uid(), vote: v }, { onConflict: 'plan_id,user_id' })));
    }));
    $$('[data-p]', el).forEach((b) => b.addEventListener('click', () => ({
      route: () => C.ctx.showRoute(p.route_id),
      open: () => C.ctx.openRide(p.ride_id),
      ride: async () => { C.ctx.rideFromPlan(p); if (!p.route_id && !(await newRide())) C.ctx.rideFromPlan(null); },
      del: async () => { if (await confirmBox(`Usunąć propozycję „${p.title}”?`, p.ride_id ? 'Utworzony przejazd zostanie.' : 'Zniknie razem z głosami ekipy.', 'Usuń', true)) tryIt(async () => check(await sb.from('crew_plans').delete().eq('id', p.id)), 'Propozycja usunięta'); },
    }[b.dataset.p]())));
  });
}

/** Nowa propozycja; route = zapisana trasa z planera (opcjonalnie) */
export async function proposePlan(route, crewId) {
  const crews = joined(); if (!crews.length) return;
  let routes = route ? [route] : [];
  if (!route) { try { routes = await myRoutes(uid()); } catch { /* lista tras opcjonalna */ } }
  let f = null;
  const res = await modal(`<h3>${ic('sparkles')} Zaproponuj wypad</h3><form class="stack" id="plan-form">
      ${crews.length > 1 ? `<label>Ekipa<select name="crew">${crews.map((c) => `<option value="${c.id}" ${c.id === (crewId || C.cur) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
      <label>Dokąd lub co robimy?<input name="title" maxlength="120" required placeholder="np. Kawa w Zakopanem" value="${esc(route?.name || '')}"></label>
      <label>Trasa<select name="route">${route ? '' : '<option value="">Ustalimy później</option>'}${routes.map((r) => `<option value="${r.id}" data-n="${esc(r.name)}">${esc(r.name)} (${fmtKm(r.distance_m)})</option>`).join('')}</select></label>
      ${route || routes.length ? '' : '<p class="small muted" style="margin:-6px 0 0">Nie masz jeszcze zapisanych tras. Zrobisz je w „Planuj”.</p>'}
      <label>Kiedy? (może zostać puste)<input type="datetime-local" name="when"></label>
      <label>Notatka (opcjonalnie)<textarea name="note" maxlength="500" placeholder="np. Wyjazd rano, obiad po drodze"></textarea></label>
    </form><div class="modal-actions"><button class="btn" data-result="">Anuluj</button><button class="btn primary" type="button" id="plan-ok">Zaproponuj</button></div>`, { onOpen: (b, close) => {
    const form = $('#plan-form', b);
    form.elements.route.addEventListener('change', (e) => { const n = e.target.selectedOptions[0]?.dataset.n; if (n && !form.elements.title.value.trim()) form.elements.title.value = n; });
    const ok = () => { if (!form.elements.title.value.trim()) form.elements.title.value = ''; if (!form.reportValidity()) return; f = new FormData(form); close('ok'); };
    $('#plan-ok', b).addEventListener('click', ok); form.addEventListener('submit', (e) => { e.preventDefault(); ok(); });
  } });
  if (res !== 'ok' || !f) return;
  const crew = f.get('crew') || (crews.length === 1 ? crews[0].id : crewId || C.cur);
  await tryIt(async () => {
    check(await sb.from('crew_plans').insert({ crew_id: crew, title: f.get('title').trim(), note: f.get('note').trim() || null, start_at: f.get('when') ? new Date(f.get('when')).toISOString() : null, route_id: f.get('route') || null }));
    C.cur = crew; C.ctx.goView('crew');
  }, 'Propozycja wysłana do ekipy');
}
/** Po utworzeniu przejazdu z propozycji */
export async function linkPlan(planId, rideId) {
  check(await sb.from('crew_plans').update({ ride_id: rideId }).eq('id', planId)); load();
}

// ---------------- Szukanie po ksywce ----------------
async function addFriends(crew) {
  let crewId = crew?.id || null, token = 0;
  const state = new Map((crew?.members || []).map((m) => [m.user_id, m.joined_at ? 'w ekipie' : 'zaproszony']));
  await modal(`<h3>${ic('search')} Znajdź znajomego</h3><input id="fr-q" type="search" placeholder="Wpisz ksywkę" autocomplete="off" autocapitalize="off" maxlength="40" aria-label="Ksywka">
    <div class="inv-list" id="fr-list">${loading('Szukam…')}</div><div class="modal-actions"><button class="btn primary" data-result="ok">Gotowe</button></div>`, {
    onOpen: (b) => {
      const list = $('#fr-list', b), input = $('#fr-q', b); let timer;
      const find = async () => {
        const t = ++token, q = input.value.trim().replace(/[\\%_]/g, '\\$&');
        try {
          let rq = sb.from('profiles').select('id, display_name, bike, avatar').eq('status', 'approved').neq('id', uid());
          if (q) rq = rq.ilike('display_name', `%${q}%`);
          const users = check(await rq.order('display_name').limit(30));
          if (t !== token) return;
          list.innerHTML = users.map((u) => `<div class="fr-user">${avatarHtml(u.display_name, u.id, u.avatar, 38)}<span><b>${esc(u.display_name)}</b>${u.bike ? `<small>${esc(u.bike)}</small>` : ''}</span>${state.has(u.id) ? `<span class="tag">${state.get(u.id)}</span>` : `<button type="button" class="btn sm primary" data-add="${u.id}">Dodaj</button>`}</div>`).join('') || `<p class="muted small">Nikogo nie znalazłem. Sprawdź pisownię albo poproś znajomego, żeby założył konto w Na Moto.</p>`;
        } catch (e) { if (t === token) list.innerHTML = `<div class="notice small">${esc(errMsg(e))}</div>`; }
      };
      input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 250); });
      list.addEventListener('click', async (e) => {
        const x = e.target.closest('[data-add]'); if (!x || x.disabled) return;
        const id = x.dataset.add;
        $$('[data-add]', list).forEach((y) => { y.disabled = true; });
        try {
          if (!crewId) crewId = await create('Moja ekipa');
          const { error } = await sb.from('crew_members').insert({ crew_id: crewId, user_id: id });
          if (error && error.code !== '23505') throw error;
          state.set(id, 'zaproszony'); x.outerHTML = '<span class="tag">zaproszony</span>';
        } catch (err) { toast(missing(err) ? 'Ekipa nie jest jeszcze włączona: admin musi uruchomić w Supabase plik 014.' : errMsg(err), true, 5000); }
        $$('[data-add]', list).forEach((y) => { y.disabled = false; });
      });
      find();
    } });
  load();
}

// ---------------- Czat ----------------
export async function openCrew(id, tab) {
  C.ctx.goView('crew');
  if (!C.list.some((c) => c.id === id)) await load();
  if (joined().some((c) => c.id === id)) { C.cur = id; render(); if (tab === 'chat') openCrewChat(id); }
}
function openCrewChat(id) {
  const c = joined().find((x) => x.id === id); if (!c) return;
  C.open = id; C.shown = new Set(); C.day = '';
  $('#cc-title').textContent = c.name;
  $('#cc-msgs').innerHTML = '';
  $('#crew-chat').hidden = false; history.pushState({ crew: id }, '');
  const l = (C.last[id] || []).slice().reverse();
  if (l.length) l.forEach(append); else $('#cc-msgs').innerHTML = `<div class="empty" id="cc-empty">${mascotSays('Cisza w eterze… Napisz pierwszy!', { mood: 'wink', cls: 'center' })}</div>`;
  scroll(); markSeen(id); badge();
}
export function closeCrewChat(fromPop) {
  if ($('#crew-chat').hidden) return;
  $('#crew-chat').hidden = true;
  if (C.open) markSeen(C.open);
  C.open = null; badge(); render();
  if (!fromPop && history.state?.crew) history.back();
}
const scroll = () => { const b = $('#cc-msgs'); b.scrollTop = b.scrollHeight; };
function append(m) {
  if (C.shown.has(m.id)) return; C.shown.add(m.id);
  $('#cc-empty')?.remove();
  const box = $('#cc-msgs'), d = new Date(m.created_at), me = m.user_id === uid(), near = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  const day = d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  box.insertAdjacentHTML('beforeend', `${day !== C.day ? `<div class="day-sep">${esc(day)}</div>` : ''}<div class="msg-row ${me ? 'mine' : ''}">${me ? '' : avatarHtml(C.names[m.user_id], m.user_id, C.avatars[m.user_id], 28)}<div class="msg ${me ? 'mine' : ''}"><div class="who">${me ? 'Ty' : esc(C.names[m.user_id] || 'Był w ekipie')}<span class="when">${d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}</span></div><p>${linkify(esc(m.body))}</p></div></div>`);
  C.day = day; if (near || me) scroll();
}
async function send(e) {
  e.preventDefault();
  const i = $('#cc-form input'), body = i.value.trim(); if (!body || !C.open) return;
  i.value = '';
  const { error } = await sb.from('crew_messages').insert({ crew_id: C.open, body });
  if (error) { i.value = body; toast(errMsg(error), true); } else load();
}
