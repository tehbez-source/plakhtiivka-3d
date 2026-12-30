// Large and notable buildings traced from the satellite reference (data: scripts/big_buildings.py).
// Multi-wing public buildings, church plot buildings, schools, kindergartens, clinic, market-square shops, granaries, and farm barns.
import { Mesher, frame } from './mesher.js';
import { getHouseMaterials, GLASS_UV } from './house-textures.js';
import { wallPlanes } from './plane.js';
import { lettering, textWidth } from './works.js';
import {
  UV_SCALE, tint, facePoint, faceQuad, faceLedge,
  addWindow, addDoor, addChimney, addVeranda,
  floorLevel,
} from './house-parts.js';

// Group connected parts of a multi-wing building so they share one exact floor elevation and gy
// (preventing stepped eaves/roofs on slopes and keeping relief exaggeration rigid across wings).
function partCorners(p) {
  const c = Math.cos(p.ang), s = Math.sin(p.ang);
  const hl = p.L / 2 + 0.8, hw = p.W / 2 + 0.8;
  return [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([u, v]) => [
    p.x + u * c - v * s,
    p.z + u * s + v * c,
  ]);
}

function rectsNear(a, b) {
  const rA = Math.hypot(a.L, a.W) / 2 + 1.2;
  const rB = Math.hypot(b.L, b.W) / 2 + 1.2;
  if (Math.hypot(a.x - b.x, a.z - b.z) > rA + rB) return false;
  const ca = partCorners(a), cb = partCorners(b);
  for (const ang of [a.ang, a.ang + Math.PI / 2, b.ang, b.ang + Math.PI / 2]) {
    const ux = Math.cos(ang), uz = Math.sin(ang);
    let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
    for (const [x, z] of ca) { const d = x * ux + z * uz; if (d < minA) minA = d; if (d > maxA) maxA = d; }
    for (const [x, z] of cb) { const d = x * ux + z * uz; if (d < minB) minB = d; if (d > maxB) maxB = d; }
    if (maxA < minB || maxB < minA) return false;
  }
  return true;
}

export function connectedElevations(parts) {
  const n = parts.length;
  const seen = new Uint8Array(n);
  const res = new Array(n);
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const comp = [i];
    seen[i] = 1;
    for (let k = 0; k < comp.length; k++) {
      for (let j = 0; j < n; j++) {
        if (!seen[j] && rectsNear(parts[comp[k]], parts[j])) {
          seen[j] = 1;
          comp.push(j);
        }
      }
    }
    let gmin = Infinity, gmax = -Infinity, sumMid = 0;
    for (const idx of comp) {
      const p = parts[idx];
      if (p.gmin < gmin) gmin = p.gmin;
      if (p.gmax > gmax) gmax = p.gmax;
      sumMid += (p.gmin + p.gmax) * 0.5;
    }
    const floor = Math.max(sumMid / comp.length, floorLevel(gmin, gmax));
    const y0 = gmin - 0.55 - (gmax - gmin) * 2.0;
    for (const idx of comp) res[idx] = { floor, y0 };
  }
  return res;
}

// Compute which ends are hipped vs gable vs joined into a parent wing.
function roofEndFlags(part) {
  const roof = part.roof || 'gable';
  const joinU0 = part.join_u0 || 0;
  const joinU1 = part.join_u1 || 0;
  let hip0 = false, hip1 = false;
  if (roof === 'hip') {
    const he = part.hip_ends === undefined ? 'both' : part.hip_ends;
    if (he === 'both') { hip0 = !joinU0; hip1 = !joinU1; }
    else if (Array.isArray(he)) { hip0 = he.includes('u-') && !joinU0; hip1 = he.includes('u+') && !joinU1; }
  }
  return { joinU0, joinU1, hip0, hip1 };
}

// Wall box + gable / shed infill respecting joined wing ends and half-hip / front-gable ends.
function addBigWalls(wallM, f, l, w, y0, e, part, wallCol, su, sv, shedSign = 1) {
  const roof = part.roof || 'gable';
  const rise = part.rise || 2.0;
  const { joinU0, joinU1, hip0, hip1 } = roofEndFlags(part);
  const h = (e - y0) * sv;
  const ul = (2 * l) * su, uw = (2 * w) * su;
  const b0 = f(-l, -w, y0), b1 = f(l, -w, y0), b2 = f(l, w, y0), b3 = f(-l, w, y0);
  const t0 = f(-l, -w, e), t1 = f(l, -w, e), t2 = f(l, w, e), t3 = f(-l, w, e);
  const kBot = 0.95, kTop = 0.87;

  wallM.quadUV(b3, b2, t2, t3, wallCol, [0, 0], [ul, 0], [ul, h], [0, h], kBot, kBot, kTop, kTop);
  wallM.quadUV(b1, b0, t0, t1, wallCol, [0, 0], [ul, 0], [ul, h], [0, h], kBot, kBot, kTop, kTop);
  wallM.quadUV(b2, b1, t1, t2, wallCol, [0, 0], [uw, 0], [uw, h], [0, h], kBot, kBot, kTop, kTop);
  wallM.quadUV(b0, b3, t3, t0, wallCol, [0, 0], [uw, 0], [uw, h], [0, h], kBot, kBot, kTop, kTop);

  if (roof === 'gable' || roof === 'hip') {
    const gh = rise * sv;
    const gCol = part.gable_col || wallCol;
    // Draw gable wall triangle on any unjoined non-hipped end (supports mixed hip+gable like "meGa" front!)
    if (!joinU1 && !hip1) {
      wallM.triUV(
        f(l, w, e), f(l, -w, e), f(l, 0, e + rise - 0.04), gCol,
        [0, 0], [uw, 0], [uw * 0.5, gh], 0.98, 0.98, 0.86,
      );
    }
    if (!joinU0 && !hip0) {
      wallM.triUV(
        f(-l, -w, e), f(-l, w, e), f(-l, 0, e + rise - 0.04), gCol,
        [0, 0], [uw, 0], [uw * 0.5, gh], 0.98, 0.98, 0.86,
      );
    }
  } else if (roof === 'shed') {
    const sh = rise * sv;
    const eHi = e + rise - 0.03;
    if (shedSign > 0) {
      wallM.quadUV(f(-l, w, e), f(l, w, e), f(l, w, eHi), f(-l, w, eHi), wallCol, [0, 0], [ul, 0], [ul, sh], [0, sh], 0.96, 0.96, 0.88, 0.88);
      wallM.triUV(f(l, w, e), f(l, -w, e), f(l, w, eHi), wallCol, [0, 0], [uw, 0], [0, sh], 0.96, 0.96, 0.88);
      wallM.triUV(f(-l, -w, e), f(-l, w, e), f(-l, w, eHi), wallCol, [0, 0], [uw, 0], [uw, sh], 0.96, 0.96, 0.88);
    } else {
      wallM.quadUV(f(l, -w, e), f(-l, -w, e), f(-l, -w, eHi), f(l, -w, eHi), wallCol, [0, 0], [ul, 0], [ul, sh], [0, sh], 0.96, 0.96, 0.88, 0.88);
      wallM.triUV(f(l, w, e), f(l, -w, e), f(l, -w, eHi), wallCol, [0, 0], [uw, 0], [uw, sh], 0.96, 0.96, 0.88);
      wallM.triUV(f(-l, -w, e), f(-l, w, e), f(-l, -w, eHi), wallCol, [0, 0], [uw, 0], [0, sh], 0.96, 0.96, 0.88);
    }
  }
}

