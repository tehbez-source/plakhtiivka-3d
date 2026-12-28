// Procedural South-Bessarabian tree species geometry (LOD0 hero + LOD1 distant)
// and shared mipmapped foliage + bark atlas material.
import * as THREE from 'three';
import { NEAR } from './tree-near.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Procedural 512x512 combined atlas:
//   canvas y in [0..384)   -> UV v in [0.25..1.0] : layered leaf-cluster foliage
//   canvas y in [384..512) -> UV v in [0.0..0.25] : vertical furrowed tree bark
function buildTreeTextures() {
  const S = 512;
  const splitY = 384; // top 384px = foliage, bottom 128px = bark
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');

  const h = new Float32Array(S * S);

  // --- Foliage region (tileable across x=[0..S), y=[0..splitY)) ---
  ctx.fillStyle = '#aeb3a4';
  ctx.fillRect(0, 0, S, splitY);
  const rnd = mulberry32(9011);

  // Dark inner leaf-gap dabs first, then mid-tone leaves, then sunlit leaf tips (crisper finer leaves!)
  const layers = [
    { count: 2600, rMin: 4.5, rMax: 10.5, lMin: 106, lMax: 145, hVal: 0.25 },
    { count: 3800, rMin: 3.2, rMax: 8.2, lMin: 162, lMax: 205, hVal: 0.58 },
    { count: 3200, rMin: 2.2, rMax: 6.2, lMin: 212, lMax: 249, hVal: 0.88 },
  ];
  for (const layer of layers) {
    for (let i = 0; i < layer.count; i++) {
      const cx = rnd() * S;
      const cy = rnd() * splitY;
      const rx = layer.rMin + rnd() * (layer.rMax - layer.rMin);
      const ry = rx * (0.42 + rnd() * 0.28);
      const ang = rnd() * Math.PI * 2;
      const lum = Math.round(layer.lMin + rnd() * (layer.lMax - layer.lMin));
      const warm = Math.round((rnd() - 0.45) * 14);
      const r = Math.min(255, Math.max(0, lum + warm));
      const g = Math.min(255, Math.max(0, lum + 5));
      const b = Math.min(255, Math.max(0, lum - warm - 4));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      // Wrap across tile borders so foliage wraps seamlessly on spheres
      for (const ox of [-S, 0, S]) {
        const px = cx + ox;
        if (px < -20 || px > S + 20) continue;
        for (const oy of [-splitY, 0, splitY]) {
          const py = cy + oy;
          if (py < -20 || py > splitY + 20) continue;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  // Extract foliage height from luminance for bump/normal detail
  const fData = ctx.getImageData(0, 0, S, splitY).data;
  for (let y = 0; y < splitY; y++) {
    for (let x = 0; x < S; x++) {
      const idx = (y * S + x) * 4;
      h[y * S + x] = (fData[idx] * 0.3 + fData[idx + 1] * 0.55 + fData[idx + 2] * 0.15) / 255;
    }
  }

  // --- Bark region (canvas y in [splitY..S)) ---
  const bImg = ctx.createImageData(S, S - splitY);
  const bd = bImg.data;
  const bh = S - splitY;
  // Furrowed longitudinal bark ridges
  const colPhase = new Float32Array(S);
  for (let x = 0; x < S; x++) {
    const u = x / S * Math.PI * 2;
    colPhase[x] = Math.sin(u * 18) * 0.45 + Math.sin(u * 41 + 1.2) * 0.35 + Math.cos(u * 77 - 0.7) * 0.2;
  }
  for (let y = 0; y < bh; y++) {
    const vy = y / bh * Math.PI * 2;
    for (let x = 0; x < S; x++) {
      const u = x / S * Math.PI * 2;
      const ridge = colPhase[x] * 0.65
        + Math.sin(u * 29 + Math.sin(vy * 3) * 1.4) * 0.25
        + Math.sin(vy * 14 + u * 9) * 0.12;
      const v = Math.max(0.45, Math.min(1.0, 0.76 + ridge * 0.26));
      const idx = (y * S + x) * 4;
      bd[idx] = Math.round(v * 238);
      bd[idx + 1] = Math.round(v * 232);
      bd[idx + 2] = Math.round(v * 224);
      bd[idx + 3] = 255;
      h[(splitY + y) * S + x] = v;
    }
  }
  ctx.putImageData(bImg, 0, splitY);

  // Build normal map from heightfield (separately clamping inside foliage vs bark regions)
  const nc = document.createElement('canvas');
  nc.width = nc.height = S;
  const nctx = nc.getContext('2d');
  const nImg = nctx.createImageData(S, S);
  const nd = nImg.data;
  for (let y = 0; y < S; y++) {
    const isBark = y >= splitY;
    const yMin = isBark ? splitY : 0;
    const ySpan = isBark ? bh : splitY;
    const strength = isBark ? 2.8 : 2.1;
    const at = (xx, yy) => {
      const wx = ((xx % S) + S) % S;
      const wy = yMin + ((((yy - yMin) % ySpan) + ySpan) % ySpan);
      return h[wy * S + wx];
    };
    for (let x = 0; x < S; x++) {
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);
      const dx = (tr + 2 * r + br - tl - 2 * l - bl) * strength * 0.25;
      const dy = (bl + 2 * b + br - tl - 2 * t - tr) * strength * 0.25;
      let nx = -dx, ny = dy, nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const idx = (y * S + x) * 4;
      nd[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nd[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nd[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;
    }
  }
  nctx.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;

  const normalMap = new THREE.CanvasTexture(nc);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.anisotropy = 4;

  return { map, normalMap };
}

const cachedMat = {};
let textures = null;

// near: the variant for the detailed trees around the viewer; the ordinary one leaves that circle free
export function getTreeMaterial(near = false) {
  if (cachedMat[near]) return cachedMat[near];
  textures = textures || buildTreeTextures();
  const { map, normalMap } = textures;
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
  });
  // Keep trunk/branch bark naturally brown-grey while tinting foliage per instance.
  if (near) mat.defines = { NEAR_TREES: '' };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNearCam = NEAR.cam;
    shader.uniforms.uNearR = NEAR.radius;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLeaf;\nuniform vec3 uNearCam;\nuniform float uNearR;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        #if defined(USE_INSTANCING) && !defined(NEAR_TREES)
          vec4 foot = modelMatrix * vec4(instanceMatrix[3].xyz, 1.0);
          if (distance(foot.xz, uNearCam.xz) < uNearR) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        #endif`)
      .replace(
        '#include <color_vertex>',
        `vColor = color.rgb;
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= mix(mix(vec3(1.0), instanceColor.rgb, 0.14), instanceColor.rgb, aLeaf);
        #endif`,
      );
  };
  mat.userData.leaf = true;
  cachedMat[near] = mat;
  return mat;
}

// ------------------------------------------------------------------ Geometry builder helpers
// set while the detailed models are built: finer lobes, and a note of every lobe and tier for the leaves
let detail = 1;
let noted = null;

class TreeMeshBuilder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.uv = [];
    this.leaf = [];
  }

  pushVert(px, py, pz, nx, ny, nz, r, g, b, u, v, isLeaf) {
    this.pos.push(px, py, pz);
    this.nor.push(nx, ny, nz);
    this.col.push(r, g, b);
    this.uv.push(u, v);
    this.leaf.push(isLeaf);
  }

  // Tapered bark limb from a=[x,y,z] to b=[x,y,z]
  limb(a, b, r0, r1, segs, hex, shadeBot = 0.78, shadeTop = 1.0) {
    const col = new THREE.Color(hex);
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const kx = dx / len, ky = dy / len, kz = dz / len;
    const ref = Math.abs(ky) > 0.92 ? [1, 0, 0] : [0, 1, 0];
    let sx = ky * ref[2] - kz * ref[1];
    let sy = kz * ref[0] - kx * ref[2];
    let sz = kx * ref[1] - ky * ref[0];
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl; sy /= sl; sz /= sl;
    const tx = ky * sz - kz * sy, ty = kz * sx - kx * sz, tz = kx * sy - ky * sx;

    const ring = (c, rad) => {
      const out = [];
      for (let i = 0; i <= segs; i++) {
        const w = (i / segs) * Math.PI * 2;
        const cw = Math.cos(w), sw = Math.sin(w);
        const nx = sx * cw + tx * sw, ny = sy * cw + ty * sw, nz = sz * cw + tz * sw;
        out.push({ p: [c[0] + rad * nx, c[1] + rad * ny, c[2] + rad * nz], n: [nx, ny, nz], u: i / segs });
      }
      return out;
    };
    const lo = ring(a, r0), hi = ring(b, r1);
    const v0 = 0.02, v1 = 0.22;
    for (let i = 0; i < segs; i++) {
      const p0 = lo[i], p1 = lo[i + 1], q1 = hi[i + 1], q0 = hi[i];
      const c0r = col.r * shadeBot, c0g = col.g * shadeBot, c0b = col.b * shadeBot;
      const c1r = col.r * shadeTop, c1g = col.g * shadeTop, c1b = col.b * shadeTop;
      // CCW outward
      this.pushVert(...p0.p, ...p0.n, c0r, c0g, c0b, p0.u, v0, 0);
      this.pushVert(...q1.p, ...q1.n, c1r, c1g, c1b, q1.u, v1, 0);
      this.pushVert(...p1.p, ...p1.n, c0r, c0g, c0b, p1.u, v0, 0);

      this.pushVert(...p0.p, ...p0.n, c0r, c0g, c0b, p0.u, v0, 0);
      this.pushVert(...q0.p, ...q0.n, c1r, c1g, c1b, q0.u, v1, 0);
      this.pushVert(...q1.p, ...q1.n, c1r, c1g, c1b, q1.u, v1, 0);
    }
  }

  // Organic perturbed foliage cluster lobe with baked canopy AO & sunlit crown gradient.
  lobe(cx, cy, cz, rx, ry, rz, uSeg, vSeg, seed, crownMidY, crownH, opts = {}) {
    const {
      noiseAmp = 0.16,
      flatBot = 0.0,
      pointTop = 0.0,
      droop = 0.0,
      tintK = 1.0,
    } = opts;
    if (noted) {
      noted.push({ cx, cy, cz, rx, ry, rz, crownMidY, crownH, droop, tintK });
      uSeg *= detail; vSeg *= detail;
      rx *= 0.93; ry *= 0.93; rz *= 0.93;
    }
    const grid = [];
    for (let iv = 0; iv <= vSeg; iv++) {
      const phi = (iv / vSeg) * Math.PI; // 0=top pole, PI=bottom pole
      const sp = Math.sin(phi), cp = Math.cos(phi);
      const row = [];
      for (let iu = 0; iu <= uSeg; iu++) {
        const theta = (iu / uSeg) * Math.PI * 2;
        const ct = Math.cos(theta), st = Math.sin(theta);
        const dx = sp * ct, dy = cp, dz = sp * st;
        // Deterministic multi-frequency organic perturbation
        const n = 1.0
          + noiseAmp * Math.sin(dx * 3.4 + seed) * Math.cos(dz * 3.2 - seed * 0.7)
          + noiseAmp * 0.55 * Math.sin(dy * 4.5 + dx * 2.1 + seed * 1.3);
        let ly = dy;
        let radK = n;
        if (flatBot > 0 && ly < 0) ly *= (1.0 - flatBot * 0.45);
        if (pointTop > 0 && ly > 0) radK *= (1.0 - pointTop * ly * 0.55);
        let px = cx + dx * rx * radK;
        let py = cy + ly * ry * radK;
        let pz = cz + dz * rz * radK;
        if (droop > 0) {
          // Droop outer perimeter downward (for weeping willow fronds)
          const horiz = Math.hypot(dx, dz);
          py -= droop * horiz * horiz * (0.6 + 0.4 * (1 - ly));
        }
        // Soft blended outward normal (mix of local lobe normal and whole-crown normal for lush canopy shading)
        let nx = dx * 0.68 + (px * 0.18);
        let ny = dy * 0.72 + ((py - crownMidY) / Math.max(crownH, 1.0)) * 0.55;
        let nz = dz * 0.68 + (pz * 0.18);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        // Baked canopy AO: darker underside & crown core, warmer sunlit upper exterior
        const hNorm = Math.max(0, Math.min(1, (py - (crownMidY - crownH * 0.55)) / Math.max(crownH, 1.0)));
        const radOut = Math.min(1, Math.hypot(px, pz) / Math.max(rx * 1.35, 1.0));
        const ao = (0.56 + 0.34 * hNorm + 0.16 * Math.max(0, ny) + 0.08 * radOut) * tintK;
        // Subtle warm highlight on crown tops, cool shade underneath
        const r = Math.min(1.14, ao * (0.97 + 0.06 * hNorm));
        const g = Math.min(1.14, ao * (0.99 + 0.03 * hNorm));
        const b = Math.min(1.12, ao * (1.01 - 0.06 * hNorm));

        // UV mapped safely into foliage strip v in [0.28..0.97]
        const u = (iu / uSeg) * 2.3 + seed * 0.17;
        const v = 0.28 + (iv / vSeg) * 0.69;
        row.push({ p: [px, py, pz], n: [nx, ny, nz], c: [r, g, b], uv: [u, v] });
      }
      grid.push(row);
    }
    for (let iv = 0; iv < vSeg; iv++) {
      for (let iu = 0; iu < uSeg; iu++) {
        const a = grid[iv][iu], b = grid[iv][iu + 1];
        const c = grid[iv + 1][iu + 1], d = grid[iv + 1][iu];
        if (iv > 0) {
          this.pushVert(...a.p, ...a.n, ...a.c, ...a.uv, 1);
          this.pushVert(...b.p, ...b.n, ...b.c, ...b.uv, 1);
          this.pushVert(...c.p, ...c.n, ...c.c, ...c.uv, 1);
        }
        if (iv < vSeg - 1) {
          this.pushVert(...a.p, ...a.n, ...a.c, ...a.uv, 1);
          this.pushVert(...c.p, ...c.n, ...c.c, ...c.uv, 1);
          this.pushVert(...d.p, ...d.n, ...d.c, ...d.uv, 1);
        }
      }
    }
  }

  // Scalloped drooping conifer bough tier (for spruce / pine / thuja)
  coniferTier(yBot, yTop, rBot, rTop, lobes, seed, hTotal) {
    const segs = lobes * 2;
    if (noted) noted.push({ tier: true, yBot, yTop, rBot, rTop, seed, hTotal });
    const bot = [], top = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2 + seed;
      const isTip = (i % 2) === 0;
      const rScale = isTip ? (1.06 + 0.08 * Math.sin(i * 1.7 + seed)) : 0.74;
      const drop = isTip ? -0.22 * rBot : 0.06 * rBot;
      const ca = Math.cos(a), sa = Math.sin(a);
      const hNormBot = Math.max(0, Math.min(1, yBot / hTotal));
      const hNormTop = Math.max(0, Math.min(1, yTop / hTotal));
      const aoBot = isTip ? (0.72 + 0.26 * hNormBot) : (0.50 + 0.22 * hNormBot);
      const aoTop = 0.78 + 0.30 * hNormTop;
      bot.push({
        p: [ca * rBot * rScale, yBot + drop, sa * rBot * rScale],
        n: [ca * 0.85, 0.35, sa * 0.85],
        c: [aoBot * 0.96, aoBot, aoBot * 1.03],
        uv: [(i / segs) * 2.0, 0.94],
      });
      top.push({
        p: [ca * rTop, yTop, sa * rTop],
        n: [ca * 0.75, 0.65, sa * 0.75],
        c: [aoTop * 0.98, aoTop * 1.02, aoTop * 1.04],
        uv: [(i / segs) * 2.0, 0.32],
      });
    }
    for (let i = 0; i < segs; i++) {
      const p0 = bot[i], p1 = bot[i + 1], q1 = top[i + 1], q0 = top[i];
      this.pushVert(...p0.p, ...p0.n, ...p0.c, ...p0.uv, 1);
      this.pushVert(...q1.p, ...q1.n, ...q1.c, ...q1.uv, 1);
      this.pushVert(...p1.p, ...p1.n, ...p1.c, ...p1.uv, 1);
      if (rTop > 0.04) {
        this.pushVert(...p0.p, ...p0.n, ...p0.c, ...p0.uv, 1);
        this.pushVert(...q0.p, ...q0.n, ...q0.c, ...q0.uv, 1);
        this.pushVert(...q1.p, ...q1.n, ...q1.c, ...q1.uv, 1);
      }
      // Underside dark shadow cap so tier isn't hollow when walking underneath
      const cDark = [0.36, 0.42, 0.38];
      this.pushVert(0, yBot + 0.15, 0, 0, -1, 0, ...cDark, 0.5, 0.5, 1);
      this.pushVert(...p0.p, 0, -0.8, 0, ...cDark, ...p0.uv, 1);
      this.pushVert(...p1.p, 0, -0.8, 0, ...cDark, ...p1.uv, 1);
    }
  }

  toGeometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.leaf, 1));
    geo.computeBoundingSphere();
    return geo;
  }
}

