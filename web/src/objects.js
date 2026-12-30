// Smaller objects of the village, modelled from photos and satellite imagery.
import { frame } from './mesher.js';
import { wallPlanes } from './plane.js';
import { onion, cross } from './landmarks.js';

// Posts and rails that read as a wire-mesh fence.
function meshFence(m, pts, y, h, col) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
    const n = Math.max(1, Math.round(L / 2.5));
    for (let k = 0; k <= n; k++) m.box(ax + (bx - ax) * k / n, az + (bz - az) * k / n, 0.09, 0.09, ang, y - 0.6, y + h, col);
    for (const f of [0.15, 0.55, 1]) m.box((ax + bx) / 2, (az + bz) / 2, L, 0.05, ang, y + h * f - 0.04, y + h * f + 0.04, col);
  }
}

// Gate of the church yard, measured on the frontal photo (church_gate_and_tower_lj.jpg): the width comes from the gap in
// the wall on the satellite pictures. s runs south along the wall, front faces the street.
export function churchPlot(data, m, gold, height) {
  const [ga, gb] = data.centre.gate;
  const x = (ga[0] + gb[0]) / 2, z = (ga[1] + gb[1]) / 2, ang = Math.atan2(gb[1] - ga[1], gb[0] - ga[0]), f = frame(x, z, ang), y = height(x, z) + 0.04;
  m.gy = gold.gy = y;
  const DASH = '#908a7c', PALE = '#c2b797', EDGE = '#5b5a55', ZINC = '#b9bec6', WHITE = '#efefec', IRON = '#26282a', ROSE = '#c98d78';
  const plane = wallPlanes(m, (u, v, h) => f(u, v, y + h)), out = plane(0, 0, Math.PI / 2), back = plane(0, 0, -Math.PI / 2);
  // s of `out` runs to the right for somebody in the street; of `back`, the other way
  const both = (fn) => { fn(out, 1); fn(back, -1); };
  // the middle: a gable over an arch, with three openings for the bells
  const T = 0.24, bells = [[-1.4, 0.34, 5.8, 0.36], [0, 0.49, 6.26, 0.6], [1.4, 0.34, 5.8, 0.36]];
  const top = (s) => Math.min(8.05, 6.8 + (2.05 - Math.abs(s)) * 0.79), panel = (s) => 5.8 + 1.52 * Math.sqrt(Math.max(0, 1 - (s / 2.02) ** 2));
  const marks = [-2.05, 2.05];
  for (let i = 0; i <= 16; i++) marks.push(-2 + i * 0.25);
  for (const [c, w] of bells) for (let i = 0; i <= 10; i++) marks.push(c - Math.cos(i * Math.PI / 10) * w);
  marks.sort((a, b) => a - b);
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1], b = marks[i], c = (a + b) / 2;
    if (b - a < 1e-4) continue;
    const hole = bells.find(([s, w]) => Math.abs(c - s) < w), over = (s) => (hole ? hole[2] + hole[3] * Math.sqrt(Math.max(0, 1 - ((s - hole[0]) / hole[1]) ** 2)) : 4.77);
    both((P, k) => {
      const quad = (l0, l1, h0, h1, q, col) => m.quad(P.p(k * a, l0, q), P.p(k * b, l1, q), P.p(k * b, h1, q), P.p(k * a, h0, q), col);
      quad(3.42, 3.42, 4.77, 4.77, T, PALE);
      quad(over(a), over(b), panel(a), panel(b), T, PALE);
      quad(panel(a), panel(b), top(a), top(b), T + 0.05, DASH);
      m.quad(P.p(k * a, panel(a), T), P.p(k * b, panel(b), T), P.p(k * b, panel(b), T + 0.05), P.p(k * a, panel(a), T + 0.05), EDGE);
    });
    const slab = (h0, h1, q, col) => m.quad(out.p(a, h0, -q), out.p(b, h1, -q), out.p(b, h1, q), out.p(a, h0, q), col);
    slab(3.42, 3.42, T, DASH); slab(top(a), top(b), T + 0.1, EDGE);
    if (hole) { slab(4.77, 4.77, T, PALE); slab(over(a), over(b), T, PALE); }
  }
  for (const [c, w, spring] of bells) {
    for (const s of [-w, w]) m.quad(out.p(c + s, 4.77, -T), out.p(c + s, 4.77, T), out.p(c + s, spring, T), out.p(c + s, spring, -T), PALE);
    const b = f(c, 0, 0), h = y + spring - 0.42, r = c ? 0.14 : 0.18;
    m.limb(out.p(c - w, spring + 0.02, 0), out.p(c + w, spring + 0.02, 0), 0.016, 0.016, IRON, 4);
    m.lathe(b[0], b[2], h, [[r, 0], [r * 0.78, r * 0.55], [r * 0.62, r * 1.5], [r * 0.35, r * 1.95], [0.02, r * 2.1]], 12, '#5d4a30');
  }
  // relief under the bells: a cross between two hollow brackets
  both((P) => {
    P.bar(-0.96, 0.96, 4.01, 4.2, T, T + 0.03, DASH); P.bar(-0.1, 0.1, 3.73, 4.5, T, T + 0.031, DASH);
    for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { const w = (j) => 1.52 - 0.26 * Math.abs(j / 3 - 1) ** 2, a = 3.73 + i * 0.128; m.quad(P.p(k * 1.79, a, T + 0.03), P.p(k * w(i), a, T + 0.03), P.p(k * w(i + 1), a + 0.128, T + 0.03), P.p(k * 1.79, a + 0.128, T + 0.03), DASH); }
  });
  for (let i = 0; i < 15; i++) { const s = -1.9 + i * 0.26; m.limb(out.p(s, 3.18, 0), out.p(s + 0.13, 3.4, 0), 0.012, 0.012, IRON, 4); m.limb(out.p(s + 0.13, 3.4, 0), out.p(s + 0.26, 3.18, 0), 0.012, 0.012, IRON, 4); }
  m.limb(out.p(-2.03, 3.18, 0), out.p(2.03, 3.18, 0), 0.018, 0.018, IRON, 4);
  const block = (s0, s1, d, h0, h1, col, cap) => { const p = f((s0 + s1) / 2, 0, 0); m.box(p[0], p[2], s1 - s0, 2 * d, ang, y + h0, y + h1, col, cap || col); };
  for (const k of [-1, 1]) {
    // pillars with pointed tops
    const a = Math.min(k * 2.03, k * 2.77), b = Math.max(k * 2.03, k * 2.77), D = 0.46;
    block(a, b, D, -0.9, 6.5, DASH);
    const peak = [[k * 2.77, 6.5], [k * 2.38, 7.08], [k * 2.03, 6.8], [k * 2.03, 6.5]];
    both((P, e) => P.face(peak.map(([s, h]) => [s * e, h]), D, DASH));
    for (let i = 0; i < 3; i++) m.quad(out.p(...peak[i], -D - 0.03), out.p(...peak[i + 1], -D - 0.03), out.p(...peak[i + 1], D + 0.03), out.p(...peak[i], D + 0.03), EDGE);
    // wings: a blind niche to the left, a wicket to the right
    const s0 = k * 2.77, s1 = k * 4.65, lo = Math.min(s0, s1), hi = Math.max(s0, s1), W = 0.3, c = k * 3.37, w = 0.56, spring = 2.2;
    block(lo, hi, W, 3.2, 5.98, DASH, ZINC);
    block(Math.min(c + k * w, s1), Math.max(c + k * w, s1), W, -0.9, 3.2, DASH); block(Math.min(s0, c - k * w), Math.max(s0, c - k * w), W, -0.9, 3.2, DASH);
    for (let i = 0; i < 12; i++) {
      const p = c - Math.cos(i * Math.PI / 12) * w, q = c - Math.cos((i + 1) * Math.PI / 12) * w, hp = spring + Math.sin(i * Math.PI / 12) * 0.6, hq = spring + Math.sin((i + 1) * Math.PI / 12) * 0.6;
      both((P, e) => m.quad(P.p(e * p, hp, W), P.p(e * q, hq, W), P.p(e * q, 3.2, W), P.p(e * p, 3.2, W), DASH));
      m.quad(out.p(p, hp, -W), out.p(q, hq, -W), out.p(q, hq, W), out.p(p, hp, W), DASH);
    }
    if (k < 0) block(c - w, c + w, 0.06, -0.9, 3.1, '#a59c86');
    else {
      const bar = (a0, h0, a1, h1, r = 0.013) => m.limb(out.p(a0, h0, 0), out.p(a1, h1, 0), r, r, IRON, 4);
      for (let i = 0; i <= 6; i++) { const s = c - w + i * w / 3; bar(s, 0.1, s, spring + 0.58 * Math.sqrt(Math.max(0, 1 - ((s - c) / w) ** 2))); }
      for (const h of [0.12, 1.0, 1.9]) bar(c - w, h, c + w, h, 0.018);
      scrolls(bar, c, w, 0.12, 2.6);
    }
    // zinc on the shoulders, an icon in a rose frame on a pale field, a cupola on a white drum
    both((P, e) => {
      P.rect(Math.min(e * k * 2.77, e * k * 4.2), Math.max(e * k * 2.77, e * k * 4.2), 3.5, 5.9, W + 0.01, PALE);
      P.rect(Math.min(e * lo, e * hi), Math.max(e * lo, e * hi), 5.98, 6.3, W - 0.08, ZINC);
    });
    const ic = k * 3.42;
    out.bar(ic - 0.48, ic + 0.48, 3.75, 5.83, W, W + 0.05, '#4c2f2a'); out.bar(ic - 0.45, ic + 0.45, 3.78, 5.8, W, W + 0.06, ROSE);
    out.fill(out.arch(ic, 3.86, 5.3, 0.37, 0, 6), W + 0.065, '#b9cdca'); out.rect(ic - 0.37, ic + 0.37, 3.86, 4.2, W + 0.068, '#8f9a80');
    const robe = k < 0 ? '#a8504f' : '#4f7f96', cloak = k < 0 ? '#5d3a45' : '#b7a35c';
    out.face([[ic - 0.15, 3.95], [ic + 0.17, 3.95], [ic + 0.2, 4.6], [ic + 0.14, 5.08], [ic - 0.12, 5.08], [ic - 0.2, 4.6]], W + 0.072, robe);
    out.face([[ic + 0.02, 3.98], [ic + 0.17, 3.98], [ic + 0.2, 4.7], [ic + 0.08, 5.0]], W + 0.076, cloak);
    const disc = (s, h, r, q, col) => out.face(Array.from({ length: 10 }, (_, i) => [s + Math.cos(i * Math.PI / 5) * r, h + Math.sin(i * Math.PI / 5) * r]), q, col);
    disc(ic, 5.22, 0.17, W + 0.08, '#dcc05a'); disc(ic, 5.2, 0.085, W + 0.084, '#b98a63');
    if (k < 0) { disc(ic + 0.13, 4.98, 0.1, W + 0.086, '#dcc05a'); disc(ic + 0.13, 4.97, 0.055, W + 0.09, '#b98a63'); }
    else out.rect(ic + 0.1, ic + 0.27, 4.62, 4.82, W + 0.09, '#ece7d4');
    const d = out.p(k * 3.5, 0, 0);
    m.prism(d[0], d[2], 0.47, 0.45, y + 6.0, y + 6.9, 6, WHITE, ang);
    gold.prism(d[0], d[2], 0.55, 0.5, y + 6.86, y + 6.98, 6, '#d9a63a', ang);
    onion(gold, d[0], d[2], y + 6.98, 0.52, 1.7); cross(gold, d[0], d[2], y + 8.66, 0.36, ang);
    // leaves of the big gate, opened into the yard
    const h = out.p(k * 1.98, 0, -0.2), t = k * 0.28, leaf = (a0, h0, a1, h1, r = 0.014) => {
      const q = (a) => { const e = out.p(k * 1.98 - t * a, 0, -0.2 - a * 0.96); return [e[0], e[2]]; }, [px, pz] = q(a0), [qx, qz] = q(a1);
      m.limb([px, y + h0, pz], [qx, y + h1, qz], r, r, IRON, 4);
    }, L = 1.9, rim = (a) => 2.35 + 0.45 * Math.sin(a / L * Math.PI / 2);
    for (let i = 0; i <= 10; i++) leaf(i * L / 10, 0.12, i * L / 10, rim(i * L / 10), i % 10 ? 0.012 : 0.024);
    for (let i = 0; i < 10; i++) leaf(i * L / 10, rim(i * L / 10), (i + 1) * L / 10, rim((i + 1) * L / 10), 0.02);
    for (const e of [0.14, 1.2, 2.1]) leaf(0, e, L, e, 0.02);
    scrolls(leaf, L / 2, L / 2, 0.14, 2.1);
  }
  const d = f(0, 0, 0);
  m.prism(d[0], d[2], 0.62, 0.6, y + 7.7, y + 8.62, 8, WHITE, ang + Math.PI / 8);
  gold.prism(d[0], d[2], 0.72, 0.66, y + 8.58, y + 8.72, 8, '#d9a63a', ang + Math.PI / 8);
  onion(gold, d[0], d[2], y + 8.72, 0.74, 2.05); cross(gold, d[0], d[2], y + 10.74, 0.5, ang);
}

