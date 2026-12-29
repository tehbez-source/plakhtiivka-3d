// Yard of kindergarten No. 2: things seen on the photos of 2021 and in the film "Моя Плахтіївка" (56:26-57:28):
// the green railing with a white handrail along the path, a rocking boat, a sandpit shaped as a boat and a rocket of bent
// rods before the porch, the six-sided summer-house in the back yard (a light spot on both satellite pictures).
import { frame } from './mesher.js';
import { connectedElevations } from './big-buildings.js';
import { wallPlanes } from './plane.js';

const BRIGHT = ['#d9b52e', '#3f9a56', '#6a4fb0', '#b4602d', '#3aa7b8', '#c8463a'];

export function kindergartenYard(m, { x: X, z: Z }, height, big) {
  streetFront(m, big);
  const at = (u, v) => [X + u, Z + v, height(X + u, Z + v)];
  const rod = (a, b, r, col, n = 6) => m.limb(a, b, r, r, col, n);

  { // railing: low green sections between posts, white handrail
    const a = [-45.5, 7.9], b = [-13.5, 16.8], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 2.4);
    const P = (t) => { const [x, z, y] = at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); return (h) => [x, y + h, z]; };
    for (let i = 0; i <= n; i++) {
      const p = P(i / n), q = i < n && P((i + 1) / n);
      m.gy = p(0)[1];
      rod(p(-0.3), p(0.86), 0.045, '#1f5a43');
      if (!q) break;
      rod(p(0.88), q(0.88), 0.045, '#eceae3'); rod(p(0.2), q(0.2), 0.02, '#2f8566'); rod(p(0.68), q(0.68), 0.02, '#2f8566');
      for (let k = 1; k < 12; k++) { const c = P((i + k / 12) / n); rod(c(0.2), c(0.68), 0.011, '#2f8566', 3); }
    }
  }
  { // rocking boat on two bows
    const [x, z, y] = at(-35.6, 1.2), a = 0.5, c = Math.cos(a), s = Math.sin(a), f = (u, h, v) => [x + u * c - v * s, y + h, z + u * s + v * c];
    m.gy = y;
    const hull = [[-1.5, 0.95, 0.12], [-1.1, 0.5, 0.42], [-0.4, 0.22, 0.52], [0.4, 0.22, 0.52], [1.1, 0.5, 0.42], [1.5, 0.95, 0.12]];
    hull.forEach(([u, h, w], i) => {
      const nx = hull[i + 1]; if (!nx) return;
      const col = i === 2 ? '#2f7fc4' : '#3d9d63', top = (p) => 0.86 + 0.1 * Math.abs(p[0]) / 1.5;
      m.quad(f(u, h, -w), f(nx[0], nx[1], -nx[2]), f(nx[0], nx[1], nx[2]), f(u, h, w), col);
      for (const q of [-1, 1]) m.quad(f(u, h, q * w), f(nx[0], nx[1], q * nx[2]), f(nx[0], Math.max(top(nx), nx[1]), q * nx[2]), f(u, Math.max(top([u]), h), q * w), col);
    });
    for (const u of [-0.75, 0.75]) { m.quad(f(u - 0.17, 0.62, -0.45), f(u + 0.17, 0.62, -0.45), f(u + 0.17, 0.62, 0.45), f(u - 0.17, 0.62, 0.45), '#d8a92f'); for (const q of [-1, 1]) rod(f(u * 0.45, 0.8, q * 0.45), f(u * 0.45, 1.25, q * 0.45), 0.025, '#3aa36a'); rod(f(u * 0.45, 1.25, -0.45), f(u * 0.45, 1.25, 0.45), 0.025, '#3aa36a'); }
    for (const q of [-0.4, 0.4]) { let last = null; for (let i = 0; i <= 8; i++) { const t = -1 + i / 4, p = f(t * 1.25, 0.05 + 0.32 * t * t, q); if (last) rod(last, p, 0.03, '#4a5a86'); last = p; } }
  }
  { // sandpit: a boat with a green side and a red bow
    const [x, z, y] = at(-37.2, 6.0), a = 0.28, c = Math.cos(a), s = Math.sin(a), f = (u, h, v) => [x + u * c - v * s, y + h, z + u * s + v * c];
    m.gy = y;
    const ring = [[-1.3, -0.6], [0.8, -0.6], [1.7, 0], [0.8, 0.6], [-1.3, 0.6]];
    ring.forEach(([u, v], i) => { const [p, q] = ring[(i + 1) % 5]; m.quad(f(u, -0.2, v), f(p, -0.2, q), f(p, 0.55, q), f(u, 0.55, v), i === 1 || i === 2 ? '#c4492c' : '#2f7d55'); });
    for (let i = 1; i < 4; i++) m.tri(f(ring[0][0], 0.35, ring[0][1]), f(ring[i][0], 0.35, ring[i][1]), f(ring[i + 1][0], 0.35, ring[i + 1][1]), '#cdb68a');
    for (const v of [-0.6, 0.6]) rod(f(0.1, 0.5, v), f(0.1, 0.95, v), 0.025, '#e0952e');
    rod(f(0.1, 0.95, -0.6), f(0.1, 0.95, 0.6), 0.025, '#e0952e');
  }
  { // a rocket lying on its side: hoops and long rods, a red nose
    const [x, z, y] = at(-34.2, -1.9), a = 1.75, c = Math.cos(a), n = Math.sin(a), f = (u, h, v) => [x + u * c - v * n, y + 0.62 + h, z + u * n + v * c];
    m.gy = y;
    const R = (u) => 0.55 * Math.sqrt(Math.max(0, 1 - ((u - 0.2) / 1.75) ** 2)) + 0.03;
    for (let i = 0; i < 8; i++) {
      const w = i * Math.PI / 4; let last = null;
      for (let k = 0; k <= 8; k++) { const u = -1.3 + k * 0.4, q = f(u, Math.sin(w) * R(u), Math.cos(w) * R(u)); if (last) rod(last, q, 0.014, BRIGHT[i % 6], 4); last = q; }
    }
    for (const u of [-0.9, 0.1, 1.1]) for (let i = 0; i < 12; i++) { const q = (k) => f(u, Math.sin(k * Math.PI / 6) * R(u), Math.cos(k * Math.PI / 6) * R(u)); rod(q(i), q(i + 1), 0.016, '#3f9a7c', 4); }
    for (const u of [-0.9, 1.1]) for (const v of [-0.3, 0.3]) rod(f(u, -0.45, v), f(u, -0.8, v * 1.3), 0.02, '#5a4fa0', 4);
    for (const k of [0, 1, 2]) rod(f(-1.3, 0, 0), f(-1.75, Math.sin(k * 2.09 + 1.57) * 0.6, Math.cos(k * 2.09 + 1.57) * 0.6), 0.016, '#6a4fb0', 4);
    const q = f(1.98, 0, 0); m.ball(q[0], q[1], q[2], 0.17, 0.17, '#b8402f', 12);
  }
  { // summer-house: six posts, a yellow and green tent roof, coloured rails
    const [x, z, y] = at(13.2, 11.4), R = 1.9, q = (i, r, h) => [x + Math.cos(i * Math.PI / 3) * r, y + h, z + Math.sin(i * Math.PI / 3) * r];
    m.gy = y;
    m.prism(x, z, R + 0.1, R + 0.1, y - 0.3, y + 0.1, 6, '#b5afa3', 0, true);
    for (let i = 0; i < 6; i++) {
      rod(q(i, R, 0), q(i, R, 2.3), 0.04, i % 2 ? '#8f7cc0' : '#7bb3a0');
      m.tri(q(i, R + 0.35, 2.22), q(i + 1, R + 0.35, 2.22), q(0, 0, 3.35), i % 3 ? '#e3d23c' : '#2f9a5b');
      if (i === 1) continue;                                                                      // way in
      rod(q(i, R, 0.95), q(i + 1, R, 0.95), 0.03, '#3a9f8c');
      for (let k = 1; k < 10; k++) { const a = q(i, R, 0.12), b = q(i + 1, R, 0.12), p = (h) => [a[0] + (b[0] - a[0]) * k / 10, y + h, a[2] + (b[2] - a[2]) * k / 10]; rod(p(0.12), p(0.95), 0.014, BRIGHT[(i + k) % 6], 3); }
      const s0 = q(i, R - 0.15, 0.48), s1 = q(i + 1, R - 0.15, 0.48), t0 = q(i, R - 0.55, 0.48), t1 = q(i + 1, R - 0.55, 0.48);
      m.quad(s0, s1, t1, t0, '#c98a2e');
    }
  }
}

