// Ustawienia użytkownika: zapisywane w profilu (działają na każdym urządzeniu)
import { ic } from './icons.js';
import { $, $$, toast, errMsg } from './ui.js';
import * as api from './supa.js';
import { supported, isIOS, isStandalone, currentSubscription, enablePush, disablePush, testNotification } from './push.js';
import { BIKE_TYPES, BIKE_COLORS, JACKET_COLORS, bikeSvg } from './bikes.js';
import { bikeStyle, riderPreview } from './mascot.js';

export const DEFAULTS = {
  notify: { chat: true, rides: true, joins: true, admin: true, invites: true, reminders: true },
  plan: { style: 'curvy', avoidTolls: true, avoidFerries: false, loopKm: 150, poiAsk: true, poiMode: 'suggest', poiDetour: 15, tankKm: 250, poiCats: ['pass', 'view', 'castle', 'history', 'nature', 'museum'] },
  map: { layer: 'osm', wakeLock: false },
  loc: { useMe: true, follow: false, borders: true },
};

const S = { ctx: null, data: {}, timer: null, listeners: [] };

const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);

export function get(path) {
  const v = getPath(S.data, path);
  return v === undefined ? getPath(DEFAULTS, path) : v;
}

export function set(path, value) {
  const keys = path.split('.');
  let o = S.data;
  keys.slice(0, -1).forEach((k) => { o[k] = (o[k] && typeof o[k] === 'object') ? o[k] : {}; o = o[k]; });
  o[keys[keys.length - 1]] = value;
  S.listeners.forEach((fn) => fn(path, value));
  clearTimeout(S.timer);
  S.timer = setTimeout(save, 600);
}

async function save() {
  try {
    await api.updateProfile(S.ctx.user.id, { settings: S.data });
    S.ctx.profile.settings = S.data;
  } catch (e) { toast('Nie zapisano ustawień: ' + errMsg(e), true); }
}

export const onChange = (fn) => S.listeners.push(fn);

export function initSettings(ctx) {
  S.ctx = ctx;
  S.data = JSON.parse(JSON.stringify(ctx.profile.settings || {}));
  $$('[data-set]').forEach((el) => {
    const path = el.dataset.set;
    const v = get(path);
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
    el.addEventListener('change', () => {
      let val = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'number') val = Math.max(+el.min || 0, Math.min(+el.max || 9999, +el.value || get(path)));
      set(path, val);
    });
  });
  if (ctx.profile.is_admin) $$('.admin-only').forEach((x) => { x.hidden = false; });

  $('#push-on').addEventListener('click', async () => {
    const b = $('#push-on'); b.disabled = true;
    try { await enablePush(ctx.user.id); toast('Powiadomienia włączone 🔔'); }
    catch (e) { toast(errMsg(e), true, 7000); }
    finally { b.disabled = false; refreshPush(); }
  });
  $('#push-off').addEventListener('click', async () => {
    try { await disablePush(); toast('Powiadomienia wyłączone na tym urządzeniu'); } catch (e) { toast(errMsg(e), true); }
    refreshPush();
  });
  $('#push-test').addEventListener('click', () => testNotification().catch((e) => toast(errMsg(e), true)));
  $('#loc-allow').addEventListener('click', askLocation);
  refreshPush();
  refreshLocation();
  initBikeCard();
}

