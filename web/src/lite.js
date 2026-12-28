// What only the light mode for phones does (device.js).
import * as THREE from 'three';
import { Mesher } from './mesher.js';

// One mesh for the whole village is drawn whole every time. Here it is cut into squares of `size` metres: what is out of
// sight is not drawn, and with `far` a square vanishes at that distance.
export function squares(mesher, material, { cast = false, receive = true, size = 450, far = 0 } = {}) {
  const cells = new Map(), group = new THREE.Group(), { P, C, N, G, U, n } = mesher;
  for (let t = 0; t < n; t += 3) {
    const k = Math.floor(P[t * 3] / size) * 4096 + Math.floor(P[t * 3 + 2] / size);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(t);
  }
  for (const list of cells.values()) {
    const m = new Mesher(!!U), a = list[0] * 3;
    m.reserve(list.length * 3);
    for (const t of list) {
      m.P.set(P.subarray(t * 3, t * 3 + 9), m.n * 3); m.C.set(C.subarray(t * 4, t * 4 + 12), m.n * 4); m.N.set(N.subarray(t * 4, t * 4 + 12), m.n * 4);
      m.G.set(G.subarray(t, t + 3), m.n);
      if (U) m.U.set(U.subarray(t * 2, t * 2 + 6), m.n * 2);
      m.n += 3;
    }
    const cx = (Math.floor(P[a] / size) + 0.5) * size, cz = (Math.floor(P[a + 2] / size) + 0.5) * size, y = P[a + 1], mesh = m.build(material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    if (!far) { group.add(mesh); continue; }
    const lod = new THREE.LOD();
    lod.position.set(cx, y, cz);
    mesh.position.set(-cx, -y, -cz);
    lod.addLevel(mesh, 0);
    lod.addLevel(new THREE.Object3D(), far);
    group.add(lod);
  }
  mesher.P = mesher.C = mesher.N = mesher.G = mesher.U = null;
  return group;
}

// Once the graphics card has a buffer, the copy in the page is dropped. Not for what is read or changed later: the
// ground, the trees.
export function dropCopies(root, except) {
  const drop = function () { this.array = null; };
  root.traverse((o) => {
    for (let q = o; q; q = q.parent) if (except.includes(q)) return;
    if (!o.geometry) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (o.isInstancedMesh && !o.boundingSphere) o.computeBoundingSphere();
    for (const a of [...Object.values(o.geometry.attributes), o.geometry.index, o.instanceMatrix, o.instanceColor]) if (a) (a.data || a).onUpload(drop);
  });
}
