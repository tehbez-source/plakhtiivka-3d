// Monuments of the centre (the entrance sign is in entrance-sign.js), modelled from photos
// (data/photos/found_neon, data/photos/web/pano, data/photos/olx/YlLw0_12.jpg).
import { frame } from './mesher.js';

// Local builder: u to the right of the viewer, v towards the viewer, y up; s scales the figure.
export function kit(m, o, y0, s = 1) {
  const f = frame(o.x, o.z, o.ang);
  const at = (u, y, v = 0) => f(u * s, v * s, o.y + y0 + y * s);
  return {
    at,
    rod: (a, b, r0, r1, col, n = 10) => m.limb(at(...a), at(...b), r0 * s, r1 * s, col, n),
    ball: (u, y, v, rx, ry, col, n = 12) => { const p = at(u, y, v); m.ball(p[0], p[1], p[2], rx * s, ry * s, col, n); },
    box: (u, v, L, W, y1, y2, col, top) => {
      const p = f(u * s, v * s, 0);
      m.box(p[0], p[2], L * s, W * s, o.ang, o.y + y0 + y1 * s, o.y + y0 + y2 * s, col, top);
    },
    quad: (a, b, c, d, col) => m.quad(at(...a), at(...b), at(...c), at(...d), col),
    lathe: (u, y, v, prof, col, n = 16) => { const p = at(u, y, v); m.lathe(p[0], p[2], p[1], prof.map(([r, h]) => [r * s, h * s]), n, col); },
  };
}
const head = (k, u, y, v, skin, hair, tilt = 0) => {
  k.rod([u, y - 0.12, v], [u, y + 0.06, v], 0.075, 0.07, skin);
  k.ball(u + tilt, y + 0.19, v + 0.01, 0.125, 0.165, skin);
  k.ball(u + tilt * 0.6, y + 0.245, v - 0.035, 0.135, 0.135, hair);
  k.ball(u + tilt * 1.4, y + 0.17, v + 0.135, 0.022, 0.03, skin, 6);
};
// A garden plant: narrow leaves bending outwards, and a few small blossoms on stems.
export function flower(m, x, y, z, s, i, colour) {
  const leaf = ['#5b7d38', '#6b8c42', '#4c6c30'][i % 3];
  for (let k = 0; k < 6; k++) {
    const a = i * 1.7 + k * 1.047, c = Math.cos(a), n = Math.sin(a), h = (0.2 + 0.07 * ((k * 5 + i) % 3)) * s, r = (0.13 + 0.03 * (k % 2)) * s, w = 0.022 * s;
    const mid = [x + c * r * 0.55, y + h, z + n * r * 0.55], tip = [x + c * r * 1.25, y + h * 0.82, z + n * r * 1.25];
    m.quad([x - n * w, y, z + c * w], [x + n * w, y, z - c * w], [mid[0] + n * w * 1.5, mid[1], mid[2] - c * w * 1.5], [mid[0] - n * w * 1.5, mid[1], mid[2] + c * w * 1.5], leaf);
    m.tri([mid[0] - n * w * 1.5, mid[1], mid[2] + c * w * 1.5], [mid[0] + n * w * 1.5, mid[1], mid[2] - c * w * 1.5], tip, leaf);
  }
  if (!colour) return;
  for (let k = 0; k < 3; k++) {
    const a = i * 2.1 + k * 2.2, r = 0.075 * s, q = [x + Math.cos(a) * r, y + (0.3 + 0.05 * ((i + k) % 3)) * s, z + Math.sin(a) * r];
    m.limb([x, y, z], q, 0.005, 0.004, leaf, 3);
    m.ball(q[0], q[1], q[2], 0.034 * s, 0.026 * s, colour, 5);
  }
}

export function plants(m, g, list, colours) {
  list.forEach(([u, y, v], i) => {
    const p = g.at(u, y, v);
    flower(m, p[0], p[1], p[2], 0.8, i, i % 3 ? colours[i % colours.length] : null);
  });
}

