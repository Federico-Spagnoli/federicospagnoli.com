// Le persone e i loro falò. In Redis:
//    2027:user:<id>        nome, aspetto, gruppo, impronta del codice personale
//    2027:group:<id>       owner, m:<persona> = da quando c'è, a:<persona> = pause
//    2027:invite:<token>   il gruppo a cui porta un link d'invito (7 giorni)
// Degli altri si vede solo: nome, pinguino, serie, se oggi ha fatto. Mai la challenge né il calendario.
import { randomBytes } from 'node:crypto';
import { newCode } from './auth';
import { addDays, groupStreak, isAway, isDay, kept, myChallenge, streak, type Mate } from './core';
import { cleanLook, type Look } from './looks';
import { tell } from './push';
import { readState } from './state';
import { redis } from './store';

export const MAX_MATES = 4;
const MAX_PEOPLE = 60; // un tetto, se un link finisse in giro
const INVITE_SECONDS = 7 * 86400;
const id = () => randomBytes(9).toString('hex');
const hash = async (key: string) => {
  const flat = await redis<string[]>('HGETALL', key);
  const out: Record<string, string> = {};
  for (let i = 0; i < flat.length; i += 2) out[flat[i]] = flat[i + 1];
  return out;
};
const cleanName = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18) : '');

export type Member = { id: string; name: string; look: Look; streak: number; done: boolean; away: boolean; ready: boolean };
export type Camp = { me: string; owner: boolean; streak: number; freezes: number; members: Member[]; group: boolean; dressed: boolean }; // dressed: ha già scelto nome e aspetto

export async function profile(uid: string) {
  const u = await hash(`2027:user:${uid}`);
  return { set: !!u.dressed, name: u.name ?? (uid === 'me' ? 'Federico' : 'Friend'), look: cleanLook(u.look ? JSON.parse(u.look) : null), g: u.g as string | undefined };
}
export async function saveProfile(uid: string, name: unknown, look: unknown) {
  const n = cleanName(name);
  await redis('HSET', `2027:user:${uid}`, 'dressed', '1', ...(n ? ['name', n] : []), 'look', JSON.stringify(cleanLook(look)));
}

type Group = { owner: string; since: Record<string, string>; away: Record<string, [string, string?][]> };
async function group(gid: string | undefined, uid: string): Promise<Group | null> {
  if (!gid) return null;
  const g = await hash(`2027:group:${gid}`);
  const pick = (p: string) => Object.entries(g).filter(([k]) => k.startsWith(p)).map(([k, v]) => [k.slice(p.length), v]);
  const since = Object.fromEntries(pick('m:'));
  if (!since[uid]) return null; // non ne fai più parte
  return { owner: g.owner, since, away: Object.fromEntries(pick('a:').map(([k, v]) => [k, JSON.parse(v)])) };
}

/** Tutto ciò che si vede attorno al falò. `today` è la data di chi guarda. */
export async function camp(uid: string, today: string): Promise<Camp> {
  const mine = await profile(uid);
  const g = await group(mine.g, uid);
  const ids = g ? Object.keys(g.since).sort((a, b) => g.since[a].localeCompare(g.since[b]) || a.localeCompare(b)) : [uid];
  const all = await Promise.all(ids.map(async (u) => {
    const [p, s] = await Promise.all([u === uid ? mine : profile(u), readState(u)]);
    const c = myChallenge(s);
    const since = g?.since[u] ?? today;
    const mate: Mate = { from: !c ? '9' : c.since > since ? c.since : since, done: (d) => !!s[`done:${d}`], away: g?.away[u] ?? [] };
    return { mate, member: { id: u, name: p.name, look: p.look, streak: streak(s, today).current, done: kept(s, today), away: isAway(mate, today), ready: !!c } };
  }));
  const together = groupStreak(all.map((x) => x.mate).filter((m) => m.from <= today), today);
  return { me: uid, owner: g?.owner === uid, streak: together.current, freezes: together.freezesLeft, members: all.map((x) => x.member), group: !!g && ids.length > 1, dressed: mine.set };
}