// Curls of wrought iron: pairs of rings leaning on a bar, in rows between the heights h0 and h1.
function scrolls(bar, c, w, h0, h1) {
  const n = Math.round((h1 - h0) / 0.45), step = (h1 - h0) / n, r = Math.min(w * 0.42, step * 0.44);
  for (let i = 0; i < n; i++) for (const k of [-1, 1]) for (let j = 0; j < 9; j++) {
    const a = j * 0.62, b = a + 0.62, q = (t) => r * (1 - t * 0.09), at = (t) => [c + k * (w * 0.5 + Math.cos(t) * q(t)), h0 + (i + 0.5) * step + Math.sin(t) * q(t) * (i % 2 ? -1 : 1)];
    bar(...at(a), ...at(b), 0.011);
  }
}

function smallMemorial({ x, z, y }, m) {
  m.gy = y;
  m.box(x, z, 3.4, 3.4, 0.35, y - 0.6, y + 0.25, '#8d8a84', '#b4b0a8');
  m.box(x, z, 1.7, 1.7, 0.35, y + 0.25, y + 0.9, '#d8d5cd');
  m.prism(x, z, 0.62, 0.34, y + 0.9, y + 4.6, 4, '#e8e5dd', Math.PI / 4 + 0.35);
  m.prism(x, z, 0.4, 0, y + 4.6, y + 5.1, 5, '#b3302a', 0);
}

