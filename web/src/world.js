// Terrain and everything generated from the data.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Mesher, frame, lambert, relief } from './mesher.js';
import { LITE, stage } from './device.js';
import { squares, breath } from './lite.js';
import { cultureHouse } from './landmarks.js';
import { church } from './church.js';
import { addBuildings } from './houses.js';
import { bigBuildings } from './big-buildings.js';
import { createRiver } from './river.js';
import { createRoads } from './roads.js';
import { createTrees } from './trees.js';
import { createYards } from './yards.js';
import { churchPlot, memorials, extras } from './objects.js';
import { createFences } from './fences.js';
import { createCentre } from './centre.js';
import { createCemetery } from './cemetery.js';
import { layFlat, RISE } from './lay.js';

// Flat ribbon following the ground.
function ribbon(m, pts, width, lift, col, height) {
  const side = pts.map((p, i) => {
    const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1;
    return [-dz / d * width / 2, dx / d * width / 2];
  });
  const lanes = Math.max(1, Math.ceil(width / 4));
  const vert = (i, k) => {
    const s = (k / lanes) * 2 - 1;
    const x = pts[i][0] + side[i][0] * s, z = pts[i][1] + side[i][1] * s;
    const y = height(x, z);
    return { p: [x, y + lift, z], g: y };
  };
  const tri = (a, b, c) => { m.tri(a.p, b.p, c.p, col); m.onGround(a.g, b.g, c.g); };
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < lanes; k++) {
    const a = vert(i, k), b = vert(i, k + 1), c = vert(i + 1, k + 1), d = vert(i + 1, k);
    tri(a, b, c); tri(a, c, d);
  }
}

// The scene in squares: only the lists named by `keys` are divided. Fences that share their ends stay together.
function* inSquares(data, size, keys) {
  const cells = new Map(), at = (x, z) => {
    const k = Math.floor(x / size) * 4096 + Math.floor(z / size);
    if (!cells.has(k)) cells.set(k, Object.fromEntries(keys.map((e) => [e, []])));
    return cells.get(k);
  };
  for (const e of keys) {
    let cell = null, last = null;
    for (const q of data[e] || []) {
      const [x, z] = e === 'courts' ? [q[2], q[3]] : q;
      if (e !== 'fences' || !last || Math.abs(last[2] - x) > 0.06 || Math.abs(last[3] - z) > 0.06) cell = at(x, z);
      cell[e].push(q);
      last = q;
    }
  }
  const far = ([k]) => { const i = Math.round(k / 4096), j = k - i * 4096; return Math.hypot((i + 0.5) * size + 330, (j + 0.5) * size - 520); };
  for (const [, c] of [...cells].sort((a, b) => far(a) - far(b))) yield { ...data, ...c };
}

