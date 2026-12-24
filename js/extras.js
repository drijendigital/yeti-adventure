// Everything you aim for: gate markers, coins, hot chocolate, rockets and shields, plus the tips that explain them once.
import { THREE, V3, U, patch, merge, xf, tint, rng, clamp, damp, smooth } from './core.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const TIPS = {
  gate: 'Follow the gold arrow: ski between the two gold poles',
  coin: 'Grab the coins. They lead you to the gates',
  mug: 'Hot chocolate! Ski into it for an extra life',
  rocket: 'Rocket! Ski into it to go faster and smash through anything',
  shield: 'Shield! Ski into it to block your next hit',
  ramp: 'Ramp ahead: ride up it and fly over the poles',
};
const KIND = { mug: { label: '+1 LIFE', bg: '#e5264f' }, rocket: { label: 'ROCKET', bg: '#e8590c' }, shield: { label: 'SHIELD', bg: '#0b7fc4' } };
export const BOOST = 4;

// Adds coins and power-ups to a finished course. Uses its own random numbers so the runs people know keep their layout.
export function decorate(C) {
  const { T, L, n, obs, gates, pick, kick, bars, safe } = C, r = rng(n * 5333 + 17), coins = C.coins = [];
  const solid = obs.filter(o => o.r && !o.bank), clear = (s, d, R) => Math.abs(d) < L.W - 1 && !solid.some(o => Math.abs(o.s - s) < R && Math.abs(o.d - d) < R + (o.half || o.r)) && !bars.some(b => Math.abs(b.s - s) < 7);
  const onRamp = s => kick.some(k => s > k.s - 7 && s < k.s + 14 + L.vmax), at = (o, up) => { o.x = T.cx(o.s) + o.d; o.z = -o.s; o.y = T.h(o.x, o.z) + up; return o; };
  const coin = (s, d, up = .85) => coins.push(at({ s, d }, up));
  for (const g of gates) for (let i = 0; i < 6; i++) { const s = g.s - 17 + i * 3.4, d = i === 5 ? g.d : safe(s); if (!onRamp(s) && (i === 5 || clear(s, d, 1.15))) coin(s, d); }
  for (const k of kick) for (let i = 0; i < 5; i++) { const s = k.s + 11 + i * L.vmax * .15; coin(s, k.d, 2 + Math.sin(i / 4 * Math.PI) * .9); }
  for (let s = 110; s < L.len - 60; s += r.range(70, 110)) if (!gates.some(g => Math.abs(g.s - s) < 26)) for (let i = 0; i < 5; i++) { const q = s + i * 3.2, d = safe(q); if (!onRamp(q) && clear(q, d, 1.15)) coin(q, d); }
  coins.sort((a, b) => a.s - b.s);
  for (const p of pick) p.kind = 'mug';
  const want = n === 0 ? ['shield', 'rocket'] : ['rocket', 'shield', 'rocket', ...(n > 3 ? ['shield', 'rocket'] : []), ...(n > 7 ? ['shield'] : [])];
  want.forEach((kind, i) => { const s0 = L.len * (.16 + .7 * (i + .5) / want.length); for (let j = 0; j < 60; j++) { const s = s0 + (j % 2 ? -1 : 1) * j * 1.5, d = safe(s); if (onRamp(s) || !clear(s, d, 2.2) || pick.some(p => Math.abs(p.s - s) < 15) || gates.some(g => Math.abs(g.s - s) < 8)) continue; pick.push(at({ s, d, kind }, 0)); break; } });
  for (let i = coins.length; i--;) if (pick.some(p => Math.abs(p.s - coins[i].s) < 2.5)) coins.splice(i, 1);
  pick.sort((a, b) => a.s - b.s); return C;
}

function sign(text, bg) { // a name badge that floats over a pickup
  const c = document.createElement('canvas'); c.width = 384; c.height = 144; const g = c.getContext('2d'); g.fillStyle = bg; g.strokeStyle = '#fff6e2'; g.lineWidth = 10; g.beginPath(); g.moveTo(34, 8); g.arcTo(376, 8, 376, 112, 28); g.arcTo(376, 112, 8, 112, 28); g.lineTo(216, 112); g.lineTo(192, 138); g.lineTo(168, 112); g.arcTo(8, 112, 8, 8, 28); g.arcTo(8, 8, 376, 8, 28); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#fff6e2'; g.font = '900 88px "Saira Extra Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 192, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.SpriteMaterial({ map: t, fog: false, depthWrite: false });
}
function heartShape(k) { const s = new THREE.Shape(); s.moveTo(0, -.9 * k); s.bezierCurveTo(-1.5 * k, .1 * k, -.9 * k, 1.15 * k, 0, .45 * k); s.bezierCurveTo(.9 * k, 1.15 * k, 1.5 * k, .1 * k, 0, -.9 * k); return s; }
const slab = (s, d) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -d / 2);
const cyl = (a, b, h, n = 24) => new THREE.CylinderGeometry(a, b, h, n);