// Monument to the Tatarbunary uprising: three figures and a banner, repainted terracotta by 2025.
export function uprising(m, o) {
  const T = '#a45a38', D = '#8d4a2d', S = '#b8693f', K = '#c27a4c';
  m.gy = o.y;
  const g = kit(m, o, 0);
  // flower bed with a stepped border and cut corners
  const r = 3.9, c = 1.35;
  const ring = [[-r, c - r + 0.6], [c - r, -r], [r - c, -r], [r, c - r + 0.6], [r, r - c - 0.6], [r - c, r], [c - r, r], [-r, r - c - 0.6]];
  const soil = ring.map(([u, v]) => g.at(u * 0.96, 0.5, v * 0.96));
  for (let i = 1; i < 7; i++) m.tri(soil[0], soil[i], soil[i + 1], '#4b4030');
  ring.forEach(([u, v], i) => {
    const [a, b] = ring[(i + 1) % 8], L = Math.hypot(a - u, b - v), ang = o.ang + Math.atan2(b - v, a - u);
    const p = g.at((u + a) / 2, 0, (v + b) / 2), e = g.at(u, 0, v);
    m.box(p[0], p[2], L, 0.24, ang, o.y - 0.5, o.y + 0.62, T, S);
    m.box(p[0], p[2], L * 0.34, 0.24, ang, o.y + 0.62, o.y + 0.74, T, S);
    m.box(p[0], p[2], L, 0.32, ang, o.y + 0.22, o.y + 0.3, D);
    m.box(e[0], e[2], 0.42, 0.42, o.ang, o.y - 0.5, o.y + 0.92, T, S);
  });
  plants(m, g, Array.from({ length: 34 }, (_, i) => { const q = 1.9 + (i % 5) * 0.38; return [Math.cos(i * 2.4) * q, 0.5, Math.sin(i * 2.4) * q]; }), ['#d8b13c', '#c9473d', '#e9e2d2']);
  // pedestal, slightly narrower at the top, with the plaque
  const lo = 1.38, hi = 1.2, H = 3.55, cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const a = cs[i], b = cs[(i + 1) % 4];
    g.quad([a[0] * lo, 0.4, a[1] * lo], [b[0] * lo, 0.4, b[1] * lo], [b[0] * hi, H, b[1] * hi], [a[0] * hi, H, a[1] * hi], T);
  }
  g.quad(...cs.map(([a, b]) => [a * hi, H, b * hi]), S);
  const face = (y) => lo - (lo - hi) * (y - 0.4) / (H - 0.4) + 0.015;
  g.quad([-0.5, 1.35, face(1.35)], [0.5, 1.35, face(1.35)], [0.5, 2.85, face(2.85)], [-0.5, 2.85, face(2.85)], '#b98a78');
  [0.3, 0.38, 0.26, 0.34, 0.2, 0.3].forEach((w, i) => {
    const y = 2.6 - i * 0.19;
    g.quad([-w, y, face(y) + 0.01], [w, y, face(y) + 0.01], [w, y + 0.05, face(y + 0.05) + 0.01], [-w, y + 0.05, face(y + 0.05) + 0.01], '#7d4a3a');
  });
  const k = kit(m, o, H, 1.5);
  // rock
  k.lathe(0, 0, 0, [[0.78, 0], [0.72, 0.1], [0.5, 0.2], [0.02, 0.24]], D, 14);
  k.lathe(-0.42, 0, 0.1, [[0.4, 0], [0.34, 0.12], [0.02, 0.2]], D);
  k.lathe(0.45, 0, 0.12, [[0.38, 0], [0.3, 0.1], [0.02, 0.16]], D);
  // the man in the middle: open jacket, one arm with the banner, the other stretched out
  k.rod([-0.14, 0.18, 0.05], [-0.1, 0.92, 0], 0.1, 0.13, D);
  k.rod([0.15, 0.18, 0], [0.09, 0.92, 0], 0.1, 0.13, D);
  k.ball(-0.15, 0.2, 0.13, 0.09, 0.06, D);
  k.ball(0.16, 0.2, 0.08, 0.09, 0.06, D);
  k.lathe(0, 0.86, 0, [[0.2, 0], [0.215, 0.16], [0.2, 0.32], [0.25, 0.54], [0.235, 0.66], [0.1, 0.74]], S);
  for (const s of [-1, 1]) k.quad([s * 0.22, 0.72, 0.16], [s * 0.06, 0.78, 0.24], [s * 0.07, 1.55, 0.19], [s * 0.24, 1.5, 0.1], K);
  head(k, 0, 1.68, 0.02, K, D);
  k.rod([0.22, 1.5, 0], [0.62, 1.52, 0.12], 0.09, 0.07, S);
  k.rod([0.62, 1.52, 0.12], [1.02, 1.6, 0.2], 0.07, 0.045, S);
  k.ball(1.08, 1.61, 0.21, 0.09, 0.035, K);
  k.rod([-0.22, 1.5, 0], [-0.4, 1.66, -0.04], 0.09, 0.075, S);
  k.rod([-0.4, 1.66, -0.04], [-0.33, 2.05, -0.06], 0.07, 0.05, S);
  k.ball(-0.33, 2.1, -0.06, 0.06, 0.07, K);
  // the banner: a furled cloth rising to a point
  k.rod([-0.36, 0.7, -0.2], [-0.27, 2.95, -0.1], 0.03, 0.02, D);
  const cloth = [[-0.3, 2.86], [-0.12, 2.74], [0.02, 2.5], [0.1, 2.16], [0.06, 1.86], [-0.02, 1.6]];
  const fold = (i) => -0.18 + 0.09 * Math.sin(i * 1.7);
  for (let i = 0; i < cloth.length - 1; i++) {
    k.quad([-0.31, cloth[i][1], -0.1], [cloth[i][0], cloth[i][1], fold(i)], [cloth[i + 1][0], cloth[i + 1][1], fold(i + 1)], [-0.32, cloth[i + 1][1], -0.12], i % 2 ? S : K);
  }
  // rebel with a rifle on the left
  k.rod([-0.64, 0.1, 0.12], [-0.55, 0.62, 0.02], 0.09, 0.11, D);
  k.rod([-0.42, 0.12, 0.22], [-0.46, 0.62, 0.04], 0.09, 0.11, D);
  k.lathe(-0.5, 0.56, 0.03, [[0.24, 0], [0.2, 0.2], [0.21, 0.42], [0.2, 0.54], [0.08, 0.62]], S);
  head(k, -0.5, 1.2, 0.04, K, D);
  k.lathe(-0.5, 1.44, 0.02, [[0.15, 0], [0.16, 0.06], [0.12, 0.13], [0.01, 0.16]], D);
  k.rod([-0.92, 0.62, 0.3], [-0.12, 0.98, 0.3], 0.028, 0.022, D);
  k.rod([-0.7, 1.08, 0.06], [-0.78, 0.8, 0.28], 0.07, 0.05, S);
  k.rod([-0.32, 1.06, 0.08], [-0.3, 0.88, 0.3], 0.07, 0.05, S);
  // kneeling man on the right
  k.rod([0.62, 0.14, 0.3], [0.6, 0.5, 0.32], 0.08, 0.1, D);
  k.rod([0.6, 0.5, 0.32], [0.46, 0.48, 0], 0.1, 0.12, D);
  k.rod([0.36, 0.14, 0.12], [0.44, 0.46, 0], 0.1, 0.12, D);
  k.lathe(0.48, 0.42, 0, [[0.21, 0], [0.2, 0.2], [0.215, 0.4], [0.2, 0.52], [0.08, 0.6]], S);
  head(k, 0.5, 1.03, 0.03, K, D);
  k.rod([0.68, 0.88, 0.02], [0.72, 0.62, 0.22], 0.075, 0.055, S);
  k.rod([0.72, 0.62, 0.22], [0.56, 0.56, 0.36], 0.055, 0.045, S);
}

