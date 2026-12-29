// Stella (penguin.ts) e la sua stella in 3D, per Polaris. La stella è un volume unico:
// cinque bracci fusi da una formula, senza facce né pieghe.
import {
  ACESFilmicToneMapping, BackSide, BufferAttribute, BufferGeometry, CanvasTexture, Color, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, Object3D, PMREMGenerator, PerspectiveCamera, PlaneGeometry, Quaternion, SRGBColorSpace, Scene, SphereGeometry, WebGLRenderer,
} from 'three';
import { createPenguin } from './penguin';

// Numeri calcolati per ricalcare il contorno del vecchio logo a stella (differenza sotto l'1%)
const ARM = 0.51;   // lunghezza dei bracci
const FAT = 0.197;  // spessore in punta
const SLIM = 0.081; // quanto si assottigliano verso il centro
const MELT = 0.11;  // quanto si fondono tra loro
const ROUND = 0.07; // quanto è morbida la punta
const FLAT = 1.55;  // quanto è più sottile di profilo
const TIPS = [0, 1, 2, 3, 4].map((i) => Math.PI / 2 + (i * Math.PI * 2) / 5).map((a) => [Math.cos(a), Math.sin(a)]);

/** Negativo dentro il palloncino, positivo fuori. */
function field(x: number, y: number, z: number) {
  let sum = 0;
  for (const [ax, ay] of TIPS) {
    const along = x * ax + y * ay;
    const t = -ROUND * Math.log(Math.exp(-Math.max(-1, along) / ROUND) + Math.exp(-ARM / ROUND));
    const k = 0.04 * Math.log(1 + Math.exp(t / 0.04)); // mai sotto zero, senza scalini
    sum += Math.exp(-(Math.hypot(x - ax * k, y - ay * k, z * FLAT) - FAT + SLIM * (1 - k / ARM)) / MELT);
  }
  return -MELT * Math.log(sum);
}

function reach(dx: number, dy: number, dz: number) { // distanza della superficie in una direzione
  let lo = 0;
  let hi = 1.6;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    if (field(dx * m, dy * m, dz * m) < 0) lo = m; else hi = m;
  }
  return lo;
}
const MAX = reach(0, 1, 0);

export function starGeometry(sector: number, rows: number) { // sector: punti per ogni braccio
  const around = sector * 5;
  const pos = new Float32Array((rows + 1) * around * 3);
  const nor = new Float32Array(pos.length);
  const index: number[] = [];
  const e = 1e-3;
  for (let r = 0; r <= rows; r++) {
    const phi = (r / rows) * Math.PI;
    for (let s = 0; s < sector; s++) {
      const a0 = Math.PI / 2 + (s / around) * Math.PI * 2;
      const dx = Math.sin(phi) * Math.cos(a0);
      const dy = Math.sin(phi) * Math.sin(a0);
      const dz = Math.cos(phi);
      const d = reach(dx, dy, dz);
      const [x, y, z] = [dx * d, dy * d, dz * d];
      const nx = field(x + e, y, z) - field(x - e, y, z);
      const ny = field(x, y + e, z) - field(x, y - e, z);
      const nz = field(x, y, z + e) - field(x, y, z - e);
      const n = Math.hypot(nx, ny, nz);
      for (let k = 0; k < 5; k++) { // un braccio calcolato, cinque disegnati
        const c = Math.cos((k * Math.PI * 2) / 5);
        const q = Math.sin((k * Math.PI * 2) / 5);
        const i = (r * around + k * sector + s) * 3;
        pos.set([(x * c - y * q) / MAX, (x * q + y * c) / MAX, z / MAX], i);
        nor.set([(nx * c - ny * q) / n, (nx * q + ny * c) / n, nz / n], i);
      }
    }
  }
  for (let r = 0; r < rows; r++) for (let s = 0; s < around; s++) {
    const a = r * around + s;
    const b = r * around + ((s + 1) % around);
    index.push(a, a + around, b, b, a + around, b + around);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

/** Uno studio fotografico in bianco e nero: buio, con grandi luci morbide da riflettere. */
function studio() {
  const s = new Scene();
  const wall = new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ side: BackSide }));
  wall.material.color.setScalar(0.16);
  s.add(wall);
  const light = (x: number, y: number, z: number, w: number, h: number, power: number) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial());
    m.material.color.setScalar(power);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  light(-5, 9, 6, 13, 8, 5);     // grande, dall'alto a sinistra
  light(10, 2, 3, 5, 14, 3.2);    // striscia a destra
  light(-11, -1, -2, 5, 14, 2.6); // controluce a sinistra
  light(3, -10, 4, 16, 6, 0.9); // rimbalzo dal pavimento
  return s;
}

