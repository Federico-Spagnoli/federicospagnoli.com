// Polaris: il calendario per studiare. Un solo flusso: set() cambia i dati → render() → invio al server.
import {
  MAX_TASKS,
  addDays, allEntries, challenge, entriesOn, finish, kept, lanes, localDay, occursOn,
  parseLine, span, studied, toTime, weekStart,
  type Entry, type Item, type Log, type State, type Timer,
} from './core';
import { importIcs } from './ics';
import { check, enable, wake } from './notify';
import { flush, set, signOut, state, watch, type Patch } from './sync';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', o);
const hours = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`);

// ── STATO DELLA VISTA ────────────────────────────────────────
let today = localDay();
let day = today; // il giorno scelto; su schermi larghi si vede tutta la sua settimana
const wide = matchMedia('(min-width: 64rem)');
const days = () => (wide.matches ? Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i)) : [day]);
const PX = 0.8; // pixel per minuto: 48 all'ora
const GUTTER = () => `${wide.matches ? '3rem' : '2.5rem'} repeat(${days().length}, minmax(0, 1fr))`;
const SYMBOL = { task: '•', event: '○', note: '–' };

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
const strip = ({ id: _, ...e }: Item): Entry => e;
const find = (id: string) => ({ ...(state[`e:${id}`] as Entry), id }) as Item;
const taskCount = (d: string) => entriesOn(allEntries(state), d).filter((e) => e.k === 'task' && !e.t && (e.s ?? 0) < 2).length;
let sayTimer = 0;
const say = (t: string, undoable = false) => {
  $('say').textContent = t;
  if (undoable) $('say').insertAdjacentHTML('beforeend', ' <button data-act="undo" class="underline underline-offset-4">Undo</button>');
  clearTimeout(sayTimer);
  sayTimer = window.setTimeout(() => { $('say').textContent = ''; }, 6000);
};

// ── RENDER ───────────────────────────────────────────────────
let sel: { id: string; on: string } | null = null; // la voce selezionata
let busy = false; // si sta scrivendo o trascinando: ridisegnare ora farebbe perdere il gesto
let stale = false;
let pressing = false; // tra premere e rilasciare: se il pulsante venisse ridisegnato, il clic andrebbe perso
function render() {
  if (busy || pressing) { stale = true; return; }
  stale = false;
  const focus = (document.activeElement as HTMLElement | null)?.dataset?.f;
  renderTotals();
  renderWeek();
  renderBar();
  drawClock();
  if (focus && document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-f="${focus}"]`)?.focus();
}
addEventListener('pointerdown', () => { pressing = true; }, true);
for (const up of ['pointerup', 'pointercancel']) {
  addEventListener(up, () => setTimeout(() => { pressing = false; if (stale && !busy) render(); }, 80));
}
addEventListener('click', () => { pressing = false; if (stale && !busy) setTimeout(() => stale && render()); }, true);
function free() {
  busy = false;
  if (stale) render();
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Quanto hai studiato: oggi e in questa settimana. */
function renderTotals() {
  const all = allEntries(state);
  const monday = weekStart(day);
  const t = timer(); // anche i minuti che stanno passando adesso
  const now = t ? Math.floor(elapsed(t) / 60_000) : 0;
  const of = (d: string) => studied(state, all, d) + (t?.d === d ? now : 0);
  const sum = Array.from({ length: 7 }, (_, i) => of(addDays(monday, i))).reduce((a, n) => a + n, 0);
  $('time').innerHTML = `<b class="font-semibold text-paper">${hours(of(today))}</b> today<span class="mx-2 text-paper/25">/</span><b class="font-semibold text-paper">${hours(sum)}</b> ${monday === weekStart(today) ? 'this' : 'that'} week`;
}
/** La challenge di Stella: una riga sola, e solo per chi ne ha una. */
function star(d: string) {
  const c = d <= today ? challenge(state, d) : null;
  if (!c) return '';
  const on = kept(state, d);
  const can = d >= addDays(today, -1); // si segna solo oggi o ieri: il resto è storia
  return `<button data-act="keep" data-d="${d}" data-f="k-${d}" ${can ? '' : 'disabled'} aria-pressed="${on}" class="flex w-full items-start rounded-lg text-left text-sm leading-5 ${can ? 'hover:bg-white/5' : ''} ${on ? 'text-paper/45' : can ? '' : 'text-paper/30'}"><svg viewBox="0 0 24 24" class="m-1.5 h-4 w-4 shrink-0 lg:mx-1 ${on ? 'text-accent' : 'text-paper/40'}" aria-hidden="true"><path d="M12 3.5l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6-4.5-4.1 6-.7z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg><span class="min-w-0 py-1 [overflow-wrap:anywhere]">${esc(c)}</span></button>`;
}

const markOf = (e: Item) => (e.k !== 'task' ? SYMBOL[e.k] : ['•', '×', '>', '–'][e.s ?? 0]);
const bullet = (e: Item, size: string) => e.k === 'task'
  ? `<button data-act="toggle" data-id="${e.id}" data-f="t-${e.id}-${e.d}" title="• to do   × done   > tomorrow   – dropped" aria-label="${['To do', 'Done', 'Moved to the next day', 'Dropped'][e.s ?? 0]}, change: ${esc(e.x)}" class="${size} shrink-0 rounded-md text-accent transition-transform hover:bg-white/10 active:scale-75">${markOf(e)}</button>`
  : `<span class="${size} flex shrink-0 items-center justify-center text-paper/50">${markOf(e)}</span>`;

function renderWeek() {
  const list = days();
  const all = allEntries(state);
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i));
  $('month-name').textContent = fmt(day, { month: wide.matches ? 'long' : 'short', year: 'numeric' });
  $('heads').innerHTML = (wide.matches ? '<span></span>' : '') + week.map((d) => {
    const on = d === day;
    const full = Math.min(100, (studied(state, all, d) / 240) * 100); // quattro ore riempiono la barra
    return `<button data-act="open" data-d="${d}" data-f="h-${d}" ${on ? 'aria-current="date"' : ''} aria-label="${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}" class="flex flex-col items-center gap-1 pb-2 text-xs ${d === today ? 'text-accent' : 'text-paper/60'} lg:flex-row lg:justify-center lg:gap-2 lg:text-sm">
      ${fmt(d, { weekday: wide.matches ? 'short' : 'narrow' })}<span class="flex h-8 w-8 items-center justify-center rounded-full text-base lining-nums ${on ? (d === today ? 'bg-accent text-ink' : 'bg-white/20 text-paper') : ''}">${+d.slice(8)}</span><span class="h-1 w-7 overflow-hidden rounded-full ${full ? 'bg-white/10' : !wide.matches && entriesOn(all, d).length ? 'bg-white/15' : ''} lg:w-10" title="Studied ${hours(studied(state, all, d))}"><span class="block h-full rounded-full bg-accent" style="width:${full}%"></span></span></button>`;
  }).join('');

  // Senza orario: i task del giorno, come sul taccuino
  const old = all.filter((e) => e.k === 'task' && !e.s && e.d < today && e.d >= addDays(today, -14));
  $('tray').style.gridTemplateColumns = GUTTER();
  $('tray').innerHTML = `<span class="py-2.5 text-center text-[10px] text-paper/40">bullet<br>list</span>` + list.map((d) => `
    <div data-tray="${d}" class="min-w-0 border-l border-white/[0.07] p-1">
      ${star(d)}
      <ul>${entriesOn(all, d).filter((e) => !e.t).map((e) => `
        <li data-e="${e.id}" data-day="${d}" class="flex items-start rounded-lg text-sm hover:bg-white/5 ${picked(e, d)}">${bullet(e, 'h-9 w-7 text-lg lg:h-7 lg:w-6')}
          <button data-act="pick" data-id="${e.id}" data-day="${d}" data-f="e-${e.id}" class="min-w-0 flex-1 py-2 pr-1 text-left leading-5 [overflow-wrap:anywhere] lg:py-1 ${e.s ? 'text-paper/40' : ''} ${e.s === 1 || e.s === 3 ? 'line-through' : ''} ${e.k === 'note' ? 'italic text-paper/70' : ''}">${esc(e.x)}</button></li>`).join('')}</ul>
      ${d === today && old.length ? `<button data-act="bring" class="mb-1 w-full rounded-lg bg-accent/15 px-2 py-1.5 text-left text-xs text-accent">&gt; Bring ${old.length} unfinished here</button>` : ''}
      <button data-act="write" data-d="${d}" data-f="w-${d}" aria-label="Write on ${fmt(d, { day: 'numeric', month: 'long' })}" class="h-7 w-full rounded-lg px-2 text-left text-paper/30 transition-colors hover:bg-white/5 hover:text-paper">+</button>
    </div>`).join('');

  $('grid').style.gridTemplateColumns = GUTTER();
  $('grid').style.height = `${1440 * PX}px`;
  $('grid').innerHTML = `<div class="relative">${Array.from({ length: 23 }, (_, h) =>
    `<span class="absolute right-2 -translate-y-1/2 text-[10px] text-paper/45" style="top:${(h + 1) * 60 * PX}px">${h + 1}:00</span>`).join('')}</div>` + list.map((d) => {
    const items = entriesOn(all, d).filter((e) => e.t).map(live);
    const spans = items.map(span);
    // Un blocco breve occupa comunque 20 minuti di spazio, altrimenti non si legge
    const at = lanes(spans.map(({ a, b }) => ({ a, b: Math.max(b, a + 25) })));
    return `<div data-col="${d}" class="relative min-w-0 cursor-cell border-l border-white/[0.07] ${d === today ? 'bg-white/[0.025]' : ''}" style="background-image:linear-gradient(rgb(255 255 255/.07) 1px,transparent 1px);background-size:100% ${60 * PX}px">
      ${items.map((e, i) => block(e, d, spans[i], at[i])).join('')}
      ${sessions(d)}</div>`;
  }).join('') + '<div id="now" class="pointer-events-none absolute z-20 h-px bg-accent" hidden><span class="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-accent"></span></div>';
  placeNow();
}

