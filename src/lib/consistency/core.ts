// ─────────────────────────────────────────────────────────────
//  Polaris (studio) e Stella (challenge): tutte le regole, senza DOM né server.
//  I dati sono una mappa piatta chiave → valore, così PC e telefono
//  si sovrascrivono solo sul singolo campo e mai sull'intera giornata.
//
//    e:<id>          voce del journal
//    challenge       la challenge scelta in Stella, se c'è
//    done:<data>     1 se quel giorno la challenge è fatta
//    doneAt          quando l'hai segnata l'ultima volta (millisecondi)
//    quiet           1 se non vuoi il promemoria di Stella
//    timer           il blocco di studio in corso
//    study:<data>, log:<id>   minuti e sessioni del vecchio timer, solo da leggere
// ─────────────────────────────────────────────────────────────

export const FREEZES_PER_MONTH = 2;
export const MAX_TASKS = 3; // task senza orario, per giorno

export type Value = string | number | Entry | Timer | Log | Challenge;
export type State = Record<string, Value>;

export type Entry = {
  d: string; // data (o prima data, se settimanale)
  k: 'task' | 'event' | 'note';
  x: string;
  t?: string; // "14:30", assente = senza orario
  n?: number; // durata in minuti (60 se manca)
  a?: number; // promemoria: minuti prima dell'inizio
  p?: string; // dettagli: luogo, link
  s?: 0 | 1 | 2 | 3; // 0 da fare, 1 fatto, 2 rimandato, 3 lasciato perdere
  pl?: number; // minuti previsti, se il blocco è stato cronometrato
  r?: number; // minuti studiati davvero
  m?: string; // id della copia, se rimandato
  w?: boolean; // si ripete ogni settimana
  until?: string; // ultima data della serie
  skip?: string[]; // settimane saltate
  o: number; // ordine di creazione
};

export type Log = { d: string; a: number; m: number }; // giorno, minuto d'inizio, durata
export type Timer = { at: number; d: string; id?: string }; // ora d'inizio, giorno, blocco

// ── LA CHALLENGE ─────────────────────────────────────────────
/** `from`: primo giorno di questa challenge. `since`: primo giorno in assoluto, resta anche cambiandola. */
export type Challenge = { x: string; p?: 'classic'; from: string; since: string };
// La classica: una cosa al giorno, cinque a rotazione. A ogni giro, una in più.
const ROUND: [string, string][] = [['push-up', 'push-ups'], ['dip', 'dips'], ['pull-up', 'pull-ups'], ['squat', 'squats'], ['min of free activity', 'min of free activity']];
export const myChallenge = (s: State) => s.challenge as Challenge | undefined;
export function classic(day: number) { // day: 0 il primo giorno
  const n = Math.floor(day / ROUND.length) + 1;
  return `${n} ${ROUND[day % ROUND.length][n === 1 ? 0 : 1]}`;
}
/** Cosa c'è da fare quel giorno. null se non c'è una challenge, o non era ancora iniziata. */
export function challenge(s: State, d: string) {
  const c = myChallenge(s);
  return !c || d < c.from ? null : c.p ? classic(diffDays(c.from, d)) : c.x;
}
/** Segna o toglie un giorno. `doneAt` è l'ora in cui l'hai fatto: da lì si conta il promemoria. */
export const mark = (d: string, on: boolean, now = Date.now()) => ({ [`done:${d}`]: on ? 1 : null, ...(on ? { doneAt: now } : {}) });
const HOURS_23 = 23 * 36e5;
/** Il promemoria di Stella: 23 ore dopo l'ultima volta, poi una volta al giorno. Dopo una settimana smette.
 *  Restituisce quale promemoria è (0 il primo), o null se non c'è niente da dire. `d` è la data di chi riceve. */
export function nag(s: State, d: string, now: number): number | null {
  const at = s.doneAt;
  if (typeof at !== 'number' || s.quiet || !challenge(s, d) || kept(s, d) || now < at + HOURS_23) return null;
  const k = Math.floor((now - at - HOURS_23) / 864e5);
  return k < 7 ? k : null;
}

