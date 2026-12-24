// A yellow village bus of about 7.4 m with a furnished cabin, after a photo sent by the user. No maker's badge.
// Local axes: x forwards, y up, z to the right-hand side; the origin is on the road between the axles.
import * as THREE from 'three';
import { Mesher, lambert, relief } from './mesher.js';

const YELLOW = '#f2a516', SHADE = '#d98f0f', BLACK = '#1b1d1f', RUBBER = '#111315';
const BACK = -3.62, SILL = 1.24, HEAD = 2.3, TOP = 2.82, FLOOR = 0.78;
export const AXLES = { front: 2.2, rear: -1.75, radius: 0.43 };
export const SEAT_EYE = [0.95, 2.02, 0.12]; // standing in the aisle behind the driver

const half = (y) => 1.19 - 0.09 * Math.max(0, (y - SILL) / (TOP - SILL)) ** 1.4;
const nose = (y) => (y < 0.62 ? 3.76 : y < SILL ? 3.7 - 0.02 * (y - 0.62) : 3.69 - 0.3 * (y - SILL) / (HEAD - SILL) * 1.05);

// the outline of the body at one height, anticlockwise seen from above; stops are where posts stand between windows
const POSTS = [-3.3, -2.45, -1.4, -0.35, 0.72, 1.86, 2.02, 2.92];
function outline(y, inset = 0) {
  const w = half(y) - inset, f = nose(y) - inset, b = BACK + inset, r = 0.34, pts = [];
  const keep = (x) => Math.min(f - r, Math.max(b + r, x)); // every height has the same number of points
  const corner = (cx, cz, a0) => {
    for (let i = 0; i <= 5; i++) { const a = a0 + i * Math.PI / 10; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, 'corner']); }
  };
  corner(f - r, w - r, 0); // front right
  for (const x of [...POSTS].reverse()) pts.push([keep(x), w, 'right']);
  corner(b + r, w - r, Math.PI / 2);
  corner(b + r, -w + r, Math.PI);
  for (const x of POSTS) pts.push([keep(x), -w, 'left']);
  corner(f - r, -w + r, 1.5 * Math.PI);
  return pts;
}

