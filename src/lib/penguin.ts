// Stella, un cucciolo di pinguino gentoo: corpo morbido a pera, testa tonda, zampe piccole. Testa, corpo, becco e coda sono una superficie sola, scolpita
// da una formula. I colori (pancia, fascia sopra gli occhi, becco) sono calcolati
// dalla scheda grafica punto per punto, quindi i bordi restano netti a ogni misura.
// Alto da -1 a 1, guarda verso di noi (+z).
import {
  BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CustomBlending, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, OneFactor, Path, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3, ZeroFactor, type Quaternion,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Field = (x: number, y: number, z: number) => number;

// ── FORME ────────────────────────────────────────────────────
const egg = (x: number, y: number, z: number, a: number, b: number, c: number) => { // ellissoide, distanza approssimata
  const k0 = Math.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2);
  const k1 = Math.sqrt((x / (a * a)) ** 2 + (y / (b * b)) ** 2 + (z / (c * c)) ** 2);
  return k1 < 1e-6 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
/** Bastoncino arrotondato da A a B che si assottiglia da r1 a r2. */
const cone = (x: number, y: number, z: number, A: number[], B: number[], r1: number, r2: number) => {
  const [dx, dy, dz] = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy + (z - A[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(x - A[0] - dx * t, y - A[1] - dy * t, z - A[2] - dz * t) - r1 - (r2 - r1) * t;
};
const melt = (a: number, b: number, k: number) => { // unione morbida
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - (h * h * h * k) / 6;
};

// Il muso è disegnato in una scala sua (centro a y 0.3) e poi messo al suo posto sul corpo
const SCALE = 0.79;
const HEAD = [0, 0.33, 0.02];
const bodyField: Field = (x, y, z) => {
  let d = cone(x, y, z * 1.12, [0, -0.35, 0], [0, 0.33, 0], 0.57, 0.46) * 0.9; // una sagoma sola, tonda sopra e sotto: niente vita
  const [fx, fy, fz] = [x / SCALE, (y - HEAD[1]) / SCALE + 0.3, (z - HEAD[2]) / SCALE];
  d = melt(d, cone(fx * 0.8, fy, fz, [0, 0.17, 0.44], [0, 0.13, 0.67], 0.085, 0.058) * SCALE, 0.05);
  return melt(d, cone(x * 0.6, y, z, [0, -0.7, -0.36], [0, -0.74, -0.62], 0.1, 0.045), 0.16);
};
const footField: Field = (x, y, z) => {
  const f = y * 1.25;
  let d = egg(x, f, z - 0.04, 0.15, 0.09, 0.19);
  for (const a of [-1, 0, 1]) d = melt(d, cone(x, f, z, [a * 0.06, 0, 0.08], [a * 0.12, -0.012, 0.235 - Math.abs(a) * 0.035], 0.068, 0.062), 0.1);
  return d;
};
const wingField: Field = (x, y, z) => { // perno in alto, punta in basso
  const t = Math.max(0, Math.min(1, -y / 0.46));
  const wide = 0.115 + 0.035 * Math.sin(Math.PI * t) - 0.035 * t;
  return cone((x - 0.07 * t * t) * 1.7, y, z + 0.05 * t * t, [0, 0, 0], [0, -0.4, 0], wide, wide);
};

/** Trasforma una formula in una superficie liscia (surface nets, poi ogni punto è portato esattamente sul bordo). */
function sculpt(f: Field, min: number[], max: number[], step: number) {
  const [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / step) + 1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const v = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx;) {
    const d = f(min[0] + i * step, min[1] + j * step, min[2] + k * step);
    // Lontano dalla superficie basta sapere se si è dentro o fuori: si salta avanti
    for (let n = Math.max(1, Math.floor((Math.abs(d) / step) * 0.4)); n > 0 && i < nx; n--) v[at(i++, j, k)] = d;
  }
  const id = new Int32Array(v.length).fill(-1);
  const pos: number[] = [];
  const nor: number[] = [];
  const e = 2e-3;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) if (v[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) inside++;
    if (!inside || inside === 8) continue;
    let [x, y, z] = [min[0] + (i + 0.5) * step, min[1] + (j + 0.5) * step, min[2] + (k + 0.5) * step];
    let [gx, gy, gz] = [0, 0, 0];
    for (let n = 0; n < 5; n++) {
      const d = f(x, y, z);
      gx = (f(x + e, y, z) - f(x - e, y, z)) / (2 * e);
      gy = (f(x, y + e, z) - f(x, y - e, z)) / (2 * e);
      gz = (f(x, y, z + e) - f(x, y, z - e)) / (2 * e);
      const g = Math.max(0.05, gx * gx + gy * gy + gz * gz);
      if (n === 4) break;
      x -= (d * gx) / g; y -= (d * gy) / g; z -= (d * gz) / g;
    }
    const g = Math.hypot(gx, gy, gz) || 1;
    id[at(i, j, k)] = pos.length / 3;
    pos.push(x, y, z);
    nor.push(gx / g, gy / g, gz / g);
  }
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => (flip ? index.push(a, c, b, b, c, d) : index.push(a, b, c, b, d, c));
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[at(i, j, k)] < 0;
    if (s !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j - 1, k)], id[at(i, j, k)], !s);
    if (s !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], s);
    if (s !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i - 1, j, k)], id[at(i, j, k)], !s);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(index);
  return g;
}

