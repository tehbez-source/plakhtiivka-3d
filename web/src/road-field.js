// Where the roads are: the fine grid of road-surface.js worked out as plain arrays. No three.js here, it runs in a worker
// (road-worker.js) while the page builds the houses.
import { groundHeights } from './ground.js';
import { RISE } from './lay.js';

// surface codes (scripts/streets.py): 0 good asphalt, 4 old patched asphalt, 1 crushed stone,
// 5 graded earth street, 2 field track
const PAVED = new Set([0, 4]);
let STEP = 1.2;         // grid spacing, metres
const MARGIN = 2.5;    // how far outside a road its vertices are still computed
const FILLET = 3.2;    // radius-like size of the rounding where two roads meet at an angle
const NONE = -3;
export const TILE = 320;      // metres

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Grid point -> number of its vertex, in blocks of 64 by 64: many times quicker than one big Map.
class Index {
  constructor() { this.blocks = new Map(); this.key = NaN; this.block = null; }
  find(i, j, make) {
    const k = (i >> 6) * 4096 + (j >> 6);
    if (k !== this.key) {
      let b = this.blocks.get(k);
      if (!b) { if (!make) return undefined; b = new Int32Array(4096).fill(-1); this.blocks.set(k, b); }
      this.key = k; this.block = b;
    }
    const n = this.block[(i & 63) * 64 + (j & 63)];
    return n < 0 ? undefined : n;
  }
  set(i, j, n) { this.find(i, j, true); this.block[(i & 63) * 64 + (j & 63)] = n; }
}

