// Accesso su invito: entra chi conosce ACCESS_CODE. Niente email, niente altri servizi.
//
//  - Dopo 10 codici sbagliati da una connessione si aspetta l'ora successiva.
//    Il codice deve avere almeno 12 caratteri: così non si indovina provando.
//  - La sessione è un cookie firmato: niente da salvare. Cambiando
//    ACCESS_CODE si esce da tutti i dispositivi.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { AstroCookies } from 'astro';
import { getSecret } from 'astro:env/server';
import { redis, storeReady, storeToken } from './store';

const SESSION = 'y27';
const DAYS = 30;
const MAX_TRIES = 10; // all'ora, per connessione
const MIN_LENGTH = 12;
const DEV = import.meta.env.DEV;

// Maiuscole e spazi non contano: il telefono li aggiunge da solo
const norm = (c: string) => c.toLowerCase().replace(/\s+/g, '');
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
const sessionSig = (exp: string) => sign(`session|${exp}`);

export function startSession(cookies: AstroCookies) {
  const exp = String(Date.now() + DAYS * 864e5);
  cookies.set(SESSION, `${exp}.${sessionSig(exp)}`, cookie(DAYS * 86400));
}
export function endSession(cookies: AstroCookies) {
  cookies.delete(SESSION, { path: '/' });
}
/** Scadenza della sessione valida, oppure 0. */
export function sessionExpiry(cookies: AstroCookies) {
  if (!ready()) return 0;
  const [exp = '', sig = ''] = (cookies.get(SESSION)?.value ?? '').split('.');
  return /^\d+$/.test(exp) && Number(exp) > Date.now() && same(sig, sessionSig(exp)) ? Number(exp) : 0;
}
/** Se la usi, la sessione si rinnova: il login torna solo dopo 30 giorni di assenza. */
export function renewSession(cookies: AstroCookies, exp: number) {
  if (exp - Date.now() < (DAYS / 2) * 864e5) startSession(cookies);
}

// ── CODICE ───────────────────────────────────────────────────
export type Check = 'ok' | 'wrong' | 'wait';
export async function checkCode(code: string, from: string): Promise<Check> {
  // Il tentativo si conta prima del confronto, così richieste parallele non aggirano il limite
  const key = `2027:tries:${Math.floor(Date.now() / 36e5)}:${sign(`from|${from}`).slice(0, 22)}`;
  const tries = await redis<number>('INCR', key);
  if (tries === 1) await redis('EXPIRE', key, 3600);
  if (tries > MAX_TRIES) return 'wait';
  if (!same(norm(code), access())) return 'wrong';
  await redis('DEL', key);
  return 'ok';
}
