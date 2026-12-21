// Powiadomienia push (Web Push). Klucz publiczny pobieramy z funkcji "notify".
import { sb, SUPA } from './supa.js';

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function b64ToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function publicKey() {
  const res = await fetch(`${SUPA.url}/functions/v1/notify`, { headers: { apikey: SUPA.key } });
  if (res.status === 404) throw new Error('Funkcja „notify” nie jest jeszcze wgrana w Supabase');
  const j = await res.json().catch(() => ({}));
  if (!j.publicKey) throw new Error('Serwer powiadomień nie odpowiada');
  return j.publicKey;
}

export async function currentSubscription() {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function enablePush(uid) {
  if (!supported()) {
    throw new Error(isIOS() && !isStandalone()
      ? 'Na iPhonie najpierw dodaj aplikację do ekranu początkowego (Udostępnij → Do ekranu początkowego) i otwórz ją stamtąd'
      : 'Ta przeglądarka nie obsługuje powiadomień');
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Nie zezwolono na powiadomienia – włącz je w ustawieniach telefonu dla tej aplikacji');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(await publicKey()) });
  const j = sub.toJSON();
  const { error } = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, keys: j.keys, user_id: uid });
  if (error) throw error;
  return sub;
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

export async function testNotification() {
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification('🏍️ Na Moto', { body: 'Powiadomienia działają na tym urządzeniu.', icon: 'icons/icon-192.png', badge: 'icons/favicon.png', tag: 'test' });
}
