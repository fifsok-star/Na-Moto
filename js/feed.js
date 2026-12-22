// Dzwonek: aktywność, czaty i przejazdy + animacja motocykla przy nowym przejeździe
import { ic } from './icons.js';
import { $, $$, esc, toast, errMsg, fmtDate, loading } from './ui.js';
import { avatarHtml } from './avatars.js';
import { mascotSvg, mascotSays } from './mascot.js';
import { bikeSvg } from './bikes.js';
import { fmtKm, fmtTime } from './geo.js';
import { garageAlerts } from './garage.js';
import { crewFeed } from './crew.js';
import * as api from './supa.js';

const F = { ctx: null, items: [], chats: [], rides: [], open: false, tab: 'feed', timer: null, refreshing: false };

// ---------- pamięć „przeczytane” (na urządzeniu) ----------
const key = (k) => `nm_${k}_${F.ctx.user.id}`;
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(key(k))) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(key(k), JSON.stringify(v)); } catch { /* brak */ } };

export function markChatSeen(rideId) {
  if (!F.ctx) return;
  const seen = lsGet('chatseen', {});
  seen[rideId] = new Date().toISOString();
  lsSet('chatseen', seen);
  renderBadge();
  if (F.open && F.tab === 'chats') renderPanel();
}

function ago(t) {
  const s = (Date.now() - new Date(t)) / 1000;
  if (s < 60) return 'przed chwilą';
  if (s < 3600) return `${Math.floor(s / 60)} min temu`;
  if (s < 86400) return `${Math.floor(s / 3600)} h temu`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d temu`;
  return fmtDate(t, { day: 'numeric', month: 'short' });
}

// ---------- start ----------
export function initFeed(ctx) {
  F.ctx = ctx;
  // dzwonki w nagłówkach (każdy widok ma swój)
  $$('.bell-slot').forEach((slot) => {
    slot.innerHTML = `<button class="bell" type="button" aria-label="Powiadomienia">${ic('bell')}<i class="badge" hidden></i></button>`;
    $('.bell', slot).addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
  });
  $('#feed-close').addEventListener('click', () => toggle(false));
  $('#feed-readall').addEventListener('click', readAll);
  $$('#feed-tabs button').forEach((b) => b.addEventListener('click', () => { F.tab = b.dataset.tab; renderPanel(); }));
  document.addEventListener('click', (e) => { if (F.open && !e.target.closest('#feed-panel')) toggle(false); });

  // pierwsza wizyta: nie odtwarzaj starych przejazdów jako „nowych”
  if (!lsGet('ridesanim', null)) lsSet('ridesanim', new Date().toISOString());
  if (!lsGet('feedseen', null)) lsSet('feedseen', new Date(Date.now() - 3 * 86400e3).toISOString());

  refresh();
  F.timer = setInterval(refresh, 45000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
  document.addEventListener('crewchange', () => { clearTimeout(F.ct); F.ct = setTimeout(refresh, 400); });
  let t;
  const soon = () => { clearTimeout(t); t = setTimeout(refresh, 800); };
  api.sb.channel('feed-live')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, soon)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ride_participants' }, soon)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ride_invites' }, soon)
    .subscribe();
}

export async function refresh() {
  if (F.refreshing || !F.ctx) return;
  F.refreshing = true;
  const uid = F.ctx.user.id;
  try {
    const [rides, mine] = await Promise.all([api.listRides(), api.myRidesFull(uid)]);
    F.rides = rides;
    const myIds = mine.map((r) => r.id);
    const orgIds = mine.filter((r) => r.organizer === uid).map((r) => r.id);
    const [msgs, joins, pending, invites, props] = await Promise.all([
      api.recentMessages(myIds),
      api.recentJoins(orgIds),
      F.ctx.profile.is_admin ? api.listUsers().then((u) => u.filter((x) => x.status === 'pending')) : [],
      api.myInvites(uid).catch(() => []),
      api.pendingProposals(orgIds).catch(() => []),
    ]);
    const title = Object.fromEntries([...rides, ...mine].map((r) => [r.id, r.title]));
    const items = [];
    const since = Date.now() - 21 * 86400e3;
    rides.filter((r) => r.organizer !== uid && new Date(r.created_at) > since).forEach((r) => items.push({
      t: r.created_at, icon: ic('motorbike'), who: r.organizer_profile?.display_name, id: r.organizer, av: r.organizer_profile?.avatar,
      text: `<b>${esc(r.organizer_profile?.display_name || 'Ktoś')}</b> zaprasza na <b>${esc(r.title)}</b>`,
      sub: `${fmtDate(r.depart_at)} · ${esc(r.meet_name)}`, go: { ride: r.id },
    }));
    msgs.filter((m) => m.user_id !== uid).forEach((m) => items.push({
      t: m.created_at, icon: ic('message-circle'), who: m.profile?.display_name, id: m.user_id, av: m.profile?.avatar,
      text: `<b>${esc(m.profile?.display_name || 'Ktoś')}</b> w „${esc(title[m.ride_id] || 'przejazd')}”`,
      sub: esc(m.body.slice(0, 90)), go: { ride: m.ride_id, tab: 'chat' },
    }));
    joins.filter((j) => j.user_id !== uid).forEach((j) => items.push({
      t: j.joined_at, icon: ic('users'), who: j.profile?.display_name, id: j.user_id, av: j.profile?.avatar,
      text: `<b>${esc(j.profile?.display_name || 'Ktoś')}</b> dołącza do „${esc(title[j.ride_id] || 'przejazd')}”`,
      sub: '', go: { ride: j.ride_id },
    }));
    invites.filter((i) => i.ride && !myIds.includes(i.ride_id)).forEach((i) => items.push({
      t: i.created_at, icon: ic('mail'), who: i.inviter?.display_name, id: i.invited_by, av: i.inviter?.avatar,
      text: `<b>${esc(i.inviter?.display_name || 'Ktoś')}</b> zaprasza Cię na <b>${esc(i.ride.title)}</b>`,
      sub: `${fmtDate(i.ride.depart_at)} · ${esc(i.ride.meet_name)}`, go: { ride: i.ride_id },
    }));
    props.filter((p) => p.author !== uid).forEach((p) => items.push({
      t: p.created_at, icon: ic('square-pen'), who: p.profile?.display_name, id: p.author, av: p.profile?.avatar,
      text: `<b>${esc(p.profile?.display_name || 'Ktoś')}</b> proponuje zmianę trasy w „${esc(title[p.ride_id] || 'przejazd')}”`,
      sub: p.note ? esc(p.note.slice(0, 90)) : 'Zobacz i zaakceptuj albo odrzuć', go: { ride: p.ride_id },
    }));
    const now = Date.now();
    mine.filter((r) => r.organizer !== uid && r.confirmed_at === null && new Date(r.depart_at) > now && new Date(r.depart_at) - now < 30 * 3600e3)
      .forEach((r) => items.push({
        t: new Date(new Date(r.depart_at) - 24 * 3600e3).toISOString(), icon: '⏰', who: '⏰', id: r.id, av: null,
        text: `<b>${esc(r.title)}</b> – potwierdź, czy jedziesz`, sub: `${fmtDate(r.depart_at)} · ${esc(r.meet_name || '')}`, go: { ride: r.id, confirm: true },
      }));
    pending.forEach((p) => items.push({
      t: p.created_at, icon: ic('shield-check'), who: p.display_name, id: p.id, av: p.avatar,
      text: `<b>${esc(p.display_name)}</b> czeka na zatwierdzenie konta`, sub: p.bike ? esc(p.bike) : '', go: { admin: true },
    }));
    items.push(...garageAlerts());
    items.push(...crewFeed());
    items.sort((a, b) => new Date(b.t) - new Date(a.t));
    F.items = items.slice(0, 60);

    // czaty: moje przejazdy z ostatnią wiadomością
    const last = {};
    msgs.forEach((m) => { if (!last[m.ride_id]) last[m.ride_id] = m; });
    F.chats = mine.map((r) => ({ ...r, last: last[r.id] }))
      .sort((a, b) => new Date(b.last?.created_at || b.created_at) - new Date(a.last?.created_at || a.created_at));

    renderBadge();
    if (F.open) renderPanel();
    checkNewRide(rides);
    // raz na sesję zapytaj o potwierdzenie przejazdów w ciągu 24 h
    const due = mine.find((r) => r.organizer !== uid && r.confirmed_at === null && new Date(r.depart_at) > Date.now() && new Date(r.depart_at) - Date.now() < 24 * 3600e3);
    if (due && !sessionStorage.getItem('nm_asked_' + due.id) && !$('#ride-intro') && $('#modal').hidden) {
      sessionStorage.setItem('nm_asked_' + due.id, '1');
      F.ctx.askConfirm(due.id);
    }
  } catch (e) {
    if (F.open) $('#feed-body').innerHTML = `<div class="notice">${esc(errMsg(e))}</div>`;
  } finally { F.refreshing = false; }
}

function unreadChats() {
  const seen = lsGet('chatseen', {});
  return F.chats.filter((c) => c.last && c.last.user_id !== F.ctx.user.id && (!seen[c.id] || c.last.created_at > seen[c.id]));
}

function unreadCount() {
  const seen = lsGet('feedseen', '');
  return F.items.filter((i) => i.t > seen).length;
}

function renderBadge() {
  const n = unreadCount();
  $$('.bell .badge').forEach((b) => { b.textContent = n > 99 ? '99+' : n; b.hidden = !n; });
  $$('.bell').forEach((b) => b.classList.toggle('ring', n > 0));
  const c = unreadChats().length;
  const cb = $('#feed-tabs [data-tab="chats"] .badge');
  if (cb) { cb.textContent = c; cb.hidden = !c; }
  try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()); } catch { /* brak */ }
}

function toggle(force) {
  F.open = force ?? !F.open;
  $('#feed-panel').hidden = !F.open;
  if (F.open) { renderPanel(); refresh(); }
  else readAll(true);
}

function readAll(silent) {
  lsSet('feedseen', new Date().toISOString());
  renderBadge();
  if (F.open && silent !== true) renderPanel();
}

function renderPanel() {
  $$('#feed-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === F.tab));
  const body = $('#feed-body');
  const uid = F.ctx.user.id;
  if (F.tab === 'feed') {
    const seen = lsGet('feedseen', '');
    body.innerHTML = F.items.length ? F.items.map((i, k) => `
      <button class="feed-item ${i.t > seen ? 'new' : ''}" data-k="${k}">
        <span class="fi-av">${avatarHtml(i.who, i.id, i.av, 38)}<span class="fi-ic">${i.icon}</span></span>
        <span class="fi-tx">${i.text}${i.sub ? `<small>${i.sub}</small>` : ''}<em>${ago(i.t)}</em></span>
      </button>`).join('') : `<div class="empty">${mascotSays('Na razie cisza na trasie…', { mood: 'sleep', cls: 'center' })}</div>`;
    $$('.feed-item', body).forEach((b) => b.addEventListener('click', () => go(F.items[+b.dataset.k].go)));
  } else if (F.tab === 'chats') {
    const unread = new Set(unreadChats().map((c) => c.id));
    body.innerHTML = F.chats.length ? F.chats.map((c) => `
      <button class="feed-item ${unread.has(c.id) ? 'new' : ''}" data-ride="${c.id}">
        <span class="fi-av"><span class="chat-ic">${ic('message-circle')}</span></span>
        <span class="fi-tx"><b>${esc(c.title)}</b>
          <small>${c.last ? `${c.last.user_id === uid ? 'Ty' : esc(c.last.profile?.display_name || '')}: ${esc(c.last.body.slice(0, 70))}` : 'Brak wiadomości'}</small>
          <em>${c.last ? ago(c.last.created_at) : fmtDate(c.depart_at)}</em></span>
        ${unread.has(c.id) ? '<i class="dot"></i>' : ''}
      </button>`).join('') : `<div class="empty">${mascotSays('Czaty pojawią się, gdy dołączysz do przejazdu.', { mood: 'wink', cls: 'center' })}</div>`;
    $$('.feed-item', body).forEach((b) => b.addEventListener('click', () => go({ ride: b.dataset.ride, tab: 'chat' })));
  } else {
    body.innerHTML = F.rides.length ? F.rides.map((r) => {
      const n = r.ride_participants?.length || 0;
      const member = r.ride_participants?.some((p) => p.user_id === uid);
      const full = r.max_riders && n >= r.max_riders;
      return `<div class="feed-item ride" data-ride="${r.id}">
        <span class="fi-av"><span class="date-mini"><b>${new Date(r.depart_at).getDate()}</b>${new Date(r.depart_at).toLocaleString('pl-PL', { month: 'short' })}</span></span>
        <span class="fi-tx"><b>${esc(r.title)}</b>
          <small>${fmtDate(r.depart_at, { weekday: 'short', hour: '2-digit', minute: '2-digit' })} · ${esc(r.meet_name)}</small>
          <em>${r.route ? `${fmtKm(r.route.distance_m)} · ${fmtTime(r.route.duration_s)} · ` : ''}${ic('users')} ${n}${r.max_riders ? '/' + r.max_riders : ''}</em></span>
        ${r.visibility === 'link' ? `<span title="prywatny">${ic('lock')}</span>` : ''}${member ? '<span class="tag">jedziesz</span>' : full ? '<span class="tag full">pełny</span>' : `<button class="btn sm primary" data-join="${r.id}">Dołącz</button>`}
      </div>`;
    }).join('') : `<div class="empty">${mascotSays('Brak zaplanowanych przejazdów – może Ty coś zorganizujesz?', { mood: 'happy', cls: 'center' })}</div>`;
    $$('.feed-item', body).forEach((b) => b.addEventListener('click', async (e) => {
      const j = e.target.closest('[data-join]');
      if (j) { e.stopPropagation(); return join(j.dataset.join); }
      go({ ride: b.dataset.ride });
    }));
  }
}

function go(target) {
  toggle(false);
  if (target.garage) F.ctx.openGarage(target.garage);
  else if (target.admin) F.ctx.goView('admin');
  else if (target.crew) F.ctx.openCrew(target.crew, target.tab);
  else if (target.ride) { F.ctx.openRide(target.ride, target.tab || 'info'); if (target.confirm) setTimeout(() => F.ctx.askConfirm(target.ride), 600); }
}

async function join(rideId) {
  try {
    await api.joinRide(rideId, F.ctx.user.id);
    toast('Jedziesz! 🏍️ Czat przejazdu jest już dostępny.');
    toggle(false);
    F.ctx.openRide(rideId, 'chat');
    refresh();
  } catch (e) { toast(errMsg(e), true); }
}

// ---------- animacja nowego przejazdu ----------
function checkNewRide(rides) {
  const seen = lsGet('ridesanim', new Date().toISOString());
  const uid = F.ctx.user.id;
  const fresh = rides.filter((r) => r.organizer !== uid && r.visibility !== 'link' && r.created_at > seen && !r.ride_participants?.some((p) => p.user_id === uid));
  if (!fresh.length || document.visibilityState !== 'visible' || $('#ride-intro')) return;
  lsSet('ridesanim', rides.reduce((m, r) => (r.created_at > m ? r.created_at : m), seen));
  const r = fresh.sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
  showRideIntro(r, fresh.length - 1);
}

export function showRideIntro(r, more = 0) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ov = document.createElement('div');
  ov.id = 'ride-intro';
  ov.className = reduce ? 'reduced' : '';
  const road = 'M -40 210 C 40 210 60 120 130 120 S 210 230 270 180 S 330 40 400 70 S 470 160 520 120';
  ov.innerHTML = `
    <div class="ri-stage">
      <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <linearGradient id="riSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1A1D2B"/><stop offset="1" stop-color="#3B2F45"/></linearGradient>
          <radialGradient id="riBeam" cx="0" cy=".5" r="1"><stop offset="0" stop-color="#FFE1A8" stop-opacity=".8"/><stop offset="1" stop-color="#FFE1A8" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="480" height="260" rx="22" fill="url(#riSky)"/>
        <path d="M0 150 L70 90 L120 130 L200 60 L270 120 L340 70 L420 130 L480 100 L480 260 L0 260Z" fill="#2E2639"/>
        <path d="M0 200 L90 160 L170 190 L260 150 L360 200 L480 170 L480 260 L0 260Z" fill="#221D2C"/>
        <path class="ri-road" d="${road}" fill="none" stroke="#3A3F4D" stroke-width="26" stroke-linecap="round"/>
        <path class="ri-line" d="${road}" fill="none" stroke="#FFB547" stroke-width="2.5" stroke-dasharray="10 12"/>
        <g class="ri-bike">
          <path d="M14 -2 L64 -16 L64 12 Z" fill="url(#riBeam)" opacity=".85"/>
          ${bikeSvg('classic', '#FF7A1A').replace('<svg', '<svg x="-36" y="-37" width="72" height="44"')}
          <animateMotion class="ri-motion" dur="3.2s" begin="indefinite" fill="freeze" rotate="auto" calcMode="spline"
            keyPoints="0;1" keyTimes="0;1" keySplines=".45 .05 .55 .95" path="${road}"/>
        </g>
      </svg>
      <div class="ri-card">
        <div class="ri-mascot">${mascotSvg({ size: 96, mood: 'happy', lean: -8 })}<div class="bubble">Hej! Jedziesz z nami?</div></div>
        <div class="ri-kicker">${ic('motorbike')} Nowy przejazd!</div>
        <h3>${esc(r.title)}</h3>
        <div class="ri-meta">
          <span>${avatarHtml(r.organizer_profile?.display_name, r.organizer, r.organizer_profile?.avatar, 22)} ${esc(r.organizer_profile?.display_name || 'Ktoś')} zaprasza</span>
          <span>${ic('calendar')} ${esc(fmtDate(r.depart_at, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</span>
          <span>${ic('map-pin')} ${esc(r.meet_name)}</span>
          ${r.route ? `<span>${ic('route')} ${fmtKm(r.route.distance_m)} · ${fmtTime(r.route.duration_s)}</span>` : ''}
        </div>
        ${more ? `<p class="small muted">…i jeszcze ${more} ${more === 1 ? 'nowy przejazd' : 'nowe przejazdy'} w dzwonku ${ic('bell')}</p>` : ''}
        <div class="ri-actions">
          <button class="btn primary" data-ri="join">Dołączam!</button>
          <button class="btn" data-ri="view">Zobacz</button>
          <button class="btn ghost" data-ri="later">Później</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const close = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 300); };
  ov.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ri]');
    if (!b && e.target !== ov) return;
    const a = b?.dataset.ri || 'later';
    close();
    if (a === 'join') await join(r.id);
    else if (a === 'view') F.ctx.openRide(r.id, 'info');
  });
  if (!reduce) requestAnimationFrame(() => setTimeout(() => $('.ri-motion', ov)?.beginElement?.(), 700));
  try { navigator.vibrate?.([60, 40, 60]); } catch { /* brak */ }
}
