// Ground surface: the height grid, the river channel and the dam shaped on it, and the relief-map colouring.
import * as THREE from 'three';
import { LITE, LEVEL } from './device.js';

const SUB = LITE ? 5 : 10; // cells along the river are split this many times, enough to shape the channel

// Spatial hash of items, each registered around a set of points.
function bins(size) {
  const map = new Map();
  return {
    add(x0, z0, x1, z1, item) {
      for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++)
        for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) {
          const k = i * 4096 + j;
          if (!map.has(k)) map.set(k, []);
          map.get(k).push(item);
        }
    },
    at: (x, z) => map.get(Math.floor(x / size) * 4096 + Math.floor(z / size)),
  };
}

function segmentDistance(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

export function createTerrain(data) {
  const t = data.terrain, ch = data.channel;
  const bytes = Uint8Array.from(atob(t.h), (c) => c.charCodeAt(0));
  const H = new Int16Array(bytes.buffer);
  const h = (i, j) => H[j * t.nx + i] / 10;

  // the terrain model alone; matches the triangulation of the mesh, so draped things do not sink into it
  const base = (x, z) => {
    const fx = Math.min(Math.max((x - t.x0) / t.step, 0), t.nx - 1.001);
    const fz = Math.min(Math.max((z - t.z0) / t.step, 0), t.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return u + v <= 1
      ? h(i, j) + (h(i + 1, j) - h(i, j)) * u + (h(i, j + 1) - h(i, j)) * v
      : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - u) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - v);
  };

  // The river: every stretch of its line knows the height of the water, the width of the channel between the tops
  // of its banks and the run of a bank (short for the concrete walls of the spillway).
  const river = bins(40), solid = bins(40);
  for (const st of data.streams) for (let i = 0; i < st.p.length - 1; i++) {
    const a = st.p[i], b = st.p[i + 1], m = ch.top + 12;
    const seg = st.y
      ? { a, b, ya: st.y[i], yb: st.y[i + 1], wa: st.ws[i], wb: st.ws[i + 1], ra: st.r[i], rb: st.r[i + 1] }
      : { a, b, wa: ch.top * 2, wb: ch.top * 2, ra: ch.top - ch.bed, rb: ch.top - ch.bed }; // scene without a water profile
    river.add(Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, seg);
  }
  // road embankments are left uncut: the water passes under them in pipes
  for (const c of data.crossings) solid.add(c[0] - 20, c[1] - 20, c[0] + 20, c[1] + 20, c);

  const riverDistance = (x, z) => {
    let d = 1e9;
    for (const s of river.at(x, z) || []) d = Math.min(d, segmentDistance(x, z, s.a, s.b));
    return d;
  };

  // the channel cut into ground of height h
  const channel = (x, z, h) => {
    let d = 1e9, near = null, at = 0;
    for (const s of river.at(x, z) || []) {
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / l2));
      const q = Math.hypot(x - s.a[0] - dx * t, z - s.a[1] - dz * t);
      if (q < d) { d = q; near = s; at = t; }
    }
    if (!near) return h;
    const top = (near.wa + (near.wb - near.wa) * at) / 2;
    if (d >= top) return h;
    for (const [cx, cz, dx, dz, hw] of solid.at(x, z) || []) {
      const rx = x - cx, rz = z - cz;
      if (Math.abs(rx * dx + rz * dz) < 16 && Math.abs(rz * dx - rx * dz) < hw + 1.2) return h;
    }
    const run = Math.min(near.ra + (near.rb - near.ra) * at, top - 0.6);
    const k = Math.min(1, (top - d) / run), slope = k * k * (3 - 2 * k);
    const bed = near.ya === undefined ? h - ch.depth : near.ya + (near.yb - near.ya) * at - (ch.water ?? 0.35);
    return h - Math.max(0, h - bed) * slope;
  };

  // The dam of the reservoir: an embankment with a flat crest, gentler on the side of the water.
  const dam = ch.dam;
  const damBox = dam && dam.line.reduce((q, [x, z]) => [Math.min(q[0], x), Math.min(q[1], z), Math.max(q[2], x), Math.max(q[3], z)], [1e9, 1e9, -1e9, -1e9]);
  const damDistance = (x, z) => {
    if (!dam || x < damBox[0] - 45 || x > damBox[2] + 45 || z < damBox[1] - 45 || z > damBox[3] + 45) return null;
    let d = 1e9, wet = false;
    for (let i = 0; i < dam.line.length - 1; i++) {
      const a = dam.line[i], b = dam.line[i + 1], q = segmentDistance(x, z, a, b);
      if (q < d) { d = q; wet = ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) * dam.side > 0; }
    }
    return { d, wet };
  };
  const damHeight = (x, z) => {
    const q = damDistance(x, z);
    return q ? dam.crest - Math.max(0, q.d - dam.half) / (q.wet ? dam.wet : dam.dry) : -1e9;
  };

  const height = (x, z) => channel(x, z, Math.max(base(x, z), damHeight(x, z)));
  const fineHere = (x, z) => {
    if (riverDistance(x, z) < ch.top + 11) return true;
    const q = damDistance(x, z);
    return !!q && q.d < 34;
  };

  let lo = 1e9, hi = -1e9;
  for (let k = 0; k < H.length; k++) { lo = Math.min(lo, H[k] / 10); hi = Math.max(hi, H[k] / 10); }
  const uniforms = {
    uRelief: { value: 0 }, uBase: { value: data.origin.base }, uScale: { value: 1 },
    uLow: { value: 0 }, uHigh: { value: 100 },
  };
  const reliefShader = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vRel;\nvarying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRel = vec4(position.y, normal);\nvXZ = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vRel;
        varying vec2 vXZ;
        float gHash(vec2 i) { uvec2 q = uvec2(ivec2(i)) * uvec2(1597334677u, 3812015801u); return float(((q.x ^ q.y) * 1597334677u) >> 8u) / 16777216.0; }
        float gNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y); }
        uniform float uRelief, uBase, uScale, uLow, uHigh;
        vec3 hypso(float t) {
          vec3 c = mix(vec3(0.015, 0.11, 0.06), vec3(0.11, 0.3, 0.07), clamp(t * 4.0, 0.0, 1.0));
          c = mix(c, vec3(0.62, 0.55, 0.16), clamp(t * 4.0 - 1.0, 0.0, 1.0));
          c = mix(c, vec3(0.45, 0.19, 0.045), clamp(t * 4.0 - 2.0, 0.0, 1.0));
          return mix(c, vec3(0.62, 0.47, 0.36), clamp(t * 4.0 - 3.0, 0.0, 1.0));
        }
        float contour(float e, float step, float width) {
          float c = e / step;
          return 1.0 - smoothstep(width - 0.5, width + 0.5, abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 1e-5));
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        if (uRelief > 0.5) {
          float e = uBase + vRel.x;
          vec3 n = normalize(vec3(vRel.y * 9.0 * uScale, vRel.z, vRel.w * 9.0 * uScale));
          float shade = clamp(dot(n, normalize(vec3(-0.6, 0.65, -0.45))), 0.0, 1.0);
          vec3 c = hypso(clamp((e - uLow) / (uHigh - uLow), 0.0, 1.0)) * (0.4 + 0.95 * shade);
          c = mix(c, vec3(0.02), 0.35 * contour(e, 2.0, 0.6));
          c = mix(c, vec3(0.01), 0.65 * contour(e, 10.0, 1.1));
          diffuseColor.rgb = c;
        } else {
          // the picture of the ground has pixels of over a metre: close up it gets grass, soil and clods of its own
          float px = fwidth(vXZ.x) + fwidth(vXZ.y);
          float far = clamp(1.0 - px * 0.45, 0.0, 1.0), near = clamp(1.0 - px * 5.0, 0.0, 1.0);
          vec3 c = diffuseColor.rgb;
          float green = smoothstep(0.0, 0.09, c.g - max(c.r, c.b));
          c *= 1.0 + far * (0.34 * (gNoise(vXZ * 0.9) - 0.5) + 0.26 * (gNoise(vXZ * 2.7 + 5.0) - 0.5));
          vec2 q = vXZ * mat2(0.8, 0.6, -0.6, 0.8);
          float blades = gNoise(vec2(vXZ.x * 21.0, vXZ.y * 6.0)) * 0.5 + gNoise(vec2(q.x * 7.0, q.y * 23.0)) * 0.5;
          float clods = gNoise(vXZ * 11.0) * 0.6 + gNoise(vXZ * 27.0) * 0.4;
          c *= 1.0 + near * mix(0.55 * (clods - 0.5), 1.0 * (blades - 0.5), green);
          c = mix(c, c * vec3(1.35, 1.12, 0.62), 0.35 * green * far * smoothstep(0.55, 0.8, gNoise(vXZ * 1.7 + 31.0)));
          diffuseColor.rgb = c;
        }`);
  };

  const group = new THREE.Group();
  const cw = t.chunkW / t.step, chn = t.chunkH / t.step;
  const loader = new THREE.TextureLoader(), pictures = [];
  const fine = t.step / SUB;
  for (const tex of data.textures) {
    const i0 = tex.i * cw, j0 = tex.j * chn;
    const pos = [], uv = [], idx = [], seen = new Map();
    // a vertex of the fine lattice; coarse corners are the multiples of SUB
    const vertex = (a, b) => {
      const key = b * (cw * SUB + 1) + a;
      let n = seen.get(key);
      if (n === undefined) {
        const x = t.x0 + i0 * t.step + a * fine, z = t.z0 + j0 * t.step + b * fine;
        n = pos.length / 3;
        pos.push(x, height(x, z), z);
        uv.push(a / (cw * SUB), 1 - b / (chn * SUB));
        seen.set(key, n);
      }
      return n;
    };
    for (let j = 0; j < chn; j++) for (let i = 0; i < cw; i++) {
      const x = t.x0 + (i0 + i + 0.5) * t.step, z = t.z0 + (j0 + j + 0.5) * t.step;
      const n = fineHere(x, z) ? SUB : 1, s = SUB / n;
      for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) {
        const a = i * SUB + p * s, b = j * SUB + q * s;
        const v00 = vertex(a, b), v10 = vertex(a + s, b), v01 = vertex(a, b + s), v11 = vertex(a + s, b + s);
        idx.push(v00, v01, v10, v10, v01, v11);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const map = LITE ? new THREE.DataTexture(new Uint8Array([134, 142, 92, 255]), 1, 1) : loader.load(tex.data);
    map.needsUpdate = LITE;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = LITE ? 4 : 8;
    const material = new THREE.MeshLambertMaterial({ map });
    material.onBeforeCompile = reliefShader;
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    group.add(mesh);
    if (LITE) pictures.push([material, tex]);
  }
  // On a phone the pictures are unpacked one by one and made smaller: eight at once at full size take 160 MB.
  const ready = (async () => {
    for (const [material, tex] of pictures) try {
      const img = new Image();
      img.src = tex.data;
      await img.decode();
      const c = document.createElement('canvas'), k = LEVEL > 1 ? 0.4 : 0.6;
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, c.width, c.height);
      img.src = '';
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      map.onUpdate = () => { c.width = c.height = 1; }; // the graphics card has it now
      material.map.dispose();
      material.map = map;
    } catch (e) { console.warn('ground picture', e); }
  })();

  const setMode = (on, scale) => { uniforms.uRelief.value = on ? 1 : 0; uniforms.uScale.value = scale; };
  // colour ramp limits, heights in the local frame
  const setRange = (a, b) => { uniforms.uLow.value = data.origin.base + a; uniforms.uHigh.value = data.origin.base + b; };
  return { group, height, base, setMode, setRange, ready };
}
