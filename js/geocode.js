// Wyszukiwanie miejsc (Photon / OpenStreetMap – bez klucza)
const PHOTON = 'https://photon.komoot.io';

function label(p) {
  const pr = p.properties;
  const main = pr.name || [pr.street, pr.housenumber].filter(Boolean).join(' ');
  const rest = [pr.city || pr.town || pr.village, pr.county, pr.country].filter((x) => x && x !== main);
  return { name: main || rest[0] || 'Punkt', sub: rest.slice(0, 2).join(', ') };
}

export async function search(q, near) {
  const u = new URL(PHOTON + '/api/');
  u.searchParams.set('q', q);
  u.searchParams.set('limit', '6');
  if (near) { u.searchParams.set('lat', near[1]); u.searchParams.set('lon', near[0]); }
  const res = await fetch(u);
  if (!res.ok) throw new Error('Wyszukiwarka niedostępna');
  const j = await res.json();
  return j.features.map((f) => ({ ...label(f), lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
}

export async function reverse(lon, lat) {
  try {
    const res = await fetch(`${PHOTON}/reverse?lat=${lat}&lon=${lon}&limit=1`);
    const j = await res.json();
    if (j.features?.length) return label(j.features[0]);
  } catch { /* offline */ }
  return { name: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, sub: '' };
}
