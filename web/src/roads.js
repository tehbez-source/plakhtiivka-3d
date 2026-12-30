// Roads (see road-surface.js), pavements, power poles with wires and whitewashed trunks.
import * as THREE from 'three';
import { Mesher, lambert, relief } from './mesher.js';
import { roadSheet } from './road-surface.js';
import { bulbPoints } from './lights.js';
import { layFlat } from './lay.js';

// Pavements: brickwork along the line. Road surfaces themselves are in road-surface.js.
function pavements(data, height) {
  const pos = [], col = [], ground = [];
  const tones = ['#bf9f96', '#b3938a', '#c7a89d'].map((c) => new THREE.Color(c));
  for (const pts of data.sidewalks) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / len, tz = (bz - az) / len;
      const n = Math.max(1, Math.round(len / 0.7));
      for (let k = 0; k < n; k++) for (let j = 0; j < 5; j++) {
        const tone = tones[(i * 7 + k * 3 + j * 5) % 3];
        const at = (s, side) => [ax + tx * len * s / n - tz * (side * 0.44 - 1.1), az + tz * len * s / n + tx * (side * 0.44 - 1.1)];
        for (const [x, z] of [at(k, j), at(k, j + 0.94), at(k + 0.94, j + 0.94), at(k, j), at(k + 0.94, j + 0.94), at(k + 0.94, j)]) {
          const y = height(x, z);
          pos.push(x, y + 0.32, z);
          ground.push(y);
          col.push(tone.r, tone.g, tone.b);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  const base = new Float32Array(pos);
  geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const up = new Float32Array(pos.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  geo.computeBoundingSphere();
  relief.push({ geo, base, ground: new Float32Array(ground) });
  const material = lambert();
  material.onBeforeCompile = (s) => layFlat(s, '0.32');
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

// Concrete poles along the streets, wires between them and to some houses, street lamps.
function powerLines(data, height, group) {
  const m = new Mesher();
  const top = 8.4, lamps = [], COOL = '#dfeaff'; // LED heads (scripts/lamps.py)
  for (const [x, z, ang, lamp] of data.poles) { // ang points across the street, towards it
    const y = height(x, z);
    m.gy = y;
    m.prism(x, z, 0.2, 0.12, y - 0.5, y + top + 0.3, 4, '#b9b6ad', ang + Math.PI / 4);
    m.prism(x, z, 0.205, 0.19, y - 0.2, y + 1.5, 4, '#eeece6', ang + Math.PI / 4, false);
    m.box(x, z, 1.1, 0.1, ang, y + top, y + top + 0.1, '#5d5a54');
    for (const s of [-0.45, 0.45]) m.box(x + Math.cos(ang) * s, z + Math.sin(ang) * s, 0.09, 0.09, ang, y + top + 0.1, y + top + 0.26, '#e8e8e2');
    if (lamp) {
      const lx = x + Math.cos(ang) * 1.5, lz = z + Math.sin(ang) * 1.5;
      m.limb([x, y + 7, z], [lx, y + 7.4, lz], 0.05, 0.05, '#8a8d8f', 4);
      m.box(lx, lz, 0.6, 0.28, ang, y + 7.28, y + 7.46, '#dfe3e4');
      lamps.push([lx, y + 7.22, lz, y, COOL, 9, -2]);
    }
  }
  const mesh = m.build(lambert());
  mesh.castShadow = true;
  group.add(mesh);

  // white globes on posts in the park, by the memorial and at the bridge (centre.js draws the posts)
  for (const [a, b, n] of data.centre.lamps) for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = height(x, z);
    lamps.push([x, y + 3.72, z, y, '#fff0cf', 6, -2]);
  }
  // floodlights on the masts of the small pitch (objects.js draws them)
  for (const [x, z, L, W, ang] of data.pitches) if (L * W < 3000) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const a = u * (L / 2 + 1.5), b = v * (W / 2 + 1.5), px = x + a * Math.cos(ang) - b * Math.sin(ang), pz = z + a * Math.sin(ang) + b * Math.cos(ang);
    lamps.push([px, height(x, z) + 9.2, pz, height(x, z), COOL, 16, -2]);
  }
  group.add(group.userData.lamps = bulbPoints(lamps));

  const pts = [], ground = [];
  const span = (a, ya, ga, b, yb, gb, sag) => {
    const at = (t) => [a[0] + (b[0] - a[0]) * t, ya + (yb - ya) * t - sag * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i < 4; i++) {
      pts.push(...at(i / 4), ...at((i + 1) / 4));
      ground.push(ga + (gb - ga) * i / 4, ga + (gb - ga) * (i + 1) / 4);
    }
  };
  for (const [i, j] of data.wires) {
    const a = data.poles[i], b = data.poles[j];
    const ya = height(a[0], a[1]), yb = height(b[0], b[1]);
    for (const s of [-0.45, 0.45]) {
      const pa = [a[0] + Math.cos(a[2]) * s, a[1] + Math.sin(a[2]) * s];
      const pb = [b[0] + Math.cos(b[2]) * s, b[1] + Math.sin(b[2]) * s];
      span(pa, ya + top + 0.2, ya, pb, yb + top + 0.2, yb, 0.35);
    }
  }
  for (const [i, x, z, eave] of data.drops) {
    const a = data.poles[i], ya = height(a[0], a[1]), yb = height(x, z);
    span(a, ya + top - 0.3, ya, [x, z], yb + eave, yb, 0.25);
  }
  const geo = new THREE.BufferGeometry();
  const base = new Float32Array(pts);
  geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
  relief.push({ geo, base, ground: new Float32Array(ground) });
  group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#3f4244', transparent: true, opacity: 0.6 })));
}

// Whitewash on the trunks of the trees that line the streets.
function whitewash(data, height, group) {
  const m = new Mesher();
  for (const i of data.whitewashed) {
    const [x, z, s, kind, tall] = data.trees[i];
    const y = height(x, z);
    // the trunk as tree-geom.js draws it: its radius and the height where it divides
    const [thick, fork, H] = [[0.215, 1.7, 7.4], [0.23, 1.5, 13.6], [0.2, 1, 8.2], [0.15, 0.85, 4.3], [0.2, 2.5, 9.2], [0.22, 1.9, 7.4], [0.18, 1, 5.2], [0.17, 2, 9.4]][kind] || [0.15, 1, 5];
    const r = thick * s * 0.875 + 0.014, up = Math.min(1.15, fork * 0.8 * tall / H);
    m.gy = y;
    m.prism(x, z, r, r * 0.94, y - 0.2, y + up, 10, '#eeece4', 0, false);
  }
  group.add(m.build(lambert()));
}

export function createRoads(data, height, sheet) {
  const group = new THREE.Group();
  group.add(roadSheet(data, height, sheet), pavements(data, height));
  powerLines(data, height, group);
  whitewash(data, height, group);
  return group;
}
