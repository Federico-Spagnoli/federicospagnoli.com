// La pagina di Stella: una challenge al giorno, da soli o attorno al falò con altri tre.
import { says } from '../../data/stella-says';
import { createCamp, swatch, type Camp as Scene, type Spot } from './camp';
import { addDays, challenge, diffDays, kept, localDay, mark, myChallenge, streak, type Challenge } from './core';
import { LOOKS, type Look } from './looks';
import { canSend, enable, wake } from './notify';
import type { Camp, Member } from './people';
import type { StreakStar } from './streak-star';
import { flush, set, signOut, state, watch } from './sync';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const first = JSON.parse($('camp-data').textContent!) as { camp: Camp; invited: { token: string; names: string[]; full: boolean } | null };
let camp = first.camp;
let today = localDay();
let scene: Scene | null = null;
let star: StreakStar | null = null;

// ── CHI C'È ──────────────────────────────────────────────────
/** Il server sa di tutti; di me fa fede ciò che ho qui, che è più fresco. */
const members = (): Member[] => camp.members.map((m) => m.id !== camp.me ? m
  : { ...m, streak: streak(state, today).current, done: kept(state, today), ready: !!myChallenge(state) });
const me = () => members().find((m) => m.id === camp.me)!;
const counted = () => members().filter((m) => m.ready && !m.away);
const isLit = () => counted().length > 0 && counted().every((m) => m.done);

let asked = 0;
async function load() {
  const n = ++asked;
  try {
    const res = await fetch(`/api/consistency/stella?d=${today}`, { cache: 'no-store' });
    if (res.status === 401) return location.reload();
    if (res.ok && n === asked) { camp = await res.json(); draw(); }
  } catch { /* offline: resta l'ultima scena */ }
}
/** Un'azione sul server. Restituisce la risposta, o null se è andata male. */
async function act(body: object) {
  asked++; // una lettura partita prima è già vecchia
  try {
    const res = await fetch('/api/consistency/stella', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, d: today }) });
    if (res.status === 401) { location.reload(); return null; }
    const r = await res.json();
    if (!res.ok) return { error: r.error as string };
    if (r.members) { camp = r; draw(); }
    return r;
  } catch { return { error: 'offline' }; }
}
const WRONG: Record<string, string> = { full: 'That fire is already full.', expired: 'That invite has expired. Ask for a new one.', offline: "You're offline. Try again when you have a connection." };

// ── DISEGNARE ────────────────────────────────────────────────
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);
function status() {
  const day = diffDays(myChallenge(state)!.from, today) + 1;
  if (!me().done) return `Day ${day}`;
  const after = myChallenge(state)!.p ? `Tomorrow: ${challenge(state, addDays(today, 1))}` : 'See you tomorrow.';
  if (!camp.group) return `Done. ${after}`;
  if (counted().length < 2) return 'Done. Your friends are still choosing.';
  return isLit() ? `Everyone is done. ${after}` : `Done. Waiting for ${list(counted().filter((m) => !m.done).map((m) => m.name))}.`;
}
function draw() {
  const all = members();
  const mine = me();
  const lit = isLit();
  const c = challenge(state, today);
  const n = camp.group ? camp.streak + (mine.done && lit && !savedToday() ? 1 : 0) : streak(state, today).current;
  $('count').textContent = String(n);
  $('count-name').textContent = camp.group ? (n === 1 ? 'day together' : 'days together') : n === 1 ? 'day in a row' : 'days in a row';
  star?.set(n);

  $('today').hidden = !c;
  $('what').textContent = c ?? '';
  $('mine').textContent = c ? status() : '';
  const b = $('done');
  b.textContent = mine.done ? 'Undo' : 'Done';
  b.setAttribute('aria-pressed', String(mine.done));
  b.className = b.className.replace(/ (bg-\S+|text-ink|text-paper)/g, '') + (mine.done ? ' bg-white/12 text-paper' : ' bg-accent text-ink');
  $('invite').hidden = all.length >= 4 || !c;

  scene?.set(all.map((m) => ({ id: m.id, look: m.id === camp.me && trying ? trying : m.look, asleep: m.away })), lit);
  drawNames();
}
/** Il server conta già la giornata di oggi? Serve a non sommarla due volte. */
const savedToday = () => camp.members.filter((m) => m.ready && !m.away).every((m) => m.done);