// ------------------------------------------------------------------ 7 Bessarabian species
// All base trunk radii strictly < roads.js whitewash sleeve ([0.34, 0.29, 0.29, 0.22] ?? 0.25)

function buildWalnut(lod) {
  const b = new TreeMeshBuilder();
  const segs = lod === 0 ? 6 : 4;
  b.limb([0, 0, 0], [0.08, 2.35, -0.05], 0.28, 0.21, segs, '#6d6258');
  if (lod === 0) {
    // Stout spreading boughs visible under the broad walnut dome
    b.limb([0.06, 2.15, -0.04], [1.45, 4.1, 0.75], 0.14, 0.07, 4, '#665b50');
    b.limb([0.06, 2.20, -0.04], [-1.5, 4.2, 0.55], 0.14, 0.07, 4, '#665b50');
    b.limb([0.06, 2.10, -0.04], [0.15, 4.3, -1.45], 0.13, 0.07, 4, '#665b50');
    b.limb([0.08, 2.30, -0.05], [-0.25, 4.9, 0.15], 0.14, 0.08, 4, '#665b50');

    // Billowing multi-lobed broad walnut dome (~7.8m tall, ~6.8m wide)
    b.lobe(0.0, 5.7, 0.0, 2.35, 1.95, 2.25, 7, 4, 1.1, 5.0, 4.6, { flatBot: 0.35, tintK: 1.06 });
    b.lobe(1.75, 4.55, 0.95, 1.85, 1.48, 1.75, 6, 4, 2.4, 5.0, 4.6, { flatBot: 0.45, tintK: 1.0 });
    b.lobe(-1.8, 4.65, 0.75, 1.9, 1.52, 1.7, 6, 4, 3.7, 5.0, 4.6, { flatBot: 0.45, tintK: 0.97 });
    b.lobe(0.25, 4.75, -1.75, 1.85, 1.5, 1.75, 6, 4, 4.9, 5.0, 4.6, { flatBot: 0.45, tintK: 1.02 });
    b.lobe(-1.15, 4.4, -1.35, 1.55, 1.3, 1.5, 5, 3, 6.2, 5.0, 4.6, { flatBot: 0.4, tintK: 0.93 });
    b.lobe(1.35, 4.35, -1.15, 1.55, 1.32, 1.45, 5, 3, 7.5, 5.0, 4.6, { flatBot: 0.4, tintK: 0.96 });
    b.lobe(-0.2, 4.2, 1.7, 1.65, 1.35, 1.55, 5, 3, 8.8, 5.0, 4.6, { flatBot: 0.5, tintK: 0.95 });
  } else if (lod === 1) {
    b.lobe(0, 5.4, 0, 2.65, 2.1, 2.55, 5, 3, 1.1, 5.0, 4.5, { flatBot: 0.4, tintK: 1.04 });
    b.lobe(1.55, 4.45, 0.8, 1.8, 1.45, 1.7, 4, 3, 2.4, 5.0, 4.5, { flatBot: 0.4, tintK: 0.97 });
    b.lobe(-1.5, 4.5, -0.7, 1.8, 1.45, 1.7, 4, 3, 3.7, 5.0, 4.5, { flatBot: 0.4, tintK: 0.95 });
  } else {
    b.lobe(0, 5.2, 0, 3.2, 2.35, 3.1, 4, 3, 1.1, 5.0, 4.5, { flatBot: 0.4 });
  }
  return b.toGeometry();
}

