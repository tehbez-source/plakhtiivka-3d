// The yellow bus of the village: a small high-floor bus on a lorry chassis with a wheelbase of 3.8 m, the commonest
// Ukrainian country bus of the 2000s. Overall size, wheelbase, track and seat plan are from the manual of the chassis,
// windows, doors and seams are measured on photos. No maker's badge, no real number.
// Local axes: x forwards, y up, z to the right-hand side; the origin is on the road between the axles.
import * as THREE from 'three';
import { Mesher, relief } from './mesher.js';
import { WINTER } from './snow.js';

export const AXLES = { front: 1.9, rear: -1.9, radius: 0.383 }; // tyres 215/75 R17.5
export const SEAT_EYE = [1.12, 2.16, 0.08]; // standing in the aisle behind the driver

const YELLOW = '#ffc010', SEAM = '#8d6206', BLACK = '#1d1f21', RUBBER = '#121416', ALU = '#c3c7c9', GLASS = '#20303a';
const WOOD = '#94704c', CEILING = '#c2a585', DASH = '#3d444b', CLOTH = '#2f4470', SHELL = '#1f2328', RAIL = '#e6b012', CURTAIN = '#74303c', FLOOR = '#6a6c6c';
const EAVE = 2.6, SALOON = 0.82, CAB = 1.0; // edge of the roof, floors
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = THREE.MathUtils.clamp;
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
const table = (rows) => (v) => { // straight lines between [argument, value] pairs
  let i = 1;
  while (i < rows.length - 1 && rows[i][0] < v) i++;
  const [a, b] = [rows[i - 1], rows[i]];
  return lerp(a[1], b[1], clamp((v - a[0]) / (b[0] - a[0]), 0, 1));
};

// ------------------------------------------------------------------ the shape of the body
const R = 0.1, BOW = 0.1, SAG = 0.03; // corner radius, how far the front and the back bulge
const width = table([[0.3, 1.112], [0.95, 1.13], [1.45, 1.13], [EAVE, 1.055]]);
const nose = table([[0.73, 3.13], [1.16, 3.13], [1.5, 3.07], [1.64, 3.015], [EAVE, 2.62]]);
const tail = table([[1.45, -3.93], [EAVE, -3.82]]);
const half = (x, y) => width(y) - 0.07 * clamp((x - 1.79) / 1.21, 0, 1); // the cab narrows towards the front
const xFront = (y) => nose(y) - BOW - R, xBack = (y) => tail(y) + SAG + R; // where the sides end
// A surface maps (a, y) to a point; `out` tells on which side of it the outside lies.
const side = (s) => ({ out: s, at: (x, y) => [x, y, s * half(x, y)] });
const RIGHT = side(1), LEFT = side(-1);
const FRONT = { out: -1, at: (u, y) => [nose(y) - BOW * u * u, y, u * (half(xFront(y), y) - R)] };
const REAR = { out: 1, at: (u, y) => [tail(y) + SAG * u * u, y, u * (half(-3, y) - R)] };
const corner = (fore, s) => ({ // a: 0 at the side .. 1 at the front or the back
  out: fore ? s : -s,
  at: (a, y) => {
    const t = a * Math.PI / 2, x = fore ? xFront(y) : xBack(y);
    return [x + (fore ? R : -R) * Math.sin(t), y, s * (half(x, y) - R + R * Math.cos(t))];
  },
});
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v, k = 1) => { const l = k / (Math.hypot(...v) || 1); return v.map((q) => q * l); };
const normal = ({ at, out }, a, y) => unit(cross(sub(at(a + 0.02, y), at(a - 0.02, y)), sub(at(a, y + 0.03), at(a, y - 0.03))), out);
const on = (surf, a, y, off) => { const p = surf.at(a, y), n = normal(surf, a, y); return p.map((q, i) => q + n[i] * off); };

// ------------------------------------------------------------------ tools
const smooth = (m, a, b, c, d, na, nb, nc, nd, col) => {
  if ([na, nb, nc, nd].every((n) => Math.hypot(...n) > 0.5)) m.round.push([m.p.length / 3, [...na, ...nb, ...nc, ...na, ...nc, ...nd]]);
  m.quad(a, b, c, d, col);
};
// A net of points shaded as one smooth surface; col is a colour or a function of row and column.
function loft(m, net, col, closed = false) {
  const rows = net.length, n = net[0].length, wrap = (j) => (closed ? (j + n) % n : clamp(j, 0, n - 1));
  const nrm = net.map((row, i) => row.map((_, j) => unit(cross(sub(net[Math.min(i + 1, rows - 1)][j], net[Math.max(i - 1, 0)][j]), sub(row[wrap(j + 1)], row[wrap(j - 1)])))));
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < (closed ? n : n - 1); j++) {
    const k = wrap(j + 1);
    smooth(m, net[i][j], net[i][k], net[i + 1][k], net[i + 1][j], nrm[i][j], nrm[i][k], nrm[i + 1][k], nrm[i + 1][j], typeof col === 'function' ? col(i, j) : col);
  }
}
const cap = (m, ring, col) => { // closes the end of a net
  const c = [0, 1, 2].map((d) => ring.reduce((t, p) => t + p[d], 0) / ring.length);
  for (let i = 0; i < ring.length; i++) m.tri(c, ring[i], ring[(i + 1) % ring.length], col);
};
// Outline with rounded corners in (a, y); long edges are divided, so that it follows a bent surface.
function rounded(pts, r, arc = 4, piece = 0.25) {
  const out = [], n = pts.length;
  const move = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [lerp(p[0], q[0], r / l), lerp(p[1], q[1], r / l)]; };
  const divide = (p, q) => { for (let k = 1, c = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / piece); k < c; k++) out.push([lerp(p[0], q[0], k / c), lerp(p[1], q[1], k / c)]); };
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = move(p, pts[(i + n - 1) % n]), b = move(p, pts[(i + 1) % n]);
    if (i) divide(out.at(-1), a);
    for (let k = 0; k <= arc; k++) { const t = k / arc, u = 1 - t; out.push([0, 1].map((d) => u * u * a[d] + 2 * u * t * p[d] + t * t * b[d])); }
  }
  divide(out.at(-1), out[0]);
  return out;
}
const rect = (a0, a1, y0, y1, r = 0.07, arc = 4) => rounded([[a0, y0], [a1, y0], [a1, y1], [a0, y1]], r, arc);
const sharp = (a0, a1, y0, y1) => rect(a0, a1, y0, y1, 0.003, 1);
const span = (poly) => [Math.min(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[0]))];
function cut(poly, a) { // the part of the line a = const inside a convex outline
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    if (a < Math.min(p[0], q[0]) - 1e-9 || a > Math.max(p[0], q[0]) + 1e-9) continue;
    const ys = Math.abs(p[0] - q[0]) < 1e-9 ? [p[1], q[1]] : [lerp(p[1], q[1], clamp((a - p[0]) / (q[0] - p[0]), 0, 1))];
    lo = Math.min(lo, ...ys); hi = Math.max(hi, ...ys);
  }
  return [lo, hi];
}
// The sheet of a surface between lo(a) and hi(a) with windows cut out, made of upright strips.
// bands: [upper y, colour] from below; stops: where strips must begin and end.
function sheet(m, surf, { stops, lo, hi, holes = [], bands, off = 0 }) {
  const from = Math.min(...stops), to = Math.max(...stops);
  const cuts = [...new Set([...stops, ...holes.flatMap((h) => h.map((p) => p[0]))].filter((a) => a >= from && a <= to))].sort((a, b) => a - b).filter((a, i, all) => !i || a - all[i - 1] > 1e-5);
  for (let i = 0; i < cuts.length - 1; i++) {
    const a0 = cuts[i], a1 = cuts[i + 1], mid = (a0 + a1) / 2;
    const gaps = holes.filter((h) => { const [p, q] = span(h); return mid > p && mid < q; });
    const e0 = [lo(a0 + 1e-6), ...gaps.flatMap((h) => cut(h, a0)), hi(a0 + 1e-6)], e1 = [lo(a1 - 1e-6), ...gaps.flatMap((h) => cut(h, a1)), hi(a1 - 1e-6)];
    for (let k = 0; k < e0.length; k += 2) {
      let floor = -Infinity;
      for (const [top, col] of bands) {
        const b0 = Math.max(e0[k], floor), b1 = Math.max(e1[k], floor), t0 = Math.max(b0, Math.min(e0[k + 1], top)), t1 = Math.max(b1, Math.min(e1[k + 1], top));
        floor = top;
        if (t0 - b0 < 1e-4 && t1 - b1 < 1e-4) continue;
        const c = [[a0, b0], [a1, b1], [a1, t1], [a0, t0]];
        smooth(m, ...c.map(([a, y]) => on(surf, a, y, off)), ...c.map(([a, y]) => normal(surf, a, y)), col);
      }
    }
  }
}
// What fills an outline: a pane, a lamp glass.
function fill(m, surf, poly, col, off, n = 1) {
  const [a, b] = span(poly);
  sheet(m, surf, { stops: [...steps(a, b, n), ...poly.map((p) => p[0])], lo: (x) => cut(poly, x)[0], hi: (x) => cut(poly, x)[1], bands: [[9, col]], off });
}
// A strip that runs round an outline: [inwards, off the surface] pairs give its section.
function rim(m, surf, poly, section, col) {
  const n = poly.length, c = [0, 1].map((d) => poly.reduce((s, p) => s + p[d], 0) / n);
  const inward = poly.map((o, i) => {
    const p = poly[(i + n - 1) % n], q = poly[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, v = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
    return v[0] * (c[0] - o[0]) + v[1] * (c[1] - o[1]) < 0 ? [-v[0], -v[1]] : v;
  });
  loft(m, section.map(([w, off]) => poly.map((p, i) => on(surf, p[0] + inward[i][0] * w, p[1] + inward[i][1] * w, off))), col, true);
}
const SEAL = [[-0.016, 0], [-0.01, 0.012], [0.012, 0.012], [0.024, -0.012]];
// A raised plate: lamps, flaps, handles.
const plate = (m, surf, poly, col, off, n = 1) => { fill(m, surf, poly, col, off, n); rim(m, surf, poly, [[0, 0], [0, off]], col); };
// A narrow band along a path on a surface: seams, mouldings, gutters.
function strip(m, surf, path, w, off, col) {
  for (let i = 0; i < path.length - 1; i++) {
    const p = path[i], q = path[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]), v = [-(q[1] - p[1]) / l * w / 2, (q[0] - p[0]) / l * w / 2], n = Math.ceil(l / 0.15);
    const e = (t, k) => on(surf, lerp(p[0], q[0], t) + v[0] * k, lerp(p[1], q[1], t) + v[1] * k, off);
    for (let j = 0; j < n; j++) m.quad(e(j / n, -1), e((j + 1) / n, -1), e((j + 1) / n, 1), e(j / n, 1), col);
  }
}
const tube = (m, path, r, col, n = 7) => { for (let i = 0; i < path.length - 1; i++) m.limb(path[i], path[i + 1], r, r, col, n); };
const slab = (m, x0, x1, y0, y1, z0, z1, col, top = col) => { // closed box
  m.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0, y0, y1, col, top);
  m.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
};
const box = (x, z, L, W, r) => rounded([[x - L / 2, z - W / 2], [x + L / 2, z - W / 2], [x + L / 2, z + W / 2], [x - L / 2, z + W / 2]], r, 3, 9); // seen from above

