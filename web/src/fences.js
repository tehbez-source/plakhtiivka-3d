// Street fences and walls. Posts, plinths and rails are solid; pickets, mesh and sheet profiles are drawn by a shader
// that knows how many millimetres of metal fall into a pixel, so thin bars fade evenly instead of breaking into steps.
//
// Styles (scripts/fences.py, scripts/centre.py): 0 concrete panels, 1 metal pickets, 2 gate, 3 openwork concrete,
// 4 mesh panels between concrete posts, 5 profiled sheet, 7 plastered wall, 8 church wall, 9 low whitewashed wall,
// 10 low ornamental fence. Looks follow photos of the village (data/photos/olx, data/photos/found_neon).
import * as THREE from 'three';
import { Mesher, lambert, relief } from './mesher.js';

const PAINT = ['#4a5357', '#2f6b47', '#3f8f86', '#2f62a0', '#6e4236', '#c9ced0'];
const WALL = ['#cdc8bb', '#a9adab', '#c2ab98', '#c3cabf', '#e4dfd2', '#b3bfca'];
const POST = '#b7b0a2', PLINTH = '#a39c8e';
const HEIGHT = { 0: 1.5, 1: 1.35, 2: 1.75, 3: 1.05, 4: 1.15, 5: 1.7, 7: 1.7, 8: 1.35, 9: 0.55, 10: 0.45 };

const GLSL = /* glsl */`
  // share of a pixel of width d covered by stripes of width w repeated every p
  float stripes(float x, float p, float w, float d) {
    d = max(d, 1e-4);
    vec2 e = vec2(x - 0.5 * d, x + 0.5 * d) / p;
    vec2 i = floor(e) * w + min(fract(e) * p, vec2(w));
    return clamp((i.y - i.x) / d, 0.0, 1.0);
  }
  float band(float x, float a, float b, float d) { return clamp((min(x + 0.5 * d, b) - max(x - 0.5 * d, a)) / max(d, 1e-4), 0.0, 1.0); }
`;
// vPan: metres along the piece, height above its foot, kind, height of the pattern
const BODY = /* glsl */`
  {
    float u = vPan.x, v = vPan.y, h = vPan.w;
    int kind = int(vPan.z + 0.5);
    float du = fwidth(u), dv = fwidth(v), a = 1.0;
    vec3 c = diffuseColor.rgb;
    if (kind == 1) {                                                  // pickets with two rails and pointed tips
      float tip = h - 0.05 * abs(fract(u / 0.14) - 0.5) * 2.0;
      a = max(stripes(u, 0.14, 0.032, du) * band(v, 0.0, tip, dv), band(v, 0.12, 0.17, dv) + band(v, h - 0.22, h - 0.17, dv));
    } else if (kind == 4) {                                           // diamond mesh and a row of rings
      float q = 0.7071 * (du + dv);
      a = 1.0 - (1.0 - stripes((u + v) * 0.7071, 0.1, 0.012, q)) * (1.0 - stripes((u - v) * 0.7071, 0.1, 0.012, q));
      float r = length(vec2((fract(u / 0.2) - 0.5) * 0.2, v - h * 0.62));
      a = max(a, band(r, 0.066, 0.088, max(du, dv)));
      a = max(a, band(v, h - 0.05, h, dv) + band(v, 0.0, 0.04, dv));
    } else if (kind == 5) {                                           // profiled sheet
      float wave = cos(u * 6.2832 / 0.115);
      c *= 1.0 + 0.16 * wave * clamp(1.0 - du * 14.0, 0.0, 1.0);
      c *= 1.0 - 0.3 * band(mod(u, 2.0), 0.0, 0.012, du);
    } else if (kind == 3) {                                           // openwork concrete: posts with arches
      float x = (fract(u / 0.5) - 0.5) * 0.5;
      float hole = length(vec2(x, max(v - h * 0.5, 0.0)));
      a = 1.0 - band(hole, -1.0, 0.16, max(du, dv)) * band(v, 0.08, h - 0.05, dv);
      float ring = length(vec2((fract(u / 0.5 + 0.5) - 0.5) * 0.5, v - h * 0.72));
      a = min(a, 1.0 - band(ring, -1.0, 0.055, max(du, dv)));
    } else if (kind == 2) {                                           // gate leaf: framed sheet, ornament strip on top
      float edge = 1.0 - band(v, 0.07, h - 0.3, dv);
      c *= 1.0 + 0.1 * cos(u * 6.2832 / 0.12) * clamp(1.0 - du * 14.0, 0.0, 1.0);
      c = mix(c, c * 0.72, edge);
      float strip = band(v, h - 0.26, h - 0.03, dv);
      a = 1.0 - strip * (1.0 - max(stripes(u, 0.13, 0.03, du), band(length(vec2((fract(u / 0.26) - 0.5) * 0.26, v - h + 0.145)), 0.07, 0.095, max(du, dv))));
    } else if (kind == 10) {                                          // low hoops
      vec2 p = vec2((fract(u / 0.36) - 0.5) * 0.36, v);
      float r = p.y > 0.24 ? abs(length(p - vec2(0.0, 0.24)) - 0.15) : abs(abs(p.x) - 0.15);
      a = max(band(r, -1.0, 0.014, max(du, dv)), band(v, 0.1, 0.13, dv));
    }
    if (a < 0.02) discard;
    diffuseColor = vec4(c, a);
  }
`;