function buildPoplar(lod) {
  const b = new TreeMeshBuilder();
  const segs = lod === 0 ? 5 : 4;
  b.limb([0, 0, 0], [0, 4.8, 0], 0.23, 0.13, segs, '#766e64');
  if (lod === 0) {
    b.limb([0, 4.6, 0], [0, 9.2, 0], 0.13, 0.05, 4, '#766e64');
    // Tall iconic Lombardy poplar flame/columnar silhouette (y=2.2..13.6)
    b.lobe(0.0, 4.2, 0.0, 1.28, 2.15, 1.25, 6, 4, 1.5, 7.4, 10.5, { noiseAmp: 0.18, tintK: 0.90 });
    b.lobe(0.18, 6.4, -0.14, 1.36, 2.35, 1.32, 6, 4, 2.8, 7.4, 10.5, { noiseAmp: 0.19, tintK: 0.98 });
    b.lobe(-0.15, 8.6, 0.12, 1.22, 2.25, 1.18, 6, 4, 4.1, 7.4, 10.5, { noiseAmp: 0.17, pointTop: 0.25, tintK: 1.04 });
    b.lobe(0.08, 10.7, -0.05, 0.95, 1.95, 0.92, 5, 3, 5.4, 7.4, 10.5, { noiseAmp: 0.15, pointTop: 0.45, tintK: 1.08 });
    b.lobe(0.0, 12.3, 0.0, 0.56, 1.45, 0.55, 5, 3, 6.7, 7.4, 10.5, { noiseAmp: 0.12, pointTop: 0.72, tintK: 1.10 });
  } else if (lod === 1) {
    b.lobe(0, 5.6, 0, 1.38, 3.2, 1.34, 5, 3, 1.5, 7.5, 10.5, { tintK: 0.96 });
    b.lobe(0, 10.1, 0, 1.08, 3.5, 1.05, 5, 3, 4.1, 7.5, 10.5, { pointTop: 0.65, tintK: 1.06 });
  } else {
    b.lobe(0, 7.8, 0, 1.38, 5.6, 1.35, 4, 3, 1.5, 7.5, 10.5, { pointTop: 0.55 });
  }
  return b.toGeometry();
}