let spots: Spot[] = [];
function drawNames() {
  $('names').innerHTML = spots.map((p) => {
    const m = members().find((x) => x.id === p.id);
    if (!m) return '';
    const note = m.away ? 'on a break' : !m.ready ? 'choosing' : `${m.streak}`;
    return `<p class="absolute -translate-x-1/2 text-center leading-tight" style="left:${(p.nx ?? p.x).toFixed(0)}px;top:${p.y.toFixed(0)}px"><span class="block max-w-[5.6rem] truncate text-sm md:max-w-[9rem] font-semibold md:text-base">${esc(m.name)}</span><span class="inline-flex items-center gap-1 text-sm tabular-nums ${m.done ? 'font-semibold text-paper' : 'text-paper/65'}">${note}${m.ready && !m.away ? `<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" role="img" aria-label="${m.done ? 'done today' : 'not yet today'}"><path d="M12 3.5l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6-4.5-4.1 6-.7z" fill="${m.done ? '#ff6a1a' : 'none'}" stroke="${m.done ? '#ff6a1a' : 'currentColor'}" stroke-width="2.6" stroke-linejoin="round"/></svg>` : ''}</span></p>`;
  }).join('');
}

// ── TOCCARE: il mio si veste, gli altri parlano ──────────────────────────────────────────────────
let quiet = 0;
let lastLine = '';
function speak(id: string, text?: string, still = false) {
  const m = members().find((x) => x.id === id);
  const at = spots.find((x) => x.id === id);
  if (!m || !at) return;
  const mood = m.away ? 'asleep' : !m.ready ? 'empty' : isLit() ? 'warm' : m.done ? 'waiting' : 'late';
  const bag = says[mood].filter((x) => x !== lastLine);
  lastLine = text ?? (bag.length ? bag[Math.floor(Math.random() * bag.length)] : says[mood][0]);
  const b = $('bubble');
  b.textContent = lastLine.replace('{name}', m.name);
  const push = mood === 'late' && !still && id !== camp.me;
  if (push) b.insertAdjacentHTML('beforeend', `<button data-act="nudge" data-who="${esc(m.id)}" class="ml-2.5 rounded-full bg-ink px-3 py-1.5 text-[13px] font-semibold text-paper">Nudge</button>`);
  b.style.left = `${Math.max(128, Math.min(innerWidth - 128, at.x))}px`;
  b.style.top = `${Math.max(90, at.top - 14)}px`;
  b.classList.remove('on');
  void b.offsetWidth;
  b.classList.add('on');
  scene?.look(id);
  clearTimeout(quiet);
  quiet = window.setTimeout(() => b.classList.remove('on'), (push ? 6000 : 3600) + lastLine.length * 22);
}
$('camp').addEventListener('click', (e) => {
  if (!$('sheet').hidden) { if (!setup) close(); return; }
  const id = scene?.hit(e.offsetX, e.offsetY);
  if (id === camp.me) dress();
  else if (id) speak(id);
  else $('bubble').classList.remove('on');
});

