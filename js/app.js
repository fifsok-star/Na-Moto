// Na Moto – główny plik: logowanie, nawigacja, zapisane trasy, admin, profil
import { initBorders } from './borders.js';
import { initViewport } from './viewport.js';
import { ic } from './icons.js';
import { $, $$, esc, toast, errMsg, winkles, fmtDate, loading, confirmBox, modal } from './ui.js';
import { initAuthUi, passwordProblems } from './authui.js';
import { avatarHtml, photoToAvatar } from './avatars.js';
import { HELMET_TYPES, PATTERNS, VISORS, HELMET_COLORS, helmetSvg, parseHelmet, helmetCode, randomHelmet } from './helmets.js';
import { initCrew, showCrew, openCrew, closeCrewChat } from './crew.js';
import { initSos, openSos } from './sos.js';
import { initMemories, forgetFiles } from './memories.js';
import * as api from './supa.js';
import { initPlanner, invalidate, showSavedRoute, editRideRoute, rideFromPlan, showRouteById } from './planner.js';
import { initRides, loadRides, openRide, openInviteById, closeRide, askConfirm } from './rides.js';
import { initSettings, refreshPush, refreshLocation } from './settings.js';
import { initFeed, refresh as refreshFeed } from './feed.js';
import { showInstallGuide, isStandalone } from './install.js';
import { brandOptions } from './intercom.js';
import { mascotSays } from './mascot.js';
import { initTheme } from './theme.js';
import { traceSvg } from './trace.js';
import { initGarage, openGarage } from './garage.js';
import { initImporter } from './importer.js';
import { initLive } from './live.js';
import { initExtras, nextRide } from './extras.js';
initTheme();
$('#pending-mascot').innerHTML = mascotSays('Grzeję silnik… admin zaraz Cię wpuści!', { mood: 'sleep', size: 90, cls: 'center' });
$$('.install-guide').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); showInstallGuide(); }));
import { fmtKm, fmtTime } from './geo.js';

const S = { user: null, profile: null, started: false, view: 'plan' };

// ---------------- Service worker (PWA) ----------------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#install-btn').hidden = false; });
$('#install-btn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#install-btn').hidden = true; });

// ---------------- Logowanie ----------------
function showAuth(which) {
  $('#app').hidden = true;
  $('#auth').hidden = false;
  for (const id of ['login-form', 'register-form', 'reset-form', 'newpass-form', 'pending', 'blocked']) $('#' + id).hidden = id !== which;
}

$$('[data-auth]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); showAuth(a.dataset.auth + (a.dataset.auth === 'login' || a.dataset.auth === 'register' || a.dataset.auth === 'reset' ? '-form' : '')); }));
$$('[data-action="logout"]').forEach((b) => b.addEventListener('click', async () => { await api.signOut(); location.reload(); }));

async function busy(form, fn) {
  const btn = $('button[type="submit"]', form);
  btn.disabled = true;
  try { await fn(); } catch (e) { toast(errMsg(e), true, 5000); } finally { btn.disabled = false; }
}

$('#login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  if (!f.get('email') || !f.get('password')) return toast('Wpisz e-mail i hasło', true);
  busy(e.target, async () => { await api.signIn(f.get('email').trim(), f.get('password')); await boot(); });
});
$('#register-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const name = (f.get('display_name') || '').trim();
  const email = (f.get('email') || '').trim();
  if (!name) return toast('Podaj ksywkę', true);
  if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Podaj poprawny e-mail', true);
  const bad = passwordProblems(f.get('password'), f.get('password2'));
  if (bad.length) return toast('Hasło: ' + bad.join(', '), true, 5000);
  busy(e.target, async () => {
    const res = await api.signUp(email, f.get('password'), name, (f.get('bike') || '').trim());
    if (res.user && Array.isArray(res.user.identities) && res.user.identities.length === 0) {
      throw new Error('Konto z tym e-mailem już istnieje – zaloguj się');
    }
    e.target.reset();
    if (!res.session) {
      await modal(`<h3>${ic('mail')} Sprawdź skrzynkę</h3><p class="muted">Wysłaliśmy link na <b>${esc(email)}</b>. Kliknij go, żeby potwierdzić e-mail. Potem zaloguj się i wybierz awatar, a admin zatwierdzi Twoje konto.</p>
        <div class="modal-actions"><button class="btn primary" data-result="ok">OK</button></div>`);
      showAuth('login-form');
    } else {
      S.justRegistered = true;
      await boot();
    }
  });
});
$('#reset-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  busy(e.target, async () => { await api.resetPassword(f.get('email')); toast('Wysłałem link do zmiany hasła', false, 5000); showAuth('login-form'); });
});
$('#newpass-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const bad = passwordProblems(f.get('password'), f.get('password2'));
  if (bad.length) return toast('Hasło: ' + bad.join(', '), true, 5000);
  busy(e.target, async () => {
    const { error } = await api.sb.auth.updateUser({ password: f.get('password') });
    if (error) throw error;
    toast('Hasło zmienione');
    history.replaceState(null, '', location.pathname);
    await boot();
  });
});
$('#pending-refresh').addEventListener('click', () => boot());
$('#pending-pick-avatar').addEventListener('click', () => pickAvatar());
$('#profile-pick-avatar').addEventListener('click', () => pickAvatar());
initAuthUi();

