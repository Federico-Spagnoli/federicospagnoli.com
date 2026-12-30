// Il falò di Stella: una notte artica, il fuoco al centro e i pinguini stretti attorno.
// Finché non hanno fatto tutti la loro challenge il fuoco è spento e hanno freddo.
import {
  ACESFilmicToneMapping, AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, DirectionalLight, DoubleSide, Euler, Group, HemisphereLight, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PointLight, Points, PointsMaterial, Quaternion, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace,
  Vector3, WebGLRenderer,
} from 'three';
import { createPenguin } from '../penguin';
import { halo, lights } from '../star';
import { sky, snow } from './arctic';
import { createLife } from './life';
import { TONES, type Look } from './looks';

export type Guest = { id: string; look: Look; asleep: boolean };
export type Spot = { id: string; x: number; y: number; top: number; r: number; foot: number; nx?: number }; // nx: dove scrivere il nome
export type Camp = {
  set(guests: Guest[], lit: boolean): void;
  /** La persona guarda chi l'ha toccata. */
  look(id: string): void;
  /** Avvicina la telecamera a un pinguino, o torna su tutti. */
  zoom(id: string | null): void;
  /** Fa posto a un pannello: la scena si sposta e resta tutta visibile. */
  room(open: boolean): void;
  hit(x: number, y: number): string | null;
};

const { sin, cos, min, max, PI } = Math;
const FOV = 26;
// Dove si siede ognuno, da 1 a 4: stretti, a semicerchio dietro al fuoco
const SEATS: [number, number, number][][] = [
  [[-0.78, 0, 0.24]],
  [[-1.2, 0, 0.34], [1.2, 0, -0.34]],
  [[-1.72, 0.5, 0.48], [0, -1.1, 0], [1.72, 0.5, -0.48]],
  [[-2.2, 0.75, 0.56], [-0.86, -0.6, 0.18], [0.86, -0.6, -0.18], [2.2, 0.75, -0.56]],
];
// Su uno schermo stretto: due dietro e due davanti, così restano grandi
const NARROW: typeof SEATS = [
  [[-0.62, 0, 0.22]],
  [[-1, 0, 0.32], [1, 0, -0.32]],
  [[-1.2, 0.5, 0.42], [0, -1.35, 0], [1.2, 0.5, -0.42]],
  [[-1.42, 0.85, 0.5], [-0.7, -1.1, 0.12], [0.7, -1.1, -0.12], [1.42, 0.85, -0.5]],
];

const blur = (stops: [number, string][]) => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, color] of stops) f.addColorStop(at, color);
  g.fillStyle = f;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
};

/** Fiamme morbide e tonde, come tutto il resto: tre lingue fuse insieme e tre colori. */
const flames = () => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide,
  uniforms: { t: { value: 0 }, on: { value: 0 } },
  vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `
    varying vec2 v; uniform float t, on;
    float tongue(vec2 p, float x, float h, float w, float k) {
      float y = p.y / h;
      p.x -= x + sin(y * 4.2 - t * (3.2 + k) + k * 9.) * .075 * y + sin(y * 8. - t * 5.6 + k * 4.) * .025 * y;
      float r = w * sqrt(max(y + .1, 0.)) * pow(max(1. - y, 0.), .72) * 1.7;
      return y > 1. ? length(vec2(p.x, p.y - h)) : abs(p.x) - r;
    }
    float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
    float fire(vec2 p, float s) {
      float f = 1. + sin(t * 7.3) * .035 + sin(t * 11.9) * .025;
      float d = tongue(p, 0., .92 * s * f, .25 * s, 0.);
      d = smin(d, tongue(p, -.17 * s, .58 * s * (2. - f), .17 * s, 1.3), .1);
      return smin(d, tongue(p, .18 * s, .66 * s * (1.5 - f * .5), .16 * s, 2.1), .1);
    }
    void main() {
      vec2 p = vec2(v.x - .5, v.y - .06);
      float grow = on * (1. + .35 * sin(on * 3.14159)); // accendendosi divampa, poi si calma
      if (grow < .02) discard;
      float a = smoothstep(.022, -.03, fire(p, grow));
      vec3 c = mix(vec3(1., .27, .02), vec3(1., .52, .05), smoothstep(.05, -.05, fire(p, grow * .74)));
      c = mix(c, vec3(1., .88, .5), smoothstep(.05, -.05, fire(p + vec2(0., .005), grow * .46)));
      gl_FragColor = vec4(c, a * smoothstep(-.06, .02, p.y));
    }`,
});

