// Wspomnienia: zdjęcia z drogi przypięte do przejazdu albo zapisanej trasy
/* global L */
import { $, $$, esc, toast, errMsg, confirmBox, fmtDate } from './ui.js';
import { ic } from './icons.js';
import { createMap, pinIcon } from './map.js';
import { drawTrace } from './trace.js';
import { nearestIndex, haversine } from './geo.js';
import { sb, sendMessage } from './supa.js';

const BUCKET = 'memories', MAX_BATCH = 20;
const V = { ctx: null, urls: new Map(), slots: {}, view: null };
export const initMemories = (ctx) => { V.ctx = ctx; };
const uid = () => V.ctx.user.id;
const missing = (e) => /schema cache|does not exist|PGRST20|42P01|Bucket not found/i.test(`${e?.code || ''} ${e?.message || ''}`);
const photos = (n) => `${n} ${n === 1 ? 'zdjęcie' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'zdjęcia' : 'zdjęć'}`;

// ---------------- Zdjęcie: miejsce i data z EXIF, potem zmniejszenie ----------------
/** Zwraca { lat, lon, at } z nagłówka JPEG; brak danych = puste pola */
export function readExif(buf) {
  const out = {};
  try {
    const d = new DataView(buf);
    if (d.getUint16(0) !== 0xffd8) return out;
    let o = 2;
    while (o + 4 < d.byteLength) {
      const mark = d.getUint16(o), len = d.getUint16(o + 2);
      if (mark === 0xffe1 && d.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = d.getUint16(t) === 0x4949;
        const u16 = (p) => d.getUint16(p, le), u32 = (p) => d.getUint32(p, le);
        const ifd = (p) => { const m = {}; for (let i = 0, n = u16(p); i < n; i++) { const e = p + 2 + i * 12; m[u16(e)] = e; } return m; };
        const rat = (p) => u32(p) / (u32(p + 4) || 1);
        const main = ifd(t + u32(t + 4));
        if (main[0x8769]) {
          const e = ifd(t + u32(main[0x8769] + 8))[0x9003];
          if (e) { let s = ''; for (let i = 0; i < 19; i++) s += String.fromCharCode(d.getUint8(t + u32(e + 8) + i)); const m = s.match(/(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/); if (m && +m[1] > 1990) out.at = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]); }
        }
        if (main[0x8825]) {
          const g = ifd(t + u32(main[0x8825] + 8));
          const deg = (e) => { const p = t + u32(e + 8); return rat(p) + rat(p + 8) / 60 + rat(p + 16) / 3600; };
          if (g[2] && g[4]) {
            const lat = deg(g[2]) * (g[1] && d.getUint8(g[1] + 8) === 83 ? -1 : 1), lon = deg(g[4]) * (g[3] && d.getUint8(g[3] + 8) === 87 ? -1 : 1);
            if (isFinite(lat) && isFinite(lon) && (lat || lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) Object.assign(out, { lat, lon });
          }
        }
        return out;
      }
      if ((mark & 0xff00) !== 0xff00 || mark === 0xffda) break;
      o += 2 + len;
    }
  } catch { /* uszkodzony nagłówek */ }
  return out;
}

async function shrink(file) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    const url = URL.createObjectURL(file);
    try { src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Tego pliku nie da się otworzyć jako zdjęcia')); i.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
  const w = src.width, h = src.height;
  const make = (max, q) => new Promise((res, rej) => {
    const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    c.toBlob((b) => (b ? res(b) : rej(new Error('Nie udało się przygotować zdjęcia'))), 'image/jpeg', q);
  });
  const out = [await make(1600, 0.82), await make(420, 0.75)];
  src.close?.();
  return out;
}

const here = () => new Promise((res) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude }), () => res(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }) : res(null)));