/** Un link d'invito. Al primo si crea anche il gruppo. */
export async function invite(uid: string, today: string) {
  let { g: gid } = await profile(uid);
  let g = await group(gid, uid);
  if (!g) {
    gid = id();
    await redis('HSET', `2027:group:${gid}`, 'owner', uid, `m:${uid}`, today);
    await redis('HSET', `2027:user:${uid}`, 'g', gid);
    g = await group(gid, uid);
  }
  if (Object.keys(g!.since).length >= MAX_MATES) return null;
  const token = randomBytes(18).toString('base64url');
  await redis('SET', `2027:invite:${token}`, gid!, 'EX', INVITE_SECONDS);
  return token;
}
/** Chi ti invita, se il link è ancora buono. */
export async function invitation(token: unknown) {
  if (typeof token !== 'string' || !/^[\w-]{24}$/.test(token)) return null;
  const gid = await redis<string | null>('GET', `2027:invite:${token}`);
  if (!gid) return null;
  const g = await hash(`2027:group:${gid}`);
  const members = Object.keys(g).filter((k) => k.startsWith('m:')).map((k) => k.slice(2));
  if (!members.length) return null;
  const names = await Promise.all(members.map(async (u) => (await profile(u)).name));
  return { gid, members, names, full: members.length >= MAX_MATES };
}
async function enter(uid: string, gid: string, today: string) {
  await redis('HSET', `2027:group:${gid}`, `m:${uid}`, today);
  const now = Object.keys(await hash(`2027:group:${gid}`)).filter((k) => k.startsWith('m:')).length;
  if (now <= MAX_MATES) return true;
  await redis('HDEL', `2027:group:${gid}`, `m:${uid}`); // due sono entrati insieme per l'ultimo posto
  return false;
}
export async function join(uid: string, token: unknown, today: string) {
  const i = await invitation(token);
  if (!i) return 'expired';
  if (i.members.includes(uid)) return 'ok';
  if (i.full || !(await enter(uid, i.gid, today))) return 'full';
  await leave(uid, uid);
  await redis('HSET', `2027:user:${uid}`, 'g', i.gid);
  return 'ok';
}
/** Un amico nuovo: nasce solo da un invito valido. Restituisce il suo codice personale. */
export async function signup(token: unknown, name: unknown, today: string) {
  const i = await invitation(token);
  const n = cleanName(name);
  if (!i) return 'expired';
  if (!n) return 'name';
  if (i.full) return 'full';
  if ((await redis<number>('INCR', '2027:people')) > MAX_PEOPLE) return 'full';
  const uid = id();
  if (!(await enter(uid, i.gid, today))) return 'full';
  // Un colore diverso per ognuno: così ci si riconosce subito
  const tone = (['orange', 'blue', 'green', 'pink'] as const)[i.members.length % 4];
  await redis('HSET', `2027:user:${uid}`, 'name', n, 'g', i.gid, 'look', JSON.stringify(cleanLook({ tone })));
  return { uid, code: await newCode(uid) };
}

/** Esce `who`. Può farlo da sé, oppure chi ha acceso il falò. */
export async function leave(uid: string, who: string) {
  const { g: gid } = await profile(uid);
  const g = await group(gid, uid);
  if (!g || !g.since[who] || (who !== uid && g.owner !== uid)) return false;
  await redis('HDEL', `2027:group:${gid}`, `m:${who}`, `a:${who}`);
  await redis('HDEL', `2027:user:${who}`, 'g');
  const left = Object.keys(g.since).filter((u) => u !== who);
  if (!left.length) await redis('DEL', `2027:group:${gid}`);
  else if (g.owner === who) await redis('HSET', `2027:group:${gid}`, 'owner', left[0]);
  return true;
}
/** Pausa: finché dura, il falò si accende anche senza `who`. */
export async function pause(uid: string, who: string, on: boolean, today: string) {
  const { g: gid } = await profile(uid);
  const g = await group(gid, uid);
  if (!g || !g.since[who] || (who !== uid && g.owner !== uid)) return false;
  const list = g.away[who] ?? [];
  const open = list.find(([, b]) => !b);
  if (on === !!open) return true;
  if (on) list.push([today]);
  else open![1] = addDays(today, -1);
  await redis('HSET', `2027:group:${gid}`, `a:${who}`, JSON.stringify(list.filter(([a, b]) => !b || b >= a).slice(-30)));
  return true;
}
/** In pausa quel giorno: niente promemoria. */
export async function resting(uid: string, d: string) {
  const g = await group((await profile(uid)).g, uid);
  return !!g && (g.away[uid] ?? []).some(([a, b]) => d >= a && (!b || d <= b));
}
/** Un colpetto a chi manca: una notifica, al massimo una al giorno da ogni amico. */
export async function nudge(uid: string, who: unknown, today: string) {
  const mine = await profile(uid);
  const g = await group(mine.g, uid);
  if (!g || typeof who !== 'string' || who === uid || !g.since[who]) return 'no';
  const s = await readState(who);
  if (!myChallenge(s) || kept(s, today) || (g.away[who] ?? []).some(([a, b]) => today >= a && (!b || today <= b))) return 'no';
  if (s.quiet) return 'silent';
  const once = `2027:nudge:${uid}:${who}:${today}`;
  if ((await redis('SET', once, 1, 'EX', 86_400, 'NX')) !== 'OK') return 'already';
  if (await tell(who, `${mine.name} is by the fire`, 'Waiting for you.')) return 'sent';
  await redis('DEL', once);
  return 'silent'; // non ha le notifiche attive
}
/** La data arriva dal browser, perché ognuno ha il suo fuso: si accetta solo se è verosimile. */
export function dayOf(v: unknown) {
  const utc = new Date().toISOString().slice(0, 10);
  if (typeof v !== 'string' || !isDay(v)) return utc;
  return import.meta.env.DEV || (v >= addDays(utc, -1) && v <= addDays(utc, 1)) ? v : utc;
}
