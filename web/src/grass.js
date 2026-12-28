// Grass, weeds and a few flowers around the walker. They grow where the picture of the ground is green and nothing is
// built, paved or planted, in its own colour there; squares are filled as the viewer comes near and forgotten behind.
import * as THREE from 'three';
import { LITE, LEVEL } from './device.js';

const CELL = 8, REACH = LITE ? 18 : 40, PER = LITE ? 80 : 190, MAX = Math.ceil((2 * REACH / CELL + 2) ** 2) * PER, TILE = 64, PX = 256;

// What covers the ground, drawn tile by tile when it is needed: white where grass may grow.
function openGround(data) {
  const cells = new Map(), put = (x0, z0, x1, z1, draw) => {
    for (let i = Math.floor(x0 / TILE); i <= Math.floor(x1 / TILE); i++) for (let j = Math.floor(z0 / TILE); j <= Math.floor(z1 / TILE); j++) { const k = i * 4096 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(draw); }
  };
  const rect = (x, z, L, W, a, grow = 0) => { const r = Math.hypot(L, W) / 2 + grow; put(x - r, z - r, x + r, z + r, (g) => { g.save(); g.translate(x, z); g.rotate(a); g.fillRect(-L / 2 - grow, -W / 2 - grow, L + 2 * grow, W + 2 * grow); g.restore(); }); };
  const ring = (pts, grow = 0) => { const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]); put(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (g) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill(); if (grow) { g.lineWidth = grow * 2; g.stroke(); } }); };
  const line = (a, b, w) => put(Math.min(a[0], b[0]) - w, Math.min(a[1], b[1]) - w, Math.max(a[0], b[0]) + w, Math.max(a[1], b[1]) + w, (g) => { g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); });
  for (const b of data.buildings) rect(b[0], b[1], b[2], b[3], b[4], 0.8);
  for (const e of data.big) for (const p of e.parts) rect(p.x, p.z, p.L, p.W, p.ang, 0.9);
  for (const q of [...data.gbeds, ...data.ypaths, ...data.ybeds]) rect(q[0], q[1], q[2], q[3], q[4], 0.12);
  for (const q of data.pitches) rect(q[0], q[1], q[2], q[3], q[4], 0.5);
  for (const r of data.roads) for (let i = 1; i < r.p.length; i++) line(r.p[i - 1], r.p[i], Math.max(r.ws?.[i - 1] ?? r.w, r.ws?.[i] ?? r.w) - 0.1);
  for (const q of data.drives) line([q[0], q[1]], [q[2], q[3]], q[4] + 0.2);
  for (const a of data.roadAreas) ring(a.r);
  for (const p of data.plazas) ring(p, 0.3);
  for (const a of data.centre.areas) if (a[1] !== 0) ring(a[0], 0.1);
  for (const w of data.centre.walks) for (let i = 1; i < w[0].length; i++) line(w[0][i - 1], w[0][i], w[1] + 0.2);
  for (const s of data.streams) for (let i = 1; i < s.p.length; i++) line(s.p[i - 1], s.p[i], 9);
  for (const w of data.water) ring(w.ring, 1);
  for (const [, , cx, cz, r] of data.courts || []) ring(Array.from({ length: r.length / 2 }, (_, i) => [cx + r[i * 2], cz + r[i * 2 + 1]]));
  const canvas = document.createElement('canvas'), tiles = new Map();
  canvas.width = canvas.height = PX;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  return (x, z) => {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), k = i * 4096 + j;
    let t = tiles.get(k);
    if (!t) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, PX, PX);
      g.setTransform(PX / TILE, 0, 0, PX / TILE, -i * PX, -j * PX);
      g.fillStyle = g.strokeStyle = '#000';
      g.lineCap = 'round';
      for (const draw of cells.get(k) || []) draw(g);
      const a = g.getImageData(0, 0, PX, PX).data;
      t = new Uint8Array(PX * PX);
      for (let q = 0; q < t.length; q++) t[q] = a[q * 4 + 3] > 90 ? 0 : 1;
      if (tiles.size > 24) tiles.delete(tiles.keys().next().value);
      tiles.set(k, t);
    }
    return t[Math.min(PX - 1, Math.floor((z / TILE - j) * PX)) * PX + Math.min(PX - 1, Math.floor((x / TILE - i) * PX))] === 1;
  };
}

function tuft() { // eleven bent blades; uv.y: 0 at the foot .. 1 at the tip, uv.x > 1: petals
  const pos = [], uv = [];
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < (LITE ? 7 : 11); i++) {
    const a = i * 2.4 + rnd(), r = 0.13 * Math.sqrt(rnd()), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.55 + 0.45 * rnd(), w = 0.011 + 0.007 * rnd(), lean = 0.12 + 0.3 * rnd(), dx = Math.cos(a) * lean, dz = Math.sin(a) * lean, sx = -Math.sin(a) * w, sz = Math.cos(a) * w;
    const A = [x - sx, 0, z - sz], B = [x + sx, 0, z + sz], C = [x + dx * 0.35 + sx * 0.8, h * 0.6, z + dz * 0.35 + sz * 0.8], D = [x + dx * 0.35 - sx * 0.8, h * 0.6, z + dz * 0.35 - sz * 0.8], T = [x + dx, h, z + dz];
    for (const [p, v] of [[A, 0], [B, 0], [C, 0.6], [A, 0], [C, 0.6], [D, 0.6], [D, 0.6], [C, 0.6], [T, 1]]) { pos.push(...p); uv.push(0.5, v); }
  }
  for (const [x, z, h] of [[0.06, 0.03, 1.05], [-0.09, 0.05, 0.85]]) for (const [a, b] of [[0, 2.1], [2.1, 4.2], [4.2, 6.3]]) { pos.push(x, h, z, x + Math.cos(a) * 0.035, h + 0.012, z + Math.sin(a) * 0.035, x + Math.cos(b) * 0.035, h + 0.012, z + Math.sin(b) * 0.035); uv.push(2, 1, 2, 1, 2, 1); }
  return { pos, uv };
}