function buildField(data) {
  const index = new Index();
  const vx = [], vi = [], vj = [];
  // per vertex: paved, dirt (rounded unions), their distance to the nearest centre line and direction,
  // the plain maximum of every surface kind, the open squares, how much of a junction it is
  const F = { P: [], E: [], dp: [], de: [], ptx: [], ptz: [], etx: [], etz: [], k0: [], k4: [], k1: [], k5: [], k2: [], q: [], junc: [] };
  const vertex = (i, j) => {
    let n = index.find(i, j, true);
    if (n === undefined) {
      n = vx.length;
      index.set(i, j, n);
      vx.push(1); vi.push(i); vj.push(j);
      F.P.push(NONE); F.E.push(NONE); F.dp.push(12); F.de.push(12);
      F.ptx.push(0); F.ptz.push(0); F.etx.push(0); F.etz.push(0);
      F.k0.push(NONE); F.k4.push(NONE); F.k1.push(NONE); F.k5.push(NONE); F.k2.push(NONE); F.q.push(-20); F.junc.push(0);
    }
    return n;
  };

  // one road at a time: its own best value per vertex first, then merged into the union
  let stamp = 0, room = 1 << 16, seen = new Int32Array(room), oI = new Float64Array(room), oD = new Float64Array(room), oX = new Float64Array(room), oZ = new Float64Array(room);
  const touched = [];
  const road = (pts, widths, kind) => {
    stamp++;
    touched.length = 0;
    for (let s = 0; s < pts.length - 1; s++) {
      const [ax, az] = pts[s], [bx, bz] = pts[s + 1];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      if (l2 < 1e-4) continue;
      const l = Math.sqrt(l2), ha = widths[s] / 2, hb = widths[s + 1] / 2;
      const reach = Math.max(ha, hb) + MARGIN;
      const i0 = Math.ceil((Math.min(ax, bx) - reach) / STEP), i1 = Math.floor((Math.max(ax, bx) + reach) / STEP);
      const j0 = Math.ceil((Math.min(az, bz) - reach) / STEP), j1 = Math.floor((Math.max(az, bz) + reach) / STEP);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const px = i * STEP - ax, pz = j * STEP - az;
        const t = Math.min(1, Math.max(0, (px * dx + pz * dz) / l2));
        const d = Math.hypot(px - t * dx, pz - t * dz);
        const inside = ha + (hb - ha) * t - d;
        if (inside < -MARGIN) continue;
        const n = vertex(i, j);
        if (n >= room) { room *= 2; const more = (a) => { const b = new a.constructor(room); b.set(a); return b; }; seen = more(seen); oI = more(oI); oD = more(oD); oX = more(oX); oZ = more(oZ); }
        if (seen[n] !== stamp) { seen[n] = stamp; touched.push(n); oI[n] = inside; oD[n] = d; oX[n] = dx / l; oZ[n] = dz / l; } else {
          if (inside > oI[n]) { oI[n] = inside; oX[n] = dx / l; oZ[n] = dz / l; }
          if (d < oD[n]) oD[n] = d;
        }
      }
    }
    const paved = PAVED.has(kind);
    const U = paved ? F.P : F.E, D = paved ? F.dp : F.de, TX = paved ? F.ptx : F.etx, TZ = paved ? F.ptz : F.etz;
    const K = F['k' + kind] || F.k5;
    for (const n of touched) {
      const inside = oI[n], d = oD[n], tx = oX[n], tz = oZ[n];
      K[n] = Math.max(K[n], inside);
      if (d < D[n]) D[n] = d;
      const cur = U[n];
      if (TX[n] === 0 && TZ[n] === 0) { U[n] = inside; TX[n] = tx; TZ[n] = tz; continue; }
      const cross = Math.abs(TX[n] * tz - TZ[n] * tx); // 0 for the same street carrying on
      const h = Math.max(FILLET - Math.abs(cur - inside), 0) / FILLET;
      F.junc[n] = Math.max(F.junc[n], cross * clamp01((Math.min(cur, inside) + 1.5) / 2));
      if (inside > cur) { TX[n] = tx; TZ[n] = tz; }
      U[n] = Math.max(cur, inside) + cross * h * h * FILLET / 4;
    }
  };

  for (const r of data.roads) road(r.p, r.ws || r.p.map(() => r.w), r.k);
  // an entrance opens towards the street, where wheels cut the corners
  for (const [x0, z0, x1, z1, w, k] of data.drives) {
    const L = Math.hypot(x1 - x0, z1 - z0) || 1, at = (d) => [x0 + (x1 - x0) * d / L, z0 + (z1 - z0) * d / L];
    road([[x0, z0], at(Math.min(1.1, L / 3)), at(Math.min(2.6, L / 2)), [x1, z1]], [w + 2.4, w + 1.0, w, w * 0.92], k);
  }
  for (const p of data.paths) road(p, p.map(() => 3), 1);

  // worn ground where roads meet, with the outline it has on the picture (scripts/measure_roads.py)
  for (const { k: kind, r, h } of data.roadAreas || []) {
    const rings = [r, ...h], xs = r.map((p) => p[0]), zs = r.map((p) => p[1]), paved = PAVED.has(kind);
    const U = paved ? F.P : F.E, K = F['k' + kind] || F.k5;
    for (let i = Math.ceil((Math.min(...xs) - MARGIN) / STEP); i <= (Math.max(...xs) + MARGIN) / STEP; i++) {
      for (let j = Math.ceil((Math.min(...zs) - MARGIN) / STEP); j <= (Math.max(...zs) + MARGIN) / STEP; j++) {
        const x = i * STEP, z = j * STEP;
        let d2 = Infinity, inside = false;
        for (const ring of rings) for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
          const [ax, az] = ring[a], [bx, bz] = ring[b], dx = bx - ax, dz = bz - az;
          if ((az > z) !== (bz > z) && x < ax + dx * (z - az) / dz) inside = !inside;
          const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          d2 = Math.min(d2, (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2);
        }
        const value = (inside ? 1 : -1) * Math.sqrt(d2) + 0.25;
        if (value < -MARGIN) continue;
        const n = vertex(i, j), strip = Math.max(F.P[n], F.E[n]);
        U[n] = Math.max(U[n], value);
        K[n] = Math.max(K[n], value);
        F.junc[n] = Math.max(F.junc[n], clamp01((value - Math.max(strip, 0)) / 1.2));
      }
    }
  }
  // the open squares: signed distance to their outline
  for (const ring of data.plazas) {
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    for (let i = Math.ceil((Math.min(...xs) - 18) / STEP); i <= (Math.max(...xs) + 18) / STEP; i++) {
      for (let j = Math.ceil((Math.min(...zs) - 18) / STEP); j <= (Math.max(...zs) + 18) / STEP; j++) {
        const x = i * STEP, z = j * STEP;
        let d2 = Infinity, inside = false;
        for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
          const [ax, az] = ring[a], [bx, bz] = ring[b];
          if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
          const dx = bx - ax, dz = bz - az;
          const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          d2 = Math.min(d2, (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2);
        }
        const value = (inside ? 1 : -1) * Math.sqrt(d2);
        // streets around the square know how far it is, for a gradual change of the surface
        const n = value < -MARGIN ? index.find(i, j) : vertex(i, j);
        if (n !== undefined) F.q[n] = Math.max(F.q[n], Math.min(value, 12));
      }
    }
  }
  // wide rounding where a street opens into a square
  for (let n = 0; n < vi.length; n++) {
    if (F.q[n] < -8 || F.P[n] <= NONE) continue;
    const h = Math.max(9 - Math.abs(F.q[n] - F.P[n]), 0) / 9;
    F.P[n] = Math.max(F.P[n], Math.max(F.q[n], F.P[n]) + h * h * 2.25);
    F.junc[n] = Math.max(F.junc[n], clamp01((F.q[n] + 6) / 8));
  }
  return { index, vi, vj, F };
}