async function add(files, target, step) {
  const list = [...files].slice(0, MAX_BATCH);
  let ok = 0, noPlace = 0, now, fail = null;
  for (const [i, f] of list.entries()) {
    step(`Dodaję ${i + 1} z ${list.length}…`);
    try {
      const ex = readExif(await f.slice(0, 262144).arrayBuffer());
      const [big, small] = await shrink(f);
      let place = ex.lat != null ? { lat: ex.lat, lon: ex.lon } : null;
      const at = ex.at || new Date(f.lastModified || Date.now());
      // zdjęcie zrobione przed chwilą: przypnij tam, gdzie stoisz (o ile to okolice trasy)
      if (!place && Date.now() - at < 10 * 60e3) {
        if (now === undefined) now = await here();
        const c = now && target.coords?.length ? target.coords[nearestIndex(target.coords, [now.lon, now.lat])] : null;
        if (c && haversine(c, [now.lon, now.lat]) < 3000) place = now;
      }
      const path = `${uid()}/${crypto.randomUUID()}`, st = sb.storage.from(BUCKET), opt = { contentType: 'image/jpeg', cacheControl: '31536000' };
      const a = await st.upload(`${path}.jpg`, big, opt); if (a.error) throw a.error;
      const b = await st.upload(`${path}_t.jpg`, small, opt); if (b.error) throw b.error;
      const row = { path, taken_at: (at > new Date() ? new Date() : at).toISOString(), ...(place ? { lat: +place.lat.toFixed(6), lon: +place.lon.toFixed(6) } : {}), ...(target.ride ? { ride_id: target.ride } : { route_id: target.route }) };
      const { error } = await sb.from('memories').insert(row);
      if (error) { await st.remove([`${path}.jpg`, `${path}_t.jpg`]); throw error; }
      ok++; if (!place) noPlace++;
    } catch (e) { fail = e; if (missing(e)) break; }
  }
  if (ok && target.ride) sendMessage(target.ride, uid(), `📷 Dodałem ${photos(ok)} do wspomnień`).catch(() => {});
  if (fail) toast(missing(fail) ? 'Wspomnienia nie są jeszcze włączone: admin musi uruchomić w Supabase plik 013.' : `Dodane: ${ok} z ${list.length}. ${errMsg(fail)}`, true, 7000);
  else toast(noPlace ? `Dodane. ${photos(noPlace)} bez miejsca: stuknij i przypnij do trasy.` : files.length > MAX_BATCH ? `Dodałem pierwsze ${MAX_BATCH}, resztę dodaj za chwilę` : 'Zdjęcia dodane', false, 5500);
}

async function sign(list) {
  const need = list.filter((m) => !(V.urls.get(m.path)?.until > Date.now())).flatMap((m) => [`${m.path}.jpg`, `${m.path}_t.jpg`]);
  for (let i = 0; i < need.length; i += 200) {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(need.slice(i, i + 200), 6 * 3600);
    if (error) throw error;
    data.forEach((d) => { if (!d.signedUrl) return; const p = d.path.replace(/(_t)?\.jpg$/, ''); const u = V.urls.get(p) || {}; u[/_t\.jpg$/.test(d.path) ? 't' : 'f'] = d.signedUrl; u.until = Date.now() + 5 * 3600e3; V.urls.set(p, u); });
  }
}
const url = (m, k) => V.urls.get(m.path)?.[k] || '';

async function fetchList(t) {
  const { data, error } = await sb.from('memories').select('*, profile:profiles(display_name,avatar)').eq(t.ride ? 'ride_id' : 'route_id', t.ride || t.route).order('taken_at').limit(300);
  if (error) throw error;
  await sign(data);
  return data;
}

/** Okładki do listy minionych przejazdów: Map(ride_id → { n, src }) */
export async function rideCovers(ids) {
  const out = new Map(); if (!ids.length) return out;
  const { data, error } = await sb.from('memories').select('id, ride_id, path').in('ride_id', ids).order('taken_at').limit(1000);
  if (error) return out;
  data.forEach((m) => { const o = out.get(m.ride_id); if (o) o.n++; else out.set(m.ride_id, { n: 1, m }); });
  const covers = [...out.values()];
  await sign(covers.map((c) => c.m)); covers.forEach((c) => { c.src = url(c.m, 't'); });
  return out;
}