export function createCamp(canvas: HTMLCanvasElement, layout: (spots: Spot[]) => void): Camp {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  scene.environment = lights(renderer);
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 80);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const night = sky();
  const floor = snow();
  const ambient = new HemisphereLight(0x86a8f0, 0x1c2540, 0.7);
  const aurora = new DirectionalLight(0x5ff0c0, 1.5); // un filo di verde sui bordi, dal cielo dietro
  aurora.position.set(-4, 5, -6);
  scene.add(night.mesh, floor.mesh, ambient, aurora);

  // ── IL FUOCO ──
  const fire = new Group();
  const wood = new MeshStandardMaterial({ color: 0x5b3721, roughness: 0.85 });
  const cut = new MeshStandardMaterial({ color: 0xc08a58, roughness: 0.8 });
  for (let i = 0; i < 4; i++) {
    const log = new Group();
    log.add(new Mesh(new CapsuleGeometry(0.095, 0.62, 10, 20), wood));
    for (const y of [-0.375, 0.375]) { const c = new Mesh(new SphereGeometry(0.066, 16, 12), cut); c.position.y = y; c.scale.y = 0.55; log.add(c); }
    log.rotation.set(PI / 2 - 0.32, (i / 4) * PI + 0.35, 0, 'YXZ');
    log.position.y = 0.13 + (i % 2) * 0.05;
    fire.add(log);
  }
  const stone = new MeshStandardMaterial({ color: 0x59617a, roughness: 0.9 });
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * PI * 2;
    const s = new Mesh(new SphereGeometry(0.115 + (i % 3) * 0.018, 20, 14), stone);
    s.position.set(sin(a) * 0.52, 0.05, cos(a) * 0.52);
    s.scale.y = 0.75;
    fire.add(s);
  }
  const flame = new Mesh(new PlaneGeometry(1.2, 1.2), flames());
  flame.position.set(0, 0.6, 0.04);
  const glow = halo();
  glow.position.set(0, 0.55, -0.25);
  const lamp = new PointLight(0xff7a2a, 0, 14, 1.5);
  lamp.position.set(0, 0.95, 0.75);
  fire.add(glow, flame, lamp);
  scene.add(fire);

  // Scintille che salgono, e fiocchi che scendono
  const cloud = (n: number, size: number, color: number, add: boolean) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    const p = new Points(g, new PointsMaterial({ size, color, map: blur([[0, '#fff'], [0.4, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false, ...(add ? { blending: AdditiveBlending } : {}) }));
    p.frustumCulled = false;
    scene.add(p);
    return p;
  };
  const sparks = cloud(26, 0.07, 0xffa040, true);
  const flakes = cloud(110, 0.055, 0xdfe8ff, false);
  const seeds = Array.from({ length: 110 }, () => [Math.random(), Math.random(), Math.random()]);

  // ── I PINGUINI ──
  type Bird = {
    id: string; bird: ReturnType<typeof createPenguin>; life: ReturnType<typeof createLife>; puff: Mesh<PlaneGeometry, MeshBasicMaterial>;
    x: number; z: number; yaw: number; asleep: boolean; seen: number; phase: number; born: number; lx: number; ly: number;
  };
  const breath = blur([[0, 'rgba(235,242,255,.9)'], [0.5, 'rgba(235,242,255,.35)'], [1, 'rgba(235,242,255,0)']]);
  const birds: Bird[] = [];
  let lit = false;
  let on = 0; // quanto è acceso il fuoco
  let since = -99; // quando si è acceso
  let started = false;
  let time = 0;
  let [w, h] = [0, 0];
  const MAX_PIXELS = 2.6e6; // oltre non si nota, ma si paga: su uno schermo grande basta meno di 2x
  let limit = 2; // scende se il dispositivo fatica
  let sharp = 1;
  let [mx, my, px, py] = [0, 0, 0, 0];
  let focus: string | null = null;
  let open = false; // c'è un pannello: a destra se c'è spazio, altrimenti sotto
  let [dx, dy] = [0, 0];
  const side = () => w > 900;
  const eye = new Vector3(0, 1.2, 14);
  const aim = new Vector3();
  const eyeTo = eye.clone();
  const aimTo = aim.clone();
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; } });

  const narrow = () => w / h < 0.8;
  function sit() {
    birds.forEach((b, i) => {
      [b.x, b.z, b.yaw] = (narrow() ? NARROW : SEATS)[birds.length - 1][i];
    });
    const group = birds.length > 1;
    fire.position.set(group ? 0 : narrow() ? 0.72 : 0.86, -1, group ? (narrow() ? 1.3 : 1.25) : 0.55);
    fire.scale.setScalar(group ? 0.86 : 1);
  }
  /** Dove sta la telecamera, perché ci stiano tutti; e dove scrivere i nomi. */
  function frame(jump = false) {
    if (!w || !h) return;
    sit();
    const tan = Math.tan((FOV * PI) / 360);
    const b = birds.find((x) => x.id === focus);
    if (b) { // da vicino, di fronte
      const d = (side() ? 3.7 : max(7.4, 2.5 / (w / h))) / (2 * tan);
      const turn = b.yaw * 0.6;
      aimTo.set(b.x, side() ? 0.05 : -0.05, b.z);
      eyeTo.set(b.x + sin(turn) * d, aimTo.y + d * 0.06, b.z + cos(turn) * d);
    } else {
      const wide = birds.length > 1 ? max(...birds.map((x) => Math.abs(x.x))) * 2 + (narrow() ? 1.75 : 2.3) : 3.5;
      const d = max(wide / (w / h), 6.9) / (2 * tan);
      const tall = d * 2 * tan;
      aimTo.set(0, -0.35 + tall * (narrow() ? 0.035 : 0.01), 0);
      eyeTo.set(0, aimTo.y + d * 0.095, d);
    }
    if (jump || calm) { eye.copy(eyeTo); aim.copy(aimTo); }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    place();
  }
  const v = new Vector3();
  let spots: Spot[] = [];
  function place() { // i nomi si mettono dove la telecamera arriverà, non dove passa
    const keep = [camera.position.clone(), camera.quaternion.clone()] as const;
    camera.position.copy(eyeTo);
    camera.lookAt(aimTo);
    camera.clearViewOffset();
    camera.updateMatrixWorld();
    const at = (x: number, y: number, z: number) => { v.set(x, y, z).project(camera); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]; };
    spots = birds.map((b) => {
      const [x, y] = at(b.x, -1.02, b.z + 0.35);
      const [, top] = at(b.x, 1.05, b.z);
      return { id: b.id, x, y, top, foot: y, r: (y - top) * 0.36 };
    });
    // I nomi stanno tutti su una riga, sotto al fuoco: così non si coprono con niente
    const [, low] = at(0, -1.05, fire.position.z + 0.75);
    const line = max(low, ...spots.map((s) => s.y)) + 6;
    if (spots.length > 1) {
      const gap = max(...spots.map((s) => s.x)) - min(...spots.map((s) => s.x));
      const from = min(...spots.map((s) => s.x));
      const order = [...spots].sort((a, b) => a.x - b.x);
      order.forEach((s, i) => { s.nx = narrow() ? from + (gap * i) / (order.length - 1) : s.x; });
    }
    for (const s of spots) s.y = spots.length > 1 ? line : s.y;
    camera.position.copy(keep[0]);
    camera.quaternion.copy(keep[1]);
    layout(spots);
  }
  new ResizeObserver(() => {
    [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (!w || !h) return;
    sharp = max(1, min(devicePixelRatio, limit, Math.sqrt(MAX_PIXELS / (w * h))));
    renderer.setPixelRatio(sharp);
    renderer.setSize(w, h, false);
    night.resize(w, h);
    frame(true);
  }).observe(canvas);

  let seen = true; // fuori dallo schermo non si disegna
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(canvas);

  const euler = new Euler();
  const q = new Quaternion();
  let last = 0;
  let [slow, frames] = [0, 0];
  renderer.setAnimationLoop((ms) => {
    const t = ms / 1000;
    const real = min(0.1, t - last || 0.016);
    const dt = min(0.05, real);
    last = t;
    time = t;
    if (!w || !seen || document.hidden) return;
    const ease = (k: number) => 1 - Math.exp(-dt * k);
    on += ((lit ? 1 : 0) - on) * ease(lit ? 2.4 : 1.8);
    if (Math.abs((lit ? 1 : 0) - on) < 0.002) on = lit ? 1 : 0;
    const flick = calm ? 1 : 1 + sin(t * 9.1) * 0.05 + sin(t * 14.7) * 0.04 + sin(t * 23.3) * 0.02;
    const flare = max(0, 1 - (t - since) / 1.6); // la fiammata iniziale
    flame.material.uniforms.t.value = calm ? 1 : t;
    flame.material.uniforms.on.value = on;
    flame.visible = on > 0.01;
    lamp.intensity = on * flick * (15 + flare * 28);
    glow.visible = on > 0.01;
    glow.material.opacity = on * (0.6 + flare * 0.4) * flick;
    glow.scale.setScalar(2.7 + flare * 1.4);
    floor.u.fire.value.set(fire.position.x, fire.position.z, 0, on * flick * (1 + flare * 0.9));
    floor.u.t.value = calm ? 0 : t;
    scene.environmentIntensity = 0.62 + on * 0.18;
    ambient.intensity = 0.72 - on * 0.3;

    px += (mx - px) * ease(3);
    py += (my - py) * ease(3);
    eye.lerp(eyeTo, ease(4));
    aim.lerp(aimTo, ease(4));
    camera.position.set(eye.x + px * 0.7, eye.y - py * 0.35, eye.z);
    camera.lookAt(aim);
    dx += ((open && side() ? w * 0.17 : 0) - dx) * (calm ? 1 : ease(5));
    dy += ((open && !side() ? h * (focus ? 0.29 : 0.22) : 0) - dy) * (calm ? 1 : ease(5));
    camera.setViewOffset(w, h, dx, dy, w, h);
    camera.updateMatrixWorld();
    night.u.t.value = calm ? 8 : t;
    night.u.warm.value = on * flick;
    night.u.shift.value = px + dx / w;
    night.u.horizon.value = v.set(camera.position.x, -0.95, -44).project(camera).y / 2 + 0.5;
    flame.quaternion.setFromEuler(euler.set(0, camera.rotation.y, 0));

    // Particelle
    const s = sparks.geometry.attributes.position as BufferAttribute;
    for (let i = 0; i < s.count; i++) {
      const [a, b, c] = seeds[i];
      const life = (t * (0.22 + a * 0.25) + b) % 1;
      s.setXYZ(i, fire.position.x + (a - 0.5) * 0.5 + sin(t * 1.6 + c * 9) * 0.16 * life, -0.5 + life * (2.1 + c), fire.position.z + (c - 0.5) * 0.4);
    }
    s.needsUpdate = true;
    sparks.material.opacity = on * 0.9;
    sparks.visible = on > 0.05 && !calm;
    const f = flakes.geometry.attributes.position as BufferAttribute;
    for (let i = 0; i < f.count; i++) {
      const [a, b, c] = seeds[i];
      f.setXYZ(i, (a - 0.5) * 11 + sin(t * 0.5 + b * 20) * 0.3, 4.2 - ((t * (0.16 + c * 0.16) + b * 5.4) % 5.4), (c - 0.6) * 7);
    }
    f.needsUpdate = true;
    flakes.material.opacity = 0.75 - on * 0.35;
    flakes.visible = !calm;

    for (const b of birds) {
      const me = focus === b.id;
      const toMe = me || t - b.seen < 3.4; // l'hai toccato: guarda te
      const cold = (1 - on) * (b.asleep || me ? 0 : 1);
      const party = max(0, min(1, (since + 3.2 - t) * 2)) * on * (b.asleep || calm ? 0 : 1);
      const g = b.life.at(t + b.phase, !b.asleep && cold < 0.4 && !party, true);
      // Ha freddo: brividi a scatti, ali strette, testa bassa
      const burst = max(0, sin(t * 0.9 + b.phase)) ** 2;
      const shiver = calm ? 0 : sin(t * 47 + b.phase) * (0.012 + burst * 0.022) * cold;
      const fireX = Math.atan2(fire.position.x - b.x, fire.position.z - b.z) - b.yaw; // verso il fuoco
      const camX = Math.atan2(camera.position.x - b.x, camera.position.z - b.z) - b.yaw;
      b.lx += ((toMe ? camX * 1.5 : fireX * 0.55 + sin(t * 0.4 + b.phase) * 0.18) - b.lx) * ease(6);
      b.ly += ((b.asleep ? -0.95 : toMe ? 0.3 : cold ? -0.5 : -0.1) - b.ly) * ease(6);
      const beat = calm ? 0 : sin(t * 1.6 + b.phase) * 0.022 + sin(t * 6.4 + b.phase) * 0.1 * party + g.lean;
      const pop = min(1, (t - b.born) * 1.8);
      const size = calm ? 1 : 1 - (1 - pop) ** 3;
      const tall = (calm ? 0 : sin(t * 2.2 + b.phase) * 0.009) + g.tall - cold * 0.035 - (b.asleep ? 0.05 : 0);
      b.bird.root.position.set(b.x + sin(beat) * 0.95 + shiver * 0.5, (size - 1) * 1 + tall * 0.95, b.z);
      b.bird.root.scale.set(size * (1 - tall * 0.5), size * (1 + tall), size * (1 - tall * 0.5));
      b.bird.pose({
        q: q.setFromEuler(euler.set(0.03 + cold * 0.05, b.yaw + shiver + g.yaw, -beat)),
        left: 0.28 - cold * 0.2 + party * (1.5 + sin(t * 13 + b.phase) * 0.5) + g.left,
        right: 0.28 - cold * 0.2 + party * (1.5 + sin(t * 13 + b.phase) * 0.5) + g.right,
        lookX: max(-1, min(1, b.lx * (1 - g.on * 0.7) + g.lookX)), lookY: b.ly * (1 - g.on * 0.7) + g.lookY + party * 0.5,
        kick: g.kick, roll: (calm ? 0 : sin(t * 0.7 + b.phase) * 0.06) + g.roll + beat * 0.8 + shiver * 1.4 + (b.asleep ? 0.16 : 0),
        blink: b.asleep ? 1 : max((t + b.phase) % 4.1 < 0.13 ? 1 : 0, g.blink, cold * (0.28 + burst * 0.3)),
      });
      floor.u.birds.value[birds.indexOf(b)].set(b.x, b.z, size);
      // Il fiato che si vede quando fa freddo
      const p = ((t + b.phase * 1.7) % 3.1) / 1.5;
      b.puff.visible = !calm && cold > 0.3 && p < 1;
      if (b.puff.visible) {
        const dir = b.yaw + b.lx * 0.6;
        b.puff.position.set(b.x + sin(dir) * (0.75 + p * 0.5), 0.2 + p * 0.28, b.z + cos(dir) * (0.75 + p * 0.5));
        b.puff.quaternion.copy(camera.quaternion);
        b.puff.scale.setScalar(0.14 + p * 0.42);
        b.puff.material.opacity = sin(p * PI) * 0.42 * cold;
      }
    }
    night.draw(renderer, camera);
    renderer.render(scene, camera);

    // Se il dispositivo fatica, meno pixel: meglio fluido che nitidissimo
    if (++frames > 40) { slow += (real - slow) * 0.06; if (frames > 90 && slow > 0.021 && sharp > 1) { limit = sharp = max(1, sharp - 0.25); renderer.setPixelRatio(sharp); frames = 0; slow = 0; } }
  });

  return {
    set(guests, now) {
      if (now && !lit && started) since = time;
      if (!started) { on = now ? 1 : 0; started = true; }
      lit = now;
      let moved = false;
      for (const b of birds.filter((x) => !guests.some((g) => g.id === x.id))) {
        scene.remove(b.bird.root, b.puff);
        birds.splice(birds.indexOf(b), 1);
        moved = true;
      }
      guests.slice(0, 4).forEach((g, i) => {
        let b = birds.find((x) => x.id === g.id);
        if (!b) {
          const bird = createPenguin(guests.length > 1 ? 11 : 16);
          const puff = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: breath, transparent: true, depthWrite: false }));
          scene.add(bird.root, puff);
          b = { id: g.id, bird, life: createLife(calm), puff, x: 0, z: 0, yaw: 0, asleep: false, seen: -99, phase: i * 2.37 + Math.random(), born: time + i * 0.12, lx: 0, ly: 0 };
          birds.push(b);
          moved = true;
        }
        b.asleep = g.asleep;
        b.bird.wear(g.look, TONES[g.look.tone]);
      });
      birds.sort((a, b) => guests.findIndex((g) => g.id === a.id) - guests.findIndex((g) => g.id === b.id));
      for (let i = birds.length; i < 4; i++) floor.u.birds.value[i].set(0, 0, 0);
      if (moved) frame(eye.z === 14);
    },
    look(id) { const b = birds.find((x) => x.id === id); if (b) { b.seen = time; b.life.play(['wave', 'flap', 'curious'][Math.floor(Math.random() * 3)], time + b.phase); } },
    zoom(id) { focus = id; frame(); },
    room(now) { open = now; },
    hit(x, y) {
      const near = spots.filter((s) => y > s.top - 10 && y < s.foot + 8 && Math.abs(x - s.x) < s.r + 8).sort((a, b) => Math.abs(x - a.x) - Math.abs(x - b.x));
      return near[0]?.id ?? null;
    },
  };
}
export const swatch = (tone: Look['tone']) => `#${new Color(TONES[tone]).getHexString()}`;