// What the calculation needs of the scene.
export const forRoads = ({ terrain, streams, channel, crossings, dam, roads, drives, paths, roadAreas, plazas }) => ({ terrain, streams, channel, crossings, dam, roads, drives, paths, roadAreas, plazas });

export function roadField(data, step) {
  STEP = step;
  const { height } = groundHeights(data);
  const { index, vi, vj, F } = buildField(data);
  const n = vi.length;
  const pos = new Float32Array(n * 3), up = new Int8Array(n * 4), ground = new Float32Array(n);
  const a = new Int16Array(n * 4), b = new Uint8Array(n * 4), sq = new Int16Array(n * 2), near = (v) => Math.round(Math.max(-120, Math.min(120, v)) * 256);
  for (let v = 0; v < n; v++) {
    const x = vi[v] * STEP, z = vj[v] * STEP, y = height(x, z);
    pos[v * 3] = x; pos[v * 3 + 1] = y + RISE; pos[v * 3 + 2] = z;
    up[v * 4 + 1] = 127;
    ground[v] = y;
    a[v * 4] = near(F.P[v]); a[v * 4 + 1] = near(F.E[v]); a[v * 4 + 2] = near(F.dp[v]); a[v * 4 + 3] = near(F.de[v]);
    const oldness = clamp01(0.5 + (F.k4[v] - F.k0[v]) / 3);
    const stone = clamp01(0.5 + (F.k1[v] - Math.max(F.k5[v], F.k2[v])) / 3);
    const track = clamp01(0.5 + (F.k2[v] - Math.max(F.k5[v], F.k1[v])) / 3);
    const flat = (m, other) => (m <= NONE && other <= NONE ? 0 : m <= NONE ? 0 : other <= NONE ? 1 : null);
    b.set([flat(F.k4[v], F.k0[v]) ?? oldness, flat(F.k1[v], Math.max(F.k5[v], F.k2[v])) ?? stone,
      flat(F.k2[v], Math.max(F.k5[v], F.k1[v])) ?? track, clamp01(F.junc[v])].map((e) => Math.round(e * 255)), v * 4);
    sq[v * 2] = near(F.q[v]);
  }
  // cut into tiles, each with a fine grid for near views and a twice coarser one for far views
  const inside = (v) => (v === undefined ? NONE : Math.max(F.P[v], F.E[v], F.q[v]));
  const tiles = new Map();
  for (let v = 0; v < n; v++) {
    const i = vi[v], j = vj[v];
    const at = (di, dj) => index.find(i + di, j + dj);
    for (const [level, step] of [[0, 1], [1, 2]]) {
      if (step > 1 && (i % step || j % step)) continue;
      const e = at(step, 0), so = at(0, step), d = at(step, step);
      if (e === undefined || so === undefined || d === undefined) continue;
      if (Math.max(inside(v), inside(e), inside(so), inside(d)) < -0.15) continue;
      const key = Math.floor(i * STEP / TILE) * 4096 + Math.floor(j * STEP / TILE) + 2048;
      let tile = tiles.get(key);
      if (!tile) tiles.set(key, tile = [[], []]);
      tile[level].push(v, so, d, v, d, e);
    }
  }
  return { pos, up, ground, a, b, sq, tiles: [...tiles].map(([key, levels]) => [key, ...levels.map((f) => new Uint32Array(f))]) };
}