export function createGrass(data, height, tint) {
  const group = new THREE.Group();
  if (LEVEL > 1) { group.userData.update = group.userData.prepare = () => {}; return group; }
  const { pos, uv } = tuft(), geo = new THREE.InstancedBufferGeometry(), at = new Float32Array(MAX * 4), col = new Uint8Array(MAX * 4);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  const aAt = new THREE.InstancedBufferAttribute(at, 4).setUsage(THREE.DynamicDrawUsage), aCol = new THREE.InstancedBufferAttribute(col, 4, true).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAt', aAt);
  geo.setAttribute('aCol', aCol);
  geo.instanceCount = 0;
  const time = { value: 0 }, lift = { value: 1 }, m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aAt, aCol;\nattribute vec2 aUv;\nuniform float uTime;\nvarying vec3 vTuft;')
      .replace('#include <begin_vertex>', `
        float far = 1.0 - smoothstep(${(REACH * 0.55).toFixed(1)}, ${(REACH * 0.97).toFixed(1)}, distance(aAt.xz, cameraPosition.xz)), turn = aAt.x * 37.0 + aAt.z * 51.0, tall = aAt.w * far;
        mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
        vec3 transformed = vec3(position.x, position.y * tall, position.z);
        transformed.xz = spin * transformed.xz * (0.6 + 1.3 * aAt.w) * far;
        transformed.xz += vec2(0.9, 0.42) * aUv.y * aUv.y * tall * (0.12 * sin(uTime * 1.9 + aAt.x * 0.55 + aAt.z * 0.3) + 0.05 * sin(uTime * 5.1 + turn));
        transformed += aAt.xyz;
        bool petal = aUv.x > 1.0;
        if (petal && aCol.a < 0.5) transformed = vec3(0.0, -500.0, 0.0);
        vTuft = petal ? (aCol.a > 0.75 ? vec3(0.95, 0.72, 0.06) : vec3(0.85, 0.86, 0.9)) : aCol.rgb * aCol.rgb * mix(0.62, 1.55, aUv.y);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTuft;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vTuft;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  m.userData.leaf = true;
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  mesh.receiveShadow = !LITE;
  group.add(mesh);

  let open = null;
  const cells = new Map(), noise = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
  const fill = (i, j) => { // the tufts of one square, always the same ones
    const out = [];
    for (let k = 0; k < PER; k++) {
      const x = (i + noise(i * 7.1 + k * 1.37, j * 3.3)) * CELL, z = (j + noise(j * 5.9 + k * 2.11, i * 2.7 + 9)) * CELL, c = tint(x, z);
      if (!c) continue;
      const green = c[1] - Math.max(c[0], c[2]), clump = 0.5 + 0.5 * Math.sin(x * 0.7 + 1.7 * Math.sin(z * 0.45)) * Math.cos(z * 0.6 + Math.sin(x * 0.31)), r = noise(x, z);
      if (green < 2 || r > 0.35 + 0.05 * green || !open(x, z)) continue;
      const weed = r < 0.025 ? 1.9 : 1, tall = (0.09 + 0.15 * clump + 0.09 * noise(z, x)) * weed;
      out.push(x, height(x, z) - 0.015, z, tall, c[0], c[1] + 6, c[2], r > 0.028 && r < 0.05 ? (r > 0.038 ? 255 : 160) : 0);
    }
    return out;
  };
  let last = null, k0 = 0;
  group.userData.prepare = () => { open ||= openGround(data); };
  group.userData.update = (dt, camera, k, winter, above) => {
    group.visible = winter < 0.3 && above < 22;
    if (!group.visible) return;
    time.value = (time.value + dt) % 1000;
    const p = camera.position;
    if (last && k0 === k && Math.hypot(p.x - last[0], p.z - last[1]) < 2.5) return;
    open ||= openGround(data);
    last = [p.x, p.z]; k0 = k;
    let n = 0;
    const fresh = new Set();
    for (let i = Math.floor((p.x - REACH) / CELL); i <= Math.floor((p.x + REACH) / CELL); i++) for (let j = Math.floor((p.z - REACH) / CELL); j <= Math.floor((p.z + REACH) / CELL); j++) {
      const id = i * 65536 + j;
      fresh.add(id);
      if (!cells.has(id)) cells.set(id, fill(i, j));
      const c = cells.get(id);
      for (let q = 0; q < c.length && n < MAX; q += 8, n++) {
        at[n * 4] = c[q]; at[n * 4 + 1] = c[q + 1] * k; at[n * 4 + 2] = c[q + 2]; at[n * 4 + 3] = c[q + 3];
        col[n * 4] = c[q + 4]; col[n * 4 + 1] = c[q + 5]; col[n * 4 + 2] = c[q + 6]; col[n * 4 + 3] = c[q + 7];
      }
    }
    for (const id of cells.keys()) if (!fresh.has(id)) cells.delete(id);
    geo.instanceCount = n;
    aAt.needsUpdate = aCol.needsUpdate = true;
  };
  return group;
}
