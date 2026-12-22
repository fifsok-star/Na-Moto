// Wspólne przejazdy: lista, szczegóły, dołączanie, chat na żywo
/* global L */
import { ic } from './icons.js';
import { $, $$, esc, toast, errMsg, winkles, fmtDate, loading, confirmBox, modal } from './ui.js';
import { avatarHtml } from './avatars.js';
import { REQ, intercomText, compatibility } from './intercom.js';
import { startNav } from './nav.js';
import { shapingPoints } from './geo.js';
import { meetScene, fitScene, tickCountdowns, mascotSays, mascotSvg, bikeStyle } from './mascot.js';
import { markChatSeen, refresh as refreshFeed } from './feed.js';
import { createMap, guardMap, drawRoute, pinIcon, poiIcon } from './map.js';
import { googleMapsUrl, mapyComUrl, googleNavTo, mapyNavTo, toGpx, shareOrDownloadGpx } from './export.js';
import { CATEGORIES } from './pois.js';
import { fmtKm, fmtTime } from './geo.js';
import { mountMemories, flyPhotos, rideCovers, forgetFiles } from './memories.js';
import { rankLine } from './ranks.js';
import { showRider } from './stickers.js';
import { mountRidePois } from './ridepois.js';
import { crewIds, myCrews, crewReady } from './crew.js';
import { FINISH, canFinish, finishRide, startSurvey, placeSurvey, stopSurvey } from './survey.js';
import * as api from './supa.js';
import { drawTrace, traceSvg, traceOf, legend, shareCard } from './trace.js';
import { openImport } from './importer.js';
import { openFlyover, stopFlyover } from './flyover.js';
import { rideWeather, weatherHtml, elevation, elevationHtml, bindElevation } from './weather.js';
import { watchRide, unwatch, liveCard, startSharing, stopSharing, isSharing, crew, onCrew, crewLayer } from './live.js';

const R = { ctx: null, ride: null, unsub: null, map: null, names: {}, avatars: {}, unread: 0, tab: 'info' };
setInterval(() => { if (!document.hidden && !$('#ride')?.hidden) tickCountdowns($('#ride')); }, 30000);

export function initRides(ctx) {
  R.ctx = ctx;
  $('#ride-new').addEventListener('click', newRide);
  $('#rides-refresh').addEventListener('click', loadRides);
  $$('#rides-when button').forEach((b) => b.addEventListener('click', () => { R.past = b.dataset.p === '1'; $$('#rides-when button').forEach((x) => x.classList.toggle('on', x === b)); loadRides(); }));
  $('#ride-close').addEventListener('click', closeRide);
  $$('#ride-tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('#chat-form').addEventListener('submit', sendChat);
  window.addEventListener('popstate', () => { if (!$('#ride').hidden) closeRide(true); });
}

export async function loadRides() {
  const box = $('#rides-list');
  box.innerHTML = loading('Wczytuję przejazdy…');
  try {
    const past0 = R.past, rides = past0 ? await api.pastRides(R.ctx.user.id) : await api.listRides();
    if (past0 !== R.past) return;
    if (!rides.length && past0) {
      box.innerHTML = `<div class="empty">${mascotSays('Tu trafią przejazdy, na których byłeś. Razem ze zdjęciami!', { mood: 'wink', cls: 'center' })}</div>`;
      return;
    }
    if (!rides.length) {
      box.innerHTML = `<div class="empty">${mascotSays('Pusto na parkingu… Zaplanuj trasę i zaproś ekipę!', { mood: 'sleep', cls: 'center' })}
        <p>Wyznacz trasę w „Planuj” i kliknij „Utwórz wspólny przejazd”.</p></div>`;
      return;
    }
    const uid = R.ctx.user.id;
    box.innerHTML = rides.map((r, i) => {
      const d = new Date(r.depart_at);
      const n = r.ride_participants?.length || 0;
      const joined = r.ride_participants?.some((p) => p.user_id === uid);
      const full = r.max_riders && n >= r.max_riders;
      const past = d < new Date();
      const state = past0 ? '<span class="tag past" data-mem hidden></span>' : past ? '<span class="tag past">w trasie</span>' : joined ? `<span class="tag">${ic('check')} jedziesz</span>` : full ? '<span class="tag full">brak miejsc</span>' : '<span class="tag open">dołącz</span>';
      const day = past0 ? d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }) : d.toDateString() === new Date().toDateString() ? 'Dziś' : d.toDateString() === new Date(Date.now() + 86400e3).toDateString() ? 'Jutro'
        : d.toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' });
      return `<article class="ride-card rich" data-id="${r.id}" tabindex="0" style="--i:${Math.min(i, 8)}">
        <div class="rc-trace" data-shape="${r.route_id || ''}"></div>
        <div class="body">
          <div class="rc-when"><b>${esc(day)}</b> ${past0 ? '' : d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}${r.visibility === 'link' ? ` <span class="rc-lock" title="Przejazd prywatny">${ic('lock')} prywatny</span>` : ''}</div>
          <h3>${esc(r.title)}</h3>
          <div class="meta"><span>${ic('map-pin')} ${esc(r.meet_name)}</span></div>
          ${r.route ? `<div class="meta"><span>${fmtKm(r.route.distance_m)}</span><span>${fmtTime(r.route.duration_s)}</span>${r.route.winkle ? winkles(+r.route.winkle) : ''}</div>` : ''}
          <div class="rc-foot"><span class="rc-org">${avatarHtml(r.organizer_profile?.display_name, r.organizer, r.organizer_profile?.avatar, 24)} ${esc(r.organizer_profile?.display_name || '?')}</span>
            <span class="rc-n">${ic('users')} ${n}${r.max_riders ? '/' + r.max_riders : ''}</span>${r.intercom === 'required' ? `<span class="rc-n" title="Interkom wymagany">${ic('headphones')}</span>` : ''}${state}</div>
        </div></article>`;
    }).join('');
    api.routeShapes(rides.map((r) => r.route_id)).then((m) => $$('[data-shape]', box).forEach((el) => { const g = m.get(el.dataset.shape); if (g) el.innerHTML = traceSvg(g, { w: 110, h: 130, pad: 14 }); })).catch(() => {});
    if (past0) rideCovers(rides.map((r) => r.id)).then((m) => $$('.ride-card', box).forEach((c) => { const v = m.get(c.dataset.id); if (!v) return; const t = $('[data-mem]', c); t.hidden = false; t.innerHTML = `${ic('images')} ${v.n}`; $('.rc-trace', c).insertAdjacentHTML('afterend', `<img class="rc-cover" src="${esc(v.src)}" alt="">`); c.classList.add('has-cover'); })).catch(() => {});
    $$('.ride-card', box).forEach((c) => { c.addEventListener('click', () => openRide(c.dataset.id)); c.addEventListener('keydown', (e) => { if (e.key === 'Enter') openRide(c.dataset.id); }); });
  } catch (e) {
    box.innerHTML = `<div class="notice">${esc(errMsg(e))}</div>`;
  }
}

