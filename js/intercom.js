// Interkomy: marki, wymagania przejazdu i podpowiedź o łączności w grupie
import { ic } from './icons.js';
import { esc } from './ui.js';

export const BRANDS = [
  { id: 'cardo', label: 'Cardo', group: 'DMC' },
  { id: 'sena', label: 'Sena', group: 'Mesh' },
  { id: 'interphone', label: 'Interphone' },
  { id: 'midland', label: 'Midland' },
  { id: 'freedconn', label: 'FreedConn' },
  { id: 'lexin', label: 'Lexin' },
  { id: 'noeci', label: 'Noeci GoCom' },
  { id: 'other', label: 'Inny' },
  { id: 'none', label: 'Nie mam interkomu' },
];

export const REQ = {
  none: { label: 'Nie wymagany', icon: ic('volume-x'), cls: 'none' },
  nice: { label: 'Mile widziany', icon: ic('headphones'), cls: 'nice' },
  required: { label: 'Wymagany', icon: ic('headphones'), cls: 'required' },
};

export const brandLabel = (id) => BRANDS.find((b) => b.id === id)?.label || '';

export function intercomText(p) {
  if (!p?.intercom) return '';
  if (p.intercom === 'none') return 'bez interkomu';
  return `${brandLabel(p.intercom)}${p.intercom_model ? ' ' + p.intercom_model : ''}`;
}

export function brandOptions(selected) {
  return `<option value="">– nie podano –</option>` + BRANDS.map((b) => `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${esc(b.label)}</option>`).join('');
}

// Podsumowanie, czy uczestnicy łatwo połączą się w grupę
export function compatibility(profiles) {
  const withI = profiles.filter((p) => p?.intercom && p.intercom !== 'none');
  const without = profiles.filter((p) => p?.intercom === 'none').length;
  const unknown = profiles.filter((p) => !p?.intercom).length;
  const counts = {};
  withI.forEach((p) => { counts[p.intercom] = (counts[p.intercom] || 0) + 1; });
  const brands = Object.keys(counts);
  const list = brands.map((b) => `${brandLabel(b)} ×${counts[b]}`).join(', ');
  const lines = [];
  let level = 'ok';
  if (!withI.length) {
    lines.push('Nikt jeszcze nie podał interkomu w profilu.');
    level = 'unknown';
  } else if (brands.length === 1) {
    const b = BRANDS.find((x) => x.id === brands[0]);
    lines.push(b?.group
      ? 'circle-check|' + `Wszyscy z interkomem mają ${b.label} (${counts[brands[0]]}) – połączycie się w jedną grupę ${b.group}, jeśli modele ją obsługują.`
      : 'circle-check|' + `Wszyscy z interkomem mają ${b?.label || 'tę samą markę'} – łączenie powinno być proste.`);
  } else {
    level = 'warn';
    lines.push('triangle-alert|' + `Różne marki: ${list}. Grupa Cardo DMC / Sena Mesh działa tylko w obrębie jednej marki – między markami zwykle zostaje połączenie Bluetooth w parach.`);
  }
  if (without) { lines.push('volume-x|' + `Bez interkomu: ${without}`); if (level === 'ok') level = 'warn'; }
  if (unknown) lines.push('circle-help|' + `Nie podali interkomu: ${unknown}`);
  return { level, html: lines.map((l) => { const m = l.match(/^([a-z-]+)\|(.*)$/s); return `<div>${m ? ic(m[1]) + ' ' + esc(m[2]) : esc(l)}</div>`; }).join('') };
}