// `part(object)` is called with every finished part; on a phone it goes to the graphics card then (lite.js).
export async function createWorld(data, terrain, sheet, part, show) {
  const height = terrain.height;
  const world = new THREE.Group();
  const add = (mesher, material, cast = true, receive = true) => {
    if (LITE && (mesher.n > 24000 || mesher.far)) { const cut = squares(mesher, material, { cast, receive, far: mesher.far }); world.add(cut); return cut; }
    const mesh = mesher.build(material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    world.add(mesh);
    return mesh;
  };

  let from = 0;
  const send = async (keep) => { const fresh = world.children.slice(from); from = world.children.length; for (const o of fresh) part(o, keep); await breath(LITE ? 40 : 4); };

  await addBuildings(data, add, height, send);
  bigBuildings(data, add);
  await send();
  stage('buildings');

  const roads = createRoads(data, height, await sheet);
  world.add(roads);
  await send();
  stage('roads');

  world.add(createRiver(data, terrain));
  await send();
  stage('river');

  // red outline of the requested area
  const red = new Mesher();
  ribbon(red, data.boundary, 7, 1.2, '#e8261c', height);
  const outline = red.build(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  world.add(outline);

  await send();
  // ground, roads and houses are enough to look around; the rest comes while one looks, from the centre outwards
  show({ world, outline, lamps: roads.userData.lamps });

  // sports pitches
  const flat = new Mesher();
  for (const [x, z, L, W, ang] of data.pitches) {
    const f = frame(x, z, ang);
    const line = (a, b, w, lift, col) => ribbon(flat, Array.from({ length: 9 }, (_, i) => {
      const p = f(a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8, 0);
      return [p[0], p[2]];
    }), w, lift, col, height);
    const small = L * W < 3000, white = small ? '#f4f4ee' : '#aeb58c', wide = small ? 0.12 : 0.3; // artificial turf; the village pitch is worn grass with faint lines
    if (small) line([-L / 2, 0], [L / 2, 0], W, RISE, '#3c7c41');
    const ringOf = (cx, r, a0, a1) => Array.from({ length: 13 }, (_, i) => a0 + (a1 - a0) * i / 12).slice(1).forEach((t, i, all) => { const p = i ? all[i - 1] : a0; line([cx + Math.cos(p) * r, Math.sin(p) * r], [cx + Math.cos(t) * r, Math.sin(t) * r], wide, RISE + 0.03, white); });
    ringOf(0, small ? 3 : 9.15, 0, Math.PI * 2);
    for (const s of [-1, 1]) {
      if (small) ringOf(s * L / 2, 6, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2);
      else for (const [d, h] of [[16.5, 20.15], [5.5, 9.15]]) for (const [a, b] of [[[s * L / 2, -h], [s * (L / 2 - d), -h]], [[s * (L / 2 - d), -h], [s * (L / 2 - d), h]], [[s * (L / 2 - d), h], [s * L / 2, h]]]) line(a, b, wide, RISE + 0.03, white);
    }
    for (const [a, b] of [[[-L / 2, -W / 2], [L / 2, -W / 2]], [[-L / 2, W / 2], [L / 2, W / 2]], [[-L / 2, -W / 2], [-L / 2, W / 2]], [[L / 2, -W / 2], [L / 2, W / 2]], [[0, -W / 2], [0, W / 2]]]) line(a, b, wide, RISE + 0.03, white);
  }
  const grass = lambert({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  grass.onBeforeCompile = (s) => layFlat(s);
  add(flat, grass, false);

  // reservoir
  const waterMat = new THREE.MeshPhongMaterial({ color: '#4a7f9f', shininess: 90, specular: '#9fc3d8', transparent: true, opacity: 0.93, side: THREE.DoubleSide });
  Object.assign(waterMat.userData, { ice: true, snow: '0.75 * smoothstep(0.4, 0.75, snNoise(snAt.xz * 0.021) * 0.6 + snNoise(snAt.xz * 0.11) * 0.4)' }); // frozen in winter, the wind sweeps it bare in places
  for (const w of data.water) {
    const ring = w.ring.map(([x, z]) => new THREE.Vector2(x, z));
    const faces = THREE.ShapeUtils.triangulateShape(ring.slice(), []);
    const pos = [];
    for (const f of faces) for (const i of f) pos.push(ring[i].x, w.level, ring[i].y);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    relief.push({ geo, base: new Float32Array(pos), ground: new Float32Array(pos.length / 3).fill(w.level) });
    const mesh = new THREE.Mesh(geo, waterMat);
    mesh.receiveShadow = true;
    world.add(mesh);
  }

  // fences, the centre, graves
  for (const some of inSquares(data, LITE ? 700 : 1000, ['fences'])) {
    world.add(createFences(some, height));
    await send();
  }
  stage('fences');
  world.add(createCentre(data, height));
  world.add(createCemetery(data, height));
  await send();
  stage('centre, cemetery');

  const big = new Mesher(), gold = new Mesher();
  for (const [x, z, r, h, rust] of data.silos) {
    const y = height(x, z);
    big.gy = y;
    const col = rust ? '#a2604080'.slice(0, 7) : '#cfd4d6';
    big.prism(x, z, r * 0.95, r * 0.95, y - 0.5, y + h, 14, col, 0, false);
    big.prism(x, z, r, r * 0.12, y + h, y + h + r * 0.6, 14, rust ? '#8c5236' : '#aeb5b8', 0);
    for (let k = 1; k < 4; k++) big.prism(x, z, r, r, y + h * k / 4, y + h * k / 4 + 0.15, 14, '#8f979b', 0, false);
  }
  for (const [x, z] of data.elevator) {
    const y = height(x, z);
    big.gy = y;
    big.box(x, z, 4, 4, 0.3, y - 0.5, y + 16, '#b9bcba', '#8b8f90');
    big.box(x, z, 5.5, 4.6, 0.3, y + 16, y + 19, '#c9ccca', '#7d8183');
    big.box(x, z, 18, 0.8, 0.3, y + 14.5, y + 15.3, '#8f9496');
  }
  for (const [x, z] of data.towers) {
    const y = height(x, z);
    big.gy = y;
    big.prism(x, z, 0.65, 0.65, y - 0.5, y + 13, 10, '#8d8f8c');
    big.prism(x, z, 0.65, 1.8, y + 13, y + 14, 12, '#9a9d99', 0, false);
    big.prism(x, z, 1.8, 1.8, y + 14, y + 17.5, 12, '#a6a9a4', 0, false);
    big.prism(x, z, 1.9, 0, y + 17.5, y + 18.8, 12, '#8a6150', 0, false);
  }
  const lattice = (x, z, y, h, w0, w1, bands, cols) => {
    for (let k = 0; k < bands; k++) {
      const a = w0 + (w1 - w0) * k / bands, b = w0 + (w1 - w0) * (k + 1) / bands;
      const ya = y + h * k / bands, yb = y + h * (k + 1) / bands, col = cols[k % cols.length];
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        big.quad([x + sx * a - 0.09, ya, z + sz * a], [x + sx * a + 0.09, ya, z + sz * a], [x + sx * b + 0.09, yb, z + sz * b], [x + sx * b - 0.09, yb, z + sz * b], col);
        big.quad([x + sx * a, ya, z + sz * a - 0.09], [x + sx * a, ya, z + sz * a + 0.09], [x + sx * b, yb, z + sz * b + 0.09], [x + sx * b, yb, z + sz * b - 0.09], col);
      }
      for (const s of [-1, 1]) {
        big.box(x, z + s * b, b * 2, 0.1, 0, yb - 0.1, yb, col);
        big.box(x + s * b, z, 0.1, b * 2, 0, yb - 0.1, yb, col);
        big.quad([x - a, ya, z + s * a], [x - a + 0.14, ya, z + s * a], [x + b, yb, z + s * b], [x + b - 0.14, yb, z + s * b], col);
      }
    }
  };
  for (const [x, z] of data.mast) {
    const y = height(x, z);
    big.gy = y;
    lattice(x, z, y - 0.5, 42, 2.6, 0.6, 9, ['#c4372f', '#f0eee8']);
    big.prism(x, z, 0.1, 0.1, y + 41, y + 47, 6, '#c4372f');
  }
  for (const [x, z] of data.pylons) {
    const y = height(x, z);
    big.gy = y;
    lattice(x, z, y - 0.5, 20, 1.7, 0.5, 5, ['#8b9194']);
    big.box(x, z, 9, 0.3, 0.8, y + 18.8, y + 19.1, '#8b9194');
  }
  for (const [x, z] of data.fuel) {
    const y = height(x, z);
    big.gy = y;
    big.box(x, z, 11, 6, 1.2, y + 4.2, y + 4.9, '#c9352c', '#eeeeea');
    const f = frame(x, z, 1.2);
    for (const u of [-4, 4]) { const p = f(u, 0, 0); big.box(p[0], p[2], 0.35, 0.35, 1.2, y - 0.3, y + 4.2, '#d8d8d4'); big.box(p[0], p[2], 0.9, 0.5, 1.2, y, y + 1.5, '#d23a2e'); }
  }
  church(data.church, big, gold);
  churchPlot(data, big, gold, height);
  cultureHouse(data.dk, big);
  memorials(data, big);
  extras(data, height, big);
  add(big, lambert());
  add(gold, new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 80, specular: '#fff0b0', emissive: '#3b2a00' }), true, false);

  // power lines
  const wires = [], ground = [];
  for (const line of data.power) for (let i = 0; i < line.length - 1; i++) {
    for (const [x, z] of [line[i], line[i + 1]]) { const y = height(x, z); wires.push(x, y + 18.8, z); ground.push(y); }
  }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  relief.push({ geo: wireGeo, base: new Float32Array(wires), ground: new Float32Array(ground) });
  world.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: '#4d5153' })));

  const trees = createTrees(data, height);
  await send();
  world.add(trees);
  await send(true);
  stage('trees');
  for (const some of inSquares(data, LITE ? 900 : 1300, ['gbeds', 'gborders', 'ypaths', 'courts', 'pergolas', 'ypergolas', 'ybeds', 'yprops'])) {
    world.add(createYards(some, height));
    await send();
  }
  stage('yards');


  return trees;
}

let shown = 1;
export function setRelief(k) {
  const d = k - shown;
  shown = k;
  for (const r of relief) {
    if (r.geo) {
      const pos = r.geo.attributes.position, a = pos.array;
      for (let i = 0; i < r.ground.length; i++) a[i * 3 + 1] += d * r.ground[i];
      pos.needsUpdate = true;
      r.geo.computeBoundingSphere();
    } else {
      const a = r.mesh.instanceMatrix.array;
      for (let i = 0; i < r.ground.length; i++) a[i * 16 + 13] += d * r.ground[i];
      r.mesh.instanceMatrix.needsUpdate = true;
      r.mesh.computeBoundingSphere();
    }
  }
}
