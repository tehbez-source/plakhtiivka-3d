// The squares and the park of the centre with their small things, and the bus stops.
// Positions: scripts/centre.py (satellite). Looks: photos in data/photos/found_neon.
import * as THREE from 'three';
import { Mesher, frame, lambert } from './mesher.js';
import { createPaving } from './paving.js';
import { uprising, memorial, bust, fountain, churchFountain, jugWell, roofedWell, vineWalk } from './monuments.js';
import { entranceSign } from './entrance-sign.js';
import { kindergartenYard } from './kindergarten.js';

function lamp(m, x, z, y) {
  m.gy = y;
  m.prism(x, z, 0.1, 0.055, y - 0.3, y + 3.5, 10, '#e8e8e4');
  m.lathe(x, z, y, [[0.16, 0], [0.13, 0.35], [0.08, 0.5]], 12, '#e8e8e4');
  m.ball(x, y + 3.72, z, 0.23, 0.23, '#fbfaf2');
  m.lathe(x, z, y + 3.42, [[0.06, 0], [0.13, 0.05], [0.09, 0.12]], 12, '#e8e8e4');
  for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) { // scrolls round the top of the post
    const at = (t) => { const a = -1.2 + t * 4.2, r = 0.1 - t * 0.045, d = 0.13 + Math.cos(a) * r; return [x + Math.cos(k * 1.571) * d, y + 3.2 + Math.sin(a) * r, z + Math.sin(k * 1.571) * d]; };
    m.limb(at(i / 6), at((i + 1) / 6), 0.011, 0.011, '#e8e8e4', 4);
  }
}

// Frame of the Alley of Glory; the portraits themselves are deliberately not shown.
function stand(m, x, z, y, ang) {
  const f = frame(x, z, ang);
  m.gy = y;
  for (const s of [-0.5, 0.5]) { const p = f(s, 0, 0); m.box(p[0], p[2], 0.07, 0.07, ang, y - 0.3, y + 2.35, '#7d868c'); }
  m.box(x, z, 0.9, 0.05, ang, y + 1.58, y + 2.2, '#2566b0');
  m.box(x, z, 0.9, 0.05, ang, y + 0.98, y + 1.58, '#e8c22e');
  for (const h of [0.92, 2.2]) m.box(x, z, 1.08, 0.08, ang, y + h, y + h + 0.06, '#7d868c');
}

function busStop(m, [x, z, ang, pavilion], height) {
  const y = height(x, z), f = frame(x, z, ang); // v points to the road
  m.gy = y;
  const box = (u, v, L, W, y0, y1, col, top) => { const p = f(u, v, 0); m.box(p[0], p[2], L, W, ang, y + y0, y + y1, col, top); };
  if (pavilion) {
    const B = '#2f66a8', D = '#24508a';
    box(0, 0.1, 4.0, 2.6, -0.4, 0.14, '#aaa79d', '#bdb9ae');
    box(0, -0.98, 3.4, 0.07, 0.14, 2.35, B);
    for (const s of [-1, 1]) {
      box(s * 1.68, -0.1, 0.07, 1.8, 0.14, 2.35, B);
      box(s * 1.68, 0.8, 0.09, 0.09, 0.14, 2.45, D);
      box(s * 1.15, -0.72, 0.08, 0.36, 0.14, 0.52, D);
    }
    for (let i = -5; i <= 5; i++) box(i * 0.3, -0.94, 0.02, 0.02, 0.14, 2.35, D);
    box(0, -0.1, 3.8, 2.4, 2.4, 2.5, D, B);
    box(0, 1.08, 3.8, 0.06, 2.3, 2.58, '#e8c22e');
    box(0, -0.72, 2.8, 0.42, 0.52, 0.6, '#8a6a48');
  } else {
    box(0, -0.45, 1.6, 0.4, 0.42, 0.5, '#8a6a48');
    box(0, -0.63, 1.6, 0.05, 0.66, 0.9, '#8a6a48');
    for (const s of [-0.65, 0.65]) box(s, -0.5, 0.07, 0.4, -0.2, 0.5, '#55595c');
  }
  // the sign: a bus, white on blue
  const u = pavilion ? 2.3 : 1.2;
  box(u, 0.5, 0.06, 0.06, -0.4, 2.7, '#c9ccce');
  box(u, 0.5, 0.05, 0.56, 2.1, 2.72, '#1f5fa8');
  for (const s of [-1, 1]) {
    box(u + s * 0.031, 0.5, 0.004, 0.4, 2.22, 2.6, '#f4f4f0');
    box(u + s * 0.037, 0.5, 0.004, 0.3, 2.34, 2.5, '#22272b');
  }
}

