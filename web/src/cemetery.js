// The cemetery: grave plots in rows and the pillars of its gates. The wall is among the fences (style 11).
// No names or portraits are shown. Positions: scripts/cemetery.py.
import * as THREE from 'three';
import { Mesher, frame, lambert, relief } from './mesher.js';

const CELL = 70, HIDE = 620;
// sky blue, pale concrete, brown, turquoise green, dark granite (photos of 2025)
const TONES = ['#4f9fc0', '#dedbd1', '#7d5a48', '#4d9084', '#3c3f43'];

// plots at the origin, their length along x, the head at -x; white parts take the tone of the plot
const PLOTS = [
  (m) => { // stone with a kerb and a flower bed
    for (const s of [-1, 1]) m.box(0.1, s * 0.52, 2.1, 0.1, 0, -0.15, 0.16, '#b9b6ad');
    m.box(1.12, 0, 0.1, 1.14, 0, -0.15, 0.16, '#b9b6ad');
    m.box(0.12, 0, 1.9, 0.94, 0, -0.15, 0.1, '#6b5b46');
    m.box(-0.98, 0, 0.26, 0.9, 0, -0.15, 0.2, '#a9a69d');
    m.box(-0.98, 0, 0.12, 0.66, 0, 0.2, 1.05, '#ffffff');
    m.box(-0.98, 0, 0.12, 0.36, 0, 1.05, 1.15, '#ffffff');
    for (const [u, v, c] of [[0.2, 0.2, '#b8453f'], [0.6, -0.2, '#d8b34a'], [-0.3, -0.15, '#c9cfd2']]) m.ball(u, 0.2, v, 0.13, 0.11, c, 6);
  },
  (m) => { // mound with a metal cross
    m.prism(0.1, 0, 0.75, 0.42, -0.1, 0.24, 6, '#77694f');
    m.box(-0.95, 0, 0.07, 0.07, 0, -0.2, 1.65, '#ffffff');
    m.box(-0.95, 0, 0.06, 0.74, 0, 1.12, 1.19, '#ffffff');
    m.box(-0.95, 0, 0.06, 0.36, 0, 1.4, 1.46, '#ffffff');
    m.box(-0.95, 0.02, 0.06, 0.42, 0, 0.72, 0.78, '#ffffff');
  },
  (m) => { // concrete stele on a slab
    m.box(0.1, 0, 2.0, 0.86, 0, -0.15, 0.2, '#c3c0b6');
    m.box(-0.8, 0, 0.32, 0.6, 0, 0.2, 0.45, '#bdb9ae');
    m.box(-0.8, 0, 0.18, 0.44, 0, 0.45, 1.3, '#ffffff');
    m.box(-0.8, 0, 0.06, 0.05, 0, 1.3, 1.62, '#8d9094'); m.box(-0.8, 0, 0.06, 0.24, 0, 1.45, 1.5, '#8d9094');
  },
  (m) => { // plot inside a painted railing
    m.prism(0.1, 0, 0.6, 0.35, -0.1, 0.22, 6, '#6f6449');
    m.box(-0.75, 0, 0.1, 0.42, 0, -0.1, 1.05, '#d3d0c6');
    m.box(-0.75, 0, 0.05, 0.05, 0, 1.05, 1.42, '#ffffff'); m.box(-0.75, 0, 0.05, 0.26, 0, 1.22, 1.27, '#ffffff');
    for (const s of [-1, 1]) for (const y of [0.18, 0.6]) {
      m.box(0, s * 0.68, 2.36, 0.035, 0, y, y + 0.04, '#ffffff');
      m.box(s * 1.18, 0, 0.035, 1.36, 0, y, y + 0.04, '#ffffff');
    }
    for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) m.box(-1.18 + i * 0.295, s * 0.68, 0.028, 0.028, 0, -0.1, i % 4 ? 0.68 : 0.8, '#ffffff');
    for (let i = 1; i < 5; i++) for (const s of [-1, 1]) m.box(s * 1.18, -0.68 + i * 0.272, 0.028, 0.028, 0, -0.1, 0.68, '#ffffff');
  },
];