// Memorial of 1967: soldier, stele, name plaques and steps.
export function memorial(m, o) {
  const C = '#9c4f35', D = '#7e3d29', L = '#b4633f', G = '#b9ac95', GOLD = '#d9b45a';
  m.gy = o.y;
  const g = kit(m, o, 0);
  g.box(0, 0.2, 9.4, 8.2, -0.7, 0.72, '#b3ab9b', '#c3b8a6');
  for (let i = 0; i < 4; i++) g.box(0.6, 4.48 + i * 0.36, 7.2, 0.37, -0.7, 0.58 - i * 0.16, '#bdb5a6', '#d0c8b9');
  for (const s of [-1, 1]) g.box(s * 4.8, 1.2, 0.34, 10.4, -0.7, 0.86, '#ddd8cb', '#efece2');
  // stele to the right of the soldier
  g.box(1.9, -1.6, 1.25, 1.25, 0.6, 9.6, G, '#cbbfa8');
  g.box(1.9, -1.6, 1.5, 1.5, 0.6, 1.05, '#a59882');
  for (let y = 1.9; y < 9.4; y += 0.86) g.box(1.9, -1.6, 1.265, 1.265, y, y + 0.02, '#94876f');
  g.box(1.9, -0.965, 0.95, 0.03, 7.4, 8.7, '#8b7d66');
  for (const [y, w] of [[8.4, 0.62], [8.1, 0.74], [7.8, 0.5]]) g.box(1.9, -0.945, w, 0.02, y, y + 0.14, GOLD);
  for (let i = 0; i < 5; i++) {
    const t = Math.PI / 2 + i * 1.2566, q = (R, a) => g.at(1.9 + Math.cos(a) * R, 6.7 + Math.sin(a) * R, -0.95);
    m.tri(q(0.42, t), q(0.17, t - 0.628), q(0.17, t + 0.628), GOLD);
    m.tri(q(0, 0), q(0.17, t - 0.628), q(0.17, t + 0.628), GOLD);
  }
  // plaques with the names on sloping blocks along the left side
  for (let i = 0; i < 6; i++) {
    const v = 3.4 - i * 1.16, x = -3.9, slope = (t, w) => [x + 0.38 - 0.74 * t, 1.18 + 0.74 * t, v + w];
    g.box(x, v, 0.75, 1.02, 0.6, 1.18, '#a9a294');
    g.quad(slope(0, 0.5), slope(0, -0.5), slope(1, -0.5), slope(1, 0.5), '#26282b');
    for (let r = 0; r < 5; r++) {
      const a = 0.18 + r * 0.15, up = ([u, y, w]) => [u + 0.008, y + 0.008, w];
      g.quad(up(slope(a, 0.36)), up(slope(a, -0.36)), up(slope(a + 0.05, -0.36)), up(slope(a + 0.05, 0.36)), '#c9a24c');
    }
    g.quad([x - 0.36, 1.18, v - 0.5], [x - 0.36, 1.18, v + 0.5], [x - 0.36, 1.92, v + 0.5], [x - 0.36, 1.92, v - 0.5], '#a9a294');
  }
  g.box(-0.6, -0.9, 1.7, 1.5, 0.6, 1.35, '#8f4530', '#a3553b');
  g.box(-0.6, 1.0, 1.6, 0.9, 0.6, 0.82, '#5b5f63', '#6d7276');
  for (let i = 0; i < 9; i++) g.ball(-1.25 + i * 0.16, 0.95, 1.0 + (i % 3) * 0.18, 0.1, 0.09, ['#c4372f', '#e8d9a0', '#7a4a9a', '#e6e2da'][i % 4], 6);
  // soldier: boots, tunic with a belt, cape over the shoulders, submachine gun
  const c = g.at(-0.6, 0, -0.9), k = kit(m, { ...o, x: c[0], z: c[2] }, 1.35, 1.85);
  for (const s of [-1, 1]) {
    k.rod([s * 0.144, 0, 0.02], [s * 0.12, 0.46, 0], 0.075, 0.09, D);
    k.rod([s * 0.12, 0.46, 0], [s * 0.096, 0.9, 0], 0.1, 0.12, C);
    k.ball(s * 0.15, 0.05, 0.1, 0.07, 0.055, D);
  }
  k.lathe(0, 0.72, 0, [[0.24, 0], [0.2, 0.2], [0.18, 0.28], [0.215, 0.5], [0.225, 0.66], [0.1, 0.78]], C);
  k.lathe(0, 0.96, 0, [[0.205, 0], [0.205, 0.06]], D);
  // cape: a cloth in folds from shoulder to shoulder behind the back
  const cape = (i, t) => {
    const a = (0.08 + 0.84 * i / 16) * Math.PI, r = 0.235 + 0.2 * t + 0.03 * Math.sin(i * 1.6) * t;
    return [Math.cos(a) * r * 1.18, 1.5 - 1.34 * t, -Math.sin(a) * r];
  };
  for (let i = 0; i < 16; i++) for (let j = 0; j < 5; j++) k.quad(cape(i, j / 5), cape(i + 1, j / 5), cape(i + 1, (j + 1) / 5), cape(i, (j + 1) / 5), i % 2 ? L : C);
  head(k, 0, 1.56, 0.02, L, D);
  k.rod([-0.24, 1.42, 0], [-0.36, 1.12, 0.12], 0.08, 0.065, C);
  k.rod([-0.36, 1.12, 0.12], [-0.12, 1.06, 0.26], 0.065, 0.05, C);
  k.rod([0.24, 1.42, 0], [0.34, 1.14, 0.1], 0.08, 0.065, C);
  k.rod([0.34, 1.14, 0.1], [0.3, 0.86, 0.16], 0.065, 0.05, C);
  k.rod([-0.34, 0.98, 0.26], [0.2, 1.2, 0.27], 0.028, 0.02, D);
  k.lathe(-0.06, 0.98, 0.29, [[0.08, 0], [0.08, 0.05]], D);
}

