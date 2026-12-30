// Trees close to the viewer: smooth crowns covered with clusters of leaves or needles. A few hundred of them follow
// the camera; the light models of trees.js step aside there (see NEAR) and still cast the shadows.
import * as THREE from 'three';
import { LITE } from './device.js';
import { buildNearGeometries, getTreeMaterial } from './tree-geom.js';

export const NEAR = { cam: { value: new THREE.Vector3(1e6, 0, 0) }, radius: { value: LITE ? 55 : 125 } };
const MAX = LITE ? 160 : 650; // of one species

// Four pictures: two clusters of broad leaves, two of needles. Only lightness matters, the tree brings the colour.
// bare: the same picture for winter, twigs in place of the leaves; the needles stay.
function leafTexture(bare) {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const g = c.getContext('2d');
  let seed = 77;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 2; k++) {
    g.save();
    g.translate(S / 2 + k * S, S / 2);
    if (bare) {
      const twig = (x, y, a, l, w) => {
        const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l, g0 = 82 + rnd() * 50;
        g.strokeStyle = `rgb(${g0 * 1.06},${g0 * 0.95},${g0 * 0.84})`; g.lineWidth = w; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + x1) / 2 + (rnd() - 0.5) * l * 0.3, (y + y1) / 2 + (rnd() - 0.5) * l * 0.3, x1, y1); g.stroke();
        if (l > 22) for (let j = 0; j < 3; j++) { const f = 0.35 + 0.3 * j; twig(x + (x1 - x) * f, y + (y1 - y) * f, a + (j % 2 ? 1 : -1) * (0.4 + rnd() * 0.5), l * (0.62 - 0.1 * j), w * 0.68); }
      };
      for (let i = 0; i < 3; i++) twig((rnd() - 0.5) * 30, S * 0.42, -Math.PI / 2 + (i - 1) * 0.6 + (rnd() - 0.5) * 0.3, S * 0.52, 6);
    } else for (let i = 0; i < 120; i++) {
      const r = Math.sqrt(rnd()) * S * 0.4, a = rnd() * 6.283, l = 150 + rnd() * 95, w = 5 + rnd() * 5;
      g.save();
      g.translate(Math.cos(a) * r, Math.sin(a) * r);
      g.rotate(a + (rnd() - 0.5) * 2.4);
      g.fillStyle = `rgb(${l * 0.97}, ${l}, ${l * 0.86})`;
      g.beginPath();
      g.moveTo(-w * 1.9, 0);
      g.quadraticCurveTo(0, -w * 1.25, w * 1.9, 0);
      g.quadraticCurveTo(0, w * 1.25, -w * 1.9, 0);
      g.fill();
      g.strokeStyle = `rgba(90,100,70,.5)`;
      g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(-w * 1.7, 0); g.lineTo(w * 1.7, 0); g.stroke();
      g.restore();
    }
    g.restore();
    // a bough of needles, its foot at the bottom
    g.save();
    g.translate(S / 2 + k * S, S * 2 - 6);
    const twig = (len, ang, x, y) => {
      g.save(); g.translate(x, y); g.rotate(ang);
      g.strokeStyle = 'rgb(120,105,85)'; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len); g.stroke();
      for (let t = 4; t < len; t += 2.6) for (const s of [-1, 1]) {
        const l = 140 + rnd() * 100, n = 15 + rnd() * 9;
        g.strokeStyle = `rgb(${l * 0.94},${l},${l * 0.95})`; g.lineWidth = 1.7;
        g.beginPath(); g.moveTo(0, -t); g.lineTo(s * n * 0.8, -t - n * 0.62); g.stroke();
      }
      g.restore();
    };
    twig(S * 0.9, 0, 0, 0);
    for (let i = 0; i < 9; i++) { const t = 0.12 + i * 0.09; for (const s of [-1, 1]) twig(S * (0.4 - i * 0.032), s * 0.95, 0, -S * 0.9 * t); }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = 4;
  return t;
}

