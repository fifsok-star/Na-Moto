// Rangi: za kilometry, styl jazdy i zakręty. Liczone ze statystyk nawigacji Na Moto.
import { esc, modal } from './ui.js';
import { ic } from './icons.js';

// Styl to średnia z całej jazdy, a nie rekord prędkości: nie zachęcamy do wyścigów po drogach publicznych
export const RANKS = {
  km: { title: 'Kilometry', icon: /*ic*/ 'globe', unit: 'km', steps: [
    [0, 'Garażowy marzyciel'], [20, 'Bułki i z powrotem'], [100, 'Niedzielny kierowca'], [500, 'Rozgrzany silnik'], [1500, 'Pożeracz kilometrów'],
    [4000, 'Włóczykij'], [10000, 'Nomada'], [20000, 'Obieżyświat'], [40075, 'Dookoła świata']] },
  speed: { title: 'Styl jazdy', icon: /*ic*/ 'gauge', unit: 'km/h', steps: [
    [0, 'Podziwiacz widoków'], [30, 'Emeryt wyścigowy'], [42, 'Turysta z klasą'], [52, 'Płynny jak masło'], [62, 'Pan i władca trasy'], [75, 'Autostradowy ekspres']] },
  bends: { title: 'Zakręty', icon: /*ic*/ 'route', unit: 'zakr.', steps: [
    [0, 'Prosty człowiek'], [50, 'Uczeń winkla'], [300, 'Łowca zakrętów'], [1500, 'Pogromca serpentyn'], [5000, 'Król winkli']] },
};
const num = (v) => Math.round(v).toLocaleString('pl-PL');

/** { km, speed, bends } → { v, i, name, next, frac }; styl dopiero po 20 km, bo krótka średnia nic nie mówi */
export function ranksOf(st = {}) {
  const val = { km: +st.km || 0, bends: +st.bends || 0, speed: +st.km >= 20 && +st.h > 0 ? st.km / st.h : null };
  return Object.fromEntries(Object.entries(RANKS).map(([k, r]) => {
    const v = val[k];
    if (v == null) return [k, { v, i: -1, name: 'Po pierwszych 20 km', next: null, frac: 0 }];
    let i = 0; r.steps.forEach(([min], j) => { if (v >= min) i = j; });
    const next = r.steps[i + 1] || null;
    return [k, { v, i, name: r.steps[i][1], next, frac: next ? (v - r.steps[i][0]) / (next[0] - r.steps[i][0]) : 1 }];
  }));
}

/** Rangi zdobyte między dwoma stanami statystyk (styl może się zmieniać w obie strony, więc go nie liczymy jako awansu) */
export function newRanks(before, after) {
  const a = ranksOf(before), b = ranksOf(after);
  return ['km', 'bends'].filter((k) => b[k].i > a[k].i).map((k) => ({ ...RANKS[k], name: b[k].name }));
}

export function ranksHtml(st) {
  const r = ranksOf(st);
  return `<div class="ranks">${Object.entries(RANKS).map(([k, d]) => `<button type="button" class="rank" data-rank="${k}"><span class="rk-ic">${ic(d.icon)}</span><span class="rk-tx"><small>${d.title}</small><b>${esc(r[k].name)}</b>
    ${k !== 'speed' && r[k].next ? `<span class="rk-bar"><i style="width:${Math.max(3, Math.round(r[k].frac * 100))}%"></i></span><small>jeszcze ${num(Math.ceil(r[k].next[0] - r[k].v))} ${d.unit} do: ${esc(r[k].next[1])}</small>` : k === 'speed' ? `<small>${r[k].v == null ? 'średnia z całej jazdy' : `średnio ${num(r[k].v)} km/h w ruchu`}</small>` : '<small>najwyższa ranga</small>'}</span></button>`).join('')}</div>`;
}

export function showRanks(k, st) {
  const d = RANKS[k], r = ranksOf(st)[k];
  return modal(`<h3>${ic(d.icon)} ${d.title}</h3>
    ${k === 'speed' ? '<p class="small muted">Liczy się średnia z całej jazdy w ruchu, a nie prędkość maksymalna. Żadna z tych rang nie jest lepsza od innych.</p>' : ''}
    <ol class="rk-list">${d.steps.map(([min, name], i) => `<li class="${i === r.i ? 'now' : i < r.i && k !== 'speed' ? 'got' : ''}"><span>${i === r.i ? ic('star') : i < r.i && k !== 'speed' ? ic('check') : ic('circle')}</span><b>${esc(name)}</b><small>${min ? `od ${num(min)} ${d.unit}` : 'na start'}</small></li>`).join('')}</ol>
    <div class="modal-actions"><button class="btn primary" data-result="ok">Zamknij</button></div>`);
}

/** Krótka ranga przy uczestniku przejazdu */
export const rankLine = (settings) => { const st = settings?.stats; return st?.km >= 20 ? ranksOf(st).km.name : ''; };
