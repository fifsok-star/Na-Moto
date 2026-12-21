// Eksport trasy: Google Maps, Mapy.com, GPX.
// Nawigacje liczą trasę po swojemu, więc dodajemy punkty kształtujące,
// które „przyklejają” je do naszej krętej drogi.
import { shapingPoints } from './geo.js';

const ll = (p) => `${p[1].toFixed(6)},${p[0].toFixed(6)}`;

// Google Maps: max 9 punktów pośrednich (w przeglądarce mobilnej czasem tylko 3)
export function googleMapsUrl(route, mustStops = []) {
  const c = route.coords;
  const start = c[0], end = c[c.length - 1];
  const via = shapingPoints(c, mustStops, 9);
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  u.searchParams.set('origin', ll(start));
  u.searchParams.set('destination', ll(end));
  if (via.length) u.searchParams.set('waypoints', via.map(ll).join('|'));
  u.searchParams.set('travelmode', 'driving');
  return u.toString();
}

// Mapy.com: max 15 punktów pośrednich, format lon,lat oddzielone średnikami
export function mapyComUrl(route, mustStops = []) {
  const c = route.coords;
  const start = c[0], end = c[c.length - 1];
  const via = shapingPoints(c, mustStops, 15);
  const f = (p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  let url = `https://mapy.com/fnc/v1/route?mapset=outdoor&start=${f(start)}&end=${f(end)}&routeType=car_fast`;
  if (via.length) url += `&waypoints=${via.map(f).join(';')}`;
  return url;
}

// Nawigacja do miejsca zbiórki
export function googleNavTo(lat, lon) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=driving`;
}
export function mapyNavTo(lat, lon) {
  return `https://mapy.com/fnc/v1/route?end=${lon},${lat}&routeType=car_fast&navigate=true`;
}

const xml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

// GPX – do Calimoto, OsmAnd, Garmin, TomTom itd.
export function toGpx(name, route, stops = [], pois = []) {
  const wpts = [
    ...stops.map((s) => `<wpt lat="${s.lat}" lon="${s.lon}"><name>${xml(s.name || 'Punkt')}</name><type>stop</type></wpt>`),
    ...pois.map((p) => `<wpt lat="${p.lat}" lon="${p.lon}"><name>${xml(p.name)}</name><type>${xml(p.cat)}</type></wpt>`),
  ].join('\n  ');
  const via = shapingPoints(route.coords, stops.map((s) => [s.lon, s.lat]), 25);
  const rte = [route.coords[0], ...via, route.coords[route.coords.length - 1]]
    .map((p, i) => `<rtept lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}"><name>${i === 0 ? 'Start' : 'P' + i}</name></rtept>`).join('');
  const trk = route.coords.map((p) => `<trkpt lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Na Moto" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${xml(name)}</name></metadata>
  ${wpts}
  <rte><name>${xml(name)}</name>${rte}</rte>
  <trk><name>${xml(name)}</name><trkseg>${trk}</trkseg></trk>
</gpx>`;
}

export async function shareOrDownloadGpx(name, gpx) {
  const fname = (name || 'trasa').replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '_') + '.gpx';
  const file = new File([gpx], fname, { type: 'application/gpx+xml' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = fname;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
