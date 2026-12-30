// Pianificare scrivendo, gli esami e le statistiche. Solo regole, senza DOM: i test sono in /tests.
import { addDays, diffDays, entriesOn, span, toMin, toTime, weekday, type Entry, type Item } from './core.ts';

// ── CAPIRE LA FRASE ──────────────────────────────────────────
/** `min` senza `t`: ore da distribuire entro `until`. Con `t`: un blocco solo. */
export type Ask = { x: string; d?: string; t?: string; n?: number; min?: number; until?: string };
const DAYS: [string, ...string[]][] = [
  ['mon', 'monday', 'lun', 'lunedì', 'lunedi'], ['tue', 'tues', 'tuesday', 'mar', 'martedì', 'martedi'], ['wed', 'wednesday', 'mer', 'mercoledì', 'mercoledi'],
  ['thu', 'thur', 'thurs', 'thursday', 'gio', 'giovedì', 'giovedi'], ['fri', 'friday', 'ven', 'venerdì', 'venerdi'],
  ['sat', 'saturday', 'sab', 'sabato'], ['sun', 'sunday', 'dom', 'domenica'],
];
const MONTHS = ['jan|gen', 'feb', 'mar', 'apr', 'may|mag', 'jun|giu', 'jul|lug', 'aug|ago', 'sep|set', 'oct|ott', 'nov', 'dec|dic'];
const MONTH = `(?:${MONTHS.join('|')})[a-z]*`;
const monthOf = (s: string) => MONTHS.findIndex((m) => new RegExp(`^(?:${m})`, 'i').test(s));
const L = '(?:^|\\s+)'; // prima di ogni pezzo c'è uno spazio, o l'inizio
const END = '(?:by|before|until|entro|prima\\s+di)(?:\\s+(?:il|the))?\\s+';
const DATE = `(?:today|oggi|tomorrow|domani|(?:next\\s+)?(?:${DAYS.flat().sort((a, b) => b.length - a.length).join('|')})|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}|${MONTH}\\s+\\d{1,2}|\\d{1,2}/\\d{1,2}|(?:in|tra|fra)\\s+\\d{1,2}\\s+(?:days?|giorn[oi]|weeks?|settiman[ae]))`;
const HOUR = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?';

