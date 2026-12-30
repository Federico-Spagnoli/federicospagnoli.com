// La notte artica: aurora, stelle e montagne disegnate dalla scheda grafica, e la neve
// che prende la luce del fuoco e le ombre dei pinguini.
import { BufferGeometry, Float32BufferAttribute, HalfFloatType, Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type Camera, type WebGLRenderer } from 'three';

const NOISE = `
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n1(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash2(i), hash2(i + vec2(1., 0.)), f.x), mix(hash2(i + vec2(0., 1.)), hash2(i + 1.), f.x), f.y); }`;
export const HAZE = 'vec3(.098, .165, .285)'; // il colore dell'orizzonte, dove neve e cielo si toccano

/** `horizon`: altezza dell'orizzonte sullo schermo, da 0 (in basso) a 1. */
export function sky() {
  const g = new BufferGeometry(); // un triangolo che copre lo schermo
  g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const m = new ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { t: { value: 0 }, size: { value: new Vector2(1, 1) }, horizon: { value: 0.5 }, shift: { value: 0 }, warm: { value: 0 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `
      uniform float t, horizon, shift, warm; uniform vec2 size;
      ${NOISE}
      // Una tenda di luce: netta sotto, sfuma in alto, con i raggi che scorrono
      vec3 curtain(vec2 p, float base, float k, float speed, vec3 low, vec3 high) {
        float x = p.x + n1(p.x * 1.1 + k + t * speed) * .55;
        float line = base + .085 * sin(x * 1.7 + k + t * speed * 1.3) + .06 * (n1(x * 2.3 - t * speed + k * 3.) - .5);
        float d = p.y - line;
        float rays = .35 + .65 * n1(x * 17. + n1(x * 5. + t * .11) * 4. + k);
        rays *= .55 + .45 * n1(x * 3.1 - t * .06 + k * 7.);
        float a = smoothstep(-.03, .03, d) * exp(-max(d, 0.) * mix(9., 4.6, rays));
        return mix(low, high, clamp(d * 4.4, 0., 1.)) * a * rays;
      }
      float ridge(float x, float k) { // vette appuntite: rette spezzate a scale diverse
        float h = 0., a = 1.;
        for (int i = 0; i < 5; i++) { float u = x + k, f = fract(u); h += a * mix(hash(floor(u) + k), hash(floor(u) + 1. + k), f); x *= 2.13; k += 3.7; a *= .46; }
        return h / 1.85;
      }
      void peaks(inout vec3 c, vec2 p, float k, float freq, float base, float tall, vec3 dark, vec3 snow) {
        float h = base + tall * pow(ridge(p.x * freq, k), 1.7);
        float px = 1.5 / size.y;
        float deep = (h - p.y) / tall;
        float x = p.x + deep * .05 * (n2(vec2(p.x * freq * 5., p.y * 26.) + k) - .5) * 4.;
        float slope = (ridge((x + .006) * freq, k) - ridge((x - .006) * freq, k)) / (.012 * freq);
        float lit = smoothstep(-.35, .55, slope) * (.65 + .35 * n2(vec2(x * freq * 9., p.y * 60.)));
        vec3 rock = mix(dark, snow, lit * smoothstep(1.25, .1, deep));
        rock = mix(${HAZE}, rock, smoothstep(-.01, tall * .75, p.y)); // la foschia ai piedi
        c = mix(c, rock, smoothstep(px, -px, p.y - h));
      }
      void main() {
        vec2 uv = gl_FragCoord.xy / size;
        vec2 p = vec2((uv.x - .5) * size.x / size.y, uv.y - horizon);
        vec3 c = mix(vec3(.085, .15, .275), vec3(.012, .02, .055), smoothstep(0., .42, p.y));
        c = mix(c, vec3(.004, .007, .022), smoothstep(.35, .95, p.y));
        // Stelle: poche grandi, molte piccole
        for (int i = 0; i < 2; i++) {
          float s = i == 0 ? 26. : 58.; vec2 q = p * s + float(i) * 17.; vec2 id = floor(q);
          float r = hash2(id); vec2 o = fract(q) - .5 - (vec2(hash2(id + 3.1), hash2(id + 7.7)) - .5) * .7;
          float tw = .65 + .35 * sin(t * (.6 + r * 2.) + r * 40.);
          c += smoothstep(i == 0 ? .055 : .075, 0., length(o)) * step(.8, r) * tw * (i == 0 ? 1. : .55) * vec3(.85, .92, 1.) * smoothstep(.02, .3, p.y);
        }
        vec2 a = vec2(p.x + shift * .06, p.y);
        c += curtain(a, .2, 1.3, .035, vec3(.1, .78, .5), vec3(.16, .2, .62)) * .8;
        c += curtain(a * vec2(.8, 1.) + vec2(.7, 0.), .33, 5.1, .024, vec3(.08, .6, .56), vec3(.34, .16, .55)) * .62;
        c += vec3(.015, .085, .075) * exp(-pow((p.y - .2) * 4., 2.)); // il chiarore diffuso
        peaks(c, vec2(p.x + shift * .02, p.y), 11., 2.6, .02, .25, vec3(.07, .125, .23), vec3(.3, .45, .62));
        peaks(c, vec2(p.x + shift * .045, p.y), 47., 3.4, -.004, .14, vec3(.04, .075, .155), vec3(.42, .56, .76));
        c = mix(c, ${HAZE}, smoothstep(.03, -.01, p.y));
        c += warm * vec3(.12, .045, .01) * exp(-length(vec2(p.x * 1.2, p.y + .1)) * 4.);
        c += (hash2(gl_FragCoord.xy) - .5) / 255.; // niente fasce nelle sfumature
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  // Il cielo è tutto sfumature: si disegna a parte, in piccolo, e si ingrandisce. Costa quattro volte meno
  const small = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const alone = new Scene();
  alone.add(mesh);
  const back = new Mesh(g, new ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { map: { value: small.texture } },
    vertexShader: 'varying vec2 v; void main() { v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: 'varying vec2 v; uniform sampler2D map; void main() { gl_FragColor = texture2D(map, v); }',
  }));
  back.frustumCulled = false;
  back.renderOrder = -10;
  return {
    mesh: back, u: m.uniforms,
    resize(w: number, h: number) { small.setSize(w, h); m.uniforms.size.value.set(w, h); },
    draw(r: WebGLRenderer, camera: Camera) { r.setRenderTarget(small); r.render(alone, camera); r.setRenderTarget(null); },
  };
}

/** La neve. `birds`: x, z e peso di ogni pinguino; `fire`: posizione e forza del fuoco. */
export function snow() {
  const g = new PlaneGeometry(120, 70, 110, 90);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, -22);
  const m = new ShaderMaterial({
    uniforms: { fire: { value: new Vector4(0, 0, 0, 0) }, birds: { value: [0, 1, 2, 3].map(() => new Vector3()) }, t: { value: 0 } },
    vertexShader: `
      varying vec3 w; ${NOISE}
      float hill(vec2 p) { return (n2(p * .22) * .9 + n2(p * .55 + 9.) * .28 - .62) * smoothstep(3.2, 9., length(p - vec2(0., .4))); }
      void main() { vec3 p = position; p.y += hill(p.xz); w = (modelMatrix * vec4(p, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: `
      varying vec3 w; uniform vec4 fire; uniform vec3 birds[4]; uniform float t; ${NOISE}
      float drift(vec2 p) { return n2(p * vec2(.42, .8) + n2(p * .5) * .8) * .8 + n2(p * vec2(1.1, 1.9) + 4.) * .16 + n2(p * 12.) * .006; }
      void main() {
        vec2 p = w.xz; float e = .06;
        float h = drift(p); vec2 s = vec2(drift(p + vec2(e, 0.)) - h, drift(p + vec2(0., e)) - h) / e;
        float side = clamp(.5 - s.x * .75 + s.y * .4, 0., 1.);
        vec3 c = mix(vec3(.1, .16, .31), vec3(.27, .385, .6), smoothstep(.1, .85, side));
        c += vec3(.0, .035, .03) * (1. - side); // un riflesso dell'aurora nelle ombre
        float shade = 0., umbra = 0.;
        for (int i = 0; i < 4; i++) {
          vec2 v = p - birds[i].xy; float on = birds[i].z;
          shade += on * exp(-dot(v, v) * 2.7);
          vec2 dir = normalize(birds[i].xy - fire.xy + 1e-4);
          float along = dot(v, dir), across = dot(v, vec2(-dir.y, dir.x));
          umbra += on * smoothstep(-.2, .5, along) * exp(-max(along, 0.) * .42) * exp(-across * across * 3.2 / (1. + max(along, 0.) * .5));
        }
        c *= 1. - min(shade, 1.) * .62;
        // Il fuoco scalda la neve vicina e i pinguini fanno ombra
        vec2 f = p - fire.xy; float d2 = dot(f, f);
        float facing = clamp(.62 - dot(s, normalize(f + 1e-4)) * .5, 0., 1.4);
        float heat = fire.w * facing * (1.5 / (1. + d2 * .62)) * (1. - min(umbra, 1.) * .8) * (1. - min(shade, 1.) * .5);
        c += heat * vec3(1., .43, .13) * .62 + heat * heat * vec3(.3, .2, .08) * .5;
        // Cristalli che brillano
        vec2 g = p * 34.; float r = hash2(floor(g));
        c += step(.985, r) * smoothstep(.32, 0., length(fract(g) - .5)) * (.5 + .5 * sin(t * 1.4 + r * 900.)) * (vec3(.35, .45, .6) + heat) * smoothstep(9., 2., length(p));
        float far = length(vec2(w.x * .55, w.z - 5.));
        c = mix(c, ${HAZE}, smoothstep(7., 34., far));
        c *= mix(1., .62, smoothstep(2.2, 7., w.z)); // più scura verso di noi: sotto ci va il testo
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const mesh = new Mesh(g, m);
  mesh.position.y = -1;
  mesh.renderOrder = -5;
  mesh.frustumCulled = false;
  return { mesh, u: m.uniforms as { fire: { value: Vector4 }; birds: { value: Vector3[] }; t: { value: number } } };
}
