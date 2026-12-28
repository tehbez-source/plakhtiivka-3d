// Procedural, mipmapped building textures (zero external assets, zero distant shimmering).
import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tileable value noise grid sampled bilinearly with smoothstep.
function makeNoise(period, seed) {
  const rnd = mulberry32(seed);
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  return (u, v) => {
    const x = ((u % 1) + 1) % 1 * period;
    const y = ((v % 1) + 1) % 1 * period;
    const x0 = Math.floor(x) % period, y0 = Math.floor(y) % period;
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    const fx = x - Math.floor(x), fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = grid[y0 * period + x0], b = grid[y0 * period + x1];
    const c = grid[y1 * period + x0], d = grid[y1 * period + x1];
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  };
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function toTexture(canvas, srgb = true, repeat = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Convert tileable scalar heightfield [0..1] to an RGB normal map canvas.
function normalFromHeight(h, size, strength) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Smooth 3x3 Sobel kernel avoids noisy pixel-level aliasing.
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);
      const dx = (tr + 2 * r + br - tl - 2 * l - bl) * strength * 0.25;
      const dy = (bl + 2 * b + br - tl - 2 * t - tr) * strength * 0.25;
      // Three.js tangent-space normal: +X right, +Y up (canvas y goes down, so +dy is up).
      let nx = -dx, ny = dy, nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// 1. Corrugated asbestos-cement slate ("шифер"): 3.6m wide x 3.1m up-slope.
//    24 sinusoidal waves (0.15m pitch), 2 sheet courses (1.55m), 3 sheets across.
function buildSlateTextures() {
  const S = 512;
  const h = new Float32Array(S * S);
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const nBroad = makeNoise(6, 101), nMed = makeNoise(24, 102), nFine = makeNoise(96, 103);
  const sheetTone = [0.97, 1.02, 0.99, 1.01, 0.96, 1.03];

  for (let y = 0; y < S; y++) {
    const v = 1 - y / S; // 0 at bottom eave, 1 at top
    const course = Math.floor(v * 2) % 2;
    const cv = (v * 2) % 1; // 0 right above overlap lip, 1 at top of sheet
    // Soft shadow right below the overlapping upper sheet lip (at cv near 1)
    const lapDist = Math.min(cv, 1 - cv);
    const lapShadow = cv > 0.965 ? 0.72 + 0.28 * (1 - (cv - 0.965) / 0.035) : (cv < 0.025 ? 0.88 + 0.12 * (cv / 0.025) : 1.0);
    const lapH = cv > 0.97 ? -0.18 * ((cv - 0.97) / 0.03) : 0;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 24);
      const colSheet = Math.floor(u * 3) % 3;
      const sTone = sheetTone[course * 3 + colSheet];
      // Subtle vertical seam between side-by-side sheets
      const su = (u * 3) % 1;
      const seam = (su < 0.012 || su > 0.988) ? 0.92 : 1.0;

      const weather = (nBroad(u, v) - 0.5) * 0.12 + (nMed(u, v) - 0.5) * 0.07 + (nFine(u, v) - 0.5) * 0.035;
      // Subtle lichen / moss warmth variation in crevices
      const troughAO = 0.87 + 0.17 * wave;
      const val = Math.max(0.55, Math.min(1.08, troughAO * lapShadow * seam * sTone + weather));
      const warm = (nBroad(u + 0.37, v + 0.21) - 0.5) * 0.04;
      const r = Math.min(255, Math.round(val * (1 + warm) * 244));
      const g = Math.min(255, Math.round(val * (1 + warm * 0.3) * 244));
      const b = Math.min(255, Math.round(val * (1 - warm) * 242));

      const idx = (y * S + x) * 4;
      d[idx] = r; d[idx + 1] = g; d[idx + 2] = b; d[idx + 3] = 255;
      h[y * S + x] = wave * 0.78 + lapH + (nMed(u, v) - 0.5) * 0.06;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: toTexture(c, true, true),
    normalMap: toTexture(normalFromHeight(h, S, 3.2), false, true),
  };
}