function bench(m, x, z, y, to) { // to: the point it faces
  const ang = Math.atan2(z - to.z, x - to.x) + Math.PI / 2, f = frame(x, z, ang);
  const s = Math.sign((to.x - x) * -Math.sin(ang) + (to.z - z) * Math.cos(ang));
  m.gy = y;
  for (let i = 0; i < 3; i++) {
    const p = f(0, s * (0.18 - i * 0.16), 0), q = f(0, -s * (0.26 + i * 0.03), 0);
    m.box(p[0], p[2], 2, 0.13, ang, y + 0.78, y + 0.83, '#8d5f38');
    m.box(q[0], q[2], 2, 0.04, ang, y + 0.98 + i * 0.16, y + 1.1 + i * 0.16, '#8d5f38');
  }
  for (const u of [-0.8, 0.8]) { const p = f(u, 0, 0); m.box(p[0], p[2], 0.07, 0.5, ang, y + 0.2, y + 0.78, '#2f3336'); }
}

function inside(ring, x, z) {
  let hit = false;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const [ax, az] = ring[a], [bx, bz] = ring[b];
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) hit = !hit;
  }
  return hit;
}

// White kiosk with a flat grey roof at the corner of the market square.
function kiosk(m, { x, z, y, ang }) {
  const f = frame(x, z, ang);
  m.gy = y;
  const box = (u, v, L, W, y0, y1, col, top) => { const p = f(u, v, 0); m.box(p[0], p[2], L, W, ang, y + y0, y + y1, col, top); };
  box(0, 0, 4.8, 3.0, -0.5, 0.18, '#a5a196');
  box(0, 0, 4.5, 2.7, 0.18, 2.35, '#eceeed');
  box(0, 0.1, 5.0, 3.3, 2.35, 2.85, '#6f7a80', '#868f94');
  box(-0.6, 1.36, 2.4, 0.04, 1.0, 1.95, '#2b3a43');
  box(-0.6, 1.4, 2.6, 0.12, 0.92, 1.0, '#d5d8d8');
  box(1.55, 1.36, 0.85, 0.05, 0.2, 2.1, '#c3c9cb');
  box(1.25, 1.39, 0.05, 0.05, 1.05, 1.2, '#4a5054');
}

// Clipped hedge: rounded clumps close together, so that the top is a little uneven.
function hedge(m, [pts, w, h], height) {
  let n = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), k = Math.round(L / 0.62);
    for (let j = 0; j < k; j++, n++) {
      const t = (j + 0.5) / k, side = ((n % 2) - 0.5) * w * 0.36;
      const x = ax + (bx - ax) * t - (bz - az) / L * side, z = az + (bz - az) * t + (bx - ax) / L * side, y = height(x, z);
      const s = 0.92 + 0.14 * Math.sin(n * 2.3);
      m.gy = y;
      m.ball(x, y + h * 0.5 * s, z, w * 0.42, h * 0.56 * s, ['#4b7a35', '#548640', '#436d30'][n % 3], 8);
    }
  }
}