const timer = () => state.timer as Timer | undefined;
/** Il blocco che stai studiando resta dove l'avevi messo e cresce se superi il previsto.
 *  Si sposta solo se l'hai avviato fuori dal suo orario. */
const live = (e: Item): Item => {
  const t = timer();
  if (!t || t.id !== e.id) return e;
  const start = minuteOf(t.at);
  const now = start + Math.floor(elapsed(t) / 60_000);
  const { a, b } = e.t ? span(e) : { a: start, b: start + 60 };
  const inside = !!e.r || (start >= a && start < b);
  const from = inside ? a : start;
  return { ...e, s: 0, t: toTime(from), n: Math.max(inside ? b - a : e.n ?? 60, Math.min(1440, now) - from) };
};
function block(e: Item, d: string, { a, b }: { a: number; b: number }, { lane, of }: { lane: number; of: number }) {
  const t = timer();
  const running = !!t && t.id === e.id;
  const h = Math.max(running ? 40 : 20, (b - a) * PX - 2);
  const short = h < 38;
  const look = running ? 'border-accent bg-[#2a211c] ring-1 ring-accent' : e.k === 'task' ? 'border-paper bg-[#38383c]' : 'border-paper/40 bg-[#212124]';
  const can = d === today && e.k === 'task' && (!e.s || !!e.r) && !e.w && !running; // un blocco fermato si può riprendere
  const when = running ? `<span data-clock>${clock(t)}</span> of ${hours(e.pl ?? (state[`e:${e.id}`] as Entry).n ?? 60)}`
    : e.r ? `${hours(e.r)} of ${hours(e.pl ?? e.r)}` : `${e.t}${short ? '' : `–${toTime(b)}`}`;
  const bell = e.a === undefined ? '' : ` <svg viewBox="0 0 12 12" class="mb-0.5 inline h-2.5 w-2.5" fill="currentColor" role="img" aria-label="Reminder on"><path d="M6 .8a3.2 3.2 0 0 0-3.2 3.2v2.2L1.6 8.6h8.8L9.2 6.2V4A3.2 3.2 0 0 0 6 .8ZM4.7 9.5a1.3 1.3 0 0 0 2.6 0Z"/></svg>`;
  return `<div data-e="${e.id}" data-day="${d}" class="absolute z-10 cursor-grab overflow-hidden rounded-md border-l-2 text-xs leading-4 ${look} ${e.s && !e.r ? 'opacity-50' : ''} ${picked(e, d)}"
    style="top:${a * PX + 1}px;height:${h}px;left:calc(${(lane / of) * 100}% + 7px);width:calc(${100 / of}% - 9px)">
    ${running ? `<span data-fill class="absolute inset-x-0 top-0 bg-accent/35" style="top:${Math.max(0, minuteOf(t.at) - a) * PX}px;height:${(elapsed(t) / 60_000) * PX}px"></span>` : ''}
    <div class="relative flex h-full items-start">${e.k === 'task' ? bullet(e, `${short ? 'h-5' : 'h-7'} w-6 text-base leading-none`) : ''}
      <button data-act="pick" data-id="${e.id}" data-day="${d}" data-f="e-${e.id}-${d}" class="flex h-full min-w-0 flex-1 items-start text-left ${e.k === 'task' ? '' : 'pl-1.5'} ${short ? 'py-0.5' : 'py-1.5'} pr-1">
        <span class="min-w-0 ${short ? 'truncate' : ''}"><span class="${e.s === 1 || e.s === 3 ? 'line-through' : ''} font-medium [overflow-wrap:anywhere]">${esc(e.x)}</span>${short ? ' ' : '<br>'}<span class="tabular-nums text-paper/60">${when}${bell}</span></span></button>
      ${can || running ? `<button data-act="${running ? 'stop' : 'start'}" data-id="${e.id}" data-f="p-${e.id}" aria-label="${running ? 'Stop' : e.r ? 'Resume' : 'Start'} ${esc(e.x)}" class="grid ${short ? 'h-5 w-6' : 'm-1 h-7 w-7'} shrink-0 place-items-center rounded-full ${running ? 'bg-accent text-ink' : 'bg-white/15 hover:bg-accent hover:text-ink'}"><svg viewBox="0 0 10 10" class="h-2.5 w-2.5" fill="currentColor" aria-hidden="true"><path d="${running ? 'M1 1h8v8H1z' : 'M2 .5v9L9.5 5z'}" /></svg></button>` : ''}</div>
    ${running ? '' : '<span data-resize class="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize"></span>'}</div>`;
}

