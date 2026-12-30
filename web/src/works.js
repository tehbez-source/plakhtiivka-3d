// Public grounds and works that the inspection of December 2026 found missing. Places: scripts/works.py and the pictures
// of 2018 and 2024; looks: photos of the community's site (stage 01.06.2023, letters 29.08.2025, stadium 07.10.2022).
import { frame } from './mesher.js';
import { wallPlanes } from './plane.js';

// Plain block letters as strokes: [advance, [[x, y] ...] ...], heights 0..1, widths in the same unit.
const GLYPH = {
  'Я': [0.78, [[0.6, 0], [0.6, 1], [0.22, 1], [0.06, 0.87], [0.06, 0.62], [0.22, 0.49], [0.6, 0.49]], [[0.34, 0.49], [0.06, 0]]],
  'П': [0.8, [[0.07, 0], [0.07, 1], [0.6, 1], [0.6, 0]]], 'Л': [0.8, [[0.0, 0], [0.12, 0.12], [0.24, 1], [0.6, 1], [0.6, 0]]],
  'А': [0.8, [[0, 0], [0.32, 1], [0.64, 0]], [[0.12, 0.3], [0.52, 0.3]]], 'Х': [0.76, [[0.02, 0], [0.6, 1]], [[0.02, 1], [0.6, 0]]],
  'Т': [0.74, [[0.31, 0], [0.31, 1]], [[0.0, 1], [0.62, 1]]], 'І': [0.32, [[0.1, 0], [0.1, 1]]], 'Ї': [0.4, [[0.14, 0], [0.14, 1]]],
  'В': [0.76, [[0.07, 0], [0.07, 1], [0.42, 1], [0.54, 0.9], [0.54, 0.64], [0.42, 0.53], [0.07, 0.53]], [[0.42, 0.53], [0.58, 0.4], [0.58, 0.13], [0.45, 0], [0.07, 0]]],
  'К': [0.76, [[0.07, 0], [0.07, 1]], [[0.58, 1], [0.12, 0.48], [0.6, 0]]], 'У': [0.74, [[0.02, 1], [0.33, 0.36]], [[0.62, 1], [0.22, 0], [0.05, 0]]],
  'Ш': [1.0, [[0.07, 1], [0.07, 0], [0.82, 0], [0.82, 1]], [[0.445, 0], [0.445, 1]]], 'О': [0.84, [[0.2, 0], [0.5, 0], [0.64, 0.2], [0.64, 0.8], [0.5, 1], [0.2, 1], [0.06, 0.8], [0.06, 0.2], [0.2, 0]]],
  'Ф': [0.9, [[0.38, 0], [0.38, 1]], [[0.16, 0.25], [0.6, 0.25], [0.7, 0.4], [0.7, 0.7], [0.6, 0.85], [0.16, 0.85], [0.06, 0.7], [0.06, 0.4], [0.16, 0.25]]], ' ': [0.4],
};
export const textWidth = (text, H) => [...text].reduce((s, c) => s + GLYPH[c][0] * H, 0);
// P: a wall plane; the text starts at s0 and stands on a0; t: half the thickness of a stroke
export function lettering(m, P, text, s0, a0, H, q0, q1, col, side = col, t = 0.085) {
  for (const c of text) {
    const [advance, ...lines] = GLYPH[c], T = t * H;
    for (const l of lines) for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1], [bx, by] = l[i], d = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / d * T, ny = (bx - ax) / d * T, ex = (bx - ax) / d * T * 0.9, ey = (by - ay) / d * T * 0.9;
      const A = [s0 + ax * H - ex, a0 + T + ay * (H - 2 * T) - ey], B = [s0 + bx * H + ex, a0 + T + by * (H - 2 * T) + ey];
      const Q = [[A[0] - nx, A[1] - ny], [B[0] - nx, B[1] - ny], [B[0] + nx, B[1] + ny], [A[0] + nx, A[1] + ny]];
      for (const q of [q0, q1]) m.quad(...Q.map(([s, a]) => P.p(s, a, q)), col);
      for (let k = 0; k < 4; k++) { const e = Q[k], g = Q[(k + 1) % 4]; m.quad(P.p(...e, q0), P.p(...g, q0), P.p(...g, q1), P.p(...e, q1), side); }
    }
    if (c === 'Ї') for (const x of [0, 0.28]) P.slab(Array.from({ length: 10 }, (_, i) => [s0 + x * H + Math.cos(i * Math.PI / 5) * T * 1.15, a0 + 1.13 * H + Math.sin(i * Math.PI / 5) * T * 1.15]), q0, q1, col);
    s0 += advance * H;
  }
}

