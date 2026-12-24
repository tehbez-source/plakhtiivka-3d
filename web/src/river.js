// The river in its cut channel: water, reeds, road crossings and the reservoir dam.
import * as THREE from 'three';
import { Mesher, frame, lambert, relief } from './mesher.js';

function resample(line, step) {
  const out = [line[0]];
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  return out;
}

const normalAt = (p, i) => {
  const a = p[Math.max(i - 1, 0)], b = p[Math.min(i + 1, p.length - 1)];
  const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1;
  return [-dz / d, dx / d];
};

function water(data, terrain, group) {
  const { depth } = data.channel;
  const pos = [], ground = [];
  for (const { p: line } of data.streams) {
    const p = resample(line, 4);
    const edge = (i, s) => {
      const n = normalAt(p, i), x = p[i][0] + n[0] * s, z = p[i][1] + n[1] * s;
      const bed = terrain.base(p[i][0], p[i][1]) - depth;
      return { v: [x, bed + 0.35, z], g: bed };
    };
    for (let i = 0; i < p.length - 1; i++) {
      const a = edge(i, -2.6), b = edge(i, 2.6), c = edge(i + 1, 2.6), d = edge(i + 1, -2.6);
      for (const q of [a, b, c, a, c, d]) { pos.push(...q.v); ground.push(q.g); }
    }
  }
  const geo = new THREE.BufferGeometry();
  const base = new Float32Array(pos);
  geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  relief.push({ geo, base, ground: new Float32Array(ground) });
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: '#4d7373', shininess: 70, specular: '#88aab8', side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  group.add(mesh);
}

// Tufts of reeds on the bed and lower banks.
function reeds(data, terrain, group) {
  const tuft = [];
  for (let k = 0; k < 5; k++) {
    const a = k * 2.4, r = 0.28 * (k % 3) / 2, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 1 + 0.35 * ((k * 7) % 3) / 2;
    const tx = Math.cos(a + 1.57) * 0.09, tz = Math.sin(a + 1.57) * 0.09;
    tuft.push(x - tx, 0, z - tz, x + tx, 0, z + tz, x * 2.2, h, z * 2.2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tuft, 3));
  const up = new Float32Array(tuft.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spots = [];
  const { bed, top } = data.channel;
  for (const { p: line } of data.streams) {
    const p = resample(line, 1.6);
    p.forEach((q, i) => {
      const n = normalAt(p, i);
      for (const side of [-1, 1]) {
        if (rnd() < 0.3) continue;
        const s = side * (2.3 + rnd() * (bed - 2.3 + (rnd() < 0.3 ? (top - bed) * 0.5 : 0.6)));
        spots.push([q[0] + n[0] * s + rnd() - 0.5, q[1] + n[1] * s + rnd() - 0.5]);
      }
    });
  }
  // blocks of 600 m so that off-screen reeds are not drawn
  const blocks = new Map();
  for (const s of spots) {
    if (data.crossings.some(([cx, cz, dx, dz, hw]) => Math.abs((s[0] - cx) * dx + (s[1] - cz) * dz) < 16 && Math.abs((s[1] - cz) * dx - (s[0] - cx) * dz) < hw + 3.4)) continue;
    const k = Math.floor(s[0] / 600) * 4096 + Math.floor(s[1] / 600);
    if (!blocks.has(k)) blocks.set(k, []);
    blocks.get(k).push(s);
  }
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const tints = ['#b59a5c', '#9c8650', '#8a8f46', '#c4ab6e', '#77833f'];
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  for (const list of blocks.values()) {
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    const ground = new Float32Array(list.length), base = new Float32Array(list.length);
    list.forEach(([x, z], i) => {
      const y = terrain.height(x, z), k = 0.8 + rnd() * 0.8;
      dummy.position.set(x, y - 0.05, z);
      dummy.rotation.y = rnd() * 6.28;
      dummy.scale.set(k, k, k);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(tints[Math.floor(rnd() * tints.length)]));
      ground[i] = y;
      base[i] = y - 0.05;
    });
    mesh.computeBoundingSphere();
    relief.push({ mesh, base, ground });
    group.add(mesh);
  }
}