function buildConifer(lod) {
  const b = new TreeMeshBuilder();
  const segs = lod === 0 ? 5 : 4;
  b.limb([0, 0, 0], [0, 6.2, 0], 0.21, 0.05, segs, '#5a4334');
  if (lod === 0) {
    // 5 bushier, softer, overlapping spruce/thuja tiers (less sharp traffic-cone look)
    b.coniferTier(1.35, 3.65, 2.35, 0.92, 7, 0.2, 8.2);
    b.coniferTier(2.65, 4.95, 2.02, 0.78, 7, 0.75, 8.2);
    b.coniferTier(3.95, 6.15, 1.65, 0.60, 6, 1.3, 8.2);
    b.coniferTier(5.15, 7.25, 1.24, 0.40, 6, 1.85, 8.2);
    b.coniferTier(6.25, 8.25, 0.80, 0.04, 5, 2.4, 8.2);
    // Soft leafy spruce crown tip
    b.lobe(0, 7.85, 0, 0.42, 0.75, 0.42, 5, 3, 2.9, 5.2, 6.5, { pointTop: 0.6, tintK: 1.04 });
  } else if (lod === 1) {
    b.coniferTier(1.4, 4.2, 2.3, 0.75, 5, 0.2, 8.2);
    b.coniferTier(3.3, 6.2, 1.75, 0.45, 5, 0.8, 8.2);
    b.coniferTier(5.2, 8.2, 1.15, 0.03, 5, 1.4, 8.2);
  } else {
    b.coniferTier(1.4, 8.2, 2.25, 0.03, 4, 0.2, 8.2);
  }
  return b.toGeometry();
}