/** Przed usunięciem trasy lub przejazdu: skasuj swoje pliki, wpisy znikną razem z trasą */
export async function forgetFiles(t) {
  try {
    const { data } = await sb.from('memories').select('path').eq(t.ride ? 'ride_id' : 'route_id', t.ride || t.route).eq('user_id', uid());
    if (data?.length) await sb.storage.from(BUCKET).remove(data.flatMap((m) => [`${m.path}.jpg`, `${m.path}_t.jpg`]));
  } catch { /* brak zdjęć albo sieci */ }
}

// ---------------- Sekcja w przejeździe i w zapisanej trasie ----------------
/** target: { ride | route, coords, title }, layer: warstwa mapy na miniatury */
export async function mountMemories(box, target, layer, onList) {
  if (!box) return;
  const slot = target.ride ? 'ride' : 'route', token = {};
  V.slots[slot]?.off();
  let group = null;
  V.slots[slot] = { token, off: () => { try { group?.remove(); } catch { /* mapa usunięta */ } } };
  const alive = () => box.isConnected && V.slots[slot]?.token === token;
  let list = [], busy = '';
  const draw = () => {
    box.innerHTML = `<div class="section-title"><span>${ic('images')} Wspomnienia</span>${list.length > 1 ? `<button class="link" type="button" data-m="play">${ic('play')} Pokaz zdjęć</button>` : ''}</div>
      ${list.length ? `<div class="mem-grid">${list.map((m, i) => `<button type="button" data-i="${i}" aria-label="${esc(m.caption || `Zdjęcie ${i + 1}`)}"><img src="${esc(url(m, 't'))}" alt="" loading="lazy">${m.lat == null ? `<i title="Bez miejsca na mapie">${ic('map-pin-off')}</i>` : ''}</button>`).join('')}</div>` : `<p class="small muted mem-empty">${target.ride ? 'Przypnij zdjęcia z drogi. Zobaczy je cała ekipa tego przejazdu.' : 'Przypnij zdjęcia z tej trasy. Widzisz je tylko Ty.'}</p>`}
      <label class="btn block mem-add ${busy ? 'busy' : ''}">${ic('camera')} <span>${busy || 'Dodaj zdjęcia'}</span><input type="file" accept="image/*" multiple ${busy ? 'disabled' : ''}></label>`;
    $('input', box).addEventListener('change', async (e) => {
      const files = [...e.target.files]; if (!files.length) return;
      const step = (t) => { busy = t; if (alive()) { $('.mem-add', box).classList.add('busy'); $('.mem-add span', box).textContent = t; $('input', box).disabled = true; } };
      step('Przygotowuję…');
      await add(files, target, step);
      busy = ''; await load();
    });
    $$('[data-i]', box).forEach((b) => b.addEventListener('click', () => viewer(list, +b.dataset.i, target, load)));
    $('[data-m=play]', box)?.addEventListener('click', () => viewer(list, 0, target, load, true));
    // miniatury na mapie
    try { group?.remove(); } catch { /* mapa usunięta */ }
    if (layer) {
      group = L.layerGroup(list.map((m, i) => (m.lat == null ? null : L.marker([m.lat, m.lon], { icon: L.divIcon({ className: 'mem-mark', iconSize: null, html: `<img src="${esc(url(m, 't'))}" alt="">` }), zIndexOffset: 500, alt: 'Zdjęcie' }).on('click', () => viewer(list, i, target, load)))).filter(Boolean));
      group.addTo(layer);
    }
    onList?.(list);
  };
  const load = async () => {
    try { list = await fetchList(target); if (alive()) draw(); }
    catch (e) { if (!alive()) return; if (missing(e) && !V.ctx.profile.is_admin) box.innerHTML = ''; else box.innerHTML = `<div class="notice small">${missing(e) ? 'Wspomnienia ze zdjęciami czekają na włączenie: uruchom w Supabase plik 013_wspomnienia.sql.' : esc(errMsg(e))}</div>`; }
  };
  await load();
}