// Multi-wing-aware roof generator: supports hip/gable/mixed/flat/shed and clean ridge/valley joins into parent wings.
function addBigRoof(roofM, trimM, f, l, w, e, part, roofCol, su, sv, fasciaCol, soffitCol, ridgeCol, fasciaH) {
  const roof = part.roof || 'gable';
  const rise = part.rise || 2.0;
  const isBarn = part.win === 'barn';
  const o = isBarn ? 0.35 : 0.48;
  const og = isBarn ? 0.30 : 0.42;
  const { joinU0, joinU1, hip0, hip1 } = roofEndFlags(part);

  if (roof === 'flat') {
    const pH = 0.42;
    const t = 0.25;
    const u0 = -l - 0.1, u1 = l + 0.1, v0 = -w - 0.1, v1 = w + 0.1;
    trimM.quad(f(u0, v1, e + 0.05), f(u1, v1, e + 0.05), f(u1, v0, e + 0.05), f(u0, v0, e + 0.05), roofCol);
    for (const [pu, pv, pl, pw] of [
      [0, w - t / 2, 2 * l + 0.2, t],
      [0, -w + t / 2, 2 * l + 0.2, t],
      [l - t / 2, 0, t, 2 * w],
      [-l + t / 2, 0, t, 2 * w],
    ]) {
      const pp = f(pu, pv, 0);
      trimM.box(pp[0], pp[2], pl, pw, part.ang, e - 0.05, e + pH, fasciaCol, tint(fasciaCol, 0.88));
    }
    return;
  }

  if (roof === 'shed') {
    const shedSign = part.open_face === 'v-' ? -1 : 1;
    const yLo = e - 0.08, yHi = e + rise + 0.04;
    const u0 = -l - (joinU0 ? 0 : og), u1 = l + (joinU1 ? 0 : og);
    const vLo = -shedSign * (w + o), vHi = shedSign * (w + o);
    const p0 = f(u0, vLo, yLo), p1 = f(u1, vLo, yLo), p2 = f(u1, vHi, yHi), p3 = f(u0, vHi, yHi);
    const rLen = (u1 - u0) * su;
    const rSlp = Math.hypot(2 * (w + o), yHi - yLo) * sv;
    if (shedSign > 0) {
      roofM.quadUV(p1, p0, p3, p2, roofCol, [0, 0], [rLen, 0], [rLen, rSlp], [0, rSlp], 0.94, 0.94, 1.02, 1.02);
    } else {
      roofM.quadUV(p0, p1, p2, p3, roofCol, [0, 0], [rLen, 0], [rLen, rSlp], [0, rSlp], 0.94, 0.94, 1.02, 1.02);
    }
    const q0 = f(u0, vLo, yLo - fasciaH), q1 = f(u1, vLo, yLo - fasciaH);
    const q2 = f(u1, vHi, yHi - fasciaH), q3 = f(u0, vHi, yHi - fasciaH);
    trimM.quad(q1, q0, p0, p1, fasciaCol);
    trimM.quad(q3, q2, p2, p3, fasciaCol);
    trimM.quad(q2, q1, p1, p2, fasciaCol);
    trimM.quad(q0, q3, p3, p0, fasciaCol);
    return;
  }

  const slope = rise / Math.max(w, 0.5);
  const ye = e - Math.min(o * slope, 0.25);
  const yRidge = e + rise;
  const fh = fasciaH;

  // At a joined wing end, extend ONLY the ridge (rA/rB) into the parent roof; keep the side eaves at -l / +l
  // so the lower eaves never poke through perpendicular walls or outer eaves of the parent wing!
  const uEave0 = joinU0 ? -l : -l - (hip0 ? o : og);
  const uEave1 = joinU1 ? l : l + (hip1 ? o : og);
  const uRidge0 = joinU0 ? -l - joinU0 : uEave0;
  const uRidge1 = joinU1 ? l + joinU1 : uEave1;

  const hipIns = Math.min(w * 0.90, l * 0.68);
  const ru0 = hip0 ? (-l + hipIns) : uRidge0;
  const ru1 = hip1 ? (l - hipIns) : uRidge1;
  const rMid = (ru0 + ru1) * 0.5;
  const rA = ru0 > ru1 ? rMid : ru0;
  const rB = ru0 > ru1 ? rMid : ru1;

  const Wr = w + o;
  const e0 = f(uEave0, -Wr, ye), e1 = f(uEave1, -Wr, ye), e2 = f(uEave1, Wr, ye), e3 = f(uEave0, Wr, ye);
  const r0 = f(rA, 0, yRidge), r1 = f(rB, 0, yRidge);

  const uTotal = (uEave1 - uEave0) * su;
  const uA = (rA - uEave0) * su, uB = (rB - uEave0) * su;
  const vSlp = Math.hypot(Wr, yRidge - ye) * sv;
  const wTotal = (2 * Wr) * su;

  // +v slope and -v slope (trapezoids automatically form clean 45-deg roof valleys into joined parent wings!)
  roofM.quadUV(e3, e2, r1, r0, roofCol, [0, 0], [uTotal, 0], [uB, vSlp], [uA, vSlp], 0.94, 0.94, 1.02, 1.02);
  roofM.quadUV(e1, e0, r0, r1, roofCol, [0, 0], [uTotal, 0], [uTotal - uA, vSlp], [uTotal - uB, vSlp], 0.94, 0.94, 1.02, 1.02);

  // Side eave fascias & under-eave soffits (clamped to wall ends at joined junctions)
  const ff0 = f(uEave0, -Wr, ye - fh), ff1 = f(uEave1, -Wr, ye - fh), ff2 = f(uEave1, Wr, ye - fh), ff3 = f(uEave0, Wr, ye - fh);
  trimM.quad(ff3, ff2, e2, e3, fasciaCol);
  trimM.quad(ff1, ff0, e0, e1, fasciaCol);
  trimM.quad(f(uEave0, w, ye - fh), f(uEave1, w, ye - fh), ff2, ff3, soffitCol);
  trimM.quad(f(uEave1, -w, ye - fh), f(uEave0, -w, ye - fh), ff0, ff1, soffitCol);

  // +u end: hip triangle OR gable bargeboards (skipped when joined)
  if (hip1) {
    const hipSlp = Math.hypot(uEave1 - rB, yRidge - ye) * sv;
    roofM.triUV(e2, e1, r1, roofCol, [0, 0], [wTotal, 0], [wTotal * 0.5, hipSlp], 0.94, 0.94, 1.02);
    trimM.quad(ff2, ff1, e1, e2, fasciaCol);
    trimM.quad(f(l, w, ye - fh), f(l, -w, ye - fh), ff1, ff2, soffitCol);
    for (const ep of [e1, e2]) {
      trimM.limb([ep[0], ep[1] + 0.025, ep[2]], [r1[0], r1[1] + 0.04, r1[2]], 0.05, 0.055, ridgeCol, 6);
    }
  } else if (!joinU1) {
    const rf1 = f(uEave1, 0, yRidge - fh * 1.05);
    trimM.quad(ff2, rf1, r1, e2, fasciaCol);
    trimM.quad(rf1, ff1, e1, r1, fasciaCol);
    trimM.quad(f(l, w, ye - fh), f(l, 0, yRidge - fh * 1.05), rf1, ff2, soffitCol);
    trimM.quad(f(l, 0, yRidge - fh * 1.05), f(l, -w, ye - fh), ff1, rf1, soffitCol);
  }

  // -u end: hip triangle OR gable bargeboards (skipped when joined)
  if (hip0) {
    const hipSlp = Math.hypot(rA - uEave0, yRidge - ye) * sv;
    roofM.triUV(e0, e3, r0, roofCol, [0, 0], [wTotal, 0], [wTotal * 0.5, hipSlp], 0.94, 0.94, 1.02);
    trimM.quad(ff0, ff3, e3, e0, fasciaCol);
    trimM.quad(f(-l, -w, ye - fh), f(-l, w, ye - fh), ff3, ff0, soffitCol);
    for (const ep of [e0, e3]) {
      trimM.limb([ep[0], ep[1] + 0.025, ep[2]], [r0[0], r0[1] + 0.04, r0[2]], 0.05, 0.055, ridgeCol, 6);
    }
  } else if (!joinU0) {
    const rf0 = f(uEave0, 0, yRidge - fh * 1.05);
    trimM.quad(ff0, rf0, r0, e0, fasciaCol);
    trimM.quad(rf0, ff3, e3, r0, fasciaCol);
    trimM.quad(f(-l, -w, ye - fh), f(-l, 0, yRidge - fh * 1.05), rf0, ff0, soffitCol);
    trimM.quad(f(-l, 0, yRidge - fh * 1.05), f(-l, w, ye - fh), ff3, rf0, soffitCol);
  }

  // Central ridge cap
  if (rB > rA + 0.15) {
    const rcW = 0.15, rcH = 0.07;
    const rcA = f(rA, 0, yRidge + rcH), rcB = f(rB, 0, yRidge + rcH);
    const yEdge = yRidge - rcW * slope + 0.02;
    trimM.quad(f(rA, rcW, yEdge), f(rB, rcW, yEdge), rcB, rcA, ridgeCol);
    trimM.quad(f(rB, -rcW, yEdge), f(rA, -rcW, yEdge), rcA, rcB, ridgeCol);
  }
}

