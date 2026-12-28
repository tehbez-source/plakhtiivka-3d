import * as THREE from 'three';
import { LITE } from './device.js';

// Every object remembers the ground height under it, so relief exaggeration
// moves it with the terrain without stretching the object itself.
export const relief = [];
relief.push = (e) => Array.prototype.push.call(relief, { geo: e.geo, mesh: e.mesh, ground: e.ground });

const tmp = new THREE.Color();
const Shade = LITE ? Uint8Array : Uint16Array, FULL = LITE ? 255 : 65535;
const grown = (a, n) => { const b = new a.constructor(n); b.set(a); return b; };

// A growing list of floats: four times smaller than a plain array while something large is built.
export class Floats {
  constructor() { this.a = new Float32Array(3000); this.length = 0; }
  push(a, b, c, d) { // one, three or four at a time
    if (this.length + 4 > this.a.length) this.a = grown(this.a, this.a.length * 2);
    const q = this.a;
    q[this.length++] = a;
    if (b === undefined) return;
    q[this.length++] = b; q[this.length++] = c;
    if (d !== undefined) q[this.length++] = d;
  }
  done() { return this.a.slice(0, this.length); }
}

// Reading a colour name takes longer than laying the triangle, and there are few different ones.
const known = new Map();
function paint(col) {
  if (typeof col !== 'string') { tmp.set(col); return; }
  let c = known.get(col);
  if (!c) { tmp.set(col); c = [tmp.r, tmp.g, tmp.b]; if (known.size > 40000) known.clear(); known.set(col, c); return; }
  tmp.r = c[0]; tmp.g = c[1]; tmp.b = c[2];
}

// Triangles are collected in typed arrays from the start: a village in plain arrays takes a gigabyte while it is built.
export class Mesher {
  constructor(withUV = false) {
    this.n = 0; // vertices so far
    this.room = 0;
    this.P = new Float32Array(0); this.G = new Float32Array(0); this.C = new Shade(0); this.N = new Int8Array(0);
    this.U = withUV ? new Float32Array(0) : null;
    this.gy = 0;
    const self = this;
    this.p = { get length() { return self.n * 3; } };
    // round.push([first vertex, normals]): surfaces shaded as smooth
    this.round = { push([first, n]) {
      self.reserve(first + n.length / 3);
      for (let i = 0, o = first * 4; i < n.length; i += 3, o += 4) { self.N[o] = n[i] * 127; self.N[o + 1] = n[i + 1] * 127; self.N[o + 2] = n[i + 2] * 127; self.N[o + 3] = 1; }
    } };
  }

  reserve(n) {
    if (n <= this.room) return;
    this.room = this.room ? Math.max(n, Math.ceil(this.room * (LITE ? 1.5 : 2)), 96) : n;
    this.P = grown(this.P, this.room * 3); this.G = grown(this.G, this.room); this.C = grown(this.C, this.room * 4); this.N = grown(this.N, this.room * 4);
    if (this.U) this.U = grown(this.U, this.room * 2);
  }

  // One corner; the colour is in tmp, k makes it lighter or darker.
  put(v, k = 1, u = 0, w = 0) {
    if (this.n >= this.room) this.reserve(Math.max(this.n + 1, 96));
    const i = this.n++, c = this.C;
    this.P[i * 3] = v[0]; this.P[i * 3 + 1] = v[1]; this.P[i * 3 + 2] = v[2];
    c[i * 4] = Math.min(tmp.r * k, 1) * FULL + 0.5; c[i * 4 + 1] = Math.min(tmp.g * k, 1) * FULL + 0.5; c[i * 4 + 2] = Math.min(tmp.b * k, 1) * FULL + 0.5;
    this.G[i] = this.gy;
    if (this.U) { this.U[i * 2] = u; this.U[i * 2 + 1] = w; }
  }

  // the ground under the last three corners, where a surface follows it
  onGround(a, b, c) { this.G[this.n - 3] = a; this.G[this.n - 2] = b; this.G[this.n - 1] = c; }

