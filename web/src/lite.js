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

const drop = function () { this.array = null; };
const buffers = (o) => [...Object.values(o.geometry.attributes), o.geometry.index, o.instanceMatrix, o.instanceColor].filter(Boolean);

// Hands a finished part of the village to the graphics card at once and drops the copy in the page, before the next part
// is built: everything together takes more memory than a phone gives. `keep`: the copy is needed later (trees).
export function sender(renderer) {
  const target = new THREE.WebGLRenderTarget(1, 1), camera = new THREE.PerspectiveCamera(), plain = new THREE.MeshBasicMaterial();
  return (root, keep = false) => {
    const scene = new THREE.Scene(), was = renderer.getRenderTarget(), shadows = renderer.shadowMap.enabled;
    root.traverse((o) => {
      if (!o.geometry?.attributes.position) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      if (o.isInstancedMesh && !o.boundingSphere) o.computeBoundingSphere();
      let p;
      if (o.isInstancedMesh) { p = new THREE.InstancedMesh(o.geometry, plain, 0); p.instanceMatrix = o.instanceMatrix; p.instanceColor = o.instanceColor; p.boundingSphere = o.boundingSphere; p.count = 1; } else p = new THREE.Mesh(o.geometry, plain);
      p.frustumCulled = false;
      scene.add(p);
      if (!keep) for (const a of buffers(o)) (a.data || a).onUpload(drop);
    });
    renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(was);
    renderer.shadowMap.enabled = shadows;
  };
}

export const breath = (ms = 40) => new Promise((r) => setTimeout(r, ms));
