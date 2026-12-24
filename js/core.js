// Shared foundations: three.js, global shader uniforms, noise, atmospheric fog, small maths helpers.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
export { THREE };

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const TAU = Math.PI * 2;

export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  f.sign = () => f() < .5 ? -1 : 1;
  return f;
}

// ---------- gradient noise on the CPU (terrain, geometry) ----------
const P = new Uint8Array(512);
{ const r = rng(1337), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const G2 = Array.from({ length: 16 }, (_, i) => [Math.cos(i / 16 * TAU), Math.sin(i / 16 * TAU)]);
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
export function noise2(x, y, per = 256) {
  let X = Math.floor(x), Y = Math.floor(y); const fx = x - X, fy = y - Y;
  X = ((X % per) + per) % per; Y = ((Y % per) + per) % per;
  const X1 = (X + 1) % per, Y1 = (Y + 1) % per, u = fade(fx), v = fade(fy);
  const g = (ix, iy, dx, dy) => { const q = G2[P[P[ix & 255] + (iy & 255)] & 15]; return q[0] * dx + q[1] * dy; };
  return 1.41 * lerp(lerp(g(X, Y, fx, fy), g(X1, Y, fx - 1, fy), u), lerp(g(X, Y1, fx, fy - 1), g(X1, Y1, fx - 1, fy - 1), u), v);
}
export function fbm2(x, y, oct = 4, per = 256) { let a = .5, s = 0, n = 0; for (let i = 0; i < oct; i++) { s += a * noise2(x, y, per); n += a; a *= .5; x *= 2; y *= 2; per = Math.min(256, per * 2); } return s / n; }
export function noise3(x, y, z) { return (noise2(x + z * .71, y - z * .53) + noise2(y + 17.3 + x * .31, z + 5.1) + noise2(z + 41.7, x - 9.2 + y * .27)) / 2; }

// ---------- one tiling noise texture used everywhere: R fbm, G finer fbm, BA gradient of R ----------
function makeNoiseTex() {
  const N = 256, h = new Float32Array(N * N), g = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    h[y * N + x] = fbm2(x / N * 8, y / N * 8, 5, 8);
    g[y * N + x] = fbm2(x / N * 16 + 3.3 * 0, y / N * 16, 4, 16) * .7 + noise2(x / N * 64, y / N * 64, 64) * .3;
  }
  const at = (x, y) => h[((y + N) % N) * N + (x + N) % N];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    d[i] = clamp(.5 + h[y * N + x] * .75) * 255;
    d[i + 1] = clamp(.5 + g[y * N + x] * .7) * 255;
    d[i + 2] = clamp(.5 + (at(x + 1, y) - at(x - 1, y)) * 3.2) * 255;
    d[i + 3] = clamp(.5 + (at(x, y + 1) - at(x, y - 1)) * 3.2) * 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---------- global uniforms, shared by reference with every material ----------
export const U = {
  uTime: { value: 0 }, uNoise: { value: makeNoiseTex() },
  uSunDir: { value: V3(0, .3, -1).normalize() }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uFogCol: { value: new THREE.Color(.6, .7, .8) }, uFogSun: { value: new THREE.Color(1, .8, .6) }, uFogD: { value: .002 },
  uAmb: { value: new THREE.Color(.4, .5, .7) },
  uWind: { value: V3(1, 0, .3) },            // direction * strength 0..1
  uGust: { value: 0 }, uFlash: { value: 0 },
  uLamps: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, -9999, 0, 0)) }, uLampCol: { value: new THREE.Color(1, .62, .28) }, uLampOn: { value: 0 },
  uHead: { value: new THREE.Vector4() }, uHeadDir: { value: V3(0, 0, -1) },
};

const HAZE = `
uniform vec3 uSunDir; uniform vec3 uFogCol; uniform vec3 uFogSun; uniform float uFogD; uniform float uFlash;
vec3 haze(vec3 rd){ float s=max(dot(rd,uSunDir),0.); return mix(uFogCol,uFogSun,clamp(pow(s,5.)*.75+pow(s,32.)*.35,0.,1.))*(1.+uFlash*1.5); }
vec3 applyHaze(vec3 c,vec3 ray){ float d=length(ray); float f=1.-exp(-pow(d*uFogD,1.35)); return mix(c,haze(ray/max(d,.001)),f); }`;
export const GLSL_HAZE = HAZE;
// piste lamps and the skier's headlamp, evaluated per pixel without three.js lights
export const GLSL_LAMPS = `uniform vec4 uLamps[5]; uniform vec3 uLampCol,uHeadDir; uniform float uLampOn; uniform vec4 uHead;
vec3 lampLight(vec3 p,vec3 n){ vec3 s=vec3(0.); if(uLampOn<=0.) return s; for(int i=0;i<5;i++){ vec3 l=uLamps[i].xyz-p; float d2=dot(l,l); s+=uLampCol*uLamps[i].w*max(dot(n,l)/sqrt(d2)*.85+.15,0.)*26./(6.+d2); }
  vec3 h=p-uHead.xyz; float d=length(h); h/=max(d,.01); s+=vec3(1.,.95,.84)*uHead.w*(smoothstep(.8,.985,dot(h,uHeadDir))+.05)*max(-dot(n,h)*.7+.3,0.)*3.4/(1.+d*d*.0035)*smoothstep(.3,1.6,d); return s*uLampOn; }`;
export const LAMP_ADD = `if(uLampOn>0.){ vec3 lp=cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz; outgoingLight+=diffuseColor.rgb*lampLight(lp,(vec4(normal,0.)*viewMatrix).xyz); }`;
const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
varying vec3 vFogRay;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
vFogRay=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
varying vec3 vFogRay;${HAZE}
#endif`;
C.fog_fragment = `#ifdef USE_FOG
gl_FragColor.rgb=applyHaze(gl_FragColor.rgb,vFogRay);
#endif`;

// Give a built-in material our uniforms and optional shader edits: edits = {v:[[find,replace]], f:[[find,replace]]}
export function patch(mat, edits = {}, extra = {}) {
  const id = JSON.stringify(edits); // identical edits share one compiled program
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, extra);
    for (const [a, b] of edits.v || []) { if (!sh.vertexShader.includes(a)) console.error('patch v miss', a); sh.vertexShader = sh.vertexShader.replace(a, b); }
    for (const [a, b] of edits.f || []) { if (!sh.fragmentShader.includes(a)) console.error('patch f miss', a); sh.fragmentShader = sh.fragmentShader.replace(a, b); }
  };
  mat.customProgramCacheKey = () => id;
  return mat;
}
export const inc = (chunk, after) => [`#include <${chunk}>`, `#include <${chunk}>\n${after}`];

// merge simple indexed geometries (position, normal, uv, color)
export function merge(list) {
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const out = new THREE.BufferGeometry(), pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3).fill(1), idx = new Uint32Array(ni);
  let v = 0, i = 0;
  for (const g of list) {
    const a = g.attributes, n = a.position.count; pos.set(a.position.array, v * 3); if (a.normal) nor.set(a.normal.array, v * 3); if (a.uv) uv.set(a.uv.array, v * 2); if (a.color) col.set(a.color.array, v * 3);
    if (g.index) for (let k = 0; k < g.index.count; k++) idx[i++] = g.index.array[k] + v; else for (let k = 0; k < n; k++) idx[i++] = k + v;
    v += n;
  }
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
export function tint(g, hex) { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
export const xf = (g, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) => g.applyMatrix4(new THREE.Matrix4().compose(V3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V3(...s)));