export function bust(m, o) {
  const G = '#5f3f3d', L = '#765250', B = '#33302d', LINE = '#4c302e', PALE = '#d6d2c9', RISER = '#a9adb0', BAND = '#cdbab3';
  m.gy = o.y;
  const g = kit(m, o, 0), top = 0.44;
  // pale platform with four wide steps down to the street; the walks on both sides slope up to it (photos and film of 2025)
  const cu = 0.55, hw = 3.4, out = hw + 2.2;
  g.box(cu, 0.1, 2 * hw, 8.6, -0.6, top, RISER, PALE);
  for (let i = 1; i < 4; i++) g.box(cu, 4.2 + i * 0.18, 2 * out, 0.4 + i * 0.36, -0.6, top - i * 0.11, RISER, PALE);
  for (let i = 1; i < 14; i++) g.box(cu - hw + i * 2 * hw / 14, 0.1, 0.014, 8.6, top, top + 0.003, '#bdb9b0');
  for (let i = 1; i < 18; i++) g.box(cu, -4.2 + i * 8.6 / 18, 2 * hw, 0.014, top, top + 0.003, '#bdb9b0');
  for (const s of [-1, 1]) {
    const a = cu + s * hw, b = cu + s * out;
    g.quad([a, top - 0.11, 4.2], [b, top - 0.11, 4.2], [b, 0.05, -4.2], [a, 0.05, -4.2], '#b79a8a');
    g.quad([b, -0.4, 4.2], [b, -0.4, -4.2], [b, 0.05, -4.2], [b, top - 0.11, 4.2], RISER);
  }
  // low wall of red granite left of the steps and a ramp behind it
  g.box(cu - out - 1.35, 4.45, 2.7, 0.24, -0.5, 0.72, '#4a2927'); g.box(cu - out - 1.35, 4.45, 2.76, 0.3, 0.72, 0.78, PALE);
  const r0 = cu - out - 4.5, r1 = cu - out - 2.75;
  g.quad([r0, 0.02, 8.4], [r1, 0.02, 8.4], [r1, 0.5, 3.8], [r0, 0.5, 3.8], PALE);
  g.quad([r1, -0.3, 8.4], [r1, -0.3, 3.8], [r1, 0.5, 3.8], [r1, 0.02, 8.4], '#8c5a50');
  g.quad([r0 - 0.12, 0.45, 8.4], [r0 - 0.12, 0.95, 3.8], [r0 - 0.12, -0.3, 3.8], [r0 - 0.12, -0.3, 8.4], '#8c5a50');
  g.quad([r0 + 0.12, 0.45, 8.4], [r0 + 0.12, 0.95, 3.8], [r0 + 0.12, -0.3, 3.8], [r0 + 0.12, -0.3, 8.4], '#8c5a50');
  g.quad([r0 - 0.15, 0.45, 8.4], [r0 + 0.15, 0.45, 8.4], [r0 + 0.15, 0.95, 3.8], [r0 - 0.15, 0.95, 3.8], PALE);
  g.quad([r0 - 0.12, -0.3, 8.4], [r0 + 0.12, -0.3, 8.4], [r0 + 0.12, 0.45, 8.4], [r0 - 0.12, 0.45, 8.4], '#8c5a50');
  // slab of polished granite and the pedestal
  g.box(0, 0.4, 3.6, 4.0, top, top + 0.09, L, '#6f4b49');
  for (let i = -2; i <= 2; i++) { g.box(i * 0.72, 0.4, 0.016, 4.0, top + 0.09, top + 0.094, LINE); g.box(0, 0.4 + i * 0.8, 3.6, 0.016, top + 0.09, top + 0.094, LINE); }
  const p0 = top + 0.09;
  g.box(0, 0, 0.84, 0.84, p0, 3.3, G, L);
  // two bands of cross-stitched stars on every side, the name above and a verse below
  const star = [[0, 1], [0.22, 0.3], [0.75, 0.75], [0.3, 0.22]];
  for (let q = 0; q < 4; q++) {
    const t = (u, y) => { const c = Math.round(Math.cos(q * Math.PI / 2)), n = Math.round(Math.sin(q * Math.PI / 2)), v = 0.424; return [u * c + v * n, y, -u * n + v * c]; };
    for (const y of [1.78, 2.2]) {
      for (let i = 0; i < 4; i++) {
        const u = -0.3 + i * 0.2, e = 0.105;
        for (let k = 0; k < 4; k++) {
          const P = star.map(([a, b]) => { const c = Math.round(Math.cos(k * Math.PI / 2)), n = Math.round(Math.sin(k * Math.PI / 2)); return t(u + (a * c + b * n) * e, y + (-a * n + b * c) * e * 1.2); });
          m.tri(g.at(...t(u, y)), g.at(...P[0]), g.at(...P[1]), BAND); m.tri(g.at(...t(u, y)), g.at(...P[1]), g.at(...P[2]), BAND); m.tri(g.at(...t(u, y)), g.at(...P[2]), g.at(...P[3]), BAND);
        }
      }
      for (const d of [-0.19, 0.19]) for (let i = 0; i < 9; i++) { const u = -0.36 + i * 0.09; g.quad(t(u - 0.04, y + d), t(u, y + d - 0.028), t(u + 0.04, y + d), t(u, y + d + 0.028), BAND); }
    }
  }
  for (const [y, w] of [[2.98, 0.34], [2.84, 0.68], [2.7, 0.6], [1.36, 0.5], [1.26, 0.26], [1.16, 0.46], [1.06, 0.6]]) g.box(0, 0.422, w, 0.008, y, y + 0.055, '#d8c9c2');
  const k = kit(m, o, 3.3, 1.35);
  k.lathe(0, 0, 0, [[0.3, 0], [0.33, 0.1], [0.27, 0.22], [0.12, 0.32], [0.09, 0.4]], B, 18);
  for (const s of [-1, 1]) k.quad([s * 0.02, 0.32, 0.17], [s * 0.16, 0.05, 0.3], [s * 0.05, 0.03, 0.33], [0, 0.22, 0.27], '#45403c');
  k.ball(0, 0.56, 0.02, 0.135, 0.18, '#3d3935');
  k.ball(0, 0.63, -0.03, 0.15, 0.15, B);
  k.ball(0, 0.47, 0.13, 0.085, 0.04, B);
  k.ball(0, 0.54, 0.15, 0.025, 0.04, '#45403c', 6);
}

