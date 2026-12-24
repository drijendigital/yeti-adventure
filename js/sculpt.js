// Sculpting: blends rounded limbs into one smooth skin (signed distance field -> surface nets),
// weights it to bones, and optionally grows layered shell fur.
import { THREE, V3, U, patch, inc, clamp, GLSL_LAMPS, LAMP_ADD } from './core.js';

const cap = (p, x, y, z) => { // rounded cone distance
  const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2], ax = x - p.a[0], ay = y - p.a[1], az = z - p.a[2], L = bx * bx + by * by + bz * bz;
  const t = L > 1e-9 ? clamp((ax * bx + ay * by + az * bz) / L) : 0, dx = ax - bx * t, dy = ay - by * t, dz = az - bz * t; return Math.sqrt(dx * dx + dy * dy + dz * dz) - (p.r + (p.r2 - p.r) * t);
};
// prims: {a,b,r,r2,bone,col,side,fur,k}. disp(x,y,z) adds surface relief.
export function sculpt(prims, { cell, k = .05, disp = null, bones, sharp = 1.5 }) {
  for (const p of prims) { p.r2 ??= p.r; p.b ??= p.a; p.k ??= k; p.c = new THREE.Color(p.col); p.fur ??= 0; p.side ??= 0; p.bi = bones.indexOf(p.bone); if (p.bi < 0) throw Error('bone ' + p.bone); }
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of prims) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.a[i] - p.r, p.b[i] - p.r2); hi[i] = Math.max(hi[i], p.a[i] + p.r, p.b[i] + p.r2); }
  const pad = k + cell * 2; for (let i = 0; i < 3; i++) { lo[i] -= pad; hi[i] += pad; }
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell) + 1), sx = 1, sy = n[0], sz = n[0] * n[1], F = new Float32Array(sz * n[2]).fill(9);
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
  for (const p of prims) { const R = Math.max(p.r, p.r2) + p.k + cell * 2, i0 = [0, 1, 2].map(i => Math.max(0, Math.floor((Math.min(p.a[i], p.b[i]) - R - lo[i]) / cell))), i1 = [0, 1, 2].map(i => Math.min(n[i] - 1, Math.ceil((Math.max(p.a[i], p.b[i]) + R - lo[i]) / cell)));
    for (let z = i0[2]; z <= i1[2]; z++) for (let y = i0[1]; y <= i1[1]; y++) for (let x = i0[0]; x <= i1[0]; x++) { const q = z * sz + y * sy + x; F[q] = smin(F[q], cap(p, lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell), p.k); } }
  if (disp) for (let z = 0, q = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++, q++) if (Math.abs(F[q]) < cell * 3) F[q] += disp(lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell);
  const full = (x, y, z) => { let d = 9; for (const p of prims) { const c = cap(p, x, y, z); if (c < d + p.k) d = smin(d, c, p.k); } return disp ? d + disp(x, y, z) : d; };
  const vid = new Int32Array(F.length).fill(-1), P = [], I = [], corner = [0, sx, sy, sx + sy, sz, sz + sx, sz + sy, sz + sx + sy], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let z = 0; z < n[2] - 1; z++) for (let y = 0; y < n[1] - 1; y++) for (let x = 0; x < n[0] - 1; x++) {
    const q = z * sz + y * sy + x; let m = 0; for (let c = 0; c < 8; c++) if (F[q + corner[c]] < 0) m |= 1 << c; if (m === 0 || m === 255) continue;
    let X = 0, Y = 0, Z = 0, k2 = 0; for (const [a, b] of E) { if (((m >> a) & 1) === ((m >> b) & 1)) continue; const fa = F[q + corner[a]], fb = F[q + corner[b]], t = fa / (fa - fb); X += (a & 1) + ((b & 1) - (a & 1)) * t; Y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; Z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; k2++; }
    vid[q] = P.length / 3; P.push(lo[0] + (x + X / k2) * cell, lo[1] + (y + Y / k2) * cell, lo[2] + (z + Z / k2) * cell);
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; f ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
  for (let z = 1; z < n[2] - 1; z++) for (let y = 1; y < n[1] - 1; y++) for (let x = 1; x < n[0] - 1; x++) { const q = z * sz + y * sy + x, s = F[q] < 0;
    if (s !== F[q + sx] < 0) quad(vid[q - sy - sz], vid[q - sz], vid[q], vid[q - sy], s); if (s !== F[q + sy] < 0) quad(vid[q - sx - sz], vid[q - sx], vid[q], vid[q - sz], s); if (s !== F[q + sz] < 0) quad(vid[q - sx - sy], vid[q - sy], vid[q], vid[q - sx], s); }
  const nv = P.length / 3, N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4), FU = new Float32Array(nv), e = cell * .6, nb = bones.length, bd = new Float32Array(nb), D = new Float32Array(prims.length);
  for (let v = 0; v < nv; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; let gx = full(x + e, y, z) - full(x - e, y, z), gy = full(x, y + e, z) - full(x, y - e, z), gz = full(x, y, z + e) - full(x, y, z - e); const l = Math.hypot(gx, gy, gz) || 1; N[v * 3] = gx / l; N[v * 3 + 1] = gy / l; N[v * 3 + 2] = gz / l;
    let mn = 9, near = 0; prims.forEach((p, i) => { D[i] = cap(p, x, y, z); if (D[i] < mn) { mn = D[i]; near = i; } });
    let w = 0, r = 0, g = 0, b = 0, f = 0; bd.fill(9); const sd = prims[near].side;
    prims.forEach((p, i) => { const q = Math.exp(-(D[i] - mn) / cell * sharp); if (q > .01) { w += q; r += p.c.r * q; g += p.c.g * q; b += p.c.b * q; f += p.fur * q; } if (!(sd && p.side && p.side !== sd)) bd[p.bi] = Math.min(bd[p.bi], D[i]); });
    C[v * 3] = r / w; C[v * 3 + 1] = g / w; C[v * 3 + 2] = b / w; FU[v] = f / w;
    const o = [...bd.keys()].sort((a, b) => bd[a] - bd[b]).slice(0, 4); let sw = 0; const ws = o.map(i => { const q = Math.exp(-(bd[i] - mn) / k * 1.7); sw += q; return q; }); o.forEach((i, j) => { SI[v * 4 + j] = i; SW[v * 4 + j] = ws[j] / sw; });
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); G.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); G.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4)); G.setAttribute('aFur', new THREE.BufferAttribute(FU, 1)); G.setIndex(I);
  return G;
}

