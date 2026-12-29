// I gesti spontanei di Stella. Quasi sempre sta tranquilla: ogni tanto, a intervalli mai
// uguali, fa una cosa da pinguino. Ogni gesto entra ed esce piano e non si ripete di seguito.
export type Move = { on: number; lookX: number; lookY: number; roll: number; left: number; right: number; blink: number; lean: number; yaw: number; kick: number; tall: number };
const REST: Move = { on: 0, lookX: 0, lookY: 0, roll: 0, left: 0, right: 0, blink: 0, lean: 0, yaw: 0, kick: 0, tall: 0 };
const { sin, PI, max, min } = Math;
const soft = (x: number) => { const t = max(0, min(1, x)); return t * t * (3 - 2 * t); };

// nome: durata in secondi, frequenza, e la posa: u va da 0 a 1, e è quanto il gesto è "entrato", s è il lato
type Gesture = [number, number, (u: number, e: number, t: number, s: number) => Partial<Move>];
const GESTURES: Record<string, Gesture> = {
  look: [5, 3, (u, e) => ({ lookX: sin(u * PI * 2) * 0.95 * e, lookY: sin(u * PI * 4) * 0.2 * e, yaw: sin(u * PI * 2) * 0.12 * e })],
  curious: [3.2, 3, (_, e, t, s) => ({ roll: 0.34 * s * e, lookX: 0.25 * s * e, lookY: 0.3 * e, lean: -0.03 * s * e + sin(t * 2) * 0.004 })],
  stretch: [3.8, 2, (u, e, t) => ({ left: 2.1 * e, right: 2.1 * e, tall: 0.055 * e, lookY: 0.8 * e, blink: 0.85 * soft((u - 0.25) * 6) * soft((0.75 - u) * 6), roll: sin(t * 9) * 0.015 * e })],
  shake: [1.6, 2, (_, e, t) => ({ yaw: sin(t * 34) * 0.13 * e, roll: sin(t * 34 + 1) * 0.1 * e, left: (0.45 + sin(t * 30) * 0.2) * e, right: (0.45 - sin(t * 30) * 0.2) * e, blink: 0.9 * e, tall: 0.03 * e })],
  preen: [4.6, 3, (_, e, t, s) => ({ lookX: 0.95 * s * e, lookY: (-0.7 + sin(t * 10) * 0.13) * e, roll: -0.14 * s * e, [s < 0 ? 'left' : 'right']: 0.75 * e, blink: 0.55 * e })],
  shuffle: [3.6, 3, (u, e) => ({ lean: sin(u * PI * 8) * 0.085 * e, kick: sin(u * PI * 8) * 0.42 * e, left: 0.22 * e, right: 0.22 * e, roll: -sin(u * PI * 8) * 0.06 * e })],
  scratch: [2.8, 2, (_, e, t) => ({ right: (2.35 + sin(t * 22) * 0.16) * e, roll: 0.24 * e, lookX: 0.2 * e, blink: 0.75 * e, lean: 0.035 * e })],
  sneeze: [1.9, 1, (u, e) => { const hit = soft((u - 0.5) * 14) * soft((1 - u) * 2.6); return { lookY: (0.75 * soft(u * 2.4) * (1 - hit) - 0.95 * hit) * e, blink: max(hit, soft((u - 0.3) * 5)) * e, tall: (0.03 * soft(u * 2.2) * (1 - hit) - 0.045 * hit) * e, left: 0.5 * hit * e, right: 0.5 * hit * e }; }],
  flap: [2.2, 2, (_, e, t) => ({ left: (0.95 + sin(t * 17) * 0.5) * e, right: (0.95 + sin(t * 17) * 0.5) * e, tall: (0.02 + sin(t * 17) * 0.012) * e, lookY: 0.25 * e })],
  nap: [8, 1, (u, e, t) => ({ lookY: (-0.85 + sin(t * 1.6) * 0.06) * soft(u * 2.2) * e, blink: soft(u * 3.5) * soft((0.93 - u) * 18), roll: 0.15 * e, tall: sin(t * 1.6) * 0.012 * e })],
  wave: [2.8, 2, (_, e, t) => ({ right: (1.8 + sin(t * 8) * 0.24) * e, roll: 0.13 * e, lookY: 0.1 * e })],
};
export type GestureName = keyof typeof GESTURES;

export function createLife(calm: boolean) {
  let name = '';
  let before = '';
  let from = 0;
  let side = 1;
  let next = 2.5; // il primo dopo un paio di secondi, poi a caso
  let gate = 1; // scende se succede altro (una carezza, la festa): il gesto si spegne senza scatti
  let last = 0;
  const begin = (n: string, t: number) => { before = name || before; name = n; from = t; side = Math.random() < 0.5 ? -1 : 1; };
  return {
    /** `free` è falso quando Stella sta già facendo qualcosa. */
    at(t: number, free = true, busy = false): Move {
      if (calm) return REST;
      const dt = min(0.05, max(0, t - last));
      last = t;
      gate += ((free ? 1 : 0) - gate) * min(1, dt * 9);
      if (!name) {
        if (!free) next = max(next, t + 2);
        if (t < next) return REST;
        const bag = Object.entries(GESTURES).filter(([n]) => n !== before && !(busy && n === 'nap')).flatMap(([n, g]) => Array<string>(g[1]).fill(n));
        begin(bag[Math.floor(Math.random() * bag.length)], t);
      }
      const [length, , pose] = GESTURES[name];
      const u = (t - from) / length;
      if (u >= 1) {
        before = name;
        name = '';
        next = t + 3.5 + Math.random() * 6.5;
        return REST;
      }
      const e = soft((u * length) / 0.45) * soft(((1 - u) * length) / 0.6) * gate;
      return { ...REST, ...pose(max(0, u), e, t, side), on: e };
    },
    play(n: string, t: number) { if (!calm && GESTURES[n]) { begin(n, t); gate = 1; } },
  };
}
