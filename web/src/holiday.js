// New Year in the village: the tree on the market square with its stars, balls and lights, strings of bulbs to the
// posts around it, along the park alley and under the eaves of the council, the lyceum and the House of Culture.
// The place of the tree was given by a resident of the village; the decorations are made up.
import * as THREE from 'three';
import { Mesher, frame, lambert, relief } from './mesher.js';
import { WINTER } from './snow.js';
import { bulbPoints } from './lights.js';

export const TREE = { x: -616.36, z: 437.19, h: 13, r: 3.9 };
const BULBS = ['#ff4a3a', '#ffd24a', '#4ad06a', '#4aa8ff', '#ff6ad0', '#fff1c8'];
const WARM = ['#ffd890', '#ffe6b4'];

export function createHoliday(data, height) {
  const group = new THREE.Group(), m = new Mesher(), shiny = new Mesher(), star = new Mesher();
  const { x, z, h, r } = TREE, y = height(x, z);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bulbs = []; // x, y, z, ground, colour, size, phase
  const bulb = (p, g, col, size = 1, phase = rnd()) => bulbs.push([...p, g, col, size, phase]);
  m.gy = shiny.gy = star.gy = y;

  // ---- the tree: tiers of drooping twigs, each a narrow leaf-like blade
  m.prism(x, z, 0.28, 0.05, y, y + h, 10, '#5a4432');
  const wide = (k) => r * Math.pow(1 - k, 0.86) + 0.12;                 // k: 0 at the lowest twigs, 1 at the top
  const GREEN = ['#1f5a35', '#27693d', '#1a4d2e', '#2f7446'];
  const tiers = 34;
  for (let i = 0; i < tiers; i++) {
    const k = i / tiers, y0 = y + 1.1 + (h - 1.3) * k, R = wide(k), n = Math.max(7, Math.round(30 * (1 - k * 0.72)));
    for (let j = 0; j < n; j++) {
      const a = (j + (i % 2) * 0.5 + (rnd() - 0.5) * 0.5) * 2 * Math.PI / n, L = R * (0.8 + rnd() * 0.32), w = 0.16 + L * 0.075;
      const c = Math.cos(a), s = Math.sin(a), drop = L * (0.26 + rnd() * 0.12), col = GREEN[Math.floor(rnd() * 4)];
      const at = (d, side, dy) => [x + c * d - s * side, y0 + dy, z + s * d + c * side];
      const root = at(L * 0.12, 0, 0.22), tip = at(L, 0, -drop + 0.12), mid = at(L * 0.62, 0, -drop * 0.42 + 0.1);
      const p = at(L * 0.6, w, -drop * 0.62), q = at(L * 0.6, -w, -drop * 0.62);
      m.tri(root, mid, p, col); m.tri(root, q, mid, col); m.tri(mid, tip, p, col); m.tri(mid, q, tip, col);
    }
  }
  // ---- balls and bows hang at the ends of the twigs
  const BALLS = ['#c8202c', '#d9a41e', '#1f5fb8', '#e8e8ec', '#a81e6e'];
  for (let i = 0; i < 170; i++) {
    const k = Math.pow(rnd(), 1.35) * 0.93, a = i * 2.39996, R = wide(k) * (0.93 + rnd() * 0.08), s = 0.13 + 0.09 * rnd();
    shiny.ball(x + Math.cos(a) * R, y + 0.82 + (h - 1.3) * k - R * 0.24, z + Math.sin(a) * R, s, s, BALLS[i % 5], 8);
  }
  // tinsel and lights wind up the tree in opposite directions
  for (let i = 0, a = 0; i < 620; i++) {
    const k = i / 620, R = wide(k) * 1.0;
    a += 0.34 / Math.max(R, 0.5);
    bulb([x + Math.cos(a) * R, y + 1.02 + (h - 1.3) * k - R * 0.24, z + Math.sin(a) * R], y, BULBS[i % 6], 1.15, (i % 6) / 6 + rnd() * 0.08);
  }
  for (let i = 0, a = 1, last = null; i < 420; i++) {
    const k = i / 420, R = wide(k) * 0.97;
    a -= 0.5 / Math.max(R, 0.5);
    const p = [x + Math.cos(a) * R, y + 1.0 + (h - 1.3) * k - R * 0.22 - 0.06 * Math.sin(i * 0.9), z + Math.sin(a) * R];
    if (last) shiny.limb(last, p, 0.045, 0.045, '#e0b84a', 5);
    last = p;
  }
  // ---- the star, seen from both sides
  const top = y + h + 0.55;
  for (const turn of [0, Math.PI / 2]) {
    const tip = (i) => { const R = i % 2 ? 0.3 : 0.72, a = Math.PI / 2 + i * Math.PI / 5; return [x + Math.cos(turn) * Math.cos(a) * R, top + Math.sin(a) * R, z + Math.sin(turn) * Math.cos(a) * R]; };
    for (const d of [-0.13, 0.13]) {
      const hub = [x - Math.sin(turn) * d, top, z + Math.cos(turn) * d];
      for (let i = 0; i < 10; i++) star.tri(hub, tip(i), tip((i + 1) % 10), i % 2 ? '#ffd65a' : '#ffbe2e');
    }
  }
  bulb([x, top, z], y, '#ffd65a', 7, -1);

  // ---- presents and a low fence of white pickets with a gap towards the square
  const BOX = [['#b3202a', '#f0d27a'], ['#1f6b3c', '#e9e4da'], ['#24539a', '#f0d27a'], ['#e7e1d2', '#b3202a'], ['#7b2a78', '#f0d27a']];
  for (let i = 0; i < 13; i++) {
    const a = i * 0.483 + 0.2, d = 1.7 + rnd() * 1.3, s = 0.5 + rnd() * 0.55, q = [x + Math.cos(a) * d, z + Math.sin(a) * d], [c, t] = BOX[i % 5], H = s * (0.6 + rnd() * 0.5), g = rnd() * 3;
    m.box(q[0], q[1], s, s, g, y - 0.05, y + H, c);
    m.box(q[0], q[1], s + 0.02, 0.1, g, y - 0.05, y + H + 0.02, t); m.box(q[0], q[1], 0.1, s + 0.02, g, y - 0.05, y + H + 0.02, t);
    m.box(q[0], q[1], 0.3, 0.12, g + 0.8, y + H, y + H + 0.13, t);
  }
  const RING = 5.2;
  for (let i = 0; i < 60; i++) {
    if (i > 6 && i < 12) continue;
    const a = i * Math.PI / 30, px = x + Math.cos(a) * RING, pz = z + Math.sin(a) * RING, tan = a + Math.PI / 2;
    m.box(px, pz, 0.09, 0.03, tan, y - 0.1, y + 0.72, '#f1efe8');
    for (const e of [0.2, 0.52]) m.box(px, pz, 0.56, 0.04, tan, y + e, y + e + 0.06, '#e4e0d4');
  }
  // ---- a board with the greeting in front of the gap
  {
    const now = new Date(), year = now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0);
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 320;
    const g = c.getContext('2d');
    g.fillStyle = '#9c1420'; g.fillRect(0, 0, 1024, 320);
    g.strokeStyle = '#f2d27a'; g.lineWidth = 14; g.strokeRect(18, 18, 988, 284);
    g.fillStyle = '#fff6df'; g.textAlign = 'center';
    g.font = '700 100px Georgia, "Times New Roman", serif'; g.fillText('З Новим роком!', 512, 160);
    g.fillStyle = '#f2d27a'; g.font = '700 92px Georgia, "Times New Roman", serif'; g.fillText(`❄  ${year}  ❄`, 512, 264);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const a = 0.38, f = frame(x + Math.cos(a) * (RING + 0.9), z + Math.sin(a) * (RING + 0.9), a - Math.PI / 2);
    const quad = (v, flip) => {
      const P = [f(-1.9, v, y + 1.0), f(1.9, v, y + 1.0), f(1.9, v, y + 2.19), f(-1.9, v, y + 2.19)], u = flip ? [1, 0, 0, 1] : [0, 1, 1, 0], geo = new THREE.BufferGeometry();
      const pos = [0, 1, 2, 0, 2, 3].flatMap((i) => P[i]);
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((i) => [u[i], i > 1 ? 1 : 0]), 2));
      geo.computeVertexNormals();
      relief.push({ geo, base: new Float32Array(pos), ground: new Float32Array(6).fill(y) });
      const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 });
      mat.userData.dry = true;
      group.add(new THREE.Mesh(geo, mat));
      group.userData.board = [...(group.userData.board || []), mat];
    };
    quad(-0.05, true); quad(0.05, false);
    const mid = f(0, 0, 0);
    m.box(mid[0], mid[2], 3.98, 0.08, a - Math.PI / 2, y + 0.92, y + 2.27, '#6d1018');
    for (const u of [-1.85, 1.85]) { const p = f(u, 0, 0); m.box(p[0], p[2], 0.12, 0.14, a - Math.PI / 2, y - 0.3, y + 2.45, '#7a5534'); }
    for (let i = 0; i <= 16; i++) bulb(f(-1.95 + i * 0.244, 0.09, y + 2.36), y, BULBS[i % 6], 0.8);
  }

  // ---- strings of bulbs
  const wire = [], wireGround = [];
  const hang = (a, b, sag, step, cols, size) => { // a, b: [x, y, z]
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.round(L / step));
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) {
      const p = at(i / n), q = at((i + 1) / n), gp = height(p[0], p[2]), gq = height(q[0], q[2]);
      wire.push(...p, ...q); wireGround.push(gp, gq);
      if (i) bulb([p[0], p[1] - 0.05, p[2]], gp, cols[i % cols.length], size, (i % 3) / 3);
    }
  };
  const posts = [];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + 0.39, px = x + Math.cos(a) * 13, pz = z + Math.sin(a) * 13, g = height(px, pz);
    m.gy = g;
    m.prism(px, pz, 0.09, 0.06, g - 0.3, g + 4.6, 10, '#e9e6de');
    m.lathe(px, pz, g, [[0.2, 0], [0.16, 0.3], [0.1, 0.42]], 12, '#c9c5ba');
    for (let k = 0; k < 9; k++) bulb([px + Math.cos(k * 1.9) * 0.12, g + 0.8 + k * 0.42, pz + Math.sin(k * 1.9) * 0.12], g, WARM[k % 2], 0.7);
    posts.push([px, g + 4.5, pz]);
    hang([x, y + h - 1.4, z], posts[i], 0.9, 0.62, BULBS, 0.95);
  }
  posts.forEach((p, i) => hang(p, posts[(i + 1) % 8], 0.75, 0.55, WARM, 0.85));
  // the lamps of the park alley and of the memorial, one string from lamp to lamp
  for (const [a, b, n] of data.centre.lamps) {
    const at = (i) => { const t = i / (n - 1), px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t; return [px, height(px, pz) + 3.45, pz]; };
    for (let i = 0; i < n; i++) {
      const p = at(i);
      bulb([p[0], p[1] + 0.27, p[2]], p[1] - 3.45, '#fff0cf', 6, -1); // the lamp itself
      if (i < n - 1 && b[0] - a[0] > 20) hang(p, at(i + 1), 0.7, 0.8, WARM, 0.8);
    }
  }
  // icicles of light under the eaves
  const eaves = (px, pz, L, W, ang, g, top_, cols) => {
    const f = frame(px, pz, ang), l = L / 2 + 0.45, w = W / 2 + 0.45, C = [[-l, -w], [l, -w], [l, w], [-l, w]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = [C[i], C[(i + 1) % 4]], D = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(D / 0.7);
      for (let k = 0; k < n; k++) {
        const t = k / n, p = f(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0), drops = 1 + (k * 7) % 4;
        for (let d = 0; d < drops; d++) bulb([p[0], top_ - 0.12 - d * 0.2, p[2]], g, cols[(k + d) % cols.length], 0.62, (k % 4) / 4);
      }
    }
  };
  for (const [id, parts] of [['sq_east', 1], ['lyceum', 3]]) {
    const e = data.big.find((q) => q.id === id);
    if (e) for (const p of e.parts.slice(0, parts)) { const g = p.gmax ?? height(p.x, p.z); eaves(p.x, p.z, p.L, p.W, p.ang, g, g + p.eave, id === 'lyceum' ? WARM : ['#cfe6ff', '#ffffff']); }
  }

  const needles = lambert();
  needles.userData.snow = '(snAt.y < 0.0 ? 1.0 : 0.22 + 0.7 * smoothstep(0.52, 0.66, snNoise(vec2(snAt.x * 2.6 + snAt.y * 1.7, snAt.z * 2.6 - snAt.y * 1.3))))'; // powdered, not buried
  const body = m.build(needles), glass = shiny.build(new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 95, specular: '#ffffff' }));
  const crown = star.build(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#c98a10', emissiveIntensity: 0.9 }));
  crown.material.userData.dry = glass.material.userData.dry = true;
  body.castShadow = glass.castShadow = crown.castShadow = true;
  body.receiveShadow = true;
  group.add(body, glass, crown);

  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  relief.push({ geo: wg, base: new Float32Array(wire), ground: new Float32Array(wireGround) });
  group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#30343a' })));

  const lights = bulbPoints(bulbs);
  group.add(lights);
  // light that falls on the snow around the tree
  const glow = new THREE.PointLight('#ffb765', 0, 46, 1.6);
  glow.position.set(x, y + 16, z);

  group.userData.glow = glow; // belongs to the scene: a light that comes and goes would rebuild every shader
  group.userData.update = (dt, pixels, fov, k) => {
    lights.userData.update(dt, pixels, fov);
    const night = WINTER.night.value;
    glow.position.y = y * k + 16;
    glow.intensity = group.visible ? night * 170 : 0;
    crown.material.emissiveIntensity = 0.9 + night * 1.6;
    for (const b of group.userData.board) b.emissiveIntensity = 0.12 + 0.75 * night;
  };
  return group;
}