export function createBusModel() {
  // m: the outside; inner: the cabin, never under snow; glass: panes; lens: everything that shines at night
  const m = new Mesher(), inner = new Mesher(), glass = new Mesher(), lens = new Mesher();

  // ---------------------------------------------------------------- windows and doors, metres along the side
  const vent = (x0, x1) => Object.assign(rect(x0, x1, 1.6, 2.55), { vent: [x0, x1] });
  const right = [rect(-3.6, -3.25, 1.6, 2.55), rect(-3.17, -2.51, 1.6, 2.5), vent(-2.41, -0.99), rect(-0.92, 0.5, 1.6, 2.55), rect(1.41, 1.77, 1.6, 2.55),
    rounded([[1.83, 1.6], [2.74, 1.49], [2.37, 2.55], [1.83, 2.55]], 0.07)];
  const left = [rect(-3.6, -2.47, 1.6, 2.55), vent(-2.42, -0.91), vent(-0.86, 0.67), rect(0.72, 2.03, 1.6, 2.55), rounded([[2.13, 1.58], [2.79, 1.48], [2.62, 2.24], [2.13, 2.24]], 0.06)];
  const DOOR = [0.55, 1.37, 0.33, 2.48], LEAF = [0.655, 1.325, 0.4, 2.41], doorway = sharp(...DOOR), leafPane = rect(0.7, 1.28, 0.955, 2.32, 0.075);
  const ARCH = 0.46, HUB = 0.4; // radius of the wheel arches and the height of their centre
  const arch = (x) => Math.max(...[AXLES.front, AXLES.rear].map((c) => (Math.abs(x - c) < ARCH ? HUB + Math.sqrt(ARCH ** 2 - (x - c) ** 2) : 0)));
  const skirt = table([[-3.661, 0.9], [-3.66, 0.38], [-3.2, 0.31], [2.3, 0.33], [2.72, 0.42], [2.721, 0.7]]);
  const top = (x) => { // the ends of the sides lean in
    if (x >= xBack(EAVE) && x <= xFront(EAVE)) return EAVE;
    let a = 0.9, b = EAVE;
    for (let i = 0; i < 24; i++) { const y = (a + b) / 2; if (x > xBack(y) - 1e-9 && x < xFront(y) + 1e-9) a = y; else b = y; }
    return a;
  };
  const stops = [...steps(-3.8, xBack(EAVE), 3), ...steps(xFront(EAVE), 2.93, 14), 1.79, -3.661, -3.66, -3.2, 2.3, 2.72, 2.721,
    ...[AXLES.front, AXLES.rear].flatMap((c) => steps(0, Math.PI, 16).map((t) => c + Math.cos(t) * ARCH))];

  // ---------------------------------------------------------------- sides
  for (const [surf, s, holes] of [[RIGHT, 1, [...right, doorway]], [LEFT, -1, left]]) {
    sheet(m, surf, { stops, lo: (x) => Math.max(skirt(x), arch(x)), hi: top, holes, bands: [[0.95, YELLOW], [1.45, YELLOW], [9, YELLOW]] });
    sheet(inner, surf, { stops: stops.filter((x) => x > -3.79 && x < 2.9), lo: (x) => Math.max(0.8, arch(x)), hi: top, holes, bands: [[1.45, WOOD], [1.55, WOOD], [9, YELLOW]], off: -0.05 });
    for (const w of holes) {
      if (w === doorway) continue;
      rim(m, surf, w, SEAL, RUBBER);
      rim(inner, surf, w, [[0.02, -0.012], [0.004, -0.05], [-0.02, -0.052]], RUBBER);
      fill(glass, surf, w, GLASS, -0.006, 3);
      if (!w.vent) continue;
      const [a, b] = w.vent, mid = (a + b) / 2; // sliding panes along the top in an aluminium frame
      for (const [mesh, k] of [[m, 1], [inner, -3]]) {
        strip(mesh, surf, [[a + 0.03, 2.28], [b - 0.03, 2.28]], 0.026, 0.006 * k, ALU);
        strip(mesh, surf, [[mid, 2.28], [mid, 2.52]], 0.024, 0.007 * k, ALU);
        strip(mesh, surf, [[a + 0.035, 2.28], [a + 0.035, 2.47], [a + 0.08, 2.515], [b - 0.08, 2.515], [b - 0.035, 2.47], [b - 0.035, 2.28]], 0.018, 0.005 * k, ALU);
      }
    }
    // moulding, gutter, the bright strip down the pillar beside the windscreen
    for (const [a, b] of s > 0 ? [[-3.66, 0.54], [1.38, 2.74]] : [[-3.66, 2.74]]) strip(m, surf, [[a, 0.955], [b, 0.955]], 0.022, 0.009, BLACK);
    strip(m, surf, [[-3.66, 2.592], [2.39, 2.592]], 0.024, 0.012, ALU);
    strip(m, surf, steps(2.592, 1.42, 6).map((y) => [xFront(y) - 0.035, y]), 0.022, 0.01, ALU);
    // arches: a black flare outside, a dark liner that closes the wheel house
    for (const c of [AXLES.front, AXLES.rear]) {
      const arc = steps(-0.16, Math.PI + 0.16, 20).map((t) => [Math.cos(t), Math.sin(t)]), ring = (r, off) => arc.map(([p, q]) => on(surf, c + p * r, HUB + q * r, off));
      loft(m, [[ARCH - 0.012, -0.03], [ARCH - 0.008, 0.022], [ARCH + 0.035, 0.026], [ARCH + 0.052, 0]].map(([r, off]) => ring(r, off)), RUBBER);
      const deep = arc.map(([p, q]) => [c + p * ARCH, HUB + q * ARCH, s * 0.44]);
      loft(m, [ring(ARCH, 0), deep], '#17191b');
      for (let i = 0; i < arc.length - 1; i++) m.tri([c, 0.33, s * 0.44], deep[i], deep[i + 1], '#141618');
      slab(m, c - 0.49, c - 0.475, 0.15, 0.55, s > 0 ? 0.66 : -1.02, s > 0 ? 1.02 : -0.66, RUBBER); // mud flap
    }
    fill(inner, surf, rounded([[1.62, CAB], [2.88, CAB], [2.88, 1.45], [1.62, 1.57]], 0.003, 1), '#2b3034', -0.062, 4); // dark lining of the cab
    fill(m, surf, sharp(2.74, 2.93, 0.8, 1.16), BLACK, 0.005); // the black band of the front reaches round to the side
    // reflectors along the skirt and the repeater of the indicator
    for (const x of [-3.32, -0.33, 2.52]) plate(lens, surf, rect(x - 0.06, x + 0.06, 0.6, 0.65, 0.008), '#e06a10', 0.012);
    plate(m, surf, rect(1.51, 1.65, 1.08, 1.15, 0.012), RUBBER, 0.01);
    plate(lens, surf, rect(1.525, 1.635, 1.09, 1.14, 0.012), '#ea6d12', 0.03);
    strip(m, surf, [[-3.655, 2.28], [-3.655, 2.5]], 0.03, 0.006, RUBBER); // outlet of the stale air
  }
  const seam = (surf, ...path) => strip(m, surf, path, 0.009, 0.004, SEAM);
  for (const [surf, xs] of [[RIGHT, [-3.655, -0.945, 0.5]], [LEFT, [-3.655, -0.93, 0.65]]]) for (const x of xs) seam(surf, [x, x < -3 ? 0.38 : 0.32], [x, 0.945]);
  // emergency door at the back of the right side
  seam(RIGHT, [-3.215, 0.55], [-3.215, 2.545], [-2.465, 2.545], [-2.465, 0.55]);
  strip(m, RIGHT, [[-3.215, 0.55], [-2.465, 0.55]], 0.02, 0.008, ALU);
  plate(m, RIGHT, rect(-3.18, -3.0, 1.385, 1.415, 0.01), BLACK, 0.035);
  for (const y of [1.2, 2.1]) plate(m, RIGHT, rect(-2.48, -2.45, y, y + 0.09, 0.006), YELLOW, 0.02);
  plate(m, RIGHT, rect(0.4, 0.48, 1.11, 1.19, 0.008), BLACK, 0.012); // button of the passenger door
  // the driver's door, the flap of the fuel tank, the flaps of the battery and the tools
  seam(LEFT, [2.075, 0.86], [2.075, 2.29]);
  seam(LEFT, [2.86, 1.42], [2.86, 0.6], [2.41, 0.6]);
  strip(m, LEFT, [[2.06, 2.305], [xFront(2.3) - 0.04, 2.305]], 0.02, 0.011, ALU);
  plate(m, LEFT, rect(2.13, 2.3, 1.35, 1.39, 0.012), BLACK, 0.03);
  for (const y of [0.66, 1.3]) plate(m, LEFT, rect(2.85, 2.885, y, y + 0.1, 0.006), YELLOW, 0.022);
  seam(LEFT, [0.31, 0.7], [0.52, 0.7], [0.52, 0.87], [0.31, 0.87], [0.31, 0.7]);
  plate(m, LEFT, rect(0.33, 0.36, 0.77, 0.8, 0.006), BLACK, 0.012);
  for (const [a, b] of [[0.72, 1.3], [-1.35, -1.0]]) strip(m, LEFT, [[a, 0.925], [b, 0.925]], 0.022, 0.012, ALU);
  for (const x of [1.03, -0.14, -1.18]) plate(m, LEFT, rect(x - 0.03, x + 0.03, 0.4, 0.43, 0.006), BLACK, 0.012);

  // passenger door: one leaf in a wide black surround, a tall window with a slanting rail behind it
  const flat = ([a, b, y0, y1]) => ({ stops: [a, 1, b], lo: () => y0, hi: () => y1 });
  for (const [mesh, k] of [[m, 0], [inner, -0.022]]) {
    sheet(mesh, RIGHT, { ...flat(DOOR), holes: [sharp(...LEAF)], bands: [[1.45, RUBBER], [9, RUBBER]], off: -0.022 + k });
    sheet(mesh, RIGHT, { ...flat(LEAF), holes: [leafPane], bands: [[1.45, YELLOW], [9, YELLOW]], off: -0.012 + k });
  }
  rim(m, RIGHT, leafPane, SEAL.map(([w, off]) => [w, off - 0.01]), RUBBER);
  rim(m, RIGHT, doorway, [[0, 0], [0, -0.05]], RUBBER);
  fill(glass, RIGHT, leafPane, GLASS, -0.018);
  strip(m, RIGHT, [[DOOR[0], 0.345], [DOOR[1], 0.345]], 0.03, 0.006, ALU);
  tube(inner, [on(RIGHT, 0.73, 1.02, -0.07), on(RIGHT, 1.25, 1.62, -0.07)], 0.016, RAIL);

  // ---------------------------------------------------------------- front and back
  const us = steps(-1, 1, 14), screen = rect(-0.985, 0.985, 1.66, 2.575, 0.075), rearPane = rect(-0.88, 0.88, 1.72, 2.555, 0.1);
  sheet(m, FRONT, { stops: us, lo: () => 0.7, hi: () => EAVE, holes: [screen], bands: [[0.8, YELLOW], [1.16, BLACK], [1.3, YELLOW], [1.5, YELLOW], [1.645, BLACK], [9, YELLOW]] });
  sheet(m, REAR, { stops: us, lo: () => 0.7, hi: () => EAVE, holes: [rearPane], bands: [[1.45, YELLOW], [9, YELLOW]] });
  sheet(inner, REAR, { stops: us, lo: () => 0.8, hi: () => EAVE, holes: [rearPane], bands: [[1.45, WOOD], [1.66, WOOD], [9, YELLOW]], off: -0.05 });
  sheet(inner, FRONT, { stops: us, lo: () => CAB, hi: () => EAVE, holes: [screen], bands: [[1.645, SHELL], [9, SHELL]], off: -0.04 });
  for (const s of [-1, 1]) {
    const turn = steps(0, 1, 5), hi = () => EAVE;
    sheet(m, corner(true, s), { stops: turn, lo: () => 0.7, hi, bands: [[0.8, YELLOW], [1.16, BLACK], [1.5, YELLOW], [1.64, YELLOW], [9, YELLOW]] });
    sheet(m, corner(false, s), { stops: turn, lo: () => 0.7, hi, bands: [[1.45, YELLOW], [9, YELLOW]] });
    sheet(inner, corner(true, s), { stops: [0, 0.5, 1], lo: () => CAB, hi, bands: [[1.5, SHELL], [1.64, SHELL], [9, SHELL]], off: -0.045 });
    sheet(inner, corner(false, s), { stops: [0, 0.5, 1], lo: () => 0.8, hi, bands: [[1.55, WOOD], [9, YELLOW]], off: -0.05 });
  }
  for (const [surf, w] of [[FRONT, screen], [REAR, rearPane]]) {
    rim(m, surf, w, [[-0.016, 0], [-0.008, 0.014], [0.025, 0.014], [0.04, -0.01]], RUBBER);
    rim(inner, surf, w, [[0.03, -0.012], [0.006, -0.042], [-0.02, -0.052]], RUBBER);
    fill(glass, surf, w, GLASS, -0.005, 14);
  }
  // seams of the bonnet, the grating under the windscreen
  for (const s of [-1, 1]) strip(m, FRONT, [[s * 0.985, 1.17], [s * 0.985, 1.5]], 0.008, 0.003, SEAM);
  for (const [a, b] of [[-0.8, -0.52], [-0.14, 0.14], [0.52, 0.8]]) for (let i = 0; i < 3; i++) strip(m, FRONT, [[a, 1.555 + i * 0.022], [b, 1.555 + i * 0.022]], 0.008, 0.008, '#4a4e51');
  for (const u of [-0.34, 0.34]) plate(m, FRONT, rect(u - 0.1, u + 0.1, 1.565, 1.592, 0.008), YELLOW, 0.006);
  // grille
  plate(m, FRONT, rect(-0.66, 0.66, 0.825, 1.03, 0.012), '#303437', 0.012, 14);
  for (let i = 0; i < 5; i++) for (const [a, b] of [[-0.62, -0.32], [-0.3, -0.01], [0.01, 0.3], [0.32, 0.62]]) strip(m, FRONT, [[a, 0.847 + i * 0.04], [b, 0.847 + i * 0.04]], 0.021, 0.016, '#08090a');
  strip(m, FRONT, [[-0.99, 1.085], [0.99, 1.085]], 0.006, 0.004, '#3a3e41');
  for (const s of [-1, 1]) { // headlamps with a fluted glass, indicators round the corners
    const [a, b] = s > 0 ? [0.71, 0.965] : [-0.965, -0.71];
    plate(m, FRONT, rect(a - 0.012, b + 0.012, 0.838, 1.022, 0.02), '#0e0f10', 0.01, 3);
    plate(m, FRONT, rect(a, b, 0.85, 1.01, 0.018), '#9aa3a7', 0.016, 3);
    for (let i = 0; i < 9; i++) fill(lens, FRONT, sharp(lerp(a + 0.012, b - 0.012, i / 9), lerp(a + 0.012, b - 0.012, (i + 0.86) / 9), 0.862, 0.998), i % 2 ? '#eef3f4' : '#d5dee1', 0.021);
    plate(lens, corner(true, s), rect(0.02, 0.93, 0.85, 1.01, 0.02), '#ee6a10', 0.02, 5);
  }
  // bumpers: a section of [y, off the body] pairs led round three sides
  const around = (fore, from) => [1, -1].flatMap((s) => {
    const run = [...steps(from, fore ? 2.93 : -3.8, 2).map((x) => [side(s), x]), ...steps(0, 1, 5).slice(1).map((a) => [corner(fore, s), a])];
    return s > 0 ? [...run, ...us.slice(1, -1).reverse().map((u) => [fore ? FRONT : REAR, u])] : run.reverse();
  });
  const bar = (path, section) => loft(m, section.map(([y, off]) => path.map(([surf, a]) => { const p = on(surf, a, 0.9, off); p[1] = y; return p; })), YELLOW);
  bar(around(true, 2.722), [[0.42, -0.08], [0.425, 0.01], [0.445, 0.036], [0.49, 0.045], [0.505, 0.024], [0.66, 0.024], [0.68, 0.04], [0.715, 0.04], [0.735, 0.02], [0.737, -0.02]]);
  bar(around(false, -3.662), [[0.375, -0.08], [0.38, 0.01], [0.4, 0.038], [0.47, 0.045], [0.49, 0.022], [0.655, 0.022], [0.675, 0.045], [0.715, 0.045], [0.73, 0.03], [0.732, -0.03]]);
  for (const s of [-1, 1]) { // the back bumper rises beside the tailgate
    bar([...steps(-3.662, -3.8, 2).map((x) => [side(s), x]), ...steps(0, 1, 5).slice(1).map((a) => [corner(false, s), a]), [REAR, s * 0.94], [REAR, s * 0.9]],
      [[0.7, 0.045], [0.8, 0.04], [0.9, 0.035], [0.925, 0.02], [0.93, -0.02]]);
    m.quad(on(REAR, s * 0.9, 0.7, 0.045), on(REAR, s * 0.9, 0.92, 0.025), on(REAR, s * 0.9, 0.92, -0.02), on(REAR, s * 0.9, 0.7, -0.02), SEAM);
    seam(REAR, [s * 0.885, 0.74], [s * 0.885, 1.62]);
    // tail lamps: indicator, brake, reversing
    const [a, b] = s > 0 ? [0.905, 0.995] : [-0.995, -0.905];
    plate(m, REAR, rect(a - 0.01, b + 0.01, 1.06, 1.49, 0.012), RUBBER, 0.02, 2);
    for (const [mesh, y0, y1, col] of [[lens, 1.37, 1.475, '#e8680f'], [lens, 1.17, 1.362, '#b81a12'], [m, 1.075, 1.162, '#cfd4d3']]) plate(mesh, REAR, rect(a, b, y0, y1, 0.008), col, 0.045, 2);
    plate(lens, REAR, rect(s * 0.86 - 0.05, s * 0.86 + 0.05, 0.54, 0.62, 0.01), '#a3160f', 0.045);
    plate(lens, REAR, rect(s * 0.68 - 0.045, s * 0.68 + 0.045, 0.56, 0.605, 0.008), '#a3160f', 0.035);
    // openings of the front bumper with the fog lamps
    plate(m, FRONT, rect(s * 0.86 - 0.09, s * 0.86 + 0.09, 0.515, 0.645, 0.012), '#0b0c0d', 0.028, 2);
    plate(lens, FRONT, rect(s * 0.86 - 0.07, s * 0.86 + 0.07, 0.535, 0.625, 0.012), '#aeb6b9', 0.034, 2);
    // marker lamps on the corners of the roof
    slab(lens, 2.4, 2.5, 2.76, 2.815, s * 0.86 - 0.035, s * 0.86 + 0.035, '#d9dedf');
    slab(lens, -3.72, -3.62, 2.765, 2.82, s * 0.9 - 0.03, s * 0.9 + 0.03, '#b81a12');
  }
  strip(m, REAR, [[-0.885, 0.74], [0.885, 0.74]], 0.014, 0.004, RUBBER);
  for (const [surf, y, k] of [[FRONT, 0.52, 1], [REAR, 0.515, -1]]) { // number plates without a number
    plate(m, surf, rect(-0.31, 0.31, y - 0.015, y + 0.135, 0.01), YELLOW, 0.034, 4);
    plate(m, surf, rect(-0.27, 0.27, y, y + 0.112, 0.01), '#eceeea', 0.042, 4);
    fill(m, surf, sharp(k * 0.2515 - 0.0165, k * 0.2515 + 0.0165, y + 0.004, y + 0.108), '#2a5fae', 0.0435);
  }
  for (const z of [-0.12, 0.12]) slab(m, -3.985, -3.95, 0.66, 0.69, z - 0.04, z + 0.04, BLACK); // lamps of the plate
  slab(m, -3.955, -3.94, 0.84, 0.87, -0.1, 0.1, BLACK); // handle of the tailgate

  // wipers: both lie to the right-hand side
  for (const [u, d, y] of [[0.18, 0.62, 1.79], [-0.93, 0.7, 1.78]]) {
    const foot = on(FRONT, u, 1.6, 0.02);
    m.limb(on(FRONT, u, 1.6, 0), foot, 0.022, 0.018, RUBBER, 8);
    tube(m, [foot, on(FRONT, u + 0.07, 1.68, 0.055), on(FRONT, u + d * 0.72, y, 0.045)], 0.009, RUBBER, 5);
    tube(m, [on(FRONT, u + d * 0.3, y - 0.045, 0.026), on(FRONT, u + d * 0.72, y, 0.032), on(FRONT, u + d * 1.12, y + 0.03, 0.026)], 0.0085, RUBBER, 5);
  }
  // mirrors on long arms that begin and end on the pillar: [s, height, middle, arm]
  for (const [s, y, z, arm] of [[1, 2.03, 1.24, [2.5, [2.72, 2.42, 1.17], [2.78, 2.3, 1.25], [2.78, 1.8, 1.25], [2.74, 1.66, 1.2], 1.6]], [-1, 1.92, 1.22, [2.27, [2.86, 2.2, 1.2], [2.88, 2.1, 1.22], [2.88, 1.75, 1.22], [2.86, 1.55, 1.16], 1.46]]]) {
    tube(m, arm.map((p) => (p.length ? [p[0], p[1], s * p[2]] : on(side(s), xFront(p) - 0.05, p, 0.01))), 0.012, RUBBER, 6);
    const face = (dx, w, h) => rounded([[-w, -h], [w, -h], [w, h], [-w, h]], 0.045, 3, 9).map(([p, q]) => [arm[2][0] - 0.02 + dx - s * p * 0.08, y + q, s * z + p]);
    loft(m, [face(0.045, 0.05, 0.12), face(0.03, 0.085, 0.19), face(-0.015, 0.1, 0.215), face(-0.04, 0.1, 0.215)], RUBBER, true);
    cap(m, face(0.045, 0.05, 0.12), RUBBER); cap(m, face(-0.04, 0.1, 0.215), RUBBER); cap(m, face(-0.043, 0.088, 0.2), '#a9b9c2');
  }

  // ---------------------------------------------------------------- roof and what lies under the floor
  const eave = [1, -1].flatMap((s) => [
    ...steps(s > 0 ? xFront(EAVE) : xBack(EAVE), s > 0 ? xBack(EAVE) : xFront(EAVE), 8).map((x) => side(s).at(x, EAVE)),
    ...steps(0, 1, 5).slice(1).map((a) => corner(s < 0, s).at(a, EAVE)),
    ...steps(s, -s, 8).slice(1, -1).map((u) => (s > 0 ? REAR : FRONT).at(u, EAVE)),
    ...steps(1, 0, 5).slice(0, -1).map((a) => corner(s < 0, -s).at(a, EAVE)),
  ]);
  loft(m, [[EAVE, 0], [2.65, 0.004], [2.7, 0.02], [2.74, 0.05], [2.77, 0.095], [2.792, 0.17], [2.81, 0.36], [2.82, 0.7], [2.824, 1.055]]
    .map(([y, d]) => eave.map(([x, , z]) => [-0.6 + (x + 0.6) * (1 - d / 3.22), y, z * (1 - d / 1.055)])), YELLOW, true);
  const lid = (y, L, W) => box(-0.3, 0, L, W, 0.08).map(([x, z]) => [x, y, z]);
  loft(m, [lid(2.8, 0.78, 0.64), lid(2.845, 0.8, 0.66), lid(2.87, 0.76, 0.62), lid(2.88, 0.6, 0.46)], '#2c2f31', true); // hatch
  cap(m, lid(2.88, 0.6, 0.46), '#2c2f31');
  const DARK = '#1a1c1e', IRON = '#24272a';
  slab(m, -3.85, 2.95, 0.55, 0.57, -0.46, 0.46, DARK);
  for (const s of [-1, 1]) {
    for (const [a, b] of [[-3.85, -2.35], [-1.45, s > 0 ? 0.52 : 1.45], [2.35, 2.95]]) { const w = a > 2 ? 0.95 : 1.09; slab(m, a, b, 0.55, 0.57, s > 0 ? 0.44 : -w, s > 0 ? w : -0.44, DARK); }
    slab(m, -3.7, 2.95, 0.42, 0.55, s * 0.38 - 0.03, s * 0.38 + 0.03, IRON);
    for (const c of [AXLES.front, AXLES.rear]) for (let i = 0; i < 2; i++) slab(m, c - 0.55 + i * 0.12, c + 0.55 - i * 0.12, 0.44 - i * 0.03, 0.465 - i * 0.03, s * 0.47 - 0.03, s * 0.47 + 0.03, IRON); // springs
  }
  for (const c of [AXLES.front, AXLES.rear]) m.limb([c, 0.383, -0.78], [c, 0.383, 0.78], 0.05, 0.05, IRON, 8);
  m.ball(AXLES.rear, 0.383, 0, 0.17, 0.16, IRON, 12);
  m.limb([-1.75, 0.4, 0], [1.2, 0.5, 0], 0.04, 0.04, IRON, 8);
  slab(m, 1.3, 2.7, 0.36, 0.55, -0.25, 0.25, IRON); // engine
  slab(m, -0.25, 0.6, 0.35, 0.55, -1, -0.52, IRON); // fuel tank
  tube(m, [[1.6, 0.45, 0.32], [-1.3, 0.45, 0.32], [-1.6, 0.6, 0.3], [-2.2, 0.6, 0.3], [-2.5, 0.42, -0.5], [-3.86, 0.35, -0.62]], 0.035, '#4a4541', 8); // exhaust
  m.limb([0.2, 0.45, 0.32], [-0.7, 0.45, 0.32], 0.1, 0.1, '#3f3b38', 10);

  // ---------------------------------------------------------------- cabin: floor, steps, ceiling
  slab(inner, -3.88, 0.58, 0.76, SALOON, -1.08, 1.08, SHELL, FLOOR);
  slab(inner, 0.58, 1.36, 0.76, SALOON, -1.08, 0.5, SHELL, FLOOR);
  slab(inner, 1.36, 1.6, 0.76, SALOON, -1.08, 1.08, SHELL, FLOOR);
  slab(inner, 1.6, 2.96, 0.94, CAB, -1.04, 1.04, SHELL, '#2c3033');
  slab(inner, 1.585, 1.605, 0.8, CAB, -1.08, 1.08, WOOD);
  slab(inner, 0.57, 1.37, 0.34, 0.36, 0.5, 1.09, SHELL, '#55585a');
  slab(inner, 0.57, 1.37, 0.36, 0.59, 0.5, 0.79, '#7d8183', '#55585a');
  slab(inner, 0.57, 1.37, 0.59, 0.8, 0.49, 0.505, '#7d8183');
  for (const x of [0.565, 1.375]) slab(inner, x - 0.008, x + 0.008, 0.34, 0.8, 0.5, 1.08, SHELL);
  for (const [y, z] of [[SALOON, 0.485], [0.592, 0.775]]) slab(inner, 0.58, 1.36, y, y + 0.006, z - 0.02, z + 0.02, RAIL);
  for (const s of [-1, 1]) slab(inner, -2.38, -1.42, SALOON, 0.9, s > 0 ? 0.44 : -1.08, s > 0 ? 1.08 : -0.44, SHELL, FLOOR); // over the back wheels
  const vault = [[-1.02, 2.55], [-0.98, 2.6], [-0.8, 2.7], [-0.4, 2.735], [0, 2.745], [0.4, 2.735], [0.8, 2.7], [0.98, 2.6], [1.02, 2.55]];
  loft(inner, steps(-3.74, 2.4, 9).map((x) => vault.map(([z, y]) => [x, y, z])), (i, j) => (j < 2 || j > 5 ? WOOD : CEILING));
  for (const x of steps(-3.1, 1.8, 7)) slab(inner, x - 0.012, x + 0.012, 2.725, 2.74, -0.5, 0.5, ALU);
  for (const s of [-1, 1]) {
    strip(inner, side(s), [[-3.72, 2.575], [2.4, 2.575]], 0.03, -0.06, ALU);
    for (const x of [-3.2, -2.0, -0.75, 0.5]) for (const [mesh, w, t0, t1, d, col] of [[inner, 0.14, 0.05, 0.95, 0.012, '#d7d9d8'], [lens, 0.12, 0.2, 0.8, 0.03, '#fff3d6']]) { // lamps along the cove
      const p = (dx, t) => [x + dx * w, lerp(2.605, 2.695, t), s * (lerp(0.965, 0.81, t) - d)];
      mesh.quad(p(-1, t0), p(1, t0), p(1, t1), p(-1, t1), col);
    }
  }
  for (const [d, y, col] of [[0, 2.728, SHELL], [0.07, 2.724, '#d6e2e8']]) inner.quad([-0.7 + d, y, -0.33 + d], [0.1 - d, y, -0.33 + d], [0.1 - d, y, 0.33 - d], [-0.7 + d, y, 0.33 - d], col); // the hatch lets light through
  slab(inner, -0.34, -0.26, 2.7, 2.722, -0.26, 0.26, SHELL);

  // ---------------------------------------------------------------- seats: two by two on the left, single ones on the right
  const seat = (x, z, floor, w = 0.42, head = false) => {
    const ring = (y, d) => box(x, z, 0.42 - d, w - d, 0.07 * (1 - d / 0.42)).map(([p, q]) => [p, floor + y, q]), lean = (h) => x - 0.2 - h * 0.2;
    loft(inner, [ring(0.33, 0.05), ring(0.35, 0), ring(0.42, 0), ring(0.45, 0.04), ring(0.458, 0.18)], (i) => (i < 1 ? SHELL : CLOTH), true);
    cap(inner, ring(0.458, 0.18), CLOTH);
    const tall = head ? 0.68 : 0.6;
    loft(inner, [[0, 0.94], [0.25, 1], [0.46, 0.97], [0.545, 0.86], [0.585, 0.66], [0.6, 0.3]].map(([h, k]) => box(0, z, h > 0.55 ? 0.06 : 0.085, w * k, 0.03 * k).map(([p, q]) => [lean(h) + p, floor + 0.4 + h * tall / 0.6, q])),
      (i, j) => (j < 4 || j > 10 ? SHELL : CLOTH), true);
    if (head) loft(inner, [[0.6, 0.8], [0.62, 1], [0.76, 1], [0.8, 0.6]].map(([h, k]) => box(0, z, 0.07 * k, 0.26 * k, 0.025 * k).map(([p, q]) => [lean(h) + p, floor + 0.4 + h * 1.18, q])), CLOTH, true);
    else { // grab handle over the back
      const y = floor + 0.4 + tall, a = lean(0.5) - 0.03, b = lean(0.62) - 0.03;
      tube(inner, [[a, y - 0.1, z - w * 0.36], [b, y + 0.025, z - w * 0.27], [b, y + 0.045, z], [b, y + 0.025, z + w * 0.27], [a, y - 0.1, z + w * 0.36]], 0.013, SHELL, 5);
    }
    slab(inner, x - 0.14, x + 0.14, floor, floor + 0.33, z - 0.03, z + 0.03, SHELL);
  };
  for (let i = 0; i < 8; i++) for (const z of [-0.83, -0.39]) seat(-3.44 + i * 0.665, z, i === 2 ? 0.9 : SALOON);
  for (const z of [0.39, 0.83]) seat(-3.44, z, SALOON);
  for (let i = 0; i < 4; i++) seat(-2.1 + i * 0.7, 0.8, i ? SALOON : 0.9);
  seat(2.02, 0.74, CAB, 0.46);
  seat(1.98, -0.64, CAB, 0.48, true);
  slab(inner, 1.8, 2.16, CAB, CAB + 0.3, -0.82, -0.46, SHELL);

  // rails along the ceiling, posts and guards at the doors
  for (const s of [-1, 1]) {
    tube(inner, [[-3.7, 2.62, s * 0.4], [1.5, 2.62, s * 0.4]], 0.016, RAIL);
    for (const x of [-3.0, -1.6, -0.1, 1.2]) tube(inner, [[x, 2.62, s * 0.4], [x, 2.73, s * 0.4]], 0.012, RAIL, 5);
  }
  for (const x of [0.5, 1.45, -2.44]) {
    tube(inner, [[x, SALOON, 0.52], [x, 2.62, 0.52], [x, 2.7, 0.44]], 0.017, RAIL);
    if (x < 1) for (const y of [1.2, 1.62]) tube(inner, [[x, y, 0.52], [x, y, 1.05]], 0.015, RAIL);
  }
  slab(inner, 0.485, 0.5, 0.9, 1.18, 0.55, 1.05, WOOD);
  // curtains gathered at the posts
  for (const [surf, list] of [[RIGHT, right.slice(0, 5)], [LEFT, left.slice(0, 4)]]) for (const w of list) {
    const [a, b] = span(w);
    tube(inner, [on(surf, a, 2.545, -0.085), on(surf, b, 2.545, -0.085)], 0.007, ALU, 4);
    for (const [x, d] of b - a < 0.8 ? [[a, 1]] : [[a, 1], [b, -1]]) {
      loft(inner, [[2.55, 1], [2.3, 0.92], [2.02, 0.62], [1.96, 0.55], [1.85, 0.68], [1.56, 0.86]].map(([y, q]) => steps(0, 1, 12).map((t) => on(surf, x + d * t * 0.26 * q, y, -0.085 + 0.02 * Math.cos(t * Math.PI * 6)))), CURTAIN);
      strip(inner, surf, [[x, 1.97], [x + d * 0.15, 1.97]], 0.03, -0.112, '#5a222d');
    }
  }

  // ---------------------------------------------------------------- the driver's place
  // partition: glazed behind the driver, a low panel with a rail beside the engine
  slab(inner, 1.58, 1.61, CAB, 1.62, -1.07, -0.34, YELLOW);
  slab(inner, 1.58, 1.61, 2.42, 2.7, -1.03, -0.34, YELLOW);
  for (const [z0, z1] of [[-1.07, -1.0], [-0.39, -0.34]]) slab(inner, 1.58, 1.61, 1.62, 2.42, z0, z1, YELLOW);
  for (const y of [1.61, 2.4]) slab(inner, 1.57, 1.62, y, y + 0.03, -1.02, -0.37, RUBBER);
  for (const z of [-1.01, -0.385]) slab(inner, 1.57, 1.62, 1.61, 2.43, z - 0.012, z + 0.012, RUBBER);
  glass.quad([1.595, 1.62, -1.02], [1.595, 1.62, -0.38], [1.595, 2.42, -0.38], [1.595, 2.42, -1.02], GLASS);
  inner.quad([1.58, SALOON, -0.34], [1.58, SALOON, 0.46], [1.58, 1.25, 0.46], [1.58, 1.25, -0.34], YELLOW);
  inner.quad([1.58, 1.25, -0.34], [1.58, 1.25, 0.46], [1.58, 1.55, 0.2], [1.58, 1.55, -0.34], YELLOW);
  tube(inner, [[1.56, 1.66, -1.02], [1.56, 1.66, 0.2], [1.56, 1.6, 0.32], [1.56, 1.3, 0.5], [1.56, 1.2, 0.52], [1.56, SALOON, 0.52]], 0.019, RAIL, 8);
  // engine cover, gear lever with its boot, parking brake
  const hump = (y, d) => box(2.2, 0.08, 1.1 - d, 0.74 - d, 0.09 * (1 - d / 0.74)).map(([x, z]) => [x, y, z]);
  loft(inner, [hump(CAB, 0), hump(1.22, 0.02), hump(1.27, 0.06), hump(1.285, 0.16)], '#2a2e31', true);
  cap(inner, hump(1.285, 0.16), '#2a2e31');
  for (const [r0, r1, y0, y1] of [[0.085, 0.07, 1.28, 1.31], [0.07, 0.05, 1.31, 1.34], [0.05, 0.022, 1.34, 1.38]]) inner.prism(2.3, -0.2, r0, r1, y0, y1, 12, RUBBER);
  tube(inner, [[2.3, 1.36, -0.2], [2.27, 1.52, -0.22], [2.24, 1.6, -0.23]], 0.011, '#6d7276', 6);
  inner.ball(2.235, 1.62, -0.23, 0.028, 0.032, RUBBER, 10);
  tube(inner, [[2.0, CAB, -0.98], [2.05, 1.32, -0.98]], 0.012, '#6d7276', 6);
  // dashboard: one section led across the cab, the hood over the instruments
  const bend = (z) => -0.1 * z * z;
  loft(inner, [[2.985, 1.655], [2.8, 1.66], [2.7, 1.65], [2.645, 1.61], [2.63, 1.5], [2.65, 1.34], [2.72, 1.24], [2.96, 1.2]].map(([x, y]) => steps(-0.93, 0.93, 12).map((z) => [x + bend(z), y, z])), DASH);
  const dashX = table([[1.34, 2.644], [1.5, 2.624], [1.61, 2.638]]), dash = { out: 1, at: (z, y) => [dashX(y) + bend(z), y, z] };
  const cowl = (x, y0, y1, w) => rounded([[-0.62 - w, y0], [-0.62 + w, y0], [-0.62 + w, y1], [-0.62 - w, y1]], 0.035, 3, 9).map(([z, y]) => [x, y, z]);
  loft(inner, [cowl(2.86, 1.5, 1.7, 0.25), cowl(2.64, 1.48, 1.76, 0.27), cowl(2.56, 1.47, 1.77, 0.27), cowl(2.555, 1.485, 1.75, 0.25), cowl(2.6, 1.485, 1.75, 0.25)], DASH, true);
  const gauge = { out: 1, at: (z, y) => [2.592, y, z] };
  fill(inner, gauge, rect(-0.875, -0.365, 1.482, 1.755, 0.02), '#15181a', 0);
  for (const [z, y, r] of [[-0.75, 1.645, 0.068], [-0.56, 1.645, 0.068], [-0.655, 1.53, 0.036], [-0.46, 1.68, 0.032], [-0.46, 1.6, 0.032], [-0.84, 1.53, 0.026]]) {
    const dial = (q) => steps(0, 2 * Math.PI, 18).slice(1).map((t) => [z + Math.cos(t) * q, y + Math.sin(t) * q]);
    fill(inner, gauge, dial(r * 1.12), '#7d8386', 0.003);
    fill(inner, gauge, dial(r), '#0d0f10', 0.005);
    for (let i = 0; i < 9; i++) { const t = (-0.2 + i * 0.175) * Math.PI, c = Math.cos(t), s = Math.sin(t); strip(lens, gauge, [[z + c * r * 0.74, y + s * r * 0.74], [z + c * r * 0.93, y + s * r * 0.93]], r * 0.07, 0.007, '#cfe0d4'); }
    strip(lens, gauge, [[z, y], [z + r * 0.42, y + r * 0.5]], r * 0.1, 0.009, '#e2491c');
  }
  for (const [i, col] of ['#8f2018', '#8f2018', '#94661a', '#94661a', '#2b7a45'].entries()) fill(lens, gauge, rect(-0.402, -0.378, 1.5 + i * 0.045, 1.53 + i * 0.045, 0.004), col, 0.005);
  for (let i = 0; i < 8; i++) { const z = -0.31 + (i % 2) * 0.05, y = 1.41 + (i >> 1) * 0.042; plate(inner, dash, rect(z, z + 0.04, y, y + 0.032, 0.005), '#101214', 0.008); }
  plate(inner, dash, rect(-0.18, -0.13, 1.52, 1.565, 0.006), '#c22a1c', 0.012);
  for (const a of [-0.08, 0.14]) { // air outlets
    plate(inner, dash, rect(a, a + 0.18, 1.51, 1.59, 0.008), '#0c0e0f', 0.004);
    for (let i = 0; i < 4; i++) strip(inner, dash, [[a + 0.012, 1.524 + i * 0.018], [a + 0.168, 1.524 + i * 0.018]], 0.006, 0.008, '#474e54');
  }
  plate(inner, dash, rect(-0.08, 0.32, 1.38, 1.49, 0.01), '#111416', 0.006);
  strip(inner, dash, [[-0.02, 1.45], [0.2, 1.45]], 0.008, 0.009, '#b5402b');
  for (const z of [0, 0.12, 0.24]) plate(inner, dash, rect(z - 0.018, z + 0.018, 1.398, 1.428, 0.008), '#59616a', 0.014);
  strip(inner, dash, [[0.42, 1.4], [0.42, 1.58], [0.84, 1.58], [0.84, 1.4], [0.42, 1.4]], 0.006, 0.004, '#22272b'); // glove box
  plate(inner, dash, rect(0.59, 0.67, 1.545, 1.562, 0.004), '#101214', 0.01);
  inner.quad(...[[0.8, 1.715], [0.28, 1.715], [0.28, 1.83], [0.8, 1.83]].map(([u, y]) => on(FRONT, u, y, -0.039)), '#d8d4c6'); // back of the board
  // over the windscreen a dark shelf, sun visors and the mirror; column and pedals below
  slab(inner, 2.3, 2.45, 2.55, 2.69, -0.86, 0.86, SHELL);
  for (const [z, w] of [[-0.6, 0.33], [0.5, 0.3]]) inner.quad([2.57, 2.55, z - w], [2.57, 2.55, z + w], [2.6, 2.44, z + w], [2.6, 2.44, z - w], '#17191b');
  tube(inner, [[2.5, 2.55, -0.05], [2.48, 2.42, -0.05]], 0.008, SHELL, 5);
  slab(inner, 2.47, 2.49, 2.34, 2.45, -0.2, 0.1, SHELL);
  inner.quad([2.466, 2.35, -0.19], [2.466, 2.35, 0.09], [2.466, 2.44, 0.09], [2.466, 2.44, -0.19], '#b4c3cb');
  tube(inner, [[2.7, CAB, -0.62], [2.52, 1.42, -0.62], [2.42, 1.6, -0.62]], 0.035, SHELL, 8);
  tube(inner, [[2.46, 1.54, -0.62], [2.43, 1.56, -0.42]], 0.008, RUBBER, 5);
  for (const z of [-0.78, -0.52, -0.42]) slab(inner, 2.62, 2.65, CAB + 0.06, CAB + 0.16, z - 0.03, z + 0.03, RUBBER);

  // ---------------------------------------------------------------- meshes
  const bus = new THREE.Group();
  const add = (mesher, material, cast) => {
    const mesh = mesher.build(material);
    relief.pop(); // moves with the bus, not with the terrain
    mesh.castShadow = cast;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    bus.add(mesh);
    return mesh;
  };
  // Light of its own in the colour of the surface, by day and by night
  const lit = (material, day, night) => {
    material.userData.dry = true;
    material.onBeforeCompile = (s) => {
      s.uniforms.uDark = WINTER.night;
      s.uniforms.uLit = { value: new THREE.Vector2(day, night) };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDark;\nuniform vec2 uLit;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * mix(uLit.x, uLit.y, uDark);');
    };
    return material;
  };
  const both = { vertexColors: true, side: THREE.DoubleSide };
  add(m, new THREE.MeshPhongMaterial({ ...both, shininess: 55, specular: '#4a4438' }), true);
  add(inner, lit(new THREE.MeshLambertMaterial(both), 0.22, 0.5), false);
  add(lens, lit(new THREE.MeshPhongMaterial({ ...both, shininess: 90, specular: '#8d959a' }), 0.12, 1.5), false);
  const pane = new THREE.MeshPhongMaterial({ ...both, transparent: true, opacity: 0.45, shininess: 120, specular: '#9fb4bf', depthWrite: false });
  pane.userData.dry = true;
  add(glass, pane, false).renderOrder = 3;

  // the board behind the windscreen
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 112;
  const g = canvas.getContext('2d');
  g.fillStyle = '#f3f1e8'; g.fillRect(0, 0, 512, 112);
  g.fillStyle = '#1d4f9c'; g.font = 'bold 76px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('ПЛАХТІЇВКА', 256, 60, 480);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const board = new THREE.BufferGeometry(), at = [[0.8, 1.715], [0.28, 1.715], [0.28, 1.83], [0.8, 1.83]].map(([u, y]) => on(FRONT, u, y, -0.035));
  board.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((i) => at[i]), 3));
  board.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  board.computeVertexNormals();
  bus.add(new THREE.Mesh(board, lit(new THREE.MeshLambertMaterial({ map }), 0.15, 0.7)));

  // ---------------------------------------------------------------- wheels, each in a holder that steers
  const wheelMat = new THREE.MeshPhongMaterial({ ...both, shininess: 40, specular: '#3c4043' });
  wheelMat.userData.dry = true;
  const circle = (n) => steps(0, 2 * Math.PI, n).slice(1), SILVER = '#c6cbce';
  const wheelGeo = (twin) => {
    const w = new Mesher(), z0 = twin ? 0.132 : 0, r0 = AXLES.radius;
    const turned = (rows, col, dz = z0) => loft(w, rows.map(([r, z]) => circle(36).map((t) => [Math.cos(t) * r, Math.sin(t) * r, dz + z])), col, true);
    for (const dz of twin ? [z0, -z0] : [0]) turned([[0.222, -0.088], [0.25, -0.104], [0.32, -0.108], [0.362, -0.1], [r0 - 0.006, -0.09], [r0, -0.052], [r0, -0.044], [r0, -0.008], [r0, 0.008], [r0, 0.044], [r0, 0.052], [r0 - 0.006, 0.09],
      [0.362, 0.1], [0.32, 0.108], [0.25, 0.104], [0.222, 0.088]], (i) => (i === 5 || i === 7 || i === 9 ? '#0a0b0c' : '#1c1d1f'), dz);
    // the disc bulges out on the front wheels and lies deep in the back ones, the hub is black
    turned([[0.222, 0.088], [0.224, 0.1], [0.212, 0.1], [0.202, 0.075], [0.196, twin ? -0.02 : 0.02]], SILVER);
    turned(twin ? [[0.196, -0.02], [0.185, -0.045], [0.15, -0.06], [0.1, -0.06]] : [[0.196, 0.02], [0.18, 0.028], [0.15, 0.052], [0.125, 0.068], [0.08, 0.07]], SILVER);
    turned(twin ? [[0.1, -0.06], [0.098, 0.02], [0.085, 0.045], [0.05, 0.055], [0.002, 0.056]] : [[0.085, 0.07], [0.08, 0.105], [0.068, 0.12], [0.03, 0.125], [0.002, 0.125]], '#26292c');
    for (let i = 0; i < 8; i++) { // hand holes
      const spot = circle(10).map((t) => { const d = Math.cos(t) * 0.017, b = i * Math.PI / 4 + Math.sin(t) * 0.17; return [Math.cos(b) * (0.158 + d), Math.sin(b) * (0.158 + d), z0 + (twin ? -0.052 : 0.051 - d * 0.8)]; });
      for (let k = 1; k < 9; k++) w.tri(spot[0], spot[k], spot[k + 1], '#15171a');
    }
    for (let i = 0; i < 6; i++) { // nuts
      const a = i * Math.PI / 3 + 0.3, r = twin ? 0.122 : 0.106, z = twin ? z0 - 0.06 : 0.068, p = [Math.cos(a) * r, Math.sin(a) * r];
      w.limb([...p, z], [...p, z + 0.024], 0.0135, 0.012, '#70777b', 6);
    }
    const { geometry } = w.build(wheelMat);
    relief.pop();
    return geometry;
  };
  const wheels = [], single = wheelGeo(false), double = wheelGeo(true);
  for (const s of [-1, 1]) for (const front of [true, false]) {
    const holder = new THREE.Group(), spin = new THREE.Group(), wheel = new THREE.Mesh(front ? single : double, wheelMat);
    holder.position.set(front ? AXLES.front : AXLES.rear, AXLES.radius, s * (front ? 0.825 : 0.79)); // track 1650 and 1577 mm
    wheel.rotation.y = s < 0 ? Math.PI : 0;
    wheel.castShadow = true;
    spin.add(wheel);
    holder.add(spin);
    bus.add(holder);
    wheels.push({ holder, spin, front });
  }

  // steering wheel: a thin rim, two wide spokes and a boss
  const h = new Mesher(), helm = new THREE.Group();
  loft(h, steps(0, 2 * Math.PI, 7).map((q) => circle(28).map((t) => { const r = 0.215 + Math.cos(q) * 0.0145; return [Math.cos(t) * r, Math.sin(t) * r, Math.sin(q) * 0.0145]; })), '#24282b', true);
  for (const s of [-1, 1]) h.quad([s * 0.03, -0.055, 0.005], [s * 0.205, -0.045, 0.005], [s * 0.21, 0.005, 0.005], [s * 0.03, 0.045, 0.005], '#2b3034');
  loft(h, [[0.075, -0.02], [0.075, 0.018], [0.05, 0.03], [0.002, 0.032]].map(([r, z]) => circle(28).map((t) => [Math.cos(t) * r, Math.sin(t) * r * 0.85, z])), '#33393d', true);
  helm.add(h.build(lit(new THREE.MeshLambertMaterial(both), 0.22, 0.5)));
  relief.pop();
  const column = new THREE.Group(), tilt = new THREE.Group();
  column.position.set(2.4, 1.64, -0.62);
  column.rotation.y = -Math.PI / 2;
  tilt.rotation.x = -0.85;
  tilt.add(helm);
  column.add(tilt);
  bus.add(column);

  return { group: bus, wheels, helm, pane };
}
