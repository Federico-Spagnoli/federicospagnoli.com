// La scena in cui Stella si presenta (Tale.astro). Sta ferma al suo posto e racconta:
// cerca la stella polare, non la trova, ne accende una sua. Solo gesti piccoli, niente salti.
import { Euler, Quaternion } from 'three';
import { createStar, type Pose, type Small } from '../star';
import { createLife } from './life';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const part = (p: number, from: number, to: number) => clamp((p - from) / (to - from));
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

function start(star: ReturnType<typeof createStar>, canvas: HTMLElement) {
  const tale = document.getElementById('stella')!;
  const night = document.getElementById('night')!;
  const says = [...document.querySelectorAll<HTMLElement>('[data-say]')];
  let greeted = false;
  let [w, h, y, px, py, mx, my, last] = [0, 0, scrollY, 0, 0, 0, 0, 0];
  new ResizeObserver(() => { [w, h] = [canvas.clientWidth, canvas.clientHeight]; star.resize(w, h); }).observe(canvas);
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; } });
  const life = createLife(false);
  const euler = new Euler();
  const q4 = new Quaternion();

  requestAnimationFrame(function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    y += (scrollY - y) * (1 - Math.exp(-dt * 9)); // un filo di ritardo sullo scorrimento: è ciò che lo rende morbido
    const box = tale.getBoundingClientRect();
    if (!w || box.top >= h || box.bottom <= 0) return;
    const lag = y - scrollY;
    px += (mx - px) * (1 - Math.exp(-dt * 4));
    py += (my - py) * (1 - Math.exp(-dt * 4));
    const sec = now / 1000;
    const q = clamp((lag - box.top) / (box.height - h));
    const enter = part(h - box.top + lag, h * 0.45, h);

    night.style.setProperty('--night', ease(part(q, 0.2, 0.36)).toFixed(3));
    says.forEach((el, i) => {
      const from = i * 0.25;
      const on = i ? ease(part(q, from, from + 0.055)) : ease(enter);
      const gone = i < says.length - 1 ? ease(part(q, from + 0.19, from + 0.245)) : 0;
      el.style.opacity = String(on * (1 - gone));
      el.style.transform = `translate3d(0,${((1 - on) * 40 - gone * 40).toFixed(1)}px,0)`;
      el.style.filter = gone > 0 && gone < 1 ? `blur(${(gone * 10).toFixed(1)}px)` : '';
    });

    const wide = w >= 900;
    const R = wide ? Math.min(h * 0.2, w * 0.14) : Math.min(h * 0.15, w * 0.29);
    const at = { x: w / 2, y: h * 0.84 - R * 0.96 };
    const seek = ease(part(q, 0.22, 0.3)) * (1 - ease(part(q, 0.48, 0.54))); // guarda in alto
    const hold = ease(part(q, 0.5, 0.57)) * (1 - ease(part(q, 0.68, 0.78))); // la sua stella, sopra la pinna
    if (enter === 1 && !greeted) { greeted = true; life.play('wave', sec); } // prima di tutto saluta
    const g = life.at(sec, (q < 0.2 || q > 0.84) && enter > 0.5, true);
    const sway = Math.sin(sec * 1.5) * 0.025 + g.lean;
    const bird = {
      x: at.x + sway * R, y: at.y, r: R, q: q4.setFromEuler(euler.set(0.04 + py * 0.12, px * 0.6 + g.yaw, -sway)),
      left: 0.3 + Math.sin(sec * 1.5) * 0.04 + g.left, right: mix(0.3 + g.right, 2.15, hold), kick: g.kick, blink: Math.max(sec % 3.9 < 0.13 ? 1 : 0, g.blink), tall: g.tall,
      lookX: g.lookX + mix(mix((clamp(px + 0.5) * 2 - 1) * (1 - g.on * 0.7), Math.sin(sec * 0.8) * 0.5, seek), 0.75, hold),
      lookY: g.lookY + mix(mix(-py * 1.6 * (1 - g.on * 0.7), 1, seek), 0.5, hold),
      roll: Math.sin(sec * 0.7) * 0.07 + g.roll - seek * 0.1,
    };

    const born = ease(part(q, 0.51, 0.6));
    const rise = ease(part(q, 0.68, 0.85));
    const pose: Pose = {
      x: mix(at.x + R * 1.12, at.x, rise), y: mix(at.y - R * 0.66 + Math.sin(sec * 1.6) * R * 0.03, at.y - (wide ? 0 : R * 0.3), rise),
      r: R * mix(0.27 * born, wide ? 1.24 : 1.6, rise) * (1 + Math.sin(sec * 2.2) * 0.02),
      rx: py * 0.25, ry: px * 0.5 + (1 - born) * -3 + rise * Math.PI * 2 + Math.sin(sec * 0.6) * 0.12, rz: 0.06,
      far: 0.12 * rise, alpha: born, glow: born * 0.95,
    };
    const small: Small[] = [];
    for (let i = 0; i < 12 && rise > 0; i++) { // le girano attorno
      const a = (i / 12) * Math.PI * 2 + sec * 0.12;
      const far = R * (2 + (i % 3) * 0.22) * mix(0.4, 1, rise);
      small.push({ x: at.x + Math.cos(a) * far, y: at.y - R * 0.2 + Math.sin(a) * far * 0.5, r: R * (0.05 + (i % 4) * 0.02) * rise, rx: 0.2, ry: sec + i, rz: i });
    }
    star.draw(pose, small, bird);
  });
}

if (document.documentElement.classList.contains('motion')) {
  const canvas = document.getElementById('tale') as HTMLCanvasElement;
  try {
    start(createStar(canvas), canvas);
  } catch { // senza WebGL restano i testi, uno sotto l'altro
    document.documentElement.classList.remove('motion');
  }
}