function buildFruit(lod) {
  const b = new TreeMeshBuilder();
  const segs = lod === 0 ? 5 : 4;
  // Low crooked orchard trunk splitting into 3 open limbs
  b.limb([0, 0, 0], [0.12, 1.45, 0.05], 0.16, 0.12, segs, '#584438');
  if (lod === 0) {
    b.limb([0.11, 1.35, 0.04], [1.05, 2.65, 0.55], 0.08, 0.04, 4, '#564336');
    b.limb([0.11, 1.38, 0.04], [-0.95, 2.75, 0.45], 0.08, 0.04, 4, '#564336');
    b.limb([0.11, 1.32, 0.04], [-0.05, 2.7, -1.0], 0.08, 0.04, 4, '#564336');
    // Airy rounded-umbrella orchard crown (apricot/cherry/plum/apple)
    b.lobe(0.05, 3.65, 0.0, 1.45, 1.12, 1.4, 6, 4, 2.1, 3.2, 2.8, { flatBot: 0.3, tintK: 1.06 });
    b.lobe(1.18, 3.05, 0.62, 1.18, 0.92, 1.12, 5, 3, 3.4, 3.2, 2.8, { flatBot: 0.35, tintK: 1.0 });
    b.lobe(-1.12, 3.12, 0.55, 1.2, 0.95, 1.1, 5, 3, 4.7, 3.2, 2.8, { flatBot: 0.35, tintK: 0.96 });
    b.lobe(-0.12, 3.1, -1.15, 1.18, 0.92, 1.15, 5, 3, 6.0, 3.2, 2.8, { flatBot: 0.35, tintK: 1.01 });
    b.lobe(0.15, 2.85, 1.05, 0.98, 0.82, 0.95, 5, 3, 7.3, 3.2, 2.8, { flatBot: 0.4, tintK: 0.94 });
  } else if (lod === 1) {
    b.lobe(0.05, 3.35, 0, 1.85, 1.35, 1.8, 5, 3, 2.1, 3.2, 2.8, { flatBot: 0.35, tintK: 1.03 });
    b.lobe(1.0, 2.95, 0.55, 1.15, 0.92, 1.1, 4, 3, 3.4, 3.2, 2.8, { flatBot: 0.35, tintK: 0.96 });
  } else {
    b.lobe(0.05, 3.2, 0, 2.05, 1.45, 2.0, 4, 3, 2.1, 3.2, 2.8, { flatBot: 0.35 });
  }
  return b.toGeometry();
}