// ── DATE (stringhe YYYY-MM-DD, senza problemi di fuso) ───────
const pad = (n: number) => String(n).padStart(2, '0');
export const localDay = (t = new Date()) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const utc = (d: string) => new Date(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(utc(d).getTime() + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 864e5);
export const weekday = (d: string) => (utc(d).getUTCDay() + 6) % 7; // 0 = lunedì
export const weekStart = (d: string) => addDays(d, -weekday(d));
export const daysInMonth = (m: string) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
export const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(+utc(d)) && utc(d).toISOString().slice(0, 10) === d;

export const num = (s: State, key: string) => (typeof s[key] === 'number' ? (s[key] as number) : 0);

// ── GIORNATA E STREAK ────────────────────────────────────────
export const kept = (s: State, d: string) => !!challenge(s, d) && !!s[`done:${d}`];

/**
 * La streak non viene mai salvata: si ricalcola dai giorni. Così, se la sera
 * ti dimentichi di segnarlo e lo fai la mattina dopo, si sistema da sola.
 * Un giorno saltato consuma un congelamento; finiti i 2 del mese, si azzera.
 */
export function streak(s: State, today: string) {
  let current = 0;
  let best = 0;
  const frozen = new Set<string>();
  const used: Record<string, number> = {};
  for (let d = myChallenge(s)?.from ?? '9'; d <= today; d = addDays(d, 1)) {
    const month = d.slice(0, 7);
    if (kept(s, d)) best = Math.max(best, ++current);
    else if (d === today) break; // la giornata non è ancora finita
    else if (current > 0 && (used[month] ?? 0) < FREEZES_PER_MONTH) {
      used[month] = (used[month] ?? 0) + 1;
      frozen.add(d);
    } else current = 0;
  }
  return { current, best, frozen, freezesLeft: FREEZES_PER_MONTH - (used[today.slice(0, 7)] ?? 0) };
}

/** Un amico intorno al falò: da quando conta, i giorni fatti, le pause [da, a]. */
export type Mate = { from: string; done: (d: string) => boolean; away: [string, string?][] };
export const isAway = (m: Mate, d: string) => m.away.some(([a, b]) => d >= a && (!b || d <= b));
/**
 * La serie di gruppo: un giorno conta se tutti hanno fatto la loro challenge.
 * Servono almeno due persone; chi è in pausa non conta. Due salvataggi al mese, condivisi.
 */
export function groupStreak(mates: Mate[], today: string) {
  const used: Record<string, number> = {};
  const starts = mates.map((m) => m.from).sort();
  let current = 0;
  for (let d = starts[1] ?? '9'; d <= today; d = addDays(d, 1)) {
    const here = mates.filter((m) => m.from <= d && !isAway(m, d));
    const month = d.slice(0, 7);
    if (here.length < 2) continue;
    if (here.every((m) => m.done(d))) current++;
    else if (d === today) break;
    else if (current > 0 && (used[month] ?? 0) < FREEZES_PER_MONTH) used[month] = (used[month] ?? 0) + 1;
    else current = 0;
  }
  return { current, freezesLeft: FREEZES_PER_MONTH - (used[today.slice(0, 7)] ?? 0) };
}

// La stella della serie: si accende il primo giorno e a ogni livello è più grande.
export const LEVELS = [
  { at: 1, name: 'Spark' },
  { at: 7, name: 'Glow' },
  { at: 30, name: 'Flare' },
  { at: 100, name: 'Blaze' },
  { at: 200, name: 'Nova' },
  { at: 365, name: 'Supernova' },
];
/** Livello da 0 (spenta) a 6, e quanto manca al prossimo. */
export function level(n: number) {
  const i = LEVELS.filter((l) => n >= l.at).length;
  return { n: i, name: i ? LEVELS[i - 1].name : 'Unlit', next: LEVELS[i] as (typeof LEVELS)[number] | undefined };
}

// ── STUDIO ───────────────────────────────────────────────────
/** Minuti studiati in un giorno: i blocchi cronometrati, più il vecchio timer. */
export const studied = (s: State, all: Entry[], d: string) =>
  num(s, `study:${d}`) + all.reduce((sum, e) => sum + (e.d === d ? e.r ?? 0 : 0), 0);

/** Il blocco si adatta a com'è andata: parte da quando hai iniziato e dura quanto hai studiato.
 *  Se lo riprendi dopo una pausa resta dov'era, si allunga fino ad adesso e i minuti si sommano. */
export function finish(e: Entry, start: number, min: number): Entry {
  if (e.r && e.t && toMin(e.t) <= start) {
    const a = toMin(e.t);
    return { ...e, n: Math.max(5, e.n ?? 5, Math.min(1440, start + min) - a), r: Math.min(1440, e.r + min), s: 1 };
  }
  const n = Math.max(5, Math.min(1440 - start, min));
  return { ...e, t: toTime(start), n, pl: e.pl ?? e.n ?? 60, r: min, s: 1 };
}

// ── JOURNAL ──────────────────────────────────────────────────
export type Item = Entry & { id: string };

export const occursOn = (e: Entry, d: string) =>
  e.w
    ? d >= e.d && (!e.until || d <= e.until) && diffDays(e.d, d) % 7 === 0 && !e.skip?.includes(d)
    : e.d === d;

export function allEntries(s: State): Item[] {
  return Object.keys(s).filter((k) => k.startsWith('e:')).map((k) => ({ ...(s[k] as Entry), id: k.slice(2) }));
}

/** Prima ciò che ha un orario, poi i task, poi le note. */
export function entriesOn(all: Item[], d: string): Item[] {
  const rank = { event: 0, task: 1, note: 2 };
  return all
    .filter((e) => occursOn(e, d))
    .sort((a, b) => (a.t ?? '99').localeCompare(b.t ?? '99') || rank[a.k] - rank[b.k] || a.o - b.o);
}

const pad2 = (n: number) => String(n).padStart(2, '0');
export const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
export const toTime = (m: number) => `${pad2(Math.floor(m / 60) % 24)}:${pad2(m % 60)}`;
/** Inizio e fine in minuti, senza superare la mezzanotte. */
export const span = (e: Entry) => {
  const a = toMin(e.t!);
  return { a, b: Math.min(1440, a + (e.n ?? 60)) };
};

/** Promemoria da mandare adesso: fino a `ahead` minuti in anticipo e un quarto d'ora in ritardo. */
export function due(all: Item[], d: string, m: number, ahead = 2) {
  return all.filter((e) => e.t && e.a !== undefined && !e.s).flatMap((e) =>
    [d, addDays(d, 1)].filter((on) => occursOn(e, on)).flatMap((on) => {
      const start = diffDays(d, on) * 1440 + toMin(e.t!);
      const wait = start - e.a! - m;
      if (wait > ahead || wait <= -15) return [];
      const left = start - m;
      const body = left > 90 ? `${on === d ? 'Today' : 'Tomorrow'} at ${e.t}.` : left > 2 ? `In ${left} minutes, at ${e.t}.` : `Now, ${e.t}.`;
      return [{ key: `${e.id}:${on}:${e.t}:${e.a}`, title: e.x, body: e.p ? `${body} ${e.p.slice(0, 120)}` : body }];
    }));
}

/** "14:30 Dentist", "9.15-11 Lecture" → orario, durata, testo */
export function parseLine(line: string): { t?: string; n?: number; x: string } {
  const x = line.trim();
  const m = x.match(/^([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*[-–]\s*([01]?\d|2[0-4])(?:[:.]([0-5]\d))?)?\s+(.+)$/);
  if (!m) return { x };
  const t = `${m[1].padStart(2, '0')}:${m[2]}`;
  const n = m[3] ? Math.min(1440, +m[3] * 60 + +(m[4] ?? 0)) - toMin(t) : 0;
  return { t, ...(n >= 5 ? { n } : {}), x: m[5] };
}

/** Mette fianco a fianco ciò che si sovrappone: corsia e numero di corsie per ogni blocco. */
export function lanes(blocks: { a: number; b: number }[]) {
  const out = blocks.map(() => ({ lane: 0, of: 1 }));
  const order = blocks.map((_, i) => i).sort((i, j) => blocks[i].a - blocks[j].a || blocks[j].b - blocks[i].b);
  let group: number[] = [];
  let ends: number[] = [];
  const close = () => { for (const i of group) out[i].of = ends.length; group = []; ends = []; };
  for (const i of order) {
    const { a, b } = blocks[i];
    if (ends.length && ends.every((e) => e <= a)) close();
    let lane = ends.findIndex((e) => e <= a);
    if (lane < 0) lane = ends.length;
    ends[lane] = b;
    out[i].lane = lane;
    group.push(i);
  }
  close();
  return out;
}
