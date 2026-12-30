// Promemoria: notifiche push a telefono e computer, anche con Polaris chiuso.
//
//  - Il browser si iscrive (POST /api/consistency/push) e lascia il suo fuso orario.
//  - QStash di Upstash chiama /api/consistency/tick ogni 5 minuti: qui si guarda che
//    cosa sta per iniziare e si manda la notifica, una volta sola per ogni promemoria.
//  - Le chiavi per firmare le notifiche si creano da sole al primo uso e restano in Redis.
import { createHash } from 'node:crypto';
import * as webpush from 'web-push';
import { getSecret } from 'astro:env/server';
import { cronKey } from './auth';
import { says } from '../../data/stella-says';
import { allEntries, challenge, due, nag, streak } from './core';
import { resting } from './people';
import { readState } from './state';
import { redis } from './store';

const SUBS = '2027:push';
type Saved = { sub: webpush.PushSubscription; tz: string; u?: string }; // u: di chi è il dispositivo
type Keys = { publicKey: string; privateKey: string };

async function keys(): Promise<Keys> {
  const saved = await redis<string | null>('GET', '2027:vapid');
  if (saved) return JSON.parse(saved);
  await redis('SET', '2027:vapid', JSON.stringify(webpush.generateVAPIDKeys()), 'NX'); // NX: vince la prima richiesta
  return JSON.parse((await redis<string>('GET', '2027:vapid'))!);
}
export const publicKey = async () => (await keys()).publicKey;
export const scheduled = () => !!getSecret('QSTASH_TOKEN');

const idOf = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex').slice(0, 24);
// Solo i servizi di notifica dei browser: il server non deve chiamare indirizzi scelti da altri
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const okEndpoint = (v: string) => { try { const u = new URL(v); return u.protocol === 'https:' && !u.port && PUSH_HOSTS.test(u.hostname); } catch { return false; } };
const SITE = /^https:\/\/(www\.)?federicospagnoli\.com$/;
const MAX_DEVICES = 10; // a persona
const okZone = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };

async function send(id: string, { sub }: Saved, note: object) {
  const k = await keys();
  try {
    await webpush.sendNotification(sub, JSON.stringify(note), {
      TTL: 3600, urgency: 'high', timeout: 8000,
      vapidDetails: { subject: 'https://federicospagnoli.com', ...k },
    });
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await redis('HDEL', SUBS, id); // il browser ha tolto il permesso
    else console.error('2027: push failed', status ?? e);
    return false;
  }
}

/** Salva l'iscrizione di un dispositivo. La prima volta manda una notifica di prova. */
export async function subscribe(uid: string, data: Record<string, unknown> | null, origin: string | null) {
  const s = data?.sub as webpush.PushSubscription | undefined;
  const tz = data?.tz;
  const text = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;
  if (!s || !text(s.endpoint, 1000) || !okEndpoint(s.endpoint) || !text(s.keys?.p256dh, 200) || !text(s.keys?.auth, 100)) return false;
  if (!text(tz, 60) || !okZone(tz as string)) return false;
  const saved: Saved = { sub: { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, tz: tz as string, u: uid };
  const id = idOf(s.endpoint);
  const mine = (await redis<string[]>('HGETALL', SUBS)).filter((v, i, all) => i % 2 && all[i - 1] !== id && ((JSON.parse(v) as Saved).u ?? 'me') === uid);
  if (mine.length >= MAX_DEVICES) return false;
  const isNew = (await redis<number>('HSET', SUBS, id, JSON.stringify(saved))) === 1;
  if (origin && SITE.test(origin)) await schedule(origin);
  if (isNew) await send(id, saved, { title: 'Reminders are on', body: 'This is what they look like.', tag: 'hello' });
  return true;
}
export const unsubscribe = async (endpoint: unknown) => {
  if (typeof endpoint === 'string') await redis('HDEL', SUBS, idOf(endpoint));
};

/** Chiede a QStash di chiamarci ogni 5 minuti. Lo stesso id sovrascrive: non si accumulano. */
async function schedule(origin: string) {
  const token = getSecret('QSTASH_TOKEN');
  if (!token || import.meta.env.DEV || (getSecret('VERCEL_ENV') ?? 'production') !== 'production') return;
  const base = getSecret('QSTASH_URL') || 'https://qstash.upstash.io';
  const res = await fetch(`${base}/v2/schedules/${origin}/api/consistency/tick`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Upstash-Cron': '*/5 * * * *',
      'Upstash-Schedule-Id': 'polaris',
      'Upstash-Method': 'GET',
      'Upstash-Retries': '1',
      'Upstash-Forward-Authorization': `Bearer ${cronKey()}`,
    },
  });
  if (!res.ok) throw new Error(`2027: QStash answered ${res.status} ${await res.text()}`);
}

const STELLA = { url: '/labs/stella', icon: '/polaris-192.png' };
/** Manda una notifica di Stella a tutti i dispositivi di una persona. Restituisce quante ne sono partite. */
export async function tell(uid: string, title: string, body: string) {
  const flat = await redis<string[]>('HGETALL', SUBS);
  let sent = 0;
  for (let i = 0; i < flat.length; i += 2) {
    const saved = JSON.parse(flat[i + 1]) as Saved;
    if ((saved.u ?? 'me') === uid && (await send(flat[i], saved, { title, body, tag: 'nudge', ...STELLA }))) sent++;
  }
  return sent;
}

/** Data e minuto di adesso nel fuso di chi riceve. */
export function localNow(tz: string, now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map((x) => [x.type, x.value]));
  return { d: `${p.year}-${p.month}-${p.day}`, m: +p.hour * 60 + +p.minute };
}

export async function tick() {
  const flat = await redis<string[]>('HGETALL', SUBS);
  if (!flat.length) return 0;
  const read: Record<string, ReturnType<typeof readState>> = {}; // ogni persona si legge una volta sola
  let sent = 0;
  for (let i = 0; i < flat.length; i += 2) {
    const saved = JSON.parse(flat[i + 1]) as Saved;
    const uid = saved.u ?? 'me';
    const state = await (read[uid] ??= readState(uid));
    const all = allEntries(state);
    const { d, m } = localNow(saved.tz);
    const k = nag(state, d, Date.now());
    if (k !== null && !(await resting(uid, d))) {
      const once = `2027:sent:${flat[i]}:nag:${state.doneAt}:${k}`;
      const n = streak(state, d).current;
      if ((await redis('SET', once, 1, 'EX', 172_800, 'NX')) === 'OK') {
        if (await send(flat[i], saved, { title: n ? `${n} ${n === 1 ? 'day' : 'days'} in a row` : 'A new day one', body: says.remind[k].replace('{x}', challenge(state, d)!), tag: 'stella', ...STELLA })) sent++;
        else await redis('DEL', once);
      }
    }
    for (const r of due(all, d, m)) {
      const once = `2027:sent:${flat[i]}:${r.key}`;
      if ((await redis('SET', once, 1, 'EX', 172_800, 'NX')) !== 'OK') continue;
      if (await send(flat[i], saved, { title: r.title, body: r.body, tag: r.key })) sent++;
      else await redis('DEL', once); // non è partita: si riprova al prossimo giro
    }
  }
  return sent;
}
