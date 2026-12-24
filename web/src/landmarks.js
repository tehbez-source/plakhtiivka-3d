// Hand-built models of notable buildings, modelled closely after photos.
import { Mesher, frame } from './mesher.js';

// Smooth multi-ring onion dome profile (16 sides -> smooth-shaded by mesher.js lathe).
const ONION = [
  [0.74, 0.00], [0.92, 0.08], [1.03, 0.22], [1.06, 0.36],
  [0.99, 0.50], [0.83, 0.64], [0.58, 0.78], [0.32, 0.91],
  [0.14, 1.04], [0.06, 1.16], [0.03, 1.24],
];

// Slightly squatter helmet-onion profile for the bell tower dome (cf. IMG_8659.webp, 3525996.jpg).
const BELL_DOME = [
  [0.86, 0.00], [1.00, 0.12], [1.03, 0.28], [0.96, 0.44],
  [0.78, 0.60], [0.48, 0.76], [0.22, 0.92], [0.09, 1.08], [0.03, 1.22],
];

export function onion(gold, x, z, y, r, h, bellStyle = false) {
  const prof = bellStyle ? BELL_DOME : ONION;
  const maxH = prof[prof.length - 1][1];
  gold.lathe(x, z, y, prof.map(([a, b]) => [a * r, b * h / maxH]), 16, '#efc03c');
}

// Three-bar Orthodox cross with golden base orb ("яблуко") and slanted lower footrest bar.
export function cross(gold, x, z, y, s, ang) {
  const c = Math.cos(ang), sn = Math.sin(ang);
  const orb = [[0.06, 0], [0.22, 0.10], [0.24, 0.22], [0.16, 0.34], [0.05, 0.40]];
  gold.lathe(x, z, y - 0.10 * s, orb.map(([a, b]) => [a * s, b * s]), 10, '#f4c74c');
  const t = 0.085 * s;
  // Main vertical shaft
  gold.box(x, z, t, t, ang, y + 0.15 * s, y + 2.35 * s, '#f6ca4e');
  // Top titulus bar
  gold.box(x, z, t, 0.56 * s, ang, y + 1.96 * s, y + 2.06 * s, '#f6ca4e');
  // Main crossbeam
  gold.box(x, z, t, 1.18 * s, ang, y + 1.56 * s, y + 1.69 * s, '#f6ca4e');
  // Slanted lower footrest bar (tilted ~22 deg)
  const a0 = [x - (-sn) * 0.26 * s, y + 0.96 * s, z - c * 0.26 * s];
  const b0 = [x + (-sn) * 0.26 * s, y + 1.16 * s, z + c * 0.26 * s];
  gold.limb(a0, b0, 0.042 * s, 0.042 * s, '#f6ca4e', 6);
}

// Arched window on a vertical plane: centre (cx,cz), outward normal angle n.
// Supports smooth 12-segment arch, outer white surround, optional blue grille bars, and sill ledge.
function arched(m, cx, cz, n, y, w, h, col, frameCol, opts = {}) {
  const { sill = true, grille = false, pointed = false, offBase = 0.04 } = opts;
  const nx = Math.cos(n), nz = Math.sin(n);
  const tx = -nz, tz = nx;
  const pt = (s, off, yy) => [cx + nx * off + tx * s, yy, cz + nz * off + tz * s];

  const drawArch = (hw, y0, y1, off, c, segs = 10) => {
    m.quad(pt(-hw, off, y0), pt(hw, off, y0), pt(hw, off, y1), pt(-hw, off, y1), c);
    for (let i = 0; i < segs; i++) {
      const a = i * Math.PI / segs, b = (i + 1) * Math.PI / segs;
      const liftA = pointed ? Math.pow(Math.sin(a), 3) * hw * 0.24 : 0;
      const liftB = pointed ? Math.pow(Math.sin(b), 3) * hw * 0.24 : 0;
      m.tri(
        pt(0, off, y1),
        pt(Math.cos(a) * hw, off, y1 + Math.sin(a) * hw + liftA),
        pt(Math.cos(b) * hw, off, y1 + Math.sin(b) * hw + liftB),
        c,
      );
    }
  };

  const hw = w / 2;
  const ySpring = Math.max(y + 0.25, y + h - hw);
  const pad = Math.min(0.20, w * 0.22 + 0.08);
  drawArch(hw + pad, y - 0.14, ySpring, offBase, frameCol, 12);
  drawArch(hw, y, ySpring, offBase + 0.045, col, 12);

  if (sill) {
    // Projecting horizontal white window sill
    const sw = hw + pad + 0.06;
    const y0 = y - 0.16, y1 = y - 0.05;
    m.quad(pt(-sw, offBase + 0.12, y0), pt(sw, offBase + 0.12, y0), pt(sw, offBase + 0.12, y1), pt(-sw, offBase + 0.12, y1), frameCol);
    m.quad(pt(-sw, offBase + 0.12, y1), pt(sw, offBase + 0.12, y1), pt(sw, offBase, y1), pt(-sw, offBase, y1), '#faf8f2');
  }
  if (grille) {
    // Decorative blue/white vertical & horizontal muntins (cf. IMG_8653.webp, IMG_8659.webp)
    const gOff = offBase + 0.065;
    const gCol = '#2a6c9e';
    m.quad(pt(-0.04, gOff, y), pt(0.04, gOff, y), pt(0.04, gOff, ySpring + hw * 0.85), pt(-0.04, gOff, ySpring + hw * 0.85), gCol);
    for (const frac of [0.33, 0.66]) {
      const yg = y + (ySpring - y) * frac;
      m.quad(pt(-hw, gOff, yg - 0.03), pt(hw, gOff, yg - 0.03), pt(hw, gOff, yg + 0.03), pt(-hw, gOff, yg + 0.03), gCol);
    }
  }
}