// ── COLORI ───────────────────────────────────────────────────
const SKIN = { metalness: 0, roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.5, sheen: 0.6, sheenRoughness: 0.45, sheenColor: new Color(0.3, 0.34, 0.45) };
// Il pelo: tanti strati sottili uno sopra l'altro, ognuno con meno ciuffi del precedente
const FUR = `
  vec3 g = vP * 62.; vec3 id = floor(g);
  float hair = hash(id);
  float d = length(fract(g) - .5 - (vec3(hash(id + 7.), hash(id + 13.), hash(id + 29.)) - .5) * .3);
  float face = smoothstep(.1, .38, vP.z) * smoothstep(-.02, .2, vP.y); // sul muso il pelo è più corto
  float tip = vL * mix(1., 2.1, face);
  if (vL > .01) {
    diffuseColor.a = clamp((.74 * (1. - tip * .75) - d) / max(fwidth(d), .02) + .5, 0., 1.);
    if (hair < tip * .85 || tip > 1. || diffuseColor.a < .02) discard;
  }
  diffuseColor.rgb = diffuseColor.rgb * mix(.8, 1.12, vL) * (.94 + hair * .12) + vL * hair * vec3(.012, .013, .017);`;
/** Materiale che decide il colore dalla posizione. `turn` gira la testa senza muovere il corpo. */
function painted(paint: string, turn?: { value: Vector3 }, fur = 0, layers = 18) {
  const m = new MeshPhysicalMaterial(SKIN);
  if (fur) { // punte sfumate, senza bucare la trasparenza dello sfondo
    m.alphaToCoverage = true;
    m.blending = CustomBlending;
    [m.blendSrc, m.blendDst, m.blendSrcAlpha, m.blendDstAlpha] = [OneFactor, ZeroFactor, OneFactor, OneFactor];
  }
  m.onBeforeCompile = (s) => {
    s.uniforms.uTurn = turn ?? { value: new Vector3() };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vP; varying float vL; uniform vec3 uTurn;
        vec3 neck(vec3 p, vec3 c, float w) {
          float a = uTurn.x * w, b = uTurn.y * w, r = uTurn.z * w; p -= c;
          p.xy = mat2(cos(r), sin(r), -sin(r), cos(r)) * p.xy;
          p.yz = mat2(cos(b), sin(b), -sin(b), cos(b)) * p.yz;
          p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
          return p + c;
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float wN = smoothstep(-.2, .24, position.y); objectNormal = neck(objectNormal, vec3(0.), wN);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vP = position; vL = ${fur ? `float(gl_InstanceID) / ${layers}.` : '0.'};
        transformed += (normal + vec3(0., -.5, 0.) * vL) * vL * ${fur.toFixed(3)};
        transformed = neck(transformed, vec3(0., .06, 0.), smoothstep(-.2, .24, position.y));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vP; varying float vL;
        float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float cut(float d) { float w = fwidth(d) * .8 + 1e-5; return smoothstep(-w, w, d); }
        float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }`)
      .replace('#include <color_fragment>', `{ vec3 p = vP; float ax = abs(p.x); ${paint} ${fur ? FUR : ''} }`)
      // Una luce di taglio lungo il bordo, come nei personaggi dei videogiochi
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rim = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 3.);
        totalEmissiveRadiance += rim * mix(vec3(.16, .19, .27), diffuseColor.rgb * .5, step(.1, diffuseColor.r));`);
  };
  m.customProgramCacheKey = () => paint + fur + layers;
  return m;
}
const BLACK = 'vec3(.011, .0125, .019)';
const WHITE = 'vec3(.93, .92, .9)';
const BILL = 'vec3(1., .15, .006)'; // l'arancio di Stella: da qui viene quello di tutto il sito
const PAINT_BODY = `
  vec3 c = ${BLACK};
  float belly = 1. - length(vec2(ax / .43, (p.y + .46) / .46));
  c = mix(c, ${WHITE}, cut(min(belly * .3, p.z + .02)));
  p = (p - vec3(${HEAD.map((n) => n.toFixed(3)).join(', ')})) / ${SCALE} + vec3(0., .3, 0.); ax = abs(p.x);
  // la fascia bianca dei gentoo: larga attorno all'occhio, sottile sopra la testa
  float along = dot(p - vec3(0., .85, -.03), vec3(0., .64, .768));
  along -= .005;
  float band = mix(.03, .175, smoothstep(.02, .32, ax)) * mix(1., 1.75, smoothstep(0., .1, along)) - abs(along);
  band = smin(band, p.y - .125, .16);
  band = smin(band, ax - .1 + smoothstep(.45, .75, p.y) * .4, .1);
  c = mix(c, ${WHITE}, cut(band));
  float cheek = 1. - length(vec2((ax - .43) / .13, (p.y - .185) / .085)); // un filo di guance
  c = mix(c, vec3(1., .42, .26), smoothstep(0., .9, cheek) * .5 * step(.2, c.r) * step(0., p.z));
  float bill = min(p.z - .5, .112 - length(vec2(ax * .78, p.y - .155)));
  c = mix(c, ${BILL}, cut(bill));
  if (vL > 0. && bill > -.035) discard; // il becco è liscio
  diffuseColor.rgb = c;`;