function models() {
  const mug = merge([tint(cyl(.36, .31, .66), '#e5264f'), tint(xf(cyl(.375, .375, .07), { p: [0, .31, 0] }), '#fff6e2'), tint(xf(cyl(.32, .32, .03), { p: [0, .345, 0] }), '#4a2412'), tint(xf(new THREE.TorusGeometry(.2, .055, 10, 20), { p: [.42, .01, 0], s: [1, 1.1, 1] }), '#fff6e2'), ...[[-.12, .05], [.1, .1], [.02, -.13]].map(([x, z]) => tint(xf(new THREE.SphereGeometry(.09, 10, 8), { p: [x, .37, z] }), '#ffffff')), ...[.33, -.33].map(z => tint(xf(slab(heartShape(.17), .05), { p: [0, 0, z] }), '#fff6e2'))]);
  const fins = [0, 1, 2].map(i => tint(xf(xf(new THREE.BoxGeometry(.3, .32, .05), { p: [.3, -.36, 0] }), { r: [0, i * 2.094, 0] }), '#1a6dff'));
  const rocket = xf(merge([tint(cyl(.22, .24, .8), '#fff6e2'), tint(xf(new THREE.ConeGeometry(.22, .42, 24), { p: [0, .61, 0] }), '#ff3d2e'), tint(xf(cyl(.235, .235, .1), { p: [0, .12, 0] }), '#ff3d2e'), tint(xf(cyl(.15, .2, .14), { p: [0, -.46, 0] }), '#333944'), ...fins]), { r: [0, 0, -.45] });
  const sh = k => { const s = new THREE.Shape(); s.moveTo(0, .62 * k); s.quadraticCurveTo(.25 * k, .5 * k, .5 * k, .48 * k); s.quadraticCurveTo(.54 * k, -.3 * k, 0, -.66 * k); s.quadraticCurveTo(-.54 * k, -.3 * k, -.5 * k, .48 * k); s.quadraticCurveTo(-.25 * k, .5 * k, 0, .62 * k); return s; };
  const shield = merge([tint(slab(sh(1), .1), '#fff6e2'), tint(slab(sh(.82), .17), '#1597e5')]);
  return { mug, rocket, shield };
}