// Rectangular church window with white moulded surround, blue lattice grille, and triangular pediment hood (cf. IMG_8653, IMG_8659).
function pedimentWindow(m, cx, cz, n, y, w, h, glassCol, trimCol) {
  const nx = Math.cos(n), nz = Math.sin(n);
  const tx = -nz, tz = nx;
  const pt = (s, off, yy) => [cx + nx * off + tx * s, yy, cz + nz * off + tz * s];
  const hw = w / 2, cw = hw + 0.18;
  // White casing
  m.quad(pt(-cw, 0.04, y - 0.12), pt(cw, 0.04, y - 0.12), pt(cw, 0.04, y + h + 0.14), pt(-cw, 0.04, y + h + 0.14), trimCol);
  // Deep glass + blue decorative grate
  m.quad(pt(-hw, 0.075, y), pt(hw, 0.075, y), pt(hw, 0.075, y + h), pt(-hw, 0.075, y + h), glassCol);
  const gCol = '#276598';
  for (const s of [-hw * 0.45, 0, hw * 0.45]) {
    m.quad(pt(s - 0.03, 0.095, y), pt(s + 0.03, 0.095, y), pt(s + 0.03, 0.095, y + h), pt(s - 0.03, 0.095, y + h), gCol);
  }
  for (const frac of [0.28, 0.56, 0.80]) {
    const yg = y + h * frac;
    m.quad(pt(-hw, 0.095, yg - 0.03), pt(hw, 0.095, yg - 0.03), pt(hw, 0.095, yg + 0.03), pt(-hw, 0.095, yg + 0.03), gCol);
  }
  // Projecting sill
  const sw = cw + 0.08;
  m.quad(pt(-sw, 0.16, y - 0.15), pt(sw, 0.16, y - 0.15), pt(sw, 0.16, y - 0.04), pt(-sw, 0.16, y - 0.04), trimCol);
  m.quad(pt(-sw, 0.16, y - 0.04), pt(sw, 0.16, y - 0.04), pt(sw, 0.02, y - 0.04), pt(-sw, 0.02, y - 0.04), '#faf8f2');
  // Triangular pediment hood ("сандрик") above window
  const pw = cw + 0.14, yP = y + h + 0.14, yPeak = yP + 0.46;
  m.quad(pt(-pw, 0.14, yP - 0.02), pt(pw, 0.14, yP - 0.02), pt(pw, 0.14, yP + 0.09), pt(-pw, 0.14, yP + 0.09), trimCol);
  m.tri(pt(-pw, 0.10, yP + 0.08), pt(pw, 0.10, yP + 0.08), pt(0, 0.10, yPeak), trimCol);
  m.tri(pt(-pw * 0.65, 0.12, yP + 0.14), pt(pw * 0.65, 0.12, yP + 0.14), pt(0, 0.12, yPeak - 0.14), '#bfb6a2');
}

// Rectangular painted icon panel on exterior church wall (east sanctuary & bell tower middle tier).
function iconPanel(m, cx, cz, n, y, w, h, trimCol, bgCol = '#8db4c4', innerCol = '#c88d58', pointedTop = false) {
  const nx = Math.cos(n), nz = Math.sin(n);
  const tx = -nz, tz = nx;
  const pt = (s, off, yy) => [cx + nx * off + tx * s, yy, cz + nz * off + tz * s];
  const hw = w / 2, cw = hw + 0.16;
  // White frame border
  m.quad(pt(-cw, 0.04, y - 0.14), pt(cw, 0.04, y - 0.14), pt(cw, 0.04, y + h + 0.14), pt(-cw, 0.04, y + h + 0.14), trimCol);
  if (pointedTop) {
    m.tri(pt(-cw - 0.06, 0.05, y + h + 0.12), pt(cw + 0.06, 0.05, y + h + 0.12), pt(0, 0.05, y + h + 0.58), trimCol);
  }
  // Painted sky-blue icon field + stylized warm figure/halo silhouette
  m.quad(pt(-hw, 0.07, y), pt(hw, 0.07, y), pt(hw, 0.07, y + h), pt(-hw, 0.07, y + h), bgCol);
  m.quad(pt(-hw * 0.38, 0.085, y + h * 0.12), pt(hw * 0.38, 0.085, y + h * 0.12), pt(hw * 0.28, 0.085, y + h * 0.66), pt(-hw * 0.28, 0.085, y + h * 0.66), innerCol);
  m.quad(pt(-hw * 0.22, 0.09, y + h * 0.68), pt(hw * 0.22, 0.09, y + h * 0.68), pt(hw * 0.22, 0.09, y + h * 0.84), pt(-hw * 0.22, 0.09, y + h * 0.84), '#e8cb74');
}