function buildAcacia(lod) {
  const b = new TreeMeshBuilder();
  const segs = lod === 0 ? 6 : 4;
  // Tall gracefully curving dark fissured locust trunk + high open V-forked boughs
  b.limb([0, 0, 0], [-0.15, 2.8, 0.12], 0.20, 0.14, segs, '#524941');
  if (lod === 0) {
    b.limb([-0.14, 2.65, 0.11], [1.45, 5.2, 0.65], 0.10, 0.05, 4, '#4e453d');
    b.limb([-0.14, 2.70, 0.11], [-1.55, 5.5, -0.55], 0.10, 0.05, 4, '#4e453d');
    b.limb([-0.14, 2.72, 0.11], [0.25, 5.8, -1.25], 0.09, 0.05, 4, '#4e453d');
    b.limb([-0.14, 2.75, 0.11], [-0.45, 5.0, 1.35], 0.09, 0.05, 4, '#4e453d');

    // Fuller, organically merged, airy spreading acacia umbrella canopy
    b.lobe(0.1, 6.75, -0.15, 2.25, 1.38, 2.1, 6, 3, 0.7, 5.7, 4.0, { flatBot: 0.42, noiseAmp: 0.20, tintK: 1.08 });
    b.lobe(1.75, 5.65, 0.80, 1.90, 1.22, 1.75, 6, 3, 2.0, 5.7, 4.0, { flatBot: 0.45, noiseAmp: 0.20, tintK: 1.02 });
    b.lobe(-1.75, 5.90, -0.60, 1.98, 1.26, 1.80, 6, 3, 3.3, 5.7, 4.0, { flatBot: 0.45, noiseAmp: 0.20, tintK: 1.04 });
    b.lobe(0.30, 6.10, -1.55, 1.80, 1.18, 1.65, 5, 3, 4.6, 5.7, 4.0, { flatBot: 0.45, noiseAmp: 0.18, tintK: 0.99 });
    b.lobe(-0.50, 5.35, 1.55, 1.75, 1.15, 1.65, 5, 3, 5.9, 5.7, 4.0, { flatBot: 0.45, noiseAmp: 0.18, tintK: 0.94 });
    b.lobe(1.10, 4.95, -0.95, 1.48, 1.05, 1.40, 5, 3, 7.2, 5.7, 4.0, { flatBot: 0.42, noiseAmp: 0.18, tintK: 0.91 });
  } else if (lod === 1) {
    b.lobe(0.1, 6.3, 0, 2.55, 1.5, 2.4, 5, 3, 0.7, 5.7, 4.0, { flatBot: 0.45, tintK: 1.04 });
    b.lobe(-1.55, 5.6, 0.7, 1.75, 1.15, 1.65, 4, 3, 2.0, 5.7, 4.0, { flatBot: 0.45, tintK: 0.97 });
    b.lobe(1.5, 5.45, -0.7, 1.7, 1.1, 1.6, 4, 3, 3.3, 5.7, 4.0, { flatBot: 0.45, tintK: 0.95 });
  } else {
    b.lobe(0, 6.0, 0, 3.05, 1.75, 2.9, 4, 3, 0.7, 5.7, 4.0, { flatBot: 0.45 });
  }
  return b.toGeometry();
}

function buildWillow(lod) {
  const b = new TreeMeshBuilder();
  const segs = lod === 0 ? 6 : 4;
  // Slightly leaning thick willow trunk + overarching boughs
  b.limb([0, 0, 0], [0.35, 2.45, 0.15], 0.21, 0.16, segs, '#6c6457');
  if (lod === 0) {
    b.limb([0.33, 2.35, 0.14], [1.85, 4.5, 0.8], 0.11, 0.06, 4, '#675f52');
    b.limb([0.33, 2.35, 0.14], [-1.55, 4.6, 0.9], 0.11, 0.06, 4, '#675f52');
    b.limb([0.33, 2.35, 0.14], [0.25, 4.8, -1.6], 0.11, 0.06, 4, '#675f52');

    // Upper arched fountain dome
    b.lobe(0.25, 5.85, 0.1, 2.6, 1.75, 2.55, 6, 4, 1.8, 4.2, 5.4, { droop: 0.45, tintK: 1.07 });
    // 7 hanging weeping curtain-fronds cascading around the perimeter
    const nCurtains = 7;
    for (let i = 0; i < nCurtains; i++) {
      const a = (i / nCurtains) * Math.PI * 2 + 0.3;
      const rad = 2.15 + (i % 2) * 0.44;
      const fx = 0.25 + Math.cos(a) * rad;
      const fz = 0.1 + Math.sin(a) * rad;
      const fh = 2.0 + (i % 3) * 0.28;
      const fy = 3.50 - (i % 2) * 0.28;
      b.lobe(fx, fy, fz, 1.02, fh, 0.98, 5, 4, 3.1 + i * 1.1, 4.2, 5.4, {
        noiseAmp: 0.16,
        droop: 0.62,
        tintK: 0.94 + (i % 3) * 0.05,
      });
    }
  } else if (lod === 1) {
    b.lobe(0.2, 5.1, 0.1, 2.95, 2.25, 2.85, 5, 3, 1.8, 4.2, 5.4, { droop: 0.72, tintK: 1.04 });
    b.lobe(0.2, 3.3, 0.1, 2.6, 1.75, 2.55, 5, 3, 3.2, 4.2, 5.4, { droop: 0.5, tintK: 0.94 });
  } else {
    b.lobe(0.2, 4.3, 0.1, 3.3, 2.85, 3.2, 4, 3, 1.8, 4.2, 5.4, { droop: 0.65 });
  }
  return b.toGeometry();
}