export function shells(G, count) { // stacked copies of the furry part of the skin
  const keep = [], fu = G.attributes.aFur.array, idx = G.index.array; for (let i = 0; i < idx.length; i += 3) if (fu[idx[i]] + fu[idx[i + 1]] + fu[idx[i + 2]] > .02) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  const nv = G.attributes.position.count, out = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'aFur']) { const a = G.attributes[k], A = new a.array.constructor(a.array.length * count); for (let i = 0; i < count; i++) A.set(a.array, i * a.array.length); out.setAttribute(k, new THREE.BufferAttribute(A, a.itemSize)); }
  const sh = new Float32Array(nv * count), I = new Uint32Array(keep.length * count); for (let i = 0; i < count; i++) { sh.fill((i + 1) / count, i * nv, (i + 1) * nv); for (let j = 0; j < keep.length; j++) I[i * keep.length + j] = keep[j] + i * nv; } out.setAttribute('aShell', new THREE.BufferAttribute(sh, 1)); out.setIndex(new THREE.BufferAttribute(I, 1)); return out;
}

// ---------- bones placed directly by position: easy, stable inverse kinematics ----------
const X = V3(), Y = V3(), Z = V3(), M = new THREE.Matrix4(), T1 = V3(), T2 = V3(), T3 = V3();
export class Rig {
  constructor(def) { this.names = Object.keys(def); this.bones = this.names.map(() => new THREE.Bone()); this.ix = Object.fromEntries(this.names.map((n, i) => [n, i])); this.root = new THREE.Group(); this.bones.forEach(b => this.root.add(b)); for (const n of this.names) this.seg(n, V3(...def[n][0]), V3(...def[n][1]), V3(...(def[n][2] || [0, 0, 1]))); this.root.updateMatrixWorld(true); this.skeleton = new THREE.Skeleton(this.bones); }
  get(n) { return this.bones[this.ix[n]]; }
  seg(n, a, b, hint) { const B = this.bones[this.ix[n]]; Y.subVectors(b, a).normalize(); X.crossVectors(Y, hint); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Z.crossVectors(X, Y); M.makeBasis(X, Y, Z); B.quaternion.setFromRotationMatrix(M); B.position.copy(a); }
  mesh(G, mat) { const m = new THREE.SkinnedMesh(G, mat); m.frustumCulled = false; m.bindMode = 'detached'; m.bind(this.skeleton, new THREE.Matrix4()); m.bindMode = 'attached'; this.root.add(m); return m; }
}
// two-bone IK. Writes the middle joint to `mid`, and pulls `c` in if it is out of reach.
export function ik(a, c, l1, l2, hint, mid) { T1.subVectors(c, a); let d = T1.length(); const mx = (l1 + l2) * .999; if (d > mx) { c.copy(a).addScaledVector(T1, mx / d); d = mx; T1.subVectors(c, a); } T1.divideScalar(d || 1); const q = clamp((l1 * l1 - l2 * l2 + d * d) / (2 * d), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - q * q)); T2.copy(hint).addScaledVector(T1, -hint.dot(T1)).normalize(); return mid.copy(a).addScaledVector(T1, q).addScaledVector(T2, h); }

