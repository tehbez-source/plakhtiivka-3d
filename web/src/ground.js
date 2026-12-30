// Heights of the ground: the height grid with the river channel and the dam shaped on it. No three.js here, the worker
// that lays the roads uses it too.
// Spatial hash of items, each registered around a set of points.
function bins(size) {
  const map = new Map();
  return {
    add(x0, z0, x1, z1, item) {
      for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++)
        for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) {
          const k = i * 4096 + j;
          if (!map.has(k)) map.set(k, []);
          map.get(k).push(item);
        }
    },
    at: (x, z) => map.get(Math.floor(x / size) * 4096 + Math.floor(z / size)),
  };
}

function segmentDistance(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

export function groundHeights(data) {
  const t = data.terrain, ch = data.channel;
  const bytes = Uint8Array.from(atob(t.h), (c) => c.charCodeAt(0));
  const H = new Int16Array(bytes.buffer);
  const h = (i, j) => H[j * t.nx + i] / 10;

  // the terrain model alone; matches the triangulation of the mesh, so draped things do not sink into it
  const base = (x, z) => {
    const fx = Math.min(Math.max((x - t.x0) / t.step, 0), t.nx - 1.001);
    const fz = Math.min(Math.max((z - t.z0) / t.step, 0), t.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return u + v <= 1
      ? h(i, j) + (h(i + 1, j) - h(i, j)) * u + (h(i, j + 1) - h(i, j)) * v
      : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - u) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - v);
  };

  // The river: every stretch of its line knows the height of the water, the width of the channel between the tops
  // of its banks and the run of a bank (short for the concrete walls of the spillway).
  const river = bins(40), solid = bins(40);
  for (const st of data.streams) for (let i = 0; i < st.p.length - 1; i++) {
    const a = st.p[i], b = st.p[i + 1], m = ch.top + 12;
    const seg = st.y
      ? { a, b, ya: st.y[i], yb: st.y[i + 1], wa: st.ws[i], wb: st.ws[i + 1], ra: st.r[i], rb: st.r[i + 1] }
      : { a, b, wa: ch.top * 2, wb: ch.top * 2, ra: ch.top - ch.bed, rb: ch.top - ch.bed }; // scene without a water profile
    river.add(Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, seg);
  }
  // road embankments are left uncut: the water passes under them in pipes
  for (const c of data.crossings) solid.add(c[0] - 20, c[1] - 20, c[0] + 20, c[1] + 20, c);

  const riverDistance = (x, z) => {
    let d = 1e9;
    for (const s of river.at(x, z) || []) d = Math.min(d, segmentDistance(x, z, s.a, s.b));
    return d;
  };

  // the channel cut into ground of height h
  const channel = (x, z, h) => {
    let d = 1e9, near = null, at = 0;
    for (const s of river.at(x, z) || []) {
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / l2));
      const q = Math.hypot(x - s.a[0] - dx * t, z - s.a[1] - dz * t);
      if (q < d) { d = q; near = s; at = t; }
    }
    if (!near) return h;
    const top = (near.wa + (near.wb - near.wa) * at) / 2;
    if (d >= top) return h;
    for (const [cx, cz, dx, dz, hw] of solid.at(x, z) || []) {
      const rx = x - cx, rz = z - cz;
      if (Math.abs(rx * dx + rz * dz) < 16 && Math.abs(rz * dx - rx * dz) < hw + 2.75) return h; // up to the head walls (river.js)
    }
    const run = Math.min(near.ra + (near.rb - near.ra) * at, top - 0.6);
    const k = Math.min(1, (top - d) / run), slope = k * k * (3 - 2 * k);
    const bed = near.ya === undefined ? h - ch.depth : near.ya + (near.yb - near.ya) * at - (ch.water ?? 0.35);
    return h - Math.max(0, h - bed) * slope;
  };

  // The dam of the reservoir: an embankment with a flat crest, gentler on the side of the water.
  const dam = ch.dam;
  const damBox = dam && dam.line.reduce((q, [x, z]) => [Math.min(q[0], x), Math.min(q[1], z), Math.max(q[2], x), Math.max(q[3], z)], [1e9, 1e9, -1e9, -1e9]);
  const damDistance = (x, z) => {
    if (!dam || x < damBox[0] - 45 || x > damBox[2] + 45 || z < damBox[1] - 45 || z > damBox[3] + 45) return null;
    let d = 1e9, wet = false;
    for (let i = 0; i < dam.line.length - 1; i++) {
      const a = dam.line[i], b = dam.line[i + 1], q = segmentDistance(x, z, a, b);
      if (q < d) { d = q; wet = ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) * dam.side > 0; }
    }
    return { d, wet };
  };
  const damHeight = (x, z) => {
    const q = damDistance(x, z);
    return q ? dam.crest - Math.max(0, q.d - dam.half) / (q.wet ? dam.wet : dam.dry) : -1e9;
  };

  const height = (x, z) => channel(x, z, Math.max(base(x, z), damHeight(x, z)));
  const fineHere = (x, z) => {
    if (riverDistance(x, z) < ch.top + 11) return true;
    const q = damDistance(x, z);
    return !!q && q.d < 34;
  };

  return { H, base, height, fineHere };
}