export function fountain(m, o, water) {
  const W = '#edece6', S = '#d9d7cd';
  m.gy = water.gy = o.y;
  m.lathe(o.x, o.z, o.y - 0.3, [[2.45, 0], [2.5, 0.3], [2.25, 0.62], [2.55, 0.9], [2.62, 1.0], [2.35, 1.02], [2.2, 0.75]], 28, W);
  for (let i = 0; i < 8; i++) m.ball(o.x + Math.cos(i * Math.PI / 4 + o.ang) * 2.4, o.y + 0.5, o.z + Math.sin(i * Math.PI / 4 + o.ang) * 2.4, 0.28, 0.26, S);
  m.lathe(o.x, o.z, o.y, [[0.75, 0], [0.55, 0.4], [0.3, 0.75], [0.26, 1.1], [0.32, 1.3]], 18, W);
  for (const [y, r] of [[1.25, 1.35], [2.1, 0.92], [2.85, 0.58]]) {
    m.lathe(o.x, o.z, o.y + y, [[0.2, 0], [r * 0.6, 0.06], [r * 0.95, 0.2], [r, 0.29], [r * 0.93, 0.27], [r * 0.5, 0.17]], 24, W);
    m.lathe(o.x, o.z, o.y + y + 0.15, [[0.16, 0], [0.12, 0.25], [0.13, 0.5], [0.18, 0.72]], 14, S);
    water.lathe(o.x, o.z, o.y + y + 0.22, [[0.01, 0.03], [r * 0.9, 0]], 20, '#7fa7b4');
    for (let i = 0; i < 10; i++) {
      const c = Math.cos(i * 0.628), s = Math.sin(i * 0.628);
      water.limb([o.x + c * r * 0.99, o.y + y + 0.27, o.z + s * r * 0.99], [o.x + c * r * 1.12, o.y + y - 0.42, o.z + s * r * 1.12], 0.018, 0.01, '#cfe3ea', 4);
    }
  }
  m.lathe(o.x, o.z, o.y + 3.7, [[0.17, 0], [0.2, 0.25], [0.12, 0.5], [0.15, 0.72], [0.06, 0.82]], 14, W);
  m.ball(o.x, o.y + 4.66, o.z, 0.12, 0.15, W);
  water.lathe(o.x, o.z, o.y + 0.5, [[0.01, 0], [2.3, 0]], 26, '#5f8a86');
}

