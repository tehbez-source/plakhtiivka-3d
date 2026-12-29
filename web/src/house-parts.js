// Modular Bessarabian architectural components for village houses, sheds, farms, and public buildings.
import { LITE } from './device.js';
import { CHIMNEYS } from './smoke.js';
import { GLASS_UV } from './house-textures.js';

export const UV_SCALE = {
  slateU: 1 / 3.6, slateV: 1 / 3.1,
  metalU: 1 / 2.88, metalV: 1 / 2.8,
  plasterU: 1 / 4.0, plasterV: 1 / 4.0,
  masonryU: 1 / 3.2, masonryV: 1 / 2.4,
};

// Multiply hex color brightness by factor k (clamped 0..255).
export function tint(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * k)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * k)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * k)));
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

// Deterministic integer hash from building coordinates.
export function hash2(x, z) {
  let h = (Math.imul(Math.round(x * 10), 374761393) + Math.imul(Math.round(z * 10), 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

// Helper for placing outward-wound quads on any of the 4 vertical faces of a frame `f`.
// face: 'v+' (v=+w, normal +v), 'v-' (v=-w, normal -v), 'u+' (u=+l, normal +u), 'u-' (u=-l, normal -u).
// Local (t, off, y): t runs left-to-right when viewed from outside; off is outward distance from face plane.
export function facePoint(f, face, baseCoord, t, off, y) {
  if (face === 'v+') return f(t, baseCoord + off, y);
  if (face === 'v-') return f(-t, baseCoord - off, y);
  if (face === 'u+') return f(baseCoord + off, -t, y);
  return f(baseCoord - off, t, y); // 'u-'
}

// Outward-wound rectangle on a vertical wall face.
export function faceQuad(m, f, face, baseCoord, t0, t1, y0, y1, off, col, uv = null, kBot = 1, kTop = 1) {
  const p0 = facePoint(f, face, baseCoord, t0, off, y0);
  const p1 = facePoint(f, face, baseCoord, t1, off, y0);
  const p2 = facePoint(f, face, baseCoord, t1, off, y1);
  const p3 = facePoint(f, face, baseCoord, t0, off, y1);
  if (uv) m.quadUV(p0, p1, p2, p3, col, uv[0], uv[1], uv[2], uv[3], kBot, kBot, kTop, kTop);
  else m.quad(p0, p1, p2, p3, col);
}

// Thin 3D protruding trim ledge (top, front, underside + optional ends) on a wall face.
export function faceLedge(m, f, face, baseCoord, t0, t1, y0, y1, off0, off1, col, topCol = col) {
  const pt = (t, o, y) => facePoint(f, face, baseCoord, t, o, y);
  const b0 = pt(t0, off1, y0), b1 = pt(t1, off1, y0), t1f = pt(t1, off1, y1), t0f = pt(t0, off1, y1);
  const b0i = pt(t0, off0, y0), b1i = pt(t1, off0, y0), t1i = pt(t1, off0, y1), t0i = pt(t0, off0, y1);
  // Front face
  m.quad(b0, b1, t1f, t0f, col);
  // Top face (catches sunlight)
  m.quad(t0f, t1f, t1i, t0i, topCol);
  if (LITE) return;
  // Underside (shadowed)
  m.quad(b0i, b1i, b1, b0, tint(col, 0.78));
  // Left & right caps
  m.quad(b0i, b0, t0f, t0i, tint(col, 0.9));
  m.quad(b1, b1i, t1i, t1f, tint(col, 0.9));
}

// Detailed window with outer casing (optional stepped Bessarabian moulded plaster surround),
// recessed textured glass, projecting 3D sill, optional top drip lintel / pediment, and optional painted wooden shutters.
export function addWindow(detail, glass, f, face, baseCoord, tCenter, ya, yb, hw, style, opts) {
  const { frameCol, sillCol, shutterCol, lintel, pediment, mouldedCol = null } = opts;
  const cw = hw + 0.11;
  // Optional outer stepped moulded plaster surround (cf. olx/11unjB_02.jpg, YlLw0_10.jpg)
  if (mouldedCol) {
    const mw = cw + 0.10;
    faceQuad(detail, f, face, baseCoord, tCenter - mw, tCenter + mw, ya - 0.11, yb + 0.19, 0.022, mouldedCol);
  }
  // Outer casing (наличник)
  faceQuad(detail, f, face, baseCoord, tCenter - cw, tCenter + cw, ya - 0.08, yb + 0.10, 0.038, frameCol);
  // Glass pane (mipmapped texture has mullions, dark reveal, sky reflection & tulle curtains)
  faceQuad(glass, f, face, baseCoord, tCenter - hw, tCenter + hw, ya, yb, 0.062, '#ffffff', GLASS_UV[style]);
  // Projecting 3D window sill (підвіконня)
  faceLedge(detail, f, face, baseCoord, tCenter - cw - 0.05, tCenter + cw + 0.05, ya - 0.10, ya - 0.01, 0.02, 0.15, sillCol, tint(sillCol, 1.04));
  // Top lintel / drip hood (сандрик)
  if (lintel && !LITE) {
    faceLedge(detail, f, face, baseCoord, tCenter - cw - 0.06, tCenter + cw + 0.06, yb + 0.08, yb + 0.17, 0.02, 0.12, mouldedCol || frameCol, tint(mouldedCol || frameCol, 1.03));
  }
  if (pediment) {
    const pL = facePoint(f, face, baseCoord, tCenter - cw - 0.02, 0.075, yb + 0.16);
    const pR = facePoint(f, face, baseCoord, tCenter + cw + 0.02, 0.075, yb + 0.16);
    const pT = facePoint(f, face, baseCoord, tCenter, 0.075, yb + 0.36);
    detail.tri(pL, pR, pT, mouldedCol || frameCol);
  }
  // Open painted wooden shutters (ставні)
  if (shutterCol) {
    const sw = Math.min(hw * 0.78, 0.38);
    const insetCol = tint(shutterCol, 0.85);
    for (const s of [-1, 1]) {
      const s0 = s < 0 ? tCenter - cw - sw - 0.02 : tCenter + cw + 0.02;
      const s1 = s < 0 ? tCenter - cw - 0.02 : tCenter + cw + sw + 0.02;
      faceQuad(detail, f, face, baseCoord, s0, s1, ya - 0.04, yb + 0.06, 0.052, shutterCol);
      if (!LITE) faceQuad(detail, f, face, baseCoord, s0 + 0.05, s1 - 0.05, ya + 0.08, yb - 0.06, 0.066, insetCol);
    }
  }
}

// Panelled entrance door with frame, threshold, and optional upper glass light.
// Ground floor of a building whose corners stand between gmin and gmax: at the upper side of the slope, so that no wall
// sinks into the ground; the plinth shows on the lower side. On steep ground a yard is cut into the slope a little.
export function floorLevel(gmin, gmax) {
  const fall = gmax - gmin;
  return gmax - Math.min(0.1, fall * 0.3) - 0.35 * Math.max(0, fall - 1.3);
}

export function addDoor(detail, glass, f, face, baseCoord, tCenter, yFloor, doorH, hw, doorCol, frameCol, hasGlass = true) {
  faceQuad(detail, f, face, baseCoord, tCenter - hw - 0.10, tCenter + hw + 0.10, yFloor - 0.04, yFloor + doorH + 0.10, 0.035, frameCol);
  faceQuad(detail, f, face, baseCoord, tCenter - hw, tCenter + hw, yFloor, yFloor + doorH, 0.055, doorCol);
  // Recessed lower panel accent
  faceQuad(detail, f, face, baseCoord, tCenter - hw + 0.12, tCenter + hw - 0.12, yFloor + 0.18, yFloor + doorH * 0.48, 0.07, tint(doorCol, 0.84));
  if (hasGlass) {
    faceQuad(glass, f, face, baseCoord, tCenter - hw + 0.14, tCenter + hw - 0.14, yFloor + doorH * 0.56, yFloor + doorH - 0.16, 0.075, '#ffffff', GLASS_UV.attic);
  }
}

// 4-sided outward-wound main walls + gable/shed infill walls with metric UVs and eave AO.
export function addMainWalls(wallM, f, l, w, y0, e, roof, rise, shedRise, wallCol, su, sv, gableM = wallM, gableCol = wallCol) {
  const h = (e - y0) * sv;
  const ul = (2 * l) * su, uw = (2 * w) * su;
  const b0 = f(-l, -w, y0), b1 = f(l, -w, y0), b2 = f(l, w, y0), b3 = f(-l, w, y0);
  const t0 = f(-l, -w, e), t1 = f(l, -w, e), t2 = f(l, w, e), t3 = f(-l, w, e);

  // Subtle baked AO under roof eaves (0.87) and near ground (0.94)
  const kBot = 0.95, kTop = 0.87;
  // +v wall
  wallM.quadUV(b3, b2, t2, t3, wallCol, [0, 0], [ul, 0], [ul, h], [0, h], kBot, kBot, kTop, kTop);
  // -v wall
  wallM.quadUV(b1, b0, t0, t1, wallCol, [0, 0], [ul, 0], [ul, h], [0, h], kBot, kBot, kTop, kTop);
  // +u wall
  wallM.quadUV(b2, b1, t1, t2, wallCol, [0, 0], [uw, 0], [uw, h], [0, h], kBot, kBot, kTop, kTop);
  // -u wall
  wallM.quadUV(b0, b3, t3, t0, wallCol, [0, 0], [uw, 0], [uw, h], [0, h], kBot, kBot, kTop, kTop);

  if (roof === 0) {
    // Outward-wound triangular gable walls on +u and -u
    const gh = rise * sv;
    const gCol = gableCol;
    gableM.triUV(
      f(l, w, e), f(l, -w, e), f(l, 0, e + rise - 0.04), gCol,
      [0, 0], [uw, 0], [uw * 0.5, gh], 0.98, 0.98, 0.86,
    );
    gableM.triUV(
      f(-l, -w, e), f(-l, w, e), f(-l, 0, e + rise - 0.04), gCol,
      [0, 0], [uw, 0], [uw * 0.5, gh], 0.98, 0.98, 0.86,
    );
  } else if (roof === 2) {
    // Shed roof rises toward +v: close high +v wall and both triangular side wedges (-u and +u)
    const sh = shedRise * sv;
    const eHi = e + shedRise - 0.03;
    wallM.quadUV(
      f(-l, w, e), f(l, w, e), f(l, w, eHi), f(-l, w, eHi), wallCol,
      [0, 0], [ul, 0], [ul, sh], [0, sh], 0.96, 0.96, 0.88, 0.88,
    );
    wallM.triUV(f(l, w, e), f(l, -w, e), f(l, w, eHi), wallCol, [0, 0], [uw, 0], [0, sh], 0.96, 0.96, 0.88);
    wallM.triUV(f(-l, -w, e), f(-l, w, e), f(-l, w, eHi), wallCol, [0, 0], [uw, 0], [uw, sh], 0.96, 0.96, 0.88);
  }
}

// `og` is the overhang at the -u and +u ends (0 where the roof runs into the next part of the house, which also has no
// bargeboards then). `patch` = { u, mesh, col, su, sv }: from u to the +u end the covering is another one.
// 3D Roof with true outward/upward metric UVs, fascia boards, gable bargeboards, soffits, and ridge/hip caps.
export function addRoof(roofM, trimM, f, l, w, e, roof, rise, shedRise, o, og, roofCol, su, sv, fasciaCol, soffitCol, ridgeCol, fasciaH, patch = null) {
  const [og0, og1] = og;
  if (roof === 2) {
    // Shed roof sloping down from +v (high) to -v (low)
    const yLo = e - 0.08, yHi = e + shedRise + 0.04;
    const p0 = f(-l - og0, -w - o, yLo), p1 = f(l + og1, -w - o, yLo);
    const p2 = f(l + og1, w + o, yHi), p3 = f(-l - og0, w + o, yHi);
    // upward normal with v_tex running up the slope: p1 -> p0 -> p3 -> p2
    const lane = (u0, u1, m, col, su, sv) => {
      const len = (u1 - u0) * su, slp = Math.hypot(2 * (w + o), yHi - yLo) * sv;
      m.quadUV(f(u1, -w - o, yLo), f(u0, -w - o, yLo), f(u0, w + o, yHi), f(u1, w + o, yHi), col,
        [0, 0], [len, 0], [len, slp], [0, slp], 0.94, 0.94, 1.02, 1.02);
    };
    lane(-l - og0, patch ? patch.u : l + og1, roofM, roofCol, su, sv);
    if (patch) lane(patch.u, l + og1, patch.mesh, patch.col, patch.su, patch.sv);

    // 4-sided fascia thickness
    const fh = fasciaH;
    const q0 = f(-l - og0, -w - o, yLo - fh), q1 = f(l + og1, -w - o, yLo - fh);
    const q2 = f(l + og1, w + o, yHi - fh), q3 = f(-l - og0, w + o, yHi - fh);
    trimM.quad(q1, q0, p0, p1, fasciaCol);
    trimM.quad(q3, q2, p2, p3, fasciaCol);
    trimM.quad(q2, q1, p1, p2, fasciaCol);
    trimM.quad(q0, q3, p3, p0, fasciaCol);
    return;
  }

  const slope = rise / Math.max(w, 0.5);
  const ye = e - Math.min(o * slope, 0.24);
  const yRidge = e + rise;
  const fh = fasciaH;

  if (roof === 0) {
    // GABLE ROOF
    const La = -l - og0, Lb = l + og1, Wr = w + o;
    const e0 = f(La, -Wr, ye), e1 = f(Lb, -Wr, ye), e2 = f(Lb, Wr, ye), e3 = f(La, Wr, ye);
    const r0 = f(La, 0, yRidge), r1 = f(Lb, 0, yRidge);
    const lane = (u0, u1, m, col, su, sv) => {
      const uLen = (u1 - u0) * su, vSlp = Math.hypot(Wr, yRidge - ye) * sv, a = f(u0, 0, yRidge), b = f(u1, 0, yRidge);
      // +v slope, then -v slope (outward and up)
      m.quadUV(f(u0, Wr, ye), f(u1, Wr, ye), b, a, col, [0, 0], [uLen, 0], [uLen, vSlp], [0, vSlp], 0.94, 0.94, 1.02, 1.02);
      m.quadUV(f(u1, -Wr, ye), f(u0, -Wr, ye), a, b, col, [0, 0], [uLen, 0], [uLen, vSlp], [0, vSlp], 0.94, 0.94, 1.02, 1.02);
    };
    lane(La, patch ? patch.u : Lb, roofM, roofCol, su, sv);
    if (patch) lane(patch.u, Lb, patch.mesh, patch.col, patch.su, patch.sv);

    // Eave fascia boards (+v and -v)
    const f0 = f(La, -Wr, ye - fh), f1 = f(Lb, -Wr, ye - fh), f2 = f(Lb, Wr, ye - fh), f3 = f(La, Wr, ye - fh);
    trimM.quad(f3, f2, e2, e3, fasciaCol);
    trimM.quad(f1, f0, e0, e1, fasciaCol);

    // Horizontal under-eave soffits closing overhang back to main walls
    trimM.quad(f(La, w, ye - fh), f(Lb, w, ye - fh), f2, f3, soffitCol);
    trimM.quad(f(Lb, -w, ye - fh), f(La, -w, ye - fh), f0, f1, soffitCol);

    // Gable bargeboards (вітровики) + underside gable soffits on both +u and -u ends
    const rf0 = f(La, 0, yRidge - fh * 1.05), rf1 = f(Lb, 0, yRidge - fh * 1.05);
    if (og1 > 0) {
      trimM.quad(f2, rf1, r1, e2, fasciaCol);
      trimM.quad(rf1, f1, e1, r1, fasciaCol);
      trimM.quad(f(l, w, ye - fh), f(l, 0, yRidge - fh * 1.05), rf1, f2, soffitCol);
      trimM.quad(f(l, 0, yRidge - fh * 1.05), f(l, -w, ye - fh), f1, rf1, soffitCol);
    }
    if (og0 > 0) {
      trimM.quad(f0, rf0, r0, e0, fasciaCol);
      trimM.quad(rf0, f3, e3, r0, fasciaCol);
      trimM.quad(f(-l, -w, ye - fh), f(-l, 0, yRidge - fh * 1.05), rf0, f0, soffitCol);
      trimM.quad(f(-l, 0, yRidge - fh * 1.05), f(-l, w, ye - fh), f3, rf0, soffitCol);
    }

    // Raised ridge cap (коньок)
    const rcW = 0.14, rcH = 0.065;
    const rcA = f(La - 0.03, 0, yRidge + rcH), rcB = f(Lb + 0.03, 0, yRidge + rcH);
    const rcP0 = f(La - 0.03, rcW, yRidge - rcW * slope + 0.02);
    const rcP1 = f(Lb + 0.03, rcW, yRidge - rcW * slope + 0.02);
    const rcN0 = f(La - 0.03, -rcW, yRidge - rcW * slope + 0.02);
    const rcN1 = f(Lb + 0.03, -rcW, yRidge - rcW * slope + 0.02);
    trimM.quad(rcP0, rcP1, rcB, rcA, ridgeCol);
    trimM.quad(rcN1, rcN0, rcA, rcB, ridgeCol);
  } else {
    // HIP ROOF
    const Lr = l + o, Wr = w + o;
    const ins = Math.min(w * 0.92, l * 0.72);
    const ru0 = -l + ins, ru1 = l - ins;
    const e0 = f(-Lr, -Wr, ye), e1 = f(Lr, -Wr, ye), e2 = f(Lr, Wr, ye), e3 = f(-Lr, Wr, ye);
    const r0 = f(ru0, 0, yRidge), r1 = f(ru1, 0, yRidge);
    const uTotal = (2 * Lr) * su;
    const uA = (ru0 + Lr) * su, uB = (ru1 + Lr) * su;
    const vSlp = Math.hypot(Wr, yRidge - ye) * sv;
    const hipSlp = Math.hypot(Lr - ru1, yRidge - ye) * sv;
    const wTotal = (2 * Wr) * su;

    // +v trapezoid
    roofM.quadUV(e3, e2, r1, r0, roofCol, [0, 0], [uTotal, 0], [uB, vSlp], [uA, vSlp], 0.94, 0.94, 1.02, 1.02);
    // -v trapezoid
    roofM.quadUV(e1, e0, r0, r1, roofCol, [0, 0], [uTotal, 0], [uTotal - uA, vSlp], [uTotal - uB, vSlp], 0.94, 0.94, 1.02, 1.02);
    // +u hip triangle: e2 -> e1 -> r1 (outward +u and +y)
    roofM.triUV(e2, e1, r1, roofCol, [0, 0], [wTotal, 0], [wTotal * 0.5, hipSlp], 0.94, 0.94, 1.02);
    // -u hip triangle: e0 -> e3 -> r0 (outward -u and +y)
    roofM.triUV(e0, e3, r0, roofCol, [0, 0], [wTotal, 0], [wTotal * 0.5, hipSlp], 0.94, 0.94, 1.02);

    // 4-sided eave fascia + soffit
    const f0 = f(-Lr, -Wr, ye - fh), f1 = f(Lr, -Wr, ye - fh), f2 = f(Lr, Wr, ye - fh), f3 = f(-Lr, Wr, ye - fh);
    trimM.quad(f3, f2, e2, e3, fasciaCol);
    trimM.quad(f1, f0, e0, e1, fasciaCol);
    trimM.quad(f2, f1, e1, e2, fasciaCol);
    trimM.quad(f0, f3, e3, e0, fasciaCol);

    const w0 = f(-l, -w, ye - fh), w1 = f(l, -w, ye - fh), w2 = f(l, w, ye - fh), w3 = f(-l, w, ye - fh);
    trimM.quad(w3, w2, f2, f3, soffitCol);
    trimM.quad(w1, w0, f0, f1, soffitCol);
    trimM.quad(w2, w1, f1, f2, soffitCol);
    trimM.quad(w0, w3, f3, f0, soffitCol);

    // Central ridge cap + 4 subtle hip ridge strips
    const rcW = 0.13, rcH = 0.06;
    if (ru1 > ru0 + 0.2) {
      const rcA = f(ru0, 0, yRidge + rcH), rcB = f(ru1, 0, yRidge + rcH);
      trimM.quad(f(ru0, rcW, yRidge - rcW * slope + 0.02), f(ru1, rcW, yRidge - rcW * slope + 0.02), rcB, rcA, ridgeCol);
      trimM.quad(f(ru1, -rcW, yRidge - rcW * slope + 0.02), f(ru0, -rcW, yRidge - rcW * slope + 0.02), rcA, rcB, ridgeCol);
    }
    for (const [endP, ridgeP] of [[e0, r0], [e3, r0], [e1, r1], [e2, r1]]) {
      trimM.limb(
        [endP[0], endP[1] + 0.025, endP[2]],
        [ridgeP[0], ridgeP[1] + 0.04, ridgeP[2]],
        0.045, 0.052, ridgeCol, 4,
      );
    }
  }
}

// Broken (mansard) roof: steep below, flat above, with its gable walls. One such house on Tsentralna street was seen well.
export function addMansard(wallM, roofM, trimM, f, l, w, e, rise, o, og, gableCol, roofCol, su, sv, wsu, wsv, fasciaCol, ridgeCol, fasciaH) {
  const La = -l - og[0], Lb = l + og[1], knee = w * 0.62, yk = e + rise * 0.68, yr = e + rise, ye = e - 0.16;
  const line = [[w + o, ye], [knee + 0.12, yk], [0, yr]], len = (Lb - La) * su;
  for (const s of [-1, 1]) {
    let v0 = 0;
    for (let i = 0; i < 2; i++) {
      const [a, ya] = line[i], [b, yb] = line[i + 1], v1 = v0 + Math.hypot(a - b, yb - ya) * sv;
      const u0 = s > 0 ? La : Lb, u1 = s > 0 ? Lb : La;
      roofM.quadUV(f(u0, s * a, ya), f(u1, s * a, ya), f(u1, s * b, yb), f(u0, s * b, yb), roofCol, [0, v0], [len, v0], [len, v1], [0, v1], 0.94, 0.94, 1.02, 1.02);
      v0 = v1;
      // boards along the edges of the gables, seen from both sides
      for (const u of [La, Lb]) {
        const p = [f(u, s * a, ya - fasciaH), f(u, s * b, yb - fasciaH), f(u, s * b, yb), f(u, s * a, ya)];
        trimM.quad(...p, fasciaCol);
        trimM.quad(p[3], p[2], p[1], p[0], fasciaCol);
      }
    }
    const p = [f(La, s * (w + o), ye - fasciaH), f(Lb, s * (w + o), ye - fasciaH), f(Lb, s * (w + o), ye), f(La, s * (w + o), ye)];
    if (s > 0) trimM.quad(...p, fasciaCol); else trimM.quad(p[1], p[0], p[3], p[2], fasciaCol);
    // the wall of the gable: a trapezium and a triangle on it, each half by itself
    const g = [[0, e], [w, e], [knee, yk], [0, yr - 0.05]];
    for (const [end, u] of [[-1, -l], [1, l]]) {
      const q = g.map(([v, y]) => f(u, s * v, y)), t = g.map(([v, y]) => [v * wsu, (y - e) * wsv]), turn = end * s > 0;
      const k = turn ? [1, 0, 3, 2] : [0, 1, 2, 3];
      wallM.quadUV(...k.map((i) => q[i]), gableCol, ...k.map((i) => t[i]), 0.98, 0.98, 0.9, 0.9);
    }
  }
  trimM.quad(f(La, 0.16, yr - 0.02), f(Lb, 0.16, yr - 0.02), f(Lb, 0, yr + 0.06), f(La, 0, yr + 0.06), ridgeCol);
  trimM.quad(f(Lb, -0.16, yr - 0.02), f(La, -0.16, yr - 0.02), f(La, 0, yr + 0.06), f(Lb, 0, yr + 0.06), ridgeCol);
}

// Masonry chimney with stepped corbelled crown + pitched sheet-metal cap, OR smooth round stove flue pipe.
export function addChimney(masonryM, trimM, f, ang, uPos, vPos, yBase, yTop, isPipe, brickCol, capCol, smoke = 1) {
  const p = f(uPos, vPos, 0);
  if (smoke) CHIMNEYS.push([p[0], yTop + (isPipe ? 0.3 : 0.25), p[2], masonryM.gy, smoke]);
  if (isPipe) {
    // Slender round asbestos-cement / galvanized flue pipe with conical rain cap (8 sides -> smooth shaded!)
    trimM.prism(p[0], p[2], 0.12, 0.11, yBase, yTop + 0.15, 8, '#a8adaa', ang, false);
    trimM.prism(p[0], p[2], 0.15, 0.15, yTop - 0.05, yTop + 0.02, 8, '#7b8082', ang, false);
    trimM.prism(p[0], p[2], 0.24, 0.02, yTop + 0.20, yTop + 0.36, 8, capCol, ang, false);
    return;
  }
  const s = 0.56;
  masonryM.boxUV(p[0], p[2], s, s, ang, yBase, yTop, brickCol, tint(brickCol, 0.6), UV_SCALE.masonryU, UV_SCALE.masonryV, 0.92, 1.0);
  // Corbelled crown collar
  trimM.box(p[0], p[2], s + 0.14, s + 0.14, ang, yTop - 0.10, yTop + 0.03, tint(brickCol, 0.85), '#3a3430');
  // Four short metal legs + pitched sheet-metal rain cap (ковпак)
  const capY = yTop + 0.20;
  for (const [du, dv] of [[-0.22, -0.22], [0.22, -0.22], [0.22, 0.22], [-0.22, 0.22]]) {
    const leg = f(uPos + du, vPos + dv, 0);
    trimM.box(leg[0], leg[2], 0.035, 0.035, ang, yTop + 0.02, capY, '#3a3d40');
  }
  trimM.prism(p[0], p[2], 0.48, 0.03, capY, capY + 0.22, 4, capCol, ang + Math.PI / 4, false);
}

// Long glazed Bessarabian wooden veranda (веранда) along the yard side (cf. olx/YlLw0_08.jpg, YlLw0_11.jpg, 11unjB_00.jpg).
export function addVeranda(masonryM, wallM, roofM, trimM, detailM, glassM, f, ang, w, vSide, u0, u1, depth, y0, floor, e, roofCol, su, sv, plinthCol, wallCol, frameCol, fasciaCol, redSteps = true) {
  const vLen = u1 - u0;
  const uMid = (u0 + u1) * 0.5;
  const vInner = vSide * w;
  const vOuter = vSide * (w + depth);
  const vMid = vSide * (w + depth * 0.5);
  const face = vSide > 0 ? 'v+' : 'v-';
  const yPlinth = floor + 0.44;
  const ySill = floor + 1.02;
  const yHead = Math.min(e - 0.42, floor + 2.34);
  const yEave = Math.min(e - 0.34, floor + 2.46);
  const yWallMeet = e - 0.04;

  // 1. Masonry plinth base
  const pCenter = f(uMid, vMid, 0);
  masonryM.boxUV(pCenter[0], pCenter[2], vLen + 0.08, depth + 0.06, ang, y0, yPlinth, plinthCol, tint(plinthCol, 1.15), UV_SCALE.masonryU, UV_SCALE.masonryV);

  // 2. Plastered / painted lower wainscot wall (front + both ends)
  wallM.boxUV(pCenter[0], pCenter[2], vLen, depth, ang, yPlinth, ySill, wallCol, null, UV_SCALE.plasterU, UV_SCALE.plasterV, 0.94, 0.98);

  // 3. Upper header band + corner posts
  trimM.box(pCenter[0], pCenter[2], vLen + 0.04, depth + 0.04, ang, yHead, yEave, frameCol);
  for (const uPost of [u0 + 0.08, u1 - 0.08]) {
    const pp = f(uPost, vOuter - vSide * 0.08, 0);
    trimM.box(pp[0], pp[2], 0.16, 0.16, ang, yPlinth, yEave, frameCol);
  }

  // 4. Continuous narrow-muntin wooden glazed veranda ribbon across front + ends
  const doorSlot = vLen > 3.8 ? 1.48 : 0;
  const winStart = u0 + 0.18;
  const winEnd = u1 - 0.18 - doorSlot;
  const nPanes = Math.max(2, Math.round((winEnd - winStart) / 1.18));
  const step = (winEnd - winStart) / nPanes;
  for (let i = 0; i < nPanes; i++) {
    const a = winStart + i * step + 0.04;
    const b = winStart + (i + 1) * step - 0.04;
    const ta = vSide > 0 ? a : -b;
    const tb = vSide > 0 ? b : -a;
    faceQuad(detailM, f, face, vOuter, ta - 0.04, tb + 0.04, ySill - 0.03, yHead + 0.03, 0.015, frameCol);
    faceQuad(glassM, f, face, vOuter, ta, tb, ySill + 0.02, yHead - 0.02, 0.035, '#ffffff', GLASS_UV.veranda);
  }
  // Sill ledge along veranda front
  const fA = vSide > 0 ? winStart : -winEnd;
  const fB = vSide > 0 ? winEnd : -winStart;
  faceLedge(detailM, f, face, vOuter, fA, fB, ySill - 0.06, ySill + 0.02, 0.0, 0.10, frameCol);

  // Side glazed panes on the two short ends of the veranda
  const sideA = Math.min(vInner, vOuter) + 0.14;
  const sideB = Math.max(vInner, vOuter) - 0.14;
  if (sideB > sideA + 0.4) {
    faceQuad(detailM, f, 'u+', u1, -sideB - 0.04, -sideA + 0.04, ySill - 0.03, yHead + 0.03, 0.015, frameCol);
    faceQuad(glassM, f, 'u+', u1, -sideB, -sideA, ySill + 0.02, yHead - 0.02, 0.035, '#ffffff', GLASS_UV.veranda);
    faceQuad(detailM, f, 'u-', u0, sideA - 0.04, sideB + 0.04, ySill - 0.03, yHead + 0.03, 0.015, frameCol);
    faceQuad(glassM, f, 'u-', u0, sideA, sideB, ySill + 0.02, yHead - 0.02, 0.035, '#ffffff', GLASS_UV.veranda);
  }

  // Double glazed wooden veranda entrance door + small stoop with plastered cheek walls and red-painted steps (cf. olx/YlLw0_08.jpg!)
  if (doorSlot > 0) {
    const uDoor = u1 - 0.82;
    const tDoor = vSide > 0 ? uDoor : -uDoor;
    addDoor(detailM, glassM, f, face, vOuter, tDoor, floor + 0.34, Math.min(2.04, yHead - floor - 0.34), 0.62, frameCol, tint(frameCol, 0.90), true);
    const stepSideCol = redSteps ? '#8f3b32' : '#96928a';
    const stepTopCol = redSteps ? '#a8493e' : '#beb9b0';
    const st1 = f(uDoor, vOuter + vSide * 0.28, 0);
    const st2 = f(uDoor, vOuter + vSide * 0.58, 0);
    masonryM.boxUV(st1[0], st1[2], 1.48, 0.54, ang, y0, floor + 0.34, stepSideCol, stepTopCol, UV_SCALE.masonryU, UV_SCALE.masonryV);
    masonryM.boxUV(st2[0], st2[2], 1.48, 0.32, ang, y0, floor + 0.16, stepSideCol, stepTopCol, UV_SCALE.masonryU, UV_SCALE.masonryV);
    // Low plastered stoop cheek walls flanking the red steps (cf. olx/YlLw0_08.jpg)
    for (const s of [-1, 1]) {
      const ck = f(uDoor + s * 0.82, vOuter + vSide * 0.36, 0);
      wallM.boxUV(ck[0], ck[2], 0.18, 0.72, ang, y0, floor + 0.72, wallCol, tint(wallCol, 1.06), UV_SCALE.plasterU, UV_SCALE.plasterV);
    }
  }

  // 5. Lean-to shed roof over the veranda
  const vo = 0.25;
  const rU0 = u0 - vo, rU1 = u1 + vo;
  const rVOut = vSide * (w + depth + vo);
  const rVIn = vSide * w;
  const slpLen = Math.hypot(depth + vo, yWallMeet - yEave) * sv;
  const rLen = (rU1 - rU0) * su;
  const p0 = f(rU0, rVOut, yEave), p1 = f(rU1, rVOut, yEave);
  const p2 = f(rU1, rVIn, yWallMeet), p3 = f(rU0, rVIn, yWallMeet);
  if (vSide > 0) {
    roofM.quadUV(p0, p1, p2, p3, roofCol, [0, 0], [rLen, 0], [rLen, slpLen], [0, slpLen], 0.94, 0.94, 1.0, 1.0);
    trimM.quad(f(rU0, rVOut, yEave - 0.13), f(rU1, rVOut, yEave - 0.13), p1, p0, fasciaCol);
    trimM.quad(f(rU1, rVOut, yEave - 0.13), f(rU1, rVIn, yWallMeet - 0.10), p2, p1, fasciaCol);
    trimM.quad(f(rU0, rVIn, yWallMeet - 0.10), f(rU0, rVOut, yEave - 0.13), p0, p3, fasciaCol);
  } else {
    roofM.quadUV(p1, p0, p3, p2, roofCol, [0, 0], [rLen, 0], [rLen, slpLen], [0, slpLen], 0.94, 0.94, 1.0, 1.0);
    trimM.quad(f(rU1, rVOut, yEave - 0.13), f(rU0, rVOut, yEave - 0.13), p0, p1, fasciaCol);
    trimM.quad(f(rU0, rVOut, yEave - 0.13), f(rU0, rVIn, yWallMeet - 0.10), p3, p0, fasciaCol);
    trimM.quad(f(rU1, rVIn, yWallMeet - 0.10), f(rU1, rVOut, yEave - 0.13), p1, p2, fasciaCol);
  }
}

// Open covered porch (ганок) with masonry stoop, red or grey steps, door, smooth round posts, railing, and gabled/shed canopy.
export function addPorch(masonryM, roofM, trimM, detailM, glassM, f, ang, w, vSide, uCenter, y0, floor, e, roofCol, su, sv, plinthCol, doorCol, frameCol, fasciaCol, gabled, redSteps = true) {
  const face = vSide > 0 ? 'v+' : 'v-';
  const tDoor = vSide > 0 ? uCenter : -uCenter;
  const pW = 2.25, pD = 1.28;
  const yStoop = floor + 0.36;
  const yEave = Math.min(e - 0.28, floor + 2.42);
  const yTop = Math.min(e + 0.15, yEave + (gabled ? 0.55 : 0.38));

  // Entrance door on the main wall
  addDoor(detailM, glassM, f, face, vSide * w, tDoor, yStoop - 0.02, Math.min(2.05, yEave - yStoop), 0.50, doorCol, frameCol, true);

  // Masonry stoop + front steps (authentic red-painted concrete steps on ~55% of houses, cf. olx/YlLw0_08.jpg)
  const stepTop = redSteps ? '#a8493e' : '#beb9ae';
  const stepSide = redSteps ? '#8e3b32' : plinthCol;
  const sP = f(uCenter, vSide * (w + pD * 0.5), 0);
  masonryM.boxUV(sP[0], sP[2], pW, pD, ang, y0, yStoop, plinthCol, stepTop, UV_SCALE.masonryU, UV_SCALE.masonryV);
  const stP = f(uCenter, vSide * (w + pD + 0.18), 0);
  masonryM.boxUV(stP[0], stP[2], pW * 0.72, 0.36, ang, y0, floor + 0.17, stepSide, stepTop, UV_SCALE.masonryU, UV_SCALE.masonryV);

  // Two smooth round white porch columns (8 sides -> smooth shaded, cf. olx/11unjB_01.jpg) + low side rails
  for (const s of [-1, 1]) {
    const pp = f(uCenter + s * (pW * 0.5 - 0.11), vSide * (w + pD - 0.11), 0);
    trimM.prism(pp[0], pp[2], 0.075, 0.075, yStoop, yEave, 8, frameCol, ang, false);
    const rp = f(uCenter + s * (pW * 0.5 - 0.10), vSide * (w + pD * 0.5), 0);
    trimM.box(rp[0], rp[2], 0.08, pD - 0.16, ang, yStoop + 0.78, yStoop + 0.86, frameCol);
    trimM.box(rp[0], rp[2], 0.06, pD - 0.16, ang, yStoop + 0.36, yStoop + 0.42, frameCol);
  }

  // Porch canopy roof (gabled pediment or shed hood)
  const cw = pW * 0.5 + 0.22, cd = pD + 0.22;
  const vIn = vSide * w, vOut = vSide * (w + cd);
  if (gabled) {
    const r0 = f(uCenter, vIn, yTop), r1 = f(uCenter, vOut, yTop);
    const eL0 = f(uCenter - cw, vIn, yEave), eL1 = f(uCenter - cw, vOut, yEave);
    const eR0 = f(uCenter + cw, vIn, yEave), eR1 = f(uCenter + cw, vOut, yEave);
    const slp = Math.hypot(cw, yTop - yEave) * sv, len = cd * su;
    if (vSide > 0) {
      roofM.quadUV(eL0, eL1, r1, r0, roofCol, [0, 0], [len, 0], [len, slp], [0, slp]);
      roofM.quadUV(eR1, eR0, r0, r1, roofCol, [0, 0], [len, 0], [len, slp], [0, slp]);
      trimM.tri(eL1, eR1, r1, frameCol);
    } else {
      roofM.quadUV(eL1, eL0, r0, r1, roofCol, [0, 0], [len, 0], [len, slp], [0, slp]);
      roofM.quadUV(eR0, eR1, r1, r0, roofCol, [0, 0], [len, 0], [len, slp], [0, slp]);
      trimM.tri(eR1, eL1, r1, frameCol);
    }
  } else {
    const p0 = f(uCenter - cw, vOut, yEave), p1 = f(uCenter + cw, vOut, yEave);
    const p2 = f(uCenter + cw, vIn, yTop), p3 = f(uCenter - cw, vIn, yTop);
    const slp = Math.hypot(cd, yTop - yEave) * sv, len = (2 * cw) * su;
    if (vSide > 0) {
      roofM.quadUV(p0, p1, p2, p3, roofCol, [0, 0], [len, 0], [len, slp], [0, slp]);
      trimM.quad(f(uCenter - cw, vOut, yEave - 0.11), f(uCenter + cw, vOut, yEave - 0.11), p1, p0, fasciaCol);
    } else {
      roofM.quadUV(p1, p0, p3, p2, roofCol, [0, 0], [len, 0], [len, slp], [0, slp]);
      trimM.quad(f(uCenter + cw, vOut, yEave - 0.11), f(uCenter - cw, vOut, yEave - 0.11), p0, p1, fasciaCol);
    }
  }
}