// «Я ♥ ПЛАХТІЇВКУ» on the wall along the park, seen from the eastern square.
function letters(m, height) {
  const a = [-264.3, 617.6], b = [-272, 638.6], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const y = Math.max(height(...a), height(...b)), f = frame(a[0], a[1], ang), plane = wallPlanes(m, (u, v, h) => f(u, v, y + h)), P = plane(0, 0, Math.PI / 2);
  m.gy = y;
  const w = f(L / 2, -0.1, 0);
  m.box(w[0], w[2], L, 0.4, ang, y - 1.2, y + 0.62, '#4a2a27', '#e9e7e1');
  m.box(w[0], w[2], L + 0.06, 0.46, ang, y + 0.62, y + 0.7, '#e9e7e1');
  const H = 1.25, W = '#f1f1ee', S = '#cfd0cd', s0 = 3.2, a0 = 0.74, h = s0 + 1.05;
  lettering(m, P, 'Я', s0, a0, H, -0.24, 0.02, W, S);
  // the heart: blue above, yellow below, a white dove
  const heart = Array.from({ length: 40 }, (_, i) => { const t = i / 40 * Math.PI * 2, x = 16 * Math.sin(t) ** 3, z = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); return [h + 0.78 + x * 0.049, a0 + 0.86 + z * 0.047]; });
  const cut = a0 + 0.72, half = (keep) => heart.map(([s, e]) => [s, keep > 0 ? Math.max(e, cut) : Math.min(e, cut)]);
  for (const [k, col] of [[1, '#2459a6'], [-1, '#f0c62f']]) { const pts = half(k), c = [h + 0.78, k > 0 ? cut + 0.2 : cut - 0.2]; for (const q of [-0.2, 0.04]) for (let i = 0; i < 40; i++) m.tri(P.p(...c, q), P.p(...pts[i], q), P.p(...pts[(i + 1) % 40], q), col); }
  heart.forEach((p, i) => m.quad(P.p(...p, -0.2), P.p(...heart[(i + 1) % 40], -0.2), P.p(...heart[(i + 1) % 40], 0.04), P.p(...p, 0.04), p[1] > cut ? '#1d4a8c' : '#c9a322'));
  const dove = (pts) => P.face(pts.map(([s, e]) => [h + 0.78 + s, a0 + 0.8 + e]), 0.05, W);
  dove([[-0.42, 0.02], [-0.2, -0.08], [0.12, -0.05], [0.3, 0.14], [0.1, 0.12], [-0.12, 0.1]]); dove([[-0.14, 0.08], [0.06, 0.1], [0.04, 0.42], [-0.08, 0.5]]); dove([[-0.02, 0.1], [0.12, 0.1], [0.26, 0.4], [0.16, 0.42]]);
  lettering(m, P, 'ПЛАХТІЇВКУ', h + 1.85, a0, H, -0.24, 0.02, W, S);
}