function setTab(t) {
  R.tab = t;
  $$('#ride-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $('#ride-info').hidden = t !== 'info';
  $('#ride-chat').hidden = t !== 'chat';
  if (t === 'chat') { R.unread = 0; $('#chat-badge').hidden = true; scrollChat(); if (R.ride) markChatSeen(R.ride.id); }
  else R.map?.invalidateSize();
}

export async function openRide(id, tab = 'info') {
  $('#ride').hidden = false;
  history.pushState({ ride: id }, '');
  $('#ride-title').textContent = 'Przejazd';
  $('#ride-info').innerHTML = loading();
  $('#chat-msgs').innerHTML = '';
  setTab('info');
  try {
    R.ride = await api.getRide(id);
    renderRide();
    setTab(tab);
  } catch (e) {
    $('#ride-info').innerHTML = `<div class="notice">${esc(errMsg(e))}</div>`;
  }
}

export function closeRide(fromPop) {
  if ($('#ride').hidden) return;
  $('#ride').hidden = true;
  R.unsub?.(); R.unsub = null; stopSurvey();
  if ($('#fly-full')) stopFlyover();
  R.offCrew?.(); R.offCrew = null; unwatch();
  try { R.map?.stop(); R.map?.remove(); } catch { /* już usunięta */ } R.map = null; propLayer = null;
  R.ride = null;
  if (!fromPop && history.state?.ride) history.back();
  if (!$('#view-rides').hidden) loadRides();
  refreshFeed();
}

function isMember() {
  return R.ride?.ride_participants?.some((p) => p.user_id === R.ctx.user.id);
}

function renderRide() {
  const r = R.ride;
  const uid = R.ctx.user.id;
  R.names = {};
  r.ride_participants.forEach((p) => { R.names[p.user_id] = p.profile?.display_name || '?'; R.avatars[p.user_id] = p.profile?.avatar || null; });
  const member = isMember();
  const organizer = r.organizer === uid;
  const n = r.ride_participants.length;
  const full = r.max_riders && n >= r.max_riders;
  const route = r.route;
  $('#ride-title').textContent = r.title;

  const routeObj = route ? { coords: route.geometry, distance: route.distance_m, duration: route.duration_s } : null;
  const stops = route?.points?.stops || [];
  const must = [...(route?.kind === 'ab' ? stops.slice(1, -1) : []).map((s) => [s.lon, s.lat]), ...(route?.pois || []).map((p) => [p.lon, p.lat])];

  $('#ride-info').innerHTML = `
    ${meetScene(r)}
    ${route ? `<div class="big-stats">
      <div><b>${fmtKm(route.distance_m)}</b><span>dystans</span></div>
      <div><b>${fmtTime(route.duration_s)}</b><span>czas jazdy</span></div>
      <div><b>${traceOf(route.geometry).bends}</b><span>zakrętów</span></div>
      <div><b>${n}${r.max_riders ? `<i>/${r.max_riders}</i>` : ''}</b><span>${n === 1 ? 'osoba' : 'ekipa'}</span></div>
    </div>` : ''}
    ${member && r.finished_at ? '<div id="ride-rating"></div>' : ''}
    ${canFinish(r, uid) ? `<button class="btn primary block big" id="ride-finish">${ic('flag')} Zakończ przejazd</button>` : ''}
    ${r.finished_at ? '' : confirmPanel(r, member, organizer)}
    ${!member ? `<button class="btn primary block big" id="ride-join" ${full ? 'disabled' : ''}>${full ? 'Brak wolnych miejsc' : `${ic('motorbike')} Dołączam!`}</button>` : ''}
    <div id="ride-map"></div>
    ${route ? `${legend()}<div id="ride-pois"></div><div id="ride-elev"><div class="sk" style="height:150px"></div></div>` : ''}
    ${member ? liveCard(r) : ''}
    ${route ? `<div class="cta"><button class="btn nav-btn" id="nav-ride">${ic('navigation')} Nawiguj</button>
      <button class="btn" id="ride-fly">${ic('play')} Podgląd jazdy</button></div>
    <div class="tiles">
      <a target="_blank" rel="noopener" href="${googleMapsUrl(routeObj, must)}">${ic('map')}<span>Google</span></a>
      <a target="_blank" rel="noopener" href="${mapyComUrl(routeObj, must)}">${ic('map-pinned')}<span>Mapy.com</span></a>
      <button id="ride-gpx">${ic('download')}<span>GPX</span></button>
      <button id="ride-img">${ic('image-down')}<span>Obrazek</span></button>
    </div>
    <div class="section-title"><span>${ic('cloud-sun')} Pogoda w dniu wyjazdu</span></div>
    <div id="ride-wx"><div class="sk" style="height:118px"></div></div>` : ''}
    ${route && member ? '<div id="ride-mem"></div>' : ''}
    <div class="ride-gap"></div>
    <div class="card stack">
      <span class="vis-badge ${r.visibility === 'link' ? 'private' : 'public'}">${r.visibility === 'link' ? `${ic('lock')} PRZEJAZD PRYWATNY` : `${ic('globe')} PRZEJAZD PUBLICZNY`}</span>
      <div class="row between"><b>${ic('calendar')} ${esc(fmtDate(r.depart_at, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</b></div>
      <div>${ic('map-pin')} Zbiórka: <b>${esc(r.meet_name)}</b></div>
      <div class="row wrap">
        <button class="btn sm nav-btn" id="nav-meet">${ic('navigation')} Dojazd w aplikacji</button>
        <a class="btn sm" target="_blank" rel="noopener" href="${googleNavTo(r.meet_lat, r.meet_lon)}">Dojazd: Google</a>
        <a class="btn sm" target="_blank" rel="noopener" href="${mapyNavTo(r.meet_lat, r.meet_lon)}">Dojazd: Mapy.com</a>
      </div>
      <div class="muted small">Organizator: ${esc(r.organizer_profile?.display_name || '?')}</div>
      ${organizer ? `<div class="vis-label">Widoczność przejazdu</div>
        <div class="vis-seg" id="ride-vis">
          <button type="button" data-v="public" class="public ${r.visibility !== 'link' ? 'on' : ''}">${ic('globe')} Publiczny</button>
          <button type="button" data-v="link" class="private ${r.visibility === 'link' ? 'on' : ''}">${ic('lock')} Prywatny</button>
        </div>
        <p class="small muted" style="margin:0">${r.visibility === 'link' ? 'Widzą go tylko osoby z linkiem lub zaproszone.' : 'Widzą go wszyscy w aplikacji i mogą dołączyć.'}</p>` : ''}
      ${member ? `<button class="btn primary" id="ride-invite">${ic('mail')} Zaproś ekipę lub znajomych</button>` : ''}
      ${r.description ? `<p style="margin:0;white-space:pre-wrap">${esc(r.description)}</p>` : ''}
    </div>
    ${intercomCard(r, member, organizer)}
    ${route && member ? `<button class="btn block edit-route-btn" id="ride-edit-route">${organizer ? `${ic('pencil')} Edytuj trasę przejazdu` : `${ic('pencil')} Zaproponuj zmianę trasy`}</button>
    <button class="btn block edit-route-btn" id="ride-import">${ic('import')} ${organizer ? 'Wgraj inną trasę' : 'Zaproponuj trasę z linku lub pliku'}</button>` : ''}
    <div id="proposals"></div>
    <div class="section-title">${ic('users')} Uczestnicy</div>
    ${rolesCard(r, organizer)}
    <div class="people">${r.ride_participants.map((p) => `<span role="button" tabindex="0" data-who="${esc(p.user_id)}" class="person ${p.confirmed_at ? 'conf' : ''} ${p.user_id === r.leader ? 'lead' : ''}">${avatarHtml(p.profile?.display_name, p.user_id, p.profile?.avatar, 30)}<span>${p.confirmed_at ? `${ic('circle-check')} ` : soon(r) ? `${ic('hourglass')} ` : ''}${esc(p.profile?.display_name || '?')}${p.user_id === r.leader ? ' <span class="role lead">prowadzi</span>' : p.user_id === r.sweep ? ' <span class="role">zamyka</span>' : ''}${rankLine(p.profile?.settings) ? `<br><small class="rk-line">${esc(rankLine(p.profile.settings))}</small>` : ''}${p.profile?.bike || p.profile?.intercom ? `<br><small class="muted">${esc([p.profile?.bike, intercomText(p.profile)].filter(Boolean).join(' · '))}</small>` : ''}</span></span>`).join('')}</div>
    <div class="stack" style="margin-top:16px">
      ${member
        ? (organizer ? `<button class="btn" id="ride-remind">${ic('megaphone')} Przypomnij uczestnikom</button>` : `<button class="btn danger-outline" id="ride-leave">${ic('octagon-x')} Wypisz mnie z przejazdu</button>`)
        : ''}
      ${organizer || R.ctx.profile.is_admin ? '<button class="btn ghost danger" id="ride-delete">Usuń przejazd</button>' : ''}
    </div>`;

  fitScene($('#ride-info'));
  $$('[data-who]', $('#ride-info')).forEach((el) => {
    const open = () => { const p = r.ride_participants.find((x) => x.user_id === el.dataset.who); if (p) showRider(p.user_id, p.profile || {}); };
    el.addEventListener('click', open); el.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
  });

  // Mapa
  propLayer = null;
  R.offCrew?.(); R.offCrew = null;
  R.map?.remove();
  R.map = createMap($('#ride-map'));
  guardMap(R.map);
  const layer = L.layerGroup().addTo(R.map);
  if (route) {
    const line = drawTrace(layer, route.geometry);
    const s = route.geometry[0], e = route.geometry[route.geometry.length - 1];
    L.marker([s[1], s[0]], { icon: pinIcon('start') }).addTo(layer);
    if (route.kind === 'ab') L.marker([e[1], e[0]], { icon: pinIcon('end') }).addTo(layer);
    (route.pois || []).forEach((p) => {
      const c = CATEGORIES[p.cat] || CATEGORIES.history;
      L.marker([p.lat, p.lon], { icon: poiIcon(c.icon, c.color) }).bindTooltip(esc(p.name)).addTo(layer);
    });
    R.map.fitBounds(line.getBounds(), { padding: [20, 20], animate: false });
  } else R.map.setView([r.meet_lat, r.meet_lon], 12, { animate: false });
  L.marker([r.meet_lat, r.meet_lon], { icon: pinIcon('meet') }).bindTooltip('Zbiórka: ' + esc(r.meet_name)).addTo(layer);

  if (route) {
    let shots = [], sights = [];
    mountRidePois($('#ride-pois'), route, R.map, (l) => { sights = l; });
    if (member) mountMemories($('#ride-mem'), { ride: r.id, coords: route.geometry, title: r.title }, R.map, (l) => { shots = l; });
    loadRideElevation(r.id, route, R.map);
    rideWeather(route.geometry, route.duration_s, r.depart_at).then((w) => { const b = $('#ride-wx'); if (b && R.ride?.id === r.id) { b.innerHTML = weatherHtml(w); if (w.state === 'past') b.previousElementSibling.remove(); } })
      .catch(() => { const b = $('#ride-wx'); if (b) b.innerHTML = '<p class="small muted">Prognoza jest chwilowo niedostępna.</p>'; });
    $('#ride-fly').addEventListener('click', () => openFlyover(route.geometry, { title: r.title, color: bikeStyle(R.ctx.profile).color,
      pois: [...flyPhotos(shots), ...(route.pois || []).map((p, i) => ({ id: p.id || 'p' + i, name: p.name, lat: p.lat, lon: p.lon, icon: CATEGORIES[p.cat]?.icon })),
        ...sights.filter((p) => p.off < 1200).map((p) => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon, icon: CATEGORIES[p.cat]?.icon }))] }));
    $('#ride-img').addEventListener('click', () => shareCard({ name: r.title, coords: route.geometry, distance: route.distance_m, duration: route.duration_s, winkle: route.winkle,
      sub: `${fmtDate(r.depart_at, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}, ${r.meet_name}`.slice(0, 58), mascot: mascotSvg({ size: 220 }) }, { onSaved: () => toast('Obrazek zapisany') }).catch((e) => toast(errMsg(e), true)));
  }
  if (member) setupLive(r);
  $('#ride-finish')?.addEventListener('click', () => finish(r));
  $('#ride-invite')?.addEventListener('click', () => openInvite(r));
  $('#nav-meet')?.addEventListener('click', () => {
    navigator.geolocation.getCurrentPosition(
      (p) => startNav({ input: [[p.coords.longitude, p.coords.latitude], [r.meet_lon, r.meet_lat]], radiuses: [200, 300], prefs: { avoidHighways: false, avoidTolls: false }, title: 'Dojazd na zbiórkę: ' + r.meet_name }),
      () => toast('Zezwól na lokalizację, żeby nawigować', true), { enableHighAccuracy: true, timeout: 10000 });
  });
  $('#nav-ride')?.addEventListener('click', () => {
    const pts = route.points || {};
    const g = route.geometry;
    const input = pts.input?.length >= 2 ? pts.input : [g[0], ...shapingPoints(g, [], 20), g[g.length - 1]];
    const radiuses = pts.radiuses?.length === input.length ? pts.radiuses : input.map(() => 1500);
    startNav({ input, radiuses, prefs: { avoidHighways: true, avoidTolls: true }, title: r.title, people: member ? person : null });
  });
  $('#ride-roles')?.addEventListener('click', () => editRoles(r));
  $('#ride-import')?.addEventListener('click', () => openImport({ title: organizer ? 'Wgraj inną trasę' : 'Zaproponuj trasę', before: () => { closeRide(); R.ctx.editRoute(r, organizer); } }));
  $('#ride-edit-route')?.addEventListener('click', () => { const ride = r; closeRide(); R.ctx.editRoute(ride, organizer); });
  loadProposals();
  $('#ic-edit')?.addEventListener('click', () => editIntercom(r));
  $('#cardo-copy')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(r.cardo_link); toast('Link Cardo skopiowany 📋'); } catch { toast('Nie udało się skopiować', true); } });
  $$('#ride-vis button').forEach((b) => b.addEventListener('click', async () => {
    const v = b.dataset.v;
    if (v === (r.visibility || 'public')) return;
    try { await api.updateRide(r.id, { visibility: v }); r.visibility = v; renderRide(); toast(v === 'link' ? '🔒 Przejazd jest teraz prywatny' : '🌍 Przejazd jest teraz publiczny'); }
    catch (err) { toast(errMsg(err), true); }
  }));
  $('#ride-gpx')?.addEventListener('click', () => shareOrDownloadGpx(r.title, toGpx(r.title, routeObj, stops.slice(1, route.kind === 'ab' ? -1 : undefined), route.pois || [])));
  $('#ride-join')?.addEventListener('click', async () => {
    const mineIc = R.ctx.profile.intercom;
    if (r.intercom === 'required' && (!mineIc || mineIc === 'none')) {
      const ok = await confirmBox('Interkom wymagany', mineIc === 'none'
        ? 'Na tym przejeździe interkom jest wymagany, a w profilu masz „Nie mam interkomu”. Dołączyć mimo to?'
        : 'Na tym przejeździe interkom jest wymagany. Masz go? Ustaw markę w ⚙️ Ustawieniach, żeby inni wiedzieli, czy łatwo się połączycie.', 'Dołączam', false);
      if (!ok) return;
    }
    try { await api.joinRide(r.id, uid); toast('Jedziesz! Czat jest już dostępny.'); R.ride = await api.getRide(r.id); renderRide(); setTab('chat'); }
    catch (e) { toast(errMsg(e), true); }
  });
  $('#ride-leave')?.addEventListener('click', () => leave(r));
  $('#ride-leave-2')?.addEventListener('click', () => leave(r));
  $('#ride-confirm')?.addEventListener('click', () => confirm(r, true));
  $('#ride-unconfirm')?.addEventListener('click', () => confirm(r, false));
  $('#ride-remind')?.addEventListener('click', async () => {
    const when = fmtDate(r.depart_at, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const notYet = r.ride_participants.filter((p) => !p.confirmed_at && p.user_id !== uid).map((p) => p.profile?.display_name).filter(Boolean);
    const body = `⏰ Przypominam: „${r.title}” – ${when}, zbiórka: ${r.meet_name}.${notYet.length ? ` Czekam na potwierdzenie od: ${notYet.join(', ')}.` : ''} Potwierdźcie w aplikacji (Info → „Potwierdzam, jadę”) albo wypiszcie się, jeśli nie dacie rady 🙏`;
    try { await api.sendMessage(r.id, uid, body); toast('📣 Przypomnienie wysłane na czat'); setTab('chat'); }
    catch (e) { toast(errMsg(e), true); }
  });
  $('#ride-delete')?.addEventListener('click', async () => {
    if (!(await confirmBox('Usunąć przejazd?', 'Zniknie razem z czatem. Tego nie da się cofnąć.', 'Usuń', true))) return;
    try { await forgetFiles({ ride: r.id }); await api.deleteRide(r.id); toast('Przejazd usunięty'); closeRide(); }
    catch (e) { toast(errMsg(e), true); }
  });

  setupChat();
}

