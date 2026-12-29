// Ordinary village buildings, outbuildings, farms, and public buildings of Plakhtiivka.
import { Mesher, frame } from './mesher.js';
import { LITE } from './device.js';
import { getHouseMaterials } from './house-textures.js';
import { buildLayoutIndex } from './house-layout.js';
import {
  UV_SCALE, tint, hash2, facePoint, faceQuad, faceLedge,
  addWindow, addDoor, addMainWalls, addRoof, addMansard, addChimney, addVeranda, addPorch,
  floorLevel,
} from './house-parts.js';

// Roof palette indices that correspond to painted metal tile / corrugated metal (others are asbestos-cement slate).
const METAL_ROOFS = new Set([4, 5, 6, 7, 8, 12, 13, 14, 15, 16]);
const metalRoof = (k) => METAL_ROOFS.has(k) || k >= 64; // scripts/buildings.py puts the measured shades of sheet there

const FRAME_COLS = ['#f5f3ec', '#f3f1ea', '#eeece4', '#4d82b0', '#3f765a', '#b6b1a4'];
const SHUTTER_COLS = ['#5b89b0', '#45765c', '#6c4d38', '#738b7d', '#4c6d8e', '#dfd5be'];
const PLINTH_COLS = ['#655a50', '#706d67', '#7b5848', '#5c6062', '#527067', '#5a6d7c'];
const VERANDA_WALLS = ['#b8b3a6', '#d6d1c6', '#8cb4cc', '#e5e0d4', '#9ec0b2', '#3a84bd'];
const DOOR_COLS = ['#5b3d2c', '#355c7a', '#3b664d', '#eae7df', '#f1efe8'];
const GABLE_WOOD = ['#cfd3d2', '#dfd5be', '#cfdce2', '#d7cbb4'];
// Classic Plakhtiivka blue-painted eave boards, bargeboards & gutters (cf. olx/11unjB_01/04, YlLw0_08/10/11, gr_135.jpg)
const BLUE_FASCIA = ['#2f7db8', '#3c8bc4', '#4c98cc', '#2772ad'];

// Walls of a farm building that has lost its roof: bare masonry, broken off at uneven heights.
function buildRuin(m, b) {
  const [x, z, L, W, ang, , , , , , gmin, gmax] = b;
  const f = frame(x, z, ang), floor = floorLevel(gmin, gmax), y0 = gmin - 0.5, h = hash2(x, z), t = 0.42;
  m.setGy(floor);
  const wall = (u0, v0, u1, v1, seed) => {
    const len = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.round(len / 5.5)), along = Math.abs(u1 - u0) > 0.1;
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n, p = f(u0 + (u1 - u0) * k, v0 + (v1 - v0) * k, 0);
      const top = 1.7 + (((h >>> ((i * 3 + seed) % 24)) & 7) / 7) * 1.1, col = tint('#b9b3a4', 0.93 + ((h >>> ((i + seed) % 20)) & 3) * 0.03);
      m.masonry.boxUV(p[0], p[2], along ? len / n : t, along ? t : len / n, ang, y0, floor + top, col, tint(col, 1.08), UV_SCALE.masonryU, UV_SCALE.masonryV, 0.88, 1.0);
    }
  };
  const l = L / 2 - t / 2, w = W / 2 - t / 2;
  wall(-l - t / 2, -w, l + t / 2, -w, 1);
  wall(-l - t / 2, w, l + t / 2, w, 5);
  wall(-l, -w + t / 2, -l, w - t / 2, 9);
  wall(l, -w + t / 2, l, w - t / 2, 13);
}

let groundAt = () => 0;
// Steps down from a door where the ground lies lower than the floor.
function doorSteps(m, f, ang, face, base, t, hw, floor) {
  const out = Math.sign(base) || 1, long = face[0] === 'v';
  const at = (d) => (long ? f(t, base + out * d, 0) : f(base + out * d, t, 0));
  const q = at(0.6), drop = floor - groundAt(q[0], q[2]), n = Math.min(6, Math.round(drop / 0.19));
  for (let i = 0; i < n; i++) {
    const deep = 0.55 + (n - 1 - i) * 0.0 + i * 0.27, p = at(deep / 2), top = floor - i * (drop / n);
    m.masonry.boxUV(p[0], p[2], long ? hw * 2 + 0.5 : deep, long ? deep : hw * 2 + 0.5, ang, floor - drop - 0.4, top, '#8f8b82', '#b5b1a7', UV_SCALE.masonryU, UV_SCALE.masonryV);
  }
}