// Gabled church wing with clean eave/gable cornices and optional gable-end skipping (for clean wing joins).
function churchHall(m, f, u0, u1, hw, y0, eave, rise, wall, roof, trim, end0 = true, end1 = true) {
  const c = [f(u0, -hw, y0), f(u1, -hw, y0), f(u1, hw, y0), f(u0, hw, y0)];
  const t = [f(u0, -hw, eave), f(u1, -hw, eave), f(u1, hw, eave), f(u0, hw, eave)];
  for (let i = 0; i < 4; i++) m.quad(c[i], c[(i + 1) % 4], t[(i + 1) % 4], t[i], wall);

  const o = hw + 0.42;
  const ua = end0 ? u0 - 0.30 : u0;
  const ub = end1 ? u1 + 0.30 : u1;
  // Two standing-seam galvanized metal roof slopes
  m.quad(f(ua, o, eave - 0.10), f(ub, o, eave - 0.10), f(ub, 0, eave + rise), f(ua, 0, eave + rise), roof);
  m.quad(f(ub, -o, eave - 0.10), f(ua, -o, eave - 0.10), f(ua, 0, eave + rise), f(ub, 0, eave + rise), roof);
  // Crisp eave fascia & white horizontal cornice along both sides
  for (const s of [-1, 1]) {
    const vOut = s * o, vWall = s * (hw + 0.12);
    if (s > 0) {
      m.quad(f(ua, vOut, eave - 0.24), f(ub, vOut, eave - 0.24), f(ub, vOut, eave - 0.08), f(ua, vOut, eave - 0.08), trim);
      m.quad(f(u0, vWall, eave - 0.46), f(u1, vWall, eave - 0.46), f(u1, vWall, eave - 0.12), f(u0, vWall, eave - 0.12), trim);
    } else {
      m.quad(f(ub, vOut, eave - 0.24), f(ua, vOut, eave - 0.24), f(ua, vOut, eave - 0.08), f(ub, vOut, eave - 0.08), trim);
      m.quad(f(u1, vWall, eave - 0.46), f(u0, vWall, eave - 0.46), f(u0, vWall, eave - 0.12), f(u1, vWall, eave - 0.12), trim);
    }
  }
  // Ridge cap
  m.limb(f(ua, 0, eave + rise + 0.04), f(ub, 0, eave + rise + 0.04), 0.07, 0.07, '#9ca4a8', 6);

  // Gable ends with triangular white cornice pediment
  for (const [doEnd, u, d] of [[end0, u0, -0.07], [end1, u1, 0.07]]) {
    if (!doEnd) continue;
    m.tri(f(u, -hw, eave), f(u, hw, eave), f(u, 0, eave + rise - 0.06), wall);
    for (const s of [-1, 1]) {
      m.quad(
        f(u + d, s * o, eave - 0.10), f(u + d, 0, eave + rise),
        f(u + d, 0, eave + rise - 0.42), f(u + d, s * (o - 0.72), eave - 0.10),
        trim,
      );
    }
    m.quad(f(u + d, -o, eave - 0.42), f(u + d, o, eave - 0.42), f(u + d, o, eave - 0.06), f(u + d, -o, eave - 0.06), trim);
  }
}