  tri(a, b, c, col) {
    paint(col);
    this.put(a, 1, 0, 0); this.put(b, 1, 1, 0); this.put(c, 1, 0, 1);
  }

  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }

  triUV(a, b, c, col, uva, uvb, uvc, ka = 1, kb = 1, kc = 1) {
    paint(col);
    this.put(a, ka, uva[0], uva[1]); this.put(b, kb, uvb[0], uvb[1]); this.put(c, kc, uvc[0], uvc[1]);
  }

  quadUV(a, b, c, d, col, uva, uvb, uvc, uvd, ka = 1, kb = 1, kc = 1, kd = 1) {
    this.triUV(a, b, c, col, uva, uvb, uvc, ka, kb, kc);
    this.triUV(a, c, d, col, uva, uvc, uvd, ka, kc, kd);
  }

  // Outward-wound box with metric UVs (scaleU, scaleV convert metres to UV units).
  boxUV(x, z, L, W, ang, y0, y1, col, top = col, scaleU = 1, scaleV = 1, kBot = 1, kTop = 1) {
    const f = frame(x, z, ang);
    const l = L / 2, w = W / 2, h = (y1 - y0) * scaleV;
    const ul = L * scaleU, uw = W * scaleU;
    const b0 = f(-l, -w, y0), b1 = f(l, -w, y0), b2 = f(l, w, y0), b3 = f(-l, w, y0);
    const t0 = f(-l, -w, y1), t1 = f(l, -w, y1), t2 = f(l, w, y1), t3 = f(-l, w, y1);
    // Outward CCW faces: +v (b3->b2), -v (b1->b0), +u (b2->b1), -u (b0->b3), +y (t3->t2->t1->t0)
    this.quadUV(b3, b2, t2, t3, col, [0, 0], [ul, 0], [ul, h], [0, h], kBot, kBot, kTop, kTop);
    this.quadUV(b1, b0, t0, t1, col, [0, 0], [ul, 0], [ul, h], [0, h], kBot, kBot, kTop, kTop);
    this.quadUV(b2, b1, t1, t2, col, [0, 0], [uw, 0], [uw, h], [0, h], kBot, kBot, kTop, kTop);
    this.quadUV(b0, b3, t3, t0, col, [0, 0], [uw, 0], [uw, h], [0, h], kBot, kBot, kTop, kTop);
    if (top !== null) {
      this.quadUV(t3, t2, t1, t0, top, [0, 0], [ul, 0], [ul, uw], [0, uw], 1, 1, 1, 1);
    }
  }

  // Box in a rotated frame: centre (x,z), size L (along angle) x W, from y0 to y1.
  box(x, z, L, W, ang, y0, y1, col, top = col) {
    const f = frame(x, z, ang);
    const l = L / 2, w = W / 2;
    const b = [f(-l, -w, y0), f(l, -w, y0), f(l, w, y0), f(-l, w, y0)];
    const t = [f(-l, -w, y1), f(l, -w, y1), f(l, w, y1), f(-l, w, y1)];
    for (let i = 0; i < 4; i++) this.quad(b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i], col);
    this.quad(t[0], t[1], t[2], t[3], top);
  }

  // Tapered rod between two points in space (limbs, poles, beams).
  limb(a, b, r0, r1, col, n = 8) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...d) || 1;
    const k = d.map((q) => q / len);
    const ref = Math.abs(k[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let s = cross(k, ref);
    const sl = Math.hypot(...s);
    s = s.map((q) => q / sl);
    const t = cross(k, s);
    const ring = (c, r) => Array.from({ length: n }, (_, i) => {
      const w = i * 2 * Math.PI / n;
      return [0, 1, 2].map((j) => c[j] + r * (s[j] * Math.cos(w) + t[j] * Math.sin(w)));
    });
    const lo = ring(a, r0), hi = ring(b, r1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const nrm = (q, c, r) => [0, 1, 2].map((e) => (q[e] - c[e]) / (r || 1));
      const p = nrm(lo[i], a, r0), q = nrm(lo[j], a, r0);
      this.round.push([this.n, [...p, ...q, ...q, ...p, ...q, ...p]]);
      this.quad(lo[i], lo[j], hi[j], hi[i], col);
      this.tri(hi[i], hi[j], b, col);
    }
  }

  // Prism / frustum with n sides.
  prism(x, z, r0, r1, y0, y1, n, col, rot = Math.PI / n, cap = true) {
    const ring = (r, y) => Array.from({ length: n }, (_, i) => {
      const a = rot + i * 2 * Math.PI / n;
      return [x + r * Math.cos(a), y, z + r * Math.sin(a)];
    });
    const b = ring(r0, y0), t = ring(r1, y1);
    const up = (r0 - r1) / (Math.hypot(r0 - r1, y1 - y0) || 1), out = Math.sqrt(1 - up * up);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (n >= 10) { // round things look round, few-sided ones keep their edges
        const p = [Math.cos(rot + i * 2 * Math.PI / n) * out, up, Math.sin(rot + i * 2 * Math.PI / n) * out];
        const q = [Math.cos(rot + j * 2 * Math.PI / n) * out, up, Math.sin(rot + j * 2 * Math.PI / n) * out];
        this.round.push([this.n, [...p, ...q, ...q, ...p, ...q, ...p]]);
      }
      this.quad(b[i], b[j], t[j], t[i], col);
      if (cap && r1 > 0.01) this.tri(t[i], t[j], [x, y1, z], col);
    }
  }

  // Surface of revolution from [radius, height] pairs, smooth all round. The profile is a curve through the pairs.
  lathe(x, z, y0, profile, n, col) {
    const pts = [];
    const get = (k) => profile[Math.min(Math.max(k, 0), profile.length - 1)];
    const steps = profile.length > 3 ? (LITE ? 2 : 3) : 1;
    for (let k = 0; k < profile.length - 1; k++) for (let i = 0; i < steps; i++) {
      const t = i / steps, q = [get(k - 1), get(k), get(k + 1), get(k + 2)];
      pts.push([0, 1].map((d) => Math.max(0.5 * (2 * q[1][d] + (q[2][d] - q[0][d]) * t + (2 * q[0][d] - 5 * q[1][d] + 4 * q[2][d] - q[3][d]) * t * t
        + (3 * q[1][d] - q[0][d] - 3 * q[2][d] + q[3][d]) * t * t * t), d ? -1e9 : 0)));
    }
    pts.push(get(profile.length - 1));
    const slope = pts.map((_, k) => {
      const a = pts[Math.max(k - 1, 0)], b = pts[Math.min(k + 1, pts.length - 1)];
      const l = Math.hypot(b[1] - a[1], b[0] - a[0]) || 1;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    });
    const m = LITE ? Math.max(Math.round(n * 0.6), 9) : Math.max(n, 20);
    for (let k = 0; k < pts.length - 1; k++) for (let i = 0; i < m; i++) {
      const v = (j, w) => {
        const a = j * 2 * Math.PI / m, c = Math.cos(a), s = Math.sin(a);
        return [[x + pts[w][0] * c, y0 + pts[w][1], z + pts[w][0] * s], [slope[w][0] * c, slope[w][1], slope[w][0] * s]];
      };
      const a = v(i, k), b = v(i + 1, k), c = v(i + 1, k + 1), d = v(i, k + 1);
      this.round.push([this.n, [a, b, c, a, c, d].flatMap((q) => q[1])]);
      this.quad(a[0], b[0], c[0], d[0], col);
    }
  }

  // Ball or egg.
  ball(x, y, z, rx, ry, col, n = 12) {
    const m = LITE ? Math.max(5, Math.round(n * 0.65)) : n, rows = Math.max(3, Math.round(m * 0.55));
    const at = (i, k) => { const a = i * 2 * Math.PI / m, b = k * Math.PI / rows, s = Math.sin(b); return [Math.cos(a) * s, -Math.cos(b), Math.sin(a) * s]; };
    const on = (q) => [x + q[0] * rx, y + q[1] * ry, z + q[2] * rx], nrm = (q) => { const v = [q[0] / rx, q[1] / ry, q[2] / rx], l = Math.hypot(...v) || 1; return v.map((e) => e / l); };
    for (let k = 0; k < rows; k++) for (let i = 0; i < m; i++) {
      const a = at(i, k), b = at(i + 1, k), c = at(i + 1, k + 1), d = at(i, k + 1);
      if (k > 0) { this.round.push([this.n, [...nrm(a), ...nrm(b), ...nrm(c)]]); this.tri(on(a), on(b), on(c), col); }
      if (k < rows - 1 || k === 0) { this.round.push([this.n, [...nrm(a), ...nrm(c), ...nrm(d)]]); this.tri(on(a), on(c), on(d), col); }
    }
  }

  build(material) {
    const n = this.n, geo = new THREE.BufferGeometry(), cut = (a, m) => (a.length === m ? a : a.slice(0, m)), P = cut(this.P, n * 3), N = cut(this.N, n * 4);
    for (let t = 0; t < n; t += 3) {
      const o = t * 3, ax = P[o], ay = P[o + 1], az = P[o + 2], bx = P[o + 3] - ax, by = P[o + 4] - ay, bz = P[o + 5] - az, cx = P[o + 6] - ax, cy = P[o + 7] - ay, cz = P[o + 8] - az;
      let x = by * cz - bz * cy, y = bz * cx - bx * cz, z = bx * cy - by * cx;
      const l = 127 / (Math.hypot(x, y, z) || 1);
      x *= l; y *= l; z *= l;
      for (let i = t * 4; i < t * 4 + 12; i += 4) {
        // the materials flip normals on back faces, so a smooth one must point to the same side as the face
        if (N[i + 3]) { if (x * N[i] + y * N[i + 1] + z * N[i + 2] < 0) { N[i] = -N[i]; N[i + 1] = -N[i + 1]; N[i + 2] = -N[i + 2]; } } else { N[i] = x; N[i + 1] = y; N[i + 2] = z; }
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
    geo.setAttribute('color', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(cut(this.C, n * 4), 4), 3, 0, true));
    if (this.U) geo.setAttribute('uv', new THREE.BufferAttribute(cut(this.U, n * 2), 2));
    geo.computeBoundingSphere();
    relief.push({ geo, ground: cut(this.G, n) });
    this.P = this.C = this.N = this.G = this.U = null; // the arrays with their spare room are not needed any more
    return new THREE.Mesh(geo, material);
  }
}

// One normal for all corners that meet in a point: a round thing without facets.
export function softened(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, sum = new Map(), key = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), s = sum.get(k) || [0, 0, 0]; s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); sum.set(k, s); }
  for (let i = 0; i < p.count; i++) { const s = sum.get(key(i)), l = Math.hypot(...s) || 1; n.setXYZ(i, s[0] / l, s[1] / l, s[2] / l); }
  return geo;
}

export function frame(x, z, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return (u, v, y) => [x + u * c - v * s, y, z + u * s + v * c];
}

export const lambert = (extra = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, ...extra });
