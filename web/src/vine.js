// Grape vines: sprays of lobed leaves and bunches of grapes on cards, for the rows in the gardens and for the shade
// roofs in the yards. In winter only the wood is left.
import * as THREE from 'three';
import { WINTER } from './snow.js';

// Four pictures: two sprays of leaves, a bunch of dark and a bunch of white grapes.
let picture = null;
function vineTexture() {
  if (picture) return picture;
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const g = c.getContext('2d');
  let seed = 41;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // a vine leaf: five lobes with teeth, a notch where the stalk joins
  const leaf = (x, y, r, a, light) => {
    g.save();
    g.translate(x, y); g.rotate(a);
    const n = 40, edge = (i) => { const t = i / n * 2 * Math.PI, lobes = 0.74 + 0.2 * Math.cos(5 * t) + 0.06 * Math.cos(t), teeth = 0.045 * (i % 2 ? 1 : -1), notch = 0.55 * Math.exp(-(((t > Math.PI ? 2 * Math.PI - t : t) - Math.PI) ** 2) * 9); return [Math.sin(t) * r * (lobes + teeth - notch), -Math.cos(t) * r * (lobes + teeth - notch)]; };
    const fill = g.createRadialGradient(0, r * 0.2, r * 0.1, 0, 0, r * 1.05);
    fill.addColorStop(0, `rgb(${118 * light},${152 * light},${66 * light})`);
    fill.addColorStop(1, `rgb(${74 * light},${116 * light},${42 * light})`);
    g.fillStyle = fill;
    g.beginPath();
    for (let i = 0; i < n; i++) { const [u, v] = edge(i); if (i) g.lineTo(u, v); else g.moveTo(u, v); }
    g.closePath(); g.fill();
    g.strokeStyle = `rgba(${165 * light},${190 * light},${105 * light},.75)`;
    g.lineWidth = Math.max(1, r * 0.035);
    for (const t of [0, 1.22, -1.22, 2.35, -2.35]) { g.beginPath(); g.moveTo(0, r * 0.35); g.lineTo(Math.sin(t) * r * 0.78, -Math.cos(t) * r * 0.78); g.stroke(); }
    g.restore();
  };
  for (let k = 0; k < 2; k++) {
    const X = S / 2 + k * S, Y = S / 2;
    g.strokeStyle = 'rgb(96,104,52)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(X - S * 0.4, Y + S * 0.12); g.quadraticCurveTo(X, Y - S * 0.18 * (k ? -1 : 1), X + S * 0.4, Y + S * 0.05); g.stroke();
    for (let i = 0; i < 17; i++) { // the lower layer is darker
      const w = i * 2.39996 + k, q = S * 0.36 * Math.sqrt((i % 9 + 0.5) / 9), low = i < 9;
      leaf(X + Math.cos(w) * q, Y + Math.sin(w) * q, S * (0.115 + 0.045 * rnd()), rnd() * 6.283, (low ? 0.62 : 0.92) + 0.2 * rnd());
    }
  }
  for (let k = 0; k < 2; k++) {
    const X = S / 2 + k * S, Y = S * 1.5;
    for (let row = 0; row < 9; row++) for (let i = 0, n = Math.round(6.5 * Math.sin((row + 1.6) / 10.5 * Math.PI) ** 0.8 * (1 - row * 0.055)) + 1; i < n; i++) {
      const x = X + (i - (n - 1) / 2) * 25 + (rnd() - 0.5) * 9, y = Y - S * 0.36 + row * 21 + (rnd() - 0.5) * 7, r = 14 + rnd() * 2.5;
      const f = g.createRadialGradient(x - 4, y - 5, 1, x, y, r), [a, b] = k ? ['rgb(206,214,126)', 'rgb(118,136,52)'] : ['rgb(126,98,150)', 'rgb(38,24,52)'];
      f.addColorStop(0, a); f.addColorStop(1, b);
      g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = 4;
  return (picture = t);
}

let paint = null, shade = null;
export function vineMaterial() {
  if (paint) return paint;
  paint = new THREE.MeshLambertMaterial({
    map: vineTexture(), vertexColors: true, side: THREE.DoubleSide, alphaToCoverage: true, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  paint.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_fragment>', `vec4 lf = texture2D(map, vMapUv);
        float la = clamp((lf.a - 0.3) / max(fwidth(lf.a), 0.12) + 0.5, 0.0, 1.0);
        if (la < 0.05 || uSnow > 0.3) discard;
        diffuseColor.rgb *= lf.rgb / max(lf.a, 0.05);
        diffuseColor.a = la;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  paint.userData.leaf = true;
  return paint;
}
// The shadow of the leaves has their holes, and is gone in winter.
export function vineShade() {
  if (shade) return shade;
  shade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: vineTexture(), alphaTest: 0.45, side: THREE.DoubleSide });
  shade.onBeforeCompile = (s) => {
    s.uniforms.uGone = WINTER.cover;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGone;').replace('#include <map_fragment>', '#include <map_fragment>\nif (uGone > 0.3) discard;');
  };
  return shade;
}

class Cards {
  constructor(seed) { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.seed = seed; }
  rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  // centre, two half axes, normal for the light, lightness, picture 0..3
  add(c, a, b, n, light, k) {
    const u = (k % 2) * 0.5, v = k < 2 ? 0.5 : 0;
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      this.pos.push(c[0] + a[0] * s + b[0] * t, c[1] + a[1] * s + b[1] * t, c[2] + a[2] * s + b[2] * t);
      this.nor.push(...n); this.col.push(light, light, light); this.uv.push(u + (s + 1) * 0.25, v + (t + 1) * 0.25);
    }
  }
  geometry() {
    const geo = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['uv', this.uv, 2]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    geo.computeBoundingSphere();
    return geo;
  }
}

// Four metres of a trellis row along x.
export function vineRow() {
  const q = new Cards(17);
  for (let i = 0; i < 26; i++) {
    const x = -1.92 + 3.84 * (i + 0.5) / 26 + (q.rnd() - 0.5) * 0.2, layer = i % 3, y = [0.78, 1.18, 1.52][layer] + (q.rnd() - 0.5) * 0.2, side = i % 2 ? 1 : -1, z = side * (0.1 + 0.12 * q.rnd()), r = 0.31 + 0.08 * q.rnd();
    const turn = (q.rnd() - 0.5) * 1.1, tilt = 0.25 + 0.5 * q.rnd(), spin = q.rnd() * 6.283, X = [Math.cos(turn), 0, Math.sin(turn)], Y = [-Math.sin(turn) * side * -tilt * 0.6, 1, -side * tilt], c = Math.cos(spin), s = Math.sin(spin);
    q.add([x, y, z], X.map((e, k) => (e * c + Y[k] * s) * r), X.map((e, k) => (Y[k] * c - e * s) * r), [0.1 * turn, 0.62, side * 0.78], 0.66 + 0.24 * (y - 0.6) + 0.18 * q.rnd(), i % 2);
  }
  for (let i = 0; i < 8; i++) { const x = -1.8 + i * 0.51 + q.rnd() * 0.2, side = i % 2 ? 1 : -1; q.add([x, 0.62 + 0.12 * q.rnd(), side * 0.24], [0.13, 0, 0.03 * side], [0, 0.15, 0], [0, 0.5, side * 0.86], 0.95, i % 5 === 3 ? 3 : 2); }
  return q.geometry();
}

// A piece of a leaf roof, 1.2 by 1.2 m, seen from both sides; bunches hang under it.
export function vineRoof() {
  const q = new Cards(29);
  for (let i = 0; i < 9; i++) {
    const x = ((i % 3) - 1) * 0.4 + (q.rnd() - 0.5) * 0.22, z = (Math.floor(i / 3) - 1) * 0.4 + (q.rnd() - 0.5) * 0.22, r = 0.33 + 0.08 * q.rnd(), a = q.rnd() * 6.283, tx = (q.rnd() - 0.5) * 0.8, tz = (q.rnd() - 0.5) * 0.8;
    q.add([x, 0.05 + 0.14 * q.rnd(), z], [Math.cos(a) * r, (Math.cos(a) * tx + Math.sin(a) * tz) * r, Math.sin(a) * r], [-Math.sin(a) * r, (-Math.sin(a) * tx + Math.cos(a) * tz) * r, Math.cos(a) * r], [tx * -0.4, 0.92, tz * -0.4], 0.78 + 0.3 * q.rnd(), i % 2);
  }
  for (const [x, z, k] of [[0.2, 0.25, 2], [-0.3, -0.12, 2]]) for (const w of [0.4, 1.97]) q.add([x, -0.17, z], [Math.cos(w) * 0.12, 0, Math.sin(w) * 0.12], [0, 0.15, 0], [0, 0.7, 0.7], 0.9, k);
  return q.geometry();
}

// Shoots hanging at the edge of the roof, 1.2 m wide, outside is +z.
export function vineFringe() {
  const q = new Cards(53);
  for (let i = 0; i < 5; i++) { const r = 0.27 + 0.07 * q.rnd(), a = (q.rnd() - 0.5) * 0.9, long = 1 + 0.35 * q.rnd(); q.add([(i - 2) * 0.27, -0.08 - 0.2 * q.rnd(), 0.05 + 0.08 * q.rnd()], [Math.cos(a) * r, Math.sin(a) * r, 0.05], [-Math.sin(a) * r * long, Math.cos(a) * r * long, -0.1], [0, 0.55, 0.83], 0.74 + 0.28 * q.rnd(), i % 2); }
  return q.geometry();
}