export function memorials(data, m) {
  for (const k of data.marks) {
    if (k.id === 'ww1') smallMemorial(k, m);
  }
}

// Fence, goals and floodlights of the small artificial-turf pitch.
function sportField([x, z, L, W, ang], height, m) {
  const y = height(x, z), f = frame(x, z, ang);
  m.gy = y;
  const l = L / 2 + 1.5, w = W / 2 + 1.5;
  const at = (u, v) => { const p = f(u, v, 0); return [p[0], p[2]]; };
  meshFence(m, [at(2, w), at(l, w), at(l, -w), at(-l, -w), at(-l, w), at(-2, w)], y, 3.6, '#3d5c4a');
  for (const [u, v] of [[-l, -w], [l, -w], [l, w], [-l, w]]) {
    const [px, pz] = at(u, v);
    m.prism(px, pz, 0.14, 0.09, y - 0.5, y + 9, 6, '#70767a');
    m.box(px, pz, 0.9, 0.5, ang, y + 9, y + 9.5, '#e9edf0');
  }
  for (const s of [-1, 1]) {
    const u = s * (L / 2 - 0.3), back = s * (L / 2 + 0.7);
    for (const v of [-2.5, 2.5]) {
      m.limb(f(u, v, y - 0.2), f(u, v, y + 2.1), 0.07, 0.07, '#f4f4f0');
      m.limb(f(u, v, y + 2.1), f(back, v, y + 0.2), 0.05, 0.05, '#f4f4f0');
    }
    m.limb(f(u, -2.5, y + 2.1), f(u, 2.5, y + 2.1), 0.07, 0.07, '#f4f4f0');
  }
}