// ── LA SCHERMATA HOME ────────────────────────────────────────
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
let prompt: (Event & { prompt(): void }) | null = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e as typeof prompt; });
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
// ── I PANNELLI ───────────────────────────────────────────────
const row = 'flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl bg-white/[0.06] px-5 py-3 text-left transition-colors hover:bg-white/[0.11]';
const big = 'h-14 w-full rounded-2xl bg-accent text-lg font-semibold text-ink disabled:opacity-40';
const head = (t: string, x = '', shut = true) => `<div class="mb-5 flex items-start gap-4"><div class="min-w-0 flex-1"><h2 class="text-2xl font-semibold tracking-tight">${t}</h2>${x ? `<p class="mt-1.5 leading-snug text-paper/60">${x}</p>` : ''}</div>${shut ? '<button data-act="close" aria-label="Close" class="-mr-1 -mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-xl leading-none">×</button>' : ''}</div>`;
function open(html: string) {
  $('bubble').classList.remove('on');
  $('sheet').innerHTML = html;
  $('sheet').hidden = false;
  $('stella-app').classList.add('busy');
  scene?.room(true);
  $('sheet').scrollTop = 0;
  $('sheet').focus({ preventScroll: true });
}
function close() {
  if (trying) { trying = null; scene?.zoom(null); $('stella-app').classList.remove('dressing'); }
  $('sheet').hidden = true;
  $('stella-app').classList.remove('busy');
  scene?.room(false);
  draw();
}
// La prima volta: aspetto e nome, poi la challenge, poi come tenerla a portata di mano.
let setup = false;
let homeSeen = false;
function next() {
  const code = sessionStorage.getItem('stella-code');
  if (!camp.dressed) { setup = true; return dress(); }
  close();
  if (!myChallenge(state)) { setup = true; return pickChallenge(); }
  if (setup && !homeSeen && (code || !installed())) { homeSeen = true; return code ? showCode(code) : home(); }
  setup = false;
}
const option = 'w-full rounded-3xl bg-white/[0.06] p-5 text-left transition-colors hover:bg-white/[0.11]';
function pickChallenge() {
  const c = myChallenge(state);
  open(head(c ? 'Change challenge' : 'Your challenge', c ? 'Your own streak starts again from today.' : '', !setup)
    + `<div class="space-y-3"><button data-act="classic" class="${option}"><span class="block text-xl font-semibold">Classic</span><span class="mt-1.5 block leading-snug text-paper/65">Push-ups, dips, pull-ups, squats, free activity. One a day, and one more every round.</span></button>`
    + `<div class="${option} hover:!bg-white/[0.06]"><label for="own-text" class="block text-xl font-semibold">Custom</label><p class="mt-1.5 leading-snug text-paper/65">One thing you want to do every day.</p><form id="own" class="mt-4 flex gap-2"><input id="own-text" required maxlength="60" autocomplete="off" placeholder="Read 10 pages" class="h-12 min-w-0 flex-1 rounded-2xl bg-ink/50 px-4 text-base outline-none placeholder:text-paper/40"><button class="h-12 shrink-0 rounded-2xl bg-paper px-5 font-semibold text-ink">Start</button></form></div></div>`);
}
function start(x: string, p?: 'classic') {
  const old = myChallenge(state);
  if (old && !confirm('Start a new challenge? Your own streak begins again from today.')) return;
  set({ challenge: { x, ...(p ? { p } : {}), from: today, since: old?.since ?? today } satisfies Challenge, ...(old ? { [`done:${today}`]: null } : {}) });
  next();
}

let trying: Look | null = null;
function dress() {
  $('bubble').classList.remove('on');
  trying = { ...me().look };
  $('stella-app').classList.add('dressing');
  scene?.zoom(camp.me);
  drawWardrobe();
}
const NAMES: Record<string, string> = { none: 'None', beanie: 'Beanie', headphones: 'Headphones', crown: 'Crown', party: 'Party hat', cap: 'Cap', wizard: 'Wizard hat', flowers: 'Flower crown', hearts: 'Heart glasses', goggles: 'Ski goggles', tie: 'Tie', medal: 'Medal', glasses: 'Glasses', shades: 'Shades', scarf: 'Scarf', bow: 'Bow tie' };
function drawWardrobe() {
  const t = trying!;
  const at = $('sheet').scrollTop;
  const line = (slot: 'hat' | 'face' | 'neck', name: string) => `<fieldset class="mb-4"><legend class="mb-2 text-sm text-paper/55">${name}</legend><div class="flex flex-wrap gap-2">${LOOKS[slot].map((v) => `<button data-act="wear" data-slot="${slot}" data-v="${v}" aria-pressed="${t[slot] === v}" class="h-11 rounded-full px-4 text-[15px] font-medium ${t[slot] === v ? 'bg-paper text-ink' : 'bg-white/10 hover:bg-white/20'}">${NAMES[v]}</button>`).join('')}</div></fieldset>`;
  const name = ($('name') as HTMLInputElement | null)?.value ?? me().name;
  open((setup ? head('Make it yours', '', false) : head('Your penguin')) + `<div class="mb-4 flex gap-2"><label class="sr-only" for="name">Name</label><input id="name" maxlength="18" autocomplete="off" value="${esc(name)}" class="h-12 min-w-0 flex-1 rounded-2xl bg-white/[0.06] px-5 text-lg font-semibold outline-none focus:bg-white/[0.11]"><button data-act="save-look" class="h-12 shrink-0 rounded-2xl bg-accent px-6 font-semibold text-ink">${setup ? 'Next' : 'Save'}</button></div>`
    + `<fieldset class="mb-4"><legend class="mb-2 text-sm text-paper/55">Colour</legend><div class="flex flex-wrap gap-2">${LOOKS.tone.map((v) => `<button data-act="wear" data-slot="tone" data-v="${v}" aria-label="${v}" aria-pressed="${t.tone === v}" class="h-9 w-9 rounded-full ${t.tone === v ? 'outline outline-[3px] outline-offset-[3px] outline-paper' : ''}" style="background:${swatch(v)}"></button>`).join('')}</div></fieldset>`
    + line('hat', 'Head') + line('face', 'Eyes') + line('neck', 'Neck'));
  $('sheet').scrollTop = at;
}

