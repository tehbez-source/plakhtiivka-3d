// Vegetable gardens: draped procedural crop-bed surfaces + spatial-LOD 3D instanced crops & boundaries.
import * as THREE from 'three';
import { Floats, relief, softened } from './mesher.js';
import { layFlat } from './lay.js';
import { vineMaterial, vineShade, vineRow } from './vine.js';
import { LITE, LEVEL } from './device.js';

const CROP_CELL = LITE ? 220 : 260;
const CROP_NEAR = LITE ? 0 : 235; // full detail up to here, a few leaves per plant beyond
const CROP_HIDE_NEAR = LITE ? 200 : 560; // guaranteed visible within 100m+ even at cell corners; culled at centre/overview
const CROP_HIDE_TALL = LITE ? 290 : 740; // taller crops (vineyards, maize, sunflowers)

// ------------------------------------------------------------------ Procedural draped plot shader
const PLOT_SHADER_COMMON = /* glsl */`
  float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float gNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x),
               mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

const PLOT_SHADER_PAINT = /* glsl */`
  {
    float u = vPlot.x;        // metres along rows
    float v = vPlot.y;        // metres across rows
    int kind = int(vPlot.z + 0.5);
    float sd = vPlot.w;       // per-bed seed 0..1
    float texel = fwidth(u) + fwidth(v);
    float fine = clamp(1.0 - texel * 5.0, 0.0, 1.0);
    float mid = clamp(1.0 - texel * 1.1, 0.0, 1.0);

    float clod = (gNoise(vec2(u, v) * 6.5 + sd * 17.0) - 0.5) * fine;
    float patchN = (gNoise(vec2(u, v) * 0.45 + sd * 31.0) - 0.5);

    // Rich Bessarabian chernozem dark earth base
    vec3 soilDark = vec3(0.115, 0.088, 0.062) * (1.0 + patchN * 0.22 + clod * 0.30);
    vec3 soilMed  = vec3(0.165, 0.128, 0.088) * (1.0 + patchN * 0.20 + clod * 0.26);
    vec3 c = soilMed;

    if (kind == 0) {
      // Bare worked black-earth soil (чорнозем) with crisp ploughed furrows every 0.68m
      float phase = v * (6.283185 / 0.68) + sd * 6.0;
      float ridge = sin(phase);
      float lit = cos(phase); // sunlit vs shadowed furrow slope
      c = mix(soilDark, soilMed * 1.18, 0.5 + 0.42 * ridge * mid);
      c *= 1.0 + 0.14 * lit * mid;
    } else if (kind == 1) {
      // Potatoes: 0.78m hilled soil ridges topped with bushy green foliage strips
      float phase = v * (6.283185 / 0.78) + sd * 5.0;
      float hill = 0.5 + 0.5 * sin(phase);
      float leaf = smoothstep(0.42, 0.78, hill + (gNoise(vec2(u * 2.4, v * 2.4)) - 0.5) * 0.35 * fine);
      vec3 potGreen = vec3(0.14, 0.28, 0.075) * (1.0 + (gNoise(vec2(u, v) * 3.5) - 0.5) * 0.25);
      c = mix(soilDark * (0.88 + 0.24 * hill * mid), potGreen, leaf * (0.55 + 0.38 * mid));
    } else if (kind == 2) {
      // Vineyard: 2.15m alleys of worked soil & short mown grass under 3D trellis rows
      float fv = fract(v / 2.15 + 0.5);
      float underRow = 1.0 - smoothstep(0.08, 0.24, abs(fv - 0.5));
      vec3 grass = vec3(0.24, 0.34, 0.12) * (1.0 + patchN * 0.25 + clod * 0.22);
      c = mix(grass, soilDark * 0.85, mix(0.25, 0.85, underRow * mid));
    } else if (kind == 3) {
      // Maize / corn: 0.85m soil rows with lush warm-green stalk bases
      float phase = v * (6.283185 / 0.85) + sd * 4.0;
      float row = smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(phase));
      vec3 cornG = vec3(0.18, 0.33, 0.085) * (1.0 + patchN * 0.22);
      c = mix(soilMed * 0.92, cornG, row * (0.52 + 0.36 * mid));
    } else if (kind == 4) {
      // Sunflowers: 0.88m dark earth rows with broad deep-green leaf cover
      float phase = v * (6.283185 / 0.88) + sd * 3.0;
      float row = smoothstep(0.20, 0.78, 0.5 + 0.5 * sin(phase));
      vec3 sunG = vec3(0.15, 0.28, 0.072) * (1.0 + patchN * 0.20);
      c = mix(soilDark * 1.05, sunG, row * (0.55 + 0.32 * mid));
    } else if (kind == 5) {
      // Tomatoes on stakes: 0.92m dark mulched beds with pale earth walkways
      float fv = fract(v / 0.92);
      float bed = 1.0 - smoothstep(0.24, 0.42, abs(fv - 0.5));
      vec3 tomG = vec3(0.13, 0.25, 0.068) * (1.0 + clod * 0.24);
      vec3 pathCol = vec3(0.28, 0.22, 0.15) * (1.0 + clod * 0.20);
      c = mix(pathCol, mix(soilDark, tomG, 0.55), bed * (0.65 + 0.30 * mid));
    } else if (kind == 6) {
      // Cabbage: 0.80m rows of distinct blue-green leafy rosettes on dark soil
      vec2 cell = vec2(u / 0.62, v / 0.80);
      vec2 f = fract(cell) - 0.5;
      float dist = length(f);
      float head = 1.0 - smoothstep(0.18, 0.36, dist);
      vec3 cabCol = vec3(0.16, 0.36, 0.18) * (0.92 + 0.18 * gHash(floor(cell)));
      c = mix(soilDark * 1.08, cabCol, head * (0.45 + 0.50 * mid));
    } else if (kind == 7) {
      // Onions / garlic / carrots: crisp fine 0.38m bright-green rows on warm tilled soil
      float phase = v * (6.283185 / 0.38) + sd * 9.0;
      float strip = smoothstep(0.32, 0.72, 0.5 + 0.5 * sin(phase));
      vec3 onionG = vec3(0.20, 0.40, 0.11) * (1.0 + clod * 0.22);
      c = mix(soilMed * 1.04, onionG, strip * (0.42 + 0.48 * mid));
    } else if (kind == 10) {
      // Concrete yard walkway with expansion joints and whitewashed curb edges
      float hw = vPlot.w; // half-width stored in w for paths!
      float edge = hw - abs(v);
      vec3 conc = vec3(0.56, 0.54, 0.50) * (1.0 + clod * 0.16 + patchN * 0.12);
      float joint = 1.0 - smoothstep(0.0, 0.035, abs(fract(u / 1.5) - 0.5));
      conc *= 1.0 - 0.22 * joint * fine;
      // Whitewashed concrete border strips along path sides
      float curb = smoothstep(0.14, 0.04, edge);
      c = mix(conc, vec3(0.84, 0.83, 0.79), curb * 0.85);
    } else if (kind == 11) {
      // Compacted earth path / garden boundary balk with soft ragged grass verge
      float hw = vPlot.w;
      float edge = hw - abs(v);
      float rag = gNoise(vec2(u * 0.9, v * 1.8)) * 0.22;
      if (edge < rag) discard;
      vec3 earth = vec3(0.40, 0.33, 0.23) * (1.0 + clod * 0.25 + patchN * 0.20);
      vec3 grass = vec3(0.22, 0.32, 0.11);
      c = mix(grass, earth, smoothstep(0.05, 0.28, edge));
    } else if (kind == 13) {
      // front garden: dug black soil, raked
      float hw = vPlot.w, edge = hw - abs(v), rag = gNoise(vec2(u * 1.7, v * 2.2)) * 0.16;
      if (edge < rag) discard;
      c = soilDark * (1.05 + 0.18 * sin(v * 21.0 + 2.0 * gNoise(vec2(u, v) * 2.0)) * fine + 0.5 * clod);
    } else if (kind == 14 || kind == 16) {
      if (kind == 16) { if (sd < 0.15 + 0.7 * gNoise(vec2(u, v) * 2.3)) discard; sd = 0.4; }
      // concrete of a yard, poured in fields of about 3 by 2 metres; every field a little different, worn and cracked
      vec2 field = floor(vec2(u / 3.0, v / 2.0)), f = fract(vec2(u / 3.0, v / 2.0));
      float tone = gHash(field + sd * 91.0), gap = min(min(f.x, 1.0 - f.x) * 3.0, min(f.y, 1.0 - f.y) * 2.0);
      float stain = gNoise(vec2(u, v) * 0.55 + sd * 40.0), speck = gNoise(vec2(u, v) * 19.0);
      c = vec3(0.42, 0.403, 0.362) * (0.88 + 0.16 * tone + 0.24 * (stain - 0.5) + 0.14 * (speck - 0.5) * fine);
      float crack = abs(gNoise(vec2(u, v) * 0.9 + sd * 7.0) - 0.5) + 0.02 * gNoise(vec2(u, v) * 9.0);
      c *= 1.0 - 0.38 * (1.0 - smoothstep(0.004, 0.016, crack)) * fine * step(0.45, tone);
      c = mix(c, vec3(0.2, 0.2, 0.13), (1.0 - smoothstep(0.012, 0.045, gap)) * 0.75 * mid);
      c = mix(c, vec3(0.36, 0.31, 0.22), smoothstep(0.62, 0.85, gNoise(vec2(u, v) * 0.33 + sd * 23.0)) * 0.5);
    } else if (kind == 15 || kind == 17) {
      if (kind == 17) { if (sd < 0.1 + 0.85 * gNoise(vec2(u, v) * 1.9)) discard; sd = 0.4; }
      // trodden earth with fine gravel and tufts of grass
      float grit = gNoise(vec2(u, v) * 23.0), worn = gNoise(vec2(u, v) * 0.5 + sd * 31.0);
      c = vec3(0.43, 0.365, 0.262) * (0.92 + 0.22 * (worn - 0.5) + 0.3 * (grit - 0.5) * fine);
      float tuft = smoothstep(0.66, 0.8, gNoise(vec2(u, v) * 1.3 + sd * 11.0));
      c = mix(c, vec3(0.2, 0.28, 0.1) * (0.8 + 0.5 * grit), tuft * 0.55);
    } else {
      // Compacted courtyard apron (kind == 12)
      float hw = vPlot.w;
      float edge = hw - abs(v);
      float rag = gNoise(vec2(u * 0.55, v * 0.55)) * 0.35;
      if (edge < rag) discard;
      vec3 apron = vec3(0.50, 0.45, 0.35) * (1.0 + clod * 0.20 + patchN * 0.16);
      c = mix(vec3(0.32, 0.35, 0.18), apron, smoothstep(0.08, 0.45, edge));
    }

    // close up the plants stand on it themselves: only soil with a few weeds between the rows
    if (kind == 1 || (kind > 2 && kind < 7)) c = mix(c, mix(soilMed, vec3(0.17, 0.2, 0.08), 0.35 * smoothstep(0.55, 0.8, gNoise(vec2(u, v) * 1.6 + sd * 9.0))) * (1.0 + 0.5 * clod), 0.82 * mid * ${LITE ? '0.0' : '1.0'});
    // Soft natural per-plot color variation so neighbouring beds feel organic and distinct
    if (kind <= 7) {
      float tintVar = 0.90 + 0.20 * sd;
      c *= vec3(tintVar, 0.94 + 0.12 * fract(sd * 3.7), 0.92 + 0.16 * fract(sd * 7.1));
      c *= 0.92 + 0.08 * clamp(mid, 0.0, 1.0);
    }
    diffuseColor.rgb = c;
  }