function buildRussianOlive(lod) {
  const b = new TreeMeshBuilder();
  const segs = lod === 0 ? 5 : 4;
  // Gnarled leaning dark steppe trunk
  b.limb([0, 0, 0], [-0.28, 1.75, 0.18], 0.19, 0.13, segs, '#4d4139');
  if (lod === 0) {
    b.limb([-0.26, 1.65, 0.17], [0.95, 3.15, 0.65], 0.09, 0.05, 4, '#4a3e36');
    b.limb([-0.26, 1.68, 0.17], [-1.25, 3.35, -0.45], 0.09, 0.05, 4, '#4a3e36');
    b.limb([-0.26, 1.62, 0.17], [0.15, 3.25, -1.05], 0.08, 0.04, 4, '#4a3e36');

    // Windswept asymmetric silvery-sage crown
    b.lobe(-0.15, 4.25, 0.05, 1.65, 1.25, 1.55, 6, 3, 2.7, 3.7, 3.2, { noiseAmp: 0.22, flatBot: 0.35, tintK: 1.05 });
    b.lobe(1.25, 3.55, 0.72, 1.32, 1.02, 1.25, 5, 3, 4.0, 3.7, 3.2, { noiseAmp: 0.22, flatBot: 0.35, tintK: 0.98 });
    b.lobe(-1.45, 3.75, -0.42, 1.4, 1.1, 1.3, 5, 3, 5.3, 3.7, 3.2, { noiseAmp: 0.22, flatBot: 0.35, tintK: 1.01 });
    b.lobe(0.25, 3.5, -1.2, 1.28, 0.98, 1.2, 5, 3, 6.6, 3.7, 3.2, { noiseAmp: 0.20, flatBot: 0.4, tintK: 0.94 });
    b.lobe(-0.5, 3.15, 1.15, 1.12, 0.88, 1.08, 5, 3, 7.9, 3.7, 3.2, { noiseAmp: 0.20, flatBot: 0.4, tintK: 0.92 });
  } else if (lod === 1) {
    b.lobe(-0.1, 3.85, 0.05, 2.05, 1.45, 1.95, 5, 3, 2.7, 3.7, 3.2, { flatBot: 0.35, tintK: 1.02 });
    b.lobe(1.15, 3.4, 0.65, 1.25, 1.0, 1.2, 4, 3, 4.0, 3.7, 3.2, { flatBot: 0.35, tintK: 0.96 });
  } else {
    b.lobe(-0.1, 3.7, 0.05, 2.35, 1.65, 2.25, 4, 3, 2.7, 3.7, 3.2, { flatBot: 0.35 });
  }
  return b.toGeometry();
}

// Silver birch: white trunk with dark marks, thin hanging twigs (photos of the church, 2008 and 2018).
function buildBirch(lod) {
  const b = new TreeMeshBuilder(), segs = lod === 0 ? 6 : 4;
  b.limb([0, 0, 0], [0.05, 0.55, 0], 0.17, 0.145, segs, '#6b655c');
  b.limb([0.05, 0.5, 0], [0.16, 4.6, 0.08], 0.145, 0.085, segs, '#efece4');
  b.limb([0.16, 4.5, 0.08], [0.1, 8.6, 0], 0.085, 0.02, 4, '#dedad0');
  if (lod === 0) {
    for (let i = 0; i < 9; i++) { const y = 0.9 + i * 0.43, x = 0.05 + (y - 0.5) * 0.027; b.limb([x, y, 0.01], [x, y + 0.05 + (i % 3) * 0.02, 0.01], 0.146 - i * 0.0058, 0.145 - i * 0.0058, segs, i % 2 ? '#3a3733' : '#8d877d'); }
    for (const [x, y, z, h] of [[1.0, 5.4, 0.5, 3.0], [-0.9, 5.7, 0.4, 3.2], [0.2, 6.0, -1.0, 3.6], [-0.3, 6.6, 0.8, 4.2]]) b.limb([0.13, h, 0.05], [x, y, z], 0.05, 0.02, 4, '#cfcabf');
    b.lobe(0.1, 7.5, 0, 0.95, 1.65, 0.9, 6, 4, 1.4, 5.5, 4.2, { noiseAmp: 0.24, pointTop: 0.45, tintK: 1.08 });
    b.lobe(0.1, 5.9, 0, 1.25, 1.5, 1.2, 6, 4, 2.7, 5.5, 4.2, { noiseAmp: 0.24, tintK: 1.0 });
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + 0.4, r = 1.12 + (i % 2) * 0.24;
      b.lobe(0.1 + Math.cos(a) * r, 4.55 + (i % 3) * 0.55, Math.sin(a) * r, 0.58, 1.45, 0.56, 5, 4, 3.4 + i, 5.5, 4.2, { noiseAmp: 0.2, droop: 0.5, tintK: 0.94 + (i % 3) * 0.05 });
    }
  } else if (lod === 1) {
    b.lobe(0.1, 7.0, 0, 1.15, 2.1, 1.1, 5, 3, 1.4, 5.5, 4.2, { pointTop: 0.45, tintK: 1.06 });
    b.lobe(0.1, 4.8, 0, 1.65, 1.7, 1.6, 5, 3, 2.7, 5.5, 4.2, { droop: 0.4, tintK: 0.96 });
  } else {
    b.lobe(0.1, 5.7, 0, 1.6, 3.2, 1.55, 4, 3, 1.4, 5.5, 4.2, { pointTop: 0.35 });
  }
  return b.toGeometry();
}

const BUILDERS = [
    buildWalnut,       // 0: walnut / mature broadleaf
    buildPoplar,       // 1: Lombardy poplar
    buildConifer,      // 2: spruce / thuja conifer
    buildFruit,        // 3: apricot / cherry / plum / apple orchard tree
    buildAcacia,       // 4: black locust / white acacia
    buildWillow,       // 5: weeping willow
    buildRussianOlive, // 6: Russian olive / mulberry
    buildBirch,        // 7: silver birch
];

