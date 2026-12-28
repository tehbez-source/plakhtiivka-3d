// Residential yard structures & props of a South-Bessarabian village:
// arched vine pergolas, roofed wells, benches, woodpiles, haystacks,
// chicken runs, elevated water tanks/showers, laundry lines, and flower beds.
import * as THREE from 'three';
import { Mesher, frame, lambert, relief, softened } from './mesher.js';
import { LITE } from './device.js';
import { vineMaterial, vineShade, vineRoof, vineFringe } from './vine.js';

const PROP_CELL = LITE ? 300 : 650;
const PROP_HIDE_SMALL = LITE ? 280 : 570;
const PROP_HIDE_TALL = LITE ? 420 : 720;

// ------------------------------------------------------------------ Arched Bessarabian vine pergola
// Modelled from Plakhtiivka yard photos (oDhPJFhKa9Q_hq2/3.jpg): white/green steel pipe arches,
// climbing woody vine trunks, lush multi-layered hanging vine canopy with dark grape clusters.
function addVinePergola(x, z, L, W, ang, variant, height, m, seed, vines) {
  const y = height(x, z);
  const f = frame(x, z, ang);
  m.gy = y;

  const pipeCols = ['#e6e4dc', '#4b7a5d', '#b8bcc0'];
  const pipeCol = pipeCols[variant % pipeCols.length];
  const l = L * 0.5, w = W * 0.5;
  const postH = 2.25;
  const archRise = variant === 2 ? 0.22 : 0.52; // arched (variants 0,1) or gently pitched (2)

  // Vertical steel posts along both sides (every ~2.8m) + crisp pitched-arch ribs
  const nBays = Math.max(2, Math.round(L / 2.8));
  for (let i = 0; i <= nBays; i++) {
    const u = -l + (L * i) / nBays;
    for (const v of [-w, w]) {
      m.limb(f(u, v, y - 0.3), f(u, v, y + postH), 0.045, 0.045, pipeCol, 4);
    }
    // Pitched-arch cross-rib (2 limbs per bay: clean silhouette, half the triangle cost)
    const pL = f(u, -w, y + postH);
    const pTop = f(u, 0, y + postH + archRise);
    const pR = f(u, w, y + postH);
    m.limb(pL, pTop, 0.036, 0.036, pipeCol, 4);
    m.limb(pTop, pR, 0.036, 0.036, pipeCol, 4);
  }

  // Longitudinal side eaves and ridge purlin
  for (const [v, h] of [[-w, postH], [w, postH], [0, postH + archRise]]) {
    m.limb(f(-l, v, y + h), f(l, v, y + h), 0.036, 0.036, pipeCol, 4);
  }

  // Gnarled brown grapevine trunks climbing up two posts
  for (const u of [-l, l]) {
    const side = ((u > 0 ? 1 : 0) + seed) % 2 === 0 ? -w : w;
    const sIn = side > 0 ? -0.09 : 0.09;
    m.limb(f(u + 0.07, side + sIn, y - 0.1), f(u - 0.04, side + sIn * 0.4, y + postH + 0.05), 0.052, 0.032, '#5c4635', 4);
  }

  // Canes run over the arch from the two trunks; the leaves lie on them in tiles of 1.2 m, shoots hang at the edges.
  const cane = '#5c4635', wave = (k) => 0.16 * Math.sin(k * 2.3 + seed);
  for (const v of [-0.62, -0.2, 0.24, 0.66]) {
    const at = (u) => f(u, v * w + wave(u + v * 5), y + postH + archRise * (1 - Math.abs(v)) + 0.05);
    for (let i = 0; i < nBays; i++) m.limb(at(-l + L * i / nBays), at(-l + L * (i + 1) / nBays), 0.022, 0.018, cane, 3);
  }
  const slope = Math.hypot(w, archRise), nu = Math.max(2, Math.round(L / 1.1)), nv = Math.max(1, Math.round(slope / 1.1)), pick = (k) => { const e = Math.sin(k * 91.7 + seed * 13.1) * 43758.5453; return e - Math.floor(e); };
  for (const side of [-1, 1]) for (let i = 0; i < nu; i++) {
    const u = -l + L * (i + 0.5) / nu;
    for (let j = 0; j < nv; j++) {
      const t = (j + 0.5) / nv, p = f(u, side * w * t, y + postH + archRise * (1 - t) + 0.05);
      vines.roof.push([...p, y, ang, side * Math.atan2(archRise, w), pick(i * 7 + j + side * 31) < 0.5 ? 1 : -1, L / nu / 1.1, slope / nv / 1.1, 0.84 + 0.3 * pick(i * 3 + j * 11 + side)]);
    }
    if (pick(i * 17 + side * 5) < 0.8) vines.fringe.push([...f(u, side * (w + 0.06), y + postH + 0.04), y, side > 0 ? ang : ang + Math.PI, 0, 1, L / nu / 1.1, 0.75 + 0.5 * pick(i + side * 9), 0.84 + 0.3 * pick(i * 5 + side)]);
  }
}