/** Zdjęcia jako „ciekawe miejsca” w podglądzie jazdy */
export const flyPhotos = (list) => (list || []).filter((m) => m.lat != null).map((m) => ({ photo: true, id: 'mem-' + m.id, name: m.caption || m.profile?.display_name || '', lat: m.lat, lon: m.lon, icon: `<img class="fly-photo" src="${esc(url(m, 't'))}" alt="">` }));

// ---------------- Oglądanie na pełnym ekranie ----------------
function viewer(list, i, target, reload, auto = false) {
  V.view?.();
  const el = document.createElement('section');
  el.id = 'mem-view'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Zdjęcie');
  document.body.appendChild(el);
  let timer = null, playing = auto, k = i;
  const close = () => { clearTimeout(timer); document.removeEventListener('keydown', key); el.remove(); V.view = null; };
  V.view = close;
  const go = (d) => { k = (k + d + list.length) % list.length; draw(); };
  const key = (e) => { if ($('#mem-pin') || e.target.matches?.('input')) return; if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
  document.addEventListener('keydown', key);
  const km = (m) => { if (m.lat == null || !target.coords?.length) return ''; const n = nearestIndex(target.coords, [m.lon, m.lat]); let d = 0; for (let j = 1; j <= n; j++) d += haversine(target.coords[j - 1], target.coords[j]); return `${Math.round(d / 1000)}. km trasy`; };
  function draw() {
    clearTimeout(timer);
    const m = list[k]; if (!m) return close();
    const mineIs = m.user_id === uid();
    el.innerHTML = `<div class="mv-img ${playing ? 'play' : ''}"><img class="mv-bg" src="${esc(url(m, 't'))}" alt=""><img class="mv-main" src="${esc(url(m, 'f'))}" alt="${esc(m.caption || 'Zdjęcie z trasy')}" draggable="false"></div>
      <header class="mv-top"><span>${k + 1} / ${list.length}</span><span class="row">${list.length > 1 ? `<button class="icon-btn" data-a="play" aria-label="${playing ? 'Zatrzymaj pokaz' : 'Pokaz zdjęć'}">${ic(playing ? 'pause' : 'play')}</button>` : ''}<button class="icon-btn" data-a="save" aria-label="Zapisz zdjęcie">${ic('download')}</button><button class="icon-btn" data-a="x" aria-label="Zamknij">${ic('x')}</button></span></header>
      ${list.length > 1 && !playing ? `<button class="icon-btn mv-prev" data-a="prev" aria-label="Poprzednie">${ic('chevron-left')}</button><button class="icon-btn mv-next" data-a="next" aria-label="Następne">${ic('chevron-right')}</button>` : ''}
      <footer class="mv-cap">${m.caption ? `<b>${esc(m.caption)}</b>` : ''}<small>${[esc(m.profile?.display_name || ''), fmtDate(m.taken_at, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }), km(m)].filter(Boolean).join(' · ')}</small>
        ${mineIs && !playing ? `<div class="mv-edit"><input maxlength="200" value="${esc(m.caption || '')}" placeholder="Dodaj podpis" aria-label="Podpis"><button class="btn sm" data-a="cap">Zapisz</button></div><div class="mv-edit"><button class="btn sm" data-a="pin">${ic('map-pin')} ${m.lat == null ? 'Przypnij do trasy' : 'Zmień miejsce'}</button><button class="btn sm danger" data-a="del">${ic('trash-2')} Usuń</button></div>` : ''}</footer>`;
    if (playing) { const im = $('.mv-main', el); const next = () => { clearTimeout(timer); timer = setTimeout(() => { if (k === list.length - 1) { playing = false; k = 0; draw(); } else go(1); }, 4200); }; if (im.complete) next(); else { im.onload = next; im.onerror = next; } }
    const nx = list[(k + 1) % list.length]; if (nx !== m) new Image().src = url(nx, 'f');
  }
  const upd = async (m, patch, msg) => { const { error } = await sb.from('memories').update(patch).eq('id', m.id); if (error) return toast(errMsg(error), true); Object.assign(m, patch); draw(); toast(msg); reload(); };
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a, m = list[k];
    if (!a) { if (playing) { playing = false; draw(); } return; }
    if (a === 'x') close();
    else if (a === 'prev') go(-1); else if (a === 'next') go(1);
    else if (a === 'play') { playing = !playing; draw(); }
    else if (a === 'cap') upd(m, { caption: $('.mv-edit input', el).value.trim() || null }, 'Podpis zapisany');
    else if (a === 'pin') pinPicker(m, target, (p) => upd(m, p, 'Przypięte do trasy'));
    else if (a === 'save') savePhoto(m);
    else if (a === 'del') {
      close(); // okno potwierdzenia jest pod podglądem
      if (!(await confirmBox('Usunąć zdjęcie?', 'Zniknie dla wszystkich i nie da się tego cofnąć.', 'Usuń', true))) return viewer(list, k, target, reload);
      const { error } = await sb.from('memories').delete().eq('id', m.id);
      if (error) return toast(errMsg(error), true);
      sb.storage.from(BUCKET).remove([`${m.path}.jpg`, `${m.path}_t.jpg`]).catch(() => {});
      toast('Zdjęcie usunięte'); reload();
    }
  });
  let x0 = null;
  el.addEventListener('pointerdown', (e) => { x0 = e.target.closest('button,input') ? null : e.clientX; });
  el.addEventListener('pointerup', (e) => { if (x0 == null || list.length < 2) return; const d = e.clientX - x0; x0 = null; if (Math.abs(d) > 45) go(d < 0 ? 1 : -1); });
  draw();
}