function buildHouse(m, data, layout, b, idx) {
  if (b[6] === 4) { buildRuin(m, b); return; }
  // tie: 1 and 2 the -u and +u end runs into the next part of the house, 4 a wing or annex without its own entrance
  // span: width that sets the height of the roof (a wing wider than its house must not rise above it)
  // from `split` (metres from the middle) to the +u end the roof has the colour rc2
  const [x, z, L, W, ang, wh, roof, rc, wc, kind, gmin, gmax, inside, tie = 0, split = null, rc2 = 0, span = W] = b;
  const f = frame(x, z, ang);
  const floor = floorLevel(gmin, gmax);
  m.setGy(floor);
  const steps = (face, base, t, hw) => doorSteps(m, f, ang, face, base, t, hw, floor);

  const h = hash2(x, z);
  // the look of a house that was seen from the street (scripts/seen_from_street.py); of the others only the type is known
  const look = kind === 1 && data.looks?.[idx] || null;
  const varK = 0.955 + ((h & 31) / 31) * 0.09; // subtle +/-4.5% per-building brightness variation
  // Authentic Plakhtiivka village plaster: ~38% classic grey/warm-grey pebble-dash ("шуба") as in olx/11unjB & YlLw0
  const greyShuba = kind === 1 && !look && ((h >>> 6) % 10 < 4);
  const wallCol = look?.wall ? look.wall : greyShuba
    ? tint(['#b5afa2', '#aba69a', '#bfb9ac', '#a6a399'][(h >>> 2) & 3], varK)
    : tint(data.walls[wc] || '#ebe6da', varK);
  const roofCol = tint(data.roofs[rc] || '#8f938f', 0.96 + (((h >>> 5) & 31) / 31) * 0.08);
  const isMetal = metalRoof(rc);
  const roofM = isMetal ? m.metal : m.slate;
  const rsu = isMetal ? UV_SCALE.metalU : UV_SCALE.slateU;
  const rsv = isMetal ? UV_SCALE.metalV : UV_SCALE.slateV;

  // Choose wall material: plaster ("шуба") vs brick/stone masonry
  let useMasonry = false;
  if (look) useMasonry = !!(look.stone || look.brick);
  else if (kind === 2) useMasonry = true;
  else if (kind === 3) useMasonry = wh > 4.5 || (h % 3 === 0);
  else if (kind === 0) useMasonry = (h % 9) < 5;
  else useMasonry = !greyShuba && ((h % 9) < 2);

  const wallM = useMasonry ? m.masonry : m.plaster;
  const wsu = useMasonry ? UV_SCALE.masonryU : UV_SCALE.plasterU;
  const wsv = useMasonry ? UV_SCALE.masonryV : UV_SCALE.plasterV;

  const y0 = gmin - 0.45 - (gmax - gmin) * 2;
  const e = floor + wh;
  const l = L / 2, w = W / 2;
  const o = inside ? (kind === 1 ? 0.42 : (kind === 3 ? 0.46 : 0.24)) : 0.16;
  const ogFree = inside ? (kind === 1 ? 0.36 : (kind === 3 ? 0.40 : 0.20)) : 0.14;
  const og = [tie & 1 ? 0 : ogFree, tie & 2 ? 0 : ogFree];
  const freeEnd = (s) => !(tie & (s > 0 ? 2 : 1));
  const rise = look?.mansard ? Math.min(W * 0.36, 4) : Math.min(Math.max(span * (kind === 2 ? 0.22 : 0.32), 0.7), 3.3);
  const shedRise = Math.min(Math.max(W * 0.16, 0.45), 1.35);

  const frameCol = look?.frame ? look.frame : kind === 1 ? FRAME_COLS[(h >>> 10) % FRAME_COLS.length] : '#f4f3ee';
  const trimLight = greyShuba ? tint(wallCol, 1.12) : '#f1efe8';
  // Blue-painted eave boards & bargeboards on ~48% of traditional slate/tile village houses (cf. olx photos & gr_135.jpg)
  const blueEave = !look?.trim && inside && kind === 1 && !isMetal && ((h >>> 22) % 10 < 5);
  const fasciaCol = look?.trim ? look.trim : isMetal
    ? (kind === 1 && (h & 64) ? tint(roofCol, 0.85) : '#f1efe8')
    : (kind === 1 ? (blueEave ? BLUE_FASCIA[(h >>> 24) & 3] : ((h & 128) ? '#f1efe8' : '#7a6858')) : (kind === 3 ? '#f1efe8' : '#6c6258'));
  const soffitCol = tint(fasciaCol, 0.78);
  const ridgeCol = isMetal ? tint(roofCol, 0.88) : tint(roofCol, 1.08);
  const fasciaH = kind === 1 ? 0.17 : (kind === 3 ? 0.20 : 0.11);

  // Contrasting wood-board gable pediment on ~25% of traditional slate gable houses (cf. gr_135.jpg)
  const boardGable = !look && inside && kind === 1 && roof === 0 && !isMetal && ((h >>> 13) % 4 === 0);
  const gableCol = look?.gable ? look.gable : boardGable ? GABLE_WOOD[(h >>> 16) % GABLE_WOOD.length] : wallCol;

  // 1. Main walls + gable/shed wall infill
  addMainWalls(wallM, f, l, w, y0, e, look?.mansard ? 9 : roof, rise, shedRise, wallCol, wsu, wsv, wallM, gableCol);

  // 2. 3D Roof with fascia, soffits, bargeboards, and ridge/hip caps
  if (look?.mansard) addMansard(wallM, roofM, m.trim, f, l, w, e, rise, o, og, gableCol, roofCol, rsu, rsv, wsu, wsv, fasciaCol, ridgeCol, fasciaH);
  else addRoof(roofM, m.trim, f, l, w, e, roof, rise, shedRise, o, og, roofCol, rsu, rsv, fasciaCol, soffitCol, ridgeCol, fasciaH,
    split === null ? null : metalRoof(rc2)
      ? { u: split, mesh: m.metal, col: tint(data.roofs[rc2], 1), su: UV_SCALE.metalU, sv: UV_SCALE.metalV }
      : { u: split, mesh: m.slate, col: tint(data.roofs[rc2], 1), su: UV_SCALE.slateU, sv: UV_SCALE.slateV });

  if (!inside) return;

  // 3. 4-sided stepped masonry plinth (цоколь) with top water-table cap
  const plinthH = kind === 3 ? 0.68 : (kind === 1 ? (0.46 + ((h >>> 18) % 3) * 0.08) : (kind === 2 ? 0.42 : 0.28));
  const plinthCol = kind === 3 ? '#624b42' : (kind === 0 ? '#747068' : PLINTH_COLS[(h >>> 15) % PLINTH_COLS.length]);
  m.masonry.boxUV(x, z, L + 0.12, W + 0.12, ang, y0, floor + plinthH, plinthCol, tint(plinthCol, 1.18), UV_SCALE.masonryU, UV_SCALE.masonryV, 0.9, 1.0);

  // --- OUTBUILDINGS / SHEDS (kind === 0) ---
  if (kind === 0) {
    if (L > 2.6) {
      const doorCol = (h & 1) ? '#6b5342' : '#58695f';
      const doorFace = (h & 2) ? 'v+' : 'v-';
      steps(doorFace, doorFace === 'v+' ? w : -w, 0, 0.52);
      addDoor(m.detail, m.glass, f, doorFace, doorFace === 'v+' ? w : -w, 0, floor + 0.05, Math.min(1.85, wh - 0.35), 0.52, doorCol, '#d8d3c6', false);
      if (L >= 5.0 && wh >= 2.2) {
        const winOff = Math.min(L * 0.28, 2.2);
        const ya = floor + Math.min(1.25, wh - 0.95);
        addWindow(m.detail, m.glass, f, doorFace, doorFace === 'v+' ? w : -w, winOff, ya, ya + 0.68, 0.40, 'attic', {
          frameCol: '#dcd8cc', sillCol: '#c8c3b6', shutterCol: null, lintel: false, pediment: false,
        });
      }
    }
    return;
  }

  // --- FARM BUILDINGS / BARNS (kind === 2) ---
  if (kind === 2) {
    // Structural pilasters along long sides
    const pStep = 5.5;
    const pn = Math.max(2, Math.floor(L / pStep));
    for (let i = 0; i <= pn; i++) {
      const u = -l + 0.3 + (L - 0.6) * (i / pn);
      for (const s of [-1, 1]) {
        const pp = f(u, s * (w + 0.06), 0);
        m.detail.box(pp[0], pp[2], 0.32, 0.14, ang, floor + plinthH, e - 0.06, tint(wallCol, 0.92));
      }
    }
    // Clerestory barn windows
    const wn = Math.max(2, Math.floor((L - 2) / 4.2));
    const ya = Math.max(floor + 1.5, e - 1.15), yb = e - 0.38;
    if (yb > ya + 0.35) {
      for (const face of ['v+', 'v-']) {
        for (let i = 0; i < wn; i++) {
          const t = -((wn - 1) * 4.2) / 2 + i * 4.2;
          addWindow(m.detail, m.glass, f, face, face === 'v+' ? w : -w, t, ya, yb, 0.65, 'attic', {
            frameCol: '#d4d0c6', sillCol: '#bdb8ac', shutterCol: null, lintel: false, pediment: false,
          });
        }
      }
    }
    // Wide double barn doors on both gable ends
    for (const face of ['u+', 'u-']) {
      addDoor(m.detail, m.glass, f, face, face === 'u+' ? l : -l, 0, floor + 0.05, Math.min(2.6, wh - 0.4), Math.min(1.35, w * 0.42), '#5e4b3c', '#c8c2b6', false);
    }
    // Roof ventilation cupolas along ridge
    if (roof !== 2 && L > 14) {
      const vn = Math.min(4, Math.floor(L / 10));
      for (let i = 0; i < vn; i++) {
        const u = -L * 0.32 + (vn > 1 ? (L * 0.64) * i / (vn - 1) : 0);
        const vp = f(u, 0, 0);
        m.trim.box(vp[0], vp[2], 1.1, 0.85, ang, e + rise - 0.1, e + rise + 0.55, '#7c7870', ridgeCol);
      }
    }
    return;
  }

  // --- PUBLIC BUILDINGS (kind === 3: schools, kindergartens, clinic) ---
  if (kind === 3) {
    const floors = Math.max(1, Math.round(wh / 3.4));
    const step = 3.1;
    // White eave cornice & inter-storey stringcourse band
    for (const face of ['v+', 'v-', 'u+', 'u-']) {
      const span = (face === 'v+' || face === 'v-') ? l : w;
      const base = (face === 'v+' || face === 'u+') ? (face === 'v+' ? w : l) : (face === 'v-' ? -w : -l);
      faceLedge(m.detail, f, face, base, -span - 0.04, span + 0.04, e - 0.24, e - 0.04, 0.0, 0.11, trimLight);
      if (floors >= 2) {
        faceLedge(m.detail, f, face, base, -span - 0.03, span + 0.03, floor + 3.25, floor + 3.42, 0.0, 0.08, '#d9e0e4');
      }
    }
    // Corner pilasters
    for (const [pu, pv] of [[-l, -w], [l, -w], [l, w], [-l, w]]) {
      const cp = f(pu, pv, 0);
      m.detail.box(cp[0], cp[2], 0.36, 0.36, ang, floor + plinthH, e - 0.22, trimLight);
    }
    // Neat 3-pane school/public windows on long sides & ends
    const nLong = Math.max(2, Math.floor((L - 1.8) / step));
    const nEnd = Math.floor((W - 2.2) / 3.2);
    const hasPorch = layout.hasExistingPorchNear(x, z, Math.hypot(l, w) + 6);
    const st = layout.streetInfo(x, z, ang);
    const frontFace = st.streetSide > 0 ? 'v+' : 'v-';

    for (const face of ['v+', 'v-']) {
      const base = face === 'v+' ? w : -w;
      for (let i = 0; i < nLong; i++) {
        const t = -((nLong - 1) * step) / 2 + i * step;
        for (let k = 0; k < floors; k++) {
          const isDoor = k === 0 && !hasPorch && face === frontFace && i === (nLong >> 1);
          if (isDoor) {
            addDoor(m.detail, m.glass, f, face, base, t, floor + 0.25, 2.35, 0.72, '#eeece6', trimLight, true);
            const stp = f(face === 'v+' ? t : -t, (face === 'v+' ? 1 : -1) * (w + 0.55), 0);
            m.masonry.boxUV(stp[0], stp[2], 2.4, 1.1, ang, y0, floor + 0.25, '#8c8982', '#bab7b0', UV_SCALE.masonryU, UV_SCALE.masonryV);
            continue;
          }
          const ya = floor + k * 3.35 + (k === 0 ? 1.02 : 0.92);
          addWindow(m.detail, m.glass, f, face, base, t, ya, ya + 1.62, 0.78, 'public', {
            frameCol: trimLight, sillCol: '#e8e6de', shutterCol: null, lintel: true, pediment: false,
          });
        }
      }
    }
    if (nEnd >= 1) {
      for (const face of ['u+', 'u-']) {
        const base = face === 'u+' ? l : -l;
        for (let i = 0; i < nEnd; i++) {
          const t = -((nEnd - 1) * 3.2) / 2 + i * 3.2;
          for (let k = 0; k < floors; k++) {
            const ya = floor + k * 3.35 + (k === 0 ? 1.02 : 0.92);
            addWindow(m.detail, m.glass, f, face, base, t, ya, ya + 1.62, 0.72, 'public', {
              frameCol: trimLight, sillCol: '#e8e6de', shutterCol: null, lintel: true, pediment: false,
            });
          }
        }
      }
    }
    return;
  }

  // --- VILLAGE HOUSES (kind === 1) ---
  const st = layout.streetInfo(x, z, ang);
  const useShutters = !isMetal && !greyShuba && ((h >>> 20) % 10 < 3);
  const shutterCol = useShutters ? SHUTTER_COLS[(h >>> 23) % SHUTTER_COLS.length] : null;
  const usePilasters = greyShuba || ((h >>> 12) % 10 < 7);
  const mouldedCol = greyShuba ? tint(wallCol, 1.11) : null;
  const doorCol = DOOR_COLS[(h >>> 7) % DOOR_COLS.length];
  const sillCol = greyShuba ? tint(wallCol, 1.08) : '#eeece4';
  const redSteps = ((h >>> 25) % 10) < 6;
  const yWinA = floor + Math.max(plinthH + 0.42, 0.96);
  const yWinB = Math.min(e - 0.36, yWinA + 1.32);

  // Corner pilasters & Bessarabian moulded plaster trim (cf. olx/11unjB_01/02, YlLw0_10)
  if (usePilasters) {
    const pCol = trimLight;
    for (const [pu, pv] of [[-l, -w], [l, -w], [l, w], [-l, w]]) {
      const cp = f(pu, pv, 0);
      m.detail.box(cp[0], cp[2], 0.28, 0.28, ang, floor + plinthH, e - 0.08, pCol);
    }
    if (greyShuba) {
      // Moulded horizontal eave frieze & lower wainscot trim band along all 4 walls (cf. olx/11unjB_01/02)
      for (const face of ['v+', 'v-', 'u+', 'u-']) {
        const span = (face === 'v+' || face === 'v-') ? l : w;
        const base = face === 'v+' ? w : (face === 'v-' ? -w : (face === 'u+' ? l : -l));
        faceLedge(m.detail, f, face, base, -span + 0.14, span - 0.14, e - 0.24, e - 0.12, 0.0, 0.06, pCol);
        faceLedge(m.detail, f, face, base, -span + 0.14, span - 0.14, floor + plinthH + 0.32, floor + plinthH + 0.40, 0.0, 0.045, tint(wallCol, 0.92));
      }
    }
  }

  // Eave rainwater gutters + smooth 8-sided corner downspouts (blue-painted or galvanized, cf. olx/YlLw0_08/11, 11unjB_01)
  if (roof !== 2 && (isMetal || blueEave || ((h >>> 21) % 10 < 6))) {
    const gutCol = blueEave ? tint(fasciaCol, 1.06) : (isMetal ? '#f1efe8' : '#aeb4b2');
    const slope = rise / Math.max(w, 0.5);
    const ye = e - Math.min(o * slope, 0.24);
    const g0 = roof === 0 ? og[0] : o, g1 = roof === 0 ? og[1] : o;
    const gLen = 2 * l + g0 + g1 + 0.08;
    for (const s of [-1, 1]) {
      const gp = f((g1 - g0) / 2, s * (w + o + 0.04), 0);
      m.detail.box(gp[0], gp[2], gLen, 0.09, ang, ye - 0.11, ye - 0.02, gutCol, '#484d50');
    }
    const dsU = st.streetEnd * (l - 0.12);
    for (const s of [-1, 1]) {
      const topPt = f(dsU, s * (w + o + 0.02), ye - 0.08);
      const wallPt = f(dsU, s * (w + 0.10), ye - 0.34);
      const botPt = f(dsU, s * (w + 0.10), floor + 0.22);
      m.detail.limb(topPt, wallPt, 0.042, 0.042, gutCol, 8);
      m.detail.limb(wallPt, botPt, 0.045, 0.045, gutCol, 8);
    }
  }

  // Horizontal cornice band on gable ends + decorated street-facing gable
  if (roof === 0) {
    for (const endS of [-1, 1]) {
      if (!freeEnd(endS)) continue;
      const face = endS > 0 ? 'u+' : 'u-';
      const base = endS * l;
      const isStreet = endS === st.streetEnd;
      faceLedge(m.detail, f, face, base, -w - 0.04, w + 0.04, e - 0.14, e + 0.02, 0.0, 0.09, trimLight);
      if (rise > 1.1 && W > 3.8) {
        const attH = Math.min(0.85, rise * 0.40);
        const attW = Math.min(0.42, W * 0.085);
        addWindow(m.detail, m.glass, f, face, base, 0, e + 0.18, e + 0.18 + attH, attW, 'attic', {
          frameCol: blueEave ? fasciaCol : frameCol, sillCol, shutterCol: null, lintel: isStreet, pediment: false,
        });
        if (isStreet && rise > 1.55 && !look?.mansard) {
          const yApex = e + rise - 0.24;
          const yBaseG = e + 0.04;
          if ((h >>> 14) % 2 === 0) {
            const pL = facePoint(f, face, base, -w + 0.28, 0.045, yBaseG);
            const pR = facePoint(f, face, base, w - 0.28, 0.045, yBaseG);
            const pT = facePoint(f, face, base, 0, 0.045, yApex);
            const pLi = facePoint(f, face, base, -w + 0.56, 0.045, yBaseG);
            const pRi = facePoint(f, face, base, w - 0.56, 0.045, yBaseG);
            const pTi = facePoint(f, face, base, 0, 0.045, yApex - 0.20);
            m.detail.quad(pL, pLi, pTi, pT, trimLight);
            m.detail.quad(pRi, pR, pT, pTi, trimLight);
          } else if (yApex > e + 0.30 + attH + 0.34) {
            const yc = (yApex + e + 0.22 + attH) * 0.5;
            const dr = 0.18;
            m.detail.quad(
              facePoint(f, face, base, 0, 0.05, yc - dr),
              facePoint(f, face, base, dr, 0.05, yc),
              facePoint(f, face, base, 0, 0.05, yc + dr),
              facePoint(f, face, base, -dr, 0.05, yc),
              trimLight,
            );
          }
        }
      }
    }
  }

  // Gable-end / short-side parlor windows (2 or 3 on wide street facades!)
  if (W > 3.6 && yWinB > yWinA + 0.5) {
    const nEndWin = W >= 8.4 ? 3 : (W >= 4.4 ? 2 : 1);
    const endPositions = nEndWin === 3 ? [-W * 0.29, 0, W * 0.29] : (nEndWin === 2 ? [-W * 0.22, W * 0.22] : [0]);
    for (const endS of [-1, 1]) {
      if (!freeEnd(endS)) continue;
      const face = endS > 0 ? 'u+' : 'u-';
      const isStreet = st.endFacing && endS === st.streetEnd;
      if (!isStreet && (h % 5 === 0)) continue;
      for (const tv of endPositions) {
        addWindow(m.detail, m.glass, f, face, endS * l, tv, yWinA, yWinB, 0.50, 'house', {
          frameCol: greyShuba ? '#f4f3ee' : frameCol,
          sillCol,
          mouldedCol,
          shutterCol: isStreet ? shutterCol : null,
          lintel: isStreet || usePilasters,
          pediment: isStreet && !greyShuba && ((h >>> 17) % 3 === 0),
        });
      }
    }
  }

  // Decide long glazed wooden veranda vs open porch vs simple door along the yard side (cf. olx/YlLw0_08, YlLw0_11)
  let verandaSide = 0, verU0 = 0, verU1 = 0;
  let porchSide = 0, porchU = 0;

  if (L >= 6.5 && !(tie & 4)) {
    const prefSide = st.endFacing ? (((h >>> 3) & 1) ? 1 : -1) : -st.streetSide;
    const trySides = [prefSide, -prefSide];

    const wantVeranda = L >= 9.5 && W >= 4.4 && wh >= 2.70 && ((h >>> 4) % 10 < 6);
    if (wantVeranda) {
      const vDepth = 1.75;
      const vLen = Math.min(Math.max(L * 0.58, 4.8), 10.2);
      const shift = st.endFacing ? -st.streetEnd * Math.min(l - vLen * 0.5 - 0.9, 1.3) : 0;
      const u0 = shift - vLen * 0.5, u1 = shift + vLen * 0.5;
      for (const s of trySides) {
        const v0 = s > 0 ? w + 0.05 : -(w + vDepth + 0.45);
        const v1 = s > 0 ? w + vDepth + 0.45 : -(w + 0.05);
        if (layout.isClear(idx, x, z, ang, u0 - 0.2, u1 + 0.2, v0, v1)) {
          verandaSide = s;
          verU0 = u0;
          verU1 = u1;
          const vWall = greyShuba ? wallCol : (((h >>> 9) % 3 === 0) ? wallCol : VERANDA_WALLS[(h >>> 11) % VERANDA_WALLS.length]);
          const vFrame = (vWall === '#3a84bd' || vWall === '#8cb4cc') ? '#f2f1ec' : '#eceae2';
          addVeranda(
            m.masonry, m.plaster, roofM, m.trim, m.detail, m.glass,
            f, ang, w, s, u0, u1, vDepth, y0, floor, e, roofCol, rsu, rsv,
            plinthCol, vWall, vFrame, fasciaCol, redSteps,
          );
          break;
        }
      }
    }

    if (!verandaSide) {
      const pU = st.endFacing ? -st.streetEnd * Math.min(l * 0.18, 1.8) : 0;
      for (const s of trySides) {
        const v0 = s > 0 ? w + 0.05 : -(w + 1.65);
        const v1 = s > 0 ? w + 1.65 : -(w + 0.05);
        if (layout.isClear(idx, x, z, ang, pU - 1.35, pU + 1.35, v0, v1)) {
          porchSide = s;
          porchU = pU;
          addPorch(
            m.masonry, roofM, m.trim, m.detail, m.glass,
            f, ang, w, s, pU, y0, floor, e, roofCol, rsu, rsv,
            plinthCol, doorCol, '#f2f1ea', fasciaCol, ((h >>> 8) & 1) === 1, redSteps,
          );
          break;
        }
      }
    }
  }

  // Long-side windows (skipping the veranda or porch doorway span)
  const step = useShutters ? 3.1 : 2.85;
  const nLong = Math.max(1, Math.floor((L - 1.5) / step));
  if (yWinB > yWinA + 0.5) {
    for (const s of [-1, 1]) {
      const face = s > 0 ? 'v+' : 'v-';
      const isStreetLong = !st.endFacing && s === st.streetSide;
      for (let i = 0; i < nLong; i++) {
        const u = -((nLong - 1) * step) / 2 + i * step;
        if (verandaSide === s && u > verU0 - 0.65 && u < verU1 + 0.65) continue;
        if (porchSide === s && Math.abs(u - porchU) < 1.55) continue;
        if (!verandaSide && !porchSide && !(tie & 4) && s === 1 && i === (nLong >> 1)) {
          const tDoor = u;
          steps(face, s * w, tDoor, 0.48);
          addDoor(m.detail, m.glass, f, face, w, tDoor, floor + 0.05, Math.min(2.1, wh - 0.45), 0.48, doorCol, '#f1efe8', true);
          continue;
        }
        const t = s > 0 ? u : -u;
        addWindow(m.detail, m.glass, f, face, s * w, t, yWinA, yWinB, 0.54, 'house', {
          frameCol: greyShuba ? '#f4f3ee' : frameCol,
          sillCol,
          mouldedCol,
          shutterCol: (isStreetLong || (s === 1 && shutterCol)) ? shutterCol : null,
          lintel: isStreetLong || usePilasters,
          pediment: false,
        });
      }
    }
  }

  // Chimneys with crowns and rain caps (1 on normal houses, 2 on long Bessarabian houses L >= 18m)
  if (roof !== 2 && !(tie & 4)) {
    const brickCh = (h & 4) ? '#9a5842' : '#c7c0b2';
    const capCol = isMetal ? tint(roofCol, 0.78) : '#5b6166';
    const isPipe = (h >>> 19) % 10 < 3;
    const chU = Math.min(l * 0.32, 3.2) * (st.endFacing ? -st.streetEnd : 1);
    const chV = Math.min(w * 0.20, 0.85) * ((h & 2) ? 1 : -1);
    addChimney(m.masonry, m.trim, f, ang, chU, chV, e + rise * 0.35, e + rise + 0.68, isPipe, brickCh, capCol);
    if (L >= 18) {
      const chU2 = -chU * 0.75;
      addChimney(m.masonry, m.trim, f, ang, chU2, -chV, e + rise * 0.35, e + rise + 0.58, true, brickCh, '#7e8488', 0.7);
    }
  }
  if (kind === 1 || kind === 3) fittings(m, f, h, { l, w, e, rise, roof, o, tie, isMetal, south: Math.cos(ang) >= 0 ? 1 : -1 });
}

