// The skiers' heads: each skull is lofted from that person's own front and side outline, then their pictures are projected back on.
import { THREE, patch, merge } from './core.js';
import { OUTLINES } from './outlines.js';

const bell = x => Math.exp(-x * x), lerp = THREE.MathUtils.lerp, step = THREE.MathUtils.smoothstep;
// smooth curve through every ring, evenly spaced along its length so the crown and chin close neatly
function loft(rings, rows) {
  const u = [0]; for (let i = 1; i < rings.length; i++) u.push(u[i - 1] + Math.sqrt(rings[i].reduce((s, v, k) => s + (v - rings[i - 1][k]) ** 2 * (k > 1 ? .3 : 1), 0)));
  const slope = (i, k) => { const a = Math.max(0, i - 1), b = Math.min(rings.length - 1, i + 1); return (rings[b][k] - rings[a][k]) / (u[b] - u[a]); }, out = [];
  for (let r = 0, i = 0; r <= rows; r++) {
    const at = u[u.length - 1] * r / rows; while (i < rings.length - 2 && at > u[i + 1]) i++;
    const h = u[i + 1] - u[i], t = (at - u[i]) / h, a = t * t * (3 - 2 * t), b = t * (1 - t) * (1 - t) * h, c = -t * t * (1 - t) * h;
    out.push(rings[i].map((v, k) => v + (rings[i + 1][k] - v) * a + slope(i, k) * b + slope(i + 1, k) * c));
  }
  return out;
}
const along = (table, y) => { let i = 0; while (i < table.length - 2 && y > table[i + 1][0]) i++; const a = table[i], b = table[i + 1]; return lerp(a[1], b[1], step(y, a[0], b[0])); };

