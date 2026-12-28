// Overlay of the relief-map mode: roads, river and water as thin guides, and spot heights.
import * as THREE from 'three';
import { relief } from './mesher.js';

function lines(paths, height, lift, colour) {
  const pos = [], ground = [];
  for (const p of paths) for (let i = 0; i < p.length - 1; i++) {
    const n = Math.max(1, Math.ceil(Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) / 8));
    for (let k = 0; k < n; k++) for (const t of [k / n, (k + 1) / n]) {
      const x = p[i][0] + (p[i + 1][0] - p[i][0]) * t, z = p[i][1] + (p[i + 1][1] - p[i][1]) * t;
      const y = height(x, z);
      pos.push(x, y + lift, z);
      ground.push(y);
    }
  }
  const geo = new THREE.BufferGeometry();
  const base = new Float32Array(pos);
  geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
  relief.push({ geo, base, ground: new Float32Array(ground) });
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: colour }));
}

export function createReliefMap(data, terrain) {
  const group = new THREE.Group();
  group.add(lines(data.roads.map((r) => r.p), terrain.base, 1.2, '#2b2b2b'));
  group.add(lines(data.streams.map((s) => s.p), terrain.base, 1.5, '#0b3fae'));
  group.add(lines(data.water.map((w) => w.ring), terrain.base, 1.5, '#0b3fae'));
  group.visible = false;

  // highest and lowest ground inside the outline, the reservoir and a few known places
  let top = null, low = null;
  const t = data.terrain;
  for (let x = t.x0 + 30; x < t.x0 + (t.nx - 1) * t.step - 30; x += 30) {
    // where the outline crosses this column: inside lies between every other pair
    const cut = [];
    data.boundary.forEach(([ax, az], i, r) => { const [bx, bz] = r[(i + 1) % r.length]; if ((ax > x) !== (bx > x)) cut.push(az + (bz - az) * (x - ax) / (bx - ax)); });
    cut.sort((a, b) => a - b);
    for (let z = t.z0 + 30; z < t.z0 + (t.nz - 1) * t.step - 30; z += 30) {
      let k = 0;
      while (k < cut.length && cut[k] < z) k++;
      if (!(k % 2)) continue;
      const y = terrain.base(x, z);
      if (!top || y > top.y) top = { x, y, z };
      if (!low || y < low.y) low = { x, y, z };
    }
  }
  const at = (x, z, key, y = terrain.base(x, z)) => ({ x, y, z, key });
  const spots = [at(top.x, top.z, 'highest'), at(low.x, low.z, 'lowest')];
  const lake = data.water.find((w) => w.dam);
  if (lake) spots.push(at(data.dam[0][0], data.dam[0][1], 'lake', lake.level));
  for (const [id, key] of [['church', 'church'], ['dk', 'dk'], ['lyceum', 'lyceum'], ['school2', 'school2'], ['cemetery', 'cemetery'], ['farm', 'farm']]) {
    const m = data.marks.find((k) => k.id === id);
    spots.push(at(m.x, m.z, key));
  }
  terrain.setRange(low.y, top.y);
  return { group, spots, low: low.y, high: top.y };
}
