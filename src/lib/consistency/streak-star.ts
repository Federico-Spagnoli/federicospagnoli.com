// La stella accanto al numero della serie. Spenta a zero, si accende il primo giorno
// e a ogni livello (core.ts, LEVELS) è più grande, più chiara, con più scintille.
import { ACESFilmicToneMapping, Color, Mesh, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { halo, lights, starGeometry, starSkin } from '../star';
import { LEVELS, level } from './core';

export type StreakStar = { set(n: number, now?: boolean): void };
const SIZE = [0.58, 0.64, 0.74, 0.84, 0.92, 1, 1.08];
const TONE = [0x2c2c30, 0xff5a08, 0xff6a08, 0xff7d0a, 0xff930f, 0xffab1c, 0xffc83d].map((c) => new Color(c));

export function createStreakStar(canvas: HTMLCanvasElement): StreakStar {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  scene.environment = lights(renderer);
  scene.environmentIntensity = 1.2;
  const shape = starGeometry(40, 90);
  const skin = starSkin();
  const star = new Mesh(shape, skin);
  const glow = halo();
  glow.position.z = -0.6;
  const sparks = Array.from({ length: 5 }, () => new Mesh(shape, skin));
  scene.add(star, glow, ...sparks);
  const camera = new PerspectiveCamera(24, 1, 0.1, 50);
  camera.position.z = 2.05 / Math.tan((12 * Math.PI) / 180); // 2.05: metà lato inquadrato
  new ResizeObserver(() => {
    if (!canvas.clientWidth) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  }).observe(canvas);

  let seen = true;
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(canvas); // fuori schermo non si disegna
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let [lit, speed, target, twirl, last] = [0, 0, 0, 0, 0]; // lit insegue target con una molla
  renderer.setAnimationLoop((ms) => {
    const t = ms / 1000;
    const dt = Math.min(0.033, t - last || 0.016);
    last = t;
    if (!seen) return;
    speed += ((target - lit) * 70 - speed * 8) * dt;
    lit = calm ? target : lit + speed * dt;
    twirl -= twirl * Math.min(1, dt * 2.6);
    const l = Math.max(0, Math.min(6, lit));
    const on = Math.min(1, l);
    const i = Math.min(5, Math.floor(l));
    const size = (SIZE[i] + (SIZE[i + 1] - SIZE[i]) * (l - i)) * (calm ? 1 : 1 + Math.sin(t * 2.6) * 0.03 * on);
    star.scale.setScalar(size);
    star.rotation.set(0.08, (calm ? 0 : Math.sin(t * 0.9) * 0.3) + twirl, 0.1);
    skin.color.copy(TONE[i]).lerp(TONE[i + 1], l - i);
    skin.emissive.copy(skin.color);
    skin.emissiveIntensity = on * (0.24 + l * 0.07);
    glow.visible = on > 0.01;
    glow.scale.setScalar(Math.min(4.2, size * (3.3 + l * 0.2)));
    glow.material.opacity = on * (0.42 + l * 0.08);
    sparks.forEach((s, k) => { // una scintilla in più a ogni livello, dal secondo
      const show = Math.max(0, Math.min(1, l - 1 - k));
      s.visible = show > 0.01;
      const a = t * 0.5 + (k * Math.PI * 2) / Math.max(1, Math.ceil(l - 1));
      s.position.set(Math.cos(a) * size * 1.22, Math.sin(a) * size * 1.22, 0);
      s.scale.setScalar(0.12 * show);
      s.rotation.set(0, t + k, t * 0.7 + k);
    });
    renderer.render(scene, camera);
  });
  return {
    set(n, now = false) { // dentro un livello cresce un poco ogni giorno
      const at = level(n);
      const from = at.n ? LEVELS[at.n - 1].at : 0;
      const next = at.n + (at.n && at.next ? ((n - from) / (at.next.at - from)) * 0.6 : 0);
      if (next > target && !now && !calm) twirl = -Math.PI * 2;
      target = next;
      if (now) { lit = next; speed = 0; }
    },
  };
}
