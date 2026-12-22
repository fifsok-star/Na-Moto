// Odczyt punktów trasy z linków Google Maps i Mapy.com oraz z plików GPX/KML (bez sieci)
// Punkt: { lon, lat, name?, via? } albo { name } (do wyszukania) albo { me: true } (moja lokalizacja)

const ok = (lon, lat) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
const latLon = (t) => { const m = String(t).trim().match(/^\(?\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/); return m && ok(+m[2], +m[1]) ? { lat: +m[1], lon: +m[2] } : null; };
const safeDecode = (t) => { try { return decodeURIComponent(t.replace(/\+/g, ' ')); } catch { return t; } };

/** Pierwszy link do mapy z wklejonego tekstu */
export function findLink(text) {
  const all = String(text).match(/https?:\/\/[^\s<>"]+/gi) || [];
  const u = all.map((x) => x.replace(/[),.;]+$/, '')).find((x) => source(x));
  return u || null;
}
export function source(url) {
  let h; try { h = new URL(url).hostname.toLowerCase(); } catch { return null; }
  if (/^(maps\.app\.goo\.gl|goo\.gl)$/.test(h)) return 'google-short';
  if (/^([a-z0-9-]+\.)*google\.(com?\.)?[a-z]{2,3}$/.test(h)) return 'google';
  if (/^([a-z0-9-]+\.)*mapy\.(com|cz)$/.test(h)) return /^\/s\//.test(new URL(url).pathname) ? 'mapy-short' : 'mapy';
  return null;
}

// ---------- Mapy.com: parametr rc (współrzędne w systemie 64-znakowym, kolejne jako różnice) ----------
const AB = '0ABCD2EFGH4IJKLMN6OPQRST8UVWXYZ-1abcd3efgh5ijklmn7opqrst9uvwxyz.';
export function decodeRc(str) {
  const a = [...str], out = [], c = [0, 0];
  let i = 0, k = 0;
  const num = (n) => { let r = 0; while (n--) { const v = i < a.length ? AB.indexOf(a[i++]) : -1; if (v < 0) throw new Error('Nie umiem odczytać punktów z tego linku'); r = r * 64 + v; } return r; };
  while (i < a.length) {
    const n = num(1);
    if ((n & 48) === 48) c[k] = (n & 15) * 2 ** 24 + num(4);
    else if ((n & 32) === 32) c[k] += (n & 15) * 4096 + num(2) - 32768;
    else c[k] += (n & 31) * 64 + num(1) - 1024;
    if (k) out.push({ lon: (c[0] * 360) / 2 ** 28 - 180, lat: (c[1] * 180) / 2 ** 28 - 90 });
    k = 1 - k;
  }
  return out;
}
function parseMapy(u) {
  const q = u.searchParams;
  const pair = (t) => { const m = String(t || '').split(',').map(Number); return ok(m[0], m[1]) ? { lon: m[0], lat: m[1] } : null; };
  if (u.pathname.includes('/fnc/')) {
    const s = pair(q.get('start')), e = pair(q.get('end'));
    const w = (q.get('waypoints') || '').split(';').map(pair).filter(Boolean).map((p) => ({ ...p, via: true }));
    if (e) return [s || { me: true }, ...w, e];
  }
  const rc = q.getAll('rc').join('');
  if (rc) return decodeRc(rc);
  const x = +q.get('x'), y = +q.get('y');
  if ((q.get('source') || q.get('id')) && ok(x, y) && q.has('x')) return [{ lon: x, lat: y }];
  return [];
}

// ---------- Google Maps ----------
// data=!4m..!1m5!… to drzewo: „!4m5” = węzeł, który obejmuje 5 następnych znaczników
function tree(data) {
  const t = data.split('!').filter(Boolean).map((x) => { const m = x.match(/^(\d+)([a-z])(.*)$/s); return m ? { id: +m[1], type: m[2], v: m[3] } : null; }).filter(Boolean);
  const read = (from, to) => { const out = []; let i = from; while (i < to) { const n = t[i++]; if (n.type === 'm') { const e = Math.min(to, i + (+n.v || 0)); n.c = read(i, e); i = e; } out.push(n); } return out; };
  return read(0, t.length);
}
const kid = (n, id) => n?.c?.find((x) => x.id === id && x.type === 'm');
const coordOf = (n) => { const lo = n?.c?.find((x) => x.id === 1 && x.type === 'd'), la = n?.c?.find((x) => x.id === 2 && x.type === 'd'); return lo && la && ok(+lo.v, +la.v) ? { lon: +lo.v, lat: +la.v } : null; };
function dataLegs(data) {
  const dir = kid(tree(data).find((n) => n.id === 4 && n.c), 4);
  if (!dir) return [];
  return dir.c.filter((n) => n.id === 1 && n.type === 'm').map((n) => ({
    at: coordOf(kid(n, 2)),
    vias: n.c.filter((x) => x.id === 3 && x.type === 'm').map((x) => coordOf(kid(x, 1))).filter(Boolean),
  }));
}
const place = (t) => { const s = safeDecode(t).trim(); if (!s || /^(my location|moja lokalizacja|twoja lokalizacja|current location)$/i.test(s)) return { me: true }; return latLon(s) || { name: s }; };

function parseGoogle(u) {
  const q = u.searchParams;
  if (q.has('continue')) return parseLink(q.get('continue')); // ekran zgody Google
  if (q.has('destination')) {
    const w = (q.get('waypoints') || '').split('|').filter(Boolean).map((t) => ({ ...place(t.replace(/^via:/, '')), via: true }));
    return [q.get('origin') ? place(q.get('origin')) : { me: true }, ...w, place(q.get('destination'))];
  }
  if (q.has('daddr')) {
    const d = q.get('daddr').split(/\s+to:\s*/i).filter(Boolean);
    return [q.get('saddr') ? place(q.get('saddr')) : { me: true }, ...d.map(place)];
  }
  const raw = u.pathname, data = (raw.match(/\/data=([^/?]*)/) || [])[1] || '';
  const dir = raw.match(/\/maps\/dir\/(.*)$/);
  if (dir) {
    const parts = dir[1].split('/');
    const end = parts.findIndex((p) => p.startsWith('@') || p.startsWith('data=') || p.startsWith('am='));
    let names = end >= 0 ? parts.slice(0, end) : parts;
    if (end < 0) while (names.length > 2 && names[names.length - 1] === '') names = names.slice(0, -1);
    const legs = dataLegs(safeDecode(data));
    const out = [];
    names.forEach((n, i) => {
      const p = place(n), leg = legs.length === names.length ? legs[i] : null;
      out.push(leg?.at ? { ...leg.at, ...(p.name ? { name: p.name } : {}) } : p);
      leg?.vias.forEach((v) => out.push({ ...v, via: true }));
    });
    return out;
  }
  const pin = safeDecode(data).match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  const nm = raw.match(/\/maps\/(?:place|search)\/([^/@]+)/);
  if (pin && ok(+pin[2], +pin[1])) return [{ lat: +pin[1], lon: +pin[2], ...(nm && !latLon(safeDecode(nm[1])) ? { name: safeDecode(nm[1]) } : {}) }];
  if (nm) return [place(nm[1])];
  const one = q.get('q') || q.get('query') || q.get('ll');
  return one ? [place(one.replace(/^loc:/, ''))] : [];
}

/** Pełny link → punkty; [] gdy nie ma w nim trasy ani miejsca */
export function parseLink(url) {
  let u; try { u = new URL(url); } catch { return []; }
  const s = source(url);
  const pts = s === 'google' ? parseGoogle(u) : s === 'mapy' ? parseMapy(u) : [];
  return pts.map((p) => (p.lon != null ? { ...p, lon: +p.lon.toFixed(6), lat: +p.lat.toFixed(6) } : p));
}

// ---------- GPX / KML ----------
export function parseTrackFile(text) {
  const x = new DOMParser().parseFromString(text, 'application/xml');
  if (x.getElementsByTagName('parsererror').length) throw new Error('To nie jest poprawny plik GPX ani KML');
  const all = (n, el = x) => [...el.getElementsByTagNameNS('*', n)];
  const pt = (e) => { const lat = parseFloat(e.getAttribute('lat')), lon = parseFloat(e.getAttribute('lon')); return ok(lon, lat) ? [lon, lat] : null; };
  const nameOf = (el) => [...(el?.children || [])].find((c) => c.localName === 'name')?.textContent.trim() || '';
  let line = [], stops = [], name = '';
  if (all('gpx').length) {
    const trks = all('trk').map((t) => ({ t, c: all('trkpt', t).map(pt).filter(Boolean) })).sort((a, b) => b.c.length - a.c.length);
    const rtes = all('rte').map((t) => ({ t, e: all('rtept', t) }));
    name = nameOf(all('metadata')[0]) || nameOf(trks[0]?.t) || nameOf(rtes[0]?.t);
    if (trks[0]?.c.length > 1) line = trks[0].c;
    const named = (e) => { const c = pt(e); return c && { lon: c[0], lat: c[1], name: nameOf(e) }; };
    stops = (rtes[0]?.e || []).map(named).filter(Boolean);
    if (!line.length && !stops.length) stops = all('wpt').map(named).filter(Boolean);
  } else if (all('kml').length) {
    name = nameOf(all('Document')[0]);
    const lines = all('LineString').map((l) => (all('coordinates', l)[0]?.textContent || '').trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((c) => ok(c[0], c[1])).map((c) => [c[0], c[1]])).filter((l) => l.length > 1);
    line = lines.sort((a, b) => b.length - a.length)[0] || [];
    if (!line.length) stops = all('Placemark').map((p) => { const c = (all('coordinates', all('Point', p)[0] || p)[0]?.textContent || '').trim().split(',').map(Number); return ok(c[0], c[1]) ? { lon: c[0], lat: c[1], name: nameOf(p) } : null; }).filter(Boolean);
  } else throw new Error('Obsługuję pliki GPX i KML');
  if (line.length < 2 && stops.length < 2) throw new Error('W tym pliku nie ma trasy');
  return { name: name.slice(0, 80), line, stops };
}