// Wysokości i przewyższenia; przesuwanie po wykresie pokazuje miejsce na mapie
async function loadRideElevation(id, route, map) {
  const box = $('#ride-elev');
  try {
    const el = await elevation(route.geometry);
    if (!box?.isConnected || R.ride?.id !== id) return;
    box.innerHTML = elevationHtml(el, route.geometry, route.distance_m);
    const pts = traceOf(route.geometry).pts;
    let dot = null;
    bindElevation(box, el, (f) => {
      if (f == null || R.map !== map) { dot?.remove(); dot = null; return; }
      const c = pts[Math.round(f * (pts.length - 1))];
      if (dot) dot.setLatLng([c[1], c[0]]);
      else dot = L.circleMarker([c[1], c[0]], { radius: 9, color: '#0B0C0F', weight: 3, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(map);
    });
  } catch { box?.remove(); }
}

// ---------------- Ekipa na żywo ----------------
const person = (id) => ({ name: (R.names[id] || 'Uczestnik') + (id === R.ride?.leader ? ' · prowadzi' : id === R.ride?.sweep ? ' · zamyka' : ''), avatar: R.avatars[id] || null });
function setupLive(r) {
  R.offCrew?.();
  watchRide(r.id, r.title);
  const offLayer = crewLayer(R.map, person);
  const paint = () => {
    const btn = $('#live-btn'), txt = $('#live-txt');
    if (!btn) return;
    const on = isSharing(r.id), list = crew().filter((c) => !c.stale);
    btn.innerHTML = on ? 'Wyłącz' : `${ic('locate-fixed')} Pokaż mnie`;
    btn.classList.toggle('primary', !on);
    $('#live-card').classList.toggle('on', on || list.length > 0);
    txt.textContent = list.length ? `Na mapie: ${list.map((c) => person(c.id).name + (c.dist != null ? ` (${fmtKm(c.dist)})` : '')).join(', ')}` : on ? 'Ekipa widzi Cię na mapie, dopóki aplikacja jest otwarta' : 'Zobaczcie się nawzajem na mapie';
  };
  const off = onCrew(paint);
  R.offCrew = () => { off(); offLayer(); };
  $('#live-btn').addEventListener('click', async (e) => {
    if (isSharing(r.id)) { stopSharing(); return paint(); }
    const ok = await confirmBox('Pokazać ekipie Twoją pozycję?', 'Zobaczą ją tylko uczestnicy tego przejazdu. Pozycja nie jest nigdzie zapisywana. Działa, gdy aplikacja jest otwarta na ekranie, i wyłączysz ją jednym stuknięciem.', 'Pokaż mnie');
    if (!ok) return;
    const b = $('#live-btn'); if (b) b.disabled = true;
    await startSharing(r.id, r.title, r.depart_at);
    if (b) b.disabled = false;
    paint();
  });
  paint();
}

// ---------------- Chat ----------------
const QUICK = ['Jestem na miejscu', 'Spóźnię się 10 min', 'Tankuję', 'Postój na kawę?', 'Wróciłem cało'];
async function finish(r) {
  const t = await finishRide(r); if (!t || R.ride?.id !== r.id) return;
  if (isSharing(r.id)) stopSharing();
  try { R.ride = await api.getRide(r.id); } catch { r.finished_at = t; }
  renderRide(); setTab('chat');
}
function setupQuick(show) {
  const box = $('#quick-msgs');
  box.hidden = !show;
  if (!show) return;
  box.innerHTML = `${canFinish(R.ride, R.ctx.user.id) ? `<button type="button" data-end>${ic('flag')} Zakończ przejazd</button>` : ''}<button type="button" data-loc>${ic('map-pin')} Moja pozycja</button>` + QUICK.map((q) => `<button type="button">${q}</button>`).join('');
  box.onclick = (e) => {
    const b = e.target.closest('button'); if (!b || !R.ride) return;
    if (b.dataset.end != null) { finish(R.ride); return; }
    const rideId = R.ride.id;
    if (b.dataset.loc == null) { api.sendMessage(rideId, R.ctx.user.id, b.textContent).catch((err) => toast(errMsg(err), true)); return; }
    navigator.geolocation?.getCurrentPosition((p) => api.sendMessage(rideId, R.ctx.user.id, `📍 Jestem tutaj: https://www.google.com/maps?q=${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`).catch((err) => toast(errMsg(err), true)),
      (err) => toast(err.code === 1 ? 'Zezwól na lokalizację, żeby wysłać pozycję' : 'Nie udało się ustalić pozycji. Spróbuj na otwartej przestrzeni.', true), { enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 });
  };
}

async function setupChat() {
  R.unsub?.(); R.unsub = null;
  const box = $('#chat-msgs');
  const form = $('#chat-form');
  if (!isMember()) {
    stopSurvey();
    box.innerHTML = `<div class="empty">${mascotSays('Czat jest tylko dla ekipy – dołącz do przejazdu, żeby pisać!', { mood: 'wink', cls: 'center' })}</div>`;
    form.hidden = true; setupQuick(false);
    return;
  }
  form.hidden = false; setupQuick(true);
  box.innerHTML = loading('Wczytuję wiadomości…');
  try {
    const msgs = await api.loadMessages(R.ride.id);
    msgs.forEach((m) => { if (m.profile?.display_name) R.names[m.user_id] = m.profile.display_name; if (m.profile?.avatar) R.avatars[m.user_id] = m.profile.avatar; });
    box.innerHTML = '';
    let lastDay = '';
    for (const m of msgs) lastDay = appendMsg(m, lastDay);
    box.dataset.lastDay = lastDay;
    scrollChat();
    startSurvey(R.ride, R.ctx.user.id, R.names).then(() => { if ($('#survey')?.dataset.form === '1') scrollChat(); });
    if (R.tab === 'chat' || window.innerWidth >= 1100) markChatSeen(R.ride.id);
    const rideId = R.ride.id;
    R.unsub = api.subscribeMessages(rideId, async (m) => {
      if (!R.ride || R.ride.id !== rideId) return;
      if (box.querySelector(`[data-mid="${m.id}"]`)) return;
      if (!R.names[m.user_id]) {
        // nowy uczestnik – odśwież listę imion
        try { const fresh = await api.getRide(rideId); fresh.ride_participants.forEach((p) => { R.names[p.user_id] = p.profile?.display_name; R.avatars[p.user_id] = p.profile?.avatar || null; }); } catch { /* ok */ }
      }
      box.dataset.lastDay = appendMsg(m, box.dataset.lastDay || '');
      placeSurvey();
      // ktoś inny zakończył przejazd: odśwież przejazd i pokaż ankietę
      if (m.body.startsWith(FINISH) && !R.ride.finished_at) {
        try { const f = await api.getRide(rideId); if (f.finished_at && R.ride?.id === rideId) { R.ride = f; const tab = R.tab; renderRide(); setTab(tab); if (tab !== 'chat' && window.innerWidth < 1100) { R.unread = 1; $('#chat-badge').textContent = 1; $('#chat-badge').hidden = false; } } } catch { /* pojawi się po ponownym otwarciu */ }
        return;
      }
      if (R.tab !== 'chat' && window.innerWidth < 1100) { R.unread++; $('#chat-badge').textContent = R.unread; $('#chat-badge').hidden = false; }
      else { scrollChat(); markChatSeen(rideId); }
    });
  } catch (e) {
    box.innerHTML = `<div class="notice">${esc(errMsg(e))}</div>`;
  }
}

function appendMsg(m, lastDay) {
  const box = $('#chat-msgs');
  const d = new Date(m.created_at);
  const day = d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  if (day !== lastDay) box.insertAdjacentHTML('beforeend', `<div class="day-sep">${esc(day)}</div>`);
  const mine = m.user_id === R.ctx.user.id;
  const bubble = `<div class="msg ${mine ? 'mine' : ''}">
    <div class="who">${mine ? 'Ty' : esc(R.names[m.user_id] || 'Uczestnik')}<span class="when">${d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}</span></div>
    <p>${linkify(esc(m.body))}</p></div>`;
  box.insertAdjacentHTML('beforeend', `<div class="msg-row ${mine ? 'mine' : ''}" data-mid="${m.id}"${m.body.startsWith(FINISH) ? ' data-finish' : ''}>${mine ? '' : avatarHtml(R.names[m.user_id], m.user_id, R.avatars[m.user_id], 28)}${bubble}</div>`);
  return day;
}

export function linkify(s) {
  return s.replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
}

function scrollChat() { const b = $('#chat-msgs'); requestAnimationFrame(() => { b.scrollTop = b.scrollHeight; }); }

async function sendChat(e) {
  e.preventDefault();
  const input = $('#chat-form input');
  const body = input.value.trim();
  if (!body || !R.ride) return;
  input.value = '';
  try { await api.sendMessage(R.ride.id, R.ctx.user.id, body); }
  catch (err) { input.value = body; toast(errMsg(err), true); }
}

// ---------------- Zaproszenia ----------------
export function inviteLink(ride) {
  return `${location.origin}${location.pathname}#join=${ride.invite_code}`;
}

export async function openInvite(ride) {
  const uid = R.ctx.user.id;
  const link = inviteLink(ride);
  const when = fmtDate(ride.depart_at, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const text = `🏍️ Jedziesz z nami? „${ride.title}” – ${when}, zbiórka: ${ride.meet_name}. Dołącz w Na Moto:`;
  let users = [], invited = [], members = [];
  try {
    [users, invited] = await Promise.all([api.approvedUsers(), api.rideInvites(ride.id)]);
    members = (ride.ride_participants || []).map((p) => p.user_id);
  } catch { /* lista osób opcjonalna */ }
  await crewReady();
  const crew = crewIds();
  const others = users.filter((u) => u.id !== uid && !members.includes(u.id)).sort((a, b) => crew.has(b.id) - crew.has(a.id));
  const free = new Set(others.filter((u) => !invited.includes(u.id)).map((u) => u.id));
  const crews = myCrews().map((c) => ({ ...c, left: c.ids.filter((i) => free.has(i)) }));
  const picked = new Set();
  const res = await modal(`<h3>${ic('mail')} Zaproś na przejazd</h3>
    <p class="small muted" style="margin:-6px 0 10px">${ride.visibility === 'link'
      ? `${ic('lock')} Przejazd prywatny – zobaczą go tylko osoby z tym linkiem albo zaproszone niżej.`
      : `${ic('globe')} Przejazd publiczny – widzą go wszyscy w aplikacji. Link przyda się, żeby zaprosić kogoś spoza listy.`}</p>
    <div class="stack inv-crews">${crews.map((c) => (c.left.length
      ? `<button type="button" class="btn block primary" data-result="crew:${c.id}">${ic('users')} Zaproś całą ekipę${crews.length > 1 ? ` „${esc(c.name)}”` : ''} (${c.left.length})</button>`
      : `<div class="inv-all">${ic('circle-check')} ${c.ids.every((i) => members.includes(i)) ? 'Cała ekipa już jedzie' : 'Cała ekipa jest już zaproszona'}${crews.length > 1 ? `: ${esc(c.name)}` : ''}</div>`)).join('')
      || `<button type="button" class="btn block" data-result="mkcrew">${ic('users')} Dodaj znajomych do ekipy</button><p class="small muted" style="margin:0">Gdy będą w Twojej ekipie, zaprosisz ich tu wszystkich jednym kliknięciem.</p>`}</div>
    <label>Link do przejazdu<div class="row"><input id="inv-link" readonly value="${esc(link)}"><button type="button" class="btn sm" id="inv-copy">Kopiuj</button></div></label>
    <div class="row wrap" style="margin:10px 0 4px">
      <button type="button" class="btn sm primary" id="inv-share">${ic('share-2')} Udostępnij…</button>
      <a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text + ' ' + link)}">WhatsApp</a>
      <a class="btn sm" href="sms:?&body=${encodeURIComponent(text + ' ' + link)}">SMS</a>
      <a class="btn sm" href="mailto:?subject=${encodeURIComponent('Zaproszenie: ' + ride.title)}&body=${encodeURIComponent(text + '\n' + link)}">E-mail</a>
    </div>
    <p class="small muted">Kto nie ma jeszcze konta, założy je z linku – po zatwierdzeniu przez admina od razu trafi do tego przejazdu.</p>
    ${others.length ? `<div class="section-title" style="margin-top:12px">${ic('users')} Zaproś z aplikacji</div>
      <div class="inv-list">${others.map((u) => `<label class="inv-user ${invited.includes(u.id) ? 'done' : ''}">
        ${avatarHtml(u.display_name, u.id, u.avatar, 34)}<span><b>${esc(u.display_name)}</b>${u.bike ? `<small>${esc(u.bike)}</small>` : ''}</span>
        ${invited.includes(u.id) ? '<span class="tag">zaproszony</span>' : `<input type="checkbox" data-u="${u.id}">`}</label>`).join('')}</div>` : ''}
    <div class="modal-actions"><button class="btn" data-result="">Zamknij</button>${others.some((u) => !invited.includes(u.id)) ? '<button class="btn primary" data-result="send" id="inv-send" disabled>Wyślij zaproszenia</button>' : ''}</div>`,
  {
    onOpen: (body) => {
      $('#inv-copy', body).addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(link); toast('Link skopiowany 📋'); }
        catch { $('#inv-link', body).select(); document.execCommand('copy'); toast('Link skopiowany 📋'); }
      });
      $('#inv-share', body).addEventListener('click', async () => {
        if (navigator.share) { try { await navigator.share({ title: ride.title, text, url: link }); } catch { /* anulowano */ } }
        else { try { await navigator.clipboard.writeText(text + ' ' + link); toast('Skopiowano zaproszenie – wklej je znajomym'); } catch { /* brak */ } }
      });
      $$('[data-u]', body).forEach((c) => c.addEventListener('change', () => {
        if (c.checked) picked.add(c.dataset.u); else picked.delete(c.dataset.u);
        const b = $('#inv-send', body); if (b) { b.disabled = !picked.size; b.textContent = picked.size ? `Wyślij zaproszenia (${picked.size})` : 'Wyślij zaproszenia'; }
      }));
    },
  });
  if (res === 'mkcrew') { R.ctx.goView('crew'); return; }
  if (res?.startsWith('crew:')) { picked.clear(); crews.find((c) => c.id === res.slice(5)).left.forEach((i) => picked.add(i)); }
  if (res && picked.size) {
    try { await api.inviteUsers(ride.id, [...picked], uid); toast(res === 'send' ? `Wysłano ${picked.size} ${picked.size === 1 ? 'zaproszenie' : picked.size < 5 ? 'zaproszenia' : 'zaproszeń'} 📨` : 'Cała ekipa dostała zaproszenie 📨'); }
    catch (e) { toast(errMsg(e), true); }
  }
}