// Summer stage on the western square: a shell open to the monument.
function stage(m, height) {
  const ang = 1.895, x = -566.4, z = 472.4, f = frame(x, z, ang), y = height(x, z), at = (u, v, h) => f(u, v, y + h);
  m.gy = y;
  const box = (u0, u1, v0, v1, a, b, col, top) => { const p = f((u0 + u1) / 2, (v0 + v1) / 2, 0); m.box(p[0], p[2], u1 - u0, v1 - v0, ang, y + a, y + b, col, top); };
  const WHITE = '#e7e6e0', IN = '#d9dcda', BLUE = '#bfd4d8', OUT = '#6a747b', A = 5.6, D = 5.2, C = 2.7, FL = 0.95, SP = 3.35;
  box(-6.6, 6.6, -D + 0.3, 2.4, -0.6, FL, '#8b8a84', '#b9b2a6');
  const front = wallPlanes(m, at)(0, 2.4, Math.PI / 2);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 40; i++) { // pebbles printed on the tiles of the front
    const s = -6.4 + (i + (r % 2) / 2) * 0.325, e = 0.13 + r * 0.29, k = (i * 7 + r * 5) % 4;
    if (s < 6.5) front.face(Array.from({ length: 7 }, (_, j) => [s + Math.cos(j * 0.9) * 0.13, e + Math.sin(j * 0.9) * 0.105]), 0.012, ['#a9a59b', '#c4c0b6', '#7c7a74', '#938c80'][k]);
  }
  const N = 20, M = 8, wall = (t, k = 0) => [(A + k) * Math.cos(t), -(D + k) * Math.sin(t)];
  for (let i = 0; i < N; i++) {
    const t0 = i * Math.PI / N, t1 = t0 + Math.PI / N, [u0, v0] = wall(t0), [u1, v1] = wall(t1), door = i === 2 || i === 3, h = door ? FL + 2.05 : FL;
    if (door) m.quad(at(u0, v0, FL), at(u1, v1, FL), at(u1, v1, h), at(u0, v0, h), '#26292b');
    m.quad(at(u0, v0, h), at(u1, v1, h), at(u1, v1, SP), at(u0, v0, SP), BLUE);
    const [p0, q0] = wall(t0, 0.25), [p1, q1] = wall(t1, 0.25);
    m.quad(at(p0, q0, -0.6), at(p1, q1, -0.6), at(p1, q1, SP), at(p0, q0, SP), WHITE);
    for (let j = 0; j < M; j++) {
      const a0 = j * Math.PI / 2 / M, a1 = a0 + Math.PI / 2 / M, s = (t, a, k) => at((A + k) * Math.cos(t) * Math.cos(a), -(D + k) * Math.sin(t) * Math.cos(a), SP + (C + k) * Math.sin(a));
      m.quad(s(t0, a0, 0), s(t1, a0, 0), s(t1, a1, 0), s(t0, a1, 0), IN);
      m.quad(s(t0, a0, 0.25), s(t1, a0, 0.25), s(t1, a1, 0.25), s(t0, a1, 0.25), OUT);
    }
  }
  for (let j = 0; j < 24; j++) { // rim of the arch
    const e = (k, j_) => [Math.cos(j_ * Math.PI / 24) * (A + k), SP + Math.sin(j_ * Math.PI / 24) * (C + k)];
    const [a, b, c, d] = [e(-0.05, j), e(-0.05, j + 1), e(0.4, j + 1), e(0.4, j)];
    for (const v of [0.35, -0.1]) m.quad(at(a[0], v, a[1]), at(b[0], v, b[1]), at(c[0], v, c[1]), at(d[0], v, d[1]), WHITE);
    m.quad(at(a[0], -0.1, a[1]), at(b[0], -0.1, b[1]), at(b[0], 0.35, b[1]), at(a[0], 0.35, a[1]), '#d3d3cd');
    m.quad(at(d[0], -0.1, d[1]), at(c[0], -0.1, c[1]), at(c[0], 0.35, c[1]), at(d[0], 0.35, d[1]), '#d3d3cd');
  }
  for (const s of [-1, 1]) {
    box(s * 6.15 - 0.55, s * 6.15 + 0.55, -0.6, 0.75, -0.6, SP - 0.1, WHITE);
    box(s * 6.15 - 0.72, s * 6.15 + 0.72, -0.75, 0.95, SP - 0.1, SP + 0.16, '#f1f0ea');
    box(s * 8.35 - 1.65, s * 8.35 + 1.65, -3.1, 0.2, -0.6, 3.1, WHITE, '#d9d8d2'); box(s * 8.35 - 1.75, s * 8.35 + 1.75, -3.2, 0.3, 3.0, 3.16, '#f1f0ea');
  }
}