function playground({ x, z, y }, m) {
  const ang = 0.32, f = frame(x, z, ang);
  m.gy = y;
  const at = (u, v) => { const p = f(u, v, 0); return [p[0], p[2]]; };
  m.box(x, z, 16, 12, ang, y - 0.6, y + 0.22, '#55606a', '#5f6b74');
  meshFence(m, [at(-1, 6), at(-8, 6), at(-8, -6), at(8, -6), at(8, 6), at(1, 6)], y, 1.3, '#3f7a55');
  // slide tower
  for (const [u, v] of [[-4, -1.8], [-2, -1.8], [-4, 0.2], [-2, 0.2]]) m.limb(f(u, v, y), f(u, v, y + 3.2), 0.1, 0.1, '#2f62a8');
  const [tx, tz] = at(-3, -0.8);
  m.box(tx, tz, 2.3, 2.3, ang, y + 1.5, y + 1.75, '#e8b21f');
  m.prism(tx, tz, 1.8, 0, y + 3.2, y + 4.4, 4, '#e8661c', ang + Math.PI / 4);
  m.quad(f(-1.9, -1.2, y + 1.7), f(-1.9, -0.3, y + 1.7), f(1.4, -0.3, y + 0.35), f(1.4, -1.2, y + 0.35), '#f07a1d');
  for (const v of [-1.2, -0.3]) m.limb(f(-1.9, v, y + 1.95), f(1.4, v, y + 0.6), 0.08, 0.08, '#e8b21f');
  m.limb(f(-3, 0.3, y + 1.7), f(-3, 2.6, y + 0.45), 0.42, 0.42, '#e8661c', 8);
  // swings
  for (const u of [2.2, 6.2]) for (const v of [1.1, 2.9]) m.limb(f(u, v, y), f(u, 2, y + 2.6), 0.08, 0.08, '#6a4a9a');
  m.limb(f(2.2, 2, y + 2.6), f(6.2, 2, y + 2.6), 0.09, 0.09, '#3f8f5c');
  for (const u of [3.3, 5.1]) {
    for (const d of [-0.3, 0.3]) m.limb(f(u + d, 2, y + 2.6), f(u + d, 2, y + 0.8), 0.025, 0.025, '#444444');
    const [sx, sz] = at(u, 2);
    m.box(sx, sz, 0.8, 0.3, ang, y + 0.72, y + 0.82, '#c4372f');
  }
}

