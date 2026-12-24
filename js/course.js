// Lays out one run: a reachable safe line, then poles, gates, trees, rocks, ramps, pickups and monster cues around it.
import { rng, clamp, lerp, smooth } from './core.js';
import { Track } from './terrain.js'; import { decorate } from './extras.js?v=4';

export function makeCourse(L, n) {
  const T = new Track(L, n + 1), r = rng(n * 7919 + 101), W = L.W, end = L.len, obs = [], line = [[0, 0], [45, 0]], trees = [], gates = [], cues = [], pick = [], kick = [], lamps = [], bars = [];
  const put = (type, s, d, o = {}) => { const x = T.cx(s) + d, z = -s; const e = { type, s, d, x, z, ...o }; obs.push(e); return e; };
  const safe = s => { for (let i = 1; i < line.length; i++) if (line[i][0] >= s) { const [a, b] = [line[i - 1], line[i]]; return lerp(b[1], a[1], (b[0] - s) / (b[0] - a[0])); } return line[line.length - 1][1]; };
  // spread monster cues evenly over the middle of the run, shuffled
  const mon = []; for (const [k, c] of Object.entries(L.mon)) if (k !== 'aval' && k !== 'king') for (let i = 0; i < c; i++) mon.push(k); for (let i = mon.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [mon[i], mon[j]] = [mon[j], mon[i]]; }
  if (n === 0) mon.splice(0, 9, 'lurk'); const m0 = n === 0 ? end * .62 : 190, m1 = end - 130; mon.forEach((k, i) => cues.push({ kind: k, s: m0 + (i + .5 + r.range(-.18, .18)) * (m1 - m0) / mon.length }));
  const quiet = s => cues.some(c => s > c.s - 24 && s < c.s + 22);
  // rows of obstacles
  let s = 75, g = 0, row = 0, col = 0, kicks = L.kick, sinceK = 0; const POLE = ['#ff2433', '#1a6dff'], maxShift = L.space / L.vmax * 6.6, lim = W - 3.2;
  while (s < end - 45) {
    const prog = s / end, sp = L.space * lerp(1.12, .88, prog) * r.range(.92, 1.1); row++; sinceK++;
    if (quiet(s)) { s += 12; continue; }
    if (bars.length < (L.bars || 0) && sinceK > 1 && prog > (bars.length + .75) / (L.bars + .6)) { // a low banner: duck. Wide enough to ski round on the first two runs, right across after that
      const hw = n < 2 ? 6.5 : W + .5, d = n < 2 ? clamp(g, -W + 7, W - 7) : 0; line.push([s, g]); bars.push({ s, d, hw }); for (const e of [-1, 1]) put('pole', s, d + e * hw, { r: .05, hgt: 1.75, col: '#ff2433' }); s += sp; continue; }
    let ng = clamp(g + r.sign() * r.range(.35, 1) * maxShift, -lim, lim); if (Math.abs(ng - g) < maxShift * .3) ng = clamp(g - Math.sign(g || 1) * maxShift * .8, -lim, lim); g = ng; const gap = L.gap * lerp(1.1, .92, prog), c = POLE[col++ % 2], q = r();
    if (kicks > 0 && sinceK > 3 && prog > .12 && r() < .4) { // ramp with a pole fence behind it: fly over, or take the gap round the side
      kicks--; sinceK = 0; g = clamp(g, -W + 6, W - 6); line.push([s, g]); const k = { s: s, len: 10, d: g, w: 4.3, H: 1.55 + n * .07 }; kick.push(k); const fly = L.vmax * 1.0; line.push([s + 12 + fly, g]); 
      for (let i = -2; i <= 2; i++) put('pole', s + 17 + L.vmax * .12, g + i * 1.5, { r: .05, hgt: 1.15, col: '#ff2433', short: 1 }); put('arrow', s - 1, g, { r: 0 }); s += 12 + fly + sp * .75; continue;
    }
    line.push([s, g]); const row1 = (s0, from, to, step) => { for (let d = from; d <= to; d += step * r.range(.85, 1.15)) if (Math.abs(d - g) > gap / 2) put('pole', s0 + r.range(-.3, .3), d, { r: .05, hgt: 1.8, col: c }); };
    if (q < .34) { gate(s, g, gap * .74); const dens = L.poles; for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) if (r() < dens) { const d = g + sd * (gap / 2 + 1.2 + i * 2.1); if (Math.abs(d) < W) put('pole', s + r.range(-2, 2), d, { r: .05, hgt: 1.8, col: c }); } }
    else if (q < .34 + .3 * L.poles) row1(s, -W + .6, W - .6, lerp(2.7, 1.9, L.poles));
    else if (q < .72 && L.inTrees && r() < L.inTrees) { for (let i = 0; i < 6; i++) { const d = r.range(-W, W), ss = s + r.range(-7, 7); if (Math.abs(d - lerp(g, safe(ss), .5)) > gap * .52 + .6) tree(ss, d, r.range(5, 9)); } }
    else if (q < .86 && L.rocks > 0 && r() < L.rocks + .3) { for (let i = 0; i < 5; i++) { const d = r.range(-W, W), ss = s + r.range(-6, 6), R = r.range(.6, 1.35); if (Math.abs(d - g) > gap * .5 + R) put('rock', ss, d, { r: R * .82, hgt: R * 1.05, R, rot: r() * 6 }); } if (r() < .45) { const sd = g > 0 ? -1 : 1, d = g + sd * (gap * .5 + 3.4); put('log', s + 3, d, { r: .3, hgt: .6, half: 3, rot: r.range(-.12, .12) }); } }
    else { const m = 5 + Math.floor(5 * L.poles); for (let i = 0; i < m; i++) { const ss = s + r.range(-8, 8), d = r.range(-W + .5, W - .5); if (Math.abs(d - g) > gap * .5 + Math.abs(ss - s) * .14) put('pole', ss, d, { r: .05, hgt: 1.8, col: POLE[i % 2] }); } }
    if (row % 9 === 5) pick.push({ s: s + sp * .5, d: clamp(g + r.sign() * r.range(1, 3), -W + 2, W - 2) });
    s += sp;
  }
  line.push([end, 0], [end + 200, 0]);
  function gate(s, d, w) { const a = put('gpole', s, d - w / 2, { r: .05, hgt: 2.1, col: '#ffc21c' }), b = put('gpole', s, d + w / 2, { r: .05, hgt: 2.1, col: '#ffc21c' }); gates.push({ s, d, w, a, b, done: 0 }); }
  function tree(s, d, h) { put('tree', s, d, { r: .32 + h * .018, hgt: h, H: h, rot: r() * 6.28, v: r() < .4 ? 1 : 0 }); }
  // forest on both banks, thinning with height; a corridor is left for the chairlift
  const lift = -(W + 12); for (let ss = -90; ss < end + 420; ss += 3.1 / L.trees * .8) for (const sd of [-1, 1]) for (let k = 0; k < 2; k++) { const e = 3 + Math.pow(r(), 1.35) * 88, d = sd * (W + e), z = ss + r.range(-3, 3); if (Math.abs(d - lift) < 4.5 || r() > .92 - e * .0055) continue; if (z > end - 6 && z < end + 60 && e < 16) continue; const x = T.cx(z) + d; const h = r.range(6, 13.5) * lerp(.72, 1.05, smooth(0, 20, e)); const o = { type: 'tree', s: z, d, x, z: -z, r: .32 + h * .018, hgt: h, H: h, rot: r() * 6.28, v: r() < .38 ? 1 : 0, bank: 1 }; e < 14 ? obs.push(o) : trees.push(o); }
  for (let ss = -20; ss < end + 60; ss += 7) for (const sd of [-1, 1]) if (r() < L.rocks * .5 + .06) { const R = r.range(.8, 3), d = sd * (W + r.range(5, 40)); if (Math.abs(d - lift) > 5) obs.push({ type: 'rock', s: ss, d, x: T.cx(ss) + d, z: -ss, r: R * .8, hgt: R, R, rot: r() * 6 }); }
  if (L.lamps) for (let ss = 12, i = 0; ss < end + 40; ss += 34, i++) { const d = (i % 2 ? 1 : -1) * (W + 1.4); lamps.push({ s: ss, d, x: T.cx(ss) + d, z: -ss }); obs.push({ type: 'lamp', s: ss, d, x: T.cx(ss) + d, z: -ss, r: .12, hgt: 6 }); }
  T.kickers = kick; for (const o of [...obs, ...trees, ...lamps]) o.y = T.h(o.x, o.z); for (const p of pick) { p.x = T.cx(p.s) + p.d; p.z = -p.s; p.y = T.h(p.x, p.z); }
  obs.sort((a, b) => a.s - b.s); return decorate({ T, L, n, obs, trees: [...trees, ...obs.filter(o => o.type === 'tree')].sort((a, b) => a.s - b.s), gates, cues, pick, kick, lamps, bars, safe, line, lift });
}
