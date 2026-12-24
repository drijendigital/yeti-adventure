// The mountain itself: one height function shared by physics and rendering, streamed as mesh chunks,
// with a snow shader (groomed ridges, carved ski tracks, glitter, blowing spindrift).
import { THREE, V3, U, patch, inc, noise2, fbm2, clamp, lerp, smooth, rng, GLSL_LAMPS, LAMP_ADD } from './core.js';

export class Track {
  constructor(L, seed) {
    this.L = L; const r = rng(seed * 977 + 5); this.r = r; this.len = L.len;
    this.ph = [r() * 6, r() * 6, r() * 6, r() * 6]; this.kickers = [];
    // integrate the fall line: flat start shelf, steady pitch with rollers, flat run-out
    const N = this.N = L.len + 700, off = this.off = 140; this.S = new Float32Array(N); this.H = new Float32Array(N);
    for (let i = 0; i < N; i++) { const s = i - off; const roll = L.roll * (.021 * Math.cos(s * .021 + this.ph[0]) + .042 * Math.cos(s * .05 + this.ph[1])) * smooth(25, 90, s) * (1 - smooth(L.len - 60, L.len, s));
      this.S[i] = (L.slope * lerp(.12, 1, smooth(-6, 16, s)) + roll) * (1 - .93 * smooth(L.len + 5, L.len + 75, s)); if (i) this.H[i] = this.H[i - 1] + (this.S[i] + this.S[i - 1]) / 2; }
    const h0 = this.H[off]; for (let i = 0; i < N; i++) this.H[i] -= h0;
  }
  drop(s) { const f = clamp(s + this.off, 0, this.N - 2), i = f | 0, t = f - i; return this.H[i] + this.S[i] * t + .5 * (this.S[i + 1] - this.S[i]) * t * t; }
  cx(s) { const a = this.L.curve * smooth(15, 160, s) * (1 - .6 * smooth(this.len - 80, this.len + 20, s)); return a * (Math.sin(s * .0105 + this.ph[2]) - Math.sin(this.ph[2]) * 1 + .45 * Math.sin(s * .024 + this.ph[3]) - .45 * Math.sin(this.ph[3])); }
  h(x, z) {
    const s = -z, L = this.L, d = x - this.cx(s), ad = Math.abs(d); let y = -this.drop(s) + .0035 * Math.min(ad, L.W + 8) ** 2;
    const e = ad - L.W; if (e > 0) { const k = 85 * (1 - Math.exp(-e / 85)), side = .43 + .13 * noise2(s * .009 + (d > 0 ? 40 : 0), 3.3); y += side * k * k / (k + 13); y += fbm2(x * .035, z * .035, 3) * 3.4 * smooth(2, 26, e) + noise2(x * .21, z * .21) * .28 * smooth(0, 6, e); }
    const inn = 1 - smooth(L.W - 2, L.W + 3, ad);
    y += noise2(x * .06 + 9, z * .06) * .32 + L.mogul * inn * Math.sin(x * .85 + Math.sin(s * .11)) * Math.sin(s * .62) * smooth(-.1, .5, noise2(x * .03, s * .021 + 50)) * 2.2 * smooth(20, 60, s);
    for (const k of this.kickers) { const t = (s - k.s) / k.len; if (t > 0 && t < 1.25) { const lat = 1 - smooth(k.w * .72, k.w, Math.abs(d - k.d)); if (lat > 0) y += lat * k.H * (t < 1 ? t * t * (1.6 - .6 * t) : 1 - (t - 1) / .25); } }
    return y;
  }
  grad(x, z, out) { const e = .22, h = this.h(x, z); out.x = (this.h(x + e, z) - this.h(x - e, z)) / (2 * e); out.z = (this.h(x, z + e) - this.h(x, z - e)) / (2 * e); out.y = h; return out; }
}