/** Le sessioni del vecchio timer: una striscia lungo il bordo del giorno. */
function sessions(d: string) {
  const done = Object.keys(state).filter((k) => k.startsWith('log:')).map((k) => state[k] as Log).filter((l) => l.d === d);
  return done.map((l) => `<span title="Studied ${hours(l.m)}" class="absolute left-0 z-10 w-1 rounded-full bg-accent" style="top:${l.a * PX}px;height:${Math.max(3, l.m * PX)}px"></span>`).join('');
}
const minuteOf = (ms: number) => { const t = new Date(ms); return t.getHours() * 60 + t.getMinutes(); };

function placeNow() {
  const line = document.getElementById('now');
  const col = document.querySelector<HTMLElement>(`[data-col="${today}"]`);
  if (!line) return;
  line.hidden = !col;
  if (!col) return;
  line.style.top = `${minuteOf(Date.now()) * PX}px`;
  line.style.left = `${col.offsetLeft}px`;
  line.style.width = `${col.offsetWidth}px`;
}

// ── STUDIO ───────────────────────────────────────────────────
// Il tempo sta nel blocco: lo avvii, lo fermi, e il blocco prende la durata vera.
// Si salva solo l'ora d'inizio: funziona a schermo spento e continua su un altro dispositivo.
const LONG_MIN = 240; // oltre le 4 ore chiede conferma: forse è rimasto acceso
const title = document.title;
const elapsed = (t: Timer) => Math.max(0, Date.now() - t.at); // mai negativo, se due dispositivi hanno orologi diversi
const running = () => { const id = timer()?.id; return id ? (state[`e:${id}`] as Entry | undefined) : undefined; };
/** Il tempo di oggi su quel blocco: se l'hai ripreso, riparte da dov'era. */
function clock(t: Timer) {
  const sec = Math.floor(elapsed(t) / 1000) + (running()?.r ?? 0) * 60;
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(sec / 3600);
  return `${h ? `${h}:` : ''}${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`;
}
function drawClock() {
  const t = timer();
  document.title = t ? `${clock(t)} ${running()?.x ?? 'Study'}` : title;
  // La barra del timer si vede sempre, anche guardando un altro giorno: Stop è sempre a portata
  $('running').hidden = !t;
  if (!t) { if (focus.open) focus.close(); return; }
  drawFocus(t);
  $('running-name').textContent = running()?.x ?? 'Study';
  for (const el of document.querySelectorAll('[data-clock]')) el.textContent = clock(t);
}