`;

function createPlotMaterial() {
  const mat = new THREE.MeshLambertMaterial({
    color: '#ffffff',
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  mat.onBeforeCompile = (shader) => {
    layFlat(shader, '0.100'); // what is higher than that in the geometry keeps the sheets of a yard in order
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPlot;\nvarying vec4 vPlot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlot = aPlot / 256.0;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vPlot;\n${PLOT_SHADER_COMMON}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PLOT_SHADER_PAINT}`);
  };
  return mat;
}

// Build single draped mesh for all garden beds, yard paths, courtyard aprons & earth boundary paths
function buildDrapedSurfaces(data, height) {
  const pos = new Floats(), plotAttr = new Floats(), ground = new Floats();

  // how far the ground rises above a straight line between two points
  const bulge = (ax, az, bx, bz) => height((ax + bx) / 2, (az + bz) / 2) - (height(ax, az) + height(bx, bz)) / 2;
  const FOLD = 0.02;

  const addDrapedRect = (cx, cz, L, W, ang, kind, rowAlongL, extraW, lift, finer = 1) => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const nu = Math.max(1, Math.min(12, Math.ceil(L / 6.0))) * finer;
    const nv = Math.max(1, Math.min(6, Math.ceil(W / 6.0))) * finer;
    const hl = L * 0.5, hw = W * 0.5;

    const pt = (iu, iv) => {
      const lu = -hl + (L * iu) / nu;
      const lv = -hw + (W * iv) / nv;
      const wx = cx + lu * ca - lv * sa;
      const wz = cz + lu * sa + lv * ca;
      const y = height(wx, wz);
      // Orient (u, v) so u runs along rows and v runs across rows
      const ru = rowAlongL ? lu : lv;
      const rv = rowAlongL ? lv : lu;
      return { wx, wy: y + lift, wz, y, ru, rv };
    };

    const grid = [];
    for (let iu = 0; iu <= nu; iu++) {
      const row = [];
      for (let iv = 0; iv <= nv; iv++) row.push(pt(iu, iv));
      grid.push(row);
    }
    if (finer < 4) for (let iu = 0; iu < nu; iu++) for (let iv = 0; iv < nv; iv++) {
      const a = grid[iu][iv], b = grid[iu + 1][iv], c = grid[iu + 1][iv + 1], d = grid[iu][iv + 1];
      if (Math.max(bulge(a.wx, a.wz, b.wx, b.wz), bulge(a.wx, a.wz, d.wx, d.wz), bulge(a.wx, a.wz, c.wx, c.wz)) > FOLD) { addDrapedRect(cx, cz, L, W, ang, kind, rowAlongL, extraW, lift, finer * 2); return; }
    }

    const pushV = (p) => {
      pos.push(p.wx, p.wy, p.wz);
      ground.push(p.y);
      plotAttr.push(p.ru, p.rv, kind, extraW);
    };

    for (let iu = 0; iu < nu; iu++) {
      for (let iv = 0; iv < nv; iv++) {
        const a = grid[iu][iv], b = grid[iu + 1][iv];
        const c = grid[iu + 1][iv + 1], d = grid[iu][iv + 1];
        pushV(a); pushV(c); pushV(b);
        pushV(a); pushV(d); pushV(c);
      }
    }
  };

  // Garden beds (subtly varied to avoid coplanar overlap)
  const gbeds = data.gbeds || [];
  for (let i = 0; i < gbeds.length; i++) {
    const [cx, cz, L, W, ang, crop, rowAlongL, seed] = gbeds[i];
    addDrapedRect(cx, cz, L, W, ang, crop, rowAlongL, (seed & 255) / 255, 0.104 + (i % 4) * 0.002);
  }

  // Garden boundary earth footpaths (style == 1)
  const gborders = data.gborders || [];
  for (let i = 0; i < gborders.length; i++) {
    const [x0, z0, x1, z1, style] = gborders[i];
    if (style !== 1) continue;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 3) continue;
    const ang = Math.atan2(z1 - z0, x1 - x0);
    addDrapedRect((x0 + x1) * 0.5, (z0 + z1) * 0.5, len, 0.72, ang, 11, 1, 0.36, 0.112);
  }

  // Yard concrete paths, earth paths, and courtyard aprons (lift slightly above beds)
  const ypaths = data.ypaths || [];
  for (let i = 0; i < ypaths.length; i++) {
    const [cx, cz, L, W, ang, style] = ypaths[i];
    const kind = style === 0 ? 10 : (style === 1 ? 11 : style === 3 ? 13 : 12);
    const lift = style === 0 ? 0.122 : (style === 1 ? 0.118 : 0.114);
    addDrapedRect(cx, cz, L, W, ang, kind, 1, W * 0.5, lift + (i % 3) * 0.001);
  }

  // the hard ground of the yards, outlines from the picture (scripts/frontyards.py)
  for (const [kind, ang, cx, cz, ...rings] of data.courts || []) {
    const c = Math.cos(ang), s = Math.sin(ang), all = rings.map((r) => Array.from({ length: r.length / 2 }, (_, i) => new THREE.Vector2(r[i * 2], r[i * 2 + 1])));
    const seed = Math.abs(Math.sin(cx * 12.9 + cz * 78.2)), corner = (p) => {
      const x = cx + p.x, z = cz + p.y, y = height(x, z);
      pos.push(x, y + (kind ? 0.1 : 0.106), z);
      ground.push(y);
      plotAttr.push(p.x * c + p.y * s, -p.x * s + p.y * c, 14 + kind, seed);
    };
    const lay = (p, q, r, deep) => { // long triangles are halved, so that the sheet follows the ground
      const a = p.distanceTo(q), b = q.distanceTo(r), d = r.distanceTo(p), m = Math.max(a, b, d);
      const up = (k, l) => bulge(cx + k.x, cz + k.y, cx + l.x, cz + l.y);
      if (deep < 6 && (m > 7 || (m > 1.5 && Math.max(up(p, q), up(q, r), up(r, p)) > FOLD))) {
        const [k, l, o] = m === a ? [p, q, r] : m === b ? [q, r, p] : [r, p, q], h = k.clone().add(l).multiplyScalar(0.5);
        lay(k, h, o, deep + 1); lay(h, l, o, deep + 1);
      } else { corner(p); corner(r); corner(q); }
    };
    if (THREE.ShapeUtils.isClockWise(all[0])) all[0].reverse();
    for (const h of all.slice(1)) if (!THREE.ShapeUtils.isClockWise(h)) h.reverse();
    const pts = all.flat();
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(all[0], all.slice(1))) lay(pts[i], pts[j], pts[k], 0);
    if (!LITE) for (const ring of all) { // a ragged rim: the ground does not end along a ruler
      const m = ring.length, out = ring.map((p, i) => {
        const a = ring[(i + m - 1) % m], b = ring[(i + 1) % m], n = new THREE.Vector2(p.y - a.y, a.x - p.x).normalize().add(new THREE.Vector2(b.y - p.y, p.x - b.x).normalize());
        return n.setLength(0.55).add(p);
      });
      const at = (p, e) => { const x = cx + p.x, z = cz + p.y, y = height(x, z); pos.push(x, y + (kind ? 0.1 : 0.105), z); ground.push(y); plotAttr.push(p.x * c + p.y * s, -p.x * s + p.y * c, 16 + kind, e); };
      for (let i = 0; i < m; i++) { const j = (i + 1) % m; at(ring[i], 1); at(out[j], 0); at(out[i], 0); at(ring[i], 1); at(ring[j], 1); at(out[j], 0); }
    }
  }

  if (!pos.length) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos.done(), 3));
  geo.setAttribute('aPlot', new THREE.BufferAttribute(Int16Array.from(plotAttr.done(), (v) => Math.round(v * 256)), 4));
  // Upward normals so ground drapes light smoothly like flat terrain
  const up = new Int8Array(ground.length * 4);
  for (let i = 1; i < up.length; i += 4) up[i] = 127;
  geo.setAttribute('normal', new THREE.BufferAttribute(up, 4, true));
  geo.computeBoundingSphere();

  relief.push({ geo, ground: ground.done() });
  const mesh = new THREE.Mesh(geo, createPlotMaterial());
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

