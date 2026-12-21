// Ekran logowania: maskotka-motocykl, podgląd hasła, zasady hasła
import { $, $$ } from './ui.js';

export const PASSWORD_RULES = [
  { id: 'len', label: 'min. 8 znaków', test: (p) => p.length >= 8 },
  { id: 'upper', label: 'duża litera', test: (p) => /\p{Lu}/u.test(p) },
  { id: 'digit', label: 'cyfra', test: (p) => /\d/.test(p) },
  { id: 'special', label: 'znak specjalny', test: (p) => /[^\p{L}\p{N}\s]/u.test(p) },
];

export function passwordProblems(p, p2) {
  const bad = PASSWORD_RULES.filter((r) => !r.test(p)).map((r) => r.label);
  if (p2 !== undefined && p !== p2) bad.push('hasła muszą być takie same');
  return bad;
}

// Maskotka: obie lampy świecą; wpisywanie hasła – gasną; podgląd hasła – świeci jedna
function updateMascot() {
  const m = $('#mascot');
  if (!m) return;
  const el = document.activeElement;
  const isPw = el?.matches?.('.pw input');
  m.classList.toggle('dark', !!isPw && el.type === 'password');
  m.classList.toggle('peek', !!isPw && el.type === 'text');
  // lampy „patrzą” za tekstem w polach (e-mail, ksywka)
  if (el?.matches?.('#auth input') && !(isPw && el.type === 'password')) {
    const len = (el.value || '').length;
    m.style.setProperty('--look', `${Math.max(-5, Math.min(5, -5 + len * 0.45)).toFixed(1)}px`);
  } else m.style.setProperty('--look', '0px');
}

function bindRules(form) {
  const ul = $('.rules', form);
  if (!ul) return;
  ul.innerHTML = PASSWORD_RULES.map((r) => `<li data-r="${r.id}">${r.label}</li>`).join('') + '<li data-r="same">hasła takie same</li>';
  const p1 = form.password, p2 = form.password2, btn = $('button[type="submit"]', form);
  const check = () => {
    const v = p1.value;
    PASSWORD_RULES.forEach((r) => {
      const li = $(`[data-r="${r.id}"]`, ul);
      li.className = r.test(v) ? 'ok' : v ? 'bad' : '';
    });
    const same = $('[data-r="same"]', ul);
    same.className = p2.value ? (p2.value === v ? 'ok' : 'bad') : '';
    btn.disabled = passwordProblems(v, p2.value).length > 0;
  };
  p1.addEventListener('input', check);
  p2.addEventListener('input', check);
  form.addEventListener('reset', () => setTimeout(check));
  check();
}

// Pisanie: motocykl wchodzi w zakręt – pochyla się płynnie i coraz głębiej (im więcej znaków, tym mocniej).
// Login/ksywka: zakręt w lewo, hasło: zakręt w prawo. Po chwili bez pisania powoli wraca do pionu.
let leanTimer;
function lean(input) {
  const m = $('#mascot');
  if (!m) return;
  const dir = input.matches('.pw input') ? 1 : -1;
  const len = (input.value || '').length;
  const angle = Math.min(32, 4 + len * 2.6) * dir;
  m.style.setProperty('--lean', `${angle.toFixed(1)}deg`);
  m.style.setProperty('--shift', `${(angle * 0.55).toFixed(1)}px`);
  m.classList.add('leaning');
  clearTimeout(leanTimer);
  leanTimer = setTimeout(straighten, 1400);
}
function straighten() {
  const m = $('#mascot');
  if (!m) return;
  m.classList.remove('leaning');
  m.style.setProperty('--lean', '0deg');
  m.style.setProperty('--shift', '0px');
}

export function initAuthUi() {
  document.addEventListener('input', (e) => { if (e.target.matches?.('#auth input')) lean(e.target); });
  document.addEventListener('focusout', (e) => { if (e.target.matches?.('#auth input')) { clearTimeout(leanTimer); leanTimer = setTimeout(straighten, 300); } });
  $$('#auth .pw .eye').forEach((b) => {
    b.addEventListener('mousedown', (e) => e.preventDefault()); // nie zabieraj fokusu z pola
    b.addEventListener('click', () => {
      const input = b.previousElementSibling;
      const show = input.type === 'password';
      // przełącz wszystkie pola hasła w tym formularzu naraz
      $$('.pw', b.closest('form')).forEach((w) => {
        $('input', w).type = show ? 'text' : 'password';
        $('.eye', w).classList.toggle('on', show);
        $('.eye', w).setAttribute('aria-label', show ? 'Ukryj hasło' : 'Pokaż hasło');
      });
      input.focus();
      updateMascot();
    });
  });
  ['focusin', 'focusout', 'input'].forEach((ev) => document.addEventListener(ev, () => setTimeout(updateMascot)));
  bindRules($('#register-form'));
  bindRules($('#newpass-form'));
  updateMascot();
}