// Entrance with a red metal canopy, as on the clinic.
function porch([x, z, out, y], m) {
  const ang = out - Math.PI / 2, f = frame(x, z, ang); // v points away from the wall
  m.gy = y;
  const box = (v, L, W, y0, y1, col) => { const p = f(0, v, 0); m.box(p[0], p[2], L, W, ang, y + y0, y + y1, col); };
  box(0.05, 4.4, 0.2, -0.3, 3.0, '#eceae3');
  box(0.18, 1.8, 0.12, 0.45, 2.6, '#8fa3b5');
  box(1.2, 4.8, 2.4, -0.6, 0.45, '#8a6b4c');
  box(2.55, 4.0, 0.4, -0.6, 0.25, '#8a6b4c');
  box(2.95, 4.0, 0.4, -0.6, 0.05, '#8a6b4c');
  for (const u of [-2.6, 2.6]) m.limb(f(u, 2.3, y), f(u, 2.3, y + 2.9), 0.1, 0.1, '#9c2f30');
  m.quad(f(-2.9, 0, y + 3.7), f(2.9, 0, y + 3.7), f(2.9, 2.6, y + 2.9), f(-2.9, 2.6, y + 2.9), '#a8383c');
}

export function extras(data, height, m) {
  for (const p of data.porches) porch(p, m);
  for (const [x, z] of data.stones) {
    const y = height(x, z);
    m.gy = y;
    m.box(x, z, 1.6, 1.6, 0.3, y - 0.4, y + 0.3, '#b9b5aa');
    m.prism(x, z, 0.45, 0.25, y + 0.3, y + 2.2, 4, '#eeece6', Math.PI / 4 + 0.3);
  }
  for (const k of data.marks) if (k.id === 'playground') playground(k, m);
  for (const p of data.pitches) if (p[2] * p[3] < 3000) sportField(p, height, m);
}