// Smooth 12-segment semicircular arched window with white plaster arch surround (Kindergarten No. 2, c8d0ee33.jpg).
function addArchedWindow(detail, glass, f, face, baseCoord, tCenter, ya, yb, hw, frameCol) {
  const archR = hw;
  const ySpring = Math.max(ya + 0.35, yb - archR);
  const cw = hw + 0.14;
  faceQuad(detail, f, face, baseCoord, tCenter - cw, tCenter + cw, ya - 0.08, ySpring, 0.04, frameCol);
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const a0 = i * Math.PI / segs, a1 = (i + 1) * Math.PI / segs;
    const pC = facePoint(f, face, baseCoord, tCenter, 0.04, ySpring);
    const p0 = facePoint(f, face, baseCoord, tCenter + Math.cos(a0) * cw, 0.04, ySpring + Math.sin(a0) * cw);
    const p1 = facePoint(f, face, baseCoord, tCenter + Math.cos(a1) * cw, 0.04, ySpring + Math.sin(a1) * cw);
    detail.tri(pC, p0, p1, frameCol);
  }
  faceQuad(glass, f, face, baseCoord, tCenter - hw, tCenter + hw, ya, ySpring, 0.065, '#ffffff', GLASS_UV.house);
  for (let i = 0; i < segs; i++) {
    const a0 = i * Math.PI / segs, a1 = (i + 1) * Math.PI / segs;
    const pC = facePoint(f, face, baseCoord, tCenter, 0.068, ySpring);
    const p0 = facePoint(f, face, baseCoord, tCenter + Math.cos(a0) * archR, 0.068, ySpring + Math.sin(a0) * archR);
    const p1 = facePoint(f, face, baseCoord, tCenter + Math.cos(a1) * archR, 0.068, ySpring + Math.sin(a1) * archR);
    detail.tri(pC, p0, p1, '#263d52');
  }
  faceQuad(detail, f, face, baseCoord, tCenter - hw, tCenter + hw, ySpring - 0.04, ySpring + 0.04, 0.075, frameCol);
  faceLedge(detail, f, face, baseCoord, tCenter - cw - 0.05, tCenter + cw + 0.05, ya - 0.11, ya - 0.01, 0.02, 0.16, '#eeece4', '#f7f5ee');
}