export function createCentre(data, height) {
  const group = new THREE.Group(), c = data.centre, o = c.objects;
  group.add(createPaving(data, height));
  const m = new Mesher(), water = new Mesher();
  uprising(m, o.uprising);
  memorial(m, o.memorial);
  bust(m, o.bust);
  fountain(m, o.fountain, water);
  churchFountain(m, o.churchFountain, water);
  jugWell(m, o.jugWell);
  roofedWell(m, o.roofedWell);
  vineWalk(m, c.vineWalk, 4.6, height);
  { // a clipped round thuja and a pointed one by the southern door of the church
    const { x, z } = data.church, at = (dx, dz) => [x + dx, z + dz, height(x + dx, z + dz)];
    const [bx, bz, by] = at(-13.2, 7.6), [cx, cz, cy] = at(-8.2, 10.6);
    m.gy = by; m.ball(bx, by + 0.95, bz, 1.5, 1.3, '#2c4a2b', 18);
    m.gy = cy; m.lathe(cx, cz, cy - 0.1, [[0.5, 0], [0.95, 0.5], [0.98, 1.3], [0.72, 2.4], [0.34, 3.3], [0.02, 3.9]], 18, '#2f4f2d');
  }
  entranceSign(m, o.sign);
  kiosk(m, o.kiosk);
  kindergartenYard(m, o.kgYard, height, data.big);
  for (const h of c.hedges) hedge(m, h, height);

  // flag of Ukraine on the tall pole of the park
  const { x: fx, y: fy, z: fz } = o.flag;
  m.gy = fy;
  m.prism(fx, fz, 0.09, 0.04, fy - 0.3, fy + 12, 10, '#e6e6e2');
  m.ball(fx, fy + 12.05, fz, 0.09, 0.09, '#d9b44a', 8);
  const cloth = (k, y) => [fx + 0.06 + k * 0.27, fy + y - k * 0.02, fz + 0.14 * Math.sin(k * 0.9) * (k / 8)];
  for (let i = 0; i < 8; i++) for (const [h, col] of [[11.1, '#2566b0'], [10.4, '#efc62f']]) m.quad(cloth(i, h), cloth(i + 1, h), cloth(i + 1, h + 0.7), cloth(i, h + 0.7), col);

  const row = (a, b, n, fn) => {
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) : 0, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      fn(x, z, height(x, z), Math.atan2(b[1] - a[1], b[0] - a[0]));
    }
  };
  for (const [a, b, n] of c.stands) row(a, b, n, (x, z, y, ang) => stand(m, x, z, y, ang + 1.13));
  for (const [a, b, n] of c.lamps) row(a, b, n, (x, z, y) => lamp(m, x, z, y));
  for (const [x, z] of c.benches) bench(m, x, z, height(x, z), o.fountain);

  // plants in the beds between the walks
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [ring, kind] of c.areas) {
    if (kind !== 4) continue;
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    const x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0;
    for (let i = 0; i < w * h * 0.42; i++) {
      const x = x0 + rnd() * w, z = z0 + rnd() * h, s = 0.6 + rnd() * 0.7;
      if (!inside(ring, x, z)) continue;
      const y = height(x, z);
      m.gy = y;
      m.prism(x, z, 0.2 * s, 0.05, y + 0.08, y + 0.08 + 0.42 * s, 5, ['#4f7a35', '#5f8a3f', '#466b30'][i % 3]);
      if (rnd() < 0.55) m.ball(x, y + 0.08 + 0.45 * s, z, 0.09 * s, 0.08 * s, ['#d8443a', '#f0c93c', '#f1eee6', '#b0579c', '#e88a3a'][i % 5], 6);
    }
  }
  // round bed in front of the council
  const { x: qx, y: qy, z: qz } = o.circle;
  m.gy = qy;
  m.lathe(qx, qz, qy - 0.3, [[4.4, 0], [4.4, 0.62], [4.15, 0.62]], 32, '#dcd9cf');
  m.lathe(qx, qz, qy + 0.18, [[0.01, 0.1], [4.2, 0]], 28, '#4c5d30');
  for (let i = 0; i < 70; i++) {
    const r = 3.9 * Math.sqrt(i / 70), x = qx + Math.cos(i * 2.4) * r, z = qz + Math.sin(i * 2.4) * r;
    m.prism(x, z, 0.2, 0.04, qy + 0.2, qy + 0.55, 5, '#547c38');
    if (i % 2) m.ball(x, qy + 0.58, z, 0.08, 0.07, ['#f0c93c', '#d8443a', '#f1eee6'][i % 3], 6);
  }
  for (const s of data.stops) busStop(m, s, height);

  const mesh = m.build(lambert());
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh, water.build(new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 90, specular: '#cfe0e6', transparent: true, opacity: 0.85 })));
  return group;
}