async function savePhoto(m) {
  try {
    const b = await (await fetch(url(m, 'f'))).blob(), f = new File([b], 'na-moto-wspomnienie.jpg', { type: 'image/jpeg' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) return await navigator.share({ files: [f] });
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { if (e.name !== 'AbortError') toast('Nie udało się pobrać zdjęcia', true); }
}

// Wybór miejsca: stuknij mapę albo przeciągnij pinezkę
function pinPicker(m, target, done) {
  const el = document.createElement('section'); el.id = 'mem-pin';
  el.innerHTML = `<div class="mp-map"></div><div class="mp-bar"><b>Gdzie zrobione?</b><small>Stuknij miejsce na mapie albo przesuń pinezkę</small><div class="row"><button class="btn" data-p="x">Anuluj</button><button class="btn primary" data-p="ok">Przypnij tutaj</button></div></div>`;
  document.body.appendChild(el);
  const map = createMap($('.mp-map', el)), c = target.coords || [], mid = c[Math.floor(c.length / 2)];
  const layer = L.layerGroup().addTo(map);
  if (c.length) { const line = drawTrace(layer, c); map.fitBounds(line.getBounds(), { padding: [40, 40], animate: false }); }
  const start = m.lat != null ? [m.lat, m.lon] : mid ? [mid[1], mid[0]] : map.getCenter();
  if (m.lat != null) map.setView(start, 14, { animate: false });
  const pin = L.marker(start, { icon: pinIcon('stop'), draggable: true, autoPan: true }).addTo(map);
  map.on('click', (e) => pin.setLatLng(e.latlng));
  const close = () => { try { map.stop(); map.remove(); } catch { /* już usunięta */ } el.remove(); };
  $('[data-p=x]', el).addEventListener('click', close);
  $('[data-p=ok]', el).addEventListener('click', () => { const p = pin.getLatLng(); close(); done({ lat: +p.lat.toFixed(6), lon: +p.lng.toFixed(6) }); });
}
