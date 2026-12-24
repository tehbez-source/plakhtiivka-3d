// Spatial helper: orients village houses to the nearest street and checks clearance
// before placing projecting verandas or porches so nothing clips roads, fences, pergolas, or neighbors.

const CELL = 40;
const key = (ix, iz) => `${ix},${iz}`;

function addToGrid(grid, minX, maxX, minZ, maxZ, item) {
  const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
  const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
  for (let ix = x0; ix <= x1; ix++) {
    for (let iz = z0; iz <= z1; iz++) {
      const k = key(ix, iz);
      let bucket = grid.get(k);
      if (!bucket) { bucket = []; grid.set(k, bucket); }
      bucket.push(item);
    }
  }
}

function pointSegDistSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = 0;
  if (l2 > 1e-6) t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  const qx = ax + t * dx, qz = az + t * dz;
  const ex = px - qx, ez = pz - qz;
  return { d2: ex * ex + ez * ez, qx, qz };
}

export function buildLayoutIndex(data) {
  const roadGrid = new Map();
  const obstacleGrid = new Map();

  for (const r of data.roads || []) {
    const hw = (r.w || 6) * 0.5 + 1.2;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [ax, az] = r.p[i], [bx, bz] = r.p[i + 1];
      const seg = { type: 'road', ax, az, bx, bz, r: hw, k: r.k };
      addToGrid(roadGrid, Math.min(ax, bx) - 60, Math.max(ax, bx) + 60, Math.min(az, bz) - 60, Math.max(az, bz) + 60, seg);
      addToGrid(obstacleGrid, Math.min(ax, bx) - hw, Math.max(ax, bx) + hw, Math.min(az, bz) - hw, Math.max(az, bz) + hw, seg);
    }
  }

  for (let idx = 0; idx < (data.buildings || []).length; idx++) {
    const [x, z, L, W, ang] = data.buildings[idx];
    const rad = Math.hypot(L, W) * 0.5 + 0.4;
    const item = { type: 'bldg', idx, x, z, hl: L * 0.5 + 0.35, hw: W * 0.5 + 0.35, c: Math.cos(ang), s: Math.sin(ang) };
    addToGrid(obstacleGrid, x - rad, x + rad, z - rad, z + rad, item);
  }

  for (const f of data.fences || []) {
    const [ax, az, bx, bz] = f;
    const item = { type: 'seg', ax, az, bx, bz, r: 0.9 };
    addToGrid(obstacleGrid, Math.min(ax, bx) - 1, Math.max(ax, bx) + 1, Math.min(az, bz) - 1, Math.max(az, bz) + 1, item);
  }

  for (const p of data.pergolas || []) {
    const [x, z, L, W, ang] = p;
    const rad = Math.hypot(L, W) * 0.5 + 0.3;
    const item = { type: 'bldg', idx: -1, x, z, hl: L * 0.5 + 0.25, hw: W * 0.5 + 0.25, c: Math.cos(ang), s: Math.sin(ang) };
    addToGrid(obstacleGrid, x - rad, x + rad, z - rad, z + rad, item);
  }

  const porches = data.porches || [];

  function streetInfo(x, z, ang) {
    const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
    const list = roadGrid.get(key(ix, iz));
    if (!list) return { hasStreet: false, endFacing: true, streetEnd: 1, streetSide: 1, dist: 999 };
    let bestD2 = Infinity, bestQx = x, bestQz = z;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const res = pointSegDistSq(x, z, s.ax, s.az, s.bx, s.bz);
      if (res.d2 < bestD2) { bestD2 = res.d2; bestQx = res.qx; bestQz = res.qz; }
    }
    const dist = Math.sqrt(bestD2);
    if (dist > 65 || dist < 0.01) return { hasStreet: false, endFacing: true, streetEnd: 1, streetSide: 1, dist };
    const dx = (bestQx - x) / dist, dz = (bestQz - z) / dist;
    const c = Math.cos(ang), s = Math.sin(ang);
    // Project onto local u = (c, s) and v = (-s, c)
    const du = dx * c + dz * s;
    const dv = -dx * s + dz * c;
    return {
      hasStreet: true,
      endFacing: Math.abs(du) >= Math.abs(dv),
      streetEnd: du >= 0 ? 1 : -1,
      streetSide: dv >= 0 ? 1 : -1,
      dist,
    };
  }

  // Test whether an oriented rectangle in building local frame [u0..u1] x [v0..v1] is clear of obstacles.
  function isClear(selfIdx, bx, bz, ang, u0, u1, v0, v1) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const toWorld = (u, v) => [bx + u * c - v * s, bz + u * s + v * c];
    // Sample 5 points (4 corners + center) of the candidate footprint
    const pts = [
      toWorld(u0, v0), toWorld(u1, v0), toWorld(u1, v1), toWorld(u0, v1),
      toWorld((u0 + u1) * 0.5, (v0 + v1) * 0.5),
    ];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of pts) {
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    }
    const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = obstacleGrid.get(key(ix, iz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const ob = list[i];
          if (ob.type === 'bldg') {
            if (ob.idx === selfIdx) continue;
            for (const [px, pz] of pts) {
              const rx = px - ob.x, rz = pz - ob.z;
              const lu = rx * ob.c + rz * ob.s;
              const lv = -rx * ob.s + rz * ob.c;
              if (Math.abs(lu) < ob.hl && Math.abs(lv) < ob.hw) return false;
            }
          } else {
            const r2 = ob.r * ob.r;
            for (const [px, pz] of pts) {
              if (pointSegDistSq(px, pz, ob.ax, ob.az, ob.bx, ob.bz).d2 < r2) return false;
            }
          }
        }
      }
    }
    return true;
  }

  function hasExistingPorchNear(x, z, radius) {
    const r2 = radius * radius;
    for (const p of porches) {
      const dx = p[0] - x, dz = p[1] - z;
      if (dx * dx + dz * dz < r2) return true;
    }
    return false;
  }

  return { streetInfo, isClear, hasExistingPorchNear };
}
