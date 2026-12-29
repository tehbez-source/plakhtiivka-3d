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
  const p = face + 0.34, apex = e + 3.95;
  m.tri(f(p, -6.85, e + 0.05), f(p, 6.85, e + 0.05), f(p, 0, apex), TRIM);
  m.tri(f(p + 0.05, -4.55, e + 0.5), f(p + 0.05, 4.55, e + 0.5), f(p + 0.05, 0, apex - 1.02), WALL);
  // Burgundy roof behind pediment
  for (const s of [-1, 1]) {
    m.quad(f(p + 0.10, s * 7.0, e + 0.05), f(p + 0.10, 0, apex + 0.24), f(uMid, 0, apex + 0.24), f(uMid, s * 7.0, e + 0.05), ROOF);
  }
  // Golden Ukrainian Trident (Tryzub) centred in tympanum
  for (const [v, h] of [[-0.50, 1.38], [0, 1.72], [0.50, 1.38]]) box(p + 0.06, p + 0.20, v - 0.09, v + 0.09, e + 0.95, e + 0.95 + h, '#e3b63a');
  box(p + 0.06, p + 0.20, -0.58, 0.58, e + 0.92, e + 1.14, '#e3b63a');
  box(p + 0.06, p + 0.20, -0.34, 0.34, e + 1.48, e + 1.66, '#e3b63a');

  // 5. 6 wide flat white vertical pilasters with stepped capitals & plinth bases (cf. dk_plakhtiivka.jpg)
  for (const v of [-hw + 0.45, -6.3, -2.22, 2.22, 6.3, hw - 0.45]) {
    const pw = Math.abs(v) > 12 ? 0.44 : Math.abs(v) > 4 ? 0.68 : 0.55;
    box(face - 0.08, face + 0.28, v - pw, v + pw, y + plinthH, e - 0.86, TRIM);
    box(face - 0.08, face + 0.38, v - pw - 0.14, v + pw + 0.14, e - 0.86, e - 0.58, TRIM);
    box(face - 0.08, face + 0.44, v - pw - 0.20, v + pw + 0.20, e - 0.58, e - 0.42, TRIM);
  }
  // Dark corner rainwater downpipes at both edges of front facade (clearly visible in dk_plakhtiivka.jpg!)
  for (const s of [-1, 1]) {
    m.limb(f(face + 0.20, s * (hw + 0.12), e - 0.10), f(face + 0.20, s * (hw + 0.12), y + 0.15), 0.075, 0.075, PIPE, 8);
  }

  // 6. 5 bays of 2-storey white-framed windows (3-pane wide inner bays, 2-pane outer bays, cf. dk_plakhtiivka.jpg)
  for (const v of [-8.77, -4.07, 0, 4.07, 8.77]) {
    const isOuter = Math.abs(v) > 8;
    const hwWin = isOuter ? 0.57 : 0.82;
    for (const [y0, y1] of [[2.33, 4.31], [6.0, 7.83]]) {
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
      if (y0 > 4) box(face, face + 0.17, v - hwWin, v + hwWin, y + y1 - 0.56, y + y1 - 0.49, TRIM);      // a transom only upstairs
    }
  }
  // Black double door with gilt scrolls in a wide white surround, a small canopy on black brackets (lyceum film of 2025)
  const D0 = y + plinthH, gilt = '#c9a869', wall = (v, h, q = 0.17) => f(face + q, v, D0 + h);
  box(face, face + 0.1, -1.32, 1.32, D0, D0 + 3.15, TRIM);
  box(face, face + 0.12, -0.9, 0.9, D0, D0 + 2.72, '#232325');
  for (const s of [-1, 1]) box(face, face + 0.15, s * 0.44 - 0.41, s * 0.44 + 0.41, D0 + 0.05, D0 + 2.68, '#141416');
  for (const s of [-0.07, 0.07]) box(face + 0.15, face + 0.2, s - 0.015, s + 0.015, D0 + 1.05, D0 + 1.3, '#8c8c8c');
  // a scroll: a line that winds round (v, h); from radius r, turning by t radians
  const scroll = (v, h, r, a0, t) => {
    let last = null;
    for (let i = 0; i <= 12; i++) { const k = i / 12, a = a0 + t * k, q = wall(v + Math.cos(a) * r * (1 - 0.75 * k), h + Math.sin(a) * r * (1 - 0.75 * k)); if (last) m.limb(last, q, 0.011, 0.011, gilt, 3); last = q; }
  };
  for (const s of [-1, 1]) {
    const v = s * 0.45;
    m.limb(wall(v, 0.65), wall(v, 1.85), 0.012, 0.012, gilt, 4);
    for (const [h, d] of [[0.85, 1], [1.12, -1], [1.42, 1], [1.7, -1]]) for (const k of [-1, 1]) scroll(v + k * 0.085, h, 0.085, k > 0 ? Math.PI : 0, k * d * 5.2);
    for (const [h, d] of [[2.42, 1], [0.24, -1]]) {
      scroll(s * 0.72, h, 0.12, d * Math.PI / 2, s * d * 5); scroll(s * 0.5, h + d * 0.06, 0.1, d * Math.PI / 2, -s * d * 5); scroll(s * 0.26, h + d * 0.08, 0.1, d * Math.PI / 2, s * d * 5);
      m.limb(wall(s * 0.12, h + d * 0.18), wall(s * 0.8, h + d * 0.18), 0.011, 0.011, gilt, 3);
    }
  }
  box(face, face + 1.15, -1.3, 1.3, D0 + 3.5, D0 + 3.56, '#8e9496', '#6f7577');
  box(face + 1.09, face + 1.17, -1.32, 1.32, D0 + 3.44, D0 + 3.58, '#1b1b1d');
  for (const s of [-1, 1]) {
    box(face, face + 0.05, s * 1.2 - 0.025, s * 1.2 + 0.025, D0 + 2.85, D0 + 3.5, '#161618');
    box(face, face + 1.1, s * 1.2 - 0.02, s * 1.2 + 0.02, D0 + 3.45, D0 + 3.5, '#161618');
    let last = null;
    for (let i = 0; i <= 8; i++) { const a = i * Math.PI / 16, q = f(face + 0.05 + 0.85 * (1 - Math.cos(a)), s * 1.2, D0 + 2.9 + 0.55 * Math.sin(a)); if (last) m.limb(last, q, 0.018, 0.018, '#161618', 4); last = q; }
  }
  const TV = 8.7, SV = 3.55;   // half widths of the terrace and of the stairs (front photo)
  // tiles along the foot of the wall above the terrace
  for (const s of [-1, 1]) { const [a, b] = [s * 1.35, s * TV].sort((p1, p2) => p1 - p2); box(face - 0.02, face + 0.34, a, b, D0, D0 + 0.26, '#8f9599'); }

  // 7. Raised dark-stone terrace, 9 wide grey-tiled steps, and black wrought-iron railings (including slanted stair handrails!)
  box(face, face + 3.1, -TV, -SV, y - 0.6, y + plinthH, PLINTH, '#c4c2bd');
  box(face, face + 3.1, SV, TV, y - 0.6, y + plinthH, PLINTH, '#c4c2bd');
  // Low flanking dark-stone curb walls extending out to corners with dark iron railings (cf. dk_plakhtiivka.jpg)
  for (const [v0, v1] of [[-hw, -TV], [TV, hw]]) {
    box(face, face + 0.55, v0, v1, y - 0.6, y + 0.95, PLINTH, '#665a52');
    box(face + 0.25, face + 0.35, v0, v1, y + 0.95, y + 1.55, '#1b1b1c');
  }
  for (let i = 0; i < 9; i++) {
    box(face, face + 0.42 * (9 - i) + 2.2, -SV, SV, y - 0.6 + i * 0.18, y + (i + 1) * (plinthH / 9), '#c8c8c3', '#d4d4cf');
  }
  // Black wrought-iron terrace railings + slanted handrails flanking BOTH sides of the stairs (cf. dk_plakhtiivka.jpg!)
  for (const [v0, v1] of [[-TV, -SV], [SV, TV]]) {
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
  for (const vRail of [-SV + 0.06, SV - 0.06]) {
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