// Detailed Assumption Church (1853) modelled from IMG_8652/8653/8659.webp & 3205519/3333336/3525996.jpg.
export function church(info, walls, gold) {
  const WALL = '#b9b19d';    // warm grey-beige pebble-dash stucco
  const PLINTH = '#8c8678';  // darker grey lower plinth band
  const TRIM = '#f2efe8';    // crisp white pilasters, cornices, surrounds
  const ROOF = '#adb5b8';    // standing-seam galvanized sheet metal roof
  const GLASS = '#1c3552';   // deep blue-black interior glass behind blue grilles
  const BLUE = '#24669c';    // bright Orthodox blue doors, railings, cross accents
  const PIPE = '#a6aeb2';    // galvanized rainwater downpipes

  const ang = 0.320; // WNW (bell tower) -> ESE (east sanctuary), measured on satellite
  const f = frame(info.x, info.z, ang);
  const y = info.y;
  walls.gy = gold.gy = y;
  const at = (u, v) => { const p = f(u, v, 0); return [p[0], p[2]]; };

  // 1. Cruciform main body:
  //    - West narthex + nave: u = -17.5 .. +14.6, half-width 5.2 m (rectangular gabled east sanctuary, cf. IMG_8653)
  //    - Transept centred at crossing u = +2.9, span 25.6 m (v = -12.8 .. +12.8), half-width 5.2 m
  const crossU = 2.9;
  const [tx, tz] = at(crossU, 0);
  churchHall(walls, f, -17.5, 14.8, 5.2, y - 0.6, y + 7.2, 2.35, WALL, ROOF, TRIM, true, true);
  churchHall(walls, frame(tx, tz, ang + Math.PI / 2), -12.8, 12.8, 5.2, y - 0.6, y + 7.2, 2.35, WALL, ROOF, TRIM, true, true);

  // Continuous grey plinth band around nave & transept
  const [ncx, ncz] = at(-1.35, 0);
  walls.box(ncx, ncz, 32.5, 10.6, ang, y - 0.6, y + 0.72, PLINTH, TRIM);
  walls.box(tx, tz, 10.6, 25.8, ang, y - 0.6, y + 0.72, PLINTH, TRIM);

  // Small lean-to vestry/annexes tucked into inner east corners between sanctuary & transept (visible in IMG_8653.webp)
  for (const s of [-1, 1]) {
    const [vx, vz] = at(9.4, s * 6.5);
    walls.box(vx, vz, 2.7, 2.6, ang, y - 0.5, y + 3.3, WALL, ROOF);
    walls.quad(
      f(8.0, s * 7.9, y + 3.25), f(10.8, s * 7.9, y + 3.25),
      f(10.8, s * 5.2, y + 4.35), f(8.0, s * 5.2, y + 4.35), ROOF,
    );
    const [wx, wz] = at(10.75, s * 6.5);
    arched(walls, wx, wz, ang, y + 0.8, 0.62, 1.8, BLUE, TRIM, { sill: false });
  }

  // Wide white corner and bay pilasters (cf. IMG_8653, IMG_8659)
  for (const [u, v] of [
    [-17.5, -5.2], [-17.5, 5.2], [-10.0, -5.2], [-10.0, 5.2], [-2.3, -5.2], [-2.3, 5.2],
    [8.1, -5.2], [8.1, 5.2], [14.8, -5.2], [14.8, 5.2],
    [-2.3, -12.8], [8.1, -12.8], [-2.3, 12.8], [8.1, 12.8],
  ]) {
    const [px, pz] = at(u, v);
    walls.box(px, pz, 0.72, 0.72, ang, y + 0.70, y + 6.95, TRIM);
  }

  // Galvanized rainwater downpipes at inner & outer corners (cf. IMG_8653, IMG_8659)
  for (const [u, v] of [
    [-17.7, -5.45], [-17.7, 5.45], [-2.55, -5.45], [-2.55, 5.45],
    [8.35, -5.45], [8.35, 5.45], [14.95, -5.45], [14.95, 5.45],
    [-2.55, -12.95], [8.35, -12.95], [-2.55, 12.95], [8.35, 12.95],
  ]) {
    walls.limb(f(u, v, y + 7.0), f(u, v, y + 0.15), 0.065, 0.065, PIPE, 8);
  }

  // 2. Windows, painted icon panels, and relief crosses on lower body:
  //    - Nave side windows (rectangular with white triangular pediment hoods & blue grates, cf. IMG_8659)
  for (const u of [-6.2, 11.4]) for (const s of [-1, 1]) {
    const [px, pz] = at(u, s * 5.2);
    pedimentWindow(walls, px, pz, ang + s * Math.PI / 2, y + 1.8, 1.35, 2.7, GLASS, TRIM);
  }
  //    - White relief cross with blue inset on south & north narthex walls (clearly visible in IMG_8659.webp!)
  for (const s of [-1, 1]) {
    const [cx, cz] = at(-13.6, s * 5.2);
    const n = ang + s * Math.PI / 2;
    const nx = Math.cos(n), nz = Math.sin(n), txv = -nz, tzv = nx;
    const pt = (t0, off, yy) => [cx + nx * off + txv * t0, yy, cz + nz * off + tzv * t0];
    // Vertical & horizontal bars of white-framed blue relief cross
    walls.quad(pt(-0.34, 0.06, y + 1.3), pt(0.34, 0.06, y + 1.3), pt(0.34, 0.06, y + 4.9), pt(-0.34, 0.06, y + 4.9), TRIM);
    walls.quad(pt(-1.15, 0.06, y + 3.4), pt(1.15, 0.06, y + 3.4), pt(1.15, 0.06, y + 4.05), pt(-1.15, 0.06, y + 4.05), TRIM);
    walls.quad(pt(-0.14, 0.09, y + 1.5), pt(0.14, 0.09, y + 1.5), pt(0.14, 0.09, y + 4.7), pt(-0.14, 0.09, y + 4.7), BLUE);
    walls.quad(pt(-0.95, 0.09, y + 3.58), pt(0.95, 0.09, y + 3.58), pt(0.95, 0.09, y + 3.87), pt(-0.95, 0.09, y + 3.87), BLUE);
  }
  //    - East sanctuary wall: tall exterior painted icon panel in pointed white frame (cf. IMG_8653.webp left!)
  {
    const [ex, ez] = at(14.8, 0);
    iconPanel(walls, ex, ez, ang, y + 1.9, 1.55, 3.1, TRIM, '#e4e8ec', '#c46c5c', true);
  }
  //    - North & South Transept gable ends: large white semicircular enclosing blind arch + 3 tall blue-grated arched windows!
  for (const s of [-1, 1]) {
    const n = ang + s * Math.PI / 2;
    const [tcx, tcz] = at(crossU, s * 12.8);
    // Large outer semicircular white blind arch frame
    arched(walls, tcx, tcz, n, y + 1.4, 5.4, 5.5, WALL, TRIM, { sill: false, offBase: 0.025 });
    for (const [du, wW, wH] of [[-1.55, 0.82, 3.45], [0, 0.96, 4.35], [1.55, 0.82, 3.45]]) {
      const [px, pz] = at(crossU + du, s * 12.8);
      arched(walls, px, pz, n, y + 1.65, wW, wH, GLASS, TRIM, { sill: true, grille: true, offBase: 0.09 });
    }
  }

  // 3. Side entrance porches on west faces of north & south transepts (cf. IMG_8659.webp, 3333336.jpg)
  for (const s of [-1, 1]) {
    const [px, pz] = at(-3.55, s * 8.6);
    // Concrete stoop & 2 steps
    walls.box(px, pz, 2.6, 3.4, ang, y - 0.5, y + 0.35, '#a49f94', '#ccc8be');
    const [sx, sz] = at(-5.0, s * 8.6);
    walls.box(sx, sz, 0.45, 2.8, ang, y - 0.5, y + 0.16, '#b0aba0', '#d4d0c6');
    // 2 front white round columns + pilasters against transept wall
    for (const dv of [-1.25, 1.25]) {
      const [cx, cz] = at(-4.6, s * 8.6 + dv);
      walls.prism(cx, cz, 0.16, 0.16, y + 0.35, y + 3.65, 10, TRIM, ang, false);
    }
    // Gabled pediment roof + blue accent lunette in tympanum
    churchHall(walls, frame(px, pz, ang), -1.25, 1.25, 1.55, y + 3.55, y + 3.85, 1.05, TRIM, ROOF, TRIM, true, false);
    // Bright blue double door on transept west wall
    const [dx, dz] = at(-2.3, s * 8.6);
    arched(walls, dx, dz, ang + Math.PI, y + 0.35, 1.55, 2.85, BLUE, TRIM, { sill: false });
  }

  // 4. Central ROUND cylindrical drum (16 smooth sides!) with 4 cardinal triple-arched window groups (cf. IMG_8652, 8653, 8659, 3205519)
  const drumR = 4.35;
  walls.prism(tx, tz, drumR, drumR, y + 7.6, y + 13.5, 16, WALL, ang, false);
  // Stepped circular white eave cornice rings + dark gold dome collar
  walls.prism(tx, tz, drumR + 0.25, drumR + 0.35, y + 13.45, y + 13.85, 16, TRIM, ang, true);
  walls.prism(tx, tz, drumR + 0.12, drumR + 0.12, y + 13.85, y + 14.12, 16, '#c89b38', ang, true);
  // 4 cardinal groups of triple arched windows (tall center + 2 shorter flanking) around the round drum
  for (let q = 0; q < 4; q++) {
    const baseA = ang + q * Math.PI / 2;
    for (const [da, wW, wH] of [[-0.27, 0.68, 2.35], [0, 0.88, 2.85], [0.27, 0.68, 2.35]]) {
      const a = baseA + da;
      const rPos = drumR - 0.02;
      arched(walls, tx + Math.cos(a) * rPos, tz + Math.sin(a) * rPos, a, y + 9.75, wW, wH, '#253c56', TRIM, { sill: true, grille: da === 0, offBase: 0.05 });
    }
  }
  // Large golden central onion dome + lantern neck + Orthodox cross
  onion(gold, tx, tz, y + 14.1, 4.55, 6.45);
  gold.prism(tx, tz, 0.36, 0.32, y + 20.3, y + 21.35, 12, '#efc03c', 0, true);
  cross(gold, tx, tz, y + 21.35, 1.25, ang);

  // 5. Four small corner cupolas around the crossing (with slender white-striped drums, cf. IMG_8652, 8653, 8659)
  for (const du of [-4.65, 4.65]) for (const dv of [-4.65, 4.65]) {
    const [px, pz] = at(crossU + du, dv);
    walls.prism(px, pz, 0.96, 0.96, y + 7.2, y + 11.2, 12, WALL, ang, false);
    // White vertical decorative strips around small cupola drum
    for (let k = 0; k < 8; k++) {
      const ca = ang + k * Math.PI / 4;
      walls.box(px + Math.cos(ca) * 0.96, pz + Math.sin(ca) * 0.96, 0.14, 0.14, ca, y + 8.6, y + 11.15, TRIM);
    }
    walls.prism(px, pz, 1.12, 1.12, y + 11.15, y + 11.48, 12, TRIM, ang, true);
    onion(gold, px, pz, y + 11.48, 1.12, 2.05);
    cross(gold, px, pz, y + 13.45, 0.56, ang);
  }

  // 6. Bell Tower over west end of nave (u = -13.2) — chamfered octagonal middle & belfry tiers (cf. IMG_8659, 3205519, 3525996)
  const bellU = -13.2;
  const [bx, bz] = at(bellU, 0);
  // Square lower transition base (embedded seamlessly into narthex roof)
  walls.box(bx, bz, 7.0, 7.0, ang, y - 0.5, y + 9.9, WALL);
  walls.box(bx, bz, 7.6, 7.6, ang, y + 9.9, y + 10.35, TRIM);
  for (const [du, dv] of [[-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5]]) {
    const [px, pz] = at(bellU + du, dv);
    walls.box(px, pz, 0.62, 0.62, ang, y + 0.7, y + 9.9, TRIM);
  }

  // Middle tier: octagonal drum with crisp white recessed panel frames & painted icon panels on cardinal faces!
  const midR = 3.55;
  walls.prism(bx, bz, midR, midR, y + 10.35, y + 15.6, 8, WALL, ang + Math.PI / 8, false);
  walls.prism(bx, bz, midR + 0.45, midR + 0.52, y + 15.6, y + 16.15, 8, TRIM, ang + Math.PI / 8, true);
  const midIn = midR * Math.cos(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = ang + i * Math.PI / 4;
    const fx = bx + Math.cos(a) * midIn, fz = bz + Math.sin(a) * midIn;
    if (i % 2 === 0) {
      // Cardinal face: painted pastel blue-green & gold icon fresco inside crisp white frame (cf. IMG_8659, 3205519)
      iconPanel(walls, fx, fz, a, y + 11.1, 1.55, 3.55, TRIM, '#8ec2cc', '#c9975a', false);
    } else {
      // Diagonal face: white rectangular recessed panel + narrow dark vertical slit opening (cf. IMG_8659!)
      iconPanel(walls, fx, fz, a, y + 11.1, 1.15, 3.55, TRIM, WALL, WALL, false);
      const nx = Math.cos(a), nz = Math.sin(a), txv = -nz, tzv = nx;
      const pt = (s, off, yy) => [fx + nx * off + txv * s, yy, fz + nz * off + tzv * s];
      walls.quad(pt(-0.14, 0.11, y + 12.6), pt(0.14, 0.11, y + 12.6), pt(0.14, 0.11, y + 13.85), pt(-0.14, 0.11, y + 13.85), '#25292e');
    }
  }

  // Upper belfry tier: octagonal with pointed/ogee white arch surrounds, open cardinal belfry arches with blue railings & bells,
  // and tall white-framed blind/louvred arches on diagonal faces (cf. IMG_8652, 8653, 8659, 3525996).
  const belR = 3.15;
  walls.prism(bx, bz, belR, belR, y + 16.15, y + 21.2, 8, WALL, ang + Math.PI / 8, false);
  walls.prism(bx, bz, belR + 0.36, belR + 0.42, y + 21.2, y + 21.65, 8, TRIM, ang + Math.PI / 8, true);
  const belIn = belR * Math.cos(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = ang + i * Math.PI / 4;
    const fx = bx + Math.cos(a) * belIn, fz = bz + Math.sin(a) * belIn;
    const nx = Math.cos(a), nz = Math.sin(a), txv = -nz, tzv = nx;
    const pt = (s, off, yy) => [fx + nx * off + txv * s, yy, fz + nz * off + tzv * s];
    if (i % 2 === 0) {
      // Cardinal open belfry arch: pointed/ogee white surround, deep dark shadow, blue-painted railing at sill, and hanging bell!
      arched(walls, fx, fz, a, y + 16.8, 1.25, 3.65, '#191d22', TRIM, { sill: false, pointed: true, offBase: 0.04 });
      // Blue horizontal balustrade railing across bottom of belfry opening (visible in IMG_8652, 8653, 8659, 3525996)
      walls.quad(pt(-0.62, 0.11, y + 16.82), pt(0.62, 0.11, y + 16.82), pt(0.62, 0.11, y + 17.62), pt(-0.62, 0.11, y + 17.62), BLUE);
      // Horizontal rail bars
      for (const sBar of [-0.4, -0.15, 0.15, 0.4]) {
        walls.quad(pt(sBar - 0.03, 0.125, y + 16.85), pt(sBar + 0.03, 0.125, y + 16.85), pt(sBar + 0.03, 0.125, y + 17.55), pt(sBar - 0.03, 0.125, y + 17.55), '#1c2630');
      }
      // Hanging bronze bell silhouette near top of open belfry arch
      walls.prism(fx - nx * 0.15, fz - nz * 0.15, 0.32, 0.14, y + 18.7, y + 19.35, 10, '#6a5b42', 0, true);
    } else {
      // Diagonal face: narrower tall arched blind/louvred recess in pointed white surround
      arched(walls, fx, fz, a, y + 16.8, 0.78, 3.55, '#8f897b', TRIM, { sill: false, pointed: true, offBase: 0.04 });
      // Subtle horizontal louvre slats
      for (let k = 0; k < 5; k++) {
        const yl = y + 17.2 + k * 0.48;
        walls.quad(pt(-0.32, 0.10, yl), pt(0.32, 0.10, yl), pt(0.32, 0.10, yl + 0.10), pt(-0.32, 0.10, yl + 0.10), '#6d685c');
      }
    }
  }
  // Golden helmet-onion bell tower dome + spire neck + Orthodox cross
  onion(gold, bx, bz, y + 21.62, 3.32, 5.05, true);
  gold.prism(bx, bz, 0.28, 0.24, y + 26.5, y + 27.3, 12, '#efc03c', 0, true);
  cross(gold, bx, bz, y + 27.25, 1.05, ang);

  // 7. West entrance 4-column portico facing the bell-gate (cf. IMG_8659.webp, 3525996.jpg)
  const [px, pz] = at(-19.1, 0);
  // Wide concrete platform + 3 front steps
  walls.box(px, pz, 3.3, 4.8, ang, y - 0.5, y + 0.52, '#9c988e', '#d6d3c8');
  for (let i = 1; i <= 3; i++) {
    const [sx, sz] = at(-20.75 - i * 0.34, 0);
    walls.box(sx, sz, 0.36, 4.2, ang, y - 0.5, y + 0.52 - i * 0.16, '#aba79d', '#dcd9ce');
  }
  // Gabled portico pediment + galvanized roof
  churchHall(walls, f, -20.6, -17.5, 2.35, y + 3.65, y + 4.05, 1.35, TRIM, ROOF, TRIM, true, false);
  // Blue accent architrave stripe under portico eaves (visible in IMG_8659.webp!)
  const [abx, abz] = at(-20.5, 0);
  walls.box(abx, abz, 0.34, 4.65, ang, y + 3.45, y + 3.70, BLUE);
  // 4 smooth round white columns
  for (const v of [-2.05, -0.82, 0.82, 2.05]) {
    const [cx, cz] = at(-20.35, v);
    walls.prism(cx, cz, 0.18, 0.18, y + 0.50, y + 3.55, 12, TRIM, ang, false);
    walls.prism(cx, cz, 0.24, 0.24, y + 0.50, y + 0.72, 12, '#d8d4ca', ang, true);
  }
  // Bright blue double entrance door + flanking exterior arched icon niches on west wall
  const [dx, dz] = at(-17.5, 0);
  arched(walls, dx, dz, ang + Math.PI, y + 0.50, 1.85, 3.25, BLUE, TRIM, { sill: false });
  for (const dv of [-3.3, 3.3]) {
    const [ix, iz] = at(-17.5, dv);
    iconPanel(walls, ix, iz, ang + Math.PI, y + 1.4, 1.05, 2.1, TRIM, '#8bb5c4', '#c07a52', false);
  }
}