// The churchyard (photos of 2010, 2016, 2022 and 2024): white fountain with four scalloped bowls and a kneeling child
// on top, its pool edged with rough stones on four sides.
export function churchFountain(m, o, water) {
  const W = '#f0efea', S = '#e0ded6', ROCK = ['#6f7276', '#5d6064', '#82858a'];
  m.gy = water.gy = o.y;
  m.lathe(o.x, o.z, o.y - 0.3, [[1.95, 0], [1.98, 0.36], [1.88, 0.42], [1.86, 0.62], [1.98, 0.68], [1.98, 0.76], [1.66, 0.76], [1.64, 0.45]], 36, W);
  for (let q = 0; q < 4; q++) for (let i = 0; i < 9; i++) {
    const a = o.ang + q * Math.PI / 2 + (i % 3 - 1) * 0.13, d = 1.86 + (i % 2) * 0.12, h = 0.12 + Math.floor(i / 3) * 0.17;
    m.box(o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, 0.3 + (i % 4) * 0.04, 0.3, a + i * 0.4, o.y + h - 0.1, o.y + h + 0.1, ROCK[i % 3]);
  }
  m.lathe(o.x, o.z, o.y, [[0.42, 0], [0.4, 0.2], [0.24, 0.34], [0.22, 0.62], [0.3, 0.84]], 18, W);
  for (const [y, r, up] of [[0.8, 0.86, 0.62], [1.52, 0.65, 0.5], [2.12, 0.46, 0.4], [2.6, 0.32, 0.16]]) {
    m.lathe(o.x, o.z, o.y + y, [[0.2, 0], [r * 0.55, 0.04], [r * 0.95, 0.13], [r, 0.18], [r * 0.92, 0.17], [r * 0.45, 0.1]], 26, W);
    for (let i = 0; i < 14; i++) m.ball(o.x + Math.cos(i * 0.4488) * r * 0.97, o.y + y + 0.16, o.z + Math.sin(i * 0.4488) * r * 0.97, r * 0.125, 0.05, W, 6);
    if (up > 0.2) m.lathe(o.x, o.z, o.y + y + 0.1, [[0.13, 0], [0.1, up * 0.16], [0.19, up * 0.45], [0.12, up * 0.75], [0.17, up]], 14, S);
    water.lathe(o.x, o.z, o.y + y + 0.14, [[0.01, 0.02], [r * 0.88, 0]], 18, '#86adb9');
    for (let i = 0; i < 9; i++) {
      const c = Math.cos(i * 0.698 + y), s = Math.sin(i * 0.698 + y);
      water.limb([o.x + c * r * 0.99, o.y + y + 0.17, o.z + s * r * 0.99], [o.x + c * (r + 0.12), o.y + Math.max(0.36, y - 0.5), o.z + s * (r + 0.12)], 0.014, 0.009, '#cfe3ea', 4);
    }
  }
  // the child: legs folded, body, head, arms round the head
  const f = frame(o.x, o.z, o.ang), y = o.y + 2.76;
  m.ball(o.x, y + 0.08, o.z, 0.15, 0.1, W, 10);
  m.limb([o.x, y + 0.08, o.z], f(0.03, 0, y + 0.34), 0.1, 0.075, W, 8);
  const h = f(0.05, 0, 0);
  m.ball(h[0], y + 0.43, h[2], 0.075, 0.09, W, 10);
  for (const s of [-1, 1]) { m.limb(f(0.02, s * 0.08, y + 0.31), f(0.12, s * 0.12, y + 0.42), 0.028, 0.024, W, 6); m.limb(f(0.02, s * 0.07, y + 0.08), f(0.17, s * 0.09, y + 0.1), 0.05, 0.035, W, 6); }
  for (let i = 0; i < 8; i++) { const a = 0.5 + i * 0.22, b = a + 0.22; m.limb(f(-0.42 + Math.sin(a) * 0.4, 0, y - 0.05 + a * 0.32), f(-0.42 + Math.sin(b) * 0.4, 0, y - 0.05 + b * 0.32), 0.012, 0.012, S, 4); }
  water.lathe(o.x, o.z, o.y + 0.3, [[0.01, 0], [1.66, 0]], 28, '#5f8f92');
}

