// Instrukcja instalacji aplikacji na telefonie i komputerze
import { ic } from './icons.js';
import { $, $$, modal } from './ui.js';
import { mascotSays } from './mascot.js';

let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });

export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /android/i.test(navigator.userAgent);
const inAppBrowser = () => /FBAN|FBAV|Instagram|Messenger|Line\/|WhatsApp|wv\)/i.test(navigator.userAgent);

const STEPS = {
  ios: {
    label: `${ic('smartphone')} iPhone`,
    steps: [
      [ic('navigation'), 'Otwórz link w <b>Safari</b>', 'Jeśli link otworzył się w Messengerze lub innej aplikacji, stuknij „Otwórz w Safari”.'],
      [ic('share'), 'Stuknij <b>Udostępnij</b>', 'Kwadrat ze strzałką w górę – na dole ekranu (na iPadzie u góry).'],
      [ic('square-plus'), 'Wybierz <b>„Do ekranu początkowego”</b>', 'Przewiń listę w dół, jeśli nie widać tej opcji.'],
      [ic('circle-check'), 'Stuknij <b>„Dodaj”</b>', 'Na ekranie pojawi się ikona Na Moto.'],
      [ic('bell'), 'Otwórz Na Moto <b>z ikony</b>', 'Potem Ustawienia → Powiadomienia → „Włącz na tym urządzeniu” i zezwól na lokalizację. Powiadomienia działają od iOS 16.4.'],
    ],
  },
  android: {
    label: `${ic('smartphone')} Android`,
    steps: [
      [ic('navigation'), 'Otwórz link w <b>Chrome</b>', 'W innej przeglądarce (np. Samsung Internet) opcja jest w menu podobnie.'],
      [ic('ellipsis-vertical'), 'Stuknij <b>⋮</b> w prawym górnym rogu', ''],
      [ic('download'), 'Wybierz <b>„Zainstaluj aplikację”</b>', 'albo „Dodaj do ekranu głównego”.'],
      [ic('circle-check'), 'Potwierdź <b>„Zainstaluj”</b>', 'Ikona Na Moto pojawi się na ekranie i w liście aplikacji.'],
      [ic('bell'), 'Otwórz Na Moto z ikony', 'Ustawienia → Powiadomienia → „Włącz na tym urządzeniu” i zezwól na lokalizację.'],
    ],
  },
  pc: {
    label: `${ic('laptop')} Komputer`,
    steps: [
      [ic('navigation'), 'Otwórz link w <b>Chrome</b> lub <b>Edge</b>', ''],
      ['⊕', 'Kliknij ikonę <b>instalacji</b> w pasku adresu', `Monitor ze strzałką po prawej stronie adresu – albo menu ⋮ → „Zainstaluj Na Moto”.`],
      [ic('circle-check'), 'Kliknij <b>„Zainstaluj”</b>', 'Na Moto otworzy się w osobnym oknie i trafi do menu Start / Docka.'],
    ],
  },
};

export function showInstallGuide() {
  let tab = isIOS() ? 'ios' : isAndroid() ? 'android' : 'pc';
  const render = () => {
    const s = STEPS[tab];
    return `<div class="seg small" id="ig-tabs">${Object.entries(STEPS).map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v.label}</button>`).join('')}</div>
      <ol class="ig-steps">${s.steps.map(([ic, t, d], i) => `<li><span class="ig-ic">${ic}</span><span><b class="ig-n">${i + 1}.</b> ${t}${d ? `<small>${d}</small>` : ''}</span></li>`).join('')}</ol>
      ${installEvt && tab !== 'ios' ? `<button class="btn primary block" id="ig-now">${ic('download')} Zainstaluj teraz</button>` : ''}
      ${inAppBrowser() ? '<p class="notice small">Ta strona jest otwarta wewnątrz innej aplikacji – najpierw otwórz ją w Safari (iPhone) albo Chrome (Android).</p>' : ''}`;
  };
  return modal(`<h3>${ic('download')} Zainstaluj Na Moto</h3>
    ${mascotSays('Wrzuć mnie na ekran telefonu – dam znać, jak ekipa ruszy w trasę!', { size: 70, mood: 'wink' })}
    <div id="ig-body">${render()}</div>
    <div class="modal-actions"><button class="btn" data-result="ok">Zamknij</button></div>`,
  {
    onOpen: (body) => {
      const bind = () => {
        $$('#ig-tabs button', body).forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t; $('#ig-body', body).innerHTML = render(); bind(); }));
        $('#ig-now', body)?.addEventListener('click', async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#ig-body', body).innerHTML = render(); bind(); });
      };
      bind();
    },
  });
}

export const canPromptInstall = () => !!installEvt;
