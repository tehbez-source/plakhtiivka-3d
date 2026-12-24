// Smaller objects of the village, modelled from photos and satellite imagery.
import { frame } from './mesher.js';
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

// Church plot: panel wall with cross reliefs and the gate with three golden domes.
export function churchPlot(data, m, gold) {
  const { y } = data.church;
  m.gy = gold.gy = y;
  // the gate stands between the two ends of the wall (scripts/centre.py); the wall itself is in fences.js
  const [ga, gb] = data.centre.gate;
  const gate = { x: (ga[0] + gb[0]) / 2, z: (ga[1] + gb[1]) / 2, ang: Math.atan2(gb[1] - ga[1], gb[0] - ga[0]) };
  const STONE = '#a9a79f', TRIM = '#eeece4';
  const f = frame(gate.x, gate.z, gate.ang);
  const box = (u, v, L, W, y0, y1, col) => { const p = f(u, v, 0); m.box(p[0], p[2], L, W, gate.ang, y + y0, y + y1, col); };
  for (const u of [-3.6, 3.6]) {
    box(u, 0, 2.2, 1.2, -1, 5, STONE);
    box(u, 0, 2.5, 1.45, 5, 5.3, TRIM);
    for (const s of [-1, 1]) {
      box(u, s * 0.62, 1.2, 0.08, 1.4, 4.1, '#e8d8b0');
      box(u, s * 0.66, 0.8, 0.08, 1.7, 3.1, u < 0 ? '#8e3a35' : '#34588c');
      box(u, s * 0.68, 0.45, 0.08, 3.1, 3.7, '#caa57a');
    }
    const p = f(u, 0, 0);
    m.prism(p[0], p[2], 0.55, 0.55, y + 5.3, y + 6.3, 8, TRIM);
    onion(gold, p[0], p[2], y + 6.3, 0.75, 1.5);
    cross(gold, p[0], p[2], y + 7.7, 0.45, gate.ang);
  }
  // arched middle part with three bells
  box(0, 0, 5, 0.7, 3.6, 4.2, STONE);
  for (const u of [-2.3, -0.8, 0.8, 2.3]) box(u, 0, 0.45, 0.7, 4.2, 5.9, STONE);
  box(0, 0, 5, 0.7, 5.9, 6.3, STONE);
  for (const [u, top] of [[-1.55, 5.6], [0, 5.8], [1.55, 5.6]]) {
    const p = f(u, 0, 0);
    m.prism(p[0], p[2], 0.34, 0.16, y + top - 0.95, y + top - 0.4, 8, '#5b4a32');
    m.limb([p[0], y + top - 0.4, p[2]], [p[0], y + 6, p[2]], 0.04, 0.04, '#333333');
  }
  const a = f(-2.6, 0, y + 6.3), b = f(2.6, 0, y + 6.3), c = f(0, 0, y + 7.7);
  for (const v of [-0.36, 0.36]) m.tri(f(-2.6, v, y + 6.3), f(2.6, v, y + 6.3), f(0, v, y + 7.7), STONE);
  for (const [p, q] of [[a, c], [c, b]]) m.limb(p, q, 0.14, 0.14, TRIM);
  const top = f(0, 0, 0);
  m.prism(top[0], top[2], 0.6, 0.6, y + 7.4, y + 8.4, 8, TRIM);
  onion(gold, top[0], top[2], y + 8.4, 1.05, 1.9);
  cross(gold, top[0], top[2], y + 10.2, 0.6, gate.ang);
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
