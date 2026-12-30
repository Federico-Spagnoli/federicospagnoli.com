// I dati dell'account, uguali per Polaris e Stella: si scrive subito qui, poi si manda al server.
import type { State, Value } from './core';

export type Patch = Record<string, Value | null>;
const $ = (id: string) => document.getElementById(id)!;
const UID = $('y27-state').dataset.uid!;
let onChange = () => {};
let onSaved = () => {};
/** `change` ridisegna, `saved` arriva dopo ogni salvataggio riuscito. */
export function watch(change: () => void, saved = () => {}) { onChange = change; onSaved = saved; }

// ── DATI E SINCRONIZZAZIONE ──────────────────────────────────
const apply = (base: State, p: Patch): State => {
  const out = { ...base };
  for (const [k, v] of Object.entries(p)) v === null ? delete out[k] : (out[k] = v);
  return out;
};
// Ogni scheda ha la sua coda: due schede aperte non si cancellano le modifiche a vicenda.
// All'avvio si raccolgono anche quelle rimaste da schede chiuse prima di riuscire a salvare.
// La coda porta il nome dell'account: ciò che scrivi tu non può finire nei dati di un altro.
const PENDING = `y27-q:${UID}:`;
const QUEUE = `${PENDING}${Math.random().toString(36).slice(2)}`;
export const queues = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith(PENDING)); } catch { return []; } };
const loadPending = (): Patch => {
  const out: Patch = {};
  for (const k of queues()) {
    try { Object.assign(out, JSON.parse(localStorage.getItem(k) ?? '{}')); } catch { /* illeggibile */ }
  }
  return out;
};
let pending = loadPending(); // modifiche non ancora arrivate al server
const adopted = queues();
savePending();
for (const k of adopted) localStorage.removeItem(k);
export let state = apply(JSON.parse($('y27-state').textContent!), pending);
let version = 0;
let sending = false;
let flushTimer = 0;

function savePending() {
  try {
    if (Object.keys(pending).length) localStorage.setItem(QUEUE, JSON.stringify(pending));
    else localStorage.removeItem(QUEUE);
  } catch { /* navigazione privata */ }
}
export function set(patch: Patch) {
  version++;
  state = apply(state, patch);
  pending = { ...pending, ...patch };
  savePending();
  onChange();
  clearTimeout(flushTimer);
  flushTimer = window.setTimeout(flush, 300);
}
/** Sul telefono lo spazio è poco: si vede solo quando c'è qualcosa da sapere. */
export function sync(text: string) {
  $('sync').textContent = text;
  $('sync').classList.toggle('max-sm:hidden', text.startsWith('Sav'));
}
export async function flush() {
  clearTimeout(flushTimer);
  if (sending || !Object.keys(pending).length) return;
  sending = true;
  const batch: Patch = {}; // a pezzi: un'importazione grande non deve superare i limiti di una richiesta
  let size = 0;
  for (const [k, v] of Object.entries(pending)) {
    size += JSON.stringify(v).length + k.length;
    if ((size > 40_000 && Object.keys(batch).length) || Object.keys(batch).length >= 400) break;
    batch[k] = v;
  }
  sync('Saving…');
  let retry = 0;
  try {
    const body = JSON.stringify(batch);
    const res = await fetch('/api/consistency/state', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-User': UID }, body, keepalive: new Blob([body]).size < 60_000,
    });
    if (res.status === 401) return location.reload(); // sessione scaduta: le modifiche restano qui e partono dopo il login
    if (!res.ok && res.status !== 400) throw new Error();
    const rejected: string[] = res.ok ? (await res.json()).rejected ?? [] : Object.keys(batch);
    version++; // una lettura partita prima di questo salvataggio è già vecchia: va ignorata
    for (const k in batch) if (pending[k] === batch[k]) delete pending[k];
    savePending();
    sync(rejected.length ? "One change couldn't be saved" : 'Saved');
    if (rejected.length) setTimeout(refresh);
    onSaved();
    if (Object.keys(pending).length) retry = 50;
  } catch {
    sync('Offline, will sync');
    retry = 15_000;
  } finally {
    sending = false;
    if (retry) flushTimer = window.setTimeout(flush, retry);
  }
}
export async function refresh() {
  if (sending) return;
  const v = version;
  try {
    const res = await fetch('/api/consistency/state', { cache: 'no-store' });
    if (res.status === 401) return location.reload();
    if (res.ok) {
      const server = await res.json();
      if (v === version) {
        state = apply(server, pending);
        onChange();
      }
    }
  } catch { /* offline: si continua con i dati che ci sono */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flush();
  else refresh().then(flush);
});
addEventListener('online', flush);
addEventListener('pageshow', (e) => { if (e.persisted) refresh(); }); // tornando indietro col browser
addEventListener('focus', () => refresh()); // torni qui da un'altra finestra: magari hai cambiato qualcosa dal telefono
setInterval(() => { if (!document.hidden) refresh(); }, 20_000);


export async function signOut() {
  await flush();
  if (Object.keys(pending).length && !confirm("Some changes haven't reached the server. Sign out and lose them?")) return;
  try {
    const res = await fetch('/api/consistency/session', { method: 'DELETE' });
    if (!res.ok) throw new Error();
    pending = {};
    for (const k of queues()) localStorage.removeItem(k);
    if ('caches' in window) for (const k of await caches.keys()) if (k.startsWith('polaris-')) await caches.delete(k);
    location.reload();
  } catch { sync("Couldn't sign out. Try again online."); }
}