// 2. Metal tile / profiled metal ("металочерепиця" / "профнастил"): 2.88m x 2.8m.
//    16 vertical ribs (0.18m pitch), 8 horizontal tile steps (0.35m pitch).
function buildMetalTextures() {
  const S = 512;
  const h = new Float32Array(S * S);
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const nSoft = makeNoise(8, 201);

  for (let y = 0; y < S; y++) {
    const v = 1 - y / S;
    const stepV = (v * 8) % 1;
    // Crisp horizontal shadow lip at bottom of each metal-tile wave
    const stepShadow = stepV < 0.11 ? 0.76 + 0.24 * (stepV / 0.11) : 1.0;
    const stepH = stepV < 0.09 ? -0.22 * (1 - stepV / 0.09) : (stepV * 0.12);
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const w = (u * 16) % 1;
      // Smooth trapezoidal / scalloped metal rib profile
      const rib = Math.pow(0.5 - 0.5 * Math.cos(w * Math.PI * 2), 0.7);
      const subtle = (nSoft(u, v) - 0.5) * 0.03;
      const shade = Math.max(0.62, Math.min(1.06, (0.90 + 0.13 * rib) * stepShadow + subtle));
      const vByte = Math.min(255, Math.round(shade * 246));
      const idx = (y * S + x) * 4;
      d[idx] = vByte; d[idx + 1] = vByte; d[idx + 2] = vByte; d[idx + 3] = 255;
      h[y * S + x] = rib * 0.75 + stepH;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: toTexture(c, true, true),
    normalMap: toTexture(normalFromHeight(h, S, 3.6), false, true),
  };
}

// 3. Bessarabian textured "шуба" pebble-dash / limewashed plaster: 4.0m x 4.0m.
function buildPlasterTextures() {
  const S = 512;
  const h = new Float32Array(S * S);
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const n1 = makeNoise(6, 301), n2 = makeNoise(18, 302), n3 = makeNoise(56, 303), n4 = makeNoise(128, 304);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const broad = (n1(u, v) - 0.5) * 0.065;
      const trowel = (n2(u, v) - 0.5) * 0.055;
      const pebble = (n3(u, v) - 0.5) * 0.075;
      const grain = (n4(u, v) - 0.5) * 0.04;
      const val = Math.max(0.78, Math.min(1.06, 0.96 + broad + trowel + pebble + grain));
      const warm = (n1(u + 0.5, v + 0.3) - 0.5) * 0.025;
      const idx = (y * S + x) * 4;
      d[idx] = Math.min(255, Math.round(val * (1 + warm) * 250));
      d[idx + 1] = Math.min(255, Math.round(val * 249));
      d[idx + 2] = Math.min(255, Math.round(val * (1 - warm) * 246));
      d[idx + 3] = 255;
      h[y * S + x] = 0.5 + trowel * 0.7 + pebble * 1.4 + grain * 0.7;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: toTexture(c, true, true),
    normalMap: toTexture(normalFromHeight(h, S, 2.2), false, true),
  };
}

// 4. Running-bond masonry (silicate brick, limestone ракушняк, rough plinth stone): 3.2m x 2.4m.
function buildMasonryTextures() {
  const S = 512;
  const h = new Float32Array(S * S);
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const cols = 12, rows = 16;
  const rnd = mulberry32(401);
  const blockTone = new Float32Array(cols * rows);
  const blockWarm = new Float32Array(cols * rows);
  for (let i = 0; i < blockTone.length; i++) {
    blockTone[i] = 0.91 + rnd() * 0.14;
    blockWarm[i] = (rnd() - 0.5) * 0.045;
  }
  const nGrain = makeNoise(64, 402), nBroad = makeNoise(8, 403);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    const ry = v * rows;
    const row = Math.floor(ry) % rows;
    const fy = ry - Math.floor(ry);
    const shift = (row % 2) * 0.5;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const rx = ((u * cols + shift) % cols + cols) % cols;
      const col = Math.floor(rx) % cols;
      const fx = rx - Math.floor(rx);

      // Soft mortar bevel (avoids aliasing at distance)
      const my = Math.min(fy, 1 - fy);
      const mx = Math.min(fx, 1 - fx);
      const mortY = Math.min(1, my / 0.085);
      const mortX = Math.min(1, mx / 0.055);
      const mort = Math.min(mortX, mortY);
      const smoothMort = mort * mort * (3 - 2 * mort);

      const bi = row * cols + col;
      const surface = (nGrain(u, v) - 0.5) * 0.07 + (nBroad(u, v) - 0.5) * 0.05;
      const brickShade = blockTone[bi] + surface;
      const val = Math.max(0.55, Math.min(1.08, 0.78 * (1 - smoothMort) + brickShade * smoothMort));
      const warm = blockWarm[bi] * smoothMort;

      const idx = (y * S + x) * 4;
      d[idx] = Math.min(255, Math.round(val * (1 + warm) * 246));
      d[idx + 1] = Math.min(255, Math.round(val * 245));
      d[idx + 2] = Math.min(255, Math.round(val * (1 - warm) * 242));
      d[idx + 3] = 255;
      h[y * S + x] = smoothMort * 0.75 + (nGrain(u, v) - 0.5) * 0.14;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: toTexture(c, true, true),
    normalMap: toTexture(normalFromHeight(h, S, 2.8), false, true),
  };
}