// ---------- carved tracks: a small scrolling height map that skis stamp into ----------
const TS = 24, TN = 1024;
export class TrailMap {
  constructor() {
    this.rt = new THREE.WebGLRenderTarget(TN, TN, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, minFilter: THREE.LinearFilter });
    this.max = 220; const g = this.g = new THREE.BufferGeometry(); this.pos = new Float32Array(this.max * 12); this.uv = new Float32Array(this.max * 12);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('q', new THREE.BufferAttribute(this.uv, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let i = 0; i < this.max; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 q; varying vec3 vQ; void main(){ vQ=q; gl_Position=vec4(position.xy*2.-1.,0.,1.); }',
      fragmentShader: `varying vec3 vQ; void main(){ if(vQ.z<0.){ gl_FragColor=vec4(.5,.5,.5,1.); return; } float a=abs(vQ.x); float v=mix(.5-.5*vQ.z,.5+.3*vQ.z,smoothstep(.3,.5,a)); float al=(1.-smoothstep(.6,1.,a))*(1.-smoothstep(.75,1.,abs(vQ.y))); gl_FragColor=vec4(v,v,v,al); }` }));
    this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera(); this.n = 0; this.front = null;
    this.u = { uTrail: { value: this.rt.texture }, uTC: { value: V3() } };
  }
  quad(c, q, depth) { // c: 4 world corners [x,z], q: 4 local uv; duplicated where it crosses the wrap edge
    const u = c.map(p => [p[0] / TS, p[1] / TS]), ox = Math.floor(u[0][0]), oy = Math.floor(u[0][1]);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of u) { p[0] -= ox; p[1] -= oy; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let i = x0 < 0 ? -1 : 0; i <= (x1 > 1 ? 1 : 0); i++) for (let j = y0 < 0 ? -1 : 0; j <= (y1 > 1 ? 1 : 0); j++) { if (this.n >= this.max) return; for (let k = 0; k < 4; k++) { const o = (this.n * 4 + k) * 3; this.pos[o] = u[k][0] - i; this.pos[o + 1] = u[k][1] - j; this.uv[o] = q[k][0]; this.uv[o + 1] = q[k][1]; this.uv[o + 2] = depth; } this.n++; }
  }
  stamp(x, z, yaw, len, wid, depth) { const fx = Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = Math.sin(yaw), a = len / 2, b = wid / 2 * 2.6; this.quad([[x - fx * a - rx * b, z - fz * a - rz * b], [x - fx * a + rx * b, z - fz * a + rz * b], [x + fx * a - rx * b, z + fz * a - rz * b], [x + fx * a + rx * b, z + fz * a + rz * b]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], depth); }
  reset() { this.front = null; }
  begin(p) { // wipe the strip of map that is about to be reused ahead of the skier
    this.u.uTC.value.copy(p); const f = p.z - 9; const strip = (a, b) => this.quad([[p.x - 12, a], [p.x + 12, a], [p.x - 12, b], [p.x + 12, b]], [[0, 0], [0, 0], [0, 0], [0, 0]], -1);
    if (this.front === null || Math.abs(this.front - f) > 20) { strip(p.z - 9.01, p.z + 14.9); this.front = f; } else if (f < this.front) { strip(f, this.front + .05); this.front = f; }
  }
  flush(renderer) { if (!this.n) return; this.g.setDrawRange(0, this.n * 6); for (const k of ['position', 'q']) { const a = this.g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 12); a.needsUpdate = true; } const o = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(this.rt); renderer.render(this.scene, this.cam); renderer.setRenderTarget(o); renderer.autoClear = ac; this.n = 0; }
}