export async function openInviteById(id) {
  try { const r = R.ride?.id === id ? R.ride : await api.getRide(id); await openInvite(r); }
  catch (e) { toast(errMsg(e), true); }
}

// ---------------- Interkom ----------------
function intercomCard(r, member, organizer) {
  const req = REQ[r.intercom || 'none'];
  const comp = compatibility(r.ride_participants.map((p) => p.profile));
  return `<div class="card stack ic-card">
    <div class="row between"><b>${ic('headphones')} Interkom</b><span class="ic-pill ${req.cls}">${req.icon} ${req.label}</span></div>
    ${r.cardo_link ? (member
      ? `<div class="cardo-box"><a class="btn primary" target="_blank" rel="noopener" href="${esc(r.cardo_link)}">${ic('headphones')} Link do połączenia Cardo</a><button class="btn sm" id="cardo-copy">Kopiuj</button></div>
         <p class="small muted" style="margin:0">Otwórz na telefonie z aplikacją Cardo Connect – dołączysz do grupy przejazdu.</p>`
      : `<p class="small muted" style="margin:0">${ic('headphones')} Jest link do grupy Cardo – zobaczysz go po dołączeniu.</p>`) : ''}
    ${r.intercom_note ? `<div class="small">${ic('radio')} ${esc(r.intercom_note)}</div>` : ''}
    <div class="ic-comp ${comp.level} small">${comp.html}</div>
    ${organizer ? `<button class="btn sm ghost" id="ic-edit">${ic('pencil')} Zmień ustawienia interkomu</button>` : ''}
  </div>`;
}