// 5. Window glass 2x2 UV atlas (512x512):
//    (0, 0) bottom-left: house T-casement + sheer tulle curtains
//    (1, 0) bottom-right: public 3-pane school/office window
//    (0, 1) top-left: Bessarabian glazed veranda 3x3 small-pane grid
//    (1, 1) top-right: dark attic / utility cross-pane
function buildGlassTexture() {
  const S = 512, Q = 256;
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');

  // Helper to paint base glass gradient (sky reflection top -> interior depth bottom)
  const paintPane = (ox, oy, topCol, midCol, botCol, curtainAlpha = 0) => {
    const g = ctx.createLinearGradient(ox, oy, ox + Q * 0.25, oy + Q);
    g.addColorStop(0, topCol);
    g.addColorStop(0.45, midCol);
    g.addColorStop(1, botCol);
    ctx.fillStyle = g;
    ctx.fillRect(ox, oy, Q, Q);

    // Soft diagonal sky sheen
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, Q, Q);
    ctx.clip();
    const sg = ctx.createLinearGradient(ox, oy, ox + Q, oy + Q);
    sg.addColorStop(0, 'rgba(215, 236, 255, 0.24)');
    sg.addColorStop(0.32, 'rgba(180, 212, 240, 0.06)');
    sg.addColorStop(0.55, 'rgba(255, 255, 255, 0.14)');
    sg.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(ox, oy, Q, Q);

    // Delicate parted white tulle curtains inside village house windows
    if (curtainAlpha > 0) {
      for (const side of [0, 1]) {
        const cg = ctx.createLinearGradient(ox + (side ? Q : 0), oy, ox + (side ? Q * 0.52 : Q * 0.48), oy);
        cg.addColorStop(0, `rgba(235, 238, 240, ${curtainAlpha})`);
        cg.addColorStop(0.65, `rgba(220, 226, 232, ${curtainAlpha * 0.45})`);
        cg.addColorStop(1, 'rgba(220, 226, 232, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        if (side === 0) {
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + Q * 0.42, oy);
          ctx.quadraticCurveTo(ox + Q * 0.26, oy + Q * 0.55, ox + Q * 0.36, oy + Q);
          ctx.lineTo(ox, oy + Q);
        } else {
          ctx.moveTo(ox + Q, oy);
          ctx.lineTo(ox + Q * 0.58, oy);
          ctx.quadraticCurveTo(ox + Q * 0.74, oy + Q * 0.55, ox + Q * 0.64, oy + Q);
          ctx.lineTo(ox + Q, oy + Q);
        }
        ctx.closePath();
        ctx.fill();
      }
      // Subtle lower sill geranium/shadow glow
      const bg = ctx.createLinearGradient(ox, oy + Q * 0.78, ox, oy + Q);
      bg.addColorStop(0, 'rgba(18, 26, 34, 0)');
      bg.addColorStop(1, 'rgba(14, 20, 28, 0.45)');
      ctx.fillStyle = bg;
      ctx.fillRect(ox, oy + Q * 0.78, Q, Q * 0.22);
    }

    // Inner dark reveal shadow around perimeter
    ctx.strokeStyle = 'rgba(15, 22, 30, 0.58)';
    ctx.lineWidth = 14;
    ctx.strokeRect(ox + 3, oy + 3, Q - 6, Q - 6);
    ctx.restore();
  };

  const mullion = (x, y, w, h, col = '#eae8e2') => {
    ctx.fillStyle = 'rgba(12, 18, 26, 0.42)';
    ctx.fillRect(x + 2, y + 3, w, h);
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  };

  // Note: Canvas y=0 is UV v=1 (top). So:
  // Top-left canvas (0, 0) -> UV u=[0..0.5], v=[0.5..1] => VERANDA
  // Authentic Plakhtiivka wooden veranda glazing: upper transom + narrow vertical muntin bars (cf. olx/YlLw0_08.jpg, 11unjB_02.jpg)
  paintPane(0, 0, '#7299b8', '#3c5a72', '#1b2b39', 0.24);
  const vTransY = Math.round(Q * 0.28);
  mullion(0, vTransY - 5, Q, 10, '#f2f0ea');
  for (let i = 1; i <= 4; i++) {
    mullion(Math.round(Q * i / 5) - 4, vTransY, 8, Q - vTransY, '#f2f0ea');
  }
  for (let i = 1; i <= 2; i++) {
    mullion(Math.round(Q * i / 3) - 4, 0, 8, vTransY, '#f2f0ea');
  }
  ctx.strokeStyle = '#f2f0ea';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, Q - 10, Q - 10);

  // Top-right canvas (Q, 0) -> UV u=[0.5..1], v=[0.5..1] => ATTIC / SHED
  paintPane(Q, 0, '#445a6e', '#222f3c', '#10171f', 0);
  mullion(Q + Q / 2 - 5, 0, 10, Q, '#d6d2c8');
  mullion(Q, Q / 2 - 5, Q, 10, '#d6d2c8');

  // Bottom-left canvas (0, Q) -> UV u=[0..0.5], v=[0..0.5] => HOUSE T-CASEMENT
  paintPane(0, Q, '#5d85a8', '#2c445a', '#121c26', 0.32);
  const transY = Q + Math.round(Q * 0.30);
  mullion(0, transY - 6, Q, 12, '#f2f0ea');
  mullion(Q / 2 - 6, transY, 12, Q - (transY - Q), '#f2f0ea');
  ctx.strokeStyle = '#eceae3';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, Q + 5, Q - 10, Q - 10);

  // Bottom-right canvas (Q, Q) -> UV u=[0.5..1], v=[0..0.5] => PUBLIC 3-PANE
  paintPane(Q, Q, '#6b91b0', '#344e66', '#16222e', 0.14);
  const pTransY = Q + Math.round(Q * 0.28);
  mullion(Q, pTransY - 5, Q, 10, '#f4f3ee');
  mullion(Q + Math.round(Q / 3) - 5, Q, 10, Q, '#f4f3ee');
  mullion(Q + Math.round(2 * Q / 3) - 5, Q, 10, Q, '#f4f3ee');
  ctx.strokeStyle = '#f4f3ee';
  ctx.lineWidth = 10;
  ctx.strokeRect(Q + 5, Q + 5, Q - 10, Q - 10);

  return toTexture(c, true, false);
}