// Well in the shape of a fluted jug on two tiled steps, the lower one square, with a wheel and a pail.
export function jugWell(m, o) {
  const G = '#a7a398', W = '#efeee8', T = '#8d6f66';
  m.gy = o.y;
  m.box(o.x, o.z, 3.4, 3.4, 0.32, o.y - 0.4, o.y + 0.2, T, '#a78d80'); m.prism(o.x, o.z, 1.25, 1.25, o.y + 0.2, o.y + 0.38, 8, T, 0.32 + Math.PI / 8); m.prism(o.x, o.z, 1.24, 1.24, o.y + 0.375, o.y + 0.385, 8, '#a78d80', 0.32 + Math.PI / 8);
  const prof = [[0.43, 0], [0.45, 0.05], [0.6, 0.2], [0.68, 0.48], [0.66, 0.66], [0.55, 0.92], [0.45, 1.18], [0.42, 1.34], [0.47, 1.55]], y = o.y + 0.38;
  const radius = (h) => { let k = 1; while (k < prof.length - 1 && prof[k][1] < h) k++; const [a, p] = prof[k - 1], [b, q] = prof[k]; return a + (b - a) * (h - p) / (q - p); };
  const at = (a, h, d = 0) => { const r = radius(h) + d; return [o.x + Math.cos(o.ang + a) * r, y + h, o.z + Math.sin(o.ang + a) * r]; };
  m.lathe(o.x, o.z, y, prof, 24, G);
  for (let i = 0; i < 12; i++) { // white ribs and a crown of twelve petals
    const a = i * Math.PI / 6 + 0.26;
    if (i !== 0 && i !== 11) for (let k = 0; k < 8; k++) m.limb(at(a, prof[k][1], 0.004), at(a, prof[k + 1][1], 0.004), 0.018, 0.018, W, 4);
    const rim = Array.from({ length: 7 }, (_, j) => { const t = j / 6, b = a + t * Math.PI / 6, h = Math.sin(t * Math.PI); return [o.x + Math.cos(o.ang + b) * (0.47 + 0.09 * h), y + 1.55 + 0.22 * h, o.z + Math.sin(o.ang + b) * (0.47 + 0.09 * h)]; });
    for (let j = 0; j < 6; j++) { m.tri(rim[j], rim[j + 1], at(a + Math.PI / 12, 1.55), G); m.limb(rim[j], rim[j + 1], 0.022, 0.022, W, 4); }
  }
  m.lathe(o.x, o.z, y + 1.55, [[0.47, 0], [0.4, 0.1], [0.12, 0.16], [0.02, 0.17]], 20, G); m.prism(o.x, o.z, 0.2, 0.2, y + 1.66, y + 1.73, 12, W); m.ball(o.x, y + 1.82, o.z, 0.095, 0.095, W, 10);
  // the opening with a white edge, a sill and a pail on it
  const H = [0.74, 0.92, 1.1, 1.28, 1.42], w = 0.46;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const a = -w + j * w / 2, b = a + w / 2; m.quad(at(a, H[i], 0.012), at(b, H[i], 0.012), at(b, H[i + 1], 0.012), at(a, H[i + 1], 0.012), '#2a2b2a'); }
  for (const s of [-w, w]) for (let i = 0; i < 4; i++) m.limb(at(s, H[i], 0.02), at(s, H[i + 1], 0.02), 0.026, 0.026, W, 4);
  for (let j = 0; j < 4; j++) m.limb(at(-w + j * w / 2, 1.42, 0.02), at(-w + (j + 1) * w / 2, 1.42, 0.02), 0.026, 0.026, W, 4);
  const f = frame(o.x, o.z, o.ang), p = f(0.72, 0, 0), q = f(0.76, 0, 0);
  m.box(p[0], p[2], 0.34, 0.62, o.ang, y + 0.66, y + 0.73, G);
  m.prism(q[0], q[2], 0.1, 0.14, y + 0.73, y + 1.01, 14, '#9aa0a4');
  const hub = f(0, -0.58, y + 1.22), ring = (r, a) => f(Math.cos(a) * r, -0.58, y + 1.22 + Math.sin(a) * r);   // wheel of the winch
  m.limb(f(0, -0.4, y + 1.22), hub, 0.03, 0.03, W, 6);
  for (let i = 0; i < 16; i++) m.limb(ring(0.25, i * Math.PI / 8), ring(0.25, (i + 1) * Math.PI / 8), 0.013, 0.013, W, 4);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const a = i * Math.PI / 2 + Math.PI / 4; m.limb(hub, ring(0.15, a + s * 0.3), 0.011, 0.011, W, 4); m.limb(ring(0.15, a + s * 0.3), ring(0.25, a), 0.011, 0.011, W, 4); }
}