/** Le stesse luci per ogni scena: home, app e pagina di presentazione. */
export const lights = (renderer: WebGLRenderer) => new PMREMGenerator(renderer).fromScene(studio(), 0.09).texture;

/** L'arancio di Stella, per la stella e la scia. */
export const ORANGE = 0xff5a08;
export const starSkin = () => new MeshPhysicalMaterial({ color: ORANGE, emissive: 0xff4800, emissiveIntensity: 0.3, metalness: 0, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, transparent: true });
/** Alone morbido dietro una stella accesa. */
export function halo() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, a] of [[0, 0.75], [0.3, 0.42], [0.6, 0.13], [1, 0]]) f.addColorStop(at, `rgba(255,132,30,${a})`);
  g.fillStyle = f;
  g.fillRect(0, 0, 256, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
}

export type Pose = { x: number; y: number; r: number; rx: number; ry: number; rz: number; alpha: number; glow: number; far?: number };
export type Small = { x: number; y: number; r: number; rx: number; ry: number; rz: number };
export type Bird = { x: number; y: number; r: number; q: Quaternion; left: number; right: number; lookX: number; lookY: number; blink: number; roll?: number; span?: number; tall?: number; kick: number;  };
export const SMALL = 12;

/** Disegna in pixel di pagina: centro (x, y) e raggio r. Lancia un errore se manca WebGL. */
export function createStar(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  scene.environment = lights(renderer);
  const material = starSkin();
  const star = new Mesh(starGeometry(72, 180), material);
  star.renderOrder = 1;
  scene.add(star);

  const penguin = createPenguin();
  const glow = halo();
  glow.position.z = -1;
  scene.add(penguin.root, glow);

  const flock = new InstancedMesh(starGeometry(20, 48), new MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 }), SMALL);
  flock.frustumCulled = false;
  const tones = [ORANGE, 0xffb02e, 0xff8a1f, 0xffd98a, 0xff5a0a];
  for (let i = 0; i < SMALL; i++) flock.setColorAt(i, new Color(tones[i % tones.length]));
  scene.add(flock);
  const dummy = new Object3D();
  const none = new Matrix4().makeScale(0, 0, 0);

  const FOV = 24;
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.z = 10;
  let w = 0;
  let h = 0;
  let blank = false;
  return {
    resize(width: number, height: number) {
      w = width;
      h = height;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      blank = false;
    },
    draw(p: Pose, small: Small[], bird: Bird | null) {
      star.visible = p.alpha > 0.001;
      flock.visible = small.length > 0;
      penguin.root.visible = !!bird;
      glow.visible = star.visible && p.glow > 0.01;
      if (!star.visible && !flock.visible && !bird) {
        if (!blank) renderer.clear();
        blank = true;
        return;
      }
      blank = false;
      const unit = (2 * camera.position.z * Math.tan((FOV * Math.PI) / 360)) / h; // unità 3D per pixel
      const deep = 1 + (p.far ?? 0); // più lontana ma grande uguale: così può stare dietro a Stella
      star.position.set((p.x - w / 2) * unit * deep, (h / 2 - p.y) * unit * deep, -camera.position.z * (deep - 1));
      star.scale.setScalar(p.r * unit * deep);
      if (glow.visible) {
        const far = 1.1; // dietro la stella, quindi ingrandito
        glow.position.set(star.position.x * far, star.position.y * far, -camera.position.z * (deep * far - 1));
        glow.scale.setScalar(p.r * unit * 4.6 * far * deep);
        glow.material.opacity = p.glow * p.alpha;
      }
      star.rotation.set(p.rx, p.ry, p.rz);
      material.opacity = p.alpha;
      if (bird) {
        penguin.pose(bird);
        penguin.root.position.set((bird.x - w / 2) * unit, (h / 2 - bird.y) * unit, 0);
        const s = bird.r * unit;
        const t = bird.tall ?? 0; // si allunga e si schiaccia appena
        penguin.root.scale.set(s * (1 - t * 0.5), s * (1 + t), s * (1 - t * 0.5));
      }
      for (let i = 0; i < SMALL; i++) {
        const s = small[i];
        if (s) {
          // Stanno dietro la stella grande: più lontani, quindi ingranditi quanto basta
          const far = 1.25;
          dummy.position.set((s.x - w / 2) * unit * far, (h / 2 - s.y) * unit * far, -camera.position.z * (far - 1));
          dummy.scale.setScalar(s.r * unit * far);
          dummy.rotation.set(s.rx, s.ry, s.rz);
          dummy.updateMatrix();
        }
        flock.setMatrixAt(i, s ? dummy.matrix : none);
      }
      flock.instanceMatrix.needsUpdate = true;
      renderer.render(scene, camera);
    },
  };
}