export class Extras {
  constructor(scene, save, store) {
    this.scene = scene; this.save = save; this.store = store; save.seen ??= {};
    // gate markers: only the next two gates carry one, so there is never a crowd of arrows
    const a = new THREE.Shape(); a.moveTo(0, -.95); a.lineTo(.95, .1); a.lineTo(.4, .1); a.lineTo(.4, .95); a.lineTo(-.4, .95); a.lineTo(-.4, .1); a.lineTo(-.95, .1); a.closePath(); const ag = slab(a, .22), eg = xf(slab(a, .1), { s: [1.2, 1.17, 1], p: [0, .03, -.12] });
    this.marks = [0, 1].map(() => { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ fog: false }), arrow = new THREE.Group(); arrow.add(new THREE.Mesh(ag, m), new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ color: '#2a1606', fog: false }))); const lg = new THREE.PlaneGeometry(1, 1, 12, 1), line = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 })); line.frustumCulled = false; g.add(arrow); g.visible = line.visible = false; scene.add(g, line); return { g, m, arrow, line, gate: null }; });
    const cg = xf(merge([tint(cyl(.36, .36, .09, 28), '#ffb400'), tint(xf(cyl(.27, .27, .12, 28), {}), '#ffd84a')]), { r: [Math.PI / 2, 0, 0] }); this.coinG = cg; this.coinM = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .28, metalness: .35, emissive: '#ff9a00', emissiveIntensity: .55 }));
    this.G = models(); this.M = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .05, emissive: '#ffffff', emissiveIntensity: .07 })); this.S = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [k, sign(v.label, v.bg)]));
    // worn by the skier
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(1.15, 32, 20), new THREE.ShaderMaterial({ uniforms: { t: U.uTime, k: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 n,v; varying float y; void main(){ y=position.y; vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform float t,k; varying vec3 n,v; varying float y; void main(){ float f=pow(1.-abs(dot(n,v)),2.4); float b=.75+.25*sin(y*9.-t*5.); gl_FragColor=vec4(vec3(.12,.62,1.35)*(f*1.5*b+.035)*k,1.); }' }));
    const fm = this.flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.5, .25), transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); this.flame = new THREE.Group(); for (const x of [-.14, .14]) { const f = new THREE.Mesh(xf(new THREE.ConeGeometry(.11, 1, 14, 1, true), { r: [Math.PI / 2, 0, 0], p: [0, 0, .5] }), fm); f.position.x = x; this.flame.add(f); }
    this.bubble.visible = this.flame.visible = false; this.bubble.renderOrder = this.flame.renderOrder = 9; scene.add(this.bubble, this.flame); this.items = []; this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = V3(); this.one = V3(1, 1, 1); this.zero = V3(0, 0, 0); this.up = V3(0, 1, 0); this.col = new THREE.Color();
  }
  build(C) {
    this.C = C; for (const m of this.items) { this.scene.remove(m); m.dispose?.(); } this.items = []; const add = m => { this.scene.add(m); this.items.push(m); return m; };
    this.coinI = add(new THREE.InstancedMesh(this.coinG, this.coinM, Math.max(1, C.coins.length))); this.coinI.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.coinI.frustumCulled = false; this.coinI.castShadow = true;
    for (const p of C.pick) { const g = p.mesh = add(new THREE.Group()), m = new THREE.Mesh(this.G[p.kind], this.M), s = new THREE.Sprite(this.S[p.kind]); m.castShadow = true; m.scale.setScalar(1.25); s.scale.set(2.1, .79, 1); s.position.y = 1.45; g.add(m, s); g.position.set(p.x, p.y + 1.05, p.z); }
  }
  reset(P) { P.boost = 0; P.shield = 0; this.coins = this.run = 0; this.ci = this.gi = 0; this.tipT = 0; this.C.coins.forEach(c => c.got = 0); this.C.pick.forEach(p => { p.got = 0; p.mesh.visible = true; }); for (let i = 0; i < this.coinI.count; i++) this.place(i, 0); this.coinI.instanceMatrix.needsUpdate = true; this.marks.forEach(m => { m.gate = null; m.g.visible = m.line.visible = false; }); }
  place(i, spin) { const c = this.C.coins[i]; if (!c) { this.coinI.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); return; } this.q.setFromAxisAngle(this.up, spin); this.coinI.setMatrixAt(i, this.m4.compose(this.p.set(c.x, c.y, c.z), this.q, c.got ? this.zero : this.one)); }
  // game rules, called on every physics step of a run
  step(g, P) {
    const s = P.s, C = this.C.coins; while (this.ci < C.length && C[this.ci].s < s - 3) this.ci++;
    for (let i = this.ci; i < C.length && C[i].s < s + 2; i++) { const c = C[i]; if (c.got || Math.abs(c.s - s) > 1 || Math.abs(c.x - P.x) > 1.1 || Math.abs(c.y - P.y - .8) > 1.9) continue; c.got = 1; this.coins++; this.run = g.time - (this.lastC ?? -9) < .9 ? this.run + 1 : 0; this.lastC = g.time; g.score += 10 * g.mult; g.snd.coin(this.run); }
    for (const p of this.C.pick) if (!p.got && Math.abs(p.s - s) < 1.5 && Math.abs(p.x - P.x) < 1.5 && P.y < p.y + 2.4) { p.got = 1; p.mesh.visible = false; g.fx.burst(this.p.set(p.x, p.y + 1, p.z), 18, 3.5); g.buzz(25); this.take(g, P, p.kind); }
  }
  tick(P, dt) { if (P.boost > 0) { P.boost = Math.max(0, P.boost - dt); P.inv = Math.max(P.inv, P.boost ? .1 : 1); } }
  take(g, P, kind) {
    if (kind === 'rocket') { P.boost = BOOST; P.stun = 0; g.snd.rocket(BOOST); g.shake(.4); g.pop('Rocket', 100, 0); } else if (kind === 'shield') { P.shield = 1; g.snd.pickup(); g.pop('Shield on', 100, 0); } else { g.snd.pickup(); if (P.hp < 4) { P.hp++; g.pop('Extra life', 50, 0); } else g.pop('Lives full, bonus', 200, 0); }
  }
  // true if a shield soaked up the hit
  block(g, P) { if (!P.shield) return false; P.shield = 0; P.inv = 1.6; g.snd.shatter(); g.shake(.5); g.buzz([30, 30, 30]); g.fx.burst(this.p.set(P.x, P.y + .6, P.z), 40, 6); g.pop('Shield saved you', 50, 0); return true; }
  tips(g, P) {
    if (g.state !== 'run' || g.time < 1.5 || g.time < this.tipT) return; const seen = this.save.seen, ahead = 12 + P.v * 2.6, near = o => o.s > P.s + 8 && o.s < P.s + ahead; let k = null;
    if (!seen.gate && this.C.gates.some(near)) k = 'gate'; else k = this.C.pick.find(p => !p.got && !seen[p.kind] && near(p))?.kind || (!seen.ramp && this.C.kick.some(near) ? 'ramp' : !seen.coin && this.C.coins.some(near) ? 'coin' : null);
    if (k) { seen[k] = 1; this.store(); g.hint(TIPS[k], 4); this.tipT = g.time + 4.2; }
  }
  update(g, dt) { // looks only
    const P = g.P, T = g.T, t = U.uTime.value, C = this.C, run = g.state !== 'menu'; this.tips(g, P);
    for (let i = Math.max(0, this.ci - 6); i < C.coins.length && C.coins[i].s < P.s + 110; i++) this.place(i, t * 3.2 + i * .35); this.coinI.instanceMatrix.needsUpdate = true;
    for (const p of C.pick) if (!p.got) { const m = p.mesh; m.children[0].rotation.y = p.kind === 'shield' ? Math.sin(t * 1.8) * .7 : t * 1.7; m.position.y = p.y + 1.05 + (still ? 0 : Math.sin(t * 2.6 + p.s) * .12); m.children[1].visible = run && p.s < P.s + 85; }
    // hand the markers to the next two gates
    while (this.gi < C.gates.length && C.gates[this.gi].s < P.s - 1.5) this.gi++;
    this.marks.forEach((m, k) => {
      const gate = run ? C.gates[this.gi + ((k + this.gi) % 2)] : null, vis = !!gate && gate.s < P.s + 100; m.g.visible = m.line.visible = vis; if (!vis) { m.gate = null; return; } const first = gate === C.gates[this.gi];
      if (m.gate !== gate) { m.gate = gate; const x = T.cx(gate.s) + gate.d; m.g.position.set(x, T.h(x, -gate.s), -gate.s); m.g.rotation.y = -Math.atan2(T.cx(gate.s + 2) - T.cx(gate.s - 2), 4); const a = m.line.geometry.attributes.position; for (let i = 0; i < 13; i++) for (let j = 0; j < 2; j++) { const px = x + (i / 12 - .5) * gate.w, pz = -gate.s + (j - .5) * 1.1; a.setXYZ(j * 13 + i, px, T.h(px, pz) + .09, pz); } a.needsUpdate = true; }
      const pulse = .5 + .5 * Math.sin(t * 11), far = clamp((gate.s - P.s) / 60), size = 1 + far * 1.7, grow = smooth(100, 88, gate.s - P.s); m.arrow.scale.setScalar(size * grow + .001); m.arrow.position.y = 3.35 + far * 1.8 + (still ? 0 : Math.abs(Math.sin(t * 5.5)) * .45); const b = first ? .85 + pulse * 1.1 : .8; m.m.color.setRGB(b * 1.2, b * (first ? .2 + pulse * .42 : .5), b * .02); m.line.material.color.setRGB(1.5, .85, .1); m.line.material.opacity = (first ? .45 + pulse * .4 : .4) * grow;
    });
    const dead = P.crash > 0 || P.dead; this.bubble.visible = !!P.shield && run && !dead; if (this.bubble.visible) this.bubble.position.set(P.x, P.y + .78, P.z); this.fl = damp(this.fl || 0, P.boost > 0 && !dead ? Math.min(1, P.boost * 2) : 0, 9, dt); this.flame.visible = this.fl > .03 && run; if (this.flame.visible) { this.flame.position.set(P.x - Math.sin(P.yaw) * .3, P.y + .72, P.z + Math.cos(P.yaw) * .3); this.flame.rotation.y = -P.yaw; this.flame.children.forEach((f, i) => f.scale.set(1, 1, this.fl * (1.1 + Math.sin(t * 47 + i * 2) * .25))); }
  }
}