// The street front: pebble-dash between white friezes, pairs of arched windows and a porch with three arches under its own
// hipped roof, a little higher than the main one. Measured on two photos of 2021; u runs south along the wall, v to the street.
function streetFront(m, big) {
  const parts = big.find((b) => b.id === 'kg2').parts, main = parts[0], { floor } = connectedElevations(parts)[0];
  const f = frame(main.x, main.z, main.ang), at = (u, v, y) => f(u, v, floor + y), plane = wallPlanes(m, at);
  m.gy = floor;
  const TRIM = '#ece7db', WALL = main.wallc, DASH = '#a7967e', DARK = '#4d443b', ROOF = main.roofc, GLASS = '#26343d', W = main.W / 2, L = main.L / 2, E = main.eave;
  const wall = plane(0, W + 0.02, Math.PI / 2), pu = -1.0, hw = 5.0, D = 2.5;   // s of this plane runs along +u
  const spans = [[-L, pu - hw], [pu + hw, L]];
  const diamonds = (P, a, b, y, r) => { const n = Math.round((b - a) / (2.1 * r)); for (let i = 0; i < n; i++) { const s = a + (i + 0.5) * (b - a) / n; P.slab([[s - r, y], [s, y - r], [s + r, y], [s, y + r]], 0.03, 0.08, '#cfc6b3'); } };
  const window = (s, w, a0, a1) => { // arched, white frame with a mullion and a transom
    const spring = a1 - w;
    wall.band(wall.arch(s, 2.98, spring, w + 0.27, 0, 9), wall.arch(s, 2.98, spring, w, 0, 9), 0, 0.09, TRIM);
    for (const k of [-1, 1]) wall.bar(s + k * (w + 0.13) - 0.13, s + k * (w + 0.13) + 0.13, a0, 2.98, 0, 0.09, TRIM);
    wall.fill(wall.arch(s, a0, spring, w, 0, 9), 0.03, GLASS);
    for (const [x0, x1, y0, y1] of [[-w, -w + 0.07, a0, spring], [w - 0.07, w, a0, spring], [-0.035, 0.035, a0, spring], [-w, w, a0, a0 + 0.07], [-w, w, spring - 0.04, spring + 0.04]]) wall.bar(s + x0, s + x1, y0, y1, 0.03, 0.07, '#f4f2ec');
  };
  for (const [a, b] of spans) {
    wall.rect(a, b, 0.85, 4.05, 0.004, DASH);
    wall.bar(a, b, 4.02, 4.14, 0, 0.1, TRIM); wall.rect(a, b, 4.14, E - 0.12, 0.02, TRIM); diamonds(wall, a + 0.1, b - 0.1, (4.14 + E - 0.12) / 2, 0.2);
    wall.bar(a, b, 1.6, 1.66, 0, 0.04, TRIM);
  }
  // window pairs: distance from the nearer corner of the building, half widths
  const pairs = [[1, 11.8, 0.8, 0.58, 3.62], [1, 7.35, 0.7, 0.47, 3.42], [-1, 12.0, 0.8, 0.58, 3.62], [-1, 8.0, 0.7, 0.47, 3.42]], covered = [];
  for (const [side, c, d, w, a1] of pairs) {
    const s0 = side * c;
    for (const k of [-1, 1]) window(s0 + k * d, w, 1.78, a1);
    wall.bar(s0 - d - w - 0.45, s0 + d + w + 0.45, 1.6, 1.78, 0, 0.2, TRIM);
    covered.push([s0 - d - w - 0.27, s0 + d + w + 0.27]);
  }
  for (const [a, b] of spans) { // white band with teeth between the windows
    let x = a;
    for (const [c0, c1] of [...covered.filter(([p]) => p > a - 0.5 && p < b).sort((p, q) => p[0] - q[0]), [b, b]]) {
      if (c0 - x > 0.15) { wall.bar(x, c0, 2.94, 3.18, 0, 0.09, TRIM); for (let s = x + 0.08; s < c0 - 0.06; s += 0.14) wall.rect(s, s + 0.05, 2.97, 3.08, 0.095, '#c3bba9'); }
      x = c1;
    }
  }
  wall.bar(3.0 + 6.55, 3.0 + 7.1, 3.42, 3.92, 0.004, 0.05, '#2b3f9a');                                   // blue plaque between the pairs

  // ---- the porch
  const V = W + D, EP = 5.35, floorY = 0.95, front = plane(pu, V, Math.PI / 2), pier = 0.62, open = (2 * hw - 4 * pier) / 6;
  const box = (u0, u1, v0, v1, a, b, col, top) => { const p = f((u0 + u1) / 2, (v0 + v1) / 2, 0); m.box(p[0], p[2], u1 - u0, v1 - v0, main.ang, floor + a, floor + b, col, top); };
  box(pu - hw, pu + hw, W, V, -0.8, floorY, WALL, '#aaa59a');
  for (let i = 1; i <= 5; i++) box(pu - hw + 0.9, pu + hw - 0.9, V, V + i * 0.32, -0.8, floorY - i * 0.16, '#a9a498', '#c2beb3');
  // a wall with an arched opening: the face around it and the inside of the arch
  const arcade = (P, s, half, r, y0, spring, thick, col) => {
    const n = 12, top = 4.4, pt = (i) => { const t = Math.PI * i / n; return [s + Math.cos(t) * r, spring + Math.sin(t) * r]; };
    for (const q of [0, -thick]) {
      for (const k of [-1, 1]) P.rect(Math.min(s + k * r, s + k * half), Math.max(s + k * r, s + k * half), 0.0, spring, q, col);
      if (y0 > 0) P.rect(s - r, s + r, 0, y0, q, col);
      for (let i = 0; i < n; i++) { const [a, b] = [pt(i), pt(i + 1)], X = (x) => s + Math.max(-1, Math.min(1, (x - s) / r)) * half; m.quad(P.p(...a, q), P.p(X(a[0]), top, q), P.p(X(b[0]), top, q), P.p(...b, q), col); }
      for (const k of [-1, 1]) m.tri(P.p(s + k * r, spring, q), P.p(s + k * half, spring, q), P.p(s + k * half, top, q), col);
    }
    for (let i = 0; i < n; i++) { const [a, b] = [pt(i), pt(i + 1)]; m.quad(P.p(...a, 0), P.p(...b, 0), P.p(...b, -thick), P.p(...a, -thick), TRIM); }
    for (const k of [-1, 1]) m.quad(P.p(s + k * r, y0, 0), P.p(s + k * r, spring, 0), P.p(s + k * r, spring, -thick), P.p(s + k * r, y0, -thick), col);
  };
  for (const i of [-1, 0, 1]) arcade(front, i * (2 * open + pier), open + pier / 2, open, floorY, 3.15, 0.5, WALL);
  for (const k of [-1, 1]) front.rect(Math.min(k * hw, k * (hw - pier / 2)), Math.max(k * hw, k * (hw - pier / 2)), 0, 4.4, 0, WALL);
  for (const i of [-1.5, -0.5, 0.5, 1.5]) {
    const s = i * (2 * open + pier), a = s - pier / 2, b = s + pier / 2;
    front.bar(a - 0.02, b + 0.02, floorY, 1.3, 0, 0.05, DARK); front.rect(a, b, 1.3, 2.88, 0.006, DASH);
    front.bar(a - 0.05, b + 0.05, 2.88, 3.0, -0.5, 0.07, TRIM); front.bar(a - 0.1, b + 0.1, 3.0, 3.15, -0.52, 0.12, TRIM);
  }
  for (const k of [-1, 1]) {
    const P = plane(pu + k * hw, W + D / 2, k > 0 ? 0 : Math.PI);
    arcade(P, 0, D / 2, 0.8, 2.05, 3.15, 0.4, WALL);
    P.band(P.arch(0, 2.05, 3.15, 0.95, 0, 9), P.arch(0, 2.05, 3.15, 0.8, 0, 9), 0, 0.05, TRIM);
    P.bar(-D / 2, D / 2, 1.6, 1.66, 0, 0.04, TRIM); P.rect(-D / 2, D / 2, -0.6, 0.85, 0.02, DARK);
    P.bar(-D / 2, D / 2, 4.36, 4.5, 0, 0.1, TRIM); P.rect(-D / 2, D / 2, 4.5, EP, 0.03, TRIM);
    for (let s = -D / 2 + 0.25; s < D / 2 - 0.1; s += 0.42) P.band(P.arch(s, 4.72, 4.9, 0.17, 0, 4), P.arch(s, 4.72, 4.9, 0.13, 0, 4), 0.03, 0.06, '#cfc6b3');
  }
  front.bar(-hw, hw, 4.36, 4.5, 0, 0.1, TRIM); front.rect(-hw, hw, 4.5, EP, 0.03, TRIM);
  for (let s = -hw + 0.25; s < hw - 0.1; s += 0.42) front.band(front.arch(s, 4.72, 4.9, 0.17, 0, 4), front.arch(s, 4.72, 4.9, 0.13, 0, 4), 0.03, 0.06, '#cfc6b3');
  for (let s = -hw + 0.08; s < hw; s += 0.16) front.rect(s, s + 0.06, 4.39, 4.46, 0.105, '#c3bba9');
  // back wall of the porch: a double door and two tall arched windows; ceiling
  wall.rect(pu - hw, pu + hw, floorY, 4.4, 0.006, '#cbbfa8');
  wall.bar(pu - 0.85, pu + 0.85, floorY, 3.3, 0, 0.08, TRIM); wall.rect(pu - 0.7, pu + 0.7, floorY, 3.15, 0.09, '#c9c4b8'); wall.rect(pu - 0.015, pu + 0.015, floorY, 3.15, 0.095, '#8d877b');
  for (const k of [-1, 1]) { wall.fill(wall.arch(pu + k * 3.1, 1.75, 2.95, 0.5, 0, 8), 0.03, GLASS); wall.band(wall.arch(pu + k * 3.1, 1.75, 2.95, 0.7, 0, 8), wall.arch(pu + k * 3.1, 1.75, 2.95, 0.5, 0, 8), 0.006, 0.07, TRIM); }
  m.quad(at(pu - hw, W, 4.42), at(pu + hw, W, 4.42), at(pu + hw, V, 4.42), at(pu - hw, V, 4.42), '#d6d0c2');
  // hipped roof with flared eaves, its ridge runs back into the main roof
  const o = 0.6, y1 = EP + 0.35, ridge = E + main.rise + 0.05, y2 = EP + 0.02;
  const lo = [[pu - hw - o, V + o], [pu + hw + o, V + o]], mid = [[pu - hw + 0.35, V - 0.35], [pu + hw - 0.35, V - 0.35]], tip = [pu, V - 3.6], back = -0.4;
  const Q = (p, y) => at(p[0], p[1], y), side = (k, y, i) => at(i[k][0], back, y);
  m.quad(Q(lo[0], y2), Q(lo[1], y2), Q(mid[1], y1), Q(mid[0], y1), ROOF); m.tri(Q(mid[0], y1), Q(mid[1], y1), at(...tip, ridge), ROOF);
  for (const k of [0, 1]) {
    const w0 = W + 0.5;                                                                                     // the flare ends where the main roof begins
    m.quad(Q(lo[k], y2), at(lo[k][0], w0 - 0.9, y2), at(mid[k][0], w0 - 0.9, y1), Q(mid[k], y1), ROOF);
    m.quad(Q(mid[k], y1), side(k, y1, mid), at(pu, back, ridge), at(...tip, ridge), ROOF);
    m.limb(Q(mid[k], y1 + 0.03), at(...tip, ridge + 0.03), 0.07, 0.07, '#3f9d8a', 6); m.limb(Q(lo[k], y2 + 0.03), Q(mid[k], y1 + 0.03), 0.07, 0.07, '#3f9d8a', 6);
    m.limb(Q(lo[k], y2 - 0.04), at(lo[k][0], w0 - 0.5, y2 - 0.04), 0.07, 0.07, '#e4e2da', 6);
    m.quad(Q(lo[k], y2 - 0.02), at(lo[k][0], w0 - 0.5, y2 - 0.02), at(pu + (k ? hw : -hw), w0 - 0.5, y2 - 0.02), at(pu + (k ? hw : -hw), V, y2 - 0.02), '#d6d0c2');
  }
  m.limb(at(pu, back, ridge + 0.03), at(...tip, ridge + 0.03), 0.07, 0.07, '#3f9d8a', 6);
  m.limb(Q(lo[0], y2 - 0.04), Q(lo[1], y2 - 0.04), 0.07, 0.07, '#e4e2da', 6);
  m.quad(Q(lo[0], y2 - 0.02), Q(lo[1], y2 - 0.02), at(pu + hw, V, y2 - 0.02), at(pu - hw, V, y2 - 0.02), '#d6d0c2');
}