export function createBusModel() {
  const m = new Mesher(), glass = new Mesher(), inner = new Mesher();
  const ring = (y, inset) => outline(y, inset).map(([x, z]) => [x, y, z]);
  const band = (mesh, y0, y1, col, inset = 0, skip = null) => {
    const a = ring(y0, inset), b = ring(y1, inset), n = a.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (skip && skip(a[i], a[j])) continue;
      // rounded corners are shaded as round
      const nrm = (p, q) => { const d = [q[2] - p[2], p[0] - q[0]], l = Math.hypot(...d) || 1; return [d[0] / l, 0, d[1] / l]; };
      const n0 = nrm(a[(i + n - 1) % n], a[j]), n1 = nrm(a[i], a[(j + 1) % n]);
      if (Math.hypot(a[i][0] - a[j][0], a[i][2] - a[j][2]) < 0.2) mesh.round.push([mesh.p.length / 3, [n0, n1, n1, n0, n1, n0].flat()]);
      mesh.quad(a[i], a[j], b[j], b[i], col);
    }
  };

  // ---------------------------------------------------------------- shell
  band(m, 0.36, 0.62, YELLOW);
  band(m, 0.62, 0.64, SHADE);
  band(m, 0.64, 0.93, YELLOW);
  band(m, 0.93, 0.99, BLACK, -0.008); // moulding along the side
  band(m, 0.99, SILL, YELLOW);
  band(m, SILL, SILL + 0.05, BLACK, -0.004);
  band(m, HEAD - 0.06, HEAD, BLACK, -0.004);
  band(m, HEAD, 2.52, YELLOW);
  // the roof curves in over its edge
  const curve = [[2.52, 0], [2.64, 0.03], [2.73, 0.1], [2.79, 0.22], [TOP, 0.42]];
  for (let k = 0; k < curve.length - 1; k++) {
    const [[y0, in0], [y1, in1]] = [curve[k], curve[k + 1]];
    const a = outline(y0, in0).map(([x, z]) => [x, y0, z]), b = outline(y1, in1).map(([x, z]) => [x, y1, z]);
    for (let i = 0; i < a.length; i++) { const j = (i + 1) % a.length; m.quad(a[i], a[j], b[j], b[i], k > 1 ? '#eb9f15' : YELLOW); }
  }
  const lid = outline(TOP, 0.42);
  for (let i = 0; i < lid.length; i++) { const p = lid[i], q = lid[(i + 1) % lid.length]; m.tri([p[0], TOP, p[1]], [q[0], TOP, q[1]], [0, TOP + 0.03, 0], '#eb9f15'); }
  m.box(-0.9, 0, 0.7, 0.6, 0, TOP, TOP + 0.09, '#d9d6cc'); // hatch
  // underside
  const low = outline(0.36, 0.04);
  for (let i = 0; i < low.length; i++) { const p = low[i], q = low[(i + 1) % low.length]; m.tri([p[0], 0.37, p[1]], [q[0], 0.37, q[1]], [0, 0.37, 0], '#26282a'); }

  // ---------------------------------------------------------------- window band: posts and glass
  const lo = ring(SILL + 0.05, 0), hi = ring(HEAD - 0.06, 0), count = lo.length;
  const between = (i, t, y01) => {
    const j = (i + 1) % count, a = lo[i], b = lo[j], c = hi[i], d = hi[j];
    return [0, 1, 2].map((k) => (a[k] + (b[k] - a[k]) * t) * (1 - y01) + (c[k] + (d[k] - c[k]) * t) * y01);
  };
  const piece = (mesh, i, t0, t1, col, v0 = 0, v1 = 1) => mesh.quad(between(i, t0, v0), between(i, t1, v0), between(i, t1, v1), between(i, t0, v1), col);
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count, L = Math.hypot(lo[i][0] - lo[j][0], lo[i][2] - lo[j][2]);
    const front = lo[i][0] > 3 && lo[j][0] > 3, back = lo[i][0] < -3 && lo[j][0] < -3;
    if (L < 0.2) { // corners: glass wraps round at the front, body colour at the back
      const post = front ? Math.abs(Math.abs(lo[i][2]) - half(SILL)) < 0.03 : true;
      piece(post ? m : glass, i, 0, 1, post ? (front ? BLACK : YELLOW) : '#20303a');
      continue;
    }
    if (front) { piece(glass, i, 0, 1, '#20303a'); continue; } // windscreen
    if (back) { piece(m, i, 0, 0.16, YELLOW); piece(m, i, 0.84, 1, YELLOW); piece(glass, i, 0.16, 0.84, '#20303a'); continue; }
    const e = 0.055 / L, f = 0.03 / L;
    if (L < 0.3) { piece(m, i, 0, 1, YELLOW); continue; } // the wide post behind the front door
    piece(m, i, 0, e, YELLOW); piece(m, i, 1 - e, 1, YELLOW);
    piece(m, i, e, e + f, RUBBER); piece(m, i, 1 - e - f, 1 - e, RUBBER);
    piece(glass, i, e + f, 1 - e - f, '#22323b');
    if (L > 0.8) { // sliding vents along the top
      piece(m, i, e + f, 1 - e - f, RUBBER, 0.68, 0.71);
      piece(m, i, 0.5 - f / 2, 0.5 + f / 2, RUBBER, 0.71, 1);
    }
  }

  // ---------------------------------------------------------------- front and back
  const face = (z0, z1, y0, y1, col, out = 0.012) => {
    m.quad([nose(y0) + out, y0, z0], [nose(y0) + out, y0, z1], [nose(y1) + out, y1, z1], [nose(y1) + out, y1, z0], col);
  };
  m.box(3.72, 0, 0.22, 2.3, 0, 0.3, 0.6, YELLOW, SHADE); // bumper
  for (const s of [-1, 1]) {
    m.box(3.8, s * 0.72, 0.1, 0.26, 0, 0.4, 0.5, BLACK);
    face(s * 0.56, s * 0.93, 0.7, 0.94, '#e9eef0'); face(s * 0.6, s * 0.74, 0.73, 0.91, '#ffffff', 0.02); face(s * 0.77, s * 0.9, 0.73, 0.91, '#c9d4da', 0.02);
    face(s * 0.94, s * 1.08, 0.7, 0.94, '#e0601c', -0.03);
    m.quad([3.62, 0.7, s * 1.195], [3.3, 0.7, s * 1.2], [3.3, 0.94, s * 1.2], [3.62, 0.94, s * 1.195], '#e0601c');
    // tail lamps
    m.box(BACK, s * 0.94, 0.05, 0.16, 0, 0.72, 1.1, '#b3261e'); m.box(BACK, s * 0.94, 0.056, 0.16, 0, 0.72, 0.84, '#e0601c');
    // mirrors on long black arms
    m.limb([3.4, 2.44, s * 1.02], [3.92, 2.32, s * 1.3], 0.022, 0.022, BLACK, 6); m.limb([3.92, 2.32, s * 1.3], [3.93, 1.75, s * 1.36], 0.022, 0.022, BLACK, 6);
    m.limb([3.6, 1.3, s * 1.12], [3.93, 1.78, s * 1.36], 0.018, 0.018, BLACK, 6);
    m.box(3.9, s * 1.38, 0.1, 0.24, 0, 1.72, 2.16, BLACK); m.quad([3.845, 1.75, s * 1.28], [3.845, 1.75, s * 1.48], [3.845, 2.13, s * 1.48], [3.845, 2.13, s * 1.28], '#a9b8c0');
    // wipers
    m.limb([3.74, 1.26, s * 0.5 - 0.1], [3.63, 1.62, s * 0.5 - 0.58 * s], 0.014, 0.01, RUBBER, 5);
  }
  face(-0.44, 0.44, 0.68, 0.93, BLACK);
  for (let i = 0; i < 4; i++) face(-0.42, 0.42, 0.71 + i * 0.058, 0.725 + i * 0.058, '#34373a', 0.02);
  m.box(3.84, 0, 0.02, 0.52, 0, 0.38, 0.5, '#f1efe8');
  m.box(BACK - 0.05, 0, 0.12, 2.24, 0, 0.36, 0.58, SHADE); m.box(BACK - 0.02, 0, 0.02, 0.52, 0, 0.66, 0.78, '#f1efe8');
  // seams: driver's door on the left, flap; folding passenger door on the right
  const line = (x0, y0, x1, y1, s, w = 0.012, col = '#8a5c0a') => {
    const o = (y) => s * (half(y) + 0.006), n = Math.hypot(x1 - x0, y1 - y0) || 1, dx = (y1 - y0) / n * w, dy = (x1 - x0) / n * w;
    m.quad([x0 - dx, y0 + dy, o(y0)], [x1 - dx, y1 + dy, o(y1)], [x1 + dx, y1 - dy, o(y1)], [x0 + dx, y0 - dy, o(y0)], col);
  };
  line(2.0, 0.62, 2.0, SILL, -1); line(2.95, 0.9, 2.95, SILL, -1); line(0.2, 0.55, 0.2, 0.9, -1); line(0.62, 0.55, 0.62, 0.9, -1); line(0.2, 0.55, 0.62, 0.55, -1); line(0.2, 0.9, 0.62, 0.9, -1);
  m.box(2.12, -1.215, 0.16, 0.03, 0, 1.08, 1.13, BLACK);
  const door = (mesh, x0, x1, y0, y1, col, o) => mesh.quad([x0, y0, half(y0) + o], [x1, y0, half(y0) + o], [x1, y1, half(y1) + o], [x0, y1, half(y1) + o], col);
  for (const [a, b, y0, y1] of [[2.02, 2.07, 0.42, 2.3], [2.45, 2.51, 0.42, 2.3], [2.89, 2.94, 0.42, 2.3], [2.02, 2.94, 0.42, 0.46], [2.02, 2.94, 2.24, 2.3], [2.02, 2.94, 0.94, 0.99], [2.02, 2.94, 1.22, 1.3]]) door(m, a, b, y0, y1, BLACK, 0.014);
  door(m, 2.07, 2.89, 0.99, 1.22, '#2b3a43', 0.012);
  // wheel arches
  for (const x of [AXLES.front, AXLES.rear]) for (const s of [-1, 1]) for (let i = 0; i < 14; i++) {
    const a = i * Math.PI / 14, b = (i + 1) * Math.PI / 14, p = (t, r, o) => [x + Math.cos(t) * r, Math.max(0.36, 0.42 + Math.sin(t) * r), s * (1.19 + o)];
    m.tri([x, 0.36, s * 1.197], p(a, 0.55, 0.007), p(b, 0.55, 0.007), RUBBER);
    m.quad(p(a, 0.55, 0.014), p(b, 0.55, 0.014), p(b, 0.62, 0.014), p(a, 0.62, 0.014), SHADE);
  }

  // ---------------------------------------------------------------- cabin
  const GREY = '#c9c7bf', DARK = '#33383d', SEAT = '#3a4756', SEAT2 = '#2d3844';
  inner.box(-0.05, 0, 7.0, 2.26, 0, FLOOR - 0.06, FLOOR, '#4a4d4f', '#5d605f');
  band(inner, FLOOR, SILL + 0.05, GREY, 0.045);
  band(inner, HEAD - 0.06, 2.52, '#dcdad2', 0.045);
  const ceil = outline(2.52, 0.045);
  for (let i = 0; i < ceil.length; i++) { const p = ceil[i], q = ceil[(i + 1) % ceil.length]; inner.tri([p[0], 2.52, p[1]], [q[0], 2.52, q[1]], [0, 2.6, 0], '#e6e4dc'); }
  for (const s of [-1, 1]) inner.box(-0.4, s * 0.5, 5.6, 0.1, 0, 2.5, 2.54, '#f7f6ee'); // lamps
  const seat = (x, z, w, dir = 1) => {
    inner.box(x, z, 0.44, w, 0, FLOOR + 0.36, FLOOR + 0.48, SEAT2, SEAT);
    const bx = x - dir * 0.24;
    inner.quad([bx, FLOOR + 0.44, z - w / 2], [bx, FLOOR + 0.44, z + w / 2], [bx - dir * 0.12, FLOOR + 1.08, z + w / 2], [bx - dir * 0.12, FLOOR + 1.08, z - w / 2], SEAT);
    inner.quad([bx - dir * 0.08, FLOOR + 0.44, z - w / 2], [bx - dir * 0.08, FLOOR + 0.44, z + w / 2], [bx - dir * 0.2, FLOOR + 1.06, z + w / 2], [bx - dir * 0.2, FLOOR + 1.06, z - w / 2], SEAT2);
    inner.box(bx - dir * 0.16, z, 0.1, w, 0, FLOOR + 1.06, FLOOR + 1.12, SEAT);
    for (const s of [-1, 1]) inner.box(x, z + s * (w / 2 - 0.06), 0.3, 0.04, 0, FLOOR, FLOOR + 0.36, DARK);
    inner.limb([bx - dir * 0.2, FLOOR + 1.13, z - w / 2 + 0.08], [bx - dir * 0.2, FLOOR + 1.13, z + w / 2 - 0.08], 0.018, 0.018, '#e8b21f', 6);
  };
  for (let i = 0; i < 6; i++) seat(1.32 - i * 0.78, -0.68, 0.84);
  for (let i = 0; i < 5; i++) seat(0.98 - i * 0.78, 0.84, 0.46);
  seat(-3.1, 0, 2.1);
  // driver's place on the left
  seat(2.42, -0.66, 0.5);
  inner.box(3.2, 0, 0.62, 2.1, 0, FLOOR, 1.2, DARK, '#25292d'); inner.box(3.02, -0.66, 0.34, 0.62, 0, 1.18, 1.36, '#25292d', '#1d2124');
  for (const z of [-0.8, -0.54]) for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6, y = 1.27; inner.tri([2.845, y, z], [2.845, y + Math.sin(a) * 0.055, z + Math.cos(a) * 0.055], [2.845, y + Math.sin(b) * 0.055, z + Math.cos(b) * 0.055], '#e9ebe6'); }
  // rails and posts for standing passengers
  for (const z of [-0.22, 0.52]) {
    inner.limb([-2.7, 2.38, z], [1.75, 2.38, z], 0.017, 0.017, '#e8b21f', 8);
    for (const x of [-2.2, -0.6, 1.7]) inner.limb([x, FLOOR, z], [x, 2.38, z], 0.017, 0.017, '#e8b21f', 8);
  }
  inner.box(1.95, -0.68, 0.04, 0.96, 0, FLOOR, FLOOR + 0.85, '#d6a11c'); // partition behind the driver

  const bus = new THREE.Group();
  const add = (mesher, material, cast) => {
    const mesh = mesher.build(material);
    relief.pop(); // moves with the bus, not with the terrain
    mesh.castShadow = cast;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    bus.add(mesh);
    return mesh;
  };
  const paint = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 55, specular: '#4a4438' });
  add(m, paint, true);
  add(inner, lambert({ emissive: '#34322c' }), false);
  const pane = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.45, shininess: 120, specular: '#9fb4bf', depthWrite: false });
  add(glass, pane, false).renderOrder = 3;

  // ---------------------------------------------------------------- wheels, each in a holder that steers
  const tyre = new THREE.MeshLambertMaterial({ color: '#17181a' }), rim = new THREE.MeshPhongMaterial({ color: '#c9ced2', shininess: 60 }), hole = new THREE.MeshLambertMaterial({ color: '#3a3f43' });
  const R = AXLES.radius, wheels = [];
  const profile = [[0.24, -0.12], [R - 0.05, -0.125], [R, -0.08], [R, 0.08], [R - 0.05, 0.125], [0.24, 0.12]].map(([x, y]) => new THREE.Vector2(x, y));
  const tyreGeo = new THREE.LatheGeometry(profile, 30).rotateX(Math.PI / 2), hubGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.17, 24).rotateX(Math.PI / 2);
  const capGeo = new THREE.CylinderGeometry(0.075, 0.09, 0.05, 14).rotateX(Math.PI / 2), holeGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.012, 10).rotateX(Math.PI / 2);
  const wheel = (x, z, side, twin = false) => {
    const holder = new THREE.Group(), spin = new THREE.Group();
    holder.position.set(x, R, z);
    const t = new THREE.Mesh(tyreGeo, tyre);
    t.castShadow = true;
    spin.add(t, new THREE.Mesh(hubGeo, rim));
    if (twin) { const u = new THREE.Mesh(tyreGeo, tyre); u.position.z = -side * 0.27; spin.add(u); }
    const cap = new THREE.Mesh(capGeo, rim);
    cap.position.z = side * 0.105;
    cap.rotation.x = side < 0 ? Math.PI : 0;
    spin.add(cap);
    for (let i = 0; i < 8; i++) { const h = new THREE.Mesh(holeGeo, hole); h.position.set(Math.cos(i * Math.PI / 4) * 0.165, Math.sin(i * Math.PI / 4) * 0.165, side * 0.084); spin.add(h); }
    holder.add(spin);
    bus.add(holder);
    wheels.push({ holder, spin, front: x > 0 });
  };
  for (const s of [-1, 1]) { wheel(AXLES.front, s * 1.03, s); wheel(AXLES.rear, s * 1.03, s, true); }
  // steering wheel
  const helm = new THREE.Group(), black = new THREE.MeshLambertMaterial({ color: '#15171a' });
  helm.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.017, 8, 26), black));
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.026, 0.014), black); s.position.set(Math.cos(i * 2.094 + 0.5) * 0.1, Math.sin(i * 2.094 + 0.5) * 0.1, 0); s.rotation.z = i * 2.094 + 0.5; helm.add(s); }
  const column = new THREE.Group();
  column.position.set(2.74, 1.5, -0.66);
  column.rotation.set(0, -Math.PI / 2, 0);
  helm.rotation.order = 'XYZ';
  const tilt = new THREE.Group();
  tilt.rotation.x = -0.75;
  tilt.add(helm);
  column.add(tilt);
  bus.add(column);

  return { group: bus, wheels, helm, pane };
}