// Leaves of all roofs of one square of the map.
function vineMeshes(list, geo, cx, cz, group) {
  if (!list.length) return;
  const mesh = new THREE.InstancedMesh(geo, vineMaterial(), list.length), ground = new Float32Array(list.length), o = new THREE.Object3D(), tone = new THREE.Color();
  o.rotation.order = 'YXZ';
  list.forEach(([x, h, z, g, ang, tilt, flip, sx, sz, light], i) => {
    o.position.set(x - cx, h, z - cz);
    o.rotation.set(tilt, -ang, 0);
    o.scale.set(sx * flip, 1, sz * flip);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, tone.setRGB(light, light, light * 0.95));
    ground[i] = g;
  });
  mesh.computeBoundingSphere();
  mesh.castShadow = !LITE;
  mesh.receiveShadow = true;
  mesh.customDepthMaterial = vineShade();
  relief.push({ mesh, ground });
  group.add(mesh);
}

// ------------------------------------------------------------------ Flower beds with curbs & blossoms
function addFlowerBed([x, z, L, W, ang, variant], height, m) {
  const y = height(x, z);
  const f = frame(x, z, ang);
  m.gy = y;

  // Low border curb: whitewashed concrete (variants 0,1) or mint-green painted balustrade curb (2,3)
  const curbCol = variant < 2 ? '#e8e5dc' : (variant === 2 ? '#7fbda8' : '#b7a994');
  const hl = L * 0.5, hw = W * 0.5;

  // Dark worked garden soil fill inside bed
  m.box(x, z, L - 0.12, W - 0.12, ang, y - 0.1, y + 0.15, '#463728', '#4f3e2d');

  // Four crisp curb sides
  const pN = f(0, hw, 0), pS = f(0, -hw, 0), pE = f(hl, 0, 0), pW = f(-hl, 0, 0);
  m.box(pN[0], pN[2], L + 0.08, 0.11, ang, y - 0.12, y + 0.24, curbCol);
  m.box(pS[0], pS[2], L + 0.08, 0.11, ang, y - 0.12, y + 0.24, curbCol);
  m.box(pE[0], pE[2], 0.11, W, ang, y - 0.12, y + 0.24, curbCol);
  m.box(pW[0], pW[2], 0.11, W, ang, y - 0.12, y + 0.24, curbCol);

  // Flower palettes (roses, marigolds, chrysanthemums, irises/hollyhocks)
  const palettes = [
    ['#d43f52', '#e86f82', '#f2e8df'], // garden roses
    ['#e89220', '#f2b82a', '#d4621c'], // marigolds (чорнобривці!)
    ['#8d52a8', '#d978a6', '#f4f0e2'], // irises & hollyhocks (мальви)
    ['#f0ece0', '#e8b63a', '#cf4858'], // mixed cottage flowers
  ];
  const blooms = palettes[variant % palettes.length];
  const greens = ['#44702e', '#528037', '#3c6629'];

  const nClumps = Math.max(3, Math.min(10, Math.round(L * 1.4)));
  for (let i = 0; i < nClumps; i++) {
    const u = -hl + 0.4 + ((L - 0.8) * i) / Math.max(1, nClumps - 1);
    const v = (((i * 3 + variant) % 3) - 1) * (W * 0.22);
    const cp = f(u, v, 0);
    const bh = 0.28 + ((i + variant) % 3) * 0.14;
    // Green leafy base tuft
    m.prism(cp[0], cp[2], 0.26, 0.18, y + 0.14, y + 0.14 + bh, 5, greens[i % 3], ang + i * 0.5);
    // Bright flower blossom cluster on top
    m.prism(cp[0], cp[2], 0.17, 0.09, y + 0.12 + bh, y + 0.25 + bh, 5, blooms[(i + variant) % blooms.length], ang + i);
  }
}