// Embankment crossing: concrete head walls with culvert openings, parapets or railings along the road.
function crossings(data, terrain, m) {
  const { depth, top } = data.channel;
  for (const [x, z, dx, dz, hw, main] of data.crossings) {
    const ang = Math.atan2(dz, dx), f = frame(x, z, ang); // u along the road, v along the river
    const deck = terrain.base(x, z);
    m.gy = deck;
    const half = top + 1.5, wall = hw + 2.8;
    const box = (u, v, lu, lv, y0, y1, col, cap = col) => {
      const p = f(u, v, 0);
      m.box(p[0], p[2], lu, lv, ang, deck + y0, deck + y1, col, cap);
    };
    for (const s of [-1, 1]) {
      // deep enough to stay closed when the relief is exaggerated
      box(0, s * wall, half * 2, 0.55, -depth * 3, 0.12, '#a9a69c', '#c9c6bc');
      box(0, s * (wall + 0.03), half * 2 + 0.2, 0.66, 0.02, 0.22, '#c4c1b6');
      for (const u of [-1.35, 1.35]) { // two concrete pipes
        const v = s * (wall + 0.3), cy = deck - depth + 0.85;
        const ring = (r, w, col) => {
          for (let k = 0; k < 12; k++) {
            const a = k * Math.PI / 6, b = (k + 1) * Math.PI / 6;
            m.tri(f(u, v + s * w, cy), f(u + Math.cos(a) * r, v + s * w, cy + Math.sin(a) * r), f(u + Math.cos(b) * r, v + s * w, cy + Math.sin(b) * r), col);
          }
        };
        ring(0.95, 0, '#c2bfb4');
        ring(0.72, 0.02, '#1b1d1c');
      }
      // wing walls stepping down along the banks
      for (const u of [-half, half]) for (let k = 0; k < 4; k++) box(u, s * (wall + 0.6 + k * 1.1), 0.45, 1.15, -depth * 3, -0.25 - k * 0.55, '#a9a69c');
      const rail = hw + 1.55;
      if (main) { // steel railing over the channel
        for (let u = -half; u <= half + 0.01; u += 2) box(u, s * rail, 0.14, 0.14, -0.3, 1.1, '#e8e6dd');
        for (const y of [0.55, 1.05]) box(0, s * rail, half * 2, 0.09, y, y + 0.09, '#e8e6dd');
        for (let u = -half; u < half; u += 4) box(u + 1, s * rail, 2, 0.1, 1.04, 1.16, '#c4473a');
      } else { // short concrete guard posts, painted white
        for (let u = -half; u <= half + 0.01; u += 2.5) {
          box(u, s * rail, 0.28, 0.28, -0.3, 0.85, '#e9e7df');
          box(u, s * rail, 0.3, 0.3, 0.6, 0.75, '#2c2d2c');
        }
      }
    }
  }
}

function dam(data, terrain, m) {
  const water = data.water.find((w) => w.dam) || data.water[0];
  if (!data.dam.length || !water) return;
  const level = water.level, crest = level + 1.8;
  const cx = water.ring.reduce((s, p) => s + p[0], 0) / water.ring.length;
  const cz = water.ring.reduce((s, p) => s + p[1], 0) / water.ring.length;
  const p = resample(data.dam, 5);
  m.gy = level;
  const at = (i, off, y) => {
    let n = normalAt(p, i);
    if ((cx - p[i][0]) * n[0] + (cz - p[i][1]) * n[1] < 0) n = [-n[0], -n[1]]; // positive = towards the water
    return [p[i][0] + n[0] * off, y, p[i][1] + n[1] * off];
  };
  for (let i = 0; i < p.length - 1; i++) {
    const g0 = terrain.base(...at(i, -12, 0).filter((_, k) => k !== 1)) - 1.5;
    const g1 = terrain.base(...at(i + 1, -12, 0).filter((_, k) => k !== 1)) - 1.5;
    const slab = i % 2 ? '#c3bfb2' : '#b4b0a4';
    m.quad(at(i, 3, crest), at(i + 1, 3, crest), at(i + 1, 10, level - 1.5), at(i, 10, level - 1.5), slab);
    m.quad(at(i, 3, crest), at(i + 1, 3, crest), at(i + 1, -3, crest), at(i, -3, crest), '#b9a98a');
    m.quad(at(i, -3, crest), at(i + 1, -3, crest), at(i + 1, -13, Math.min(g1, crest)), at(i, -13, Math.min(g0, crest)), '#72904e');
    m.quad(at(i, 2.8, crest), at(i + 1, 2.8, crest), at(i + 1, 2.8, crest + 0.35), at(i, 2.8, crest + 0.35), '#d6d3c8');
  }
}

export function createRiver(data, terrain) {
  const group = new THREE.Group();
  water(data, terrain, group);
  reeds(data, terrain, group);
  const m = new Mesher();
  crossings(data, terrain, m);
  dam(data, terrain, m);
  const mesh = m.build(lambert());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}