function panelMaterial() {
  const m = new THREE.MeshLambertMaterial({
    vertexColors: true, side: THREE.DoubleSide, alphaToCoverage: true, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aPan;\nvarying vec4 vPan;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPan = aPan;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vPan;\n${GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${BODY}`);
  };
  return m;
}

export function createFences(data, height) {
  const solid = new Mesher();
  const pos = [], col = [], pan = [], nor = [], ground = [];
  const tint = new THREE.Color();
  const near = (a, b) => Math.abs(a[0] - b[0]) < 0.06 && Math.abs(a[1] - b[1]) < 0.06;

  // pieces that share their ends form one line; its joints get one post and one height
  const list = [...data.fences];
  for (let i = 0; i < data.garden.length - 1; i++) list.push([...data.garden[i], ...data.garden[i + 1], 1, 0]);
  const wall = (p, q, y0, y1, t0, t1, col_, top = col_) => { // solid strip whose top follows the ground; t: half thickness
    const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
    const at = (e, s, y, t) => [e[0] + nx * s * t, e[2] + y, e[1] + nz * s * t];
    for (const s of [-1, 1]) solid.quad(at(p, s, y0, t0), at(q, s, y0, t0), at(q, s, y1, t1), at(p, s, y1, t1), col_);
    solid.quad(at(p, -1, y1, t1), at(q, -1, y1, t1), at(q, 1, y1, t1), at(p, 1, y1, t1), top);
    for (const e of [p, q]) solid.quad(at(e, -1, y0, t0), at(e, 1, y0, t0), at(e, 1, y1, t1), at(e, -1, y1, t1), col_);
  };
  const panel = (p, q, u0, u1, y0, h, kind, colour) => {
    const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1;
    tint.set(colour);
    for (const [e, u, v] of [[p, u0, 0], [q, u1, 0], [q, u1, h], [p, u0, 0], [q, u1, h], [p, u0, h]]) {
      pos.push(e[0], e[2] + y0 + v, e[1]);
      ground.push(e[2]);
      col.push(tint.r, tint.g, tint.b);
      nor.push(-dz / L, 0.25, dx / L);
      pan.push(u, v, kind, h);
    }
  };
  const post = (e, ang, w, y0, y1, colour, cap = null) => {
    solid.gy = e[2];
    solid.box(e[0], e[1], w, w, ang, e[2] + y0, e[2] + y1, colour);
    if (cap) solid.box(e[0], e[1], w + 0.07, w + 0.07, ang, e[2] + y1, e[2] + y1 + 0.07, cap);
  };

  for (let k = 0; k < list.length; k++) {
    const [ax, az, bx, bz, c, style] = list[k];
    const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
    if (L < 0.2) continue;
    const joined = k + 1 < list.length && near([bx, bz], list[k + 1]);
    const h = HEIGHT[style] ?? 1.3;
    const bay = style === 2 ? L : style === 8 ? 3 : style === 1 || style === 10 ? 2.6 : style === 5 ? 2.4 : 2.2;
    const n = Math.max(1, Math.round(L / bay));
    const nodes = Array.from({ length: n + 1 }, (_, i) => {
      const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
      return [x, z, height(x, z)];
    });
    for (let i = 0; i < n; i++) {
      const p = nodes[i], q = nodes[i + 1], u0 = L * i / n, u1 = L * (i + 1) / n;
      solid.gy = (p[2] + q[2]) / 2;
      if (style === 0) {
        wall(p, q, -0.6, h - 0.38, 0.06, 0.06, WALL[c]);
        panel(p, q, u0, u1, h - 0.38, 0.38, 3, WALL[c]);
        wall(p, q, 0.32, 0.4, 0.085, 0.085, '#e2ddd0');
      } else if (style === 7 || style === 9) {
        wall(p, q, -0.7, h, 0.13, 0.12, style === 9 ? '#eceae2' : '#e6e2d6');
        wall(p, q, h, h + 0.07, 0.18, 0.18, '#d8d3c6', '#dedacd');
      } else if (style === 8) {
        wall(p, q, -0.7, h, 0.12, 0.12, '#b9b4a6');
        wall(p, q, h, h + 0.09, 0.17, 0.17, '#dad6ca');
        const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, y = (p[2] + q[2]) / 2, w = L / n;
        solid.box(x, z, w * 0.66, 0.31, ang, y + 0.62, y + 0.76, '#dcd8cc');
        solid.box(x, z, 0.15, 0.31, ang, y + 0.28, y + 1.12, '#dcd8cc');
        for (const s of [-1, 1]) solid.box(x + Math.cos(ang) * s * w * 0.32, z + Math.sin(ang) * s * w * 0.32, 0.12, 0.31, ang, y + 0.52, y + 0.86, '#dcd8cc');
      } else if (style === 2) {
        const mid = [0.3, 0.65].map((t) => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, z, height(x, z)]; });
        // a wicket and two leaves, level at the higher of the two pillars
        const y = Math.max(p[2], q[2]);
        const flat = (e) => [e[0], e[1], y];
        const cols = [flat(p), flat(mid[0]), flat(mid[1]), flat(q)];
        const wicket = L > 3.4;
        const leaves = wicket ? [[0, 1], [1, 2], [2, 3]] : [[0, 3]];
        for (const [i0, i1] of leaves) {
          const s0 = [0, 0.3, 0.65, 1][i0] * L, s1 = [0, 0.3, 0.65, 1][i1] * L;
          panel(cols[i0], cols[i1], s0, s1, 0.06, h - 0.12, 2, PAINT[c]);
        }
        post(p, ang, 0.32, -0.6, h + 0.25, '#c9c2b3', '#e5e0d4');
        post(q, ang, 0.32, -0.6, h + 0.25, '#c9c2b3', '#e5e0d4');
        if (wicket) post(mid[0], ang, 0.12, -0.4, h + 0.02, PAINT[c]);
        continue;
      } else {
        const base = style === 10 ? 0.02 : style === 5 ? 0.12 : style === 3 ? 0.28 : 0.3;
        if (style !== 10) wall(p, q, -0.6, base, 0.11, 0.1, style === 3 ? WALL[c] : PLINTH);
        panel(p, q, u0, u1, base, h - base, style, style === 3 ? '#e6e3da' : PAINT[c]);
        if (style === 3) wall(p, q, h, h + 0.08, 0.09, 0.09, '#eeebe2');
        if (style === 5) wall(p, q, h, h + 0.04, 0.03, 0.03, PAINT[c]);
      }
    }
    if (style === 2) continue;
    const last = joined && list[k + 1][5] !== 2 ? n - 1 : n; // the next piece brings the shared post
    for (let i = 0; i <= last; i++) {
      const after = list[k + 1], before = list[k - 1];
      if (i === n && joined) continue;
      if (i === 0 && before && before[5] === 2 && near([before[2], before[3]], [ax, az])) continue;
      if (i === n && after && after[5] === 2 && joined) continue;
      if (style === 0) post(nodes[i], ang, 0.2, -0.6, h + 0.06, '#d5cfc0');
      else if (style === 4) post(nodes[i], ang, 0.24, -0.6, h + 0.12, POST, '#cbc5b6');
      else if (style === 8) post(nodes[i], ang, 0.34, -0.7, h + 0.22, '#d5d0c3', '#e6e2d6');
      else if (style === 3) post(nodes[i], ang, 0.22, -0.6, h + 0.1, WALL[c]);
      else if (style === 1 || style === 5) post(nodes[i], ang, 0.07, -0.5, h + 0.04, PAINT[c]);
    }
  }

  const group = new THREE.Group();
  const body = solid.build(lambert());
  body.castShadow = body.receiveShadow = true;
  const geo = new THREE.BufferGeometry();
  const base = new Float32Array(pos);
  geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aPan', new THREE.Float32BufferAttribute(pan, 4));
  geo.computeBoundingSphere();
  relief.push({ geo, base, ground: new Float32Array(ground) });
  const panels = new THREE.Mesh(geo, panelMaterial());
  panels.receiveShadow = true;
  group.add(body, panels);
  return group;
}