function menu() {
  const mine = me();
  const c = myChallenge(state);
  const item = (act: string, name: string, note = '') => `<button data-act="${act}" class="${row}"><span class="shrink-0 font-semibold">${name}</span><span class="truncate text-sm text-paper/55">${esc(note)}</span></button>`;
  const left = camp.group ? camp.freezes : streak(state, today).freezesLeft;
  open(head('Menu', `${left === 1 ? '1 missed day' : `${left} missed days`} still covered this month.`)
    + `<div class="space-y-2">${item('dress', 'Your penguin', mine.name)}${item('change', 'Challenge', c?.p ? 'Classic' : c?.x)}`
    + (camp.group ? item('friends', 'Friends', list(members().filter((m) => m.id !== camp.me).map((m) => m.name))) : '')
    + item('reminder', 'Daily reminder', reminding() ? 'On' : 'Off')
    + (installed() ? '' : item('home', 'Add to Home Screen'))
    + (camp.me === 'me' ? '' : item('new-code', 'New personal code'))
    + `</div><div class="mt-5 flex justify-between px-1 text-sm text-paper/60"><a href="/labs/polaris" class="py-2 hover:text-paper">Open Polaris</a><button data-act="signout" class="py-2 hover:text-paper">Sign out</button></div>`);
}
function friends() {
  const small = 'rounded-full bg-white/10 px-4 py-2.5 text-sm font-medium hover:bg-white/20';
  const line = (m: Member) => { const self = m.id === camp.me; return `<li class="flex min-h-14 items-center justify-between gap-3"><span class="min-w-0 truncate font-semibold">${self ? 'You' : esc(m.name)}</span>${self || camp.owner ? `<span class="flex shrink-0 gap-2"><button data-act="pause" data-who="${m.id}" data-on="${m.away ? '' : 1}" class="${small}">${m.away ? 'End break' : 'Break'}</button><button data-act="kick" data-who="${m.id}" class="${small}">${self ? 'Leave' : 'Remove'}</button></span>` : ''}</li>`; };
  open(head('Friends', 'The fire lights without whoever is on a break.') + `<ul class="divide-y divide-white/10">${members().map(line).join('')}</ul>`);
}
const reminding = () => 'Notification' in window && Notification.permission === 'granted' && !state.quiet;
function reminder(said = '') {
  const on = reminding();
  open(head('One reminder a day', said || 'It comes 23 hours after your last Done, only if you still have to do it.')
    + `<button data-act="${on ? 'remind-off' : 'remind-on'}" class="${on ? 'h-14 w-full rounded-2xl bg-white/10 font-semibold' : big}">${on ? 'Turn off' : 'Turn on'}</button>`);
}
const homeHow = () => (prompt ? '' : ios ? 'In Safari tap Share, then Add to Home Screen.' : 'In the browser menu choose Install, or Add to Home Screen.');
function home() {
  open(head('Keep it one tap away', homeHow() || 'It opens like an app, full screen.', !setup)
    + (prompt ? `<button data-act="install" class="${big}">Add to Home Screen</button>` : '')
    + (setup ? `<button data-act="next" class="${prompt ? 'mt-2 h-12 w-full font-medium text-paper/60' : big}">${prompt ? 'Not now' : 'Got it'}</button>` : ''));
}
const showCode = (code: string) => open(head('Your personal code', 'You need it to come back on another device. Save it now: nobody can recover it for you.', false)
  + `<p class="select-all rounded-2xl bg-white/[0.06] px-5 py-5 text-center font-mono text-xl tracking-wide">${esc(code)}</p>`
  + (installed() || !setup ? '' : `<p class="mt-4 leading-snug text-paper/65">To open Stella like an app, add it to your Home Screen. ${homeHow()} It asks for this code once.</p>`)
  + `<div class="mt-4 grid grid-cols-2 gap-2"><button data-act="copy" data-text="${esc(code)}" class="h-14 rounded-2xl bg-white/10 font-semibold">Copy</button><button data-act="kept" class="h-14 rounded-2xl bg-accent font-semibold text-ink">I saved it</button></div>`);