// Large entrance porch / canopy / TsNAP stepped entrance / shop awning attached to a wall face.
function addBigPorch(m, f, ang, face, baseCoord, porch, y0, floor, e, roofCol, su, sv, plinthCol, trimCol) {
  const { t = 0, w = 6.0, d = 2.0, style = 'canopy' } = porch;
  const hw = w / 2;
  const pt = (tt, off, yy) => facePoint(f, face, baseCoord, tt, off, yy);
  const faceAng = face === 'v+' ? ang : (face === 'v-' ? ang + Math.PI : (face === 'u+' ? ang - Math.PI / 2 : ang + Math.PI / 2));

  if (style === 'tsnap') {
    // Plakhtiivka TsNAP entrance (cf. sq_east_council_tsnap_exterior_2023.jpg):
    // wide tiled stairs with bright yellow tactile nosing strips, black ornate metal railings, and white PVC entrance door.
    const yTop = floor + 0.82;
    addDoor(m.detail, m.glass, f, face, baseCoord, t + 1.0, yTop - 0.02, 2.25, 0.62, '#f5f4f0', '#e8d23c', true);
    // Glazed vestibule window beside door
    addWindow(m.detail, m.glass, f, face, baseCoord, t - 1.2, yTop + 0.35, yTop + 2.15, 0.85, 'public', {
      frameCol: '#f2f1ec', sillCol: '#e4e2da', shutterCol: null, lintel: false, pediment: false,
    });
    // Landing + 5 concrete steps with yellow edge stripe
    const plat = pt(t, d * 0.48, 0);
    m.masonry.boxUV(plat[0], plat[2], w + 0.2, d, faceAng, y0, yTop, '#6e6c68', '#c8c6c0', UV_SCALE.masonryU, UV_SCALE.masonryV);
    const yStrip = pt(t, d - 0.04, 0);
    m.trim.box(yStrip[0], yStrip[2], w + 0.18, 0.10, faceAng, yTop - 0.04, yTop + 0.03, '#e8cb28');
    for (let i = 1; i <= 5; i++) {
      const sp = pt(t, d + i * 0.28 - 0.14, 0);
      const ys = yTop - i * (0.82 / 5.2);
      m.masonry.boxUV(sp[0], sp[2], w - 0.3, 0.30, faceAng, y0, ys, '#74726e', '#cfcdc7', UV_SCALE.masonryU, UV_SCALE.masonryV);
    }
    const botY = pt(t, d + 5 * 0.28, 0);
    m.trim.box(botY[0], botY[2], w - 0.3, 0.10, faceAng, floor + 0.02, floor + 0.09, '#e8cb28');
    // Black wrought-iron side railings & wheelchair lift frame on left
    for (const s of [-1, 1]) {
      const rA = pt(t + s * (hw - 0.15), 0.1, yTop + 0.92);
      const rB = pt(t + s * (hw - 0.15), d, yTop + 0.92);
      const rC = pt(t + s * (hw - 0.15), d + 1.45, floor + 0.92);
      m.trim.limb(rA, rB, 0.035, 0.035, '#1d1f21', 6);
      m.trim.limb(rB, rC, 0.035, 0.035, '#1d1f21', 6);
      m.trim.limb(pt(t + s * (hw - 0.15), d, yTop), rB, 0.03, 0.03, '#1d1f21', 6);
      m.trim.limb(pt(t + s * (hw - 0.15), d + 1.45, floor), rC, 0.03, 0.03, '#1d1f21', 6);
    }
    return;
  }

  if (style === 'red_canopy') {
    // Village Council park-facing entrance (cf. sq_east_council_mural_facade_2021.jpg):
    // wide steps, glazed double door, pitched red metal canopy on side piers.
    const yStoop = floor + 0.56;
    const yCanopy = Math.min(e - 0.25, floor + 3.20);
    addDoor(m.detail, m.glass, f, face, baseCoord, t, yStoop - 0.02, 2.35, 1.05, '#f2f1ec', trimCol, true);
    const plat = pt(t, d * 0.5, 0);
    m.masonry.boxUV(plat[0], plat[2], w + 0.3, d, faceAng, y0, yStoop, '#7c7870', '#c8c4bc', UV_SCALE.masonryU, UV_SCALE.masonryV);
    for (let i = 1; i <= 3; i++) {
      const sp = pt(t, d + i * 0.32 - 0.16, 0);
      m.masonry.boxUV(sp[0], sp[2], w * 0.78, 0.34, faceAng, y0, yStoop - i * (0.56 / 3.4), '#7c7870', '#cecac2', UV_SCALE.masonryU, UV_SCALE.masonryV);
    }
    for (const s of [-1, 1]) {
      const cp = pt(t + s * (hw - 0.22), d - 0.18, 0);
      m.trim.prism(cp[0], cp[2], 0.09, 0.09, yStoop, yCanopy, 10, trimCol, faceAng, false);
    }
    const p0 = pt(t - hw - 0.2, d + 0.2, yCanopy), p1 = pt(t + hw + 0.2, d + 0.2, yCanopy);
    const p2 = pt(t + hw + 0.2, 0, yCanopy + 0.85), p3 = pt(t - hw - 0.2, 0, yCanopy + 0.85);
    const slp = Math.hypot(d + 0.2, 0.85) * sv, len = (w + 0.4) * su;
    m.metal.quadUV(p0, p1, p2, p3, '#a43038', [0, 0], [len, 0], [len, slp], [0, slp], 0.94, 0.94, 1.0, 1.0);
    m.trim.quad(pt(t - hw - 0.2, d + 0.2, yCanopy - 0.16), pt(t + hw + 0.2, d + 0.2, yCanopy - 0.16), p1, p0, trimCol);
    return;
  }

  if (style === 'awning') {
    addDoor(m.detail, m.glass, f, face, baseCoord, t, floor + 0.25, 2.25, 0.85, '#f0eee8', trimCol, true);
    const stp = pt(t, d * 0.45, 0);
    m.masonry.boxUV(stp[0], stp[2], Math.min(w, 4.2), d * 0.9, faceAng, y0, floor + 0.24, '#8a867e', '#beb9b0', UV_SCALE.masonryU, UV_SCALE.masonryV);
    const yHi = Math.min(e - 0.25, floor + 3.05), yLo = yHi - 0.45;
    const awnCol = roofCol;
    const p0 = pt(t - hw, d, yLo), p1 = pt(t + hw, d, yLo), p2 = pt(t + hw, 0, yHi), p3 = pt(t - hw, 0, yHi);
    m.trim.quad(p0, p1, p2, p3, awnCol);
    m.trim.quad(pt(t - hw, d, yLo - 0.20), pt(t + hw, d, yLo - 0.20), p1, p0, tint(awnCol, 0.82));
    for (const s of [-1, 1]) {
      const colP = pt(t + s * (hw - 0.25), d - 0.15, 0);
      m.trim.limb([colP[0], floor + 0.2, colP[2]], [colP[0], yLo, colP[2]], 0.055, 0.055, '#464a4d', 8);
    }
    return;
  }

  const yStoop = floor + (porch.low ? 0.16 : 0.48), stepCol = style === 'slab' ? '#a0463c' : plinthCol;
  const yCanopy = Math.min(e - 0.25, floor + 3.22);

  // Double glazed public entrance doors
  addDoor(m.detail, m.glass, f, face, baseCoord, t, yStoop - 0.02, Math.min(2.38, yCanopy - yStoop - 0.15), 1.05, '#f4f3ef', trimCol, true);

  // Masonry platform + 3 wide front steps
  const plat = pt(t, d * 0.5, 0);
  m.masonry.boxUV(plat[0], plat[2], w + 0.4, d, faceAng, y0, yStoop, stepCol, '#c6c2b8', UV_SCALE.masonryU, UV_SCALE.masonryV);
  for (let i = 1; i <= 3; i++) {
    const sp = pt(t, d + i * 0.32 - 0.16, 0);
    m.masonry.boxUV(sp[0], sp[2], Math.min(w * 0.72, 4.4), 0.34, faceAng, y0, yStoop - i * (0.48 / 3.4), stepCol, '#cbc7be', UV_SCALE.masonryU, UV_SCALE.masonryV);
  }

  if (style === 'slab') { // a small flat canopy hung on the wall, red steps between white blocks, gilt letters (photos of 2021)
    const cp = pt(t, d * 0.45, 0), P = wallPlanes(m.detail, (u, v, h) => { const q = pt(t + u, v, 0); return [q[0], floor + h, q[2]]; })(0, 0.03, Math.PI / 2), H = 0.34;
    m.trim.box(cp[0], cp[2], w * 0.82, d * 0.9, faceAng, floor + 2.75, floor + 2.92, '#f1f0ea', '#c9c7be');
    for (const s of [-1, 1]) { const b = pt(t + s * (hw - 0.1), d * 0.8, 0); m.trim.box(b[0], b[2], 0.45, d * 1.3, faceAng, y0, floor + 0.12, '#efeee8', '#f6f5f0'); }
    lettering(m.detail, P, porch.text, -textWidth(porch.text, H) / 2, 2.93, H, d * 0.8, d * 0.8 + 0.05, '#d9a92c', '#b98a1e');
    return;
  }
  if (style === 'portal') { // plastered portal standing out of the wall, a steep boarded gable above it (photo of 2021)
    const P = wallPlanes(m.detail, (u, v, h) => { const q = pt(t + u, v, 0); return [q[0], floor + h, q[2]]; })(0, 0, Math.PI / 2), col = porch.col || trimCol, top = e - floor + 0.1;
    P.bar(-hw * 0.62, -0.75, -0.6, top, 0, 0.5, '#aaa293'); P.bar(0.75, hw * 0.62, -0.6, top, 0, 0.5, '#aaa293'); P.bar(-0.75, 0.75, 2.5, top, 0, 0.5, '#aaa293');
    P.slab([[-hw * 0.78, top], [hw * 0.78, top], [0, top + 2.1]], 0, 0.62, col);
    for (const s of [-1, 1]) m.detail.limb(P.p(s * hw * 0.86, top - 0.12, 0.66), P.p(0, top + 2.25, 0.66), 0.07, 0.07, col, 5);
    P.rect(-0.75, 0.75, top + 0.35, top + 1.05, 0.63, '#dfe6e8');
    for (const s of [-1, 1]) P.bar(s * (hw * 0.62 + 0.5) - 0.45, s * (hw * 0.62 + 0.5) + 0.45, -0.3, 0.55, 0.2, 1.0, '#3f8f86');
    return;
  }

  if (style === 'canopy') {
    // Classic Soviet school flat overhanging white concrete canopy on 4 slim round white posts (cf. ccfc0b88.jpg, lyceum_wide_facade_2025.jpg)
    const cp = pt(t, d * 0.52, 0);
    m.trim.box(cp[0], cp[2], w + 0.5, d + 0.25, faceAng, yCanopy, yCanopy + 0.22, '#f4f3ee', '#d2d0c8');
    const nPosts = w >= 7 ? 4 : 2;
    for (let i = 0; i < nPosts; i++) {
      const tp = nPosts === 4 ? (t + [-hw + 0.35, -hw * 0.32, hw * 0.32, hw - 0.35][i]) : (t + (i ? hw - 0.35 : -hw + 0.35));
      const pp = pt(tp, d - 0.18, 0);
      m.trim.prism(pp[0], pp[2], 0.085, 0.085, yStoop, yCanopy, 10, '#f2f1ec', faceAng, false);
    }
  } else if (style === 'arched') {
    // Kindergarten arched stucco porch with white columns, low stepped side walls, and metal canopy (cf. ce18b257.jpg)
    for (const s of [-1, 1]) {
      const wp = pt(t + s * (hw - 0.18), d * 0.5, 0);
      m.plaster.boxUV(wp[0], wp[2], 0.32, d, faceAng, yStoop, yStoop + 0.85, '#7c8286', trimCol, UV_SCALE.plasterU, UV_SCALE.plasterV);
      const cp = pt(t + s * (hw - 0.22), d - 0.18, 0);
      m.trim.prism(cp[0], cp[2], 0.11, 0.11, yStoop + 0.8, yCanopy, 10, trimCol, faceAng, false);
    }
    const p0 = pt(t - hw - 0.2, d + 0.2, yCanopy), p1 = pt(t + hw + 0.2, d + 0.2, yCanopy);
    const p2 = pt(t + hw + 0.2, 0, yCanopy + 0.72), p3 = pt(t - hw - 0.2, 0, yCanopy + 0.72);
    const slp = Math.hypot(d + 0.2, 0.72) * sv, len = (w + 0.4) * su;
    m.metal.quadUV(p0, p1, p2, p3, roofCol, [0, 0], [len, 0], [len, slp], [0, slp], 0.94, 0.94, 1.0, 1.0);
    m.trim.quad(pt(t - hw - 0.2, d + 0.2, yCanopy - 0.16), pt(t + hw + 0.2, d + 0.2, yCanopy - 0.16), p1, p0, trimCol);
  } else {
    for (const s of [-1, 1]) {
      const cp = pt(t + s * (hw - 0.25), d - 0.18, 0);
      m.trim.box(cp[0], cp[2], 0.22, 0.22, faceAng, yStoop, yCanopy, trimCol);
    }
    const yPeak = yCanopy + 1.0;
    const eL0 = pt(t - hw - 0.25, 0, yCanopy), eL1 = pt(t - hw - 0.25, d + 0.25, yCanopy);
    const eR0 = pt(t + hw + 0.25, 0, yCanopy), eR1 = pt(t + hw + 0.25, d + 0.25, yCanopy);
    const r0 = pt(t, 0, yPeak), r1 = pt(t, d + 0.25, yPeak);
    const slp = Math.hypot(hw + 0.25, 1.0) * sv, len = (d + 0.25) * su;
    m.slate.quadUV(eL0, eL1, r1, r0, roofCol, [0, 0], [len, 0], [len, slp], [0, slp]);
    m.slate.quadUV(eR1, eR0, r0, r1, roofCol, [0, 0], [len, 0], [len, slp], [0, slp]);
    m.trim.tri(eL1, eR1, r1, trimCol);
  }
}

