// Accesso su invito. Il proprietario entra con ACCESS_CODE; ogni amico con il codice
// personale ricevuto accettando un invito (people.ts). Niente email, niente altri servizi.
//
//  - Dopo 10 codici sbagliati da una connessione si aspetta l'ora successiva.
//    Il codice deve avere almeno 12 caratteri: così non si indovina provando.
//  - La sessione è un cookie firmato: niente da salvare. Cambiando
//    ACCESS_CODE si esce da tutti i dispositivi.
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { AstroCookies } from 'astro';
import { getSecret } from 'astro:env/server';
import { redis, storeReady, storeToken } from './store';

const SESSION = 'y27';
const DAYS = 30;
const MAX_TRIES = 10; // all'ora, per connessione
const MIN_LENGTH = 12;
const DEV = import.meta.env.DEV;

// Maiuscole, spazi e trattini non contano: il telefono li aggiunge da solo
const norm = (c: string) => c.toLowerCase().replace(/[\s-]+/g, '');
const access = () => norm(getSecret('ACCESS_CODE') || (DEV ? 'polaris' : ''));
// La firma usa anche la chiave del database, lunga e casuale: dal cookie non si può risalire al codice
const sign = (text: string) => createHmac('sha256', `${access()}|${storeToken()}`).update(text).digest('base64url');
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/** La chiave con cui QStash si presenta: nasce dal codice di accesso, niente da configurare. */
export const cronKey = () => sign('cron');
export const isCron = (header: string | null) => same(header ?? '', `Bearer ${cronKey()}`);

/** In produzione, se manca una variabile o il codice è troppo corto, la pagina resta chiusa. */
export const ready = () => storeReady() && (DEV || access().length >= MIN_LENGTH);

const cookie = (maxAge: number) =>
  ({ httpOnly: true, secure: !DEV, sameSite: 'lax', path: '/', maxAge }) as const;

// ── SESSIONE ─────────────────────────────────────────────────
export type Session = { uid: string; exp: number };
const sessionSig = (exp: string, uid: string) => sign(`session|${exp}|${uid}`);

export function startSession(cookies: AstroCookies, uid: string) {
  const exp = String(Date.now() + DAYS * 864e5);
  cookies.set(SESSION, `${exp}.${uid}.${sessionSig(exp, uid)}`, cookie(DAYS * 86400));
}
export function endSession(cookies: AstroCookies) {
  cookies.delete(SESSION, { path: '/' });
}
/** Chi è entrato, oppure null. */
export function session(cookies: AstroCookies): Session | null {
  if (!ready()) return null;
  const [exp = '', uid = '', sig = ''] = (cookies.get(SESSION)?.value ?? '').split('.');
  return /^\d+$/.test(exp) && Number(exp) > Date.now() && same(sig, sessionSig(exp, uid)) ? { uid, exp: Number(exp) } : null;
}
/** Se la usi, la sessione si rinnova: il login torna solo dopo 30 giorni di assenza. */
export function renewSession(cookies: AstroCookies, s: Session) {
  if (s.exp - Date.now() < (DAYS / 2) * 864e5) startSession(cookies, s.uid);
}

// ── CODICE ───────────────────────────────────────────────────
const CODES = '2027:codes';
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // senza lettere che si confondono
const codeHash = (code: string) => createHash('sha256').update(norm(code)).digest('hex'); // casuale e lungo: basta un hash
/** Un codice personale nuovo; quello vecchio smette di funzionare. */
export async function newCode(uid: string) {
  const raw = Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  const old = await redis<string | null>('HGET', `2027:user:${uid}`, 'code');
  await redis('HSET', CODES, codeHash(raw), uid);
  await redis('HSET', `2027:user:${uid}`, 'code', codeHash(raw));
  if (old) await redis('HDEL', CODES, old);
  return raw.match(/.{4}/g)!.join('-');
}

/** Conta i tentativi di una connessione in quest'ora. */
export async function tooMany(what: string, from: string, max = MAX_TRIES) {
  const key = `2027:tries:${Math.floor(Date.now() / 36e5)}:${sign(`${what}|${from}`).slice(0, 22)}`;
  const tries = await redis<number>('INCR', key);
  if (tries === 1) await redis('EXPIRE', key, 3600);
  return tries > max;
}
/** Di chi è questo codice. */
export async function checkCode(code: string, from: string): Promise<{ uid: string } | 'wrong' | 'wait'> {
  // Il tentativo si conta prima del confronto, così richieste parallele non aggirano il limite
  if (await tooMany('login', from)) return 'wait';
  if (same(norm(code), access())) return { uid: 'me' };
  const uid = await redis<string | null>('HGET', CODES, codeHash(code));
  return uid ? { uid } : 'wrong';
}