// Stand of the football club, goals, benches.
function stadium(m, o, pitch, height) {
  if (pitch) {
    const [x, z, L, W, ang] = pitch, f = frame(x, z, ang);
    for (const s of [-1, 1]) {
      const at = (u, v, h) => { const p = f(s * u, v, 0); return [p[0], height(p[0], p[2]) + h, p[2]]; }, e = L / 2, w = 3.66;
      m.gy = height(...((p) => [p[0], p[2]])(f(s * e, 0, 0)));
      for (const v of [-w, w]) { m.limb(at(e, v, -0.2), at(e, v, 2.44), 0.06, 0.06, '#eef0ef', 6); m.limb(at(e, v, 2.44), at(e + 1.6, v, 0), 0.03, 0.03, '#c9cccb', 5); }
      m.limb(at(e, -w, 2.44), at(e, w, 2.44), 0.06, 0.06, '#eef0ef', 6); m.limb(at(e + 1.6, -w, 0.05), at(e + 1.6, w, 0.05), 0.03, 0.03, '#c9cccb', 5);
    }
  }
  for (const [ax, az, bx, bz] of o.benches) for (const row of [0, 0.9]) {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / 5), s = Math.sign(ax + 1450);
    for (let i = 0; i < n; i++) {
      const p = [ax + s * row, az + (bz - az) * i / n], q = [ax + s * row, az + (bz - az) * (i + 0.96) / n], c = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], y = height(...c);
      m.gy = y;
      m.box(c[0], c[1], 0.3, Math.abs(q[1] - p[1]), 0, y + 0.38, y + 0.44, '#8fa3a6');
      for (const e of [p, q]) m.box(e[0], e[1], 0.08, 0.08, 0, y - 0.3, y + 0.38, '#8a8d8c');
    }
  }
  const x = -1499, z = 103.6, f = frame(x, z, -Math.PI / 2), y = height(x, z), at = (u, v, h) => f(u, v, y + h), plane = wallPlanes(m, at);
  m.gy = y;
  const G = '#c4c2b9', CREAM = '#dcd5a8', DARK = '#3a3c3b', YEL = '#e0b52c', BLUE = '#5f9cb8';
  const box = (u0, u1, v0, v1, a, b, col, top) => { const p = f((u0 + u1) / 2, (v0 + v1) / 2, 0); m.box(p[0], p[2], u1 - u0, v1 - v0, -Math.PI / 2, y + a, y + b, col, top); };
  box(-4, 4, -5.3, 3.4, -0.5, 2.75, CREAM);
  box(-6.3, -4, -5.3, 1.8, -0.5, 3.35, G, '#a9a79f'); box(4, 5.8, -5.3, 1.8, -0.5, 3.6, G, '#a9a79f');
  box(-4.1, 4.1, -5.3, 5.2, 2.75, 2.95, BLUE, '#a9a79f');
  for (const u of [-3.85, -1.65, 1.25, 3.85]) box(u - 0.07, u + 0.07, 4.95, 5.09, -0.3, 2.75, YEL);
  const front = plane(0, 5.2, Math.PI / 2), low = plane(0, 3.4, Math.PI / 2);
  for (const [a, b, c, d] of [[-4.1, 4.1, 2.95, 4.35], [-4.1, 4.1, 5.95, 6.3], [-4.1, -3.65, 4.35, 5.95], [-1.5, -0.95, 4.35, 5.95], [0.85, 1.4, 4.35, 5.95], [3.35, 4.1, 4.35, 5.95]]) front.bar(a, b, c, d, -0.25, 0, G);
  front.rect(-3.65, 3.35, 4.35, 5.95, -2.2, DARK);
  for (const s of [-1, 1]) { const P = plane(s * 4.1, 0, s > 0 ? 0 : Math.PI); P.rect(-5.2, 5.3, 2.95, 6.3, 0, G); }
  plane(0, -5.3, -Math.PI / 2).rect(-4.1, 4.1, 2.95, 6.3, 0, G);
  for (const [v, k] of [[5.75, 0], [-5.6, 0]]) m.tri(at(-4.5, v - Math.sign(v) * 0.3, 6.25), at(4.5, v - Math.sign(v) * 0.3, 6.25), at(0, v - Math.sign(v) * 0.3, 7.7), '#d9d8d2');
  for (const s of [-1, 1]) m.quad(at(s * 4.7, -5.8, 6.2), at(s * 4.7, 5.9, 6.2), at(0, 5.9, 7.8), at(0, -5.8, 7.8), '#9b9d98');
  lettering(m, front, 'ФК ПЛАХТІЇВКА', -3.2, 3.25, 0.62, 0.004, 0.012, '#eceae3', '#eceae3', 0.1);
  low.rect(1.9, 2.8, 0, 2.05, 0.02, '#c79a28'); low.rect(-2.7, -1.7, 1.0, 2.2, 0.02, '#4a4d4c'); for (let i = 0; i < 5; i++) low.rect(-2.7 + i * 0.25, -2.67 + i * 0.25, 1.0, 2.2, 0.03, '#23282a');
  // iron stairs up the southern side
  for (const v of [2.4, 3.3]) { m.limb(at(-7.4, v, 0), at(-4.1, v, 2.95), 0.05, 0.05, BLUE, 5); m.limb(at(-7.4, v, 0.95), at(-4.1, v, 3.9), 0.025, 0.025, BLUE, 5); for (let i = 0; i <= 4; i++) m.limb(at(-7.4 + i * 0.825, v, i * 0.7375), at(-7.4 + i * 0.825, v, 0.95 + i * 0.7375), 0.02, 0.02, BLUE, 4); }
  for (let i = 1; i < 14; i++) { const u = -7.4 + i * 3.3 / 14, h = i * 2.95 / 14; m.quad(at(u, 2.4, h), at(u, 3.3, h), at(u + 0.26, 3.3, h), at(u + 0.26, 2.4, h), '#7d8f96'); }
}