// Renovated House of Culture (52 Shevchenka St) modelled closely after dk_plakhtiivka.jpg & dk_side_wall_2023.jpg.
export function cultureHouse(info, m) {
  const WALL = '#a39d9f';    // warm neutral grey renovated plaster (dk_plakhtiivka.jpg)
  const TRIM = '#f5f4f0';    // crisp white pilasters, cornices, window surrounds
  const ROOF = '#712e34';    // deep burgundy metal-tile roof (dk_plakhtiivka.jpg)
  const PLINTH = '#4a3d36';  // dark brown-grey marble/stone plinth & terrace
  const GLASS = '#25313e';   // dark recessed window glass
  const PIPE = '#232426';    // dark charcoal vertical downpipes at front corners (dk_plakhtiivka.jpg)

  const f = frame(info.x, info.z, info.ang);
  const y = info.y;
  m.gy = y;
  // Measured from dk_fp (42.1 m long x 28.4 m front width; rear hall flush with south side v = -14.2..+8.0)
  const face = info.L / 2;
  const hw = 14.2, depth = 9.35, eave = 9.0, back = face - depth;
  const plinthH = 1.65;
  const box = (u0, u1, v0, v1, y0, y1, col, top = col) => {
    const p = f((u0 + u1) / 2, (v0 + v1) / 2, 0);
    m.box(p[0], p[2], u1 - u0, v1 - v0, info.ang, y0, y1, col, top);
  };

  // 1. Main rear auditorium hall (v = -14.2 .. +8.0, width 22.2 m)
  const hallCenterV = -3.1, hallHW = 11.1;
  const uMid = (back + face) / 2;
  const hp = f(0, hallCenterV, 0);
  const hf = frame(hp[0], hp[2], info.ang);
  const hEave = y + 8.35, hRise = 2.95, hOver = hallHW + 0.45;
  const hc = [hf(-face, -hallHW, y - 0.6), hf(uMid, -hallHW, y - 0.6), hf(uMid, hallHW, y - 0.6), hf(-face, hallHW, y - 0.6)];
  const ht = [hf(-face, -hallHW, hEave), hf(uMid, -hallHW, hEave), hf(uMid, hallHW, hEave), hf(-face, hallHW, hEave)];
  for (let i = 0; i < 4; i++) m.quad(hc[i], hc[(i + 1) % 4], ht[(i + 1) % 4], ht[i], WALL);
  for (const s of [-1, 1]) {
    m.quad(hf(-face - 0.3, s * hOver, hEave - 0.1), hf(uMid, s * hOver, hEave - 0.1), hf(uMid, 0, hEave + hRise), hf(-face - 0.3, 0, hEave + hRise), ROOF);
    // White eave cornice & fascia along auditorium side walls
    const vF = s * hOver;
    m.quad(hf(-face - 0.3, vF, hEave - 0.30), hf(back, vF, hEave - 0.30), hf(back, vF, hEave - 0.08), hf(-face - 0.3, vF, hEave - 0.08), TRIM);
  }
  // Ridge cap along auditorium
  m.limb(hf(-face - 0.3, 0, hEave + hRise + 0.04), hf(uMid, 0, hEave + hRise + 0.04), 0.09, 0.09, '#5e2329', 6);
  // Rear (-face) gable wall + trim
  m.tri(hf(-face, -hallHW, hEave), hf(-face, hallHW, hEave), hf(-face, 0, hEave + hRise - 0.08), WALL);
  for (const s of [-1, 1]) {
    m.quad(hf(-face - 0.08, s * hOver, hEave - 0.1), hf(-face - 0.08, 0, hEave + hRise), hf(-face - 0.08, 0, hEave + hRise - 0.42), hf(-face - 0.08, s * (hOver - 0.78), hEave - 0.1), TRIM);
  }
  m.quad(hf(-face - 0.08, -hOver, hEave - 0.42), hf(-face - 0.08, hOver, hEave - 0.42), hf(-face - 0.08, hOver, hEave - 0.05), hf(-face - 0.08, -hOver, hEave - 0.05), TRIM);
  // Rear plinth + tall white-framed side windows with mullions (cf. dk_side_wall_2023.jpg)
  box(-face, back, -hw - 0.08, 8.08, y - 0.6, y + plinthH - 0.15, PLINTH);
  for (let u = -face + 3.5; u < back - 2.5; u += 4.6) {
    for (const vSide of [-hw, 8.0]) {
      const d = vSide < 0 ? -0.06 : 0.06;
      box(u - 0.92, u + 0.92, vSide + d - 0.04, vSide + d + 0.04, y + 2.45, y + 5.65, TRIM);
      box(u - 0.74, u + 0.74, vSide + d * 1.4 - 0.03, vSide + d * 1.4 + 0.03, y + 2.65, y + 5.45, GLASS);
      box(u - 0.04, u + 0.04, vSide + d * 1.7 - 0.02, vSide + d * 1.7 + 0.02, y + 2.65, y + 5.45, TRIM);
      box(u - 0.74, u + 0.74, vSide + d * 1.7 - 0.02, vSide + d * 1.7 + 0.02, y + 4.65, y + 4.73, TRIM);
    }
  }

  // 2. Rear-NE low flat-roofed service annex (u = -face..-13.2, v = +8.0..+14.0)
  box(-face, -13.2, 8.0, 14.0, y - 0.6, y + 4.7, '#b5aba8', '#7d8c92');
  box(-face - 0.15, -13.05, 7.9, 14.15, y + 4.7, y + 4.95, '#68777d', '#86969c');

  // 3. Front two-storey facade block (u = back..face, v = -hw..+hw)
  box(back, face, -hw - 0.08, hw + 0.08, y - 0.6, y + plinthH, PLINTH);
  box(back, face, -hw, hw, y + plinthH, y + eave, WALL);
  const e = y + eave, r = e + 2.4, o = 0.45;
  // Gabled roof along v with raised end parapet gables capped in burgundy metal (cf. dk_plakhtiivka.jpg)
  const c0 = f(back - o, -hw - 0.2, e - 0.1), c1 = f(face + o, -hw - 0.2, e - 0.1);
  const c2 = f(face + o, hw + 0.2, e - 0.1), c3 = f(back - o, hw + 0.2, e - 0.1);
  const rS = f(uMid, -hw - 0.2, r), rN = f(uMid, hw + 0.2, r);
  m.quad(c1, c2, rN, rS, ROOF);
  m.quad(c3, c0, rS, rN, ROOF);
  // End parapet gables on north and south ends of the front block
  for (const s of [-1, 1]) {
    const vIn = s * (hw - 0.2), vOut = s * (hw + 0.28);
    m.tri(f(back - 0.2, vOut, e), f(face + 0.2, vOut, e), f(uMid, vOut, r + 0.38), WALL);
    m.tri(f(back - 0.2, vIn, e), f(face + 0.2, vIn, e), f(uMid, vIn, r + 0.38), WALL);
    m.quad(f(face + 0.2, vIn, e), f(face + 0.2, vOut, e), f(uMid, vOut, r + 0.38), f(uMid, vIn, r + 0.38), ROOF);
    m.quad(f(back - 0.2, vOut, e), f(back - 0.2, vIn, e), f(uMid, vIn, r + 0.38), f(uMid, vOut, r + 0.38), ROOF);
  }
  // Stepped white eave entablature & cornice across entire front facade
  box(face - 0.1, face + 0.34, -hw - 0.22, hw + 0.22, e - 0.44, e + 0.12, TRIM);
  box(face - 0.05, face + 0.20, -hw - 0.15, hw + 0.15, e - 0.62, e - 0.44, '#e6e4de');

  // 4. Central triangular pediment with deep white raking cornice & golden Trident (cf. dk_plakhtiivka.jpg)
  const p = face + 0.34, apex = e + 3.85;
  m.tri(f(p, -8.1, e + 0.05), f(p, 8.1, e + 0.05), f(p, 0, apex), TRIM);
  m.tri(f(p + 0.05, -6.1, e + 0.58), f(p + 0.05, 6.1, e + 0.58), f(p + 0.05, 0, apex - 0.92), WALL);
  // Burgundy roof behind pediment
  for (const s of [-1, 1]) {
    m.quad(f(p + 0.10, s * 8.25, e + 0.05), f(p + 0.10, 0, apex + 0.24), f(uMid, 0, apex + 0.24), f(uMid, s * 8.25, e + 0.05), ROOF);
  }
  // Golden Ukrainian Trident (Tryzub) centred in tympanum
  for (const [v, h] of [[-0.50, 1.38], [0, 1.72], [0.50, 1.38]]) box(p + 0.06, p + 0.20, v - 0.09, v + 0.09, e + 0.95, e + 0.95 + h, '#e3b63a');
  box(p + 0.06, p + 0.20, -0.58, 0.58, e + 0.92, e + 1.14, '#e3b63a');
  box(p + 0.06, p + 0.20, -0.34, 0.34, e + 1.48, e + 1.66, '#e3b63a');

  // 5. 6 wide flat white vertical pilasters with stepped capitals & plinth bases (cf. dk_plakhtiivka.jpg)
  for (const v of [-hw + 0.45, -7.25, -2.55, 2.55, 7.25, hw - 0.45]) {
    const pw = Math.abs(v) > 12 ? 0.48 : 0.62;
    box(face - 0.08, face + 0.28, v - pw, v + pw, y + plinthH, e - 0.86, TRIM);
    box(face - 0.08, face + 0.38, v - pw - 0.14, v + pw + 0.14, e - 0.86, e - 0.58, TRIM);
    box(face - 0.08, face + 0.44, v - pw - 0.20, v + pw + 0.20, e - 0.58, e - 0.42, TRIM);
  }
  // Dark corner rainwater downpipes at both edges of front facade (clearly visible in dk_plakhtiivka.jpg!)
  for (const s of [-1, 1]) {
    m.limb(f(face + 0.20, s * (hw + 0.12), e - 0.10), f(face + 0.20, s * (hw + 0.12), y + 0.15), 0.075, 0.075, PIPE, 8);
  }

  // 6. 5 bays of 2-storey white-framed windows (3-pane wide inner bays, 2-pane outer bays, cf. dk_plakhtiivka.jpg)
  for (const v of [-10.35, -4.85, 0, 4.85, 10.35]) {
    const isOuter = Math.abs(v) > 8;
    const hwWin = isOuter ? 0.72 : 0.96;
    for (const [y0, y1] of [[2.25, 4.85], [5.80, 8.20]]) {
      if (v === 0 && y0 < 4) continue;
      // Wide white surround + projecting sill
      box(face, face + 0.09, v - hwWin - 0.26, v + hwWin + 0.26, y + y0 - 0.24, y + y1 + 0.24, TRIM);
      box(face, face + 0.18, v - hwWin - 0.28, v + hwWin + 0.28, y + y0 - 0.25, y + y0 - 0.14, '#faf9f5');
      // Dark glass
      box(face, face + 0.14, v - hwWin, v + hwWin, y + y0, y + y1, GLASS);
      // White mullions (3-pane for central bays, 2-pane for outer bays)
      if (isOuter) {
        box(face, face + 0.17, v - 0.04, v + 0.04, y + y0, y + y1, TRIM);
      } else {
        box(face, face + 0.17, v - hwWin * 0.36 - 0.035, v - hwWin * 0.36 + 0.035, y + y0, y + y1, TRIM);
        box(face, face + 0.17, v + hwWin * 0.36 - 0.035, v + hwWin * 0.36 + 0.035, y + y0, y + y1, TRIM);
      }
      box(face, face + 0.17, v - hwWin, v + hwWin, y + y1 - 0.62, y + y1 - 0.54, TRIM);
    }
  }
  // Ornate black double entrance door with gold scrollwork accent in centre bay (cf. dk_plakhtiivka.jpg)
  box(face, face + 0.09, -1.32, 1.32, y + plinthH, y + 5.05, TRIM);
  box(face, face + 0.15, -1.04, 1.04, y + plinthH, y + 4.78, '#171718');
  box(face, face + 0.18, -0.025, 0.025, y + plinthH, y + 4.78, '#2d2d2e');
  for (const s of [-0.52, 0.52]) {
    box(face, face + 0.18, s - 0.12, s + 0.12, y + plinthH + 0.85, y + plinthH + 2.35, '#8f7b44');
    box(face, face + 0.19, s - 0.08, s + 0.08, y + plinthH + 0.92, y + plinthH + 2.28, '#171718');
  }

  // 7. Raised dark-stone terrace, 9 wide grey-tiled steps, and black wrought-iron railings (including slanted stair handrails!)
  box(face, face + 3.1, -hw * 0.78, -4.6, y - 0.6, y + plinthH, PLINTH, '#c4c2bd');
  box(face, face + 3.1, 4.6, hw * 0.78, y - 0.6, y + plinthH, PLINTH, '#c4c2bd');
  // Low flanking dark-stone curb walls extending out to corners with dark iron railings (cf. dk_plakhtiivka.jpg)
  for (const [v0, v1] of [[-hw, -hw * 0.78], [hw * 0.78, hw]]) {
    box(face, face + 0.55, v0, v1, y - 0.6, y + 0.95, PLINTH, '#665a52');
    box(face + 0.25, face + 0.35, v0, v1, y + 0.95, y + 1.55, '#1b1b1c');
  }
  for (let i = 0; i < 9; i++) {
    box(face, face + 0.42 * (9 - i) + 2.2, -4.6, 4.6, y - 0.6 + i * 0.18, y + (i + 1) * (plinthH / 9), '#c8c8c3', '#d4d4cf');
  }
  // Black wrought-iron terrace railings + slanted handrails flanking BOTH sides of the stairs (cf. dk_plakhtiivka.jpg!)
  for (const [v0, v1] of [[-hw * 0.78, -4.6], [4.6, hw * 0.78]]) {
    box(face + 2.90, face + 3.00, v0, v1, y + plinthH + 0.90, y + plinthH + 1.00, '#161618');
    box(face + 2.91, face + 2.99, v0, v1, y + plinthH + 0.12, y + plinthH + 0.18, '#161618');
    for (let v = v0; v <= v1; v += 0.45) {
      box(face + 2.92, face + 2.98, v - 0.02, v + 0.02, y + plinthH, y + plinthH + 0.94, '#161618');
    }
    // Short side return railing at outer end of terrace
    const vOut = v0 < 0 ? v0 : v1;
    box(face + 0.2, face + 3.0, vOut - 0.04, vOut + 0.04, y + plinthH + 0.90, y + plinthH + 1.00, '#161618');
  }
  // Slanted wrought-iron handrails running down both edges of the central staircase
  for (const vRail of [-4.52, 4.52]) {
    const pTop = f(face + 2.55, vRail, y + plinthH + 0.95);
    const pBot = f(face + 5.95, vRail, y + 0.92);
    m.limb(pTop, pBot, 0.038, 0.038, '#161618', 6);
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const uP = face + 2.55 + t * 3.40;
      const yStep = y + plinthH * (1 - t);
      m.limb(f(uP, vRail, yStep), f(uP, vRail, yStep + 0.93), 0.025, 0.025, '#161618', 6);
    }
  }
}