// ---------- materials ----------
const RIM = str => `{ vec3 vv=normalize(vViewPosition); float fr=pow(1.-max(dot(vv,normal),0.),3.); vec3 wv=(vec4(-vv,0.)*viewMatrix).xyz; outgoingLight+=diffuseColor.rgb*(uAmb*.9+uSunCol*.16*pow(max(dot(wv,uSunDir),0.),2.))*fr*${str.toFixed(2)}; } ${LAMP_ADD}`;
export const clothMat = o => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, ...o }), {
  v: [inc('common', 'varying vec3 vB;'), inc('begin_vertex', 'vB=position;')],
  f: [inc('common', 'varying vec3 vB; uniform sampler2D uNoise; uniform vec3 uAmb,uSunCol;' + GLSL_LAMPS), ['#include <normal_fragment_maps>', `vec4 w1=texture2D(uNoise,vB.xy*vec2(1.5,.9)+vB.z*.8),w2=texture2D(uNoise,vB.zy*vec2(2.4,1.5)+vB.x); normal=normalize(normal+(viewMatrix*vec4((w1.b-.5)*1.1,(w1.a-.5+w2.a-.5)*.9,(w2.b-.5)*1.1,0.)).xyz*.75);`], ['#include <opaque_fragment>', RIM(1.2) + '\n#include <opaque_fragment>']] });
export const skinMat = o => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, ...o }), {
  v: [inc('common', 'varying vec3 vB;'), inc('begin_vertex', 'vB=position;')],
  f: [inc('common', 'varying vec3 vB; uniform sampler2D uNoise; uniform vec3 uAmb,uSunCol;' + GLSL_LAMPS), ['#include <normal_fragment_maps>', `vec4 w1=texture2D(uNoise,vB.xy*1.1+vB.z*.4),w2=texture2D(uNoise,vB.zy*2.6); normal=normalize(normal+(viewMatrix*vec4(w1.b-.5,w1.a-.5,w2.b-.5,0.)).xyz*1.1); diffuseColor.rgb*=.7+.6*w1.g;`], ['#include <opaque_fragment>', RIM(1.) + '\n#include <opaque_fragment>']] });
export const furMat = (len, dens, o) => { const uLen = { value: len }, uFW = { value: V3() }; const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide, ...o }), {
  v: [inc('common', 'attribute float aShell,aFur; varying float vS,vF; varying vec3 vB; uniform float uLen,uTime; uniform vec3 uWind,uFW;'), inc('begin_vertex', 'vS=aShell; vF=aFur; vB=position; transformed+=objectNormal*aShell*aFur*uLen;'),
    ['#include <project_vertex>', `{ float dr=aShell*aShell*aFur*uLen; transformed+=(uFW+vec3(sin(uTime*5.+position.y*7.+position.x*4.),0.,cos(uTime*4.3+position.x*8.))*.16+vec3(0.,-.55,0.))*dr; }\n#include <project_vertex>`]],
  f: [inc('common', 'varying float vS,vF; varying vec3 vB; uniform sampler2D uNoise; uniform vec3 uAmb,uSunCol; float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}' + GLSL_LAMPS),
    inc('map_fragment', `if(vF<.05) discard; vec3 q=vB*${dens.toFixed(1)}; vec3 id=floor(q); float hh=h31(id+3.); float cl=texture2D(uNoise,vB.xy*.9+vB.z*.7).r; float rad=length(fract(q)-.5-(vec3(h31(id),h31(id+9.),h31(id+5.))-.5)*.4); if(vS>.35+.65*hh*smoothstep(.2,.6,cl)+.12||rad>mix(.85,.2,vS)) discard; diffuseColor.rgb*=mix(.34,1.12,vS)*(.82+.36*hh)*(.75+.5*cl);`),
    ['#include <opaque_fragment>', RIM(2.2) + '\n#include <opaque_fragment>']] }, { uLen, uFW }); m.userData.uLen = uLen; m.userData.uFW = uFW; return m; };