let cached = null;

export function getHouseMaterials() {
  if (cached) return cached;
  const slateTex = buildSlateTextures();
  const metalTex = buildMetalTextures();
  const plasterTex = buildPlasterTextures();
  const masonryTex = buildMasonryTextures();
  const glassMap = buildGlassTexture();

  cached = {
    slate: new THREE.MeshLambertMaterial({
      vertexColors: true,
      map: slateTex.map,
      normalMap: slateTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      side: THREE.DoubleSide,
    }),
    metal: new THREE.MeshPhongMaterial({
      vertexColors: true,
      map: metalTex.map,
      normalMap: metalTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      shininess: 42,
      specular: new THREE.Color('#5a6874'),
      side: THREE.DoubleSide,
    }),
    plaster: new THREE.MeshLambertMaterial({
      vertexColors: true,
      map: plasterTex.map,
      normalMap: plasterTex.normalMap,
      normalScale: new THREE.Vector2(0.4, 0.4),
      side: THREE.DoubleSide,
    }),
    masonry: new THREE.MeshLambertMaterial({
      vertexColors: true,
      map: masonryTex.map,
      normalMap: masonryTex.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      side: THREE.DoubleSide,
    }),
    trim: new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
    glass: new THREE.MeshPhongMaterial({
      vertexColors: true,
      map: glassMap,
      shininess: 115,
      specular: new THREE.Color('#cce2f5'),
      side: THREE.DoubleSide,
    }),
  };
  cached.glass.userData.glow = true; // lit in the evening (snow.js)
  return cached;
}

// Inset atlas UV coordinates (prevents mipmap bleeding between quadrants).
export const GLASS_UV = {
  house:   [[0.012, 0.012], [0.488, 0.012], [0.488, 0.488], [0.012, 0.488]],
  public:  [[0.512, 0.012], [0.988, 0.012], [0.988, 0.488], [0.512, 0.488]],
  veranda: [[0.012, 0.512], [0.488, 0.512], [0.488, 0.988], [0.012, 0.988]],
  attic:   [[0.512, 0.512], [0.988, 0.512], [0.988, 0.988], [0.512, 0.988]],
};
