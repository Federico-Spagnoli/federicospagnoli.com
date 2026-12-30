// Promemoria, lato browser: permesso, iscrizione e, se il server non ha QStash,
// notifiche mandate dalla pagina stessa finché resta aperta.
import { due, type Item } from './core';

let reg: ServiceWorkerRegistration | null = null;
let server = false; // il server sa mandare i promemoria da solo
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const post = (sub: PushSubscription) => fetch('/api/consistency/push', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ sub, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
});

export const canSend = () => server;
/** All'avvio: registra il service worker e, se i promemoria erano attivi, aggiorna iscrizione e fuso. */
export async function wake() {
  if (!('serviceWorker' in navigator)) return;
  reg = await navigator.serviceWorker.register('/polaris-sw.js', { scope: '/labs/' });
  if (!('PushManager' in window) || Notification.permission !== 'granted') return;
  const sub = await reg.pushManager.getSubscription();
  if (sub) server = !!(await (await post(sub)).json()).scheduled;
}

/** Chiede il permesso e iscrive questo dispositivo. Restituisce cosa dire. */
export async function enable(): Promise<string> {
  if (!('serviceWorker' in navigator) || !('Notification' in window)) {
    return /iPhone|iPad/.test(navigator.userAgent)
      ? 'On iPhone: Share, Add to Home Screen, then open it from there.' : "This browser can't show notifications.";
  }
  if ((await Notification.requestPermission()) !== 'granted') return 'Notifications are blocked. Allow them for this site in the browser settings.';
  try {
    reg ??= await navigator.serviceWorker.register('/polaris-sw.js', { scope: '/labs/' });
    const { key } = await (await fetch('/api/consistency/push')).json();
    const sub = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
    const res = await post(sub);
    if (!res.ok) throw new Error(String(res.status));
    server = !!(await res.json()).scheduled;
  } catch (e) {
    console.warn(e);
    server = false;
  }
  return server ? 'Reminder set.' : 'Reminder set. It works while this page is open.';
}

/** Da chiamare ogni tanto: manda i promemoria in scadenza, se non ci pensa il server. */
export function check(all: Item[], d: string, m: number) {
  if (server || !reg || !('Notification' in window) || Notification.permission !== 'granted') return;
  for (const r of due(all, d, m, 0)) {
    const key = `y27-sent:${r.key}`;
    if (localStorage.getItem(key)) continue;
    localStorage.setItem(key, d);
    reg.showNotification(r.title, { body: r.body, tag: r.key, icon: '/study-192.png' });
  }
  for (const k of Object.keys(localStorage)) if (k.startsWith('y27-sent:') && localStorage.getItem(k)! < d) localStorage.removeItem(k);
}