export function createCemetery(data, height) {
  const group = new THREE.Group();
  // each plot is one instance; its own geometry is not lifted by the relief switch, the instances are
  const geos = PLOTS.map((make) => { const m = new Mesher(), n = relief.length, mesh = (make(m), m.build(null)); relief.length = n; return mesh.geometry; });
  const material = lambert(); // the tone of a plot goes to its white parts only
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', 'vColor.rgb = color.rgb * (min(color.r, min(color.g, color.b)) > 0.99 ? instanceColor.rgb : vec3(1.0));');
  };
  const cells = new Map(), o = new THREE.Object3D(), tint = new THREE.Color();
  data.graves.forEach(([x, z, ang, kind, tone], i) => {
    const key = `${kind}|${Math.floor(x / CELL)}|${Math.floor(z / CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push([x, z, ang, tone, i]);
  });
  for (const [key, list] of cells) {
    const [kind, i, j] = key.split('|').map(Number), cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL;
    const mesh = new THREE.InstancedMesh(geos[kind], material, list.length), ground = new Float32Array(list.length);
    list.forEach(([x, z, ang, tone, n], k) => {
      const y = height(x, z), s = 0.88 + ((n * 0.618) % 1) * 0.24;
      o.position.set(x - cx, y, z - cz);
      o.rotation.set(0, -ang, 0);
      o.scale.set(s, 0.82 + ((n * 0.382) % 1) * 0.4, s);
      o.updateMatrix();
      mesh.setMatrixAt(k, o.matrix);
      mesh.setColorAt(k, tint.set(TONES[tone]).multiplyScalar(0.85 + ((n * 0.27) % 1) * 0.35));
      ground[k] = y;
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    relief.push({ mesh, base: ground.slice(), ground });
    const lod = new THREE.LOD();
    lod.position.set(cx, 0, cz);
    lod.addLevel(mesh, 0);
    lod.addLevel(new THREE.Object3D(), HIDE);
    group.add(lod);
  }
  // gates of black wrought iron with an arched top; the main one, towards the village, carries a gilt cross
  const m = new Mesher(), K = '#1c1d1f';
  data.graveGates.forEach(([[ax, az], [bx, bz]], n) => {
    const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax), y = Math.max(height(ax, az), height(bx, bz)), f = frame(ax, az, ang);
    m.gy = y;
    const open = 4.6, u0 = (L - open) / 2, u1 = u0 + open;
    for (const u of [0.1, u0, u1, L - 0.1]) { const p = f(u, 0, 0); m.box(p[0], p[2], 0.13, 0.13, ang, y - 0.6, y + 2.25, K); }
    // fixed fields beside the opening, one of them the wicket; the two leaves stand open
    const leaf = (at, w, arch) => {
      for (const h of [0.12, 0.85, 1.7]) m.limb(at(0, h), at(w, h), 0.022, 0.022, K, 4);
      m.quad(at(0, 0.14), at(w, 0.14), at(w, 0.84), at(0, 0.84), '#26282a');
      const bars = Math.max(3, Math.round(w / 0.16));
      for (let i = 0; i <= bars; i++) m.limb(at(w * i / bars, 0.85), at(w * i / bars, 1.7 + arch(i / bars)), 0.011, 0.011, K, 4);
      for (let i = 0; i < 10; i++) m.limb(at(w * i / 10, 1.7 + arch(i / 10)), at(w * (i + 1) / 10, 1.7 + arch((i + 1) / 10)), 0.024, 0.024, K, 4);
    };
    if (u0 > 0.8) { leaf((u, h) => f(0.1 + u, 0, y + h), u0 - 0.2, () => 0.25); leaf((u, h) => f(u1 + u, 0, y + h), u0 - 0.2, () => 0.25); }
    for (const s of [-1, 1]) {
      const c = f(s < 0 ? u0 : u1, 0, 0), g = frame(c[0], c[2], ang + (s < 0 ? -1 : Math.PI + 1) * 1.25 + (s < 0 ? 0 : 0));
      leaf((u, h) => g(u, 0, y + h), open / 2 - 0.1, (t) => 0.25 + 0.55 * Math.sin(t * Math.PI / 2));
    }
    // the arch over the opening
    for (const d of [0, 0.32]) for (let i = 0; i < 14; i++) {
      const p = (t) => f(u0 + open * t, 0, y + 2.25 + d + Math.sin(t * Math.PI) * 0.75);
      m.limb(p(i / 14), p((i + 1) / 14), 0.028, 0.028, K, 5);
      if (d) m.limb(f(u0 + open * (i + 0.5) / 14, 0, y + 2.25 + Math.sin((i + 0.5) / 14 * Math.PI) * 0.75), p((i + 0.5) / 14), 0.014, 0.014, K, 4);
    }
    if (n === 0) {
      const at = (u, h) => f(u0 + open / 2 + u, 0, y + 3.3 + h), C = '#d59a2c';
      m.limb(at(0, 0), at(0, 0.85), 0.03, 0.03, C, 5); m.limb(at(-0.22, 0.55), at(0.22, 0.55), 0.028, 0.028, C, 5); m.limb(at(-0.11, 0.7), at(0.11, 0.7), 0.024, 0.024, C, 5); m.limb(at(-0.13, 0.26), at(0.13, 0.17), 0.024, 0.024, C, 5);
    }
  });
  const gates = m.build(lambert());
  gates.castShadow = gates.receiveShadow = true;
  group.add(gates);
  return group;
}