async function editIntercom(r) {
  let choice = r.intercom || 'none';
  const res = await modal(`<h3>${ic('headphones')} Interkom na przejeździe</h3>
    <div class="pill-radio" id="ic-req">${Object.entries(REQ).map(([k, v]) => `<label class="${v.cls}"><input type="radio" name="icx" value="${k}" ${k === choice ? 'checked' : ''}><span>${v.icon} ${v.label}</span></label>`).join('')}</div>
    <label style="margin-top:12px">${ic('headphones')} Link do połączenia Cardo<input id="ic-cardo" type="url" inputmode="url" value="${esc(r.cardo_link || '')}" placeholder="https://…"></label>
    <p class="small muted" style="margin:4px 0 10px">Utwórz grupę w aplikacji Cardo Connect, skopiuj link zaproszenia i wklej tutaj. Zobaczą go tylko uczestnicy.</p>
    <label>Inne info o łączności<input id="ic-note" maxlength="200" value="${esc(r.intercom_note || '')}" placeholder="np. Sena Mesh – kanał 3"></label>
    <div class="modal-actions"><button class="btn" data-result="">Anuluj</button><button class="btn primary" data-result="ok">Zapisz</button></div>`,
  { onOpen: (b) => $$('[name=icx]', b).forEach((x) => x.addEventListener('change', () => { choice = x.value; })) });
  if (res !== 'ok') return;
  const cardo = $('#ic-cardo').value.trim();
  if (cardo && !/^https:\/\//i.test(cardo)) return toast('Link Cardo musi zaczynać się od https://', true);
  const fields = { intercom: choice, cardo_link: cardo || null, intercom_note: $('#ic-note').value.trim() || null };
  try { await api.updateRide(r.id, fields); Object.assign(r, fields); renderRide(); toast('Zapisano ustawienia interkomu'); }
  catch (e) { toast(errMsg(e), true); }
}

// ---------------- Propozycje zmian trasy ----------------
let propLayer = null;
async function loadProposals() {
  const r = R.ride;
  const box = $('#proposals');
  if (!r || !box) return;
  let list = [];
  try { list = await api.listProposals(r.id); } catch { return; } // tabela może jeszcze nie istnieć
  if (R.ride?.id !== r.id) return;
  const uid = R.ctx.user.id;
  const organizer = r.organizer === uid || R.ctx.profile.is_admin;
  const pending = list.filter((p) => p.status === 'pending');
  const done = list.filter((p) => p.status !== 'pending').slice(0, 5);
  if (!list.length) { box.innerHTML = ''; return; }
  const base = r.route?.distance_m || 0;
  const row = (p) => {
    const d = ((p.route?.distance_m || 0) - base) / 1000;
    const status = p.status === 'accepted' ? `<span class="tag">${ic('circle-check')} przyjęta</span>` : p.status === 'rejected' ? `<span class="tag full">${ic('x')} odrzucona</span>` : `<span class="tag pend">${ic('hourglass')} czeka</span>`;
    return `<div class="prop ${p.status}" data-id="${p.id}">
      <div class="prop-head">${avatarHtml(p.profile?.display_name, p.author, p.profile?.avatar, 30)}
        <span><b>${esc(p.author === uid ? 'Ty' : p.profile?.display_name || 'Uczestnik')}</b><small>${fmtDate(p.created_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
        · ${fmtKm(p.route?.distance_m || 0)}${p.status === 'pending' ? ` (${d >= 0 ? '+' : ''}${Math.round(d)} km)` : ''}</small></span>${status}</div>
      ${p.note ? `<p>${esc(p.note)}</p>` : ''}
      ${p.status === 'pending' ? `<div class="row wrap">
        <button class="btn sm" data-prev="${p.id}">${ic('eye')} Pokaż na mapie</button>
        ${organizer ? `<button class="btn sm primary" data-acc="${p.id}">${ic('circle-check')} Akceptuj</button><button class="btn sm danger" data-rej="${p.id}">${ic('x')} Odrzuć</button>` : ''}
        ${p.author === uid && !organizer ? `<button class="btn sm ghost" data-wd="${p.id}">Wycofaj</button>` : ''}
      </div>` : ''}
    </div>`;
  };
  box.innerHTML = `<div class="section-title">${ic('square-pen')} Propozycje zmian trasy ${pending.length ? `<span class="badge">${pending.length}</span>` : ''}</div>
    ${pending.length ? pending.map(row).join('') : '<p class="small muted">Brak oczekujących propozycji.</p>'}
    ${done.length ? `<details class="prop-hist"><summary class="small muted">Historia (${done.length})</summary>${done.map(row).join('')}</details>` : ''}`;
  const find = (id) => list.find((p) => p.id === id);
  $$('[data-prev]', box).forEach((b) => b.addEventListener('click', () => previewProposal(find(b.dataset.prev))));
  $$('[data-acc]', box).forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmBox('Zaakceptować zmianę?', 'Trasa przejazdu zostanie podmieniona na proponowaną. Uczestnicy dostaną informację w czacie.', 'Akceptuj'))) return;
    try { await api.acceptProposal(b.dataset.acc); toast('✅ Trasa zaktualizowana'); R.ride = await api.getRide(r.id); renderRide(); }
    catch (e) { toast(errMsg(e), true); }
  }));
  $$('[data-rej]', box).forEach((b) => b.addEventListener('click', async () => {
    const res = await modal(`<h3>Odrzucić propozycję?</h3><label>Powód (opcjonalnie)<input id="rej-r" maxlength="200" placeholder="np. za daleko na jeden dzień"></label>
      <div class="modal-actions"><button class="btn" data-result="">Anuluj</button><button class="btn danger" data-result="ok">Odrzuć</button></div>`);
    if (res !== 'ok') return;
    try { await api.rejectProposal(b.dataset.rej, $('#rej-r').value.trim()); toast('Propozycja odrzucona'); loadProposals(); }
    catch (e) { toast(errMsg(e), true); }
  }));
  $$('[data-wd]', box).forEach((b) => b.addEventListener('click', async () => {
    try { await api.withdrawProposal(b.dataset.wd); toast('Propozycja wycofana'); loadProposals(); } catch (e) { toast(errMsg(e), true); }
  }));
}

