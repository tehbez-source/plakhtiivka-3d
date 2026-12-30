// The river in its channel: water, reeds, road crossings, the concrete spillway and the dam of the reservoir.
import * as THREE from 'three';
import { Mesher, frame, lambert, relief } from './mesher.js';
import { LITE } from './device.js';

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

// Stream lines with what the scene knows at each point: water height, channel width, run of the bank.
// A scene without a water profile gets the old fixed channel.
function profiles(data, terrain) {
  const ch = data.channel;
  return data.streams.filter((st) => st.p.length > 1).map((st) => ({
    p: st.p,
    y: st.y || st.p.map(([x, z]) => terrain.base(x, z) - ch.depth + 0.35),
    w: st.ws || st.p.map(() => ch.top * 2),
    r: st.r || st.p.map(() => ch.top - ch.bed),
    reed: st.reed || st.p.map(() => 0.4), // 1: no open water, dry reeds from bank to bank (pictures of 2018 and 2024)
  }));
}

// Surfaces that are part of the ground (water, concrete, the faces of the dam): when the relief is exaggerated
// every vertex rises with its own height, as the terrain does.
class Ground {
  constructor() { this.pos = []; this.col = []; this.c = new THREE.Color(); }

  quad(a, b, c, d, col) {
    this.c.set(col);
    for (const q of [a, b, c, a, c, d]) { this.pos.push(q[0], q[1], q[2]); this.col.push(this.c.r, this.c.g, this.c.b); }
  }

  mesh(material) {
    const geo = new THREE.BufferGeometry();
    const base = new Float32Array(this.pos), ground = new Float32Array(base.length / 3);
    for (let i = 0; i < ground.length; i++) ground[i] = base[i * 3 + 1];
    geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    relief.push({ geo, base, ground });
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    return mesh;
  }
}

function water(lines, group) {
  const g = new Ground();
  for (const { p, y, w, r, reed } of lines) {
    const edge = (i, s) => {
      const n = normalAt(p, i), top = w[i] / 2, half = top - Math.min(r[i], top - 0.6) + (r[i] < 1 ? 0 : 0.3);
      const open = half * (r[i] < 1 ? 1 : 1.02 - 0.55 * reed[i]);
      return [p[i][0] + n[0] * s * open, y[i] - 0.12 * reed[i], p[i][1] + n[1] * s * open];
    };
    // the concrete chute of the dam is dry, and so is the bed where the reeds stand from bank to bank
    for (let i = 0; i < p.length - 1; i++) if (r[i] >= 1 && r[i + 1] >= 1 && Math.min(reed[i], reed[i + 1]) < 0.8) g.quad(edge(i, -1), edge(i, 1), edge(i + 1, 1), edge(i + 1, -1), '#ffffff');
  }
  const material = new THREE.MeshPhongMaterial({ color: '#4d7373', shininess: 70, specular: '#88aab8', side: THREE.DoubleSide });
  Object.assign(material.userData, { ice: true, snow: '0.7 * smoothstep(0.35, 0.7, snNoise(snAt.xz * 0.16))' });
  group.add(g.mesh(material));
}