// The other well: a ring under a dark shingled roof on four posts.
export function roofedWell(m, o) {
  const f = frame(o.x, o.z, o.ang);
  m.gy = o.y;
  m.prism(o.x, o.z, 0.6, 0.6, o.y - 0.3, o.y + 0.85, 16, '#b9b5aa'); m.prism(o.x, o.z, 0.68, 0.68, o.y + 0.85, o.y + 0.93, 16, '#8a6b4c');
  for (const u of [-1.35, 1.35]) for (const v of [-1.35, 1.35]) { const p = f(u, v, 0); m.box(p[0], p[2], 0.13, 0.13, o.ang, o.y - 0.3, o.y + 2.25, '#4a372a'); }
  const C = [[-1.8, -1.8], [1.8, -1.8], [1.8, 1.8], [-1.8, 1.8]].map(([u, v]) => f(u, v, o.y + 2.15)), top = f(0, 0, o.y + 3.15);
  for (let i = 0; i < 4; i++) { m.tri(C[i], C[(i + 1) % 4], top, i % 2 ? '#4b352a' : '#553d31'); }
  m.quad(C[0], C[1], C[2], C[3], '#5d4637');
}

// Vines over the way from the gate to the church: white steel frames, leaves on top, low white railings at the sides.
export function vineWalk(m, [a, b], width, height) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]), n = Math.round(L / 2.4), W = '#eceeee';
  for (let i = 0; i <= n; i++) {
    const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n, y = height(x, z), f = frame(x, z, ang), w = width / 2;
    m.gy = y;
    for (const s of [-1, 1]) m.limb(f(0, s * w, y - 0.2), f(0, s * w, y + 2.7), 0.04, 0.04, W, 6);
    for (const [y0, y1] of [[2.7, 3.15], [2.98, 3.42]]) for (const s of [-1, 1]) m.limb(f(0, s * w, y + y0), f(0, 0, y + y1), 0.03, 0.03, W, 5);
    for (let k = -3; k <= 3; k++) m.limb(f(0, k * w / 3.5, y + 3.15 - Math.abs(k) * 0.45 / 3.5), f(0, (k + 0.5) * w / 3.5, y + 3.42 - Math.abs(k + 0.5) * 0.44 / 3.5), 0.018, 0.018, W, 4);
    if (i === n) continue;
    const step = L / n;
    for (const s of [-1, 1]) {
      for (const h of [0.35, 0.95]) m.limb(f(0, s * w, y + h), f(step, s * w, y + h), 0.02, 0.02, W, 4);
      for (let k = 1; k < 9; k++) m.limb(f(step * k / 9, s * w, y + 0.12), f(step * k / 9, s * w, y + 0.95), 0.012, 0.012, W, 4);
      m.limb(f(0, s * w, y + 2.7), f(step, s * w, y + 2.7), 0.025, 0.025, W, 4);
    }
    for (let k = 0; k < 26; k++) {
      const r = (k * 0.618 + i * 0.37) % 1, t = (k * 0.382 + i * 0.71) % 1, v = (r * 2 - 1) * (w + 0.25), p = f(t * step, v, 0);
      m.ball(p[0], y + 3.45 - Math.abs(v) / w * 0.42 + ((k * 7) % 5) * 0.03, p[2], 0.34 + (k % 3) * 0.08, 0.13, ['#4c7a33', '#5a8a3b', '#426c2d', '#6a963f'][k % 4], 7);
    }
  }
}