// What a house wears besides walls and roof: a concrete strip round its foot against the rain, gutters with downpipes, a
// satellite dish or an old aerial. Which house has what is chance.
function fittings(m, f, h, { l, w, e, rise, roof, o, tie, isMetal, south }) {
  // the strip, in pieces that follow the ground
  const strip = '#a7a194', B = 0.72, y = (p) => groundAt(p[0], p[2]) + 0.13;
  const lay = (u0, v0, u1, v1, u2, v2, u3, v3) => {
    const c = [[u0, v0], [u1, v1], [u2, v2], [u3, v3]].map(([u, v]) => { const p = f(u, v, 0); return [p[0], y(p), p[2]]; });
    m.trim.quad(...c, strip);
  };
  const a0 = tie & 1 ? -l : -l - B, a1 = tie & 2 ? l : l + B, n = Math.max(1, Math.round((a1 - a0) / 4.5)), k = Math.max(1, Math.round(2 * w / 4.5));
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const p = a0 + (a1 - a0) * i / n, q = a0 + (a1 - a0) * (i + 1) / n;
    lay(p, s * w, q, s * w, q, s * (w + B), p, s * (w + B));
  }
  for (const s of [-1, 1]) if (!(tie & (s > 0 ? 2 : 1))) for (let i = 0; i < k; i++) {
    const p = -w + 2 * w * i / k, q = -w + 2 * w * (i + 1) / k;
    lay(s * l, p, s * l, q, s * (l + B), q, s * (l + B), p);
  }
  if (LITE) return;
  // gutters hang under both eaves of a gabled roof
  if (roof === 0 && (h >>> 21) % 10 < 6) {
    const col = isMetal ? '#dcdfe0' : ['#b9bdbe', '#8f9698', '#e6e6e2'][(h >>> 23) % 3], drop = o * rise / w, y1 = e - drop - 0.03, v1 = w + o + 0.05;
    for (const s of [-1, 1]) {
      m.detail.limb(f(-l - 0.15, s * v1, y1), f(l + 0.15, s * v1, y1 - 0.05), 0.06, 0.06, col, 5);
      const u = (tie & 2 ? -1 : 1) * (l - 0.12), foot = groundAt(f(u, s * w, 0)[0], f(u, s * w, 0)[2]);
      m.detail.limb(f(u, s * v1, y1 - 0.05), f(u, s * (w + 0.09), y1 - 0.42), 0.04, 0.04, col, 5);
      m.detail.limb(f(u, s * (w + 0.09), y1 - 0.42), f(u, s * (w + 0.09), foot + 0.28), 0.04, 0.04, col, 5);
    }
  }
  const pick = (h >>> 12) % 10;
  if (pick < 3) { // a dish on the wall that sees the southern sky
    const u = (h & 8 ? 1 : -1) * (l - 0.7), v = south * (w + 0.42), c = f(u, v, e - 0.55), d = [0.22, 0.5, 0.84], a = [0.967, 0, -0.253], b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    const rim = (i) => { const t = i * Math.PI / 5; return [0, 1, 2].map((q) => c[q] + 0.4 * (Math.cos(t) * a[q] + Math.sin(t) * b[q]) + 0.07 * d[q]); };
    for (let i = 0; i < 10; i++) m.detail.tri(rim(i), rim(i + 1), c, i % 2 ? '#d9dbd9' : '#cfd2d0');
    m.detail.limb(f(u, south * w, e - 0.7), c, 0.025, 0.025, '#80868a', 4);
    m.detail.limb([0, 1, 2].map((q) => c[q] - 0.3 * b[q]), [0, 1, 2].map((q) => c[q] + 0.42 * d[q]), 0.013, 0.013, '#80868a', 3);
  } else if (pick < 5 && roof < 2) { // an aerial of the old kind above the ridge
    const u = (h & 16 ? 1 : -1) * l * 0.45, top = e + rise + 2.3;
    m.detail.limb(f(u, 0.12, e + rise - 0.2), f(u, 0.12, top), 0.025, 0.02, '#7d8286', 4);
    m.detail.limb(f(u - 0.6, 0.12, top - 0.15), f(u + 0.6, 0.12, top - 0.15), 0.013, 0.013, '#90969a', 3);
    for (let i = 0; i < 5; i++) { const q = u - 0.55 + i * 0.27, r = 0.42 - i * 0.05; m.detail.limb(f(q, 0.12 - r, top - 0.15), f(q, 0.12 + r, top - 0.15), 0.01, 0.01, '#90969a', 3); }
  }
}