// ------------------------------------------------------------------ 3D Instanced Crop Row Modules
class MiniBuilder {
  constructor() {
    this.p = [];
    this.c = [];
  }

  tri(a, b, c, col) {
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.c.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
  }

  quad(a, b, c, d, hex) {
    const col = new THREE.Color(hex);
    this.tri(a, b, c, col);
    this.tri(a, c, d, col);
  }

  box(cx, cy, cz, sx, sy, sz, hex, topHex = hex) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
    const col = new THREE.Color(hex), tcol = new THREE.Color(topHex);
    const f = (a, b, c, d, cl) => { this.tri(a, b, c, cl); this.tri(a, c, d, cl); };
    f([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
    f([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
    f([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col);
    f([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
    f([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], tcol);
  }

  // Crossed vertical foliage planes (zero overdraw opaque leaf tuft)
  crossBlade(x, z, y0, y1, w, hexBot, hexTop, rot = 0) {
    const cb = new THREE.Color(hexBot), ct = new THREE.Color(hexTop);
    for (const a of [rot, rot + Math.PI * 0.5]) {
      const dx = Math.cos(a) * w * 0.5, dz = Math.sin(a) * w * 0.5;
      const p0 = [x - dx, y0, z - dz], p1 = [x + dx, y0, z + dz];
      const p2 = [x + dx * 0.72, y1, z + dz * 0.72], p3 = [x - dx * 0.72, y1, z - dz * 0.72];
      // Push with vertical color gradient
      this.p.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
      this.c.push(cb.r, cb.g, cb.b, cb.r, cb.g, cb.b, ct.r, ct.g, ct.b,
                  cb.r, cb.g, cb.b, ct.r, ct.g, ct.b, ct.r, ct.g, ct.b);
    }
  }

  // Low faceted mound / rosette (cabbage head, potato bush)
  mound(cx, cy, cz, rx, ry, rz, hexSide, hexTop) {
    const cs = new THREE.Color(hexSide), ct = new THREE.Color(hexTop);
    const n = 5;
    const base = [];
    const mid = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      base.push([cx + Math.cos(a) * rx, cy, cz + Math.sin(a) * rz]);
      mid.push([cx + Math.cos(a + 0.3) * rx * 0.68, cy + ry * 0.78, cz + Math.sin(a + 0.3) * rz * 0.68]);
    }
    const apex = [cx, cy + ry, cz];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.tri(base[i], base[j], mid[j], cs);
      this.tri(base[i], mid[j], mid[i], cs);
      this.tri(mid[i], mid[j], apex, ct);
    }
  }

  // A bushy plant: leaves in whorls, each a bent blade that rises from the stem and droops at the tip.
  bush(x, y, z, h, r, whorls, per, dark, light, turn = 0) {
    for (let w = 0; w < whorls; w++) {
      const t = (w + 0.5) / whorls, col = new THREE.Color(dark).lerp(new THREE.Color(light), t * 0.8), tip = new THREE.Color(light);
      for (let k = 0; k < per; k++) {
        const a = turn + w * 1.1 + k * Math.PI * 2 / per, cs = Math.cos(a), sn = Math.sin(a), l = r * (1.05 - 0.55 * t) * (0.85 + 0.3 * ((k * 7 + w * 3) % 3) / 2), q = l * 0.34, y0 = y + h * t * 0.8;
        const at = (d, up, side) => [x + cs * d - sn * side, y0 + up, z + sn * d + cs * side];
        const A = at(l * 0.08, 0, 0), L = at(l * 0.55, h * 0.2, -q), R_ = at(l * 0.55, h * 0.2, q), M = at(l * 0.6, h * 0.15, 0), T = at(l, h * 0.04, 0);
        this.tri(A, M, L, col); this.tri(A, R_, M, col); this.tri(L, M, T, tip); this.tri(M, R_, T, col);
      }
    }
  }

  // Earth heaped along a row, flat at both ends.
  ridge(l, h, w, hex) {
    const col = new THREE.Color(hex), top = new THREE.Color(hex).multiplyScalar(1.12), e = l - h * 1.5;
    for (const s of [-1, 1]) {
      this.tri([-l, 0, s * w], [l, 0, s * w], [e, h, 0], col); this.tri([-l, 0, s * w], [e, h, 0], [-e, h, 0], top);
      this.tri([s * l, 0, -w], [s * l, 0, w], [s * e, h, 0], col);
    }
  }

  toGeometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
}

// 0: Vineyard trellis segment (4.0m long along X)
function buildVineyardSeg() {
  const b = new MiniBuilder();
  // posts and three wires; the leaves are cards (vine.js)
  b.box(-1.95, 0.85, 0, 0.09, 1.8, 0.09, '#a9a59b');
  for (const y of [0.72, 1.18, 1.62]) b.box(0, y, 0, 3.9, 0.014, 0.014, '#77736a');
  // each vine: a twisted stem and two arms along the lowest wire, canes tied upwards
  const wood = new THREE.Color('#5e4736'), limb = (p, q, r0, r1) => {
    for (const [ux, uz] of [[1, 0], [-0.5, 0.87], [-0.5, -0.87]]) {
      const vx = -0.5 * ux - 0.87 * uz, vz = 0.87 * ux - 0.5 * uz, flat = Math.abs(q[1] - p[1]) < Math.abs(q[0] - p[0]);
      const at = (e, r, a, c) => (flat ? [e[0], e[1] + a * r, e[2] + c * r] : [e[0] + a * r, e[1], e[2] + c * r]);
      b.tri(at(p, r0, ux, uz), at(q, r1, ux, uz), at(q, r1, vx, vz), wood); b.tri(at(p, r0, ux, uz), at(q, r1, vx, vz), at(p, r0, vx, vz), wood);
    }
  };
  for (const x of [-1.3, 0, 1.3]) {
    limb([x, -0.05, 0.02], [x + 0.05, 0.36, -0.03], 0.045, 0.036); limb([x + 0.05, 0.36, -0.03], [x, 0.7, 0], 0.036, 0.03);
    for (const s of [-1, 1]) { limb([x, 0.7, 0], [x + s * 0.6, 0.75, 0.01], 0.024, 0.014); limb([x + s * 0.3, 0.73, 0], [x + s * 0.36, 1.58, 0.03], 0.012, 0.007); limb([x + s * 0.56, 0.75, 0], [x + s * 0.5, 1.5, -0.03], 0.012, 0.007); }
  }
  return b.toGeometry();
}

// 1: Maize / Corn row segment (3.6m long along X)
function buildMaizeSeg() {
  const b = new MiniBuilder();
  const stalks = [-1.55, -1.05, -0.52, 0.0, 0.55, 1.08, 1.58];
  for (let i = 0; i < stalks.length; i++) {
    const x = stalks[i];
    const z = ((i % 3) - 1) * 0.09;
    const h = 1.65 + (i % 3) * 0.18;
    b.box(x, h * 0.5, z, 0.03, h, 0.03, '#6f8f3c');
    // long leaves that rise from the stalk and bend over
    for (let k = 0; k < 6; k++) {
      const w = i * 1.7 + k * 2.6, y = h * (0.12 + 0.13 * k), l = 0.46 - 0.035 * k, c = Math.cos(w), n = Math.sin(w), q = 0.034;
      const A = [x - n * q, y, z + c * q], B = [x + n * q, y, z - c * q], M = [x + c * l * 0.55, y + 0.26, z + n * l * 0.55], T = [x + c * l, y + 0.1, z + n * l];
      const P = [M[0] - n * q, M[1], M[2] + c * q], Q = [M[0] + n * q, M[1], M[2] - c * q], col = new THREE.Color(k % 2 ? '#5b8a35' : '#4c7a2d'), tip = new THREE.Color('#7ea547');
      b.tri(A, B, Q, col); b.tri(A, Q, P, col); b.tri(P, Q, T, tip);
    }
    if (i % 2) b.box(x + 0.05, h * 0.5, z, 0.06, 0.2, 0.06, '#8fae52', '#d9c27a');
    for (const a of [0, 1.26, 2.5, 3.8, 5]) b.tri([x + Math.sin(a) * 0.012, h, z - Math.cos(a) * 0.012], [x - Math.sin(a) * 0.012, h, z + Math.cos(a) * 0.012], [x + Math.cos(a) * 0.1, h + 0.22 + 0.05 * Math.sin(a * 3), z + Math.sin(a) * 0.1], new THREE.Color('#bda75c'));
  }
  return b.toGeometry();
}

// 2: Sunflower row segment (3.6m long along X)
function buildSunflowerSeg() {
  const b = new MiniBuilder();
  const stalks = [-1.45, -0.85, -0.25, 0.35, 0.95, 1.48];
  for (let i = 0; i < stalks.length; i++) {
    const x = stalks[i];
    const z = ((i % 2) ? 0.08 : -0.08);
    const h = 1.55 + (i % 3) * 0.14;
    b.box(x, h * 0.48, z, 0.03, h * 0.96, 0.03, '#6d8f3e');
    for (let k = 0; k < 5; k++) { // broad leaves on both sides of the stem
      const w = i * 1.3 + k * 2.4, y = h * (0.25 + 0.13 * k), l = 0.3 - 0.02 * k, c = Math.cos(w), n = Math.sin(w), q = 0.09;
      const F = [x + c * 0.02, y, z + n * 0.02], T = [x + c * l, y + 0.02, z + n * l], P = [x + c * l * 0.5 - n * q, y + 0.09, z + n * l * 0.5 + c * q], Q = [x + c * l * 0.5 + n * q, y + 0.09, z + n * l * 0.5 - c * q];
      b.tri(F, Q, T, new THREE.Color('#4d7d30')); b.tri(F, T, P, new THREE.Color('#5f9039'));
    }
    // the head: a ring of petals round the dark seeds, nodding to the south
    const at = (r, a, f) => [x + Math.cos(a) * r, h + Math.sin(a) * r * 0.86 - f * 0.4, z + 0.06 + f + Math.sin(a) * r * 0.42 * -1], gold = [new THREE.Color('#f2bd1d'), new THREE.Color('#e9a812')], dark = new THREE.Color('#4a3018');
    for (let k = 0; k < 9; k++) {
      const a = k * 6.2832 / 9, d = 0.35;
      b.tri(at(0.07, a - d * 1.35, 0.01), at(0.07, a + d * 1.35, 0.01), at(0.235, a, 0.0), gold[k % 2]);
      b.tri(at(0, 0, 0.03), at(0.088, a - d, 0.02), at(0.088, a + d, 0.02), dark);
    }
  }
  return b.toGeometry();
}

// 3: Tomatoes on wooden stakes (3.2m long along X)
function buildTomatoSeg() {
  const b = new MiniBuilder();
  for (let i = 0; i < 5; i++) {
    const x = -1.3 + i * 0.65;
    const z = (i % 2 ? 0.05 : -0.05);
    b.box(x, 0.55, z, 0.028, 1.12, 0.028, '#8a7256');                                              // stake
    b.bush(x, 0.06, z, 0.82 + (i % 2) * 0.12, 0.3, 5, 5, '#35591f', '#5d8a36', i);
    for (let k = 0; k < 4; k++) { const a = i + k * 1.9, y = 0.24 + k * 0.13, q = [x + Math.cos(a) * 0.17, y, z + Math.sin(a) * 0.17], e = 0.034, col = new THREE.Color(k < 3 ? '#c5341f' : '#a9b03c'); // fruit
      for (const [u, v] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { b.tri([q[0] + u * e, q[1], q[2] + v * e], [q[0] - v * e, q[1], q[2] + u * e], [q[0], q[1] + e, q[2]], col); b.tri([q[0] - v * e, q[1], q[2] + u * e], [q[0] + u * e, q[1], q[2] + v * e], [q[0], q[1] - e, q[2]], col); } }
  }
  return b.toGeometry();
}

// 4: Potato leafy mound ridge (3.4m long along X)
function buildPotatoSeg() {
  const b = new MiniBuilder();
  b.ridge(1.68, 0.12, 0.3, '#5a4632');
  for (let i = 0; i < 5; i++) b.bush(-1.32 + i * 0.66, 0.12, i % 2 ? 0.03 : -0.03, 0.3 + (i % 2) * 0.05, 0.33, 3, 6, '#3f6a28', '#6a9a40', i * 0.8);
  return b.toGeometry();
}

// 5: Cabbage rosette row (3.2m long along X)
function buildCabbageSeg() {
  const b = new MiniBuilder(), C = (h) => new THREE.Color(h);
  // four corners with their own colours: light ribs, blue-green rims
  const sheet = (p, q, r, s, cp, cq, cr, cs) => { b.p.push(...p, ...q, ...r, ...p, ...r, ...s); for (const c of [cp, cq, cr, cp, cr, cs]) b.c.push(c.r, c.g, c.b); };
  for (let i = 0; i < 5; i++) {
    const x = -1.28 + i * 0.64, z = 0.05 * Math.sin(i * 2.7), size = 0.92 + 0.14 * Math.sin(i * 4.1), P = (a, r, y) => [x + Math.cos(a) * r * size, y * size, z + Math.sin(a) * r * size];
    const rib = C('#93b089'), blade = C(i % 2 ? '#6a9a83' : '#5f9078'), rim = C('#4d7c6c'), heart = C('#7fa97c'), pale = C('#9dbf8c');
    for (let k = 0; k < 7; k++) { // loose outer leaves, bent down at the rim
      const a = k * 0.8976 + i * 0.7, w = 0.46, lift = 0.05 * (k % 2);
      sheet(P(a - 0.25, 0.05, 0.03), P(a + 0.25, 0.05, 0.03), P(a + w, 0.23, 0.13 + lift), P(a - w, 0.23, 0.13 + lift), rib, rib, blade, blade);
      sheet(P(a - w, 0.23, 0.13 + lift), P(a + w, 0.23, 0.13 + lift), P(a + w * 0.62, 0.39, 0.1 + lift), P(a - w * 0.62, 0.39, 0.1 + lift), blade, blade, rim, rim);
    }
    for (let k = 0; k < 5; k++) { // leaves that wrap the head
      const a = k * 1.2566 + i, w = 0.62;
      sheet(P(a - w, 0.13, 0.05), P(a + w, 0.13, 0.05), P(a + w * 0.8, 0.175, 0.21), P(a - w * 0.8, 0.175, 0.21), heart, heart, blade, blade);
    }
    const rings = [[0.12, 0.06], [0.155, 0.15], [0.115, 0.245], [0, 0.285]];
    for (let q = 0; q < 3; q++) for (let k = 0; k < 7; k++) {
      const a = k * 0.8976, e = a + 0.8976, [r0, y0] = rings[q], [r1, y1] = rings[q + 1], lo = q ? pale : heart, hi = q === 2 ? C('#b0cc98') : pale;
      if (r1) sheet(P(a, r0, y0), P(e, r0, y0), P(e, r1, y1), P(a, r1, y1), lo, lo, hi, hi); else { b.p.push(...P(a, r0, y0), ...P(e, r0, y0), ...P(a, 0, y1)); for (const c of [lo, lo, hi]) b.c.push(c.r, c.g, c.b); }
    }
  }
  return softened(b.toGeometry());
}

// 6: Garden neighbour boundary divider (4.0m wooden/concrete posts + rail)
function buildBorderSeg() {
  const b = new MiniBuilder();
  b.box(-1.9, 0.52, 0, 0.09, 1.15, 0.09, '#7a6854');
  b.box(1.9, 0.52, 0, 0.09, 1.15, 0.09, '#7a6854');
  b.box(0, 0.92, 0, 3.85, 0.05, 0.04, '#8b7b66');
  b.box(0, 0.48, 0, 3.85, 0.04, 0.04, '#8b7b66');
  return b.toGeometry();
}

// The same rows for the distance: a tenth of the triangles.
function buildFarSegs() {
  const make = (draw) => { const b = new MiniBuilder(); draw(b); return b.toGeometry(); }, row = (n, step, f) => { for (let i = 0; i < n; i++) f((i - (n - 1) / 2) * step, ((i % 3) - 1) * 0.07, i); };
  return [
    make((b) => { b.box(0, 0.98, 0, 3.8, 0.9, 0.5, '#4a7030', '#6b9843'); for (const x of [-1.95, 1.95]) b.box(x, 0.85, 0, 0.1, 1.8, 0.1, '#a9a59b'); }),
    make((b) => row(6, 0.62, (x, z, i) => b.crossBlade(x, z, 0, 1.75 + (i % 3) * 0.18, 0.6, '#4a772c', '#8fa04e', i * 0.55))),
    make((b) => row(6, 0.6, (x, z, i) => { const h = 1.55 + (i % 3) * 0.14; b.crossBlade(x, z, 0, h * 0.9, 0.42, '#4a7a30', '#5f9039', i * 0.7); b.quad([x - 0.17, h - 0.15, z + 0.06], [x + 0.17, h - 0.15, z + 0.06], [x + 0.17, h + 0.15, z], [x - 0.17, h + 0.15, z], '#c98f1a'); })),
    make((b) => row(5, 0.65, (x, z, i) => b.crossBlade(x, z, 0, 0.95 + (i % 2) * 0.12, 0.55, '#396126', '#4d7a32', i))),
    make((b) => row(4, 0.82, (x, z, i) => b.crossBlade(x, z, 0.05, 0.45 + (i % 2) * 0.08, 0.75, '#45712b', '#62903c', i))),
    make((b) => row(4, 0.8, (x, z, i) => b.crossBlade(x, z, 0, 0.3, 0.5, '#48764a', '#8dc084', i))),
    make((b) => { b.box(-1.9, 0.52, 0, 0.09, 1.15, 0.09, '#7a6854'); b.box(0, 0.7, 0, 3.85, 0.05, 0.04, '#8b7b66'); }),
  ];
}

function buildCropInstances(data, height) {
  const geos = LITE ? [buildVineyardSeg(), ...buildFarSegs().slice(1)] : [ // the simple rows do for a phone
   
    buildVineyardSeg(),  // 0
    buildMaizeSeg(),     // 1
    buildSunflowerSeg(), // 2
    buildTomatoSeg(),    // 3
    buildPotatoSeg(),    // 4
    buildCabbageSeg(),   // 5
    buildBorderSeg(),    // 6
  ];
  const hideDist = [
    CROP_HIDE_TALL, // vineyard
    CROP_HIDE_TALL, // maize
    CROP_HIDE_TALL, // sunflower
    CROP_HIDE_NEAR, // tomatoes
    CROP_HIDE_NEAR, // potatoes
    CROP_HIDE_NEAR, // cabbage
    CROP_HIDE_NEAR, // border posts
  ];

  // Collect instances per bucket key `${type}|${cx}|${cz}` -> array of [x, z, ang, sx, sy, shade]
  const buckets = new Map();
  const pushInst = (type, x, z, ang, sx, sy, shade) => {
    const cx = Math.floor(x / CROP_CELL);
    const cz = Math.floor(z / CROP_CELL);
    const key = `${type}|${cx}|${cz}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push([x, z, ang, sx, sy, shade]);
  };

  let seed = 1337;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Populate 3D crop rows across vegetable garden beds
  const gbeds = data.gbeds || [];
  for (let i = 0; i < gbeds.length; i++) {
    const [cx, cz, L, W, ang, crop, rowAlongL] = gbeds[i];
    if (crop === 0 || crop === 7) continue; // bare worked soil & flat fine onions handled by crisp bed shader

    const rowAng = rowAlongL ? ang : ang + Math.PI * 0.5;
    const rowLen = rowAlongL ? L : W;
    const acrossW = rowAlongL ? W : L;
    const ca = Math.cos(rowAng), sa = Math.sin(rowAng);
    const pa = -sa, pb = ca; // perpendicular across rows

    let instType = -1;
    let rowSpacing = 2.0;
    let segLen = 3.6;
    if (crop === 2) { instType = 0; rowSpacing = 2.15; segLen = 4.0; }       // vineyard
    else if (crop === 3) { instType = 1; rowSpacing = 1.15; segLen = 3.6; }  // maize
    else if (crop === 4) { instType = 2; rowSpacing = 1.25; segLen = 3.6; }  // sunflowers
    else if (crop === 5) { instType = 3; rowSpacing = 1.20; segLen = 3.2; }  // staked tomatoes
    else if (crop === 1) { instType = 4; rowSpacing = 1.15; segLen = 3.4; }  // potato ridges
    else if (crop === 6) { instType = 5; rowSpacing = 1.15; segLen = 3.2; }  // cabbage heads
    if (instType < 0 || (LITE && instType > 3) || LEVEL > 1) continue; // on a phone low crops are only painted on the ground

    // Cap density slightly on huge rear beds to keep instance count & FPS super lean
    const nRows = Math.min(12, Math.max(1, Math.floor((acrossW - 0.6) / rowSpacing)));
    const nSegs = Math.min(10, Math.max(1, Math.floor((rowLen - 0.4) / segLen)));
    const actualSegScale = Math.min(1.18, (rowLen - 0.3) / (nSegs * segLen));

    for (let r = 0; r < nRows; r++) {
      const v = -((nRows - 1) * rowSpacing) * 0.5 + r * rowSpacing;
      for (let s = 0; s < nSegs; s++) {
        // Subtle natural variation / occasional small gap in low crops
        if (instType >= 4 && rnd() < 0.08) continue;
        const u = -((nSegs - 1) * segLen * actualSegScale) * 0.5 + s * segLen * actualSegScale;
        const wx = cx + u * ca + v * pa;
        const wz = cz + u * sa + v * pb;
        const sy = 0.86 + rnd() * 0.28;
        const shade = 0.88 + rnd() * 0.24;
        pushInst(instType, wx, wz, rowAng, actualSegScale, sy, shade);
      }
    }
  }

  // Garden neighbour boundary fence posts (gborders style == 0)
  const gborders = data.gborders || [];
  for (let i = 0; i < gborders.length; i++) {
    const [x0, z0, x1, z1, style] = gborders[i];
    if (style !== 0) continue;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 4) continue;
    const ang = Math.atan2(z1 - z0, x1 - x0);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const n = Math.min(14, Math.max(1, Math.floor(len / 4.0)));
    const step = len / n;
    for (let k = 0; k < n; k++) {
      const d = (k + 0.5) * step;
      pushInst(6, x0 + d * ca, z0 + d * sa, ang, step / 4.0, 0.92 + rnd() * 0.16, 0.9 + rnd() * 0.18);
    }
  }

  const group = new THREE.Group(), farGeos = LITE ? null : buildFarSegs();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.userData.leaf = true;
  // rows of vines far away; in winter a brown haze of canes
  const farVine = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), rowGeo = vineRow();
  farVine.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (uSnow > 0.3) { if (fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) < 0.68) discard; diffuseColor.rgb = vec3(0.13, 0.1, 0.08); }'); };
  farVine.userData.leaf = true;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const emptyObj = new THREE.Object3D(); // LOD1 empty placeholder hides distant tiny crops cleanly!

  for (const [key, list] of buckets) {
    const parts = key.split('|');
    const type = +parts[0];
    const cellX = (+parts[1] + 0.5) * CROP_CELL;
    const cellZ = (+parts[2] + 0.5) * CROP_CELL;
    const n = list.length;

    const mesh = new THREE.InstancedMesh(geos[type], mat, n);
    const ground = new Float32Array(n);
    const base = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const [x, z, ang, sx, sy, shade] = list[i];
      const y = height(x, z);
      dummy.position.set(x - cellX, y + 0.08, z - cellZ);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(sx, sy, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.setRGB(shade, shade, shade);
      mesh.setColorAt(i, color);
      ground[i] = y;
      base[i] = y + 0.08;
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    // Skip shadow casting on small crops so 4096px shadow map stays blazing fast
    mesh.castShadow = false;
    mesh.receiveShadow = true;

    relief.push({ mesh, base, ground });

    const lod = new THREE.LOD();
    lod.position.set(cellX, 0, cellZ);
    if (type === 0) {
      const leaves = new THREE.InstancedMesh(rowGeo, vineMaterial(), n), row = new THREE.Group();
      leaves.instanceMatrix = mesh.instanceMatrix; leaves.instanceColor = mesh.instanceColor; leaves.boundingSphere = mesh.boundingSphere;
      leaves.receiveShadow = true;
      leaves.castShadow = !LITE;
      leaves.customDepthMaterial = vineShade();
      row.add(mesh, leaves);
      lod.addLevel(row, 0);
    } else lod.addLevel(mesh, 0);
    if (farGeos) {
      const far = new THREE.InstancedMesh(farGeos[type], type ? mat : farVine, n);
      far.instanceMatrix = mesh.instanceMatrix; far.instanceColor = mesh.instanceColor; far.boundingSphere = mesh.boundingSphere;
      far.receiveShadow = true;
      lod.addLevel(far, CROP_NEAR);
    }
    lod.addLevel(emptyObj.clone(), hideDist[type]);
    lod.userData.summer = type !== 0 && type !== 6; // vines and posts stay for the winter (main.js)
    group.add(lod);
  }

  return group;
}

export function createGardens(data, height) {
  const group = new THREE.Group();
  const draped = buildDrapedSurfaces(data, height);
  if (draped) group.add(draped);
  group.add(buildCropInstances(data, height));
  return group;
}