function initBikeCard() {
  const st = () => bikeStyle({ id: S.ctx.user.id, settings: S.data });
  const render = () => {
    const cur = st();
    $('#bike-preview').innerHTML = riderPreview(S.ctx.profile, cur);
    $('#bike-types').innerHTML = Object.entries(BIKE_TYPES).map(([k, v]) => `<button type="button" data-bt="${k}" class="${cur.type === k ? 'on' : ''}">${bikeSvg(k, cur.color, 'bt-svg')}<span>${v.label}</span></button>`).join('');
    const sw = (list, sel, attr) => list.map((c) => `<button type="button" ${attr}="${c}" class="sw ${sel.toLowerCase() === c.toLowerCase() ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')
      + `<label class="sw custom" title="Własny kolor">${ic('palette')}<input type="color" ${attr}-custom value="${sel}"></label>`;
    $('#bike-colors').innerHTML = sw(BIKE_COLORS, cur.color, 'data-bc');
    $('#jacket-colors').innerHTML = sw(JACKET_COLORS, cur.jacket, 'data-jc');
  };
  const card = $('#bike-card');
  card.addEventListener('click', (e) => {
    const t = e.target.closest('[data-bt]'), c = e.target.closest('[data-bc]'), j = e.target.closest('[data-jc]');
    if (t) set('bike.type', t.dataset.bt); else if (c) set('bike.color', c.dataset.bc); else if (j) set('bike.jacket', j.dataset.jc); else return;
    render();
  });
  card.addEventListener('input', (e) => {
    if (e.target.matches('[data-bc-custom]')) { set('bike.color', e.target.value); $('#bike-preview').innerHTML = riderPreview(S.ctx.profile, st()); }
    if (e.target.matches('[data-jc-custom]')) { set('bike.jacket', e.target.value); $('#bike-preview').innerHTML = riderPreview(S.ctx.profile, st()); }
  });
  card.addEventListener('change', (e) => { if (e.target.matches('input[type=color]')) render(); });
  render();
}

export async function refreshPush() {
  const st = $('#push-status');
  $('#push-ios').hidden = !(isIOS() && !isStandalone());
  if (!supported()) {
    st.textContent = isIOS() && !isStandalone() ? 'Najpierw zainstaluj aplikację na ekranie początkowym.' : 'Ta przeglądarka nie obsługuje powiadomień.';
    $('#push-on').hidden = true; $('#push-off').hidden = true; $('#push-test').hidden = true;
    return;
  }
  const sub = await currentSubscription().catch(() => null);
  const denied = Notification.permission === 'denied';
  st.textContent = sub ? 'Powiadomienia są włączone na tym urządzeniu.'
    : denied ? 'Powiadomienia są zablokowane w ustawieniach przeglądarki/telefonu dla tej strony.'
      : 'Powiadomienia są wyłączone na tym urządzeniu.';
  $('#push-on').hidden = !!sub;
  $('#push-off').hidden = !sub;
  $('#push-test').hidden = !sub;
}

// ---------- Lokalizacja ----------
async function permissionState() {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { return 'unknown'; }
}

export async function refreshLocation() {
  const st = $('#loc-status'), btn = $('#loc-allow'), help = $('#loc-help');
  if (!('geolocation' in navigator)) { st.textContent = 'To urządzenie nie udostępnia lokalizacji.'; btn.hidden = true; return; }
  const state = await permissionState();
  help.hidden = true;
  if (state === 'granted') { st.textContent = 'Lokalizacja jest dozwolona.'; btn.hidden = true; }
  else if (state === 'denied') {
    st.textContent = 'Lokalizacja jest zablokowana dla tej strony.';
    btn.hidden = false;
    help.hidden = false;
    help.textContent = isIOS()
      ? 'iPhone: Ustawienia → Prywatność i ochrona → Usługi lokalizacji → włącz je i dla Safari wybierz „Podczas używania”. Potem w Safari: aA w pasku adresu → Ustawienia witryny → Lokalizacja → Zezwalaj.'
      : 'Android/Chrome: kłódka obok adresu → Uprawnienia → Lokalizacja → Zezwalaj. Sprawdź też, czy lokalizacja w telefonie jest włączona.';
  } else { st.textContent = 'Aplikacja zapyta o zgodę na lokalizację.'; btn.hidden = false; }
}

function askLocation() {
  navigator.geolocation.getCurrentPosition(
    (p) => {
      toast('Lokalizacja włączona 📍');
      refreshLocation();
      S.listeners.forEach((fn) => fn('loc.position', [p.coords.longitude, p.coords.latitude]));
    },
    (e) => {
      refreshLocation();
      if (e.code === 1) {
        $('#loc-help').hidden = false;
        $('#loc-help').textContent = isIOS()
          ? 'Zgoda została odrzucona. iPhone: Ustawienia → Prywatność i ochrona → Usługi lokalizacji → Safari → „Podczas używania”, potem odśwież aplikację.'
          : 'Zgoda została odrzucona. Kliknij kłódkę obok adresu strony → Uprawnienia → Lokalizacja → Zezwalaj.';
      } else toast('Nie udało się ustalić pozycji – sprawdź, czy GPS jest włączony', true);
    },
    { enableHighAccuracy: true, timeout: 15000 },
  );
}
