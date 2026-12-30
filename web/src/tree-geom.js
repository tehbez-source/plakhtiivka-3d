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
    shadowSide: THREE.DoubleSide, // the crowns are open below: their far sides alone throw hollow rings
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
          vec3 tone = instanceColor.rgb;
          float wash = step(1.5, tone.r);
          tone.r -= 2.0 * wash;
          vColor.rgb *= mix(mix(vec3(1.0), tone, 0.14), tone, step(0.5, aLeaf));
          vWash = wash > 0.5 && aLeaf < 0.5 ? position.y * length(instanceMatrix[1].xyz) - 0.16 : 99.0;
        #endif
        vEver = aLeaf;
        vCrown = position * 1.7;`,
      )
      .replace('#include <common>', '#include <common>\nvarying float vEver, vWash;\nvarying vec3 vCrown;');
    // in winter the leaves are gone: what remains of a crown from afar is a grey haze of twigs
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEver, vWash;\nvarying vec3 vCrown;')
      .replace('#include <color_fragment>', `#include <color_fragment>
          // lime wash: brushed on by hand, thin at the upper edge, the bark shows through
          float lime = 1.0 - smoothstep(0.96, 1.08, vWash + 0.09 * sin(vCrown.x * 41.0 + vCrown.z * 33.0) + 0.05 * sin(vCrown.x * 97.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.77, 0.73) * (0.72 + 0.9 * dot(diffuseColor.rgb, vec3(0.33))), lime * 0.93);
        if (vEver > 0.95 && uSnow > 0.3) {
          #ifdef NEAR_TREES
            discard; // the boughs stand open, cards of twigs are in tree-near.js
          #endif
          float twigs = 0.5 + 0.28 * sin(vMapUv.x * 61.0 + 5.0 * sin(vMapUv.y * 13.0)) + 0.28 * sin(vMapUv.x * 37.0 - vMapUv.y * 71.0 + 3.0 * sin(vMapUv.x * 9.0));
          float blur = clamp((fwidth(vMapUv.x) + fwidth(vMapUv.y)) * 14.0, 0.0, 1.0);
          float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
          if (mix(twigs, grain, blur) < 0.5) discard;
          diffuseColor.rgb = vec3(0.115, 0.098, 0.085) * (0.8 + 0.5 * twigs);
        }`);
  };
  mat.userData.leaf = true;
  mat.userData.snow = '(vEver > 0.5 && vEver < 0.95 ? 0.5 : 1.0)'; // needles let part of the snow fall
  cachedMat[near] = mat;
  return mat;
}

// ------------------------------------------------------------------ Geometry builder helpers
// set while the detailed models are built: finer lobes, and a note of every lobe and tier for the leaves
const EVER = 0.9; // aLeaf of what stays green in winter, 1 for leaves that fall, 0 for wood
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
      this.pushVert(...p0.p, ...p0.n, ...p0.c, ...p0.uv, EVER);
      this.pushVert(...q1.p, ...q1.n, ...q1.c, ...q1.uv, EVER);
      this.pushVert(...p1.p, ...p1.n, ...p1.c, ...p1.uv, EVER);
      if (rTop > 0.04) {
        this.pushVert(...p0.p, ...p0.n, ...p0.c, ...p0.uv, EVER);
        this.pushVert(...q0.p, ...q0.n, ...q0.c, ...q0.uv, EVER);
        this.pushVert(...q1.p, ...q1.n, ...q1.c, ...q1.uv, EVER);
      }
      // Underside dark shadow cap so tier isn't hollow when walking underneath
      const cDark = [0.36, 0.42, 0.38];
      this.pushVert(0, yBot + 0.15, 0, 0, -1, 0, ...cDark, 0.5, 0.5, EVER);
      this.pushVert(...p0.p, 0, -0.8, 0, ...cDark, ...p0.uv, EVER);
      this.pushVert(...p1.p, 0, -0.8, 0, ...cDark, ...p1.uv, EVER);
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

// ------------------------------------------------------------------ species of the village
// Shapes after photos of the village: walnuts and apricots fork low and carry round crowns from about two metres up,
// with gaps where the sky shows between the boughs. Metres at scale 1; R must agree with CROWN in scripts/trees.py.
//   H height, R crown radius, base bottom of the crown, fork where the trunk divides, r trunk radius (thinner than the
//   whitewash of roads.js), prof radius of the crown from its bottom to its top, lump how uneven it is, core dark inside
const SPEC = {
  walnut: { H: 7.4, R: 3.1, base: 1.75, fork: 1.7, r: 0.215, limbs: 4, bark: '#8b857a', prof: [0.5, 0.86, 1, 0.98, 0.84, 0.55, 0.16], lump: 0.15, clumps: 27, core: 0.42 },
  poplar: { H: 13.6, R: 1.35, base: 1.3, fork: 1.5, r: 0.23, limbs: 5, bark: '#7d776c', prof: [0.45, 0.8, 0.98, 1, 0.92, 0.72, 0.42, 0.08], lump: 0.13, clumps: 30, core: 0.68, upright: true },
  fruit: { H: 4.3, R: 2.05, base: 1.05, fork: 0.85, r: 0.15, limbs: 4, bark: '#5d4b40', prof: [0.5, 0.88, 1, 0.94, 0.72, 0.4, 0.1], lump: 0.17, clumps: 19, core: 0.4 },
  acacia: { H: 9.2, R: 2.9, base: 3.0, fork: 2.5, r: 0.2, limbs: 5, bark: '#574e46', prof: [0.32, 0.62, 0.86, 1, 0.96, 0.7, 0.24], lump: 0.24, clumps: 22, core: 0.24, lean: 0.25 },
  willow: { H: 7.4, R: 3.1, base: 0.7, fork: 1.9, r: 0.22, limbs: 5, bark: '#6c6457', prof: [0.82, 0.95, 1, 0.98, 0.86, 0.6, 0.2], lump: 0.14, clumps: 28, core: 0.45, droop: 0.9 },
  olive: { H: 5.2, R: 2.3, base: 1.1, fork: 1.0, r: 0.18, limbs: 4, bark: '#4d4139', prof: [0.48, 0.84, 1, 0.92, 0.72, 0.42, 0.12], lump: 0.22, clumps: 20, core: 0.36, lean: 0.35 },
  shrub: { H: 2.5, R: 1.5, base: 0.1, fork: 0.05, r: 0.05, limbs: 6, bark: '#6a5a4a', prof: [0.7, 0.95, 1, 0.9, 0.68, 0.3], lump: 0.2, clumps: 14, core: 0.66 },
};

// radius of the crown at t = 0 (bottom) .. 1 (top)
const along = (prof, t) => { const q = Math.min(0.9999, Math.max(0, t)) * (prof.length - 1), i = Math.floor(q), f = q - i, w = f * f * (3 - 2 * f); return prof[i] * (1 - w) + prof[i + 1] * w; };

function grow(name, lod) {
  const o = SPEC[name], b = new TreeMeshBuilder(), deep = o.H - o.base, midY = o.base + deep * 0.5, near = !!noted;
  let seed = 7 + name.length * 31 + o.clumps;
  const rnd = mulberry32(seed), lean = o.lean || 0;
  const axis = (y) => { const t = Math.max(0, (y - 1.3) / (o.H - 1.3)); return [lean * t * o.R * 0.5, lean * t * -o.R * 0.25]; };

  // ---- wood: the trunk stands straight as far as the whitewash goes, then divides
  const segs = near ? 7 : lod === 0 ? 5 : 3, crotch = [axis(o.fork)[0], o.fork, axis(o.fork)[1]], tips = [];
  if (name !== 'shrub') b.limb([0, -0.1, 0], crotch, o.r, o.r * 0.78, segs, o.bark);
  if (lod < 2) for (let i = 0; i < (lod ? 3 : o.limbs); i++) {
    const w = i * 2.4 + rnd() * 0.7, top = o.upright ? 0.35 + 0.5 * i / o.limbs : 0.5 + 0.28 * rnd(), ty = o.base + deep * top;
    const rad = o.R * along(o.prof, top) * (o.upright ? 0.45 : 0.62), end = [axis(ty)[0] + Math.cos(w) * rad, ty, axis(ty)[1] + Math.sin(w) * rad];
    const bend = [crotch[0] + (end[0] - crotch[0]) * 0.55, crotch[1] + (end[1] - crotch[1]) * 0.42, crotch[2] + (end[2] - crotch[2]) * 0.55], r = o.r * (name === 'shrub' ? 0.8 : 0.56);
    if (!near) { b.limb(crotch, end, r, r * 0.4, 3, o.bark); continue; }
    b.limb([crotch[0], crotch[1] - o.r * 0.4, crotch[2]], bend, r, r * 0.72, 5, o.bark);
    b.limb(bend, end, r * 0.72, r * 0.34, 4, o.bark);
    // boughs and twigs off each limb
    for (let k = 0; k < 4; k++) {
      const f = 0.12 + k * 0.24, from = bend.map((v, n) => v + (end[n] - v) * f), a = w + (k % 2 ? 1 : -1) * (0.6 + rnd() * 0.7), h = Math.min(0.93, (from[1] - o.base) / deep + 0.1 + rnd() * 0.3), y = o.base + deep * h;
      const R = o.R * along(o.prof, h) * 0.82, to = [axis(y)[0] + Math.cos(a) * R, y - (o.droop || 0) * 0.5, axis(y)[1] + Math.sin(a) * R];
      b.limb(from, to, r * 0.36, r * 0.12, 3, o.bark);
      tips.push(to);
      for (let j = 0; j < 2; j++) {
        const g = 0.45 + j * 0.3, p = from.map((v, n) => v + (to[n] - v) * g), l = o.R * 0.34;
        b.limb(p, [p[0] + (rnd() - 0.5) * 2 * l, p[1] + (0.25 + rnd() * 0.6) * l * (o.droop ? -1 : 1), p[2] + (rnd() - 0.5) * 2 * l], r * 0.15, r * 0.05, 3, o.bark);
      }
    }
  }
  // the leading shoot
  if (lod === 0 && name !== 'shrub') b.limb(crotch, [axis(o.H * 0.86)[0], o.H * 0.86, axis(o.H * 0.86)[1]], o.r * 0.62, o.r * 0.12, near ? 5 : 3, o.bark);

  // ---- foliage
  if (near) {
    // clumps of leaves over the crown; the gaps between them stay open
    for (let i = 0; i < o.clumps; i++) {
      const t = (i + 0.5) / o.clumps, h = 0.06 + 0.9 * (o.upright ? t : Math.pow(t, 0.85)), w = i * 2.39996, y = o.base + deep * h, q = along(o.prof, h), rc = o.R * (o.upright ? 0.42 : 0.3) * (0.74 + 0.46 * rnd());
      const R = Math.max(0, o.R * q * (0.98 + o.lump * (rnd() - 0.5) * 2) - rc * 0.8), [ax, az] = axis(y);
      noted.push({ cx: ax + Math.cos(w) * R, cy: Math.min(y, o.H - rc * 0.6), cz: az + Math.sin(w) * R, rx: rc, ry: rc * (o.droop ? 1.5 : o.upright ? 1.7 : 0.8), rz: rc, crownMidY: midY, crownH: deep, droop: (o.droop || 0) * 0.4, tintK: 1, open: name === 'acacia' ? 0.8 : 1 });
    }
    mass(b, o, axis, 8, 6, o.core, 0.62, 0.05);
  } else if (lod === 0) mass(b, o, axis, 11, 8, 1, 1, o.lump);
  else if (lod === 1) mass(b, o, axis, 7, 5, 1, 1, o.lump * 0.8);
  else mass(b, o, axis, 5, 3, 1.04, 0.95, 0);
  return b.toGeometry();
}

// The crown as one uneven body: hollows between the boughs are darker, the top is lighter.
function mass(b, o, axis, nu, nv, size, light, lump) {
  const deep = (o.H - o.base) * (size < 0.9 ? 0.8 : 1), y0 = o.base + (o.H - o.base - deep) * 0.55, ph = o.clumps;
  const at = (iu, iv) => {
    const t = 0.5 - 0.5 * Math.cos(iv / nv * Math.PI), a = (iu % nu) / nu * 2 * Math.PI + iv * 0.35, ends = iv === 0 || iv === nv;
    const n = Math.sin(a * 3 + ph + t * 5) * 0.5 + Math.sin(a * 5 - ph * 1.7 + t * 9) * 0.35 + Math.sin(t * 13 + ph + a) * 0.35;
    const R = ends ? 0 : o.R * size * along(o.prof, t) * (1 + lump * n), y = y0 + deep * (t + (ends ? 0 : lump * 0.16 * Math.sin(a * 4 + ph))) - (o.droop || 0) * 0.3 * (R / o.R) ** 2, [ax, az] = axis(y);
    return { p: [ax + Math.cos(a) * R, y, az + Math.sin(a) * R], t, n: lump ? n : 0, u: iu / nu * 2.3 + ph * 0.17, v: 0.28 + iv / nv * 0.69 };
  };
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], less = (p, q) => p.map((x, k) => x - q[k]);
  const vert = (iu, iv) => {
    const q = at(iu, iv), [ax, az] = axis(q.p[1]), out = [q.p[0] - ax, (q.t - 0.42) * o.R * 1.7, q.p[2] - az], l = Math.hypot(...out) || 1;
    let n = out.map((x) => x / l);
    if (iv > 0 && iv < nv) { // half the true surface, half a smooth ball: lumps catch the light softly
      const f = cross(less(at(iu, iv + 1).p, at(iu, iv - 1).p), less(at(iu + 1, iv).p, at(iu + nu - 1, iv).p)), m = Math.hypot(...f) || 1;
      n = n.map((x, k) => x * 0.5 + f[k] / m * 0.5);
      const e = Math.hypot(...n) || 1; n = n.map((x) => x / e);
    }
    const c = (0.58 + 0.42 * q.t + 0.13 * q.n) * light;
    return [...q.p, ...n, c * (0.97 + 0.05 * q.t), c * (0.99 + 0.03 * q.t), c * (1.01 - 0.06 * q.t), q.u, q.v, 1];
  };
  for (let iv = 0; iv < nv; iv++) for (let iu = 0; iu < nu; iu++) {
    const p = vert(iu, iv), q = vert(iu + 1, iv), r = vert(iu + 1, iv + 1), s = vert(iu, iv + 1);
    if (iv > 0) { b.pushVert(...p); b.pushVert(...r); b.pushVert(...q); }
    if (iv < nv - 1) { b.pushVert(...p); b.pushVert(...s); b.pushVert(...r); }
  }
}

function buildConifer(lod) {
  const b = new TreeMeshBuilder();
  const segs = lod === 0 ? 5 : 4;
  b.limb([0, 0, 0], [0, 6.2, 0], 0.21, 0.05, segs, '#5a4334');
  if (lod === 0) {
    // 5 bushier, softer, overlapping spruce/thuja tiers (less sharp traffic-cone look)
    b.coniferTier(0.55, 2.4, 1.72, 0.95, 7, 0.2, 8.2);
    b.coniferTier(1.6, 3.6, 1.56, 0.80, 7, 0.75, 8.2);
    b.coniferTier(2.75, 4.7, 1.34, 0.66, 7, 1.3, 8.2);
    b.coniferTier(3.9, 5.8, 1.1, 0.5, 6, 1.85, 8.2);
    b.coniferTier(5.0, 6.9, 0.84, 0.33, 6, 2.4, 8.2);
    b.coniferTier(6.15, 8.25, 0.56, 0.04, 5, 2.9, 8.2);
  } else if (lod === 1) {
    b.coniferTier(0.6, 3.6, 1.7, 0.7, 5, 0.2, 8.2);
    b.coniferTier(2.7, 5.9, 1.3, 0.4, 5, 0.8, 8.2);
    b.coniferTier(4.9, 8.2, 0.85, 0.03, 5, 1.4, 8.2);
  } else {
    b.coniferTier(0.6, 8.2, 1.68, 0.03, 4, 0.2, 8.2);
  }
  return b.toGeometry();
}

// Thuja of the cemetery and of the church: a dense flame that starts at the ground.
function buildThuja(lod) {
  const b = new TreeMeshBuilder(), o = { H: 5.0, R: 0.95, base: 0.12, clumps: 9, prof: [0.72, 0.98, 1, 0.9, 0.7, 0.42, 0.08] };
  b.limb([0, 0, 0], [0, 0.8, 0], 0.1, 0.09, 4, '#5f5043');
  const from = b.leaf.length;
  if (noted) for (let i = 0; i < 26; i++) { // sprays that stand up along the body
    const t = (i + 0.5) / 26, y = o.base + 0.25 + (o.H - 0.7) * t, w = i * 2.39996, R = o.R * along(o.prof, t) * 0.8;
    noted.push({ cx: Math.cos(w) * R, cy: y, cz: Math.sin(w) * R, rx: 0.26, ry: 0.55, rz: 0.26, crownMidY: 2.5, crownH: 5, droop: 0, tintK: 1, spray: true });
  }
  const [u, v] = [[10, 8], [7, 5], [5, 3]][lod];
  mass(b, o, () => [0, 0], u, v, 0.96, 1, lod === 2 ? 0 : 0.07);
  for (let i = from; i < b.leaf.length; i++) b.leaf[i] = EVER;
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
  (lod) => grow('walnut', lod),   // 0: walnut / mature broadleaf
  (lod) => grow('poplar', lod),   // 1: Lombardy poplar
  buildConifer,                   // 2: spruce
  (lod) => grow('fruit', lod),    // 3: apricot / cherry / plum / apple
  (lod) => grow('acacia', lod),   // 4: black locust
  (lod) => grow('willow', lod),   // 5: weeping willow
  (lod) => grow('olive', lod),    // 6: Russian olive / mulberry
  buildBirch,                     // 7: silver birch
  (lod) => grow('shrub', lod),    // 8: lilac, elder, young shoots
  buildThuja,                     // 9: thuja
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
    if (o.spray) {
      const w = Math.atan2(o.cz, o.cx), len = o.ry;
      for (let i = 0; i < 2; i++) { const a = w + 0.5 * Math.PI + (rnd() - 0.5) * 1.2; card([o.cx, o.cy + i * 0.16, o.cz], [Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4], [Math.cos(w) * 0.12, len, Math.sin(w) * 0.12], unit([Math.cos(w), 0.45, Math.sin(w)]), 0.66 + 0.3 * o.cy / 5 + 0.16 * rnd(), rnd() < 0.5 ? 0 : 0.5, 0); }
      continue;
    }
    if (o.rx < 0.3) continue;
    const n = Math.round((o.open || 1) * (8 + 9 * (o.rx * o.ry + o.ry * o.rz + o.rx * o.rz)));
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), w = i * 2.39996 + o.cx * 3;
      const d = [Math.cos(w) * r, y, Math.sin(w) * r];
      const p = [o.cx + d[0] * o.rx * 0.97, o.cy + d[1] * o.ry * 0.97 - o.droop * r * r * (0.6 + 0.4 * (1 - y)), o.cz + d[2] * o.rz * 0.97];
      // not in the inside of the crown
      if (lobes.some((q) => q !== o && ((p[0] - q.cx) / q.rx) ** 2 + ((p[1] - q.cy) / q.ry) ** 2 + ((p[2] - q.cz) / q.rz) ** 2 < 0.45)) continue;
      const size = Math.min(0.46, 0.3 + o.rx * 0.22) + 0.18 * rnd();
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
  ['#5f8240', '#6b8d48', '#567a3b', '#64873f', '#7b9575'],          // 6 mulberry, now and then a silvery Russian olive
  ['#7d9c4a', '#8aa856', '#728f42', '#95b060'],                       // 7 birch (light, yellowish)
  ['#5f8640', '#6d9348', '#55793a', '#7a9a55', '#64804a'],            // 8 shrubs
  ['#3f6a3e', '#4a7746', '#375f3a', '#547f4a'],                       // 9 thuja
];