export function skierHead(name) {
  const O = OUTLINES[name], mm = O.mm, [ex, ey] = O.eye, root = new THREE.Group(), cols = 176, rows = 170;
  const V = (x, y, z) => new THREE.Vector3(-x * mm, (868 - y) * mm, -(z - 40) * mm);
  const map = new THREE.TextureLoader().load(`./heads/${name}.webp?v=9`); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const spread = [[ey - 60, 95], [ey, 40], [O.tip - 25, 50], [O.base, 66], [O.mouth - 35, 105], [O.mouth + 30, 118], [838, 120]];
  const relief = (x, y) => { const v = Math.abs(x), g = (cx, cy, w, h) => bell((v - cx) / w) * bell((y - cy) / h);
    return 9 * g(ex, ey - 62, 85, 26) - 27 * g(ex, ey, 58, 34) + 13 * g(ex, ey, 38, 21) + 30 * g(60, O.base - 18, 25, 23) + 20 * g(150, O.tip + 5, 70, 62) - 7 * g(124, O.mouth - 8, 20, 42); };
  const pos = [], uv = [], wrap = [], idx = [], rings = loft(O.rings, rows), first = O.cheeks[0][0];
  rings.forEach(([y, w, sil, back], j) => {
    w = Math.max(0, w); const front = y < first ? sil : Math.min(sil, along(O.cheeks, y)), nose = sil - front - relief(0, y), nw = along(spread, y);
    for (let i = 0; i <= cols; i++) {
      const a = (i / cols - .5) * Math.PI * 2, c = Math.cos(a), x = w * Math.sin(a);
      const z = back + (front - back) * .5 * (1 + c * (1 + .19 * (1 - c * c))) + (c > 0 ? (relief(x, y) * step(w, 60, 160) + (y < first ? 0 : nose * bell(x / nw))) * step(c, 0, .5) : 0);
      pos.push(...V(x, y, z).toArray()); const ty = 1 - (y + 30) / 960;
      uv.push((320 + x) / 2240, ty); const back2 = O.hair * step(c, -.05, .4) * (1 - step(y, ey - 20, ey + 90)); // the side hairline sits further back than the front one; bring them together
      wrap.push((1060 + z - back2) / 2240, (1920 - x) / 2240, c);
      if (i && j) { const n = j * (cols + 1) + i; idx.push(n - cols - 2, n, n - cols - 1, n - cols - 2, n - 1, n); }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('wrap', new THREE.Float32BufferAttribute(wrap, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  { const n = geo.attributes.normal, v = new THREE.Vector3(); // close the seam at the back of the skull
    for (let j = 0; j <= rows; j++) { const a = j * (cols + 1), b = a + cols; v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } }
  const skin = patch(new THREE.MeshStandardMaterial({ map, roughness: .84 }), {
    v: [['#include <common>', '#include <common>\nattribute vec3 wrap; varying vec3 vWrap;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvWrap=wrap;']],
    f: [['#include <common>', '#include <common>\nvarying vec3 vWrap;'], ['#include <map_fragment>', `
      vec3 face=texture2D(map,vMapUv).rgb, side=texture2D(map,vec2(vWrap.x,vMapUv.y)).rgb, rear=texture2D(map,vec2(vWrap.y,vMapUv.y)).rgb;
      float hy=(1.-vMapUv.y)*960.-30., up=1.-smoothstep(${ey - 40}.,${ey + 40}.,hy), jaw=smoothstep(560.,700.,hy); // where the two pictures meet: further back at the hairline, further forward on the jaw
      diffuseColor.rgb*=mix(mix(rear,side,smoothstep(-.82,-.42,vWrap.z)),face,smoothstep(.3-.08*up+.16*jaw,.64-.1*up+.14*jaw,vWrap.z));`]]
  });
  const add = (g, mat, shadow = true) => { const m = new THREE.Mesh(g, mat); m.castShadow = shadow; root.add(m); return m; };
  const plainMat = o => patch(new THREE.MeshPhysicalMaterial(o));
  add(geo, skin);
  { const g = new THREE.CylinderGeometry(.06, .078, .11, 32); g.translate(0, -.018, .03); add(g, plainMat({ color: O.neck, roughness: .85 })); }

  // ears: a dished shell coloured by the side picture, so it lines up exactly with the head
  const ears = [], [cz, cy, hz, hy, lean, ew] = O.ear;
  for (const sd of [-1, 1]) {
    const g = new THREE.SphereGeometry(1, 40, 30), p = g.attributes.position, t = g.attributes.uv;
    for (let k = 0; k < p.count; k++) {
      const ox = p.getX(k) * sd, oy = p.getY(k), oz = p.getZ(k), r = Math.hypot(oy, oz), dy = -oy * hy, z = cz + oz * hz * (1 - .2 * Math.max(0, -oy)) + dy * lean;
      const rim = ox > 0 ? 11 * bell((r - .84) / .16) - 15 * bell((r - .1) / .42) : 0;
      const v = V(sd * (ew + ox * 13 + rim - oz * 30), cy + dy, z); p.setXYZ(k, v.x, v.y, v.z); t.setXY(k, (1060 + z) / 2240, 1 - (cy + dy + 30) / 960);
    }
    g.computeVertexNormals(); ears.push(g);
  }
  add(merge(ears), patch(new THREE.MeshStandardMaterial({ map, roughness: .84, side: THREE.DoubleSide })));
  if (name === 'Rishi') wayfarers(add, plainMat, V, mm);
  if (name === 'Jaydeep') wire(add, plainMat, V, mm, ex, ey);
  return root;
}

function wire(add, plainMat, V, mm, ex, ey) {
  const parts = [], R = 84, tube = (pts, closed, n) => parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), closed), n, 5.6 * mm, 10, closed));
  const face = x => 424 - .0007 * x * x;
  for (const sd of [-1, 1]) {
    tube(Array.from({ length: 40 }, (_, i) => { const a = i / 40 * Math.PI * 2, x = sd * (ex + R * Math.cos(a)); return [x, ey + 10 + R * .95 * Math.sin(a), face(x)]; }), true, 90);
    tube([[sd * (ex + R - 2), ey - 6, face(ex + R)], [sd * 226, ey - 10, 380], [sd * 262, ey - 6, 330], [sd * 277, ey, 160], [sd * 276, ey + 6, 0], [sd * 268, ey + 24, -70], [sd * 262, ey + 70, -108]], false, 60);
  }
  tube([[-(ex - R + 1), ey + 2, 424], [-10, ey - 9, 430], [10, ey - 9, 430], [ex - R + 1, ey + 2, 424]], false, 16);
  add(merge(parts), plainMat({ color: '#dba552', metalness: .3, roughness: .3, clearcoat: .5 }));
}

function wayfarers(add, plainMat, V0, mm) {
  const V = (x, y, z) => V0(x * .97, y - 27, z);
  // glasses: thick black wayfarers
  const outline = (P, sd, cls) => {
    const o = new cls(), q = P.map(([x, y]) => new THREE.Vector2(-sd * x * mm, (868 - y + 19) * mm)), n = q.length, mid = (a, b) => a.clone().add(b).multiplyScalar(.5);
    const st = mid(q[n - 1], q[0]); o.moveTo(st.x, st.y); for (let i = 0; i < n; i++) { const e = mid(q[i], q[(i + 1) % n]); o.quadraticCurveTo(q[i].x, q[i].y, e.x, e.y); } return o;
  };
  const outer = [[20,366],[70,352],[150,343],[232,339],[280,340],[286,364],[277,410],[271,462],[256,514],[204,536],[140,536],[90,526],[58,484],[40,430],[24,404]];
  const inner = [[50,378],[92,368],[160,362],[226,361],[249,374],[252,420],[246,470],[230,506],[182,517],[124,514],[86,492],[66,446],[52,404]];
  const front = z => (x) => z - Math.pow(Math.abs(x) / 280, 2.2) * 46, bend = (g, z) => { const p = g.attributes.position; for (let k = 0; k < p.count; k++) {
    const x = p.getX(k) / mm, n = g.attributes.normal, nz = n.getZ(k); p.setZ(k, p.getZ(k) - (front(z)(x) - 40) * mm);
    const v = new THREE.Vector3(n.getX(k) - Math.sign(x) * .361 * Math.pow(Math.abs(x) / 280, 1.2) * nz, n.getY(k), nz).normalize(); n.setXYZ(k, v.x, v.y, v.z); // smooth curve, no facets
  } return g; };
  const FZ = 412, rims = [], glass = [], arms = [];
  for (const sd of [-1, 1]) {
    const sh = outline(outer, sd, THREE.Shape); sh.holes.push(outline(inner, sd, THREE.Path));
    rims.push(bend(new THREE.ExtrudeGeometry(sh, { depth: 15 * mm, bevelEnabled: true, bevelThickness: 5 * mm, bevelSize: 4.5 * mm, bevelSegments: 4, curveSegments: 14 }), FZ));
    glass.push(bend(new THREE.ShapeGeometry(outline(inner, sd, THREE.Shape), 14), FZ - 6));
    // arm: hinge, straight run, then the hook behind the ear
    const cv = new THREE.CatmullRomCurve3([[274,368,366],[281,368,340],[287,370,200],[288,373,40],[289,378,-70],[288,402,-140],[284,440,-186],[276,484,-212]].map(p => new THREE.Vector3(...p)));
    const path = cv.getPoints(48).map(p => p.toArray()), hh = path.map((_, i) => (20 - 5 * i / 48) * Math.sqrt(Math.min(1, (49 - i) / 7))), ap = [], ai = [], N = path.length, R = 12;
    path.forEach(([x, y, z], i) => { for (let k = 0; k < R; k++) { const a = k / R * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), f = v => Math.sign(v) * Math.pow(Math.abs(v), .5);
      const T = cv.getTangent(i / (path.length - 1)); const m = Math.hypot(T.y, T.z); ap.push(...V(sd * (x + f(ca) * 6.5), y - f(sa) * hh[i] * T.z / m, z + f(sa) * hh[i] * T.y / m).toArray());
      if (i < N - 1) { const p = i * R + k, q = i * R + (k + 1) % R; sd > 0 ? ai.push(p, p + R, q, q, p + R, q + R) : ai.push(p, q, p + R, q, q + R, p + R); } } });
    for (const [b, fl] of [[0, 1], [(N - 1) * R, -1]]) for (let k = 1; k < R - 1; k++) ai.push(b, b + k, b + k + 1);
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.Float32BufferAttribute(ap, 3)); ag.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ap.length / 3 * 2), 2)); ag.setIndex(ai); ag.computeVertexNormals(); arms.push(ag);
  }
  { // bridge
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-34, 384, 405], [-14, 374, 409], [0, 371, 410], [14, 374, 409], [34, 384, 405]].map(p => V(...p))), 20, 12.5 * mm, 12, false); rims.push(g);
  }
  const black = { color: '#0c0c0f', roughness: .46, clearcoat: .25, clearcoatRoughness: .35, side: THREE.DoubleSide };
  for (const g of [...rims, ...arms]) add(g, plainMat(black));
  for (const g of glass) add(g, new THREE.MeshPhysicalMaterial({ color: '#dfeaf2', transparent: true, opacity: .09, roughness: .05, depthWrite: false, side: THREE.DoubleSide }), false);
}
