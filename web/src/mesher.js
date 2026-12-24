import * as THREE from 'three';

// Every object remembers the ground height under it, so relief exaggeration
// moves it with the terrain without stretching the object itself.
export const relief = [];

const tmp = new THREE.Color();

export class Mesher {
  constructor(withUV = false) {
    this.p = [];
    this.c = [];
    this.g = [];
    this.u = withUV ? [] : null;
    this.gy = 0;
    this.round = []; // [first vertex, normals]: surfaces shaded as smooth
  }

  tri(a, b, c, col) {
    tmp.set(col);
    const { r, g, b: bl } = tmp;
    const gy = this.gy;
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.c.push(r, g, bl, r, g, bl, r, g, bl);
    this.g.push(gy, gy, gy);
    if (this.u) this.u.push(0, 0, 1, 0, 0, 1);
  }

  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }

  triUV(a, b, c, col, uva, uvb, uvc, ka = 1, kb = 1, kc = 1) {
    tmp.set(col);
    const { r, g, b: bl } = tmp;
    const gy = this.gy;
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.c.push(r * ka, g * ka, bl * ka, r * kb, g * kb, bl * kb, r * kc, g * kc, bl * kc);
    this.g.push(gy, gy, gy);
    if (this.u) this.u.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
  }

  quadUV(a, b, c, d, col, uva, uvb, uvc, uvd, ka = 1, kb = 1, kc = 1, kd = 1) {
    tmp.set(col);
    const { r, g, b: bl } = tmp;
    const gy = this.gy;
    this.p.push(
      a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
      a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2],
    );
    this.c.push(
      r * ka, g * ka, bl * ka, r * kb, g * kb, bl * kb, r * kc, g * kc, bl * kc,
      r * ka, g * ka, bl * ka, r * kc, g * kc, bl * kc, r * kd, g * kd, bl * kd,
    );
    this.g.push(gy, gy, gy, gy, gy, gy);
    if (this.u) {
      this.u.push(
        uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1],
        uva[0], uva[1], uvc[0], uvc[1], uvd[0], uvd[1],
      );
    }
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
      this.round.push([this.p.length / 3, [...p, ...q, ...q, ...p, ...q, ...p]]);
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
        this.round.push([this.p.length / 3, [...p, ...q, ...q, ...p, ...q, ...p]]);
      }
      this.quad(b[i], b[j], t[j], t[i], col);
      if (cap && r1 > 0.01) this.tri(t[i], t[j], [x, y1, z], col);
    }
  }

  // Surface of revolution from [radius, height] pairs, smooth all round. The profile is a curve through the pairs.
  lathe(x, z, y0, profile, n, col) {
    const pts = [];
    const get = (k) => profile[Math.min(Math.max(k, 0), profile.length - 1)];
    const steps = profile.length > 3 ? 3 : 1;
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
    const m = Math.max(n, 20);
    for (let k = 0; k < pts.length - 1; k++) for (let i = 0; i < m; i++) {
      const v = (j, w) => {
        const a = j * 2 * Math.PI / m, c = Math.cos(a), s = Math.sin(a);
        return [[x + pts[w][0] * c, y0 + pts[w][1], z + pts[w][0] * s], [slope[w][0] * c, slope[w][1], slope[w][0] * s]];
      };
      const a = v(i, k), b = v(i + 1, k), c = v(i + 1, k + 1), d = v(i, k + 1);
      this.round.push([this.p.length / 3, [a, b, c, a, c, d].flatMap((q) => q[1])]);
      this.quad(a[0], b[0], c[0], d[0], col);
    }
  }

  // Ball or egg.
  ball(x, y, z, rx, ry, col, n = 12) {
    const prof = [];
    for (let k = 0; k <= 6; k++) prof.push([Math.max(rx * Math.sin(k * Math.PI / 6), 0.001), ry - ry * Math.cos(k * Math.PI / 6)]);
    this.lathe(x, z, y - ry, prof, n, col);
  }

  build(material) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.p);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.u) geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    geo.computeVertexNormals();
    // the materials flip normals on back faces, so a smooth one must point to the same side as the face
    const nor = geo.attributes.normal.array;
    for (const [first, n] of this.round) for (let i = 0; i < n.length; i += 3) {
      const o = first * 3 + i;
      const s = nor[o] * n[i] + nor[o + 1] * n[i + 1] + nor[o + 2] * n[i + 2] < 0 ? -1 : 1;
      nor[o] = n[i] * s; nor[o + 1] = n[i + 1] * s; nor[o + 2] = n[i + 2] * s;
    }
    geo.computeBoundingSphere();
    relief.push({ geo, base: pos.slice(), ground: new Float32Array(this.g) });
    const mesh = new THREE.Mesh(geo, material);
    return mesh;
  }
}

export function frame(x, z, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return (u, v, y) => [x + u * c - v * s, y, z + u * s + v * c];
}

export const lambert = (extra = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, ...extra });