const PAINT_WING = `diffuseColor.rgb = mix(${BLACK}, ${WHITE}, cut(-p.x - .035 + p.y * .02));`;

/** Le superfici si scolpiscono una volta sola, anche con più pinguini sulla scena. */
const shapes: Record<string, BufferGeometry> = {};
const once = (name: string, make: () => BufferGeometry) => (shapes[name] ??= make());

/** `layers`: strati di pelo. Da vicino 18, in gruppo ne bastano meno. */
export function createPenguin(layers = 18) {
  const root = new Group();
  const black = new MeshPhysicalMaterial({ ...SKIN, roughness: 0.15, color: 0x040405 });
  const orange = painted(`diffuseColor.rgb = ${BILL};`);
  const turn = { value: new Vector3() };

  /** Superficie più strati di pelo, disegnati in un colpo solo. */
  const furry = (g: BufferGeometry, paint: string, fur: number, t?: { value: Vector3 }) => {
    const m = new InstancedMesh(g, painted(paint, t, fur, layers), layers);
    for (let i = 0; i < layers; i++) m.setMatrixAt(i, new Matrix4());
    m.frustumCulled = false;
    return m;
  };

  // Occhi, dentro un gruppo che segue la testa
  const head = new Group();
  head.position.set(0, 0.06, 0);
  root.add(head);
  const shine = new MeshBasicMaterial({ color: new Color().setScalar(3) });
  const eyes = [-1, 1].map((side) => {
    const dir = new Vector3(side * 0.55, 0.05, 0.83).normalize();
    let far = 0.1;
    while (bodyField(HEAD[0] + dir.x * far, HEAD[1] + dir.y * far, HEAD[2] + dir.z * far) < 0) far += 0.002;
    const eye = new Group();
    eye.position.set(dir.x * far, HEAD[1] + dir.y * far, HEAD[2] + dir.z * far).sub(head.position);
    eye.lookAt(eye.position.clone().add(dir));
    eye.add(new Mesh(new SphereGeometry(0.1, 40, 32).scale(0.96, 1.08, 0.62), black));
    for (const [x, y, size] of [[0.025, 0.04, 0.028], [-0.027, -0.038, 0.013]]) { // due riflessi: è lì che uno sguardo diventa vivo
      const dot = new Mesh(new SphereGeometry(size, 20, 16).scale(1, 1.1, 0.4), shine);
      dot.position.set(x, y, 0.056);
      eye.add(dot);
    }
    head.add(eye);
    return eye;
  });

  // Attorno agli occhi niente pelo, altrimenti li coprirebbe
  const e = eyes[1].position.clone().add(head.position).toArray().map((n) => n.toFixed(3)).join(', ');
  const body = furry(once('body', () => sculpt(bodyField, [-0.64, -1.02, -0.74], [0.64, 1, 0.66], 0.026)), `${PAINT_BODY} if (vL > 0. && distance(vec3(abs(vP.x), vP.yz), vec3(${e})) < .108) discard;`, 0.05, turn);
  root.add(body);

  // Pinne: il perno è la spalla
  const wing = once('wing', () => sculpt(wingField, [-0.16, -0.62, -0.26], [0.24, 0.18, 0.2], 0.016));
  const mirror = once('mirror', () => {
    const m = wing.clone().scale(-1, 1, 1);
    const flip = Array.from(m.getIndex()!.array);
    for (let i = 0; i < flip.length; i += 3) [flip[i], flip[i + 1]] = [flip[i + 1], flip[i]];
    m.setIndex(flip);
    return m;
  });
  const arms = [-1, 1].map((side) => {
    const arm = new Group();
    arm.position.set(side * 0.5, -0.04, 0.02);
    arm.add(furry(side < 0 ? mirror : wing, PAINT_WING, 0.03));
    root.add(arm);
    return arm;
  });
  // Zampe palmate
  const foot = once('foot', () => sculpt(footField, [-0.3, -0.14, -0.22], [0.3, 0.14, 0.4], 0.02));
  const feet = [-1, 1].map((side) => {
    const f = new Mesh(foot, orange);
    f.position.set(side * 0.2, -0.935, 0.17);
    f.scale.setScalar(0.72);
    f.rotation.y = side * 0.28;
    root.add(f);
    return f;
  });

  // ── VESTITI ──
  // Cappelli e occhiali seguono la testa; ciò che sta al collo segue il corpo.
  const cloth = new MeshPhysicalMaterial({ roughness: 0.75, sheen: 1, sheenRoughness: 0.5 });
  const light = new MeshPhysicalMaterial({ color: 0xf2f0ea, roughness: 0.8, sheen: 1 });
  const gold = new MeshPhysicalMaterial({ color: 0xffb21c, metalness: 0.85, roughness: 0.22 });
  const lens = new MeshPhysicalMaterial({ color: 0x08080a, roughness: 0.06, clearcoat: 1 });
  const put = (g: BufferGeometry, m: MeshPhysicalMaterial, at: number[], to: Group, turn = [0, 0, 0]) => {
    const x = new Mesh(g, m);
    x.position.set(at[0], at[1], at[2]);
    x.rotation.set(turn[0], turn[1], turn[2]);
    to.add(x);
    return x;
  };
  const wear = { hat: new Group(), face: new Group(), neck: new Group() };
  head.add(wear.hat, wear.face);
  root.add(wear.neck);
  const MADE: Record<string, (g: Group) => void> = {
    beanie(g) {
      put(new SphereGeometry(0.545, 48, 24, 0, Math.PI * 2, 0, 1.02), cloth, [0, 0.27, 0], g).scale.set(1, 1.06, 1);
      put(new TorusGeometry(0.47, 0.075, 16, 60), light, [0, 0.55, 0], g, [Math.PI / 2, 0, 0]).scale.set(1, 1, 1.25);
      put(new SphereGeometry(0.13, 24, 18), light, [0, 0.89, 0], g);
      g.rotation.set(-0.12, 0, 0.05);
    },
    headphones(g) {
      put(new TorusGeometry(0.57, 0.04, 14, 50, Math.PI), cloth, [0, 0.29, 0], g);
      for (const x of [-1, 1]) {
        put(new CylinderGeometry(0.165, 0.165, 0.12, 36), cloth, [x * 0.57, 0.27, 0], g, [0, 0, Math.PI / 2]);
        put(new TorusGeometry(0.12, 0.055, 14, 30), light, [x * 0.5, 0.27, 0], g, [0, Math.PI / 2, 0]);
      }
    },
    crown(g) {
      put(new CylinderGeometry(0.29, 0.25, 0.15, 48, 1, false), gold, [0, 0.79, 0], g);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        put(new ConeGeometry(0.09, 0.2, 20), gold, [Math.sin(a) * 0.23, 0.95, Math.cos(a) * 0.23], g);
        put(new SphereGeometry(0.038, 16, 12), cloth, [Math.sin(a) * 0.23, 1.06, Math.cos(a) * 0.23], g);
      }
      g.rotation.set(-0.04, 0, -0.1);
    },
    party(g) {
      put(new ConeGeometry(0.24, 0.56, 40), cloth, [0, 0.99, 0], g);
      put(new TorusGeometry(0.235, 0.03, 12, 40), light, [0, 0.725, 0], g, [Math.PI / 2, 0, 0]);
      put(new SphereGeometry(0.085, 20, 16), light, [0, 1.28, 0], g);
      g.rotation.set(-0.05, 0, 0.16);
    },
    cap(g) {
      put(new SphereGeometry(0.535, 48, 24, 0, Math.PI * 2, 0, 1.0), cloth, [0, 0.27, 0], g).scale.set(1, 1.17, 1);
      put(new SphereGeometry(0.3, 40, 20), cloth, [0, 0.6, 0.5], g, [0.22, 0, 0]).scale.set(1, 0.1, 1);
      put(new SphereGeometry(0.045, 16, 12), light, [0, 0.9, 0], g);
      g.rotation.set(-0.06, 0.2, 0.04);
    },
    wizard(g) {
      put(new CylinderGeometry(0.52, 0.52, 0.035, 56), cloth, [0, 0.7, 0], g);
      put(new ConeGeometry(0.31, 0.62, 44), cloth, [0, 1.02, 0], g);
      put(new TorusGeometry(0.295, 0.032, 12, 48), gold, [0, 0.745, 0], g, [Math.PI / 2, 0, 0]);
      g.rotation.set(-0.1, 0, -0.12);
    },
    flowers(g) { // petali uniti in pochi pezzi: tanti oggetti separati costerebbero troppo
      const petals: BufferGeometry[][] = [[], []];
      const hearts: BufferGeometry[] = [];
      for (let i = 0; i < 10; i++) {
        const turn = new Matrix4().makeRotationY((i / 10) * Math.PI * 2).multiply(new Matrix4().makeTranslation(0, 0.62, 0.4)).multiply(new Matrix4().makeRotationX(-0.75));
        for (let k = 0; k < 5; k++) {
          const b = (k / 5) * Math.PI * 2;
          petals[i % 2].push(new SphereGeometry(0.056, 12, 8).scale(1, 1, 0.5).translate(Math.sin(b) * 0.062, Math.cos(b) * 0.062, 0).applyMatrix4(turn));
        }
        hearts.push(new SphereGeometry(0.036, 12, 8).translate(0, 0, 0.028).applyMatrix4(turn));
      }
      put(mergeGeometries(petals[0]), cloth, [0, 0, 0], g);
      put(mergeGeometries(petals[1]), light, [0, 0, 0], g);
      put(mergeGeometries(hearts), gold, [0, 0, 0], g);
    },
    hearts(g) {
      const heart = <T extends Path>(r: number, to: T) => {
        to.moveTo(0, -r);
        to.bezierCurveTo(-r * 0.5, -r * 0.6, -r * 1.15, -r * 0.1, -r * 1.05, r * 0.4);
        to.bezierCurveTo(-r * 0.95, r * 0.95, -r * 0.25, r * 1.05, 0, r * 0.5);
        to.bezierCurveTo(r * 0.25, r * 1.05, r * 0.95, r * 0.95, r * 1.05, r * 0.4);
        to.bezierCurveTo(r * 1.15, -r * 0.1, r * 0.5, -r * 0.6, 0, -r);
        return to;
      };
      for (const e of eyes) {
        const s = heart(0.2, new Shape());
        s.holes.push(heart(0.15, new Path()));
        const m = put(new ExtrudeGeometry(s, { depth: 0.02, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 4, curveSegments: 20 }), cloth, [0, 0, 0], g);
        m.position.copy(e.position).multiplyScalar(1.06).add(new Vector3(0, 0, 0.06));
        m.rotation.set(0, e.position.x * 1.25, 0);
      }
      put(new CapsuleGeometry(0.014, 0.1, 6, 12), cloth, [0, eyes[0].position.y + 0.07, eyes[0].position.z * 1.06 + 0.13], g, [0, 0, Math.PI / 2]);
    },
    goggles(g) {
      const { y, z } = eyes[0].position;
      put(new TorusGeometry(0.515, 0.045, 12, 60, Math.PI + 1.5).rotateZ(-0.75), cloth, [0, y + 0.02, 0], g, [-Math.PI / 2, 0, 0]).scale.set(1, 1, 1.6); // la fascia gira solo dietro
      put(new SphereGeometry(0.33, 48, 28), cloth, [0, y + 0.02, z * 0.93], g).scale.set(1.16, 0.62, 0.52);
      put(new SphereGeometry(0.3, 48, 28), lens, [0, y + 0.02, z * 0.93 + 0.045], g).scale.set(1.14, 0.57, 0.5);
    },
    tie(g) {
      put(new TorusGeometry(0.5, 0.035, 12, 60), light, [0, 0, 0.015], g, [Math.PI / 2 + 0.08, 0, 0]).scale.set(1, 0.95, 1);
      put(new SphereGeometry(0.066, 20, 14), cloth, [0, -0.04, 0.55], g).scale.set(1.05, 0.9, 0.7);
      const s = new Shape([[-0.035, 0], [0.035, 0], [0.085, -0.33], [0, -0.42], [-0.085, -0.33]].map(([x, y]) => new Vector2(x, y)));
      put(new ExtrudeGeometry(s, { depth: 0.012, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 4 }), cloth, [0, -0.08, 0.565], g, [-0.2, 0, 0]);
    },
    medal(g) {
      for (const x of [-1, 1]) put(new CapsuleGeometry(0.04, 0.44, 6, 16), cloth, [x * 0.13, -0.12, 0.555], g, [-0.12, 0, x * -0.52]).scale.set(1, 1, 0.35);
      put(new CylinderGeometry(0.135, 0.135, 0.035, 48), gold, [0, -0.37, 0.64], g, [Math.PI / 2 - 0.15, 0, 0]);
      put(new TorusGeometry(0.1, 0.012, 10, 40), gold, [0, -0.367, 0.662], g, [-0.15, 0, 0]);
    },
    glasses(g) {
      for (const e of eyes) {
        const m = put(new TorusGeometry(0.155, 0.017, 12, 44), cloth, [0, 0, 0], g);
        m.position.copy(e.position).multiplyScalar(1.06).add(new Vector3(0, 0, 0.055));
        m.rotation.set(0, e.position.x * 1.25, 0);
      }
      put(new CapsuleGeometry(0.014, 0.2, 6, 12), cloth, [0, eyes[0].position.y + 0.06, eyes[0].position.z * 1.06 + 0.14], g, [0, 0, Math.PI / 2]);
    },
    shades(g) {
      for (const e of eyes) {
        const m = put(new SphereGeometry(0.17, 36, 24), lens, [0, 0, 0], g);
        m.scale.set(1.12, 0.86, 0.3);
        m.position.copy(e.position).multiplyScalar(1.05).add(new Vector3(0, 0, 0.055));
        m.rotation.set(0, e.position.x * 1.25, 0);
      }
      put(new CapsuleGeometry(0.02, 0.2, 6, 12), cloth, [0, eyes[0].position.y + 0.07, eyes[0].position.z * 1.05 + 0.13], g, [0, 0, Math.PI / 2]);
    },
    scarf(g) {
      put(new TorusGeometry(0.515, 0.095, 18, 60), cloth, [0, 0, 0.015], g, [Math.PI / 2 + 0.08, 0, 0]).scale.set(1, 0.95, 1.1);
      put(new SphereGeometry(0.115, 24, 18), cloth, [0.2, -0.03, 0.51], g).scale.set(1, 0.95, 0.75);
      put(new CapsuleGeometry(0.085, 0.26, 8, 20), cloth, [0.25, -0.24, 0.55], g, [0.02, 0, 0.16]).scale.set(1, 1, 0.42);
    },
    bow(g) {
      for (const x of [-1, 1]) put(new ConeGeometry(0.115, 0.21, 28), cloth, [x * 0.1, -0.02, 0.6], g, [0, 0, x * Math.PI / 2]).scale.set(1, 1, 0.5);
      put(new SphereGeometry(0.052, 20, 16), cloth, [0, -0.02, 0.62], g);
    },
  };
  let worn = '';

  return {
    root,
    /** Cambia vestiti. `color` è la tinta di cappello, sciarpa e montatura. */
    wear(l: { hat: string; face: string; neck: string }, color: number) {
      cloth.color.setHex(color);
      cloth.sheenColor.setHex(color);
      const key = `${l.hat} ${l.face} ${l.neck}`;
      if (key === worn) return;
      worn = key;
      for (const slot of ['hat', 'face', 'neck'] as const) {
        for (const m of wear[slot].children) (m as Mesh).geometry.dispose();
        wear[slot].clear();
        wear[slot].rotation.set(0, 0, 0);
        MADE[l[slot]]?.(wear[slot]);
      }
    },
    pose(b: { q: Quaternion; left: number; right: number; lookX: number; lookY: number; blink: number; kick: number; roll?: number; span?: number }) {
      const roll = b.roll ?? 0; // la testa resta dritta anche quando il corpo si inclina
      root.quaternion.copy(b.q);
      for (const a of arms) a.scale.set(1 + (b.span ?? 0) * 0.1, 1 + (b.span ?? 0) * 0.75, 1 + (b.span ?? 0) * 0.25); // ali distese in volo
      arms[0].rotation.set(0, 0, -b.left);
      arms[1].rotation.set(0, 0, b.right);
      turn.value.set(b.lookX * 0.6, -b.lookY * 0.28, roll);
      head.rotation.set(-b.lookY * 0.28, b.lookX * 0.6, roll, 'YXZ');
      for (const e of eyes) e.scale.y = 1 - b.blink * 0.9;
      feet.forEach((f, i) => { f.rotation.x = b.kick * (i ? 1 : -1); });
    },
  };
}