// ── A SCHERMO INTERO ─────────────────────────────────────────
// Solo il tempo e ciò che stai studiando. Lo schermo resta acceso finché è aperto.
const focus = $<HTMLDialogElement>('focus');
let lock: { release(): Promise<void> } | null = null;
function drawFocus(t: Timer) {
  if (!focus.open) return;
  const e = running();
  const plan = e?.pl ?? e?.n ?? 60;
  const min = elapsed(t) / 60_000 + (e?.r ?? 0);
  const p = Math.min(1, min / plan);
  $('focus-name').textContent = e?.x ?? 'Study';
  $('focus-left').textContent = min < plan ? `${hours(Math.ceil(plan - min))} to go` : `${hours(Math.floor(min - plan))} past the plan`;
  $('focus-ring').style.strokeDashoffset = String(1 - p);
  focus.style.setProperty('--p', p.toFixed(3));
}
async function wakeLock() {
  try { lock = focus.open && !document.hidden ? await navigator.wakeLock.request('screen') : null; } catch { /* non supportato: pazienza */ }
}
function openFocus() {
  if (!timer() || focus.open) return;
  focus.showModal();
  drawClock();
  wakeLock();
}
focus.addEventListener('close', () => { lock?.release().catch(() => {}); lock = null; });
document.addEventListener('visibilitychange', wakeLock);

let minute = -1;
function tick() {
  const now = localDay();
  if (now !== today) { // mezzanotte passata con la pagina aperta
    if (day === today) day = now;
    today = now;
    render();
  }
  drawClock();
  const m = minuteOf(Date.now());
  if (m !== minute) { // ogni minuto avanzano la linea dell'ora e la sessione in corso
    minute = m;
    if (timer()) render();
    else placeNow();
    check(allEntries(state), today, m);
  }
}
setInterval(tick, 500);

function stopTimer(): Patch | null {
  const t = timer();
  if (!t) return {};
  let min = Math.floor(elapsed(t) / 60_000);
  if (min > LONG_MIN) {
    const answer = prompt(`The timer ran for ${hours(min)}. How many minutes did you really study?`, String(min));
    if (answer === null) return null; // annullato: continua a contare
    const n = Math.floor(Number(answer));
    if (!answer.trim() || !(n >= 0)) return null;
    min = Math.min(min, n);
  }
  if (!min) { say('Under a minute, so it was not counted.'); return { timer: null }; }
  min = Math.min(1440, min);
  const e = (t.id && (state[`e:${t.id}`] as Entry | undefined)) || { d: t.d, k: 'task' as const, x: 'Study', n: min, o: Date.now() };
  const next = finish(e, minuteOf(t.at), min);
  say(`Planned ${hours(next.pl!)}, studied ${hours(next.r!)}.`);
  return { timer: null, [`e:${t.id ?? newId()}`]: next };
}
function stop() {
  const p = stopTimer();
  if (p) set(p);
  return !!p;
}

