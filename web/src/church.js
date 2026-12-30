// Assumption Church (1853). Plan and heights are solved from four photos at once (scratch camera fit over IMG_8659, IMG_8653
// and two frames of the lyceum's film of 2025), the length and the place come from two satellite pictures that lean to
// opposite sides. Height 0 is the paving in front of the western door.
import { frame } from './mesher.js';
import { onion, cross } from './landmarks.js';
import { wallPlanes } from './plane.js';

const WALL = '#b0a797', DAMP = '#978f81', TRIM = '#f3f0ea', ROOF = '#adb5b8', EDGE = '#4a4d50', GLASS = '#22323f', PIPE = '#8f9496';
const DOOR = '#1c6cb3', BLUE = '#4d95cf', GRID = '#2b72ab', YELLOW = '#e9c21c', GOLD = '#efc03c', SKY = '#7fc0de';
// plan: western block with the tower, nave, crossing, sanctuary (u to the east, v to the south)
const W = -17.5, S = -12.2, T0 = -4.35, T1 = 5.95, E = 11.6, C = (T0 + T1) / 2, TU = -14.7;
const HN = 3.5, NV = 4.95, VA = 13.2, EAVE = 6.6, RISE = 1.45, OVER = 0.45;

export function church(info, m, gold) {
  const ang = 0.32, o = frame(info.x, info.z, ang)(3.0, 1.3, 0);
  const f = frame(o[0], o[2], ang), y0 = info.y + 0.29;
  const at = (u, v, y) => f(u, v, y0 + y);
  m.gy = gold.gy = info.y;
  const quad = (a, b, c, d, col) => m.quad(at(...a), at(...b), at(...c), at(...d), col);
  const tri = (a, b, c, col) => m.tri(at(...a), at(...b), at(...c), col);
  const box = (u0, u1, v0, v1, a, b, col, top) => { const p = f((u0 + u1) / 2, (v0 + v1) / 2, 0); m.box(p[0], p[2], u1 - u0, v1 - v0, ang, y0 + a, y0 + b, col, top); };
  const ring = (u, v, r0, r1, a, b, n, col, cap = false) => { const p = f(u, v, 0); m.prism(p[0], p[2], r0, r1, y0 + a, y0 + b, n, col, n === 8 ? ang + Math.PI / 8 : ang, cap); };

  const plane = wallPlanes(m, at);
  // A painted panel: sky, a robed figure with a halo.
  const saint = (P, s, a0, a1, w, q, robe, cloak) => {
    const h = a1 - a0, r = w * 0.17;
    P.face([[s - w * 0.2, a0], [s + w * 0.22, a0], [s + w * 0.27, a0 + h * 0.45], [s + w * 0.2, a0 + h * 0.72], [s - w * 0.2, a0 + h * 0.72], [s - w * 0.24, a0 + h * 0.4]], q, robe);
    P.face([[s + w * 0.04, a0], [s + w * 0.22, a0], [s + w * 0.27, a0 + h * 0.45], [s + w * 0.12, a0 + h * 0.7]], q + 0.006, cloak);
    for (const [k, col, d] of [[1, '#f0cf57', 0.006], [0.55, '#b98a63', 0.012]]) P.face(Array.from({ length: 10 }, (_, i) => [s + Math.cos(i * Math.PI / 5) * r * k, a0 + h * 0.82 + Math.sin(i * Math.PI / 5) * r * k]), q + d, col);
  };

  // ------------------------------------------------------------------ walls
  const side = (u0, v0, u1, v1, a = -1.6, b = EAVE, col = WALL) => { quad([u0, v0, a], [u1, v1, a], [u1, v1, b], [u0, v0, b], col); quad([u0, v0, a], [u1, v1, a], [u1, v1, 0.12], [u0, v0, 0.12], DAMP); };
  for (const s of [-1, 1]) {
    side(W, s * HN, S, s * HN); side(S, s * HN, S, s * NV); side(S, s * NV, T0, s * NV); side(T0, s * NV, T0, s * VA);
    side(T0, s * VA, T1, s * VA); side(T1, s * NV, T1, s * VA); side(T1, s * NV, E, s * NV);
    tri([T0, s * VA, EAVE], [T1, s * VA, EAVE], [C, s * VA, EAVE + RISE], WALL);
  }
  side(W, -HN, W, HN); side(E, -NV, E, NV);
  tri([E, -NV, EAVE], [E, NV, EAVE], [E, 0, EAVE + RISE], WALL);
  tri([S, -NV, EAVE], [S, NV, EAVE], [S, 0, EAVE + RISE], WALL);

  // Eaves: a stepped white cornice with a gutter, from a to b along the wall; e: +1 outer corner, -1 inner corner, 0 cut off.
  const PROFILE = [[0, -0.86], [0.09, -0.82], [0.09, -0.62], [0.2, -0.5], [0.2, -0.34], [0.4, -0.14], [0.4, 0]];
  const eaves = (a, b, n, ea, eb, h = EAVE, k = 1, gutter = true) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const q = (off, y, end) => { const c = end ? b : a, e = end ? eb : -ea; return [c[0] + n[0] * off + t[0] * off * e, c[1] + n[1] * off + t[1] * off * e, h + y]; };
    for (let i = 0; i < PROFILE.length - 1; i++) { const [p0, h0] = PROFILE[i], [p1, h1] = PROFILE[i + 1]; quad(q(p0 * k, h0 * k, 0), q(p0 * k, h0 * k, 1), q(p1 * k, h1 * k, 1), q(p1 * k, h1 * k, 0), TRIM); }
    if (gutter) { quad(q(0.4 * k, 0, 0), q(0.4 * k, 0, 1), q(OVER * k + 0.05, 0.09, 1), q(OVER * k + 0.05, 0.09, 0), EDGE); quad(q(OVER * k + 0.05, 0.09, 0), q(OVER * k + 0.05, 0.09, 1), q(0, 0.12, 1), q(0, 0.12, 0), ROOF); }
  };
  for (const s of [-1, 1]) {
    eaves([W, s * HN], [S, s * HN], [0, s], 1, -1); eaves([S, s * HN], [S, s * NV], [-1, 0], -1, 1); eaves([S, s * NV], [T0, s * NV], [0, s], 1, -1);
    eaves([T0, s * NV], [T0, s * VA], [-1, 0], -1, 1); eaves([T1, s * NV], [T1, s * VA], [1, 0], -1, 1); eaves([T1, s * NV], [E, s * NV], [0, s], -1, 1);
    for (const [a, b] of [[[T0, s * VA], [T0 + 1.35, s * VA]], [[T1, s * VA], [T1 - 1.35, s * VA]]]) eaves(a, b, [0, s], 1, 0);   // short returns on the gables
  }
  eaves([W, -HN], [W, HN], [-1, 0], 1, 1); eaves([E, -NV], [E, NV], [1, 0], 1, 1);
  // sloping cornices of the three gables
  const raking = (P, hw, h, rise, k = 1) => {
    for (const s of [-1, 1]) for (const [q, d] of [[0.42 * k, 0.2 * k], [0.24 * k, 0.42 * k], [0.1 * k, 0.66 * k]]) {
      const a = [s * (hw + OVER * k), h], b = [0, h + rise + 0.08], c = [0, h + rise + 0.08 - d], e = [s * (hw + OVER * k - d * 1.6), h];
      m.quad(P.p(...a, q), P.p(...e, q), P.p(...c, q), P.p(...b, q), TRIM);
      m.quad(P.p(...e, q), P.p(...e, 0), P.p(...c, 0), P.p(...c, q), '#dcd8cf');
    }
  };
  const gableN = plane(C, -VA, -Math.PI / 2), gableS = plane(C, VA, Math.PI / 2), east = plane(E, 0, 0), west = plane(W, 0, Math.PI);
  for (const P of [gableN, gableS]) raking(P, (T1 - T0) / 2, EAVE, RISE);
  raking(east, NV, EAVE, RISE);

  // ------------------------------------------------------------------ roofs
  const slope = (a, b, c, d, col = ROOF) => quad(a, b, c, d, col);
  const eh = EAVE + 0.09, rh = EAVE + RISE + 0.12, d = OVER + 0.02;
  for (const s of [-1, 1]) {
    slope([S - 0.3, s * (NV + d), eh], [E + 0.45, s * (NV + d), eh], [E + 0.45, 0, rh], [S - 0.3, 0, rh]);
    for (const u of [T0 - d, T1 + d]) slope([u, 0, eh], [u, s * (VA + 0.45), eh], [C, s * (VA + 0.45), rh], [C, 0, rh]);
    m.limb(at(C, 0, rh), at(C, s * (VA + 0.45), rh), 0.06, 0.06, '#949ca0', 6);
    // standing seams
    for (let u = S; u < E; u += 0.62) if (u < T0 - 0.2 || u > T1 + 0.2) m.limb(at(u, s * (NV + d), eh + 0.02), at(u, 0, rh + 0.02), 0.018, 0.018, '#98a1a5', 3);
    for (let v = NV + 0.4; v < VA + 0.3; v += 0.62) for (const u of [T0 - d, T1 + d]) m.limb(at(u, s * v, eh + 0.02), at(C, s * v, rh + 0.02), 0.018, 0.018, '#98a1a5', 3);
    slope([W - d, s * (HN + d), eh], [S, s * (HN + d), eh], [TU + 2.9, s * 2.9, eh + 0.45], [TU - 2.9, s * 2.9, eh + 0.45]);
  }
  slope([W - d, -HN - d, eh], [W - d, HN + d, eh], [TU - 2.9, 2.9, eh + 0.45], [TU - 2.9, -2.9, eh + 0.45]);
  m.limb(at(S, 0, rh), at(E + 0.45, 0, rh), 0.06, 0.06, '#949ca0', 6);

  // downpipes: from the gutter back to the wall and down
  for (const s of [-1, 1]) for (const [u, v, du, dv] of [[S - 0.14, HN + 0.14, -0.3, 0.3], [T0 - 0.14, NV + 0.14, -0.3, 0.3], [T1 + 0.14, NV + 0.14, 0.3, 0.3], [T0 - 0.12, VA - 1.0, -0.32, 0], [T1 + 0.12, VA - 1.0, 0.32, 0]]) {
    const top = at(u + du, s * (v + dv), EAVE + 0.02), knee = at(u, s * v, EAVE - 1.0);
    m.limb(at(u + du, s * (v + dv), EAVE - 0.22), top, 0.06, 0.12, PIPE, 8);
    m.limb(at(u + du, s * (v + dv), EAVE - 0.2), knee, 0.06, 0.06, PIPE, 8);
    m.limb(knee, at(u, s * v, -0.4), 0.06, 0.06, PIPE, 8);
  }

  // ------------------------------------------------------------------ pilasters, windows, crosses
  const lattice = (P, s, a0, a1, w, q, arched = 0) => {
    const n = Math.round((a1 - a0) / 0.42);
    for (const k of [-0.5, 0, 0.5]) P.rect(s + k * w - 0.022, s + k * w + 0.022, a0, a1 + (arched ? Math.sqrt(1 - k * k) * w * 0.98 : 0), q, GRID);
    for (let i = 1; i < n; i++) { const a = a0 + (a1 - a0) * i / n; P.rect(s - w, s + w, a - 0.02, a + 0.02, q, GRID); }
    for (let i = 0; i < n; i += 2) {                                                                       // rhombs between the bars
      const a = a0 + (a1 - a0) * (i + 0.5) / n, r = Math.min(w * 0.5, 0.2);
      for (const k of [-0.5, 0.5]) for (const [x, y] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) m.limb(P.p(s + k * w + x * r, a, q), P.p(s + k * w, a + y * r, q), 0.014, 0.014, GRID, 3);
    }
  };
  // a tall window with a shaped little gable above it
  const hooded = (P, s, w, picture = false) => {
    const a0 = 0.95, a1 = 4.0, c = w + 0.36, hw = c + 0.22;
    P.bar(s - c, s + c, a0 - 0.1, a1 + 0.5, 0, 0.09, TRIM);
    P.bar(s - w - 0.07, s + w + 0.07, a0, a1 + 0.07, 0.09, 0.11, '#dcd8cf');
    if (picture) { P.rect(s - w, s + w, a0, a1, 0.115, '#e4e6ea'); saint(P, s, a0 + 0.2, a1 - 0.2, w * 2, 0.12, '#7f93bd', '#cf5f6c'); }
    else { P.rect(s - w, s + w, a0, a1, 0.115, GLASS); lattice(P, s, a0, a1, w, 0.13); P.rect(s - w, s + w, a0, a0 + 0.04, 0.132, GRID); for (const k of [-1, 1]) P.rect(s + k * (w - 0.03) - 0.03, s + k * (w - 0.03) + 0.03, a0, a1, 0.132, GRID); }
    P.bar(s - hw, s + hw, a1 + 0.5, a1 + 0.62, 0, 0.3, TRIM);
    // outline of the hood: shoulders, hollow sides and a peak
    const H = (k) => [[-1, 0], [-0.86, 0.16], [-0.72, 0.3], [-0.5, 0.42], [-0.28, 0.6], [0, 0.98], [0.28, 0.6], [0.5, 0.42], [0.72, 0.3], [0.86, 0.16], [1, 0]].map(([x, y]) => [s + x * hw * k, a1 + 0.62 + y * k]);
    P.fill(H(1), 0.02, WALL); P.band(H(1).reverse(), H(0.76).reverse(), 0.02, 0.24, TRIM);
    P.bar(s - hw, s + hw, a0 - 0.28, a0 - 0.12, 0, 0.26, TRIM);
    for (const k of [-1, 1]) P.bar(s + k * c * 0.78 - 0.14, s + k * c * 0.78 + 0.14, a0 - 0.62, a0 - 0.28, 0, 0.18, TRIM);
  };
  for (const s of [-1, 1]) {
    const nave = (u) => plane(u, s * NV, s * Math.PI / 2);
    hooded(nave(-7.3), 0, 0.58); hooded(nave(8.0), 0, 0.58);
    nave(S + 0.62).bar(-0.62, 0.62, -1.2, EAVE - 0.8, 0, 0.1, TRIM);
    // a large arch round three narrow windows
    const P = s > 0 ? gableS : gableN, half = (T1 - T0) / 2;
    for (const k of [-1, 1]) P.bar(k * (half - 0.62) - 0.62, k * (half - 0.62) + 0.62, -1.2, EAVE - 0.8, 0, 0.1, TRIM);
    P.fill(P.arch(0, -0.6, 4.05, 2.1, 0, 12), 0.01, '#a59d8e');
    P.band(P.arch(0, -1.2, 4.05, 2.45, 0, 12), P.arch(0, -1.2, 4.05, 2.08, 0, 12), 0, 0.14, TRIM);
    P.bar(-2.1, 2.1, 0.68, 0.84, 0, 0.24, TRIM);
    P.bar(-2.1, 2.1, 0.84, 1.0, 0, 0.08, TRIM);
    for (const [x, h] of [[-1.3, 4.0], [0, 4.55], [1.3, 4.0]]) {
      P.band(P.arch(x, 0.84, h, 0.62, 0), P.arch(x, 0.84, h, 0.38, 0), 0, 0.1, TRIM);
      P.fill(P.arch(x, 1.0, h, 0.38, 0), 0.04, GLASS); lattice(P, x, 1.0, h, 0.38, 0.055, 1);
      for (const k of [-1, 1]) P.bar(x + k * 0.5 - 0.17, x + k * 0.5 + 0.17, h - 0.12, h, 0, 0.15, TRIM);
    }
    // relief cross on the side of the tower block
    const X = plane(-14.25, s * HN, s * Math.PI / 2), sunk = '#aebccb';
    X.bar(-0.36, 0.36, 1.05, 3.95, 0, 0.13, TRIM); X.bar(-1.0, 1.0, 2.66, 3.34, 0, 0.13, TRIM);
    X.rect(-0.12, 0.12, 1.25, 3.75, 0.135, sunk); X.rect(-0.78, 0.78, 2.88, 3.12, 0.135, sunk);
  }
  hooded(east, 0, 0.46, true);
  for (const k of [-1, 1]) east.bar(k * (NV - 0.6) - 0.6, k * (NV - 0.6) + 0.6, -1.2, EAVE - 0.8, 0, 0.1, TRIM);

  // ------------------------------------------------------------------ western door, icons and portico
  west.bar(-1.02, 1.02, 0.1, 3.3, 0, 0.05, '#b9b4a8');
  west.rect(-0.86, 0.86, 0.1, 3.2, 0.06, DOOR); west.rect(-0.012, 0.012, 0.1, 3.2, 0.065, '#134c80');
  west.bar(-0.14, -0.08, 1.35, 1.6, 0.06, 0.11, '#2c2f33');
  for (const k of [-1, 1]) {
    west.bar(k * 1.36 - 0.25, k * 1.36 + 0.25, 0.5, 2.95, 0, 0.16, TRIM); west.bar(k * 1.36 - 0.32, k * 1.36 + 0.32, 2.95, 3.1, 0, 0.24, TRIM); west.bar(k * 1.36 - 0.22, k * 1.36 + 0.22, 3.1, 3.3, 0, 0.14, TRIM);
    west.bar(k * 1.36 - 0.3, k * 1.36 + 0.3, 0.1, 0.5, 0, 0.21, BLUE);
    const s = k * 2.42;
    west.band(west.arch(s, 0.72, 2.45, 0.68, 0.5), west.arch(s, 0.72, 2.45, 0.54, 0.5), 0, 0.12, TRIM);
    west.fill(west.arch(s, 0.76, 2.45, 0.54, 0.5), 0.05, YELLOW);
    west.fill(west.arch(s, 0.84, 2.28, 0.46, 0), 0.056, SKY); west.rect(s - 0.46, s + 0.46, 0.84, 1.2, 0.06, '#9b8a68');
    saint(west, s, 0.95, 2.6, 0.95, 0.066, k < 0 ? '#5b4f49' : '#7d3b36', '#b27b45');
    west.rect(s - 0.025, s + 0.025, 2.82, 3.06, 0.06, TRIM); west.rect(s - 0.08, s + 0.08, 2.94, 2.99, 0.062, TRIM);
  }
  box(-21.4, W, -4.1, 4.1, -0.9, 0.1, '#a9a59b', '#bdb9ae');
  const PF = -20.55, PV = 3.35;
  for (const v of [-3.0, -1.45, 1.45, 3.0]) {
    const p = f(-20.25, v, 0);
    m.prism(p[0], p[2], 0.25, 0.23, y0 + 0.45, y0 + 3.05, 8, TRIM, ang + Math.PI / 8, false);
    box(-20.53, -19.97, v - 0.28, v + 0.28, 0.1, 0.45, BLUE);
    box(-20.5, -20.0, v - 0.25, v + 0.25, 3.02, 3.12, BLUE); box(-20.56, -19.94, v - 0.31, v + 0.31, 3.12, 3.24, BLUE);
  }
  box(PF, W, -PV, PV, 3.24, 4.08, WALL);
  quad([PF, -PV, 3.235], [W, -PV, 3.235], [W, PV, 3.235], [PF, PV, 3.235], '#d9d5cb');
  eaves([PF, -PV], [PF, PV], [-1, 0], 1, 1, 4.12, 0.72, false);
  for (const s of [-1, 1]) {
    eaves([PF, s * PV], [W, s * PV], [0, s], 1, 0, 4.12, 0.72);
    slope([PF - 0.4, s * (PV + 0.38), 4.14], [W, s * (PV + 0.38), 4.14], [W, 0, 5.5], [PF - 0.4, 0, 5.5]);
  }
  const front = plane(PF, 0, Math.PI);
  front.face([[-PV, 4.12], [PV, 4.12], [0, 5.42]], 0.02, TRIM);
  raking(front, PV, 4.12, 1.32, 0.72);
  front.face([[-2.25, 4.17], [2.25, 4.17], [0, 5.05]], 0.03, YELLOW); front.face([[-1.98, 4.22], [1.98, 4.22], [0, 4.98]], 0.036, '#4aa3d4');
  saint(front, 0, 4.24, 4.92, 0.72, 0.042, '#8d3a3a', '#2f5fa0');
  for (const k of [-1, 1]) front.face([[k * 0.95 - 0.13, 4.42], [k * 0.95, 4.3], [k * 0.95 + 0.13, 4.42], [k * 0.95, 4.56]], 0.042, '#e9ded0');

  // ------------------------------------------------------------------ side doors on the western walls of the arms
  for (const s of [-1, 1]) {
    const v = s * 8.65, P = plane(T0, v, Math.PI), fl = 0.32;
    for (let i = 0; i < 3; i++) box(T0 - 1.45 - i * 0.32, T0, v - 2.1 - i * 0.32, v + 2.1 + i * 0.32, -1.2, fl - i * 0.15, '#c6bcab', '#d5ccbc');
    P.bar(-1.08, 1.08, fl, 3.12, 0, 0.05, '#b9b4a8');
    P.rect(-0.96, 0.96, fl, 3.04, 0.06, DOOR); P.rect(-0.012, 0.012, fl, 2.4, 0.066, '#134c80');
    for (let i = 0; i < 4; i++) P.rect(-0.86 + i * 0.44, -0.46 + i * 0.44, 2.5, 2.94, 0.066, '#51606a');
    for (const k of [-1, 1]) {
      P.bar(k * 1.42 - 0.16, k * 1.42 + 0.16, fl, 3.2, 0, 0.12, TRIM);
      P.bar(k * 1.55 - 0.15, k * 1.55 + 0.15, fl + 0.5, 3.2, 0.85, 1.15, TRIM); P.bar(k * 1.55 - 0.18, k * 1.55 + 0.18, fl, fl + 0.5, 0.82, 1.18, BLUE);
      m.quad(P.p(k * 2.25, 3.98, 0), P.p(k * 2.25, 3.98, 1.5), P.p(0, 5.5, 1.5), P.p(0, 5.5, 0), ROOF);
      m.limb(P.p(k * 2.25, 3.98, 1.5), P.p(0, 5.5, 1.5), 0.045, 0.045, '#b8a23c', 5);
    }
    P.bar(-1.75, 1.75, 3.2, 3.5, 0, 1.18, WALL);
    P.bar(-1.85, 1.85, 3.5, 3.66, 0, 1.26, TRIM); P.bar(-2.0, 2.0, 3.66, 3.82, 0, 1.36, TRIM); P.bar(-2.15, 2.15, 3.82, 3.96, 0, 1.46, TRIM);
    P.slab([[-1.95, 3.96], [1.95, 3.96], [0, 5.28]], 0, 1.24, TRIM);
    for (const k of [-1, 1]) for (const [q, d1] of [[1.46, 0.2], [1.34, 0.42]]) { m.quad(P.p(k * 2.2, 3.97, q), P.p(k * (2.2 - d1 * 1.5), 3.97, q), P.p(0, 5.47 - d1, q), P.p(0, 5.47, q), TRIM); }
    P.face([[-1.15, 4.06], [1.15, 4.06], [0, 4.84]], 1.35, YELLOW); P.face([[-1.0, 4.1], [1.0, 4.1], [0, 4.78]], 1.356, SKY); saint(P, 0, 4.12, 4.74, 0.7, 1.362, '#7a2f35', '#a8473f');
    if (s < 0) { P.bar(-2.55, -1.75, 2.35, 2.95, 0, 0.32, '#e6e4dd'); P.face(Array.from({ length: 12 }, (_, i) => [-2.22 + Math.cos(i * Math.PI / 6) * 0.23, 2.65 + Math.sin(i * Math.PI / 6) * 0.23]), 0.325, '#5e6264'); }
  }

  // ------------------------------------------------------------------ lean-to in the north-eastern corner
  {
    const u1 = T1 + 2.1, v0 = -8.25, v1 = -NV, lo = 2.4, hi = 3.15;
    for (const [a, b] of [[[T1, v0], [u1, v0]], [[u1, v0], [u1, v1]]]) quad([...a, -1.4], [...b, -1.4], [...b, lo], [...a, lo], WALL);
    tri([T1, v0, lo], [u1, v0, lo], [T1, v0, hi], WALL);
    slope([T1, v0 - 0.2, hi + 0.06], [u1 + 0.25, v0 - 0.2, lo - 0.02], [u1 + 0.25, v1, lo - 0.02], [T1, v1, hi + 0.06], '#7d817f');
    const P = plane(u1, (v0 + v1) / 2, 0);
    P.bar(-0.36, 0.36, -0.3, 1.98, 0, 0.04, '#b9b4a8'); P.rect(-0.29, 0.29, -0.3, 1.92, 0.05, DOOR);
  }

  // ------------------------------------------------------------------ central drum and dome
  ring(C, 0, 4.42, 4.42, 6.7, 8.25, 32, WALL);
  for (const [r0, r1, a, b] of [[4.42, 4.72, 8.2, 8.3], [4.72, 4.72, 8.3, 8.46], [4.72, 4.36, 8.46, 8.52]]) ring(C, 0, r0, r1, a, b, 32, TRIM);
  ring(C, 0, 4.32, 4.32, 8.5, 12.95, 32, WALL);
  for (const [r0, r1, a, b] of [[4.32, 4.5, 12.85, 12.95], [4.5, 4.5, 12.95, 13.2], [4.5, 4.84, 13.2, 13.42], [4.84, 4.84, 13.42, 13.62], [4.84, 4.58, 13.62, 13.72]]) ring(C, 0, r0, r1, a, b, 32, TRIM);
  ring(C, 0, 4.58, 4.58, 13.72, 13.86, 32, '#c59a33');
  for (const [r0, r1, a, b, col] of [[4.5, 4.5, 13.86, 14.1, TRIM], [4.5, 4.74, 14.1, 14.3, '#d9d1bf'], [4.74, 4.74, 14.3, 14.42, '#8d7a45'], [4.74, 4.1, 14.42, 14.55, '#c59a33']]) ring(C, 0, r0, r1, a, b, 32, col);
  // to every side: two windows with a blind arch between them
  for (let q = 0; q < 4; q++) for (const [da, w, open] of [[-0.36, 0.32, 1], [0, 0.27, 0], [0.36, 0.32, 1]]) {
    const a = q * Math.PI / 2 + da, P = plane(C + Math.cos(a) * 4.27, Math.sin(a) * 4.27, a), spring = 11.25;
    P.band(P.arch(0, 8.5, spring, w + 0.23, 0.55), P.arch(0, 8.5, spring, w, 0.1), 0, 0.17, TRIM);
    P.fill(P.arch(0, open ? 8.95 : 8.6, spring, w, 0.1), 0.07, open ? GLASS : '#a59d8e');
    if (!open) continue;
    P.rect(-w, w, 8.6, 8.95, 0.09, TRIM);
    P.rect(-0.03, 0.03, 8.95, spring + w * 0.95, 0.085, '#e8d25a'); P.rect(-w, w, 10.55, 10.62, 0.085, '#e8d25a'); P.rect(-w, w, 9.6, 9.67, 0.085, TRIM);
    for (const k of [-1, 1]) P.rect(k * (w - 0.03) - 0.03, k * (w - 0.03) + 0.03, 8.95, spring, 0.086, TRIM);
  }
  const dome = (u, prof) => { const p = f(u, 0, 0); gold.lathe(p[0], p[2], y0, prof, 36, GOLD); return p; };
  {
    const p = dome(C, [[4.1, 14.5], [4.32, 15.0], [4.47, 15.6], [4.58, 16.3], [4.61, 17.0], [4.54, 17.8], [4.35, 18.6], [4.03, 19.35], [3.55, 20.0], [2.95, 20.55], [2.2, 21.0], [1.5, 21.35], [1.02, 21.65], [0.66, 22.05], [0.43, 22.5], [0.28, 23.1], [0.15, 23.95]]);
    cross(gold, p[0], p[2], y0 + 24.15, 1.2, ang);
  }

  // ------------------------------------------------------------------ two cupolas on the ridges of the arms
  for (const s of [-1, 1]) {
    const p = f(C, s * 9.6, 0), [x, z] = [p[0], p[2]];
    m.prism(x, z, 1.02, 1.02, y0 + 7.0, y0 + 8.4, 20, WALL, 0, false);
    m.prism(x, z, 1.02, 1.17, y0 + 8.4, y0 + 8.5, 20, TRIM, 0, false); m.prism(x, z, 1.17, 1.17, y0 + 8.5, y0 + 8.62, 20, TRIM, 0, true);
    m.prism(x, z, 0.87, 0.87, y0 + 8.6, y0 + 10.0, 20, WALL, 0, false);
    m.prism(x, z, 0.87, 1.03, y0 + 9.92, y0 + 10.06, 20, TRIM, 0, false); m.prism(x, z, 1.03, 1.03, y0 + 10.06, y0 + 10.18, 20, TRIM, 0, true);
    for (let i = 0; i < 12; i++) { const a = Math.floor(i / 3) * Math.PI / 2 + (i % 3 - 1) * 0.3, P = plane(C + Math.cos(a) * 0.86, s * 9.6 + Math.sin(a) * 0.86, a); P.band(P.arch(0, 8.7, 9.58, 0.14, 0.3, 3), P.arch(0, 8.7, 9.58, 0.075, 0, 3), 0, 0.045, TRIM); }
    onion(gold, x, z, y0 + 10.16, 1.02, 2.35);
    cross(gold, x, z, y0 + 12.5, 0.95, ang);
  }

  // ------------------------------------------------------------------ bell tower: two octagons and an eight-sided dome
  const oct = (r) => r * Math.cos(Math.PI / 8), side8 = (i, r) => { const a = i * Math.PI / 4; return plane(TU + Math.cos(a) * oct(r), Math.sin(a) * oct(r), a); };
  ring(TU, 0, 3.72, 3.72, 6.4, 12.1, 8, WALL);
  for (const [r0, r1, a, b, col] of [[3.72, 3.9, 11.95, 12.05, TRIM], [3.9, 3.9, 12.05, 12.25, TRIM], [3.9, 4.3, 12.25, 12.55, TRIM], [4.3, 4.3, 12.55, 12.72, TRIM], [4.4, 4.4, 12.72, 12.78, EDGE], [4.4, 3.72, 12.78, 12.98, '#8f877b'], [3.72, 3.66, 12.9, 13.9, '#958d80'], [3.66, 3.52, 13.9, 13.98, '#a59d8e']]) ring(TU, 0, r0, r1, a, b, 8, col);
  for (let i = 0; i < 8; i++) {
    const P = side8(i, 3.72), w = i % 2 ? 0.58 : 0.72, out = [[w + 0.32, 6.4], [w + 0.32, 11.6], [-w - 0.32, 11.6], [-w - 0.32, 6.4]], inn = [[w, 6.4], [w, 11.2], [-w, 11.2], [-w, 6.4]];
    P.band(out, inn, 0, 0.12, TRIM);
    P.fill([[-w, 6.4], [w, 6.4], [w, 11.2], [-w, 11.2]], 0.012, '#a59d8e');
    if (i === 4) {                                                                                         // western face: the painted oval
      P.rect(-w, w, 7.3, 11.2, 0.03, '#8b876f');
      P.fill(Array.from({ length: 20 }, (_, k) => { const t = k * Math.PI / 10; return [Math.cos(t) * w * 0.94, 9.25 + Math.sign(Math.sin(t)) * (0.95 + Math.abs(Math.sin(t)) * 0.55)]; }), 0.036, '#4aa0a4');
      P.fill([[-w * 0.9, 8.3], [-w * 0.6, 7.85], [w * 0.6, 7.85], [w * 0.9, 8.3], [w * 0.92, 8.9], [-w * 0.92, 8.9]], 0.042, '#6f9a55');
      for (const [x, col] of [[-0.42, '#8f4a43'], [0.42, '#4c5a72'], [0, '#efe9dc']]) saint(P, x, 8.55, 9.75, 0.62, x ? 0.048 : 0.062, col, col);
      for (const [x, y] of [[-0.45, 10.95], [0.45, 10.95], [-0.45, 7.5], [0.45, 7.5], [0, 11.0], [0, 7.45]]) P.fill(Array.from({ length: 8 }, (_, k) => [x + Math.cos(k * Math.PI / 4) * 0.12, y + Math.sin(k * Math.PI / 4) * 0.12]), 0.036, TRIM);
    } else if (i % 2 === 0 && i) { P.bar(-0.24, 0.24, 9.1, 10.75, 0.012, 0.03, '#b9b2a4'); P.rect(-0.14, 0.14, 9.2, 10.65, 0.036, '#1d2226'); }
  }
  ring(TU, 0, 3.52, 3.48, 13.95, 18.9, 8, WALL);
  for (const [r0, r1, a, b, col] of [[3.48, 3.62, 18.72, 18.8, TRIM], [3.62, 3.66, 18.8, 18.98, TRIM], [3.66, 3.96, 18.98, 19.2, TRIM], [3.96, 3.96, 19.2, 19.32, TRIM], [4.06, 4.06, 19.32, 19.4, EDGE], [4.06, 3.7, 19.4, 19.48, '#c59a33']]) ring(TU, 0, r0, r1, a, b, 8, col);
  for (let i = 0; i < 8; i++) {
    const P = side8(i, 3.5), open = i % 2 === 0, w = open ? 0.62 : 0.46, foot = 14.05, spring = 17.05;
    P.band(P.arch(0, spring, spring, w + 0.34, 0.6), P.arch(0, spring, spring, w, 0.05), 0, 0.17, TRIM);
    for (const k of [-1, 1]) {
      const s = k * (w + 0.17);
      P.bar(s - 0.17, s + 0.17, foot, spring - 0.35, 0, 0.17, TRIM);
      P.bar(s - 0.24, s + 0.24, spring - 0.12, spring + 0.06, 0, 0.26, TRIM); P.bar(s - 0.2, s + 0.2, spring - 0.35, spring - 0.12, 0, 0.21, TRIM);
    }
    if (open) {
      P.fill(P.arch(0, 14.85, spring, w, 0.05), 0.03, '#23272b');
      P.bar(-w, w, 14.62, 14.85, 0, 0.12, '#a59d8e');
      for (const h of [14.95, 15.95]) P.bar(-w, w, h, h + 0.06, 0.06, 0.1, GRID);
      for (let k = 0; k < 7; k++) P.bar(-w + 0.05 + k * (2 * w - 0.13) / 6, -w + 0.08 + k * (2 * w - 0.13) / 6, 14.95, 15.95, 0.06, 0.09, GRID);
      const b = P.p(0, 0, 0.0);
      m.lathe(b[0], b[2], y0, [[0.36, 16.35], [0.27, 16.5], [0.2, 16.8], [0.1, 16.98], [0.02, 17.02]], 12, '#7a6238');
    } else { P.fill(P.arch(0, foot, spring, w, 0.05), 0.02, '#a59d8e'); P.bar(-w * 0.8, w * 0.8, foot + 0.15, foot + 0.85, 0.02, 0.07, '#b7ae9e'); }
  }
  {
    const prof = [[3.86, 19.44], [4.02, 20.0], [4.12, 20.7], [4.12, 21.3], [4.0, 21.95], [3.68, 22.6], [3.1, 23.08], [2.35, 23.42], [1.6, 23.7], [1.12, 23.98], [0.78, 24.35], [0.52, 24.8], [0.36, 25.3], [0.18, 26.4]];
    const pt = (r, h, i) => { const a = (i + 0.5) * Math.PI / 4; return at(TU + Math.cos(a) * r, Math.sin(a) * r, h); };
    for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < 8; i++) {
      const [r0, h0] = prof[k], [r1, h1] = prof[k + 1];
      gold.quad(pt(r0, h0, i + 1), pt(r0, h0, i), pt(r1, h1, i), pt(r1, h1, i + 1), GOLD);
      gold.limb(pt(r0, h0, i), pt(r1, h1, i), 0.035, 0.035, '#d9a92f', 4);
    }
    const p = f(TU, 0, 0);
    cross(gold, p[0], p[2], y0 + 26.6, 1.15, ang);
  }
}
