// Legge un file .ics (Apple, Google, Outlook) nel browser. Il file non viene mai caricato:
// arrivano al server solo le voci create qui.
import { addDays, diffDays, isDay, localDay, toMin, weekStart, weekday, type Entry } from './core.ts';

const END = '2027-12-31'; // le ripetizioni particolari si aprono fino a qui

type Prop = { v: string; params: Record<string, string> };
type Moment = { d: string; t?: string };
const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const MAX_REPEATS = 400;

/** Id ricavato dall'evento: reimportare lo stesso file non crea doppioni. */
function idOf(text: string) {
  const h = (seed: number) => {
    for (const c of text) seed = Math.imul(seed ^ c.codePointAt(0)!, 16777619);
    return (seed >>> 0).toString(36).padStart(7, '0');
  };
  return `i${h(2166136261)}${h(3141592653)}`;
}

function moment({ v, params }: Prop): Moment | null {
  const m = v.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/);
  if (!m) return null;
  const d = `${m[1]}-${m[2]}-${m[3]}`;
  if (!isDay(d)) return null;
  if (!m[4]) return { d };
  const wall = Date.parse(`${d}T${m[4]}:${m[5]}:00Z`);
  let real = wall;
  if (!m[7]) {
    try { // quanto dista quel fuso da UTC, in quel giorno
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
        timeZone: params.TZID || undefined, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
      }).formatToParts(wall).map((x) => [x.type, x.value]));
      real = wall - (Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - wall);
    } catch { // fuso sconosciuto: si tiene l'ora scritta
      return { d, t: `${m[4]}:${m[5]}` };
    }
  }
  const local = new Date(real);
  return { d: localDay(local), t: `${String(local.getHours()).padStart(2, '0')}:${String(local.getMinutes()).padStart(2, '0')}` };
}

const text = (p?: Prop) => (p?.v ?? '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();

export function importIcs(source: string) {
  const events: Record<string, Prop[]>[] = [];
  let event: Record<string, Prop[]> | null = null;
  let nested = 0; // dentro un evento ci sono blocchi (gli avvisi) da ignorare
  for (const line of source.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const m = line.match(/^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^:;]*))*):(.*)$/);
    if (!m) continue;
    const name = m[1].toUpperCase();
    if (name === 'BEGIN') { if (event) nested++; else if (m[3] === 'VEVENT') event = {}; continue; }
    if (name === 'END') { if (nested) nested--; else if (event) { events.push(event); event = null; } continue; }
    if (!event || nested) continue;
    const params = Object.fromEntries([...m[2].matchAll(/;([\w-]+)=("[^"]*"|[^:;]*)/g)].map((x) => [x[1].toUpperCase(), x[2].replace(/"/g, '')]));
    (event[name] ??= []).push({ v: m[3], params });
  }

  // Le singole date modificate di una serie escono dalla serie
  const moved: Record<string, string[]> = {};
  for (const e of events) {
    const at = e['RECURRENCE-ID']?.[0] && moment(e['RECURRENCE-ID'][0]);
    if (at) (moved[e.UID?.[0]?.v ?? ''] ??= []).push(at.d);
  }

  const entries: Record<string, Entry> = {};
  let partial = 0; // ripetizioni troppo particolari: resta solo la prima data
  let order = Date.now();
  for (const e of events) {
    const start = e.DTSTART?.[0] && moment(e.DTSTART[0]);
    if (!start || e.STATUS?.[0]?.v === 'CANCELLED') continue;
    const end = e.DTEND?.[0] && moment(e.DTEND[0]);
    const uid = `${e.UID?.[0]?.v ?? text(e.SUMMARY?.[0]) + start.d}${e['RECURRENCE-ID']?.[0]?.v ?? ''}`;
    const details = [text(e.LOCATION?.[0]), text(e.DESCRIPTION?.[0]), text(e.URL?.[0])].filter((x, i, a) => x && !a.slice(0, i).join().includes(x)).join('\n').slice(0, 1000);
    const base = (d: string): Entry => ({
      d, k: 'event', x: text(e.SUMMARY?.[0]).slice(0, 300) || 'Untitled', o: order++, ...(details ? { p: details } : {}),
      ...(start.t ? { t: start.t, n: length } : {}),
    });
    const length = start.t && end?.t ? Math.min(1440, Math.max(5, diffDays(start.d, end.d) * 1440 + toMin(end.t) - toMin(start.t))) : 60;
    const add = (d: string, extra: Partial<Entry> = {}) => { entries[idOf(`${uid}|${d}`)] = { ...base(d), ...extra }; };

    const rule = e.RRULE && !e['RECURRENCE-ID'] ? Object.fromEntries(e.RRULE[0].v.split(';').map((x) => x.split('='))) : null;
    if (!rule) {
      // Un evento di più giorni senza orario diventa una voce al giorno
      const days = !start.t && end ? Math.min(60, Math.max(1, diffDays(start.d, end.d))) : 1;
      for (let i = 0; i < days; i++) add(addDays(start.d, i));
      continue;
    }

    const skip = [...(e.EXDATE ?? []).flatMap((p) => p.v.split(',').map((v) => moment({ v, params: p.params })?.d ?? '')), ...(moved[e.UID?.[0]?.v ?? ''] ?? [])].filter(Boolean);
    const every = Number(rule.INTERVAL ?? 1);
    const byday: string[] = rule.BYDAY?.split(',') ?? [];
    const until = rule.UNTIL ? moment({ v: rule.UNTIL, params: {} })?.d : undefined;
    const plain = byday.every((x) => DAYS.includes(x)) && !rule.BYSETPOS;

    if (rule.FREQ === 'WEEKLY' && every === 1 && !rule.COUNT && plain) {
      for (const wd of byday.length ? byday.map((x) => DAYS.indexOf(x)) : [weekday(start.d)]) {
        const first = addDays(start.d, (wd - weekday(start.d) + 7) % 7);
        const mine = skip.filter((d) => weekday(d) === wd).slice(0, 60);
        if (!until || first <= until) add(first, { w: true, ...(until ? { until } : {}), ...(mine.length ? { skip: mine } : {}) });
      }
      continue;
    }
    const months = (d: string) => +d.slice(0, 4) * 12 + +d.slice(5, 7) - (+start.d.slice(0, 4) * 12 + +start.d.slice(5, 7));
    const onDay = (d: string) => byday.includes(DAYS[weekday(d)]);
    const hit: ((d: string) => boolean) | undefined = !plain ? undefined : {
      DAILY: (d: string) => diffDays(start.d, d) % every === 0 && (!byday.length || onDay(d)),
      WEEKLY: (d: string) => (diffDays(weekStart(start.d), weekStart(d)) / 7) % every === 0 && (byday.length ? onDay(d) : weekday(d) === weekday(start.d)),
      MONTHLY: byday.length || rule.BYMONTHDAY?.match(/[,-]/) ? undefined : (d: string) => months(d) % every === 0 && +d.slice(8) === +(rule.BYMONTHDAY ?? start.d.slice(8)),
      YEARLY: byday.length ? undefined : (d: string) => d.slice(5) === start.d.slice(5) && (months(d) / 12) % every === 0,
    }[rule.FREQ as string];
    if (!hit || !(every >= 1)) { partial++; add(start.d); continue; }
    let left = Math.min(Number(rule.COUNT ?? MAX_REPEATS), MAX_REPEATS);
    const last = until && until < END ? until : END;
    for (let d = start.d; d <= last && left > 0; d = addDays(d, 1)) {
      if (!hit(d)) continue;
      left--;
      if (!skip.includes(d)) add(d);
    }
  }
  return { entries, partial };
}