// Open-bay machinery/tractor arcade along one long face (East U-shaped depot).
function addOpenBays(m, f, ang, face, baseCoord, l, floor, e, wallCol) {
  const bayStep = 6.0;
  const nBays = Math.max(2, Math.floor((2 * l - 1.2) / bayStep));
  const totalSpan = nBays * bayStep;
  for (let i = 0; i < nBays; i++) {
    const t = -totalSpan / 2 + (i + 0.5) * bayStep;
    faceQuad(m.detail, f, face, baseCoord, t - 2.35, t + 2.35, floor + 0.05, e - 0.55, 0.04, '#24272a');
    faceQuad(m.detail, f, face, baseCoord, t - 2.6, t + 2.6, e - 0.55, e - 0.22, 0.08, tint(wallCol, 0.88));
  }
  for (let i = 0; i <= nBays; i++) {
    const t = -totalSpan / 2 + i * bayStep;
    const pp = facePoint(f, face, baseCoord, t, 0.14, 0);
    m.detail.box(pp[0], pp[2], 0.52, 0.34, ang, floor, e - 0.15, tint(wallCol, 0.94));
  }
}

// Stylized geometric folk-mural accent panel on Village Council SW park-facing wall (cf. ext_045.jpg, gr_112.jpg).
// Pure procedural colour blocks — no embedded photo.
function addCouncilMural(detail, f, face, baseCoord, u0, u1, y0, y1) {
  const t0 = face === 'v+' ? u0 : -u1;
  const t1 = face === 'v+' ? u1 : -u0;
  const tm = (t0 + t1) * 0.5, tw = (t1 - t0);
  const ym = (y0 + y1) * 0.5, yh = (y1 - y0);
  // Warm cream/ochre backdrop + sky-blue upper sky + warm sun arc + terracotta & teal folk bands
  faceQuad(detail, f, face, baseCoord, t0, t1, y0, y1, 0.035, '#e8d8b0');
  faceQuad(detail, f, face, baseCoord, t0 + 0.25, t1 - 0.25, ym + yh * 0.08, y1 - 0.25, 0.045, '#5897c8');
  // Golden wheat/sun arch
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const a0 = i * Math.PI / segs, a1 = (i + 1) * Math.PI / segs;
    const rx = tw * 0.36, ry = yh * 0.36;
    const pC = facePoint(f, face, baseCoord, tm, 0.055, y0 + yh * 0.42);
    const p0 = facePoint(f, face, baseCoord, tm + Math.cos(a0) * rx, 0.055, y0 + yh * 0.42 + Math.sin(a0) * ry);
    const p1 = facePoint(f, face, baseCoord, tm + Math.cos(a1) * rx, 0.055, y0 + yh * 0.42 + Math.sin(a1) * ry);
    detail.tri(pC, p0, p1, '#dfb246');
  }
  // Stylized folk motifs in red, teal, and ochre
  faceQuad(detail, f, face, baseCoord, t0 + tw * 0.14, t0 + tw * 0.44, y0 + 0.35, y0 + yh * 0.58, 0.062, '#c55b42');
  faceQuad(detail, f, face, baseCoord, t0 + tw * 0.52, t0 + tw * 0.84, y0 + 0.35, y0 + yh * 0.62, 0.062, '#41809e');
  faceQuad(detail, f, face, baseCoord, tm - tw * 0.16, tm + tw * 0.16, y0 + 0.45, y0 + yh * 0.72, 0.068, '#f0e2c2');
}