function snowMaterial(trail) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, metalness: 0 });
  return patch(m, {
    v: [inc('common', 'attribute vec2 aP; varying vec2 vP; varying vec3 vW;'), inc('begin_vertex', 'vP=aP; vW=position;')],
    f: [inc('common', `varying vec2 vP; varying vec3 vW; uniform sampler2D uNoise,uTrail; uniform vec3 uTC,uSunCol,uAmb,uWind; uniform float uTime,uGust; float gRut; float gRock; vec3 gN;
      float h21(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);} ${GLSL_LAMPS}`),
    inc('map_fragment', `
      float dist=length(vW-cameraPosition); float piste=smoothstep(-1.5,2.5,vP.y); vec4 nA=texture2D(uNoise,mat2(.921,-.389,.389,.921)*vW.xz*.083),nB=texture2D(uNoise,mat2(.829,.559,-.559,.829)*vW.xz*.57),nC=texture2D(uNoise,vW.xz*.017);
      gRut=0.; diffuseColor.rgb=mix(vec3(.93,.95,.985),vec3(.86,.89,.94),piste*(.35+.65*nC.r)); diffuseColor.rgb*=.94+.12*nB.g;`),
    ['#include <normal_fragment_maps>', `
      vec3 nW=normalize((vec4(normal,0.)*viewMatrix).xyz); float slopeN=nW.y; vec2 gr=vec2(0.);
      gr+=(nA.ba-.5)*mix(1.25,.38,piste); gr+=(nB.ba-.5)*mix(.7,.3,piste)*(1.-smoothstep(25.,90.,dist));
      vec2 wd=normalize(uWind.xz+1e-4); vec2 wu=vec2(dot(vW.xz,wd),dot(vW.xz,vec2(-wd.y,wd.x))); vec4 nS=texture2D(uNoise,wu*vec2(.31,.085)); gr+=wd*(nS.b-.5)*mix(1.1,.12,piste)*(1.-smoothstep(40.,140.,dist));
      float fw=fwidth(vP.x)/.17; float cord=piste*smoothstep(.55,.85,nC.g+nA.r*.5)*(1.-smoothstep(.12,.42,fw)); gr.x+=cos(vP.x*36.96)*.24*cord; 
      vec2 td=abs(vW.xz-uTC.xz); if(td.x<11.2&&vW.z>uTC.z-8.8&&vW.z<uTC.z+14.5){ vec2 tu=vW.xz/${TS.toFixed(1)}; float e=1./${TN}.; float t0=texture2D(uTrail,tu).r,tx=texture2D(uTrail,tu+vec2(e,0.)).r-texture2D(uTrail,tu-vec2(e,0.)).r,tz=texture2D(uTrail,tu+vec2(0.,e)).r-texture2D(uTrail,tu-vec2(0.,e)).r;
        float k=1.-smoothstep(9.,11.2,td.x); gr+=vec2(tx,tz)*3.1*k; gRut=max(.5-t0,0.)*2.*k; diffuseColor.rgb*=mix(vec3(1.),vec3(.74,.83,.95),gRut); }
      gRock=smoothstep(.79,.7,slopeN+(nA.r-.5)*.34+(nB.g-.5)*.16)*(1.-piste); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.155,.15)*(.5+nB.r),gRock);
      nW=normalize(nW-vec3(gr.x,0.,gr.y)); gN=nW; normal=normalize((viewMatrix*vec4(nW,0.)).xyz);`],
    inc('lights_fragment_begin', `float cs=texture2D(uNoise,vW.xz*.0021+uTime*.0035).r; reflectedLight.directDiffuse*=mix(.5,1.,smoothstep(.36,.52,cs));`),
    ['#include <opaque_fragment>', `
      vec3 Vw=normalize(cameraPosition-vW); vec3 sunN=uSunCol/max(max(uSunCol.r,uSunCol.g),max(uSunCol.b,.01)); float sv=clamp(dot(reflectedLight.directDiffuse,vec3(.4))/max(dot(uSunCol,vec3(.4))*.09,.001),0.,1.);
      outgoingLight+=uSunCol*.055*pow(max(dot(-Vw,uSunDir),0.),5.)*sv*(1.-gRock); // light scattering forward through the crust
      outgoingLight+=uAmb*vec3(.05,.09,.16)*gRut;
      float ld=max(dist,1.5)*.0032; float lv=exp2(floor(log2(ld)))*2.; vec2 cid=floor(vW.xz/lv); float r1=h21(cid),r2=h21(cid+17.7); vec3 gn=normalize(vec3(r1-.5,.55,r2-.5)); float gl=pow(max(dot(reflect(-uSunDir,gn),Vw),0.),90.); 
      vec2 cf=fract(vW.xz/lv)-.5; outgoingLight+=min(uSunCol*gl*(.2+sv)*1.5,vec3(2.6))*smoothstep(.5,.1,length(cf))*step(.66,h21(cid+3.1))*(1.-smoothstep(18.,60.,dist))*(1.-gRock);
      float wS=length(uWind.xz)*(1.+uGust*.6); vec2 fl=wu-vec2(uTime*(5.+9.*wS),0.); float a1=texture2D(uNoise,fl*vec2(.021,.09)).r,a2=texture2D(uNoise,fl*vec2(.05,.21)+vec2(uTime*.05,.4)).g; 
      float dr=smoothstep(.27,.52,a1*a2*1.25)*clamp(wS*1.15,0.,1.)*smoothstep(2.5,9.,dist)*(1.-smoothstep(60.,220.,dist)); outgoingLight=mix(outgoingLight,uAmb*.8+uSunCol*.1*(.45+sv),dr*.62);
      ${LAMP_ADD}
      #include <opaque_fragment>`]],
  }, trail.u);
}