// ------------------------------------------------------------------ Instanced Yard Prop Geometries
// Built in local coordinates (origin at ground y=0) using a clean local Mesher helper.
class PropBuilder {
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
    f([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
  }

  prism(cx, cz, r0, r1, y0, y1, n, hex, topHex = hex, capTop = true) {
    const col = new THREE.Color(hex), tcol = new THREE.Color(topHex);
    const lo = [], hi = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      lo.push([cx + Math.cos(a) * r0, y0, cz + Math.sin(a) * r0]);
      hi.push([cx + Math.cos(a) * r1, y1, cz + Math.sin(a) * r1]);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.tri(lo[i], lo[j], hi[j], col);
      this.tri(lo[i], hi[j], hi[i], col);
      if (capTop && r1 > 0.01) this.tri(hi[i], hi[j], [cx, y1, cz], tcol);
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

// Kind 0: Bessarabian well with a little pitched roof (колодязь з дашком)
function buildWellGeo() {
  const b = new PropBuilder();
  // Concrete pad around well
  b.prism(0, 0, 0.92, 0.88, -0.1, 0.08, 8, '#a4a096', '#b8b4aa');
  // Whitewashed concrete/stone well collar
  b.prism(0, 0, 0.56, 0.56, 0.05, 0.90, 10, '#dedbd2', '#c8c4ba');
  // Dark water interior recessed slightly
  b.prism(0, 0, 0.44, 0.44, 0.88, 0.91, 8, '#203038', '#203038');
  // Two vertical wooden roof posts
  b.box(-0.56, 1.38, 0, 0.10, 1.48, 0.10, '#6e523a');
  b.box(0.56, 1.38, 0, 0.10, 1.48, 0.10, '#6e523a');
  // Windlass drum, rope, iron crank handle & hanging metal bucket
  b.box(0, 1.42, 0, 1.06, 0.14, 0.14, '#8a694a');
  b.box(0.64, 1.42, 0.10, 0.04, 0.04, 0.24, '#3e4246');
  b.box(0.64, 1.28, 0.20, 0.04, 0.28, 0.04, '#3e4246');
  b.box(0, 1.18, 0.02, 0.03, 0.35, 0.03, '#b8a684');
  b.prism(0, 0.02, 0.11, 0.14, 0.92, 1.18, 6, '#96a0a6', '#727c82');
  // Gable roof slopes + gable triangles
  const yEave = 1.98, yPeak = 2.62, hl = 0.88, hw = 0.78;
  b.quad([-hl, yEave, -hw], [hl, yEave, -hw], [hl, yPeak, 0], [-hl, yPeak, 0], '#4a6b54');
  b.quad([hl, yEave, hw], [-hl, yEave, hw], [-hl, yPeak, 0], [hl, yPeak, 0], '#3f5e49');
  // Ridge cap & timber gables
  b.box(0, yPeak + 0.02, 0, hl * 2 + 0.06, 0.08, 0.10, '#cfd4d0');
  const gCol = new THREE.Color('#7f6044');
  b.tri([-hl + 0.06, yEave, -hw + 0.06], [-hl + 0.06, yEave, hw - 0.06], [-hl + 0.06, yPeak - 0.03, 0], gCol);
  b.tri([hl - 0.06, yEave, hw - 0.06], [hl - 0.06, yEave, -hw + 0.06], [hl - 0.06, yPeak - 0.03, 0], gCol);
  return b.toGeometry();
}

// Kind 1: Village wooden bench (лавка)
function buildBenchGeo() {
  const b = new PropBuilder();
  // Legs / metal frame
  for (const x of [-0.66, 0.66]) {
    b.box(x, 0.22, -0.18, 0.07, 0.48, 0.07, '#4d5256');
    b.box(x, 0.45, 0.18, 0.07, 0.92, 0.07, '#4d5256');
    b.box(x, 0.42, 0, 0.06, 0.06, 0.40, '#4d5256');
  }
  // Seat planks (light neutral so instance tint paints blue/green/wood nicely!)
  b.box(0, 0.46, -0.11, 1.68, 0.05, 0.16, '#dad6cc', '#eae6dc');
  b.box(0, 0.46, 0.09, 1.68, 0.05, 0.16, '#dad6cc', '#eae6dc');
  // Backrest planks
  b.box(0, 0.72, 0.21, 1.68, 0.14, 0.045, '#dad6cc', '#eae6dc');
  b.box(0, 0.89, 0.21, 1.68, 0.14, 0.045, '#dad6cc', '#eae6dc');
  return b.toGeometry();
}

// Kind 2: Stacked firewood pile with lean-to rain cap (дровітня / штабель дров)
function buildWoodpileGeo() {
  const b = new PropBuilder();
  // Side wooden end stakes
  for (const x of [-1.08, 1.08]) {
    b.box(x, 0.65, -0.32, 0.08, 1.38, 0.08, '#5a4430');
    b.box(x, 0.78, 0.32, 0.08, 1.62, 0.08, '#5a4430');
  }
  // Layered courses of split logs (warm cream/tan cut log faces + darker bark sides)
  const logCols = ['#c29c6e', '#a98055', '#d0ad7e', '#946d46'];
  for (let row = 0; row < 5; row++) {
    const y = 0.13 + row * 0.23;
    const len = 2.08 - (row === 4 ? 0.15 : 0);
    b.box(0, y, 0, len, 0.20, 0.72, logCols[row % logCols.length], '#6c5036');
    // Subtle dark gap accents between log courses
    for (let k = -3; k <= 3; k++) {
      b.box(k * 0.28 + (row % 2) * 0.12, y, 0.365, 0.18, 0.16, 0.03, logCols[(row + Math.abs(k)) % 4]);
      b.box(k * 0.28 + (row % 2) * 0.12, y, -0.365, 0.18, 0.16, 0.03, logCols[(row + Math.abs(k) + 1) % 4]);
    }
  }
  // Sloped corrugated slate/metal rain cap on top
  b.quad([-1.22, 1.32, -0.48], [1.22, 1.32, -0.48], [1.22, 1.56, 0.48], [-1.22, 1.56, 0.48], '#7c8280');
  return b.toGeometry();
}

// Kind 3: Rounded Bessarabian haystack (стіг сіна)
function buildHaystackGeo() {
  const b = new PropBuilder(), n = 16, rows = [[1.45, -0.1], [1.62, 0.5], [1.66, 1.05], [1.5, 1.65], [1.18, 2.2], [0.72, 2.65], [0.14, 2.98]];
  const at = (k, i) => { const a = (i % n) / n * 6.2832 + k * 0.13, [r, y] = rows[k], w = r * (1 + 0.05 * Math.sin(i * 2.9 + k * 1.7) + 0.03 * Math.sin(i * 5.3 - k)); return [Math.cos(a) * w, y - (k > 1 ? 0.05 * Math.sin(i * 3.7 + k) : 0), Math.sin(a) * w]; };
  const tone = (k, i) => new THREE.Color().setHSL(0.118 + 0.008 * Math.sin(i * 7.1 + k * 3), 0.42 + 0.06 * Math.sin(i * 3.3), 0.4 + 0.045 * k / 2 + 0.05 * Math.sin(i * 11.3 + k * 5.1));
  for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < n; i++) { b.tri(at(k, i), at(k + 1, i + 1), at(k, i + 1), tone(k, i)); b.tri(at(k, i), at(k + 1, i), at(k + 1, i + 1), tone(k, i + 0.5)); }
  // loose wisps that stick out
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996, k = i % 5, [r, y] = rows[k + 1], c = Math.cos(a), s = Math.sin(a), l = 0.16 + 0.1 * Math.sin(i * 1.9);
    b.tri([c * r * 0.98 - s * 0.03, y, s * r * 0.98 + c * 0.03], [c * r * 0.98 + s * 0.03, y, s * r * 0.98 - c * 0.03], [c * (r + l), y - 0.16 - 0.1 * (i % 3), s * (r + l)], tone(k, i));
  }
  b.prism(0, 0, 0.055, 0.04, 2.85, 3.5, 5, '#685038', '#685038', true);
  return softened(b.toGeometry());
}

// Kind 4: Chicken run with wooden coop, wire-frame fence & pecking hens (курник / загорожа)
function buildChickenRunGeo() {
  const b = new PropBuilder();
  const hl = 1.9, hw = 1.3;
  // Scratched pale earth floor inside the pen
  b.box(0, 0.03, 0, hl * 2 - 0.1, 0.08, hw * 2 - 0.1, '#a68e68', '#b49c74');
  // Corner & intermediate wooden fence posts
  const postPts = [
    [-hl, -hw], [0, -hw], [hl, -hw],
    [hl, 0], [hl, hw], [0, hw],
    [-hl, hw], [-hl, 0],
  ];
  for (const [px, pz] of postPts) b.box(px, 0.72, pz, 0.08, 1.55, 0.08, '#6c563e');
  // Top & mid rails around perimeter
  for (const h of [0.22, 0.85, 1.42]) {
    b.box(0, h, -hw, hl * 2, 0.045, 0.04, '#868b86');
    b.box(0, h, hw, hl * 2, 0.045, 0.04, '#868b86');
    b.box(-hl, h, 0, 0.04, 0.045, hw * 2, '#868b86');
    b.box(hl, h, 0, 0.04, 0.045, hw * 2, '#868b86');
  }
  // Thin vertical wire-mesh pickets (lightweight suggestion of chicken wire)
  for (let x = -hl + 0.45; x < hl; x += 0.55) {
    b.box(x, 0.78, -hw, 0.025, 1.25, 0.025, '#9ea49e');
    b.box(x, 0.78, hw, 0.025, 1.25, 0.025, '#9ea49e');
  }
  // Small wooden chicken coop at one end of the run
  b.box(-1.15, 0.58, -0.42, 1.25, 1.05, 1.15, '#9a7a56', '#7b6144');
  b.box(-0.51, 0.30, -0.42, 0.05, 0.42, 0.32, '#2d241c'); // coop door
  b.quad([-1.85, 1.08, -1.08], [-0.45, 1.08, -1.08], [-0.45, 1.38, 0.24], [-1.85, 1.38, 0.24], '#7c8280'); // shed roof
  // Wooden feed trough
  b.box(0.85, 0.14, 0.55, 0.85, 0.18, 0.22, '#7d5f42', '#d2b45a');
  // 5 tiny white & russet pecking hens!
  const hens = [
    [0.2, 0.2, '#f2efe8'], [0.65, -0.35, '#b86132'], [1.15, 0.15, '#f0ece2'],
    [-0.1, 0.72, '#9e522c'], [0.95, -0.72, '#ece8de'],
  ];
  for (const [hx, hz, hcol] of hens) {
    b.box(hx, 0.22, hz, 0.26, 0.20, 0.16, hcol);
    b.box(hx + 0.13, 0.34, hz, 0.10, 0.12, 0.10, hcol);
    b.box(hx + 0.16, 0.41, hz, 0.06, 0.05, 0.04, '#c83428'); // tiny red comb
  }
  return b.toGeometry();
}

// Kind 5: Elevated solar water tank & summer shower booth (бак для води / літній душ)
function buildWaterTankGeo() {
  const b = new PropBuilder();
  const hs = 0.58;
  // 4 angle-iron steel legs up to 2.35m
  for (const sx of [-hs, hs]) {
    for (const sz of [-hs, hs]) {
      b.box(sx, 1.15, sz, 0.07, 2.45, 0.07, '#4c545a');
    }
  }
  // Cross braces
  b.box(0, 2.28, -hs, hs * 2, 0.07, 0.07, '#4c545a');
  b.box(0, 2.28, hs, hs * 2, 0.07, 0.07, '#4c545a');
  b.box(-hs, 2.28, 0, 0.07, 0.07, hs * 2, '#4c545a');
  b.box(hs, 2.28, 0, 0.07, 0.07, hs * 2, '#4c545a');
  // Corrugated/wooden summer-shower privacy cabin underneath (3 sides + door)
  b.box(0, 1.10, -hs + 0.03, hs * 1.92, 1.92, 0.06, '#5c856d');
  b.box(-hs + 0.03, 1.10, 0, 0.06, 1.92, hs * 1.92, '#547b64');
  b.box(hs - 0.03, 1.10, 0, 0.06, 1.92, hs * 1.92, '#547b64');
  b.box(-0.08, 1.08, hs - 0.03, hs * 1.65, 1.85, 0.06, '#659076');
  // Dark solar-heated metal water tank sitting on top (classic black/dark-blue Bessarabian tank!)
  b.box(0, 2.72, 0, 1.24, 0.78, 1.24, '#2f3840', '#3d4750');
  b.prism(0, 0, 0.16, 0.16, 3.10, 3.22, 6, '#566068', '#566068'); // top filler cap
  return b.toGeometry();
}

// Kind 6: Laundry line with T-posts and hanging clothes (білизна на мотузці)
function buildLaundryGeo() {
  const b = new PropBuilder();
  const hl = 2.25;
  // Two painted metal T-posts
  for (const x of [-hl, hl]) {
    b.box(x, 0.98, 0, 0.065, 2.12, 0.065, '#4b7a5d');
    b.box(x, 1.98, 0, 0.06, 0.06, 0.72, '#4b7a5d');
  }
  // Two taut lines between T-bars
  for (const z of [-0.26, 0.26]) {
    b.box(0, 1.96, z, hl * 2, 0.025, 0.025, '#d6d4cc');
  }
  // Hanging bedsheets, shirts & towels (crisp slightly billowed rectangles)
  const items = [
    [-1.45, -0.26, 1.05, 1.05, '#f2f0ea'], // white bedsheet
    [-0.25, -0.26, 0.65, 0.72, '#7ba4cc'], // pale blue shirt
    [0.75, -0.26, 0.52, 0.62, '#d88894'],  // soft rose blouse
    [1.55, -0.26, 0.55, 0.78, '#e8e2c8'],  // cream towel
    [-0.85, 0.26, 0.95, 0.92, '#c8dce8'],  // light blue sheet
    [0.55, 0.26, 0.62, 0.68, '#f0eee8'],   // white shirt
    [1.35, 0.26, 0.48, 0.56, '#7da882'],   // sage towel
  ];
  for (const [ix, iz, w, h, col] of items) {
    const sway = (ix > 0 ? 0.09 : 0.06);
    b.quad(
      [ix - w * 0.5, 1.94, iz],
      [ix + w * 0.5, 1.94, iz],
      [ix + w * 0.5, 1.94 - h, iz + sway],
      [ix - w * 0.5, 1.94 - h, iz + sway],
      col,
    );
  }
  return b.toGeometry();
}

// Plants of the front gardens (scripts/frontyards.py). Blossoms are white and take the tint of the instance.
function plant(b, stems) {
  for (const [x, z, r, y0, y1, n, hex, top] of stems) {
    const at = (t) => y0 + (y1 - y0) * t;
    b.prism(x, z, r * 0.6, r, y0, at(0.42), n, hex, hex, false);
    if (r > 0.3) { b.prism(x, z, r, r * 0.86, at(0.42), at(0.7), n, top || hex, hex, false); b.prism(x, z, r * 0.86, r * 0.42, at(0.7), y1, n, top || hex, top || hex); } // bushes are round
    else b.prism(x, z, r, r * 0.55, at(0.42), y1, n, top || hex, top || hex);
  }
}
// Kind 7: rose bush
function buildRoseGeo() {
  const b = new PropBuilder();
  plant(b, [[0, 0, 0.27, 0.05, 0.62, 6, '#3f6630', '#4f7a39'], [0.2, 0.12, 0.17, 0.05, 0.45, 5, '#466e34', '#587f3e']]);
  for (const [x, y, z, s] of [[0.05, 0.68, 0.02, 0.1], [-0.18, 0.55, 0.1, 0.085], [0.2, 0.52, 0.2, 0.085], [0.12, 0.6, -0.16, 0.08], [-0.1, 0.62, -0.14, 0.075], [-0.24, 0.42, -0.06, 0.07]]) b.box(x, y, z, s, s * 0.8, s, '#ffffff');
  return b.toGeometry();
}
// Kind 8: mallows and other tall flowers by the wall
function buildTallGeo() {
  const b = new PropBuilder();
  plant(b, [[0, 0, 0.24, 0.02, 0.34, 6, '#4a7336', '#5d8745']]);
  for (const [x, z, h] of [[0.02, 0.03, 1.45], [0.16, -0.08, 1.2], [-0.15, 0.09, 1.05]]) {
    b.box(x, h / 2, z, 0.025, h, 0.025, '#5e8045');
    for (let k = 0; k < 5; k++) b.box(x + (k % 2 ? 0.045 : -0.045), h * (0.42 + 0.13 * k), z + (k % 3 - 1) * 0.04, 0.11 - k * 0.012, 0.08, 0.11 - k * 0.012, '#ffffff');
  }
  return b.toGeometry();
}
// Kind 9: a low row of marigolds or petunias
function buildLowGeo() {
  const b = new PropBuilder();
  for (let k = 0; k < 4; k++) {
    const x = -0.36 + k * 0.24, z = (k % 2 - 0.5) * 0.1;
    plant(b, [[x, z, 0.13, 0.0, 0.2 + (k % 3) * 0.03, 5, '#426a2f', '#527c39']]);
    b.box(x + 0.03, 0.25, z, 0.09, 0.05, 0.09, '#ffffff');
    b.box(x - 0.06, 0.22, z + 0.06, 0.07, 0.05, 0.07, '#ffffff');
  }
  return b.toGeometry();
}
// Kind 10: lilac or snowball bush
function buildBushGeo() {
  const b = new PropBuilder();
  plant(b, [[0, 0, 0.55, 0.1, 1.55, 7, '#48713a', '#5b8745'], [0.42, 0.2, 0.36, 0.1, 1.15, 6, '#416834', '#537d40'], [-0.34, 0.3, 0.34, 0.1, 1.25, 6, '#4c763c', '#5f8b49'], [0.05, -0.42, 0.33, 0.1, 1.05, 6, '#456d37', '#588344']]);
  for (const [x, y, z] of [[0.3, 1.32, 0.1], [-0.3, 1.3, 0.2], [0.05, 1.62, 0.0], [0.48, 0.98, 0.42], [-0.15, 1.12, -0.5]]) b.prism(x, z, 0.07, 0.02, y - 0.1, y + 0.12, 5, '#ffffff', '#ffffff');
  return b.toGeometry();
}

export function createYardProps(data, height) {
  const group = new THREE.Group();
  const sharedMat = lambert();
  const emptyObj = new THREE.Object3D();

  // 1. Spatially bucketed vine pergolas & flower beds with distance LOD (fast centre & overview!)
  const pergCells = new Map();
  const bedCells = new Map();
  const getCell = (map, x, z) => {
    const cx = Math.floor(x / PROP_CELL), cz = Math.floor(z / PROP_CELL);
    const key = `${cx}|${cz}`;
    let m = map.get(key);
    if (!m) {
      m = { cx: (cx + 0.5) * PROP_CELL, cz: (cz + 0.5) * PROP_CELL, mesher: new Mesher(), vines: { roof: [], fringe: [] } };
      map.set(key, m);
    }
    return m;
  };

  const existingPergolas = data.pergolas || [];
  for (let i = 0; i < existingPergolas.length; i++) {
    const [x, z, L, W, ang] = existingPergolas[i];
    addVinePergola(x, z, L, W, ang, i % 3, height, getCell(pergCells, x, z).mesher, i, getCell(pergCells, x, z).vines);
  }

  const extraPergolas = data.ypergolas || [];
  for (let i = 0; i < extraPergolas.length; i++) {
    const [x, z, L, W, ang, variant] = extraPergolas[i];
    let clash = false;
    for (let j = 0; j < existingPergolas.length; j++) {
      const dx = x - existingPergolas[j][0], dz = z - existingPergolas[j][1];
      if (dx * dx + dz * dz < 30.25) { clash = true; break; }
    }
    if (!clash) addVinePergola(x, z, L, W, ang, variant, height, getCell(pergCells, x, z).mesher, i + 500, getCell(pergCells, x, z).vines);
  }

  const ybeds = data.ybeds || [];
  for (let i = 0; i < ybeds.length; i++) {
    const b = ybeds[i];
    addFlowerBed(b, height, getCell(bedCells, b[0], b[1]).mesher);
  }

  const roofGeo = vineRoof(), fringeGeo = vineFringe();
  for (const { cx, cz, mesher, vines } of pergCells.values()) {
    if (!mesher.p.length) continue;
    const mesh = mesher.build(sharedMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Offset mesh into cell-local X/Z? No, world vertices stay world-space; use LOD at (cx,0,cz) with child offset (-cx,0,-cz)
    mesh.position.set(-cx, 0, -cz);
    const lod = new THREE.LOD();
    lod.position.set(cx, 0, cz);
    const whole = new THREE.Group();
    whole.add(mesh);
    vineMeshes(vines.roof, roofGeo, cx, cz, whole);
    vineMeshes(vines.fringe, fringeGeo, cx, cz, whole);
    lod.addLevel(whole, 0);
    lod.addLevel(emptyObj.clone(), LITE ? 480 : 920);
    group.add(lod);
  }

  for (const { cx, cz, mesher } of bedCells.values()) {
    if (!mesher.p.length) continue;
    const mesh = mesher.build(sharedMat);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.position.set(-cx, 0, -cz);
    const lod = new THREE.LOD();
    lod.position.set(cx, 0, cz);
    lod.addLevel(mesh, 0);
    lod.addLevel(emptyObj.clone(), LITE ? 260 : 540);
    group.add(lod);
  }

  // 2. Spatial-LOD instanced yard props (wells, benches, woodpiles, haystacks, chicken runs, water tanks, laundry)
  const propGeos = [
    buildWellGeo(),       // 0
    buildBenchGeo(),      // 1
    buildWoodpileGeo(),   // 2
    buildHaystackGeo(),   // 3
    buildChickenRunGeo(), // 4
    buildWaterTankGeo(),  // 5
    buildLaundryGeo(),    // 6
    buildRoseGeo(),       // 7
    buildTallGeo(),       // 8
    buildLowGeo(),        // 9
    buildBushGeo(),       // 10
  ];

  // Subtle variant tints per prop kind (benches painted blue/green/wood/terracotta; others gentle variation)
  const propTints = [
    ['#ffffff', '#f5f0e6', '#eef2f5', '#f2e8dc'], // 0 well
    ['#4f80a8', '#4b825e', '#a67b50', '#9e5642'], // 1 bench (classic painted village benches!)
    ['#ffffff', '#f4ece2', '#ede4d8', '#faf2e6'], // 2 woodpile
    ['#ffffff', '#f6edd4', '#ebe2c6', '#fff6dc'], // 3 haystack
    ['#ffffff', '#f4efe6', '#ece8df', '#f7f1e6'], // 4 chicken run
    ['#ffffff', '#dde8f2', '#e4ece6', '#f0e6dc'], // 5 water tank / shower
    ['#ffffff', '#f6f6f2', '#eef2f6', '#faf4ee'], // 6 laundry line
    ['#ff5a68', '#ffb3c0', '#fff6e6', '#ffd23c'], // 7 roses
    ['#ff9ccb', '#e56ab0', '#ffffff', '#c78aff'], // 8 mallows
    ['#ffa21f', '#ff7a1c', '#e85ab8', '#ffe14a'], // 9 marigolds, petunias
    ['#d5b4ff', '#ffffff', '#e2c4ff', '#ffffff'], // 10 lilac, snowball
  ];

  const buckets = new Map();
  const yprops = data.yprops || [];
  for (let i = 0; i < yprops.length; i++) {
    const [x, z, ang, kind, variant] = yprops[i];
    if (kind < 0 || kind >= propGeos.length) continue;
    // Keep tall freestanding props (haystacks, tanks, laundry) clear of existing build.py pergolas
    if (kind === 3 || kind === 5 || kind === 6) {
      let clash = false;
      for (let j = 0; j < existingPergolas.length; j++) {
        const dx = x - existingPergolas[j][0], dz = z - existingPergolas[j][1];
        if (dx * dx + dz * dz < 18.0) { clash = true; break; }
      }
      if (clash) continue;
    }
    const cx = Math.floor(x / PROP_CELL);
    const cz = Math.floor(z / PROP_CELL);
    const key = `${kind}|${cx}|${cz}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push([x, z, ang, variant]);
  }

  const propMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // only the blossoms take the colour of the plant, the leaves stay green
  const plantMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  plantMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor = color.rgb;\n#ifdef USE_INSTANCING_COLOR\nvColor *= min(color.r, min(color.g, color.b)) > 0.9 ? instanceColor.rgb : vec3(0.85 + 0.15 * instanceColor.g);\n#endif');
  };
  plantMat.userData.leaf = true;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (const [key, list] of buckets) {
    const parts = key.split('|');
    const kind = +parts[0];
    const cellX = (+parts[1] + 0.5) * PROP_CELL;
    const cellZ = (+parts[2] + 0.5) * PROP_CELL;
    const n = list.length;

    const mesh = new THREE.InstancedMesh(propGeos[kind], kind > 6 ? plantMat : propMat, n);
    const ground = new Float32Array(n);
    const base = new Float32Array(n);
    const tints = propTints[kind];

    for (let i = 0; i < n; i++) {
      const [x, z, ang, variant] = list[i];
      const y = height(x, z);
      const s = kind === 3 ? (0.85 + (variant % 4) * 0.11) : (0.94 + (variant % 3) * 0.06);
      dummy.position.set(x - cellX, y - 0.04, z - cellZ);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.set(tints[variant % tints.length]);
      mesh.setColorAt(i, color);
      ground[i] = y;
      base[i] = y - 0.04;
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    // Cast shadows on prominent structures (wells, haystacks, water tanks, woodpiles)
    mesh.castShadow = (kind === 0 || kind === 2 || kind === 3 || kind === 5);
    mesh.receiveShadow = true;

    relief.push({ mesh, base, ground });

    const lod = new THREE.LOD();
    lod.position.set(cellX, 0, cellZ);
    lod.addLevel(mesh, 0);
    const hideAt = (kind === 0 || kind === 3 || kind === 5) ? PROP_HIDE_TALL : PROP_HIDE_SMALL;
    lod.addLevel(emptyObj.clone(), hideAt);
    lod.userData.summer = kind > 6; // under the snow there are no flowers (main.js)
    group.add(lod);
  }

  return group;
}