// `add(mesher, material, castShadow, receiveShadow)` puts a finished mesh into the world.
export async function addBuildings(data, add, height, send) {
  groundAt = height;
  const mats = getHouseMaterials();
  const layout = buildLayoutIndex(data);

  // Split village into 4 spatial quadrants around centre (-200, 400) for tight frustum culling.
  const cx = -200, cz = 400;
  // On a phone squares of 450 m, one after the other (see lite.js).
  const quads = LITE ? [] : [[], [], [], []], cell = new Map();
  for (let i = 0; i < data.buildings.length; i++) {
    const b = data.buildings[i];
    let q = (b[0] >= cx ? 1 : 0) + (b[1] >= cz ? 2 : 0);
    if (LITE) {
      const k = Math.floor(b[0] / 450) * 4096 + Math.floor(b[1] / 450);
      if (!cell.has(k)) { cell.set(k, quads.length); quads.push([]); }
      q = cell.get(k);
    }
    quads[q].push([b, i]);
  }

  for (const list of quads) {
    if (!list.length) continue;
    const bucket = {
      slate: new Mesher(true),
      metal: new Mesher(true),
      plaster: new Mesher(true),
      masonry: new Mesher(true),
      trim: new Mesher(false),
      detail: new Mesher(false),
      glass: new Mesher(true),
      setGy(gy) {
        this.slate.gy = this.metal.gy = this.plaster.gy = this.masonry.gy = gy;
        this.trim.gy = this.detail.gy = this.glass.gy = gy;
      },
    };
    for (const [b, idx] of list) buildHouse(bucket, data, layout, b, idx);

    // Shadow-casting structural meshes
    if (bucket.slate.p.length) add(bucket.slate, mats.slate, true, true);
    if (bucket.metal.p.length) add(bucket.metal, mats.metal, true, true);
    if (bucket.plaster.p.length) add(bucket.plaster, mats.plaster, true, true);
    if (bucket.masonry.p.length) add(bucket.masonry, mats.masonry, true, true);
    if (bucket.trim.p.length) add(bucket.trim, mats.trim, true, true);
    // Wall-mounted details & reflective glass (skip shadow-map pass for high FPS)
    bucket.detail.far = 420; // in the light mode
    if (bucket.detail.p.length) add(bucket.detail, mats.trim, false, true);
    if (bucket.glass.p.length) add(bucket.glass, mats.glass, false, true);
    await send();
  }
}