// ---------- streamed chunks ----------
const CL = 40, AHEAD = 15, BEHIND = 2;
export class Terrain {
  constructor(scene) { this.scene = scene; this.trail = new TrailMap(); this.mat = snowMaterial(this.trail); this.chunks = new Map(); this.free = []; this.queue = []; }
  setTrack(track) {
    for (const c of this.chunks.values()) { this.scene.remove(c); c.geometry.dispose(); } for (const c of this.free) c.geometry.dispose();
    this.chunks.clear(); this.free = []; this.queue = []; this.track = track; this.trail.reset();
    const W = Math.ceil(track.L.W) + 4, d = []; for (let i = -W; i <= W; i++) d.push(i); let st = 1.25, p = W; while (p < 175) { p += st; st *= 1.27; d.push(p); d.unshift(-p); } this.cols = d;
    const nx = d.length, nz = CL + 1, idx = new Uint16Array((nx - 1) * CL * 6); let k = 0;
    for (let j = 0; j < CL; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, e = c + 1; idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = e; idx[k++] = c; }
    this.index = new THREE.BufferAttribute(idx, 1); this.nx = nx; this.nz = nz; this.tmp = new Float32Array((nx + 2) * (nz + 2));
  }
  build(ci) {
    const { nx, nz, cols, track, tmp } = this; let m = this.free.pop();
    if (!m) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3)); g.setAttribute('aP', new THREE.BufferAttribute(new Float32Array(nx * nz * 2), 2)); g.setIndex(this.index); g.boundingSphere = new THREE.Sphere(); m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; m.matrixAutoUpdate = false; }
    const pos = m.geometry.attributes.position.array, nor = m.geometry.attributes.normal.array, ap = m.geometry.attributes.aP.array, W2 = nx + 2, s0 = ci * CL, X = i => i < 0 ? cols[0] - 5 : i >= nx ? cols[nx - 1] + 5 : cols[i];
    for (let j = -1; j <= nz; j++) { const s = s0 + j, cx = track.cx(s); for (let i = -1; i <= nx; i++) tmp[(j + 1) * W2 + i + 1] = track.h(cx + X(i), -s); }
    for (let j = 0; j < nz; j++) { const s = s0 + j, cx = track.cx(s), dc = (track.cx(s + 1) - track.cx(s - 1)) / 2; for (let i = 0; i < nx; i++) {
      const o = (j + 1) * W2 + i + 1, v = j * nx + i, gx = (tmp[o + 1] - tmp[o - 1]) / (X(i + 1) - X(i - 1)), gs = (tmp[o + W2] - tmp[o - W2]) / 2 - gx * dc, l = 1 / Math.hypot(gx, gs, 1);
      pos[v * 3] = cx + cols[i]; pos[v * 3 + 1] = tmp[o]; pos[v * 3 + 2] = -s; nor[v * 3] = -gx * l; nor[v * 3 + 1] = l; nor[v * 3 + 2] = gs * l; ap[v * 2] = cols[i]; ap[v * 2 + 1] = track.L.W - Math.abs(cols[i]); } }
    for (const k of ['position', 'normal', 'aP']) m.geometry.attributes[k].needsUpdate = true;
    m.geometry.boundingSphere.center.set(track.cx(s0 + 20), -track.drop(s0 + 20) + 20, -s0 - 20); m.geometry.boundingSphere.radius = 190; this.scene.add(m); this.chunks.set(ci, m);
  }
  update(s, all) {
    const c0 = Math.floor(s / CL); for (const [k, m] of this.chunks) if (k < c0 - BEHIND || k > c0 + AHEAD + 1) { this.scene.remove(m); this.chunks.delete(k); this.free.push(m); }
    let n = 0; for (let k = c0 - BEHIND; k <= c0 + AHEAD; k++) if (!this.chunks.has(k)) { this.build(k); if (!all && ++n >= 1) return; }
  }
}
