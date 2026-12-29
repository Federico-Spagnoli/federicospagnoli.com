// Stella dentro Polaris. La stella della serie è a parte, accanto al numero (streak-star.ts).
import { ACESFilmicToneMapping, Euler, PerspectiveCamera, Quaternion, Scene, WebGLRenderer } from 'three';
import { createPenguin } from '../penguin';
import { lights } from '../star';
import { createLife } from './life';

export type Mood = 'happy' | 'waiting' | 'worried';
export type Mascot = { pet(): void; mood(m: Mood): void; cheer(on: boolean): void };

export function createMascot(canvas: HTMLCanvasElement): Mascot {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  scene.environment = lights(renderer);
  scene.environmentIntensity = 1.2; // su fondo nero serve più luce per staccare la sagoma
  const bird = createPenguin();
  scene.add(bird.root);
  const camera = new PerspectiveCamera(24, 1, 0.1, 50);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let seen = true;
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(canvas); // fuori schermo non si disegna
  new ResizeObserver(() => {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(0, -0.06, Math.max(1.08, 0.86 / camera.aspect) / Math.tan((12 * Math.PI) / 180) + 0.4);
    camera.updateProjectionMatrix();
  }).observe(canvas);

  let now: Mood = 'waiting';
  let party = false;
  let [mx, my, lx, ly, last] = [0, 0, 0, 0, 0];
  let petted = -9; // quando è stata accarezzata
  let joy = 0;     // 0 tranquilla, 1 festeggia
  let time = 0;
  let moved = -99; // ultimo movimento del mouse: se la guardi non si addormenta
  let pets = 0;
  const life = createLife(calm);
  addEventListener('pointermove', (e) => {
    moved = time;
    const r = canvas.getBoundingClientRect();
    mx = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / 500));
    my = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / 400));
  });
  const euler = new Euler();
  const q = new Quaternion();

  renderer.setAnimationLoop((ms) => {
    const t = ms / 1000;
    const dt = Math.min(0.033, t - last || 0.016);
    last = t;
    time = t;
    if (!seen) return;
    const sad = now === 'worried' && !party;
    joy += ((party ? 1 : 0) - joy) * Math.min(1, dt * 4);
    const age = t - petted;
    const pet = calm ? 0 : Math.min(1, age * 5) * Math.max(0, Math.min(1, (1.7 - age) * 2)); // si dondola, contenta
    lx += ((sad ? Math.sin(t * 0.7) * 0.5 : party ? 0 : mx) - lx) * Math.min(1, dt * 5);
    ly += ((sad ? -0.9 : party ? 0.25 : -my) - ly) * Math.min(1, dt * 5);
    const g = life.at(t, !party && !sad && pet < 0.05, t - moved < 8 || now === 'happy');
    const beat = calm ? 0 : Math.sin(t * 1.6) * 0.022 * (1 - joy) * (1 - pet) + Math.sin(t * 5) * 0.1 * joy + Math.sin(t * 9) * 0.07 * pet + g.lean;
    const open = joy * (1.35 + Math.sin(t * 5) * 0.25) + pet * 0.55; // ali
    bird.root.position.set(Math.sin(beat) * 0.95, 0, 0); // si inclina facendo perno sulle zampe
    const breath = calm ? 0 : Math.sin(t * 2.2) * 0.008;
    const tall = breath + g.tall;
    bird.root.scale.set(1 - tall * 0.5, 1 + tall, 1 - tall * 0.5);
    const eye = 1 - g.on * 0.7; // mentre fa un gesto segue meno il mouse
    bird.pose({
      q: q.setFromEuler(euler.set(0.04, lx * 0.35 * eye + g.yaw, -beat)),
      left: 0.3 + open + g.left,
      right: 0.3 + open + g.right,
      lookX: lx * eye + g.lookX, lookY: ly * eye + g.lookY, kick: g.kick,
      roll: calm ? 0 : Math.sin(t * 0.7) * 0.07 + g.roll + (beat - g.lean) * 0.9,
      blink: Math.max(t % 3.9 < 0.13 ? 1 : 0, sad ? 0.3 : 0, pet * 0.8, g.blink),
    });
    renderer.render(scene, camera);
  });
  return {
    pet: () => { // la prima carezza la fa dondolare, poi risponde ogni volta in modo diverso
      const n = pets++ % 5;
      if (n === 0) petted = time;
      else life.play(['flap', 'curious', 'shake', 'wave'][n - 1], time);
    },
    mood: (m) => { now = m; },
    cheer: (on) => { party = on; },
  };
}
