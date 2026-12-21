// Na Moto – główny plik: logowanie, nawigacja, zapisane trasy, admin, profil
import { $, $$, esc, toast, errMsg, winkles, avatar, fmtDate, loading, confirmBox } from './ui.js';
import * as api from './supa.js';
import { initPlanner, invalidate, showSavedRoute } from './planner.js';
import { initRides, loadRides, openRide } from './rides.js';
import { fmtKm, fmtTime } from './geo.js';

const S = { user: null, profile: null, started: false, view: 'plan' };

// ---------------- Service worker (PWA) ----------------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#install-btn').hidden = false; });
$('#install-btn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#install-btn').hidden = true; });
if (window.matchMedia('(display-mode: standalone)').matches) $('#install-hint').hidden = true;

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
  busy(e.target, async () => { await api.signIn(f.get('email'), f.get('password')); await boot(); });
});
$('#register-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  busy(e.target, async () => {
    const res = await api.signUp(f.get('email'), f.get('password'), f.get('display_name').trim(), f.get('bike').trim());
    if (!res.session) {
      toast('Sprawdź skrzynkę i potwierdź e-mail. Potem admin zatwierdzi konto.', false, 7000);
      showAuth('login-form');
    } else await boot();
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
  busy(e.target, async () => {
    const { error } = await api.sb.auth.updateUser({ password: f.get('password') });
    if (error) throw error;
    toast('Hasło zmienione');
    history.replaceState(null, '', location.pathname);
    await boot();
  });
});
$('#pending-refresh').addEventListener('click', () => boot());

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
  if (S.profile.status === 'pending') return showAuth('pending');
  if (S.profile.status === 'blocked') return showAuth('blocked');
  startApp();
}

function startApp() {
  $('#auth').hidden = true;
  $('#app').hidden = false;
  if (S.started) return;
  S.started = true;
  const ctx = { user: S.user, profile: S.profile, openRide: (id, tab) => openRide(id, tab) };
  initPlanner(ctx);
  initRides(ctx);
  $$('.tabbar button').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
  if (S.profile.is_admin) {
    $('.tabbar [data-view="admin"]').hidden = false;
    refreshAdminBadge();
    api.sb.channel('admin-profiles')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'profiles' }, refreshAdminBadge)
      .subscribe();
  }
  $('#admin-refresh').addEventListener('click', loadAdmin);
  fillProfile();
  // link do przejazdu: #ride=<id>
  const m = location.hash.match(/ride=([0-9a-f-]{36})/);
  if (m) { go('rides'); openRide(m[1]); }
}

function go(view) {
  S.view = view;
  $$('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  for (const v of ['plan', 'rides', 'routes', 'admin', 'profile']) $('#view-' + v).hidden = v !== view;
  if (view === 'plan') invalidate();
  if (view === 'rides') loadRides();
  if (view === 'routes') loadRoutes();
  if (view === 'admin') loadAdmin();
}

// ---------------- Moje trasy ----------------
async function loadRoutes() {
  const box = $('#routes-list');
  box.innerHTML = loading();
  try {
    const list = await api.myRoutes(S.user.id);
    if (!list.length) {
      box.innerHTML = `<div class="empty"><span class="ico">⭐</span><b>Brak zapisanych tras</b><p>Wyznacz trasę i kliknij „Zapisz”.</p></div>`;
      return;
    }
    box.innerHTML = list.map((r) => `<div class="ride-card" data-id="${r.id}">
      <div class="date"><b>${r.kind === 'loop' ? '🔄' : '🏁'}</b><span>${new Date(r.created_at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })}</span></div>
      <div class="body"><h3>${esc(r.name)}</h3>
        <div class="meta"><span>${fmtKm(r.distance_m)} · ${fmtTime(r.duration_s)}</span>${r.winkle ? winkles(+r.winkle) : ''}${r.is_public ? '<span class="tag">w przejeździe</span>' : ''}</div>
      </div>
      <button class="icon-btn" data-del="${r.id}" title="Usuń">🗑️</button>
    </div>`).join('');
    $$('.ride-card', box).forEach((c) => c.addEventListener('click', async (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        e.stopPropagation();
        if (!(await confirmBox('Usunąć trasę?', 'Jeśli jest użyta we wspólnym przejeździe, przejazd też zniknie.', 'Usuń', true))) return;
        try { await api.deleteRoute(del.dataset.del); loadRoutes(); } catch (err) { toast(errMsg(err), true); }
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
    const b = $('#admin-badge');
    b.textContent = n;
    b.hidden = !n;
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
    ${avatar(u.display_name, u.id)}
    <div class="tx"><b>${esc(u.display_name)} ${u.is_admin ? '🛡️' : ''}</b>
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
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(f, async () => {
      const fields = { display_name: f.display_name.value.trim(), bike: f.bike.value.trim() || null };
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
