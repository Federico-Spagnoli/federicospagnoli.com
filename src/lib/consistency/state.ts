// Lettura e scrittura dei dati, con controllo di tutto ciò che arriva dal browser.
import { isDay, type State } from './core';
import { redis } from './store';

const KEY = '2027:state';
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function readState(): Promise<State> {
  const flat = await redis<string[]>('HGETALL', KEY);
  const out: State = {};
  for (let i = 0; i < flat.length; i += 2) {
    try { out[flat[i]] = JSON.parse(flat[i + 1]); } catch { console.error('2027: unreadable value', flat[i]); } // una voce rovinata non blocca le altre
  }
  return out;
}

type Obj = Record<string, unknown>;
const str = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;
const optDay = (v: unknown) => v === undefined || (typeof v === 'string' && isDay(v));

function validEntry(v: unknown) {
  if (!v || typeof v !== 'object') return false;
  const e = v as Obj;
  const known = ['d', 'k', 'x', 't', 's', 'm', 'w', 'until', 'skip', 'o', 'n', 'a', 'p', 'pl', 'r'];
  const min = (n: unknown) => n === undefined || (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 1440);
  return (
    Object.keys(e).every((k) => known.includes(k)) &&
    typeof e.d === 'string' && isDay(e.d) &&
    ['task', 'event', 'note'].includes(e.k as string) &&
    str(e.x, 300) &&
    (e.t === undefined || (typeof e.t === 'string' && HHMM.test(e.t))) &&
    (e.n === undefined || (Number.isInteger(e.n) && (e.n as number) >= 5 && (e.n as number) <= 1440)) &&
    (e.a === undefined || (Number.isInteger(e.a) && (e.a as number) >= 0 && (e.a as number) <= 1440)) &&
    (e.p === undefined || str(e.p, 1000)) &&
    (e.s === undefined || [0, 1, 2, 3].includes(e.s as number)) &&
    (e.m === undefined || (typeof e.m === 'string' && /^[a-z0-9]{6,24}$/.test(e.m))) &&
    (e.w === undefined || typeof e.w === 'boolean') &&
    optDay(e.until) &&
    (e.skip === undefined || (Array.isArray(e.skip) && e.skip.length <= 60 && e.skip.every((d) => typeof d === 'string' && isDay(d)))) &&
    min(e.pl) && min(e.r) &&
    typeof e.o === 'number'
  );
}

function valid(key: string, v: unknown) {
  if (/^e:[a-z0-9]{6,24}$/.test(key)) return v === null || validEntry(v);
  if (/^log:[a-z0-9]{6,24}$/.test(key)) {
    const l = v as Obj | null;
    const int = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
    return l === null || (typeof l === 'object' && Object.keys(l).length === 3 &&
      typeof l.d === 'string' && isDay(l.d) && int(l.a, 0, 1439) && int(l.m, 1, 1440));
  }
  if (key === 'timer') {
    const t = v as Obj | null;
    return (
      t === null ||
      (typeof t === 'object' && Object.keys(t).every((k) => ['at', 'd', 'id'].includes(k)) &&
        (t.id === undefined || (typeof t.id === 'string' && /^[a-z0-9]{6,24}$/.test(t.id))) &&
        Number.isFinite(t.at) && typeof t.d === 'string' && isDay(t.d))
    );
  }
  const [name, d, extra] = key.split(':');
  if (!d || extra !== undefined || !isDay(d)) return false;
  if (name === 'done') return v === null || v === 1;
  return name === 'study' && (v === null || (typeof v === 'number' && v >= 0 && v <= 1440));
}

/** Una copia al giorno, prima della prima modifica: ne restano sette, una per giorno della settimana. */
async function backup() {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  if ((await redis('SET', `2027:backed:${day}`, 1, 'EX', 172_800, 'NX')) !== 'OK') return;
  const state = await readState();
  if (!Object.keys(state).length) return void (await redis('DEL', `2027:backed:${day}`)); // ancora vuoto: si riprova alla prossima
  await redis('HSET', '2027:backup', now.getUTCDay(), JSON.stringify({ day, state }));
}
export async function readBackups() {
  const flat = await redis<string[]>('HGETALL', '2027:backup');
  return flat.filter((_, i) => i % 2).map((v) => JSON.parse(v) as { day: string; state: State }).sort((a, b) => b.day.localeCompare(a.day));
}

/** Salva le modifiche. `null` cancella. Restituisce le chiavi rifiutate, o null se non si capisce nulla:
 *  una voce sbagliata non fa perdere le altre. */
export async function writeState(patch: unknown) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return null;
  const all = Object.entries(patch);
  if (all.length > 500) return null;
  const good = all.filter(([k, v]) => valid(k, v));
  const set = good.filter(([, v]) => v !== null).flatMap(([k, v]) => [k, JSON.stringify(v)]);
  const del = good.filter(([, v]) => v === null).map(([k]) => k);
  if (good.length) await backup().catch((e) => console.error('2027: backup failed', e)); // non deve mai impedire di salvare
  if (set.length) await redis('HSET', KEY, ...set);
  if (del.length) await redis('HDEL', KEY, ...del);
  return all.filter((x) => !good.includes(x)).map(([k]) => k);
}