const actions: Record<string, (b: HTMLElement) => void> = {
  close: () => { close(); if (!camp.dressed || !myChallenge(state)) next(); }, menu: () => { close(); menu(); }, dress: () => { close(); dress(); }, friends, home, next, change: () => { close(); pickChallenge(); }, classic: () => start('Classic', 'classic'),
  reminder: () => reminder(),
  'remind-off': () => { set({ quiet: 1 }); reminder(); },
  'remind-on': async (b) => {
    (b as HTMLButtonElement).disabled = true;
    const text = await enable();
    if ('Notification' in window && Notification.permission === 'granted') set({ quiet: null });
    reminder(!reminding() ? text : canSend() ? "It's on. See you 23 hours after your next Done." : "Notifications are on, but the server can't send reminders yet.");
  },
  nudge: async (b) => {
    (b as HTMLButtonElement).disabled = true;
    const who = b.dataset.who!;
    const name = members().find((m) => m.id === who)?.name ?? '';
    const r = await act({ act: 'nudge', who });
    speak(who, ({ sent: "Okay, okay. I'm on it.", already: 'You already nudged me today.', silent: `${name} has notifications off.`, no: 'No need, thanks.' } as Record<string, string>)[r?.result] ?? 'No connection. Try again later.', true);
  },
  done: () => {
    const on = kept(state, today);
    set(mark(today, !on));
    if (on) return;
    navigator.vibrate?.(30);
    $('count').animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.18)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 560, easing: 'cubic-bezier(.2,1.4,.4,1)' });
    // Se il fuoco si accende adesso, uno degli altri lo dice
    if (!on && !localStorage.getItem('stella-asked') && 'Notification' in window && Notification.permission === 'default') {
      localStorage.setItem('stella-asked', '1'); // si chiede una volta sola, quando ha senso
      setTimeout(() => { if ($('sheet').hidden) reminder(); }, 2600);
    }
    const others = counted().filter((m) => m.id !== camp.me);
    if (isLit() && others.length) setTimeout(() => speak(others[Math.floor(Math.random() * others.length)].id), 1100);
  },
  wear: (b) => { trying = { ...trying!, [b.dataset.slot!]: b.dataset.v! } as Look; drawWardrobe(); draw(); $('sheet').querySelector<HTMLElement>(`[data-slot="${b.dataset.slot}"][data-v="${b.dataset.v}"]`)?.focus(); },
  'save-look': async (b) => {
    (b as HTMLButtonElement).disabled = true;
    const r = await act({ act: 'profile', name: ($('name') as HTMLInputElement).value, look: trying });
    if (r?.error) { (b as HTMLButtonElement).disabled = false; b.textContent = 'Try again'; return; }
    next();
  },
  invite: async () => {
    open(head('Invite a friend', 'One moment.'));
    const r = await act({ act: 'invite' });
    if (!r?.token) return open(head('Invite a friend', WRONG[r?.error] ?? 'This fire is already full.'));
    const url = `${location.origin}/labs/stella?join=${r.token}`;
    open(head('Invite a friend', 'Up to four around the fire. The link works for a week, and whoever opens it can take a seat.')
      + `<p class="select-all break-all rounded-2xl bg-white/[0.06] px-5 py-4 text-sm text-paper/75">${esc(url)}</p><button data-act="share" data-text="${esc(url)}" class="${big} mt-3">${'share' in navigator ? 'Share the link' : 'Copy the link'}</button>`);
  },
  share: async (b) => {
    if ('share' in navigator) { try { return await navigator.share({ title: 'Stella', text: 'I saved you a seat by the fire.', url: b.dataset.text! }); } catch (e) { if ((e as Error).name === 'AbortError') return; } }
    actions.copy(b);
  },
  copy: async (b) => { try { await navigator.clipboard.writeText(b.dataset.text!); b.textContent = 'Copied'; } catch { b.textContent = 'Select it and copy'; } },
  join: async () => {
    const r = await act({ act: 'join', token: first.invited!.token });
    if (r?.error) return open(head('No seat this time', WRONG[r.error] ?? 'Something broke. Try again in a minute.'));
    next();
  },
  pause: async (b) => { const r = await act({ act: 'pause', who: b.dataset.who, on: !!b.dataset.on }); if (r?.error) open(head('Menu', WRONG[r.error] ?? 'Something broke. Try again in a minute.')); else friends(); },
  kick: async (b) => {
    const self = b.dataset.who === camp.me;
    if (!confirm(self ? 'Leave this fire? Your own streak stays.' : 'Remove this friend from the fire? They keep their own streak.')) return;
    const r = await act({ act: 'leave', who: b.dataset.who });
    if (r?.error) open(head('Menu', WRONG[r.error] ?? 'Something broke. Try again in a minute.')); else close();
  },
  'new-code': async () => {
    if (!confirm('The old code stops working. Continue?')) return;
    const r = await act({ act: 'code' });
    if (r?.code) showCode(r.code);
  },
  kept: () => { sessionStorage.removeItem('stella-code'); next(); },
  install: () => { prompt?.prompt(); prompt = null; next(); },
  signout: () => { signOut(); },
};
$('stella-app').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
  if (b && !b.disabled) actions[b.dataset.act!]?.(b);
});
$('stella-app').addEventListener('submit', (e) => {
  e.preventDefault();
  const x = ($('own-text') as HTMLInputElement | null)?.value.replace(/\s+/g, ' ').trim();
  if (x) start(x);
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').hidden && !setup && !sessionStorage.getItem('stella-code')) close(); });

// ── AVVIO ────────────────────────────────────────────────────
watch(draw, load);
draw();
try {
  scene = createCamp($<HTMLCanvasElement>('camp'), (s) => { spots = s; drawNames(); });
  draw();
} catch { $('camp').hidden = true; } // senza WebGL restano numeri, nomi e pulsante
import('./streak-star').then(({ createStreakStar }) => { star = createStreakStar($<HTMLCanvasElement>('streak-star')); draw(); }).catch(() => {});
const inv = first.invited;
history.replaceState(null, '', location.pathname);
if (inv && !inv.names.length) open(head('No seat this time', WRONG.expired));
else if (inv?.full) open(head('No seat this time', WRONG.full));
else if (inv) open(head(`${esc(inv.names[0])} saved you a seat`, camp.group ? 'If you sit here, you leave the fire you are at now. Your own streak stays.' : 'You each keep your own challenge. The fire lights when everyone is done.') + `<button data-act="join" class="${big}">Sit down</button>`);
else if (sessionStorage.getItem('stella-code') && camp.dressed && myChallenge(state)) showCode(sessionStorage.getItem('stella-code')!);
else next();
setInterval(() => {
  if (localDay() !== today) { today = localDay(); draw(); load(); } // mezzanotte
  else if (!document.hidden) load();
}, 20_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { today = localDay(); draw(); load(); } });
addEventListener('beforeunload', () => { flush(); });
wake().catch(() => {});
