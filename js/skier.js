// The skier: sculpted body, rigid kit (helmet, goggles, skis, poles, pack), simulated scarf, and a pose solver.
import { THREE, V3, U, patch, merge, xf, tint, clamp, lerp, damp, smooth, noise2, inc } from './core.js';
import { sculpt, Rig, ik, clothMat } from './sculpt.js';

const JK = '#ff3d63', JK2 = '#0fb5b0', TR = '#1b2140', BT = '#e9edf2', GL = '#14161f', SK = '#c98d6b';
const DEF = { pelvis: [[0, .92, 0], [0, 1.04, 0]], spine: [[0, 1.04, 0], [0, 1.24, 0]], chest: [[0, 1.24, 0], [0, 1.47, 0]], head: [[0, 1.5, 0], [0, 1.74, 0]] };
for (const [s, n] of [[-1, 'L'], [1, 'R']]) Object.assign(DEF, { ['th' + n]: [[s * .1, .93, 0], [s * .125, .5, 0]], ['sh' + n]: [[s * .125, .5, 0], [s * .13, .12, .02]], ['ft' + n]: [[s * .13, .12, .02], [s * .13, .1, -.17], [0, 1, 0]],
  ['ua' + n]: [[s * .2, 1.41, 0], [s * .37, 1.18, .02]], ['fa' + n]: [[s * .37, 1.18, .02], [s * .47, .95, -.07]], ['hd' + n]: [[s * .47, .95, -.07], [s * .51, .86, -.11]] });

function bodyGeo() {
  const p = [
    { a: [-.075, .95, .01], b: [.075, .95, .01], r: .122, bone: 'pelvis', col: TR }, { a: [-.06, 1.03, 0], b: [.06, 1.03, 0], r: .125, bone: 'pelvis', col: JK2 },
    { a: [-.055, 1.13, 0], b: [.055, 1.13, 0], r: .128, bone: 'spine', col: JK2 }, { a: [-.075, 1.25, 0], b: [.075, 1.25, 0], r: .135, bone: 'chest', col: '#f7f3ea' }, { a: [-.095, 1.34, 0], b: [.095, 1.34, 0], r: .13, bone: 'chest', col: JK },
    { a: [-.15, 1.415, .005], b: [.15, 1.415, .005], r: .082, bone: 'chest', col: JK }, { a: [0, 1.45, .01], b: [0, 1.53, 0], r: .078, r2: .07, bone: 'chest', col: JK, k: .03 }, { a: [0, 1.6, -.015], r: .088, bone: 'head', col: SK, k: .02 }];
  for (const [s, n] of [[-1, 'L'], [1, 'R']]) p.push(
    { a: [s * .1, .92, 0], b: [s * .125, .52, -.005], r: .105, r2: .082, bone: 'th' + n, col: TR, side: s }, { a: [s * .125, .5, -.012], r: .084, bone: 'th' + n, col: TR, side: s }, { a: [s * .125, .5, 0], b: [s * .13, .3, .012], r: .078, r2: .088, bone: 'sh' + n, col: TR, side: s, k: .04 },
    { a: [s * .13, .31, .012], b: [s * .13, .12, .03], r: .068, r2: .06, bone: 'sh' + n, col: BT, side: s, k: .012 }, { a: [s * .13, .085, .05], b: [s * .13, .07, -.15], r: .056, r2: .05, bone: 'ft' + n, col: BT, side: s, k: .03 },
    { a: [s * .19, 1.41, 0], b: [s * .37, 1.18, .02], r: .078, r2: .06, bone: 'ua' + n, col: JK, side: s }, { a: [s * .37, 1.18, .02], b: [s * .455, .985, -.055], r: .06, r2: .05, bone: 'fa' + n, col: JK2, side: s, k: .03 }, { a: [s * .46, .975, -.06], b: [s * .475, .94, -.075], r: .055, bone: 'hd' + n, col: GL, side: s, k: .015 },
    { a: [s * .485, .91, -.085], b: [s * .5, .87, -.1], r: .05, bone: 'hd' + n, col: GL, side: s, k: .02 }, { a: [s * .455, .9, -.12], r: .024, bone: 'hd' + n, col: GL, side: s, k: .02 });
  const disp = (x, y, z) => y > .34 && y < 1.5 ? .0055 * noise2(y * 17 + x * 3, x * 6 + z * 7) * (1 + noise2(x * 5, y * 5 + z)) + .0025 * noise2(x * 24 + z * 9, y * 26) : 0;
  return sculpt(p, { cell: .021, k: .055, disp, sharp: 7, bones: Object.keys(DEF) });
}