export function createNearTrees(records, nKinds) {
  const { body, cards } = buildNearGeometries();
  const leaf = new THREE.MeshLambertMaterial({
    map: leafTexture(false), vertexColors: true, side: THREE.DoubleSide, alphaToCoverage: true, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const bare = { value: leafTexture(true) };
  leaf.onBeforeCompile = (s) => {
    s.uniforms.uBare = bare;
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor = color.rgb * (instanceColor.rgb - vec3(2.0 * step(1.5, instanceColor.r), 0.0, 0.0)); // trees.js marks whitewashed ones');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uBare;')
      .replace('#include <map_fragment>', `bool gone = uSnow > 0.3 && vMapUv.y > 0.5;
        vec4 lf = mix(texture2D(map, vMapUv), texture2D(uBare, vMapUv), gone ? 1.0 : 0.0);
        float la = clamp((lf.a - 0.3) / max(fwidth(lf.a), 0.12) + 0.5, 0.0, 1.0);
        if (la < 0.05 || (gone && vMapUv.x < 0.5)) discard;
        diffuseColor.rgb *= lf.rgb / max(lf.a, 0.05);
        diffuseColor.a = la;`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (gone) diffuseColor.rgb = lf.rgb / max(lf.a, 0.05) * 0.62;')
      // light falls on the crown as a whole, not on the single card
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  leaf.userData.leaf = true;
  const near = getTreeMaterial(true), group = new THREE.Group(), sets = [];
  for (let k = 0; k < nKinds; k++) {
    const a = new THREE.InstancedMesh(body[k], near, MAX), b = new THREE.InstancedMesh(cards[k], leaf, MAX);
    a.setColorAt(0, new THREE.Color());
    b.instanceMatrix = a.instanceMatrix;
    b.instanceColor = a.instanceColor;
    a.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const m of [a, b]) { m.count = 0; m.frustumCulled = false; group.add(m); }
    sets.push([a, b]);
  }
  // records on a grid of 60 m
  const cell = 60, grid = new Map();
  for (const r of records) {
    const key = Math.floor(r.x / cell) * 4096 + Math.floor(r.z / cell);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(r);
  }
  const at = new THREE.Vector3(1e6, 0, 0);
  let scale = 0;
  group.userData.update = (camera, ground, exaggeration) => {
    const p = camera.position, high = p.y - ground(p.x, p.z) > 130;
    if (group.visible === high) { group.visible = !high; NEAR.cam.value.set(1e6, 0, 0); at.set(1e6, 0, 0); }
    if (high || (at.distanceTo(p) < 6 && scale === exaggeration)) return;
    at.copy(p);
    scale = exaggeration;
    const R = NEAR.radius.value, found = [];
    for (let i = Math.floor((p.x - R) / cell); i <= Math.floor((p.x + R) / cell); i++) {
      for (let j = Math.floor((p.z - R) / cell); j <= Math.floor((p.z + R) / cell); j++) {
        for (const r of grid.get(i * 4096 + j) || []) if (Math.hypot(r.x - p.x, r.z - p.z) < R) found.push(r);
      }
    }
    // the light models leave exactly the circle that is drawn here
    NEAR.cam.value.set(p.x, 0, p.z);
    const n = new Array(nKinds).fill(0);
    for (const r of found) {
      if (n[r.kind] >= MAX) continue;
      const [m] = sets[r.kind], i = n[r.kind]++, o = m.instanceMatrix.array;
      o.set(r.mesh.instanceMatrix.array.subarray(r.i * 16, r.i * 16 + 16), i * 16);
      o[i * 16 + 12] = r.x;
      o[i * 16 + 14] = r.z;
      m.instanceColor.array.set(r.mesh.instanceColor.array.subarray(r.i * 3, r.i * 3 + 3), i * 3);
    }
    sets.forEach(([a, b], k) => {
      a.count = b.count = n[k];
      a.instanceMatrix.needsUpdate = a.instanceColor.needsUpdate = true;
    });
  };
  return group;
}
