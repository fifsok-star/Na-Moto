// Zakończenie przejazdu i mini ankieta na czacie: ocena trasy 1–5, tempo, co było najlepsze
import { $, $$, esc, toast, errMsg, confirmBox } from './ui.js';
import { ic } from './icons.js';
import { sb } from './supa.js';

const V = { ride: null, uid: null, names: {}, list: [], stop: null, edit: false, draft: null };
export const FINISH = '🏁 Koniec przejazdu!';
const PACE = { slow: 'Za wolno', ok: 'W sam raz', fast: 'Za szybko' };
const BEST = { bends: 'Zakręty', views: 'Widoki', crew: 'Ekipa', stops: 'Postoje', road: 'Asfalt', weather: 'Pogoda' };
const WORDS = ['', 'Słabo', 'Tak sobie', 'W porządku', 'Bardzo fajna', 'Petarda!'];
const missing = (e) => /schema cache|does not exist|PGRST20|42P01|42883/i.test(`${e?.code || ''} ${e?.message || ''}`);
const skipKey = () => `nm_rate_skip_${V.uid}_${V.ride.id}`;
const skipped = () => { try { return !!localStorage.getItem(skipKey()); } catch { return false; } };
const mine = () => V.list.find((x) => x.user_id === V.uid);
const nf = (n) => n.toFixed(1).replace('.', ',');
const stars = (n) => `<span class="sv-stars" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= Math.round(n) ? 'on' : ''}">${ic('star')}</i>`).join('')}</span>`;

export const canFinish = (r, uid) => !r.finished_at && new Date(r.depart_at) <= Date.now() && [r.organizer, r.leader, r.sweep].includes(uid) && r.ride_participants.some((p) => p.user_id === uid);

/** Zwraca czas zakończenia albo null */
export async function finishRide(r) {
  if (!(await confirmBox('Zakończyć przejazd?', 'Cała grupa dostanie na czacie ankietę z oceną trasy. Tego nie da się cofnąć.', 'Zakończ'))) return null;
  const { data, error } = await sb.rpc('finish_ride', { rid: r.id });
  if (error) { toast(missing(error) ? 'Zakończenie przejazdu jeszcze nie działa: admin musi uruchomić w Supabase plik 016.' : errMsg(error), true, 6000); return null; }
  return data;
}

export function stopSurvey() { V.stop?.(); V.stop = null; V.ride = null; }

/** Ankieta na czacie zakończonego przejazdu */
export async function startSurvey(ride, uid, names) {
  if (V.ride?.id !== ride.id) { stopSurvey(); V.draft = null; V.edit = false; V.list = []; }
  Object.assign(V, { ride, uid, names });
  if (!ride.finished_at) return;
  if (!V.stop) {
    const ch = sb.channel('rate-' + ride.id).on('postgres_changes', { event: '*', schema: 'public', table: 'ride_ratings', filter: `ride_id=eq.${ride.id}` }, load).subscribe();
    V.stop = () => sb.removeChannel(ch);
  }
  await load();
}
async function load() {
  const id = V.ride?.id; if (!id) return;
  const { data, error } = await sb.from('ride_ratings').select('user_id, stars, pace, best, again, note').eq('ride_id', id);
  if (error || V.ride?.id !== id) return;
  V.list = data; draw();
}

function draw() {
  const box = $('#chat-msgs'); if (!box || !V.ride) return;
  const old = $('#survey'), form = !mine() || V.edit;
  // nie przerywaj wypełniania, gdy ktoś inny właśnie ocenił
  if (!(form && old?.dataset.form === '1')) {
    old?.remove();
    const el = document.createElement('section');
    el.id = 'survey'; el.className = 'survey'; el.dataset.form = form && !(skipped() && !V.edit) ? '1' : '0';
    if (el.dataset.form === '1') bindForm(el); else el.innerHTML = resultHtml();
    box.append(el);
    $('[data-s=edit]', el)?.addEventListener('click', () => { V.edit = true; V.draft = null; draw(); });
  }
  placeSurvey();
  const info = $('#ride-rating'); if (info) { info.innerHTML = V.list.length ? `<div class="card sv-info"><b>Ocena trasy</b>${stars(avg())}<b class="sv-avg">${nf(avg())}</b><span class="muted small">${count()}</span></div>` : ''; }
}
/** Nieoceniona ankieta stoi na końcu czatu, a wyniki przy wiadomości o zakończeniu */
export function placeSurvey() {
  const el = $('#survey'), box = $('#chat-msgs'); if (!el || !box) return;
  const end = $('[data-finish]', box);
  if (el.dataset.form !== '1' && end) { if (end.nextElementSibling !== el) end.after(el); return; }
  if (box.lastElementChild !== el && !el.contains(document.activeElement)) { const near = box.scrollHeight - box.scrollTop - box.clientHeight < 200; box.append(el); if (near) box.scrollTop = box.scrollHeight; }
}

const avg = () => V.list.reduce((a, x) => a + x.stars, 0) / V.list.length;
const count = () => { const all = V.ride.ride_participants.length; return `${V.list.length} z ${Math.max(all, V.list.length)} oceniło`; };

function resultHtml() {
  const L = V.list, me = mine();
  const btn = `<button type="button" class="btn sm" data-s="edit">${me ? 'Zmień moją ocenę' : 'Oceń trasę'}</button>`;
  if (!L.length) return `<h3>Jak trasa?</h3><p class="small muted">Nikt jeszcze nie ocenił.</p>${btn}`;
  const paces = Object.entries(PACE).map(([k, l]) => [l, L.filter((x) => x.pace === k).length]).filter((x) => x[1]);
  const best = Object.entries(BEST).map(([k, l]) => [l, L.filter((x) => x.best?.includes(k)).length]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
  const again = L.filter((x) => x.again === true).length, asked = L.filter((x) => x.again != null).length;
  return `<h3>Ocena trasy</h3><div class="sv-sum"><b class="sv-big">${nf(avg())}<small>/5</small></b><span>${stars(avg())}<small class="muted">${count()}</small></span></div>
    ${paces.length ? `<div class="sv-line"><span>Tempo</span><div>${paces.map(([l, n]) => `<span class="sv-tag">${l} <b>${n}</b></span>`).join('')}</div></div>` : ''}
    ${best.length ? `<div class="sv-line"><span>Najlepsze</span><div>${best.map(([l, n]) => `<span class="sv-tag">${l} <b>${n}</b></span>`).join('')}</div></div>` : ''}
    ${asked ? `<div class="sv-line"><span>Powtórka</span><div>${again} z ${asked} na tak</div></div>` : ''}
    ${L.filter((x) => x.note).map((x) => `<p class="sv-note"><b>${esc(x.user_id === V.uid ? 'Ty' : V.names[x.user_id] || 'Uczestnik')}</b> ${esc(x.note)}</p>`).join('')}${btn}`;
}

function bindForm(el) {
  const me = mine();
  const d = V.draft ||= me ? { stars: me.stars, pace: me.pace, best: [...(me.best || [])], again: me.again, note: me.note || '' } : { stars: 0, pace: null, best: [], again: null, note: '' };
  const pick = (name, k, l, on) => `<button type="button" data-${name}="${k}" class="${on ? 'on' : ''}" aria-pressed="${on}">${l}</button>`;
  el.innerHTML = `<h3>Jak trasa?</h3>
    <div class="sv-rate" role="radiogroup" aria-label="Ocena trasy od 1 do 5">${[1, 2, 3, 4, 5].map((i) => `<button type="button" role="radio" data-star="${i}" aria-label="${i} z 5, ${WORDS[i]}">${ic('star')}</button>`).join('')}</div>
    <p class="sv-word" aria-live="polite"></p>
    <div class="sv-more"><div class="sv-q">Tempo</div><div class="sv-chips">${Object.entries(PACE).map(([k, l]) => pick('pace', k, l, d.pace === k)).join('')}</div>
      <div class="sv-q">Co było najlepsze?</div><div class="sv-chips">${Object.entries(BEST).map(([k, l]) => pick('best', k, l, d.best.includes(k))).join('')}</div>
      <div class="sv-q">Jedziemy tam jeszcze raz?</div><div class="sv-chips">${pick('again', '1', 'Tak', d.again === true)}${pick('again', '0', 'Raczej nie', d.again === false)}</div>
      <input class="sv-note-in" maxlength="300" placeholder="Dopisz coś od siebie (opcjonalnie)" aria-label="Komentarz" value="${esc(d.note)}"></div>
    <div class="row sv-act"><button type="button" class="btn ghost" data-s="skip">${me ? 'Anuluj' : 'Pomiń'}</button><button type="button" class="btn primary" data-s="send">Wyślij ocenę</button></div>`;
  const paint = () => {
    $$('[data-star]', el).forEach((b) => { b.classList.toggle('on', +b.dataset.star <= d.stars); b.setAttribute('aria-checked', String(+b.dataset.star === d.stars)); });
    $('.sv-word', el).textContent = d.stars ? `${d.stars}/5 · ${WORDS[d.stars]}` : 'Stuknij gwiazdkę, od 1 do 5';
    $('.sv-more', el).hidden = !d.stars; $('[data-s=send]', el).disabled = !d.stars;
    $$('[data-pace]', el).forEach((b) => mark(b, d.pace === b.dataset.pace)); $$('[data-best]', el).forEach((b) => mark(b, d.best.includes(b.dataset.best))); $$('[data-again]', el).forEach((b) => mark(b, d.again === (b.dataset.again === '1')));
  };
  const mark = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
  $('.sv-note-in', el).addEventListener('input', (e) => { d.note = e.target.value; });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const s = b.dataset;
    if (s.star) { const first = !d.stars; d.stars = +s.star; paint(); if (first) { const c = $('#chat-msgs'); c.scrollTop = c.scrollHeight; } return; }
    if (s.pace) { d.pace = d.pace === s.pace ? null : s.pace; return paint(); }
    if (s.best) { d.best = d.best.includes(s.best) ? d.best.filter((x) => x !== s.best) : [...d.best, s.best]; return paint(); }
    if (s.again) { const v = s.again === '1'; d.again = d.again === v ? null : v; return paint(); }
    if (s.s === 'skip') { if (!me) { try { localStorage.setItem(skipKey(), '1'); } catch { /* brak */ } } V.edit = false; V.draft = null; el.dataset.form = '0'; el.remove(); return draw(); }
    if (s.s === 'send') {
      b.disabled = true;
      const { error } = await sb.from('ride_ratings').upsert({ ride_id: V.ride.id, user_id: V.uid, stars: d.stars, pace: d.pace, best: d.best, again: d.again, note: d.note.trim() || null }, { onConflict: 'ride_id,user_id' });
      if (error) { b.disabled = false; return toast(errMsg(error), true); }
      V.edit = false; V.draft = null; el.remove(); toast('Dzięki za ocenę!'); await load();
      $('#survey')?.scrollIntoView({ block: 'nearest' });
    }
  });
  paint();
}