// Clusters of leaves over the lobes, boughs of needles round the tiers of conifers.
function leafCards(notes) {
  const pos = [], nor = [], col = [], uv = [];
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lobes = notes.filter((n) => !n.tier);
  const card = (c, a, b, n, shade, u0, v0) => { // centre, half axes, normal, lightness, picture
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [s, t] = q[k];
      pos.push(c[0] + a[0] * s + b[0] * t, c[1] + a[1] * s + b[1] * t, c[2] + a[2] * s + b[2] * t);
      nor.push(...n);
      col.push(shade, shade, shade);
      uv.push(u0 + (s + 1) * 0.25, v0 + (t + 1) * 0.25);
    }
  };
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const unit = (p) => { const l = Math.hypot(...p) || 1; return p.map((x) => x / l); };
  for (const o of lobes) {
    if (o.rx < 0.5) continue;
    const n = Math.round(9 + 7.5 * (o.rx * o.ry + o.ry * o.rz + o.rx * o.rz));
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), w = i * 2.39996 + o.cx * 3;
      const d = [Math.cos(w) * r, y, Math.sin(w) * r];
      const p = [o.cx + d[0] * o.rx * 0.97, o.cy + d[1] * o.ry * 0.97 - o.droop * r * r * (0.6 + 0.4 * (1 - y)), o.cz + d[2] * o.rz * 0.97];
      // not in the inside of the crown
      if (lobes.some((q) => q !== o && ((p[0] - q.cx) / q.rx) ** 2 + ((p[1] - q.cy) / q.ry) ** 2 + ((p[2] - q.cz) / q.rz) ** 2 < 0.62)) continue;
      const size = 0.46 + 0.22 * rnd();
      const tilt = unit([d[0] + (rnd() - 0.5) * 1.1, d[1] + (rnd() - 0.5) * 1.1, d[2] + (rnd() - 0.5) * 1.1]);
      const a = unit(cross(tilt, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5])), b = cross(tilt, a);
      const nn = unit([d[0] * 0.68 + p[0] * 0.18, d[1] * 0.72 + (p[1] - o.crownMidY) / Math.max(o.crownH, 1) * 0.55, d[2] * 0.68 + p[2] * 0.18]);
      const h = Math.max(0, Math.min(1, (p[1] - (o.crownMidY - o.crownH * 0.55)) / Math.max(o.crownH, 1)));
      card(p, a.map((x) => x * size), b.map((x) => x * size), nn, (0.62 + 0.4 * h + 0.14 * Math.max(0, nn[1])) * (0.88 + 0.24 * rnd()), rnd() < 0.5 ? 0 : 0.5, 0.5);
    }
  }
  for (const o of notes.filter((n) => n.tier)) {
    for (const [f, k] of [[0.2, 15], [0.6, 12]]) for (let i = 0; i < k; i++) {
      const w = (i + rnd() * 0.5) * 2 * Math.PI / k + o.seed + f, R = o.rBot + (o.rTop - o.rBot) * f, y = o.yBot + (o.yTop - o.yBot) * f;
      const c = Math.cos(w), s = Math.sin(w), len = R * (0.5 + 0.12 * rnd()), out = R * 0.62, dip = -0.32 - 0.2 * rnd();
      const b = [c * len, dip * len, s * len], a = [-s * len * 0.62, (rnd() - 0.5) * 0.3 * len, c * len * 0.62];
      const h = y / o.hTotal;
      card([c * out, y + 0.12 + 0.05 * R, s * out], a, b, unit([c * 0.8, 0.5, s * 0.8]), (0.62 + 0.42 * h) * (0.86 + 0.28 * rnd()), rnd() < 0.5 ? 0 : 0.5, 0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

export function buildNearGeometries() {
  const body = [], cards = [];
  detail = 2;
  for (const build of BUILDERS) {
    noted = [];
    body.push(build(0));
    cards.push(leafCards(noted));
  }
  noted = null;
  detail = 1;
  return { body, cards };
}

export function buildSpeciesGeometries() {
  const builders = BUILDERS;
  return {
    hi: builders.map((fn) => fn(0)),
    mid: builders.map((fn) => fn(1)),
    lo: builders.map((fn) => fn(2)),
  };
}

// Natural South-Bessarabian late-spring / summer foliage palettes per species
export const SPECIES_TINTS = [
  ['#4b7333', '#567e39', '#41672d', '#5f843d', '#4f7631', '#5a7c38'], // 0 walnut / broadleaf (rich deep warm green)
  ['#4e7a3a', '#598541', '#456f34', '#618b47'],                       // 1 poplar (cool shimmering olive-green)
  ['#2d563c', '#356247', '#274d35', '#3b6a52'],                       // 2 conifer (deep spruce / blue-spruce)
  ['#6a9542', '#78a14a', '#5f893b', '#83a851', '#739845'],            // 3 fruit (bright warm orchard green)
  ['#6d9442', '#7ba04c', '#60883b', '#84a652', '#739846'],            // 4 acacia (lacy sunlit steppe yellow-green)
  ['#78994d', '#86a458', '#6d8f47', '#8ea860'],                       // 5 willow (silvery-chartreuse cascade)
  ['#7b9575', '#87a181', '#708a6b', '#8ea486'],                       // 6 Russian olive (distinctive silvery sage!)
  ['#7d9c4a', '#8aa856', '#728f42', '#95b060'],                       // 7 birch (light, yellowish)
];