// Substation 35/10 kV: gantries, two transformers, a row of cabinets, a mesh fence.
function substation(m, ring, height) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), y = height((x0 + x1) / 2, (z0 + z1) / 2), GREY = '#a3a8a7', C = '#c6c4bb';
  m.gy = y;
  for (let i = 0; i < 4; i++) {
    const a = ring[i], b = ring[(i + 1) % 4], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3), at = (k, h) => { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; return [p[0], height(...p) + h, p[1]]; };
    for (let k = 0; k < n; k++) {
      m.limb(at(k, -0.4), at(k, 2.1), 0.05, 0.05, '#7e8583', 5);
      for (const h of [0.15, 1.1, 2.0]) m.limb(at(k, h), at(k + 1, h), 0.018, 0.018, '#8b918f', 4);
      for (let j = 0; j < 10; j++) { m.limb(at(k + j / 10, 0.15), at(k + (j + 1) / 10, 2.0), 0.006, 0.006, '#8b918f', 3); m.limb(at(k + (j + 1) / 10, 0.15), at(k + j / 10, 2.0), 0.006, 0.006, '#8b918f', 3); }
    }
  }
  const gantry = (x, za, zb, h) => { // two posts, a beam, strings of insulators
    for (const z of [za, zb]) m.box(x, z, 0.3, 0.3, 0, y - 0.5, y + h, C);
    m.box(x, (za + zb) / 2, 0.22, zb - za + 0.6, 0, y + h - 0.3, y + h, C);
    for (let k = 0; k < 3; k++) { const z = za + (zb - za) * (k + 1) / 4; for (let j = 0; j < 4; j++) m.lathe(x, z, y + h - 0.5 - j * 0.16, [[0.03, 0.12], [0.11, 0.05], [0.11, 0], [0.03, 0.02]], 8, '#6d4b3a'); }
  };
  gantry(-1339.5, 134, 142, 7.5); gantry(-1339.5, 145, 153, 7.5); gantry(-1331, 134, 142, 5.2); gantry(-1331, 145, 153, 5.2);
  for (const z of [138, 149]) {
    m.box(-1326.5, z, 3.4, 2.2, 0, y, y + 0.35, C); m.box(-1326.5, z, 2.7, 1.3, 0, y + 0.35, y + 2.4, GREY);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) m.box(-1327.6 + i * 0.44, z + s * 0.95, 0.07, 0.6, 0, y + 0.55, y + 2.2, '#8d9392');
    m.limb([-1327.5, y + 2.9, z], [-1325.6, y + 2.9, z], 0.28, 0.28, GREY, 10);
    for (let i = 0; i < 3; i++) m.lathe(-1327.3 + i * 0.8, z, y + 2.4, [[0.12, 0], [0.12, 0.1], [0.06, 0.12], [0.11, 0.3], [0.05, 0.5], [0.09, 0.62], [0.03, 0.8]], 8, '#6d4b3a');
  }
  m.box(-1321.5, 143.5, 1.6, 17, 0, y - 0.2, y + 0.3, C); m.box(-1321.5, 143.5, 1.25, 16, 0, y + 0.3, y + 2.5, '#b7bdb9', '#8f9593');
  for (let i = 0; i < 12; i++) m.box(-1322.14, 136.2 + i * 1.33, 0.02, 1.2, 0, y + 0.5, y + 2.3, '#a3aaa6');
}