// Tufts of reeds on the bed and the lower banks, as wide as the channel is.
function reeds(data, lines, terrain, group) {
  const tuft = [];
  for (let k = 0; k < 14; k++) { // thin stems, leaning a little; every third carries a plume
    const a = k * 2.4, r = 0.11 * Math.sqrt(k), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 1.15 + 0.6 * ((k * 0.618) % 1), lx = x * 1.5 + 0.1 * Math.sin(k), lz = z * 1.5 + 0.1 * Math.cos(k * 1.7);
    const tx = Math.cos(a + 1.57) * 0.02, tz = Math.sin(a + 1.57) * 0.02;
    tuft.push(x - tx, 0, z - tz, x + tx, 0, z + tz, lx, h, lz);
    if (k % 2) tuft.push(x, h * 0.4, z, x + tx, h * 0.42, z + tz, x + Math.cos(a * 1.3) * 0.3, h * 0.74, z + Math.sin(a * 1.3) * 0.3);
    if (k % 3 === 0) tuft.push(lx - tx * 1.1, h * 0.97, lz - tz * 1.1, lx + tx * 1.1, h * 0.97, lz + tz * 1.1, lx * 1.1, h * 1.13, lz * 1.1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tuft, 3));
  const up = new Float32Array(tuft.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spots = [];
  for (const { p, w, r, reed } of lines) for (let i = 0; i < p.length - 1; i++) {
    if (r[i] < 1) continue; // concrete
    const top = w[i] / 2, bed = top - Math.min(r[i], top - 0.6);
    const len = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]), n = normalAt(p, i);
    for (let k = 0; k < len * bed * reed[i] * (LITE ? 0.5 : 1.1); k++) { // the bed itself
      const t = rnd(), s = (rnd() * 2 - 1) * (bed + 0.6);
      spots.push([p[i][0] + (p[i + 1][0] - p[i][0]) * t + n[0] * s, p[i][1] + (p[i + 1][1] - p[i][1]) * t + n[1] * s]);
    }
    for (let k = 0; k < len / (LITE ? 1.6 : 0.8); k++) {
      const t = rnd();
      for (const side of [-1, 1]) {
        if (rnd() < 0.3) continue;
        const s = side * (Math.max(bed - 0.4, 0.3) + rnd() * (rnd() < 0.35 ? top - bed : 0.9));
        spots.push([p[i][0] + (p[i + 1][0] - p[i][0]) * t + n[0] * s + rnd() - 0.5, p[i][1] + (p[i + 1][1] - p[i][1]) * t + n[1] * s + rnd() - 0.5]);
      }
    }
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
  material.onBeforeCompile = (s) => { // thin things take the light of the sky from both sides
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  const tints = ['#a99a62', '#8f8a50', '#7d8a44', '#b5a66c', '#6c7d3c', '#64783a'];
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
function crossings(data, lines, terrain, m) {
  const water = data.channel.water ?? 0.35;
  for (const [x, z, dx, dz, hw, main] of data.crossings) {
    const ang = Math.atan2(dz, dx), f = frame(x, z, ang); // u along the road, v along the river
    const deck = terrain.base(x, z);
    // the channel where the road crosses it
    let top = data.channel.top, bed = deck - data.channel.depth, best = 1e9;
    for (const { p, y, w } of lines) for (let i = 0; i < p.length; i++) {
      const d = Math.hypot(p[i][0] - x, p[i][1] - z);
      if (d < best) { best = d; top = w[i] / 2; bed = y[i] - water; }
    }
    const depth = Math.max(deck - bed, 1.2);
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
      const pipes = top > 5.5 ? [-1.35, 1.35] : [0];
      for (const u of pipes) { // concrete pipes
        const v = s * (wall + 0.3), cy = bed + 0.8;
        const ring = (r, w, col) => {
          for (let k = 0; k < 12; k++) {
            const a = k * Math.PI / 6, b = (k + 1) * Math.PI / 6;
            m.tri(f(u, v + s * w, cy), f(u + Math.cos(a) * r, v + s * w, cy + Math.sin(a) * r), f(u + Math.cos(b) * r, v + s * w, cy + Math.sin(b) * r), col);
          }
        };
        ring(0.9, 0, '#c2bfb4');
        ring(0.68, 0.02, '#1b1d1c');
      }
      // wing walls stepping down along the banks
      for (const u of [-half, half]) for (let k = 0; k < 4; k++) box(u, s * (wall + 0.6 + k * 1.1), 0.45, 1.15, -depth * 3, -0.25 - k * Math.min(0.55, depth / 5), '#a9a69c');
      const rail = hw + 1.55;
      const cast = data.fences.some((f) => f[5] === 12 && Math.hypot(f[0] - x, f[1] - z) < 25);
      if (cast) continue; // the railing of cast panels runs across (scripts/centre.py)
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

// The dam as on the satellite picture: concrete slabs on the water side, a track on the crest.
// Its body is part of the terrain (terrain.js); here are its surfaces.
function dam(data, terrain, g) {
  const d = data.channel.dam;
  if (!d) return;
  const p = resample(d.line, 4);
  const at = (i, off, y) => {
    const n = normalAt(p, i);
    return [p[i][0] + n[0] * off * d.side, y, p[i][1] + n[1] * off * d.side]; // positive = towards the water
  };
  const foot = d.level - 1.2, reach = d.half + (d.crest - foot) * d.wet;
  for (let i = 0; i < p.length - 1; i++) {
    // where the bank is higher than the dam there is nothing to face
    const mid = at(i, d.half + 2, 0);
    if (terrain.base(mid[0], mid[2]) > d.crest - 0.4) continue;
    const slab = (i >> 1) % 2 ? '#c3bfb2' : '#b4b0a4';
    g.quad(at(i, d.half - 0.1, d.crest + 0.07), at(i + 1, d.half - 0.1, d.crest + 0.07), at(i + 1, reach, foot + 0.07), at(i, reach, foot + 0.07), slab);
    g.quad(at(i, d.half - 0.3, d.crest + 0.06), at(i + 1, d.half - 0.3, d.crest + 0.06), at(i + 1, -d.half + 0.3, d.crest + 0.06), at(i, -d.half + 0.3, d.crest + 0.06), '#b9a98a');
    // kerb of the slabs along the crest
    g.quad(at(i, d.half - 0.1, d.crest + 0.07), at(i + 1, d.half - 0.1, d.crest + 0.07), at(i + 1, d.half - 0.1, d.crest + 0.4), at(i, d.half - 0.1, d.crest + 0.4), '#d6d3c8');
    g.quad(at(i, d.half - 0.45, d.crest + 0.4), at(i + 1, d.half - 0.45, d.crest + 0.4), at(i + 1, d.half - 0.1, d.crest + 0.4), at(i, d.half - 0.1, d.crest + 0.4), '#dedbd0');
    g.quad(at(i, d.half - 0.45, d.crest + 0.06), at(i + 1, d.half - 0.45, d.crest + 0.06), at(i + 1, d.half - 0.45, d.crest + 0.4), at(i, d.half - 0.45, d.crest + 0.4), '#cfccc1');
  }
}

// The spillway: a concrete chute from the reservoir down to the canal, and the slab that carries the crest track over it.
function spillway(data, lines, terrain, g) {
  const sp = data.channel.spillway, d = data.channel.dam;
  if (!sp) return;
  const water = data.channel.water ?? 0.35;
  for (const line of lines) {
    const n = line.p.length;
    if (line.r[0] >= 1 && line.r[n - 1] >= 1) continue;
    // points of the chute, from its head
    const order = line.r[0] < 1 ? [...Array(n).keys()] : [...Array(n).keys()].reverse();
    const idx = order.filter((i) => line.r[i] < 1);
    const p = idx.map((i) => line.p[i]), y = idx.map((i) => line.y[i] - water), half = idx.map((i) => line.w[i] / 2);
    const at = (i, off, h) => { const q = normalAt(p, i); return [p[i][0] + q[0] * off, h, p[i][1] + q[1] * off]; };
    for (let i = 0; i < p.length - 1; i++) {
      const col = i % 2 ? '#bdb9ac' : '#b1ad9f';
      g.quad(at(i, -half[i], y[i] + 0.05), at(i, half[i], y[i] + 0.05), at(i + 1, half[i + 1], y[i + 1] + 0.05), at(i + 1, -half[i + 1], y[i + 1] + 0.05), col);
      for (const s of [-1, 1]) {
        const top = (k) => y[k] + water + 1.3; // as high as the banks of the canal below
        const in0 = s * (half[i] - 1.1), in1 = s * (half[i + 1] - 1.1), out0 = s * (half[i] + 1.0), out1 = s * (half[i + 1] + 1.0); // wide enough to hide the steps of the ground
        const crown = (k, o) => Math.max(top(k), ...[0.2, 0.6, 1].map((v) => { const q = at(k, half[k] * s + (o - half[k] * s) * v, 0); return terrain.height(q[0], q[2]) + 0.1; })), a = crown(i, out0), b = crown(i + 1, out1);
        g.quad(at(i, in0, y[i]), at(i + 1, in1, y[i + 1]), at(i + 1, in1, b), at(i, in0, a), '#a9a69c');
        g.quad(at(i, in0, a), at(i + 1, in1, b), at(i + 1, out1, b), at(i, out0, a), '#c9c6bc');
        g.quad(at(i, out0, y[i]), at(i + 1, out1, y[i + 1]), at(i + 1, out1, b), at(i, out0, a), '#a9a69c');
      }
    }
    if (!d || p.length < 3) continue;
    // slab bridge at the head of the chute, level with the crest of the dam
    const k = 1, w = half[k] + 1.6, top = d.crest + 0.08;
    const corner = (u, v, h) => { const q = normalAt(p, k), t = [q[1], -q[0]]; return [p[k][0] + q[0] * v + t[0] * u, h, p[k][1] + q[1] * v + t[1] * u]; };
    g.quad(corner(-3, -w, top), corner(3, -w, top), corner(3, w, top), corner(-3, w, top), '#bfbbae');
    g.quad(corner(-3, -w, top - 0.45), corner(3, -w, top - 0.45), corner(3, w, top - 0.45), corner(-3, w, top - 0.45), '#8f8c82');
    for (const u of [-3, 3]) {
      g.quad(corner(u, -w, top - 0.45), corner(u, w, top - 0.45), corner(u, w, top), corner(u, -w, top), '#a9a69c');
      g.quad(corner(u, -w, top), corner(u, w, top), corner(u, w, top + 0.75), corner(u, -w, top + 0.75), '#d6d3c8'); // parapet
    }
  }
}

export function createRiver(data, terrain) {
  const group = new THREE.Group();
  const lines = profiles(data, terrain);
  water(lines, group);
  reeds(data, lines, terrain, group);
  const m = new Mesher();
  crossings(data, lines, terrain, m);
  const mesh = m.build(lambert());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  const g = new Ground();
  dam(data, terrain, g);
  spillway(data, lines, terrain, g);
  if (g.pos.length) group.add(g.mesh(lambert()));
  return group;
}