// ── SELEZIONARE ──────────────────────────────────────────────
// Un clic seleziona, un altro clic riscrive, Canc elimina. Le altre opzioni stanno nella barra in basso.
const picked = (e: Item, d: string) => (sel?.id === e.id && sel.on === d ? 'outline outline-2 outline-offset-1 outline-paper !opacity-100' : '');
function pick(next: typeof sel) {
  sel = next;
  render();
}
let undo: Patch | null = null;
function remove(e: Item, how: 'one' | 'all' | 'rest', on: string) {
  const key = `e:${e.id}`;
  undo = { [key]: strip(e) };
  sel = null;
  const p: Patch = e.w && how === 'one' ? { [key]: { ...strip(e), skip: [...(e.skip ?? []), on].slice(-60) } }
    : e.w && how === 'rest' && on > e.d ? { [key]: { ...strip(e), until: addDays(on, -1) } } : { [key]: null };
  if (timer()?.id === e.id) p.timer = null;
  set(p);
  say('Deleted.', true);
}
const REMIND: [number | undefined, string][] = [[undefined, 'Remind me'], [0, 'At the start'], [10, '10 min before'], [30, '30 min before'], [60, '1 h before'], [1440, '1 day before']];
function renderBar() {
  const e = sel && state[`e:${sel.id}`] ? find(sel.id) : null;
  if (!e || !occursOn(e, sel!.on)) sel = null;
  $('bar').hidden = !sel;
  if (!sel || !e) return;
  const b = (act: string, text: string, on = false) => `<button data-act="${act}" data-f="b-${act}" ${on ? 'aria-pressed="true"' : ''} class="h-9 shrink-0 rounded-full px-3 ${on ? 'bg-paper text-ink' : 'hover:bg-white/10'}">${text}</button>`;
  const links = [...new Set(e.p?.match(/https?:\/\/[^\s<>"]+/g) ?? [])];
  $('bar').innerHTML = b('kind', { task: '• Task', event: '○ Event', note: '– Note' }[e.k]) + b('weekly', 'Weekly', !!e.w)
    + (e.t && e.k !== 'note' ? b('remind', REMIND.find(([a]) => a === e.a)?.[1] ?? `${e.a} min before`, e.a !== undefined) : '')
    + (links.length ? links.slice(0, 2).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" class="flex h-9 shrink-0 items-center rounded-full px-3 underline underline-offset-4 hover:bg-white/10">Open link</a>`).join('') : '')
    + b('detail', e.p ? esc(e.p.replace(/\s+/g, ' ').slice(0, 28)) : 'Details')
    + (e.w ? b('delete', 'Delete this one') + b('rest', 'From here on') + b('all', 'All') : b('delete', 'Delete'));
}
/** Luogo, link o appunti: una riga sola, nella barra stessa. */
function detail() {
  const e = find(sel!.id);
  busy = true;
  const input = document.createElement('input');
  input.value = e.p ?? '';
  input.maxLength = 1000;
  input.placeholder = 'Place, link, details';
  input.setAttribute('aria-label', 'Details');
  input.className = 'h-9 w-72 max-w-full min-w-0 flex-1 bg-transparent px-3 text-base outline-none lg:text-sm';
  $('bar').replaceChildren(input);
  let closed = false;
  const close = (save: boolean) => {
    if (closed) return;
    closed = true;
    busy = false;
    const { p: _, ...rest } = strip(e);
    const p = input.value.trim();
    if (save && p !== (e.p ?? '')) set({ [`e:${e.id}`]: p ? { ...rest, p } : rest });
    else render();
  };
  input.addEventListener('keydown', (k) => {
    k.stopPropagation();
    if (k.key === 'Enter' && !k.isComposing) close(true);
    if (k.key === 'Escape') close(false);
  });
  input.addEventListener('blur', () => close(true));
  input.focus();
}
document.addEventListener('keydown', (k) => {
  if (busy || focus.open || (k.target as HTMLElement).closest('input')) return;
  if (k.key === 'f' && !k.metaKey && !k.ctrlKey && !k.altKey && timer()) { k.preventDefault(); return openFocus(); }
  if ((k.metaKey || k.ctrlKey) && k.key === 'z' && undo) { k.preventDefault(); return actions.undo($('say')); }
  if (!sel || k.metaKey || k.ctrlKey || k.altKey) return;
  const e = find(sel.id);
  const step = { ArrowUp: [0, -15], ArrowDown: [0, 15], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k.key];
  if (k.key === 'Delete' || k.key === 'Backspace') remove(e, 'one', sel.on);
  else if (k.key === 'Escape') pick(null);
  else if (k.key === 'x' && e.k === 'task') toggle(e);
  else if (k.key === 'Enter' && !(k.target as HTMLElement).closest('button')) rewrite(e, sel.on);
  else if (step && !e.w && timer()?.id !== e.id && e.s !== 2) {
    const { a, b } = e.t ? span(e) : { a: 0, b: 60 };
    if (!e.t && step[1]) return;
    const d = addDays(e.d, step[0]);
    const at = Math.max(0, Math.min(1440 - (b - a), a + step[1]));
    sel = { id: e.id, on: d };
    if (step[0]) day = d;
    place(e, e.d, d, e.t ? at : undefined, b - a);
    render();
  } else return;
  k.preventDefault();
});

// ── SCRIVERE SULLA PAGINA ────────────────────────────────────
/** Apre una riga di testo direttamente nel punto toccato. Invio salva, Esc annulla. */
function write(d: string, a?: number, n = 60, old?: Item) {
  const host = document.querySelector<HTMLElement>(a === undefined ? `[data-tray="${d}"]` : `[data-col="${d}"]`);
  if (!host || busy) return;
  busy = true;
  if (!old) sel = null;
  const input = document.createElement('input');
  input.maxLength = 300;
  input.autocomplete = 'off';
  input.enterKeyHint = 'done';
  input.setAttribute('aria-label', old ? 'Text' : a === undefined ? 'New bullet' : `New entry at ${toTime(a)}`);
  input.placeholder = a === undefined ? 'Bullet, or 14:30-16 Lab' : `${toTime(a)}–${toTime(a + n)}`;
  input.className = 'rounded-md border-l-2 border-accent bg-[#3d3d3d] px-2 text-base outline-none placeholder:text-paper/40 lg:text-sm';
  if (a === undefined) {
    input.classList.add('h-9', 'w-full');
    (old ? host.querySelector(`[data-e="${old.id}"]`) : host.querySelector('[data-act=write]'))!.replaceWith(input);
  } else {
    input.classList.add('absolute', 'z-30');
    input.style.cssText = `top:${a * PX + 1}px;height:${Math.max(26, n * PX - 2)}px;left:7px;width:calc(100% - 9px)`;
    host.append(input);
  }
  if (old) input.value = old.x;
  let closed = false;
  const close = (save: boolean, again = false) => {
    if (closed) return;
    closed = true;
    busy = false;
    const typed = parseLine(input.value);
    if (old) { // riscrivere: cambia il testo, e l'orario se l'hai scritto davanti
      const next: Entry = { ...strip(old), x: typed.x };
      if (typed.t && !old.r && timer()?.id !== old.id) { next.t = typed.t; next.n = typed.n ?? old.n ?? 60; }
      if (save && typed.x && input.value !== old.x) set({ [`e:${old.id}`]: next });
      else render();
      return;
    }
    if (save && typed.x) {
      const sign = typed.x.match(/^([-–○])\s+(.+)$/); // "- " nota, "○ " evento, come sul taccuino
      const entry: Entry = { d, k: !sign ? 'task' : sign[1] === '○' ? 'event' : 'note', x: sign ? sign[2] : typed.x, o: Date.now() };
      if (typed.t) { entry.t = typed.t; if (typed.n) entry.n = typed.n; }
      else if (a !== undefined) { entry.t = toTime(a); entry.n = n; }
      if (entry.k === 'task' && !entry.t && taskCount(d) >= MAX_TASKS) say('Three bullets is enough for a day. Give this one a time instead.');
      else {
        const id = newId();
        const patch: Patch = { [`e:${id}`]: entry };
        if (entry.t && entry.k === 'task' && d === today && !timer()) { // messo su adesso: si comincia subito
          const { a: from, b: to } = span(entry);
          const now = minuteOf(Date.now());
          if (now >= from && now < to) { patch.timer = { at: Date.now(), d, id }; say('Started. Stop it when you finish.'); }
        }
        set(patch);
        if (again && !entry.t && taskCount(d) < MAX_TASKS) write(d);
        return;
      }
    }
    render();
  };
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') close(true, true);
    if (e.key === 'Escape') close(false);
  });
  input.addEventListener('blur', () => close(true));
  input.focus({ preventScroll: a === undefined });
  if (old) input.select();
}
function rewrite(e: Item, on: string) {
  const { t } = live(e);
  const s = t ? span(live(e)) : null;
  write(on, s?.a, s ? s.b - s.a : 60, e);
}

// ── TRASCINARE ───────────────────────────────────────────────
// Mouse: subito. Dito: tieni premuto un attimo, così lo scorrimento resta normale.
type Drag = { mode: 'move' | 'resize' | 'new'; e?: Item; from: string; grab: number; x: number; y: number; live: boolean; d: string; a?: number; n: number };
let drag: Drag | null = null;
let hold = 0;
let swallow = false; // il clic che segue un trascinamento non apre nulla
const ghost = document.createElement('div');
ghost.className = 'pointer-events-none absolute z-30 rounded-md border border-accent bg-accent/25 px-1.5 py-0.5 text-xs';
const snap = (m: number) => Math.round(m / 15) * 15;
const minuteAt = (col: HTMLElement, y: number) => (y - col.getBoundingClientRect().top) / PX;
const colAt = (x: number) => [...document.querySelectorAll<HTMLElement>('[data-col]')].find((c) => {
  const r = c.getBoundingClientRect();
  return x >= r.left && x < r.right;
});

const cal = $('scroll').parentElement!;
cal.addEventListener('pointerdown', (ev) => {
  swallow = false;
  if (busy || drag || ev.button !== 0 || !ev.isPrimary) return;
  const target = ev.target as HTMLElement;
  if (target.closest('#bar, #say')) return;
  if (sel && !target.closest('[data-e]')) { // il primo clic fuori deseleziona e basta
    if (target.closest('[data-act]')) { sel = null; return; } // il pulsante farà il resto
    swallow = true;
    return pick(null);
  }
  if (target.closest('[data-act=start], [data-act=stop], [data-act=toggle]')) return; // un pulsante non si trascina
  const el = target.closest<HTMLElement>('[data-e]');
  const col = target.closest<HTMLElement>('[data-col]');
  const touch = ev.pointerType !== 'mouse';
  const at = { x: ev.clientX, y: ev.clientY, live: false };
  if (el) {
    const e = find(el.dataset.e!);
    if (e.s === 2 || timer()?.id === e.id) return;
    const from = el.dataset.day!;
    const s = e.t ? span(e) : { a: 0, b: 60 };
    const near = el.getBoundingClientRect().bottom - ev.clientY;
    const resize = !!e.t && (!!target.closest('[data-resize]') || (touch && near < 12 && s.b - s.a >= 45));
    drag = { ...at, mode: resize ? 'resize' : 'move', e, from, grab: col ? minuteAt(col, ev.clientY) - s.a : 15, d: from, a: e.t ? s.a : undefined, n: s.b - s.a };
    if (touch) hold = window.setTimeout(() => { if (drag) { begin(); navigator.vibrate?.(10); } }, 350);
  } else if (col && !touch) {
    const a = Math.floor(minuteAt(col, ev.clientY) / 30) * 30;
    drag = { ...at, mode: 'new', from: col.dataset.col!, grab: a, d: col.dataset.col!, a, n: 60 };
  }
});
function begin() {
  drag!.live = true;
  busy = true;
  if (drag!.e) document.querySelectorAll<HTMLElement>(`[data-e="${drag!.e.id}"][data-day="${drag!.from}"]`).forEach((el) => (el.style.opacity = '.35'));
  drawGhost();
}
function drawGhost() {
  const g = drag!;
  const host = document.querySelector<HTMLElement>(g.a === undefined ? `[data-tray="${g.d}"]` : `[data-col="${g.d}"]`);
  if (!host) return;
  ghost.style.cssText = g.a === undefined ? 'position:static;height:28px' : `top:${g.a * PX + 1}px;height:${g.n * PX - 2}px;left:7px;right:2px`;
  ghost.textContent = g.a === undefined ? 'Bullet' : `${toTime(g.a)}–${toTime(g.a + g.n)}`;
  if (ghost.parentElement !== host) host.append(ghost);
}
addEventListener('pointermove', (ev) => {
  const g = drag;
  if (!g || !ev.isPrimary) return;
  const moved = Math.hypot(ev.clientX - g.x, ev.clientY - g.y);
  if (!g.live) {
    if (moved < 5) return;
    if (ev.pointerType !== 'mouse') { clearTimeout(hold); drag = null; return; } // il dito sta scorrendo
    begin();
  }
  const scroll = $('scroll');
  const view = scroll.getBoundingClientRect();
  if (ev.clientY > view.bottom - 30) scroll.scrollTop += 10;
  else if (ev.clientY < view.top + 30 && ev.clientY > view.top) scroll.scrollTop -= 10;

  const col = g.mode === 'move' ? colAt(ev.clientX) ?? document.querySelector<HTMLElement>(`[data-col="${g.d}"]`)! : document.querySelector<HTMLElement>(`[data-col="${g.from}"]`)!;
  const m = minuteAt(col, ev.clientY);
  if (g.mode === 'move') {
    g.d = col.dataset.col!;
    g.a = ev.clientY < view.top && !g.e!.w ? undefined : Math.max(0, Math.min(1440 - g.n, snap(m - g.grab)));
  } else if (g.mode === 'resize') g.n = Math.max(15, Math.min(1440, snap(m)) - g.a!);
  else {
    const end = Math.max(0, Math.min(1440, snap(m)));
    g.a = Math.min(g.grab, end);
    g.n = Math.max(15, Math.abs(end - g.grab));
  }
  drawGhost();
});
function drop(ev: PointerEvent, cancelled: boolean) {
  pressing = false;
  clearTimeout(hold);
  const g = drag;
  if (!g || !ev.isPrimary) return;
  drag = null;
  setTimeout(() => { swallow = false; }, 50); // non sempre arriva un clic da ignorare
  ghost.remove();
  if (!g.live) {
    if (g.mode === 'new' && !cancelled) { swallow = true; write(g.d, g.a, Math.min(60, 1440 - g.a!)); }
    return;
  }
  swallow = true;
  busy = false;
  stale = true;
  if (!cancelled) {
    if (g.mode === 'new') { render(); return write(g.d, g.a, g.n); }
    place(g.e!, g.from, g.d, g.a, g.n);
  }
  free();
}
addEventListener('pointerup', (ev) => drop(ev, false));
addEventListener('pointercancel', (ev) => drop(ev, true));
addEventListener('touchmove', (ev) => { if (drag?.live) ev.preventDefault(); }, { passive: false });
cal.addEventListener('contextmenu', (ev) => { if (drag?.live) ev.preventDefault(); });

function place(e: Item, from: string, d: string, a: number | undefined, n: number) {
  const next: Entry = { ...strip(e), d };
  if (a === undefined) {
    if (e.k === 'task' && (e.t || d !== e.d) && taskCount(d) >= MAX_TASKS) return say('That day already has three bullets.');
    delete next.t;
    delete next.n;
    delete next.a;
  } else { next.t = toTime(a); next.n = n; if (e.r && n !== e.n) next.r = n; }
  if (next.t === e.t && d === from && next.n === (e.t ? span(e).b - span(e).a : undefined)) return;
  if (!e.w) return set({ [`e:${e.id}`]: next });
  // Di una serie si sposta solo questa volta; tutta la serie si cambia aprendola
  delete next.w; delete next.until; delete next.skip;
  set({ [`e:${e.id}`]: { ...strip(e), skip: [...(e.skip ?? []), from].slice(-60) }, [`e:${newId()}`]: { ...next, o: Date.now() } });
  say('Only this week changed.');
}

// ── AZIONI ───────────────────────────────────────────────────
// Il segno gira a ogni clic: • da fare → × fatto → > domani → – lasciato perdere → •
function toggle(e: Item) {
  const key = `e:${e.id}`;
  if (timer()?.id === e.id) { // il segno sul blocco in corso: fermato e fatto, anche se è durato poco
    const p = stopTimer();
    if (p) set({ [key]: { ...strip(e), s: 1 }, ...p });
    return;
  }
  const s = e.s ?? 0;
  if (s === 0) return set({ [key]: { ...strip(e), s: 1 } });
  if (s === 1 && !e.r) {
    const to = addDays(e.d < today ? today : e.d, e.d < today ? 0 : 1);
    if (taskCount(to) < MAX_TASKS) return set(moveOn(e, to));
  }
  if (s === 2) { // si toglie la copia, se non l'hai già toccata
    const copy = e.m ? (state[`e:${e.m}`] as Entry | undefined) : undefined;
    const { m, ...rest } = strip(e);
    return set({ [key]: { ...rest, s: 3 }, ...(m && copy && !copy.s ? { [`e:${m}`]: null } : {}) });
  }
  set({ [key]: { ...strip(e), s: s === 3 ? 0 : 3 } });
}
/** Come nel bullet journal: qui resta un ">", la copia va nel nuovo giorno. */
function moveOn(e: Item, to: string): Patch {
  const id = newId();
  const { t, n, a, pl, r, ...copy } = strip(e);
  return { [`e:${e.id}`]: { ...strip(e), s: 2, m: id }, [`e:${id}`]: { ...copy, d: to, s: 0, o: Date.now() } };
}

const actions: Record<string, (b: HTMLElement) => void> = {
  day: (b) => { day = addDays(day, +b.dataset.n!); render(); },
  today: () => { day = today; render(); toNow(); },
  open: (b) => { day = b.dataset.d!; render(); },
  write: (b) => write(b.dataset.d!),
  toggle: (b) => toggle(find(b.dataset.id!)),
  bring: () => {
    const old = allEntries(state).filter((e) => e.k === 'task' && !e.s && e.d < today && e.d >= addDays(today, -14));
    set(Object.assign({}, ...old.map((e) => moveOn(e, today))));
  },
  pick: (b) => {
    const [id, on] = [b.dataset.id!, b.dataset.day!];
    if (sel?.id === id && sel.on === on) rewrite(find(id), on);
    else pick({ id, on });
  },
  kind: () => {
    const e = find(sel!.id);
    const { s, m, pl, r, ...rest } = strip(e);
    if (e.w || timer()?.id === e.id) return say(e.w ? 'Weekly entries are events.' : 'Stop it first.');
    const k = ({ task: 'event', event: 'note', note: 'task' } as const)[e.k];
    if (k === 'task' && !e.t && taskCount(e.d) >= MAX_TASKS) return say('That day already has three bullets.');
    set({ [`e:${e.id}`]: { ...rest, k } });
  },
  weekly: () => {
    const e = find(sel!.id);
    const { w, until, skip, s, m, pl, r, ...rest } = strip(e);
    if (timer()?.id === e.id) return say('Stop it first.');
    sel = { id: e.id, on: e.w ? e.d : sel!.on };
    set({ [`e:${e.id}`]: w ? rest : { ...rest, k: 'event', w: true } });
  },
  remind: async () => { // ogni clic passa alla scelta successiva
    const e = find(sel!.id);
    const { a, ...rest } = strip(e);
    const next = REMIND[(REMIND.findIndex(([m]) => m === a) + 1) % REMIND.length][0];
    set({ [`e:${e.id}`]: next === undefined ? rest : { ...rest, a: next } });
    if (next === undefined) say('No reminder.');
    else if (a === undefined) say(await enable());
  },
  show: () => { const t = timer(); if (t) { day = t.d; render(); toNow(); } },
  backup: () => { // una copia di tutto in un file: Import la sa rileggere
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
    a.download = `polaris-${today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  },
  detail: () => detail(),
  delete: () => remove(find(sel!.id), 'one', sel!.on),
  rest: () => remove(find(sel!.id), 'rest', sel!.on),
  all: () => remove(find(sel!.id), 'all', sel!.on),
  undo: () => { if (undo) { const p = undo; undo = null; $('say').textContent = ''; set(p); } },
  keep: (b) => { const k = `done:${b.dataset.d!}`; set({ [k]: state[k] ? null : 1 }); },
  focus: () => openFocus(),
  shrink: () => focus.close(),
  jump: () => { const i = $<HTMLInputElement>('jump'); i.value = day; try { i.showPicker(); } catch { i.focus(); } },
  start: (b) => { // uno alla volta: quello in corso si ferma da sé
    const p = stopTimer();
    if (p) set({ ...p, timer: { at: Date.now(), d: today, id: b.dataset.id! } });
  },
  stop: () => { stop(); },
  signout: () => { signOut(); },
};
$('y27').addEventListener('click', (ev) => {
  if (swallow) { swallow = false; return; }
  const target = ev.target as HTMLElement;
  const b = target.closest<HTMLButtonElement>('[data-act]');
  if (b) { if (!b.disabled) actions[b.dataset.act!]?.(b); return; }
  // Un tocco su uno spazio vuoto apre lì una riga (col mouse ci pensa pointerup)
  const col = target.closest<HTMLElement>('[data-col]');
  if (col && target === col) write(col.dataset.col!, Math.min(1380, Math.floor(minuteAt(col, ev.clientY) / 30) * 30));
});

$<HTMLInputElement>('jump').addEventListener('change', (ev) => { const v = (ev.target as HTMLInputElement).value; if (v) { day = v; render(); } });
$<HTMLInputElement>('file').addEventListener('change', async (ev) => {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const text = await file.text();
  input.value = '';
  if (file.name.endsWith('.json')) { // una copia fatta con Backup
    try {
      const old = JSON.parse(text) as State;
      const diff = Object.entries(old).filter(([k, v]) => k !== 'timer' && JSON.stringify(state[k]) !== JSON.stringify(v));
      if (!diff.length) return say('Everything in that backup is already here.');
      if (confirm(`Bring back ${plural(diff.length, 'item')} from this backup? What you added later stays.`)) { set(Object.fromEntries(diff)); say('Backup restored.'); }
    } catch { say("That file isn't a Polaris backup."); }
    return;
  }
  const { entries, partial } = importIcs(text);
  // Ciò che c'è già non si tocca: potresti averlo spostato o completato
  const fresh = Object.entries(entries).filter(([id]) => !state[`e:${id}`]);
  if (fresh.length) set(Object.fromEntries(fresh.map(([id, e]) => [`e:${id}`, e])));
  const known = Object.keys(entries).length - fresh.length;
  say(!Object.keys(entries).length ? 'No events found in that file.'
    : `${plural(fresh.length, 'event')} imported${known ? `, ${known} already here` : ''}${partial ? `. ${partial} with unusual repeats: only the first date` : ''}.`);
});

// ── AVVIO ────────────────────────────────────────────────────
/** Porta in vista l'ora attuale (o le 8, se si guarda un altro giorno). */
function toNow() {
  const m = days().includes(today) ? minuteOf(Date.now()) - 120 : 480;
  $('scroll').scrollTop = Math.max(0, m * PX);
}
watch(render);
wide.addEventListener('change', render);
addEventListener('resize', placeNow);
render();
tick();
toNow();
flush();
wake().catch(() => {}); // senza service worker restano solo i promemoria da fare a mano