function buildPart(m, part, elev) {
  if (part.by_hand) return; // drawn elsewhere
  const { x, z, L, W, ang, eave, roof = 'gable', rise = 2.0, win = 'public', floors = 1 } = part;
  const f = frame(x, z, ang);
  const { floor, y0 } = elev;
  m.setGy(floor);

  const l = L / 2, w = W / 2;
  const e = floor + eave;
  const wallCol = part.wallc || '#dedbd2';
  const roofCol = part.roofc || '#8d928c';
  const isMetal = part.rmat === 'metal';
  const roofM = isMetal ? m.metal : m.slate;
  const rsu = isMetal ? UV_SCALE.metalU : UV_SCALE.slateU;
  const rsv = isMetal ? UV_SCALE.metalV : UV_SCALE.slateV;

  const useMasonry = part.mat === 'masonry' || win === 'barn';
  const wallM = useMasonry ? m.masonry : m.plaster;
  const wsu = useMasonry ? UV_SCALE.masonryU : UV_SCALE.plasterU;
  const wsv = useMasonry ? UV_SCALE.masonryV : UV_SCALE.plasterV;

  const trimCol = part.trimc || '#f2f0ea';
  const fasciaCol = win === 'barn' ? '#7b7870' : (part.mansard_col || trimCol);
  const soffitCol = tint(fasciaCol, 0.78);
  const ridgeCol = isMetal ? tint(roofCol, 0.88) : tint(roofCol, 1.07);
  const fasciaH = win === 'barn' ? 0.16 : (part.mansard_col ? 0.65 : 0.22);
  const { joinU0, joinU1, hip0, hip1 } = roofEndFlags(part);
  const shedSign = part.open_face === 'v-' ? -1 : 1;

  if (part.canopy) {
    // Filling station: a flat roof on six posts, two pump islands under it
    const c = f(0, 0, 0);
    m.trim.box(c[0], c[2], L, W, ang, e, e + 0.55, '#eceeec', roofCol);
    for (const u of [-l + 0.9, 0, l - 0.9]) for (const v of [-w + 0.7, w - 0.7]) {
      const p = f(u, v, 0);
      m.trim.box(p[0], p[2], 0.28, 0.28, ang, y0, e, '#d9dcda');
    }
    for (const u of [-l * 0.42, l * 0.42]) {
      const p = f(u, 0, 0);
      m.masonry.boxUV(p[0], p[2], 1.1, 3.4, ang, y0, floor + 0.16, '#a9a69e', '#c6c3ba', UV_SCALE.masonryU, UV_SCALE.masonryV);
      for (const v of [-0.8, 0.8]) {
        const q = f(u, v, 0);
        m.detail.box(q[0], q[2], 0.5, 0.75, ang, floor + 0.16, floor + 1.75, '#c9352c', '#e8e8e4');
      }
    }
    return;
  }

  // 1. Main walls + gable/shed infill
  addBigWalls(wallM, f, l, w, y0, e, part, wallCol, wsu, wsv, shedSign);

  // 2. Properly joined 3D roof
  addBigRoof(roofM, m.trim, f, l, w, e, part, roofCol, rsu, rsv, fasciaCol, soffitCol, ridgeCol, fasciaH);

  // 3. Stepped plinth (цоколь) — recessed slightly on joined ends to avoid z-fighting inside parent walls
  const plinthH = part.plinthh || (win === 'barn' ? 0.48 : 0.68);
  const plinthCol = part.plinthc || (win === 'barn' ? '#6d6960' : '#655c54');
  const pLen = L + (joinU0 ? -0.10 : 0.07) + (joinU1 ? -0.10 : 0.07);
  const pShift = (joinU0 ? 0.08 : 0) - (joinU1 ? 0.08 : 0);
  const pp0 = f(pShift, 0, 0);
  m.masonry.boxUV(pp0[0], pp0[2], pLen, W + 0.14, ang, y0, floor + plinthH, plinthCol, tint(plinthCol, 1.15), UV_SCALE.masonryU, UV_SCALE.masonryV, 0.9, 1.0);

  const noWin = new Set(part.no_win || []);
  const porch = part.porch || null;
  const porch2 = part.porch2 || null;
  const veranda = part.veranda || null;

  // 4. Optional renovated ground-floor plaster band (e.g., TsNAP white lower floor on Village Council)
  if (part.ground_band) {
    const gb = part.ground_band;
    const gSpan = (gb.face === 'v+' || gb.face === 'v-') ? l : w;
    const gBase = gb.face === 'v+' ? w : (gb.face === 'v-' ? -w : (gb.face === 'u+' ? l : -l));
    faceQuad(m.detail, f, gb.face, gBase, -gSpan - 0.02, gSpan + 0.02, floor + plinthH, floor + eave * 0.49, 0.025, gb.col);
    if (gb.plinthc) {
      faceQuad(m.detail, f, gb.face, gBase, -gSpan - 0.02, gSpan + 0.02, floor, floor + plinthH + 0.05, 0.08, gb.plinthc);
    }
  }

  // 5. Optional glazed veranda
  if (veranda) {
    const vSide = veranda.face === 'v+' ? 1 : -1;
    addVeranda(
      m.masonry, m.plaster, roofM, m.trim, m.detail, m.glass,
      f, ang, w, vSide, veranda.u0, veranda.u1, veranda.d || 1.9, y0, floor, e,
      roofCol, rsu, rsv, plinthCol, veranda.col || '#69b3e0', trimCol, fasciaCol,
    );
  }

  // 6. Optional entrance porches (primary & secondary)
  for (const pr of [porch, porch2]) {
    if (!pr) continue;
    const pBase = pr.face === 'v+' ? w : (pr.face === 'v-' ? -w : (pr.face === 'u+' ? l : -l));
    addBigPorch(m, f, ang, pr.face, pBase, pr, y0, floor, e, roofCol, rsu, rsv, plinthCol, trimCol);
  }

  // 7. Continuous storefront canopy strip (e.g., "meGa" teal canopy across ground floor on West Square)
  if (part.canopy_strip) {
    const cs = part.canopy_strip;
    const cSpan = (cs.face === 'v+' || cs.face === 'v-') ? l : w;
    const cBase = cs.face === 'v+' ? w : (cs.face === 'v-' ? -w : (cs.face === 'u+' ? l : -l));
    const t0 = -cSpan + (cs.face === 'v+' && joinU0 ? 0.1 : -0.15);
    const t1 = cSpan - (cs.face === 'v-' && joinU0 ? 0.1 : -0.15);
    const yHi = floor + 3.25, yLo = floor + 2.85, d = 1.45;
    const p0 = facePoint(f, cs.face, cBase, t0, d, yLo);
    const p1 = facePoint(f, cs.face, cBase, t1, d, yLo);
    const p2 = facePoint(f, cs.face, cBase, t1, 0, yHi);
    const p3 = facePoint(f, cs.face, cBase, t0, 0, yHi);
    m.trim.quad(p0, p1, p2, p3, cs.col);
    m.trim.quad(facePoint(f, cs.face, cBase, t0, d, yLo - 0.24), facePoint(f, cs.face, cBase, t1, d, yLo - 0.24), p1, p0, tint(cs.col, 0.85));
  }

  // 7a. Lean-to along a face: a sloping roof on posts, dark bays under it (part.leanto = { face, lo, hi, d, col })
  if (part.leanto) {
    const q = part.leanto, along = q.face[0] === 'v', span = along ? l : w, base = (q.face[1] === '+' ? 1 : -1) * (along ? w : l), n = Math.round(2 * span / 4);
    const P = (t, d, h) => facePoint(f, q.face, base, t, d, floor + h);
    roofM.quadUV(P(-span, q.d + 0.25, q.lo - 0.08), P(span, q.d + 0.25, q.lo - 0.08), P(span, 0, q.hi), P(-span, 0, q.hi), q.col || roofCol, [0, 0], [2 * span * rsu, 0], [2 * span * rsu, q.d * rsv], [0, q.d * rsv]);
    m.trim.quad(P(-span, q.d + 0.25, q.lo - 0.24), P(span, q.d + 0.25, q.lo - 0.24), P(span, q.d + 0.25, q.lo - 0.08), P(-span, q.d + 0.25, q.lo - 0.08), '#6d6a62');
    for (let i = 0; i < n; i++) faceQuad(m.detail, f, q.face, base, -span + (i + 0.12) * 2 * span / n, -span + (i + 0.88) * 2 * span / n, floor + 0.1, floor + q.lo - 0.5, 0.05, '#2b2c2c');
    for (let i = 0; i <= n; i++) { const c = P(-span + 0.1 + i * (2 * span - 0.2) / n, q.d, 0); m.trim.box(c[0], c[2], 0.2, 0.2, ang, y0, floor + q.lo, '#8a8578'); }
  }

  // 7b. Sloping visor above a shop front with a light edge on top (part.visor = { face, col })
  if (part.visor) {
    const q = part.visor, along = q.face[0] === 'v', span = (along ? l : w) + 0.12, base = (q.face[1] === '+' ? 1 : -1) * (along ? w : l);
    const P = (t, d, h) => facePoint(f, q.face, base, t, d, e + h);
    m.trim.quad(P(-span, 0.75, -0.62), P(span, 0.75, -0.62), P(span, 0.14, 0.4), P(-span, 0.14, 0.4), q.col);
    m.trim.quad(P(-span, 0.75, -0.62), P(span, 0.75, -0.62), P(span, 0, -0.62), P(-span, 0, -0.62), '#d8d3c8');
    for (const s of [-1, 1]) m.trim.tri(P(s * span, 0.75, -0.62), P(s * span, 0, -0.62), P(s * span, 0.1, 0.4), q.col);
    m.trim.quad(P(-span, 0.16, 0.38), P(span, 0.16, 0.38), P(span, 0.16, 0.56), P(-span, 0.16, 0.56), '#f3f1ec');
    m.trim.quad(P(-span, 0.16, 0.56), P(span, 0.16, 0.56), P(span, -0.2, 0.56), P(-span, -0.2, 0.56), '#f3f1ec');
  }

  // 7c. Gable walls that rise above the roof (part.parapets = ['u-', ...])
  for (const face of part.parapets || []) {
    const s = face === 'u+' ? 1 : -1, over = w + 0.3, k = 0.42;
    for (const u of [s * (l + 0.5), s * (l + 0.18)]) {
      wallM.quadUV(f(u, -over, e - 0.5), f(u, over, e - 0.5), f(u, over, e + k - 0.1), f(u, -over, e + k - 0.1), wallCol, [0, 0], [2 * over * wsu, 0], [2 * over * wsu, wsv], [0, wsv]);
      wallM.triUV(f(u, -over, e + k - 0.1), f(u, over, e + k - 0.1), f(u, 0, e + rise + k), wallCol, [0, 0], [2 * over * wsu, 0], [over * wsu, rise * wsv]);
    }
    for (const q of [-1, 1]) {
      m.trim.quad(f(s * (l + 0.58), q * over, e + k - 0.08), f(s * (l + 0.1), q * over, e + k - 0.08), f(s * (l + 0.1), 0, e + rise + k + 0.03), f(s * (l + 0.58), 0, e + rise + k + 0.03), '#8f9390');
      wallM.quadUV(f(s * (l + 0.5), q * over, e - 0.5), f(s * (l + 0.18), q * over, e - 0.5), f(s * (l + 0.18), q * over, e + k - 0.1), f(s * (l + 0.5), q * over, e + k - 0.1), wallCol, [0, 0], [0.1, 0], [0.1, 0.4], [0, 0.4]);
    }
  }

  // 8. Optional building sign board (TsNAP blue sign, "meGa" store sign)
  if (part.sign) {
    const sg = part.sign;
    const sBase = sg.face === 'v+' ? w : (sg.face === 'v-' ? -w : (sg.face === 'u+' ? l : -l));
    const sy0 = floor + (sg.y_off || 3.45);
    faceQuad(m.detail, f, sg.face, sBase, sg.t - sg.w / 2 - 0.08, sg.t + sg.w / 2 + 0.08, sy0 - 0.06, sy0 + sg.h + 0.06, 0.09, '#f2f1ec');
    faceQuad(m.detail, f, sg.face, sBase, sg.t - sg.w / 2, sg.t + sg.w / 2, sy0, sy0 + sg.h, 0.11, sg.col);
    // Subtle white text lines on sign
    faceQuad(m.detail, f, sg.face, sBase, sg.t - sg.w * 0.36, sg.t + sg.w * 0.36, sy0 + sg.h * 0.56, sy0 + sg.h * 0.72, 0.125, '#f5f5f2');
    faceQuad(m.detail, f, sg.face, sBase, sg.t - sg.w * 0.28, sg.t + sg.w * 0.28, sy0 + sg.h * 0.26, sy0 + sg.h * 0.40, 0.125, '#e8e8e2');
  }

  // 9. Optional folk mural panel (Village Council SW park-facing wall)
  if (part.mural) {
    const mu = part.mural;
    const mBase = mu.face === 'v+' ? w : -w;
    addCouncilMural(m.detail, f, mu.face, mBase, mu.u0, mu.u1, floor + plinthH + 0.15, e - 0.35);
  }

  // 10. Cornices, inter-storey stringcourses, friezes, corner pilasters (ONLY on outer corners, never joined joints!), and downpipes
  const activeFaces = ['v+', 'v-', 'u+', 'u-'].filter((fc) => !noWin.has(fc));
  if (win !== 'barn') {
    for (const face of activeFaces) {
      const isLong = face === 'v+' || face === 'v-';
      const span = isLong ? l : w;
      const base = face === 'v+' ? w : (face === 'v-' ? -w : (face === 'u+' ? l : -l));
      // Clamp trim ledges cleanly at joined ends so nothing sticks into perpendicular walls
      let tA = -span - 0.04, tB = span + 0.04;
      if (face === 'v+') { if (joinU0) tA = -span + 0.05; if (joinU1) tB = span - 0.05; }
      if (face === 'v-') { if (joinU1) tA = -span + 0.05; if (joinU0) tB = span - 0.05; }
      // Eave cornice
      faceLedge(m.detail, f, face, base, tA, tB, e - 0.24, e - 0.03, 0.0, 0.12, trimCol);
      // Inter-storey belt
      if (floors >= 2) {
        const yMid = floor + eave * 0.49;
        faceLedge(m.detail, f, face, base, tA, tB, yMid - 0.08, yMid + 0.08, 0.0, 0.08, tint(trimCol, 0.94));
      }
      // Decorative frieze under eaves
      if (part.frieze === 'diamond') {
        faceLedge(m.detail, f, face, base, Math.max(tA, -span), Math.min(tB, span), e - 0.62, e - 0.52, 0.0, 0.07, trimCol);
        const yDiam = e - 0.40, dr = 0.17;
        for (let t = -span + 0.5; t < span - 0.4; t += 0.65) {
          m.detail.quad(
            facePoint(f, face, base, t, 0.055, yDiam - dr),
            facePoint(f, face, base, t + dr, 0.055, yDiam),
            facePoint(f, face, base, t, 0.055, yDiam + dr),
            facePoint(f, face, base, t - dr, 0.055, yDiam),
            trimCol,
          );
        }
        faceLedge(m.detail, f, face, base, Math.max(tA, -span), Math.min(tB, span), floor + 2.38, floor + 2.54, 0.0, 0.06, trimCol);
      } else if (typeof part.frieze === 'string' && part.frieze.startsWith('#')) {
        faceQuad(m.detail, f, face, base, Math.max(tA, -span), Math.min(tB, span), e - 0.58, e - 0.25, 0.035, part.frieze);
      }
    }
    // Corner pilasters — skip any corner belonging to a joined wing end (eliminates poking inner corners!)
    for (const [pu, pv, isU0, isU1] of [
      [-l, -w, true, false], [l, -w, false, true],
      [l, w, false, true], [-l, w, true, false],
    ]) {
      if ((isU0 && joinU0) || (isU1 && joinU1)) continue;
      const cp = f(pu, pv, 0);
      m.detail.box(cp[0], cp[2], 0.36, 0.36, ang, floor + plinthH, e - 0.22, trimCol);
      // Optional crisp vertical white rainwater downpipes at outer corners (Lyceum, Clinic, Council, Church plot)
      if (part.downpipes) {
        const sU = pu < 0 ? -1 : 1, sV = pv < 0 ? -1 : 1;
        const pTop = f(pu + sU * 0.22, pv + sV * 0.22, e - 0.05);
        const pBot = f(pu + sU * 0.22, pv + sV * 0.22, floor + 0.15);
        m.detail.limb(pTop, pBot, 0.055, 0.055, '#edece6', 8);
      }
    }
  }

  // 11. Barn / Granary / Machinery Depot architectural treatment
  if (win === 'barn') {
    if (part.open_face) {
      addOpenBays(m, f, ang, part.open_face, part.open_face === 'v+' ? w : -w, l, floor, e, wallCol);
    }
    if (part.pilasters !== false && L >= 14) {
      const pStep = L > 60 ? 6.0 : 5.2;
      const pn = Math.max(2, Math.round((L - 0.8) / pStep));
      for (let i = 0; i <= pn; i++) {
        const u = -l + 0.4 + (L - 0.8) * (i / pn);
        for (const s of [-1, 1]) {
          const fc = s > 0 ? 'v+' : 'v-';
          if (fc === part.open_face || noWin.has(fc)) continue;
          const pp = f(u, s * (w + 0.08), 0);
          m.detail.box(pp[0], pp[2], 0.36, 0.18, ang, floor + plinthH, e - 0.05, tint(wallCol, 0.90));
        }
      }
    }
    const ya = Math.max(floor + 1.6, e - 1.35), yb = e - 0.42;
    if (yb > ya + 0.35) {
      const wStep = L > 60 ? 6.0 : 4.5;
      const wn = Math.max(2, Math.floor((L - 2.4) / wStep));
      for (const fc of ['v+', 'v-']) {
        if (fc === part.open_face || noWin.has(fc)) continue;
        const base = fc === 'v+' ? w : -w;
        for (let i = 0; i < wn; i++) {
          const t = -((wn - 1) * wStep) / 2 + i * wStep;
          addWindow(m.detail, m.glass, f, fc, base, t, ya, yb, 0.72, 'attic', {
            frameCol: '#d6d2c8', sillCol: '#beb9ad', shutterCol: null, lintel: false, pediment: false,
          });
        }
      }
    }
    for (const fc of ['u+', 'u-']) {
      if (noWin.has(fc)) continue;
      const base = fc === 'u+' ? l : -l;
      const doorH = Math.min(3.8, eave - 0.55);
      const doorHW = Math.min(2.2, w * 0.36);
      addDoor(m.detail, m.glass, f, fc, base, 0, floor + 0.04, doorH, doorHW, '#594a3d', '#c8c3b8', false);
      if (roof === 'gable' && rise >= 1.8) {
        addWindow(m.detail, m.glass, f, fc, base, 0, e + 0.35, e + Math.min(1.3, rise * 0.55), 0.65, 'attic', {
          frameCol: '#c8c4ba', sillCol: '#b8b4aa', shutterCol: null, lintel: false, pediment: false,
        });
      }
    }
    const vents = part.vents || 0;
    if (vents > 0 && roof !== 'flat' && roof !== 'shed') {
      for (let i = 0; i < vents; i++) {
        const u = vents > 1 ? (-L * 0.35 + (L * 0.70) * i / (vents - 1)) : 0;
        const vp = f(u, 0, 0);
        m.trim.box(vp[0], vp[2], 1.5, 1.1, ang, e + rise - 0.15, e + rise + 0.75, '#7c7870', ridgeCol);
      }
    }
    return;
  }

  // Optional dark wood attic hatch on gable end (e.g., Church NE building, IMG_8653.webp)
  if (part.attic_hatch && roof === 'gable' && !joinU1) {
    faceQuad(m.detail, f, 'u+', l, -0.35, 0.35, e + 0.25, e + Math.min(1.45, rise * 0.68), 0.05, '#2b2019');
  }

  if (win === 'none') return;

  // 12. Windows & wall pilasters for public / school / kindergarten / shop / house / church-plot buildings
  const covered = (face, tPos, floorIdx) => {
    for (const pr of [porch, porch2]) {
      if (floorIdx === 0 && pr && pr.face === face && Math.abs(tPos - (pr.t || 0)) < (pr.w || 4) * 0.45) {
        return true;
      }
    }
    if (floorIdx === 0 && veranda && veranda.face === face) {
      const uVal = face === 'v+' ? tPos : -tPos;
      if (uVal > veranda.u0 - 0.6 && uVal < veranda.u1 + 0.6) return true;
    }
    if (part.mural && part.mural.face === face) {
      const uVal = face === 'v+' ? tPos : -tPos;
      if (uVal > part.mural.u0 - 0.5 && uVal < part.mural.u1 + 0.5) return true;
    }
    return false;
  };

  for (const face of activeFaces) {
    const isLong = face === 'v+' || face === 'v-';
    const span = isLong ? L : W;
    const base = face === 'v+' ? w : (face === 'v-' ? -w : (face === 'u+' ? l : -l));
    if (span < 3.6) continue;

    if (win === 'arched') {
      const pairStep = 5.4;
      const nPairs = Math.max(1, Math.floor((span - 1.6) / pairStep));
      const yA = floor + Math.max(plinthH + 0.40, 1.15);
      const yB = Math.min(e - 0.75, yA + 1.85);
      for (let i = 0; i < nPairs; i++) {
        const tc = -((nPairs - 1) * pairStep) / 2 + i * pairStep;
        for (const dt of [-0.95, 0.95]) {
          const tPos = tc + dt;
          if (Math.abs(tPos) > span / 2 - 0.9 || covered(face, tPos, 0)) continue;
          addArchedWindow(m.detail, m.glass, f, face, base, tPos, yA, yB, 0.68, trimCol);
        }
      }
      continue;
    }

    const step = win === 'shop' ? 3.4 : (win === 'house' ? 3.5 : 3.2);
    const nWin = Math.max(1, Math.floor((span - 1.8) / step));
    const floorH = eave / floors;

    // Inter-bay vertical pilasters (iconic on Plakhtiivka Lyceum, cf. lyceum_wide_facade_2025.jpg)
    if (part.pilasters && nWin >= 2) {
      const firstT = -((nWin - 1) * step) / 2;
      for (let i = 0; i < nWin - 1; i++) {
        const ptT = firstT + (i + 0.5) * step;
        if (covered(face, ptT, 0)) continue;
        faceLedge(m.detail, f, face, base, ptT - 0.24, ptT + 0.24, floor + plinthH, e - 0.24, 0.0, 0.13, tint(wallCol, 1.05));
      }
    }

    for (let i = 0; i < nWin; i++) {
      const tPos = -((nWin - 1) * step) / 2 + i * step;
      for (let k = 0; k < floors; k++) {
        if (covered(face, tPos, k)) continue;
        if (win === 'shop' && k === 0) {
          const ya = floor + Math.max(plinthH + 0.22, 0.88);
          const yb = Math.min(floor + floorH - 0.42, ya + 1.75);
          addWindow(m.detail, m.glass, f, face, base, tPos, ya, yb, 1.05, 'public', {
            frameCol: trimCol, sillCol: '#e4e2da', shutterCol: null, lintel: true, pediment: false,
          });
        } else {
          const ya = floor + k * floorH + (k === 0 ? Math.max(plinthH + 0.35, 1.02) : 0.82);
          const yb = Math.min(floor + (k + 1) * floorH - 0.40, ya + 1.78);
          if (yb <= ya + 0.45) continue;
          const style = win === 'house' ? 'house' : 'public';
          const hwWin = win === 'house' ? 0.58 : (part.pilasters ? 0.96 : 0.86);
          const wFrame = part.dark_win ? '#2c2f33' : trimCol;
          addWindow(m.detail, m.glass, f, face, base, tPos, ya, yb, hwWin, style, {
            frameCol: wFrame, sillCol: part.dark_win ? '#d8d4ca' : '#e8e6de', shutterCol: null,
            lintel: !part.dark_win, pediment: false,
          });
        }
      }
    }
  }

  // 13. Chimneys & boiler flues
  if (Array.isArray(part.chimneys) && roof !== 'flat') {
    for (const [uf, vf, isPipe] of part.chimneys) {
      const chU = uf * L, chV = vf * W;
      addChimney(m.masonry, m.trim, f, ang, chU, chV, e + rise * 0.35, e + rise + 0.85, !!isPipe, '#a8654e', '#585e62', isPipe ? 1.7 : 1.2);
    }
  }
}

export function bigBuildings(data, add) {
  if (!data.big || !data.big.length) return;
  const mats = getHouseMaterials();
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

  for (const building of data.big) {
    const parts = building.parts || [];
    const elevs = connectedElevations(parts);
    for (let i = 0; i < parts.length; i++) {
      buildPart(bucket, parts[i], elevs[i]);
    }
  }

  if (bucket.slate.p.length) add(bucket.slate, mats.slate, true, true);
  if (bucket.metal.p.length) add(bucket.metal, mats.metal, true, true);
  if (bucket.plaster.p.length) add(bucket.plaster, mats.plaster, true, true);
  if (bucket.masonry.p.length) add(bucket.masonry, mats.masonry, true, true);
  if (bucket.trim.p.length) add(bucket.trim, mats.trim, true, true);
  bucket.detail.far = 420; // in the light mode
  if (bucket.detail.p.length) add(bucket.detail, mats.trim, false, true);
  if (bucket.glass.p.length) add(bucket.glass, mats.glass, false, true);
}