function dateOf(s: string, today: string): string | null {
  const w = s.toLowerCase().replace(/^next\s+/, '').trim();
  if (/^(today|oggi)$/.test(w)) return today;
  if (/^(tomorrow|domani)$/.test(w)) return addDays(today, 1);
  const ahead = w.match(/^(?:in|tra|fra)\s+(\d+)\s+(\w)/);
  if (ahead) return addDays(today, +ahead[1] * (/[ws]/.test(ahead[2]) ? 7 : 1));
  const i = DAYS.findIndex((names) => names.includes(w));
  if (i >= 0) return addDays(today, (i - weekday(today) + 7) % 7 || 7);
  const num = w.match(/^(\d{1,2})\/(\d{1,2})$/);
  const [day, month] = num ? [+num[1], +num[2] - 1] : [+(w.match(/\d+/)?.[0] ?? 0), monthOf(w.replace(/^\d+(?:st|nd|rd|th)?\s+/, ''))];
  if (month < 0 || month > 11 || !day) return null;
  for (const y of [+today.slice(0, 4), +today.slice(0, 4) + 1]) {
    const d = `${y}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (!isNaN(+new Date(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d && d >= today) return d;
  }
  return null;
}
const clockOf = (h: string, m = '0', half?: string) => {
  if (+h > (half ? 12 : 24)) return -1;
  const n = +h % (half ? 12 : 25) + (half?.toLowerCase() === 'pm' ? 12 : 0);
  return n <= 24 && +m < 60 ? n * 60 + +m : -1;
};

/** Legge date, orari e durate dal fondo della frase; ciò che resta è il testo. Inglese e italiano. */
export function parseAsk(line: string, today: string): Ask {
  const out: Ask = { x: line.replace(/\s+/g, ' ').trim() };
  const rules: [RegExp, (m: RegExpMatchArray) => boolean][] = [
    [new RegExp(`${L}(${END})(${DATE})$`, 'i'), (m) => {
      const d = dateOf(m[2], today);
      if (!d || out.until || out.d) return false;
      out.until = /^(before|prima)/i.test(m[1]) ? addDays(d, -1) : d;
      return true;
    }],
    [new RegExp(`${L}(?:(?:on|il)\\s+)?(${DATE})$`, 'i'), (m) => { const d = dateOf(m[1], today); if (!d || out.d || out.until) return false; out.d = d; return true; }],
    [new RegExp(`${L}(?:(?:from|dalle)\\s+)?${HOUR}\\s*(?:-|–|to|alle)\\s*${HOUR}$`, 'i'), (m) => {
      const [a, b] = [clockOf(m[1], m[2], m[3] ?? (m[6]?.toLowerCase() === 'am' ? 'am' : m[6] && +m[1] < 12 && +m[1] <= +m[4] ? m[6] : undefined)), clockOf(m[4], m[5], m[6])];
      if (out.t || a < 0 || b <= a || (a < 360 && !m[2])) return false; // "3-15" sono pagine, non le tre di notte
      out.t = toTime(a); out.n = b - a;
      return true;
    }],
    [new RegExp(`${L}(?:(?:at|alle|ore)\\s+(\\d{1,2})(?:[:.](\\d{2}))?|(\\d{1,2})[:.](\\d{2})|(\\d{1,2})\\s*(am|pm))$`, 'i'), (m) => {
      const a = clockOf(m[1] ?? m[3] ?? m[5], m[2] ?? m[4], m[6]);
      if (out.t || a < 0 || a >= 1440) return false;
      out.t = toTime(a);
      return true;
    }],
    [new RegExp(`${L}(?:(?:for|per)\\s+)?(?:(\\d{1,2}(?:[.,]\\d)?)\\s*(?:h|hours?|or[ae])(?:\\s*(\\d{1,2})(?:\\s*m(?:in)?)?)?|(\\d{1,3})\\s*(?:m|min|minutes?|minuti))$`, 'i'), (m) => {
      const n = m[3] ? +m[3] : Math.round(+m[1].replace(',', '.') * 60) + +(m[2] ?? 0);
      if (out.min || n < 5 || n > 60 * 60) return false;
      out.min = n;
      return true;
    }],
  ];
  for (let again = true; again;) {
    again = false;
    for (const [re, take] of rules) {
      const m = out.x.match(re);
      if (!m || m.index === 0 || !take(m)) continue; // deve restare qualcosa da scrivere
      out.x = out.x.slice(0, m.index).trim();
      again = true;
      break;
    }
  }
  if (out.t && out.min) { out.n = Math.min(out.min, 1440 - toMin(out.t)); delete out.min; }
  if (out.t && out.until) { out.d ??= out.until; delete out.until; }
  if (!out.min && out.until) { out.d = out.until; delete out.until; }
  return out;
}

// ── TROVARE IL TEMPO ─────────────────────────────────────────
export type Slot = { d: string; a: number; n: number };
const FROM = 8 * 60;
const TO = 21 * 60;
const PAUSE = 15; // respiro tra un impegno e l'altro
const SESSION = 90;
/** Quanto studi di solito in ogni ora. Senza storia: mattina e metà pomeriggio. */
export function byHour(all: Item[], since = ''): number[] {
  const out = Array<number>(24).fill(0);
  for (const e of all) {
    if (!e.r || !e.t || e.d < since) continue;
    const { a, b } = span(e);
    const share = Math.min(1, e.r / (b - a)); // se hai fatto pause, si spalmano
    for (let h = Math.floor(a / 60); h * 60 < b; h++) out[h] += (Math.min(b, h * 60 + 60) - Math.max(a, h * 60)) * share;
  }
  return out;
}
const HABIT = Array.from({ length: 24 }, (_, h) => (h >= 9 && h < 12 ? 1 : h >= 15 && h < 18 ? 0.9 : 0.4));

/** Divide i minuti in sessioni e le mette negli spazi liberi: giorni equilibrati, ore in cui rendi di più. */
export function findTime(all: Item[], min: number, today: string, now: number, until = addDays(today, 6), whole = false): { slots: Slot[]; left: number } {
  const last = until < today ? today : until > addDays(today, 60) ? addDays(today, 60) : until;
  const count = whole ? 1 : Math.max(1, Math.ceil(min / SESSION));
  const each = Math.max(5, whole ? min : Math.ceil(min / count / 15) * 15);
  const used = byHour(all);
  const top = Math.max(...used);
  const like = used.reduce((a, b) => a + b, 0) > 600 ? used.map((v, h) => 0.7 * (v / top) + 0.3 * HABIT[h]) : HABIT;
  const days = Array.from({ length: diffDays(today, last) + 1 }, (_, i) => addDays(today, i)).map((d) => {
    const on = entriesOn(all, d).filter((e) => e.t && e.s !== 2 && e.s !== 3);
    return { d, busy: on.map(span), load: on.filter((e) => e.k === 'task').reduce((s, e) => s + (e.n ?? 60), 0) };
  });
  const best = (day: (typeof days)[number], n: number) => {
    let top: { a: number; score: number } | null = null;
    for (let a = day.d === today ? Math.max(FROM, Math.ceil((now + 5) / 15) * 15) : FROM; a + n <= TO; a += 15) {
      if (day.busy.some((b) => a < b.b + PAUSE && a + n > b.a - PAUSE)) continue;
      let score = 0;
      for (let m = a; m < a + n; m += 15) score += like[Math.floor(m / 60)];
      score /= n / 15;
      if (!top || score > top.score + 0.001) top = { a, score };
    }
    return top;
  };
  const slots: Slot[] = [];
  let left = min;
  while (left > 0) {
    const n = Math.min(each, Math.max(15, left));
    const options = days.map((day) => ({ day, at: best(day, n) })).filter((o) => o.at);
    if (!options.length) break;
    // Prima i giorni più liberi; a parità, il più vicino
    const { day, at } = options.reduce((a, b) => (b.day.load < a.day.load ? b : a));
    slots.push({ d: day.d, a: at!.a, n });
    day.busy.push({ a: at!.a, b: at!.a + n });
    day.load += n;
    left -= n;
  }
  return { slots: slots.sort((p, q) => p.d.localeCompare(q.d) || p.a - q.a), left: Math.max(0, left) };
}

/** I blocchi di studio passati e mai iniziati, delle ultime due settimane. */
export const missed = (all: Item[], today: string, now: number) => all
  .filter((e) => e.k === 'task' && e.t && !e.s && !e.r && !e.w && e.d >= addDays(today, -14) && (e.d < today || (e.d === today && span(e).b <= now)))
  .sort((a, b) => a.d.localeCompare(b.d) || a.t!.localeCompare(b.t!));

// ── MATERIE ED ESAMI ─────────────────────────────────────────
const EXAM = /\b(?:mock\s+exam|final\s+exam|exam|midterm|esame|parziale|appello)\b/i;
export const isExam = (e: Entry) => e.k !== 'note' && !e.w && EXAM.test(e.x);
const trim = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s:,–-]+|[\s:,–-]+$/g, '');
/** "Statistics: chapter 4" → Statistics. Senza due punti si toglie solo il numero in fondo. */
export const subject = (x: string) => trim(x.includes(':') ? x.split(':')[0] : x.replace(/\s+\d+$/, '')) || trim(x);
/** "Statistics exam" → Statistics; "Exam" da solo non ha materia. */
export const examOf = (x: string) => trim(x.replace(EXAM, ' ').replace(/\s(?:of|di)\s*$|^\s*(?:of|di)\s/i, ' '));
export type Exam = { id: string; d: string; x: string; days: number; min: number | null };
/** I prossimi esami, con quanto hai studiato quella materia negli ultimi 120 giorni. */
export function exams(all: Item[], today: string): Exam[] {
  return all.filter((e) => isExam(e) && e.d >= today && e.s !== 3 && e.s !== 2).sort((a, b) => a.d.localeCompare(b.d)).map((e) => {
    const s = examOf(e.x).toLowerCase();
    const min = s ? all.reduce((sum, o) => sum + (o.r && o.d >= addDays(today, -120) && o.x.toLowerCase().includes(s) ? o.r : 0), 0) : null;
    return { id: e.id, d: e.d, x: e.x, days: diffDays(today, e.d), min };
  });
}

// ── DOVE VA IL TEMPO ─────────────────────────────────────────
export function insights(all: Item[], today: string, monday: string) {
  const since = addDays(today, -55);
  const sum = (from: string, to: string) => all.reduce((s, e) => s + (e.r && e.d >= from && e.d <= to ? e.r : 0), 0);
  const names = new Map<string, { name: string; min: number }>();
  let [plan, real, count] = [0, 0, 0];
  for (const e of all) {
    if (!e.r) continue;
    if (e.d >= monday && e.d <= addDays(monday, 6)) {
      const key = subject(e.x).toLowerCase();
      const s = names.get(key) ?? { name: subject(e.x), min: 0 };
      s.min += e.r;
      names.set(key, s);
    }
    if (e.pl && e.d >= since) { plan += e.pl; real += e.r; count++; }
  }
  const hours = byHour(all, since);
  const peak = Math.max(...hours);
  return {
    subjects: [...names.values()].sort((a, b) => b.min - a.min), hours,
    best: peak >= 60 ? hours.indexOf(peak) : null, // con meno di un'ora di dati non si dice nulla
    ratio: count >= 3 ? real / plan : null,
    // La settimana prima, fino allo stesso giorno: altrimenti il lunedì sembra sempre un disastro
    week: sum(monday, addDays(monday, 6)), before: sum(addDays(monday, -7), addDays(monday, today >= monday && today <= addDays(monday, 6) ? diffDays(monday, today) - 7 : -1)),
  };
}