export function works(m, film, data, height) {
  const o = data.works;
  letters(m, height);
  stage(m, height);
  if (!o) return;
  stadium(m, o.stadium, data.pitches.find((p) => p[2] * p[3] > 3000), height);
  substation(m, o.substation, height);
  for (const [ax, az, bx, bz, n, w] of o.hoppers) { // square bins on legs
    const ang = Math.atan2(bz - az, bx - ax), L = Math.hypot(bx - ax, bz - az) / n * 0.82;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = height(x, z), f = frame(x, z, ang), l = L / 2, v = w / 2;
      m.gy = y;
      for (const a of [-1, 1]) for (const b of [-1, 1]) { const p = f(a * (l - 0.1), b * (v - 0.1), 0); m.box(p[0], p[2], 0.14, 0.14, ang, y - 0.4, y + 2.4, '#8f9695'); m.quad(f(a * l, b * v, y + 2.4), f(a * l, 0, y + 2.4), f(a * 0.25, 0, y + 1.0), f(a * 0.25, b * 0.25, y + 1.0), '#a9b0af'); m.quad(f(a * l, b * v, y + 2.4), f(0, b * v, y + 2.4), f(0, b * 0.25, y + 1.0), f(a * 0.25, b * 0.25, y + 1.0), '#9aa1a0'); }
      m.box(x, z, L, w, ang, y + 2.4, y + 5.2, i % 3 ? '#ccd1d0' : '#d9dcda', '#b9bebd');
      m.box(x, z, L * 0.3, w * 0.3, ang, y + 5.2, y + 5.5, '#a7adac');
    }
  }
  for (const [ax, az, bx, bz, w] of o.greenhouses) { // film over hoops
    const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax), f = frame(ax, az, ang), n = Math.round(L / 2), h = 2.5;
    const at = (i, a) => { const p = f(L * i / n, Math.cos(a) * w / 2, 0); return [p[0], height(p[0], p[2]) + Math.sin(a) * h, p[2]]; };
    m.gy = film.gy = height(ax, az);
    for (let i = 0; i <= n; i++) for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 8, b = a + Math.PI / 8;
      m.limb(at(i, a), at(i, b), 0.02, 0.02, '#9aa3a4', 4);
      if (i < n) film.quad(at(i, a), at(i + 1, a), at(i + 1, b), at(i, b), '#d5e1e6');
    }
    for (const i of [0, n]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 8, c = f(L * i / n, 0, 0); film.tri([c[0], height(c[0], c[2]), c[2]], at(i, a), at(i, a + Math.PI / 8), '#cfdbe0'); }
  }
}