function previewProposal(p) {
  if (!R.map || !p?.route?.geometry) return;
  if (propLayer) R.map.removeLayer(propLayer);
  propLayer = L.layerGroup().addTo(R.map);
  const ll = p.route.geometry.map((c) => [c[1], c[0]]);
  L.polyline(ll, { color: '#1B0F2E', weight: 9, opacity: 0.6 }).addTo(propLayer);
  const line = L.polyline(ll, { color: '#B388FF', weight: 5, dashArray: '10 8' }).addTo(propLayer);
  (p.route.pois || []).forEach((x) => L.circleMarker([x.lat, x.lon], { radius: 6, color: '#fff', weight: 2, fillColor: '#B388FF', fillOpacity: 1 }).bindTooltip(esc(x.name)).addTo(propLayer));
  R.map.fitBounds(line.getBounds(), { padding: [24, 24], animate: false });
  $('#ride-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
  toast('Fioletowa przerywana linia = proponowana trasa, pomarańczowa = obecna', false, 4500);
}

// ---------------- Potwierdzanie udziału ----------------
const soon = (r) => { const h = (new Date(r.depart_at) - Date.now()) / 3600e3; return h < 48 && h > -6; };
const confirmedCount = (r) => r.ride_participants.filter((p) => p.confirmed_at).length;

function confirmPanel(r, member, organizer) {
  if (!member || organizer) return '';
  const me = r.ride_participants.find((p) => p.user_id === R.ctx.user.id);
  if (new Date(r.depart_at) < Date.now() - 6 * 3600e3) return '';
  if (me?.confirmed_at) {
    return `<div class="confirm-panel ok"><span>${ic('circle-check')} Potwierdziłeś, że jedziesz</span><button class="btn sm ghost" id="ride-unconfirm">Cofnij</button></div>`;
  }
  return `<div class="confirm-panel ${soon(r) ? 'urgent' : ''}">
    <b>${soon(r) ? `${ic('clock')} Przejazd już niedługo – jedziesz?` : 'Potwierdź, że jedziesz'}</b>
    <div class="row"><button class="btn primary" id="ride-confirm">${ic('circle-check')} Potwierdzam, jadę</button><button class="btn danger-outline" id="ride-leave-2">${ic('octagon-x')} Nie dam rady</button></div>
  </div>`;
}

async function confirm(r, yes) {
  try {
    await api.confirmRide(r.id, R.ctx.user.id, yes);
    if (yes) await api.sendMessage(r.id, R.ctx.user.id, '✅ Potwierdzam – jadę!').catch(() => {});
    toast(yes ? '✅ Potwierdzone – do zobaczenia na zbiórce!' : 'Cofnięto potwierdzenie');
    if (R.ride?.id === r.id) { R.ride = await api.getRide(r.id); renderRide(); }
  } catch (e) { toast(errMsg(e), true); }
}

async function leave(r) {
  if (!(await confirmBox('Wypisać Cię z przejazdu?', 'Grupa dostanie informację na czacie, a Ty stracisz dostęp do czatu tego przejazdu. Możesz dołączyć ponownie, jeśli będą miejsca.', 'Wypisz mnie', true))) return;
  try {
    await api.sendMessage(r.id, R.ctx.user.id, '🚫 Rezygnuję z przejazdu – tym razem nie dam rady.').catch(() => {});
    await api.leaveRide(r.id, R.ctx.user.id);
    toast('Wypisano z przejazdu');
    if (R.ride?.id === r.id) { R.ride = await api.getRide(r.id); renderRide(); }
  } catch (e) { toast(errMsg(e), true); }
}

// Okno „Czy na pewno jedziesz?” (z przypomnienia lub dzwonka)
export async function askConfirm(rideId) {
  let r;
  try { r = R.ride?.id === rideId ? R.ride : await api.getRide(rideId); } catch { return; }
  const me = r.ride_participants.find((p) => p.user_id === R.ctx.user.id);
  if (!me || me.confirmed_at || r.organizer === R.ctx.user.id) return;
  const when = fmtDate(r.depart_at, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const res = await modal(`<div class="ask-confirm"><div class="ac-mascot">${mascotSvg({ size: 110, mood: 'alert' })}</div>
    <h3>${esc(r.title)}</h3>
    <p class="muted">${esc(when)}<br>${ic('map-pin')} Zbiórka: <b>${esc(r.meet_name)}</b></p>
    <p><b>Czy na pewno jedziesz?</b></p></div>
    <div class="stack">
      <button class="btn primary" data-result="yes">${ic('circle-check')} Tak, jadę!</button>
      <button class="btn danger-outline" data-result="no">${ic('octagon-x')} Nie dam rady – wypisz mnie</button>
      <button class="btn ghost" data-result="">Odpowiem później</button>
    </div>`);
  if (res === 'yes') await confirm(r, true);
  else if (res === 'no') await leave(r);
}

// ---------------- Kto prowadzi, kto zamyka ----------------
function rolesCard(r, organizer) {
  const who = (id) => r.ride_participants.find((p) => p.user_id === id);
  const L1 = who(r.leader), S1 = who(r.sweep);
  if (!L1 && !S1 && !organizer) return '';
  const slot = (p, t, icon) => `<div class="slot ${p ? '' : 'free'}">${p ? avatarHtml(p.profile?.display_name, p.user_id, p.profile?.avatar, 44) : `<span class="slot-ic">${ic(icon)}</span>`}<div><small>${t}</small><b>${p ? esc(p.profile?.display_name || '?') : 'nie wybrano'}</b></div></div>`;
  return `<div class="roles"><div class="slots">${slot(L1, 'Prowadzi grupę', /*ic*/ 'navigation')}${slot(S1, 'Zamyka grupę', /*ic*/ 'flag')}</div>
    ${organizer ? `<button class="btn sm" id="ride-roles">${L1 || S1 ? 'Zmień' : 'Wybierz, kto prowadzi'}</button>` : ''}</div>`;
}
async function editRoles(r) {
  const row = (name, val) => `<div class="whopick">${[{ user_id: '' }, ...r.ride_participants].map((p) => `<label><input type="radio" name="${name}" value="${esc(p.user_id)}" ${(val || '') === p.user_id ? 'checked' : ''}><span>${p.user_id ? `${avatarHtml(p.profile?.display_name, p.user_id, p.profile?.avatar, 28)} ${esc(p.profile?.display_name || '?')}` : 'Nikt'}</span></label>`).join('')}</div>`;
  const has = (id) => (r.ride_participants.some((p) => p.user_id === id) ? id : '');
  let lead = has(r.leader), sweep = has(r.sweep);
  const res = await modal(`<h3>${ic('navigation')} Szyk na trasie</h3><div class="vis-label">Kto prowadzi grupę?</div>${row('lead', lead)}
    <div class="vis-label">Kto zamyka grupę?</div>${row('sweep', sweep)}
    <p class="small muted">Prowadzący jedzie pierwszy i zna trasę. Zamykający pilnuje, żeby nikt nie został z tyłu.</p>
    <div class="modal-actions"><button class="btn" data-result="">Anuluj</button><button class="btn primary" data-result="ok">Zapisz</button></div>`, {
    onOpen: (b) => b.querySelectorAll('.whopick input').forEach((x) => x.addEventListener('change', () => {
      if (x.name === 'lead') lead = x.value; else sweep = x.value;
      // jedna osoba nie może jechać jednocześnie na początku i na końcu
      if (lead && lead === sweep) { const o = x.name === 'lead' ? 'sweep' : 'lead'; if (o === 'sweep') sweep = ''; else lead = ''; b.querySelector(`input[name="${o}"][value=""]`).checked = true; }
    })) });
  if (res !== 'ok') return;
  const fields = { leader: lead || null, sweep: sweep || null };
  if (fields.leader === (r.leader || null) && fields.sweep === (r.sweep || null)) return;
  try {
    await api.updateRide(r.id, fields); Object.assign(r, fields);
    const n = (id) => r.ride_participants.find((p) => p.user_id === id)?.profile?.display_name;
    const msg = [lead && `Prowadzi: ${n(lead)}`, sweep && `Zamyka: ${n(sweep)}`].filter(Boolean).join('. ');
    if (msg) api.sendMessage(r.id, R.ctx.user.id, `🧭 ${msg}`).catch(() => {});
    renderRide(); toast('Szyk zapisany');
  } catch (e) { toast(/leader|sweep|column|permission/i.test(e.message || '') ? 'Wybór prowadzącego jeszcze nie działa: admin musi uruchomić w Supabase plik 011.' : errMsg(e), true, 6000); }
}

// ---------------- Nowy przejazd ----------------
export async function newRide() {
  const w = await modal(`<h3>${ic('motorbike')} Nowy przejazd</h3><p class="muted">Skąd wziąć trasę?</p>
    <div class="pick">
      <button type="button" data-result="plan">${ic('map')}<span><b>Zaplanuj na mapie</b><small>Do celu albo pętla</small></span></button>
      <button type="button" data-result="import">${ic('import')}<span><b>Wgraj z Google Maps lub Mapy.com</b><small>Link albo plik GPX, KML</small></span></button>
      <button type="button" data-result="routes">${ic('star')}<span><b>Wybierz z moich tras</b><small>Zapisane wcześniej</small></span></button>
    </div>`);
  if (w === 'plan' || w === 'routes') R.ctx.goView(w);
  if (w === 'import') openImport({ ride: true, title: 'Trasa na przejazd' });
  return w;
}