const l3 = (a, b) => V3(...a).distanceTo(V3(...b)), LTH = l3(...DEF.thR), LSH = l3(...DEF.shR), LUA = l3(...DEF.uaR), LFA = l3(...DEF.faR);
export class Skier {
  constructor(scene) {
    const g = this.group = new THREE.Group(); scene.add(g); this.rig = new Rig(DEF); this.tilt = new THREE.Group(); g.add(this.tilt); this.tilt.add(this.rig.root);
    this.body = this.rig.mesh(bodyGeo(), clothMat({ roughness: .62 })); this.body.castShadow = true; this.body.receiveShadow = true;
    const hard = (col, o) => patch(new THREE.MeshPhysicalMaterial({ color: col, roughness: .28, clearcoat: 1, clearcoatRoughness: .08, ...o }));
    // head kit
    const hd = this.head = new THREE.Group(), helm = new THREE.SphereGeometry(.142, 40, 28, 0, Math.PI * 2, 0, Math.PI * .64); xf(helm, { s: [.94, 1.02, 1.1] }); const brim = xf(new THREE.TorusGeometry(.128, .014, 10, 36, Math.PI), { p: [0, .036, -.012], r: [Math.PI / 2 + .1, 0, Math.PI], s: [1, 1.12, 1] });
    const m1 = new THREE.Mesh(merge([helm, brim]), hard('#f4f6f8')), stripe = new THREE.Mesh(xf(new THREE.TorusGeometry(.1465, .02, 6, 40, Math.PI * .98), { r: [0, Math.PI / 2, .22], s: [1, 1.02, 1.1] }), hard(JK));
    const gog = new THREE.SphereGeometry(.128, 36, 14, Math.PI * 1.5 - 1.05, 2.1, Math.PI * .43, Math.PI * .2); xf(gog, { r: [0, Math.PI, 0], s: [1, 1.02, 1.17] }); this.lens = new THREE.Mesh(gog, patch(new THREE.MeshPhysicalMaterial({ color: '#ff7a2e', metalness: 1, roughness: .05, envMapIntensity: 2.4, iridescence: 1, iridescenceIOR: 1.8, side: THREE.DoubleSide })));
    const strap = new THREE.Mesh(xf(new THREE.TorusGeometry(.139, .017, 6, 40), { r: [Math.PI / 2, 0, 0], p: [0, -.002, .002], s: [.98, 1, 1.1] }), hard('#11131c', { clearcoat: 0, roughness: .8 }));
    hd.add(m1, stripe, this.lens, strap); hd.children.forEach(c => { c.castShadow = true; c.position.y = .125; }); const hb = this.rig.get('head'); hb.add(hd); hd.quaternion.copy(hb.quaternion).invert();
    // pack
    const pk = new THREE.Mesh(new THREE.CapsuleGeometry(.1, .17, 6, 16), clothMat({ vertexColors: false, color: '#ffc53d' })); pk.scale.set(1.12, 1, .72); pk.position.set(0, .06, .155); pk.castShadow = true; const pk2 = new THREE.Mesh(new THREE.CapsuleGeometry(.055, .1, 4, 12), clothMat({ vertexColors: false, color: '#20243a' })); pk2.rotation.z = Math.PI / 2; pk2.position.set(0, -.03, .235); const cb = this.rig.get('chest'), ch = new THREE.Group(); ch.quaternion.copy(cb.quaternion).invert(); ch.add(pk, pk2); cb.add(ch);
    // skis: curved tip, sidecut, bindings
    const sg = new THREE.BoxGeometry(.09, .018, 1.76, 2, 1, 36), sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) { const z = sp.getZ(i) - .08, t = z / .88; let w = 1 + .28 * t * t; if (z < -.78) w *= Math.sqrt(clamp((z + .97) / .19)) * .98 + .02; sp.setX(i, sp.getX(i) * w); sp.setZ(i, z); sp.setY(i, sp.getY(i) + .012 + (z < -.55 ? ((z + .55) ** 2) * .85 : 0) + (z > .68 ? ((z - .68) ** 2) * .5 : 0)); } sg.computeVertexNormals(); tint(sg, '#12c4bd');
    { const c = sg.attributes.color, a = new THREE.Color('#ff3d63'), b = new THREE.Color('#fff3d6'); for (let i = 0; i < sp.count; i++) { const z = sp.getZ(i); if (z < -.42) c.setXYZ(i, a.r, a.g, a.b); else if (z > .5) c.setXYZ(i, b.r, b.g, b.b); } }
    const bind = tint(merge([xf(new THREE.BoxGeometry(.075, .035, .1), { p: [0, .04, -.16] }), xf(new THREE.BoxGeometry(.075, .06, .09), { p: [0, .05, .13] })]), '#23262f'), ski = merge([sg, bind]), sm = hard('#ffffff', { vertexColors: true, roughness: .35 }); this.skis = [0, 1].map(() => { const m = new THREE.Mesh(ski, sm); m.castShadow = true; this.tilt.add(m); return m; });
    const pg = merge([tint(xf(new THREE.CylinderGeometry(.0095, .007, 1.12, 8), { p: [0, -.5, 0] }), '#d9dee6'), tint(xf(new THREE.CylinderGeometry(.018, .016, .15, 10), { p: [0, .0, 0] }), '#14161f'), tint(xf(new THREE.CylinderGeometry(.05, .045, .012, 14), { p: [0, -.98, 0] }), '#ff3d63')]); this.poles = [0, 1].map(() => { const m = new THREE.Mesh(pg, hard('#ffffff', { vertexColors: true })); m.castShadow = true; this.tilt.add(m); return m; });
    // scarf: verlet cloth strip in world space
    this.SN = 13; this.sc = Array.from({ length: this.SN }, () => ({ p: V3(), q: V3() })); const sgx = this.sgeo = new THREE.BufferGeometry(), n = this.SN * 3; sgx.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const col = new Float32Array(n * 3), c1 = new THREE.Color('#ffb81f'), c2 = new THREE.Color('#ff2f6e'), idx = [];
    for (let i = 0; i < this.SN; i++) for (let j = 0; j < 3; j++) { const c = i % 4 < 2 ? c1 : c2; col.set([c.r, c.g, c.b], (i * 3 + j) * 3); if (i < this.SN - 1 && j < 2) { const a = i * 3 + j; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } } sgx.setAttribute('color', new THREE.BufferAttribute(col, 3)); sgx.setIndex(idx); this.scarf = new THREE.Mesh(sgx, patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide }))); this.scarf.frustumCulled = false; this.scarf.castShadow = true; scene.add(this.scarf);
    const wrap = new THREE.Mesh(xf(new THREE.TorusGeometry(.083, .034, 10, 24), { r: [Math.PI / 2 - .12, 0, 0], s: [1.08, 1, 1] }), clothMat({ vertexColors: false, color: '#ffb81f' })); wrap.position.set(0, .285, .0); wrap.castShadow = true; ch.add(wrap);
    this.t = 0; this.v = {}; for (const k of ['hipL', 'hipR', 'knee', 'foot', 'toe', 'sh', 'el', 'hand', 'fin', 'pel', 'che', 'nk', 'hint', 'f', 'u', 'r', 'tp', 'x']) this.v[k] = V3(); this.s = { lean: 0, crouch: .3, tuck: 0, air: 0, brake: 0, yaw: 0, flail: 0, steer: 0, wide: 0 }; this.mm = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.handW = V3();
  }
  // o: {lean, crouch 0..1, tuck, air, brake, twist, flail, steer, speed}
  pose(o, dt) {
    this.t += dt; const s = this.s, t = this.t; for (const k of ['tuck', 'duck', 'air', 'brake', 'flail', 'steer', 'twist', 'cheer']) s[k] = damp(s[k] || 0, o[k] || 0, k === 'flail' || k === 'duck' ? 14 : 8, dt); s.lean = o.lean; const cr = o.crouch, R = this.rig, v = this.v, L = s.lean, fl = s.flail;
    const hipY = lerp(lerp(.86, .54, clamp(cr * .8 + s.tuck * .4 - s.air * .05)), .4, s.duck), fwd = lerp(lerp(.55, 1.22, clamp(s.tuck * .9 + cr * .35)), 1.42, s.duck) + s.brake * -.18, ang = L * .52, N = (a, b) => noise2(t * a, b);
    v.pel.set(Math.sin(L) * -.02 + s.steer * .03, hipY, .1 + cr * .16 + s.tuck * .06 + s.brake * .1); const tw = (s.twist || 0); // torso faces down the hill while the skis turn
    v.f.set(Math.sin(tw), 0, -Math.cos(tw)); v.u.set(-Math.sin(ang), Math.cos(ang), 0).applyAxisAngle(V3(0, 1, 0), 0); const up = v.u, sf = Math.sin(fwd), cf = Math.cos(fwd);
    v.che.copy(v.pel).addScaledVector(up, cf * .34).addScaledVector(v.f, sf * .34); v.tp.copy(v.che).addScaledVector(up, Math.cos(fwd * .92) * .23).addScaledVector(v.f, Math.sin(fwd * .92) * .23); v.x.copy(v.f).negate();
    const mid = v.sh.lerpVectors(v.pel, v.che, .36); R.seg('pelvis', v.pel, mid, v.x); R.seg('spine', mid, v.che, v.x); R.seg('chest', v.che, v.tp, v.x);
    v.nk.copy(v.tp).addScaledVector(up, .025); const hp = lerp(.12, .42, s.tuck) - fl * .3 * N(3, 9); v.hint.copy(v.nk).addScaledVector(up, Math.cos(hp)).addScaledVector(v.f, Math.sin(hp)); R.seg('head', v.nk, v.hint, v.x);
    v.r.crossVectors(v.f, up).normalize(); const tl = Math.tan(clamp(L, -.95, .95));
    for (const [sd, n, i] of [[-1, 'L', 0], [1, 'R', 1]]) {
      const st = sd * lerp(.15, .21, clamp(Math.abs(L) * 1.2 + s.air * .3 + s.brake * .4)); const fy = Math.min(.4, st * tl + Math.abs(st * tl)); // inside ski rides up so both edges hold the slope
      v.foot.set(st + fl * .12 * N(4, i * 5), .135 + fy + s.air * (.12 + .05 * sd * Math.sin(t * 5)) + fl * .1 * Math.abs(N(5, i + 3)), .03 + sd * -L * .1); const yw = s.brake * sd * -.38 + fl * .5 * N(4, i * 7), ed = s.brake * sd * -.3;
      v.hipL.copy(v.pel).addScaledVector(v.r, sd * .098); v.hint.set(sd * .22 + L * .3, .15, -1); ik(v.hipL, v.foot, LTH, LSH, v.hint, v.knee); R.seg('th' + n, v.hipL, v.knee, v.hint.set(0, 0, 1)); R.seg('sh' + n, v.knee, v.foot, v.hint.set(0, 0, 1));
      v.toe.set(v.foot.x + Math.sin(yw) * .19, v.foot.y - .02 - s.air * .03, v.foot.z - Math.cos(yw) * .19); R.seg('ft' + n, v.foot, v.toe, v.hint.set(0, 1, 0)); const k = this.skis[i]; k.position.set(v.foot.x + Math.sin(yw) * .06, v.foot.y - .128, v.foot.z - .03); k.rotation.set(-s.air * .16 + fl * .2 * N(4, i), -yw, ed, 'YXZ');
      // arms: ready stance, tuck, balance in the air, flail
      v.sh.copy(v.tp).addScaledVector(v.r, sd * .195).addScaledVector(up, -.06); const h = v.hand, w = Math.sin(t * 7 + sd) * .015 * o.speed;
      h.copy(v.sh).addScaledVector(v.r, sd * lerp(.2, -.1, s.tuck) + sd * s.air * .22 + s.steer * .05).addScaledVector(up, lerp(-.3, -.2, s.tuck) + s.air * .28 + w + sd * -s.steer * .14).addScaledVector(v.f, lerp(.3, .4, s.tuck) - s.air * .12 - s.brake * .1);
      if (s.cheer > .01) h.addScaledVector(up, s.cheer * (.82 + .06 * Math.sin(t * 9 + sd))).addScaledVector(v.f, -s.cheer * .2).addScaledVector(v.r, sd * s.cheer * .06);
      if (fl > .01) h.addScaledVector(v.r, sd * .25 * fl).addScaledVector(up, fl * (.35 + .35 * N(3.5, i * 9 + 2))).addScaledVector(v.f, fl * .4 * N(3.1, i * 4 + 6)); v.hint.copy(v.r).multiplyScalar(sd * .8).addScaledVector(v.f, -.5).addScaledVector(up, -.45); ik(v.sh, h, LUA, LFA, v.hint, v.el); R.seg('ua' + n, v.sh, v.el, v.x); R.seg('fa' + n, v.el, h, v.x); v.fin.subVectors(h, v.el).normalize().multiplyScalar(.1).add(h); R.seg('hd' + n, h, v.fin, v.x);
      const po = this.poles[i]; po.position.lerpVectors(h, v.fin, .6); v.hint.copy(v.f).multiplyScalar(lerp(.75, 1.6, s.tuck) + s.air * .3).addScaledVector(up, lerp(.62, .12, s.tuck) - s.air * .2 + w * 3).addScaledVector(v.r, -sd * (.3 - s.tuck * .28) + fl * N(3, i + 8)).normalize(); po.quaternion.setFromUnitVectors(v.u.set(0, 1, 0), v.hint); v.u.set(-Math.sin(ang), Math.cos(ang), 0);
    }
  }
  place(pos, normal, yaw, lean, extra) { const v = this.v, f = v.f.set(Math.sin(yaw), 0, -Math.cos(yaw)); f.addScaledVector(normal, -f.dot(normal)).normalize(); v.r.crossVectors(f, normal); this.mm.makeBasis(v.r, normal, v.x.copy(f).negate()); this.group.quaternion.setFromRotationMatrix(this.mm); this.group.position.copy(pos); if (extra) { this.tilt.position.set(0, .9, 0); this.tilt.quaternion.copy(extra); this.tilt.position.sub(v.u.set(0, .9, 0).applyQuaternion(extra)); } else { this.tilt.position.set(0, -.18 * Math.abs(Math.sin(lean)), 0); this.tilt.rotation.set(0, 0, -lean); } this.group.updateMatrixWorld(true); }
  cloth(dt, vel, reset) {
    const cb = this.rig.get('chest'), a = this.v.x.set(.03, .26, .09); cb.localToWorld(a); const S = this.sc, L = .075, w = U.uWind.value, t = U.uTime.value; if (!reset && S[0].p.distanceToSquared(a) > 9) { const d = this.v.hint.subVectors(a, S[0].p); for (const s of S) { s.p.add(d); s.q.add(d); } } if (reset) S.forEach((s, i) => { s.p.copy(a); s.p.z += i * L; s.q.copy(s.p); }); const n = Math.max(1, Math.min(3, Math.ceil(dt / .012))), h = dt / n, sp = vel.length();
    for (let k = 0; k < n; k++) { S[0].p.lerp(a, 1 / (n - k)); for (let i = 1; i < S.length; i++) { const s = S[i], p = s.p, dx = (p.x - s.q.x) * .97, dy = (p.y - s.q.y) * .97, dz = (p.z - s.q.z) * .97; s.q.copy(p); const fr = 30 * h * h, fx = -vel.x + w.x * 9, fy = -vel.y, fz = -vel.z + w.z * 9, fl = 5.5 + sp * .32; const wob = noise2(t * fl - i * .55, 3.7) * (3 + sp * .55), wob2 = noise2(t * fl * .8 - i * .5, 9.1) * (2 + sp * .4); p.x += dx + (fx * .5 + wob) * fr; p.y += dy + (fy * .5 + wob2 - 4.2) * fr; p.z += dz + fz * .5 * fr; }
      for (let c = 0; c < 4; c++) for (let i = 1; i < S.length; i++) { const p = S[i - 1].p, q = S[i].p, dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz) || 1, e = (d - L) / d * (i === 1 ? 1 : .5); q.x -= dx * e; q.y -= dy * e; q.z -= dz * e; if (i > 1) { p.x += dx * e; p.y += dy * e; p.z += dz * e; } } }
    for (let i = 1; i < S.length; i++) { const p = S[i - 1].p, q = S[i].p, d = q.distanceTo(p), m = L * 1.12; if (d > m) q.sub(p).multiplyScalar(m / d).add(p); }
    const P = this.sgeo.attributes.position; for (let i = 0; i < S.length; i++) { const p = S[i].p, n2 = S[Math.min(i + 1, S.length - 1)].p, p2 = S[Math.max(i - 1, 0)].p; const tw = noise2(t * 3 - i * .3, 20) * 1.1; let wx = Math.cos(tw) * .3, wy = .95, wz = Math.sin(tw) * .4; const dx = n2.x - p2.x, dy = n2.y - p2.y, dz = n2.z - p2.z, dl = Math.hypot(dx, dy, dz) || 1, dd = (wx * dx + wy * dy + wz * dz) / dl; wx -= dx / dl * dd; wy -= dy / dl * dd; wz -= dz / dl * dd; const wl = .062 / (Math.hypot(wx, wy, wz) || 1); P.setXYZ(i * 3, p.x - wx * wl, p.y - wy * wl, p.z - wz * wl); P.setXYZ(i * 3 + 1, p.x, p.y, p.z); P.setXYZ(i * 3 + 2, p.x + wx * wl, p.y + wy * wl, p.z + wz * wl); } P.needsUpdate = true; this.sgeo.computeVertexNormals();
  }
}