// ---------------- Awatar ----------------
function renderMyAvatar() {
  const p = S.profile;
  if (!p) return;
  $('#pending-avatar').innerHTML = avatarHtml(p.display_name, p.id, p.avatar, 84);
  $('#profile-avatar').innerHTML = avatarHtml(p.display_name, p.id, p.avatar, 56);
}

async function pickAvatar(first = false) {
  const cur = S.profile?.avatar || null;
  let chosen = cur;
  let h = cur?.startsWith('helmet:') ? parseHelmet(cur) : randomHelmet();
  if (!cur || !cur.startsWith('data:')) chosen = helmetCode(h);
  const sw = (key, sel) => HELMET_COLORS.map((c) => `<button type="button" class="sw ${sel.toLowerCase() === c.toLowerCase() ? 'on' : ''}" data-${key}="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')
    + `<label class="sw custom" title="Własny kolor">${ic('palette')}<input type="color" data-${key}-custom value="${sel}"></label>`;
  const body = () => `
    <div class="av-preview" id="av-prev">${avatarHtml(S.profile.display_name, S.profile.id, chosen, 110)}</div>
    <div class="row" style="justify-content:center;gap:8px;margin-bottom:6px">
      <label class="btn sm" style="flex-direction:row;color:var(--text)">${ic('camera')} Własne zdjęcie<input type="file" accept="image/*" id="av-file" hidden></label>
      <button type="button" class="btn sm" id="av-rand">${ic('dices')} Losuj kask</button>
    </div>
    <div class="vis-label">Typ kasku</div>
    <div class="hm-grid">${Object.entries(HELMET_TYPES).map(([k, v]) => `<button type="button" class="hm-opt ${h.type === k ? 'on' : ''}" data-ht="${k}">${helmetSvg({ ...h, type: k })}<span>${v}</span></button>`).join('')}</div>
    <div class="vis-label">Kolor kasku</div><div class="swatches">${sw('hc', h.color)}</div>
    <div class="vis-label">Kolor dodatków i wzoru</div><div class="swatches">${sw('ha', h.accent)}</div>
    <div class="vis-label">Wzór</div>
    <div class="hm-grid">${Object.entries(PATTERNS).map(([k, v]) => `<button type="button" class="hm-opt ${h.pattern === k ? 'on' : ''}" data-hp="${k}">${helmetSvg({ ...h, pattern: k })}<span>${v}</span></button>`).join('')}</div>
    <div class="vis-label">Szyba</div>
    <div class="chips">${Object.entries(VISORS).map(([k, v]) => `<button type="button" class="${h.visor === k ? 'on' : ''}" data-hv="${k}">${v}</button>`).join('')}</div>`;
  const res = await modal(`<h3>${first ? '👋 Witaj! Wybierz swój kask' : 'Twój awatar'}</h3><div id="av-body">${body()}</div>
    <div class="modal-actions"><button class="btn" data-result="">${first ? 'Później' : 'Anuluj'}</button><button class="btn primary" data-result="save">Zapisz</button></div>`,
  {
    onOpen: (root) => {
      const box = $('#av-body', root);
      const redraw = () => { const y = root.scrollTop; box.innerHTML = body(); root.scrollTop = y; };
      const setH = (k, v) => { h = { ...h, [k]: v }; chosen = helmetCode(h); redraw(); };
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ht],[data-hp],[data-hv],[data-hc],[data-ha],#av-rand');
        if (!b) return;
        if (b.id === 'av-rand') { h = randomHelmet(); chosen = helmetCode(h); redraw(); return; }
        if (b.dataset.ht) setH('type', b.dataset.ht);
        else if (b.dataset.hp) setH('pattern', b.dataset.hp);
        else if (b.dataset.hv) setH('visor', b.dataset.hv);
        else if (b.dataset.hc) setH('color', b.dataset.hc);
        else if (b.dataset.ha) setH('accent', b.dataset.ha);
      });
      box.addEventListener('input', (e) => {
        if (e.target.matches('[data-hc-custom]')) { h.color = e.target.value; chosen = helmetCode(h); $('#av-prev', box).innerHTML = avatarHtml(S.profile.display_name, S.profile.id, chosen, 110); }
        if (e.target.matches('[data-ha-custom]')) { h.accent = e.target.value; chosen = helmetCode(h); $('#av-prev', box).innerHTML = avatarHtml(S.profile.display_name, S.profile.id, chosen, 110); }
      });
      box.addEventListener('change', async (e) => {
        if (e.target.matches('input[type=color]')) redraw();
        if (e.target.id === 'av-file') {
          try { chosen = await photoToAvatar(e.target.files[0]); $('#av-prev', box).innerHTML = avatarHtml(S.profile.display_name, S.profile.id, chosen, 110); toast('Zdjęcie gotowe – kliknij Zapisz'); }
          catch (err) { toast(errMsg(err), true); }
        }
      });
    },
  });
  try { localStorage.setItem('nm_avatar_asked_' + S.user.id, '1'); } catch { /* brak */ }
  if (res !== 'save' || !chosen || chosen === S.profile.avatar) return;
  try {
    await api.updateProfile(S.user.id, { avatar: chosen });
    S.profile.avatar = chosen;
    renderMyAvatar();
    toast('Awatar zapisany');
  } catch (err) { toast(errMsg(err), true); }
}

function maybeAskAvatar() {
  if (S.profile?.avatar) return;
  let asked = false;
  try { asked = !!localStorage.getItem('nm_avatar_asked_' + S.user.id); } catch { /* brak */ }
  if (!asked || S.justRegistered) { S.justRegistered = false; setTimeout(() => pickAvatar(true), 400); }
}

// Link z zaproszeniem zapamiętujemy, zanim ktoś się zaloguje lub założy konto
// treść udostępniona z innej aplikacji (Android) – zapamiętaj do zalogowania
(() => { const q = new URLSearchParams(location.search); const t = ['url', 'text', 'title'].map((k) => q.get(k)).filter(Boolean).join(' '); if (q.has('share')) { try { sessionStorage.setItem('nm_shared', t); } catch { /* brak */ } history.replaceState(null, '', location.pathname + location.hash); } })();
(() => { const m = location.hash.match(/join=([0-9a-f]{8,40})/); if (m) { try { localStorage.setItem('nm_join_code', m[1]); } catch { /* brak */ } } })();

// ---------------- Start ----------------
async function boot() {
  if (!api.configured) {
    showAuth('login-form');
    $('#auth-setup').hidden = false;
    $$('#login-form input, #login-form button').forEach((x) => { x.disabled = true; });
    return;
  }
  const user = await api.currentUser();
  if (!user) return showAuth('login-form');
  S.user = user;
  try {
    S.profile = await api.loadProfile(user.id);
  } catch (e) {
    toast(errMsg(e), true);
    return showAuth('login-form');
  }
  renderMyAvatar();
  if (S.profile.status === 'blocked') return showAuth('blocked');
  if (S.profile.status === 'pending') { showAuth('pending'); maybeAskAvatar(); return; }
  startApp();
  maybeAskAvatar();
}

function startApp() {
  $('#auth').hidden = true;
  $('#app').hidden = false;
  if (S.started) return;
  S.started = true;
  const ctx = { user: S.user, profile: S.profile, openRide: (id, tab) => openRide(id, tab), openInvite: (id) => openInviteById(id), goView: (v) => go(v), rideFromPlan: (p) => rideFromPlan(p), showRoute: (id) => showRouteById(id), openCrew: (id, tab) => openCrew(id, tab), openGarage: (id) => { go.vehicle = id; go('garage'); go.vehicle = null; }, askConfirm: (id) => askConfirm(id),
    editRoute: (ride, isOrg) => { go('plan'); editRideRoute(ride, isOrg); } };
  initSettings(ctx);
  initPlanner(ctx);
  initFeed(ctx);
  initLive(ctx);
  initExtras(ctx);
  initImporter(ctx);
  initGarage(ctx);
  initBorders(ctx);
  initSos(ctx);
  initCrew(ctx);
  initMemories(ctx);
  // na telefonie bez instalacji: raz pokaż instrukcję
  try {
    const k = 'nm_install_shown_' + S.user.id;
    if (!isStandalone() && matchMedia('(pointer: coarse)').matches && !localStorage.getItem(k)) {
      localStorage.setItem(k, '1');
      setTimeout(() => { if ($('#modal').hidden) showInstallGuide(); }, 1500);
    }
  } catch { /* brak */ }
  initRides(ctx);
  $$('.tabbar button').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
  if (S.profile.is_admin) {
    $('.tabbar [data-view="admin"]').hidden = false;
    $('#admin-open').hidden = false; $('#admin-open').addEventListener('click', () => go('admin'));
    refreshAdminBadge();
    api.sb.channel('admin-profiles')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'profiles' }, refreshAdminBadge)
      .subscribe();
  }
  $('#admin-refresh').addEventListener('click', loadAdmin);
  fillProfile();
  // linki z powiadomień: #ride=<id>&tab=chat, #admin
  handleHash();
  window.addEventListener('hashchange', handleHash);
  navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.data?.type === 'open' && e.data.url) { const h = new URL(e.data.url).hash; if (h) { location.hash = h; handleHash(); } }
  });
}

async function joinFromCode(code) {
  try { localStorage.removeItem('nm_join_code'); } catch { /* brak */ }
  try {
    const rideId = await api.joinByCode(code);
    go('rides');
    await openRide(rideId, 'info');
    toast('📨 Masz zaproszenie – kliknij „Dołączam!”, żeby jechać');
  } catch (e) { toast(errMsg(e), true, 6000); }
}

function handleHash() {
  const h = location.hash;
  const j = h.match(/join=([0-9a-f]{8,40})/);
  if (j) { history.replaceState(null, '', location.pathname); joinFromCode(j[1]); return; }
  try { const pending = localStorage.getItem('nm_join_code'); if (pending) { joinFromCode(pending); return; } } catch { /* brak */ }
  const m = h.match(/ride=([0-9a-f-]{36})/);
  if (m) {
    go('rides');
    openRide(m[1], /tab=chat/.test(h) ? 'chat' : 'info').then(() => { if (/confirm=1/.test(h)) askConfirm(m[1]); });
    history.replaceState(null, '', location.pathname);
  } else if (/crew=[0-9a-f-]{36}/.test(h)) { openCrew(h.match(/crew=([0-9a-f-]{36})/)[1], /tab=chat/.test(h) ? 'chat' : ''); history.replaceState(null, '', location.pathname); }
  else if (h === '#sos') { openSos(); history.replaceState(null, '', location.pathname); }
  else if (h === '#garage') { go('garage'); history.replaceState(null, '', location.pathname); }
  else if (h === '#admin' && S.profile.is_admin) { go('admin'); history.replaceState(null, '', location.pathname); }
}

initViewport();
// klawiatura na telefonie: czat i okna zajmują tylko widoczną część ekranu
if (window.visualViewport) {
  const vv = window.visualViewport, root = document.documentElement;
  const fit = () => {
    const chat = !$('#crew-chat').hidden || (!$('#ride').hidden && !$('#ride-chat').hidden);
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '') && !!document.activeElement.closest('.chat, .modal');
    const open = (chat || !$('#modal').hidden) && typing && matchMedia('(pointer: coarse)').matches && screen.height - vv.height * vv.scale > 200;
    root.classList.toggle('kb-open', open);
    if (open) { const old = root.style.getPropertyValue('--vv-h'); root.style.setProperty('--vv-top', `${vv.offsetTop}px`); root.style.setProperty('--vv-h', `${vv.height}px`); if (old !== `${vv.height}px`) $$('#cc-msgs, #chat-msgs').forEach((b) => { b.scrollTop = b.scrollHeight; }); }
  };
  ['resize', 'scroll'].forEach((e) => vv.addEventListener(e, fit));
  document.addEventListener('focusin', () => setTimeout(fit, 60)); document.addEventListener('focusout', () => setTimeout(fit, 60));
}

function go(view) {
  if (!$('#ride').hidden && !go.keepRide) closeRide();
  closeCrewChat();
  S.view = view;
  $$('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  $('.tabbar [data-view="profile"]').classList.toggle('sub', view === 'admin');
  for (const v of ['plan', 'rides', 'crew', 'routes', 'garage', 'admin', 'profile']) $('#view-' + v).hidden = v !== view;
  if (view === 'plan') { invalidate(); nextRide(); }
  if (view === 'rides') { loadRides(); refreshFeed(); }
  showCrew(view === 'crew');
  if (view === 'routes') loadRoutes();
  if (view === 'admin') loadAdmin();
  if (view === 'garage') openGarage(go.vehicle);
  if (view === 'profile') { refreshPush(); refreshLocation(); }
}

// ---------------- Moje trasy ----------------
async function loadRoutes() {
  const box = $('#routes-list');
  box.innerHTML = loading();
  try {
    const list = await api.myRoutes(S.user.id);
    if (!list.length) {
      box.innerHTML = `<div class="empty"><span class="ico">${ic('star')}</span><b>Brak zapisanych tras</b><p>Wyznacz trasę i kliknij „Zapisz”.</p></div>`;
      return;
    }
    box.innerHTML = list.map((r, i) => `<article class="ride-card rich" data-id="${r.id}" style="--i:${Math.min(i, 8)}">
      <div class="rc-trace">${traceSvg(r.geometry, { w: 110, h: 130, pad: 14 })}</div>
      <div class="body"><div class="rc-when">${r.kind === 'loop' ? 'Pętla' : 'Do celu'}, ${new Date(r.created_at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })}</div>
        <h3>${esc(r.name)}</h3>
        <div class="meta"><span>${fmtKm(r.distance_m)}</span><span>${fmtTime(r.duration_s)}</span>${r.winkle ? winkles(+r.winkle) : ''}</div>
        <div class="rc-foot">${r.is_public ? '<span class="tag">w przejeździe</span>' : ''}<button class="icon-btn" data-del="${r.id}" aria-label="Usuń trasę">${ic('trash-2')}</button></div>
      </div>
    </article>`).join('');
    api.routeShapes(list.map((r) => r.id)).then((m) => $$('.ride-card', box).forEach((c) => { const g = m.get(c.dataset.id); if (g) $('.rc-trace', c).innerHTML = traceSvg(g, { w: 110, h: 130, pad: 14 }); })).catch(() => {});
    $$('.ride-card', box).forEach((c) => c.addEventListener('click', async (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        e.stopPropagation();
        if (!(await confirmBox('Usunąć trasę?', 'Znikną też jej zdjęcia. Jeśli jest użyta we wspólnym przejeździe, przejazd też zniknie.', 'Usuń', true))) return;
        try { await forgetFiles({ route: del.dataset.del }); await api.deleteRoute(del.dataset.del); loadRoutes(); } catch (err) { toast(errMsg(err), true); }
        return;
      }
      try {
        const rec = await api.getRoute(c.dataset.id);
        go('plan');
        showSavedRoute(rec);
      } catch (err) { toast(errMsg(err), true); }
    }));
  } catch (e) { box.innerHTML = `<div class="notice">${esc(errMsg(e))}</div>`; }
}

// ---------------- Admin ----------------
async function refreshAdminBadge() {
  try {
    const users = await api.listUsers();
    const n = users.filter((u) => u.status === 'pending').length;
    // na telefonie konta są w Ustawieniach, więc licznik jest też tam
    ['#admin-badge', '#admin-badge2', '#admin-badge3'].forEach((s) => { const b = $(s); b.textContent = n; b.hidden = !n; });
    if (S.view === 'admin') renderAdmin(users);
  } catch { /* cisza */ }
}

async function loadAdmin() {
  $('#admin-list').innerHTML = loading();
  try { renderAdmin(await api.listUsers()); } catch (e) { $('#admin-list').innerHTML = `<div class="notice">${esc(errMsg(e))}</div>`; }
}

function renderAdmin(users) {
  const box = $('#admin-list');
  const order = { pending: 0, approved: 1, blocked: 2 };
  users.sort((a, b) => order[a.status] - order[b.status] || new Date(b.created_at) - new Date(a.created_at));
  const label = { pending: 'czeka', approved: 'aktywny', blocked: 'zablokowany' };
  box.innerHTML = users.map((u) => `<div class="user-row">
    ${avatarHtml(u.display_name, u.id, u.avatar, 40)}
    <div class="tx"><b>${esc(u.display_name)} ${u.is_admin ? ic('shield-check') : ''}</b>
      <small>${u.bike ? esc(u.bike) + ' · ' : ''}od ${fmtDate(u.created_at, { day: 'numeric', month: 'short', year: 'numeric' })}</small><br>
      <span class="status ${u.status}">${label[u.status]}</span></div>
    <div class="acts">
      ${u.status !== 'approved' ? `<button class="btn sm primary" data-st="approved" data-id="${u.id}">Zatwierdź</button>` : ''}
      ${u.status !== 'blocked' && u.id !== S.user.id ? `<button class="btn sm danger" data-st="blocked" data-id="${u.id}">${u.status === 'pending' ? 'Odrzuć' : 'Zablokuj'}</button>` : ''}
      ${u.status === 'approved' && u.id !== S.user.id ? `<button class="btn sm" data-adm="${u.is_admin ? '0' : '1'}" data-id="${u.id}">${u.is_admin ? 'Odbierz admina' : 'Zrób adminem'}</button>` : ''}
    </div></div>`).join('') || '<div class="empty">Brak kont</div>';
  $$('[data-st]', box).forEach((b) => b.addEventListener('click', async () => {
    try { await api.setUserStatus(b.dataset.id, b.dataset.st); toast(b.dataset.st === 'approved' ? 'Konto zatwierdzone' : 'Konto zablokowane'); refreshAdminBadge(); loadAdmin(); }
    catch (e) { toast(errMsg(e), true); }
  }));
  $$('[data-adm]', box).forEach((b) => b.addEventListener('click', async () => {
    const make = b.dataset.adm === '1';
    if (!(await confirmBox(make ? 'Nadać uprawnienia admina?' : 'Odebrać uprawnienia admina?', make ? 'Ta osoba będzie mogła zatwierdzać i blokować konta.' : '', 'Tak'))) return;
    try { await api.setUserAdmin(b.dataset.id, make); loadAdmin(); } catch (e) { toast(errMsg(e), true); }
  }));
}

// ---------------- Profil ----------------
function fillProfile() {
  const f = $('#profile-form');
  f.display_name.value = S.profile.display_name || '';
  f.bike.value = S.profile.bike || '';
  f.intercom.innerHTML = brandOptions(S.profile.intercom || '');
  f.intercom_model.value = S.profile.intercom_model || '';
  const syncModel = () => { f.intercom_model.disabled = !f.intercom.value || f.intercom.value === 'none'; };
  f.intercom.addEventListener('change', syncModel); syncModel();
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(f, async () => {
      const fields = { display_name: f.display_name.value.trim(), bike: f.bike.value.trim() || null,
        intercom: f.intercom.value || null, intercom_model: (f.intercom.value && f.intercom.value !== 'none' && f.intercom_model.value.trim()) || null };
      await api.updateProfile(S.user.id, fields);
      Object.assign(S.profile, fields);
      toast('Zapisano profil');
    });
  });
}

// Powrót z linku „zmień hasło”
if (api.configured) {
  api.sb.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') showAuth('newpass-form');
  });
}

boot();
