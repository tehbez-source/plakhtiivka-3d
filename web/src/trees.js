// Species-distinct South-Bessarabian trees with spatial 3-level LOD instancing.
import * as THREE from 'three';
import { relief } from './mesher.js';
import { LITE } from './device.js';
import { createNearTrees } from './tree-near.js';
import { buildSpeciesGeometries, getTreeMaterial, SPECIES_TINTS } from './tree-geom.js';

const CELL_SIZE = LITE ? 400 : 620;
const LOD_MID = LITE ? 330 : 650;   // guarantees LOD0 hero trees everywhere within >200m even at cell corners, LOD1 at centre (850m)
const LOD_FAR = LITE ? 750 : 1800;  // ultra-lean LOD2 at overview (10.8km)

export function createTrees(data, height) {
  const { hi, mid, lo } = buildSpeciesGeometries();
  const material = getTreeMaterial();
  const nKinds = hi.length;
  const tall = hi.map((g) => { g.computeBoundingBox(); return g.boundingBox.max.y; }); // height of each kind at scale 1

  // Bucket trees by (species kind, spatial cell) for tight frustum culling & LOD switching
  const buckets = new Map();
  for (const t of data.trees) {
    const kind = (t[3] >= 0 && t[3] < nKinds) ? t[3] : 0;
    const cx = Math.floor(t[0] / CELL_SIZE);
    const cz = Math.floor(t[1] / CELL_SIZE);
    const key = `${kind}|${cx}|${cz}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(t);
  }

  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const records = [], white = new Set((data.whitewashed || []).map((i) => data.trees[i]));
  for (const [key, list] of buckets) {
    const parts = key.split('|');
    const kind = +parts[0];
    const cellX = (+parts[1] + 0.5) * CELL_SIZE;
    const cellZ = (+parts[2] + 0.5) * CELL_SIZE;

    const n = list.length;
    const hiMesh = new THREE.InstancedMesh(hi[kind], material, n);
    const midMesh = new THREE.InstancedMesh(mid[kind], material, n);
    const loMesh = new THREE.InstancedMesh(lo[kind], material, n);
    const ground = new Float32Array(n);
    const base = new Float32Array(n);
    const palette = SPECIES_TINTS[kind];

    for (let i = 0; i < n; i++) {
      const [x, z, s, , h] = list[i];
      const y = height(x, z);
      // Store X/Z relative to cell centre (Y stays exact world height so setRelief works identically!)
      dummy.position.set(x - cellX, y - 0.16, z - cellZ);
      dummy.rotation.set(
        (rnd() - 0.5) * 0.04, // subtle natural trunk lean (safe inside whitewash sleeve)
        rnd() * Math.PI * 2,
        (rnd() - 0.5) * 0.04,
      );
      // Keep horizontal base scale compatible with roads.js whitewash (s * 0.85)
      const sx = s * (0.82 + rnd() * 0.07);
      // height from the canopy map, kept within shapes the model can take
      const sy = THREE.MathUtils.clamp((h + 0.16) / tall[kind], s * 0.62, s * 2.2) * (0.96 + rnd() * 0.08);
      const sz = s * (0.82 + rnd() * 0.07);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      hiMesh.setMatrixAt(i, dummy.matrix);

      // Base species palette tint + subtle natural HSL jitter
      color.set(palette[Math.floor(rnd() * palette.length)]);
      color.offsetHSL((rnd() - 0.5) * 0.025, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06);
      if (white.has(list[i])) color.r += 2; // whitewashed: tree-geom.js takes it off again and paints the foot of the trunk
      hiMesh.setColorAt(i, color);

      ground[i] = y;
      base[i] = y - 0.16;
      records.push({ x, z, kind, i, mesh: hiMesh });
    }

    hiMesh.instanceMatrix.needsUpdate = true;
    hiMesh.instanceColor.needsUpdate = true;
    hiMesh.computeBoundingSphere();
    hiMesh.castShadow = true;
    hiMesh.receiveShadow = false;

    // Share instance matrices, colors & bounding sphere across LOD levels (zero extra memory & auto relief sync)
    for (const m of [midMesh, loMesh]) {
      m.instanceMatrix = hiMesh.instanceMatrix;
      m.instanceColor = hiMesh.instanceColor;
      m.boundingSphere = hiMesh.boundingSphere;
      m.receiveShadow = false;
    }
    midMesh.castShadow = true;
    loMesh.castShadow = false;

    relief.push({ mesh: hiMesh, base, ground });

    const lod = new THREE.LOD();
    lod.position.set(cellX, 0, cellZ);
    lod.addLevel(hiMesh, 0);
    lod.addLevel(midMesh, LOD_MID);
    lod.addLevel(loMesh, LOD_FAR);
    group.add(lod);
  }
  const near = createNearTrees(records, nKinds);
  group.add(near);
  group.userData.update = near.userData.update;
  return group;
}
