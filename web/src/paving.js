// Paved walks, tiled areas and flower beds of the centre (scripts/centre.py): one sheet with a pattern shader.
import * as THREE from 'three';
import { relief } from './mesher.js';
import { layFlat } from './lay.js';

// every kind of surface has its place in the order of the sheets (lay.js)
const LIFT = [0.36, 0.36, 0.36, 0.31, 0.42, 0.34, 0.37], AREA = 0.02;

const NOISE = /* glsl */`
  float cHash(vec2 i) { uvec2 q = uvec2(ivec2(i)) * uvec2(1597334677u, 3812015801u); return float(((q.x ^ q.y) * 1597334677u) >> 8u) / 16777216.0; }
  float cNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(cHash(i), cHash(i + vec2(1, 0)), f.x), mix(cHash(i + vec2(0, 1)), cHash(i + vec2(1, 1)), f.x), f.y); }
`;
// kinds: 0 concrete slabs, 1 pale paving, 2 coloured bricks, 3 trodden earth, 4 flower bed, 5 lawn, 6 round pavers of the church yard
const BODY = /* glsl */`
  {
    vec2 p = mat2(0.956, -0.292, 0.292, 0.956) * vPave.xy;     // the whole centre is turned by 17 degrees
    int kind = int(vPave.z + 0.5);
    float px = fwidth(p.x) + fwidth(p.y), near = clamp(1.0 - px * 6.0, 0.0, 1.0), mid = clamp(1.0 - px * 1.2, 0.0, 1.0);
    float grain = cNoise(p * 19.0) - 0.5, blotch = cNoise(p * 0.5) - 0.5;
    vec3 c;
    if (kind == 0) {
      vec2 f = abs(fract(p / 1.6) - 0.5);
      c = vec3(0.42, 0.40, 0.36) * (1.0 + 0.2 * grain * near + 0.22 * blotch);
      c *= 1.0 - 0.35 * step(0.488, max(f.x, f.y)) * mid;
    } else if (kind == 1) {
      vec2 q = p / 0.3; q.x += 0.5 * mod(floor(q.y), 2.0);
      vec2 f = abs(fract(q) - 0.5);
      c = vec3(0.60, 0.55, 0.46) * (1.0 + (cHash(floor(q)) - 0.5) * 0.18 * mid + 0.14 * grain * near + 0.16 * blotch);
      c *= 1.0 - 0.35 * step(0.46, max(f.x, f.y)) * near;
    } else if (kind == 2) {
      vec2 q = p / vec2(0.21, 0.11); q.x += 0.5 * mod(floor(q.y), 2.0);
      vec2 f = abs(fract(q) - 0.5);
      float h = cHash(floor(q));
      vec3 tone = h < 0.34 ? vec3(0.47, 0.20, 0.11) : h < 0.7 ? vec3(0.58, 0.44, 0.25) : vec3(0.55, 0.49, 0.41);
      c = mix(vec3(0.53, 0.37, 0.25), tone, mid);
      vec2 d = abs(fract(p / 5.0) - 0.5);
      c *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.03, abs(d.x + d.y - 0.42)));
      c *= (1.0 + 0.16 * grain * near + 0.12 * blotch) * (1.0 - 0.3 * step(0.45, max(f.x, f.y)) * near);
    } else if (kind == 3) {
      c = vec3(0.40, 0.31, 0.20) * (1.0 + 0.3 * grain * near + 0.35 * blotch);
    } else if (kind == 6) {
      // discs in rows with small wedges between them; terracotta fields and bands in the grey (photos of 2016, 2022 and 2024)
      vec2 q = p / vec2(0.25, 0.2165), r = floor(q), id = r;
      float best = 9.0;
      for (int j = 0; j < 2; j++) for (int i = -1; i < 2; i++) {
        vec2 k = r + vec2(i, j), at = vec2(k.x + 0.5 * mod(k.y, 2.0), k.y);
        float d = length((q - at) * vec2(0.25, 0.2165));
        if (d < best) { best = d; id = at; }
      }
      vec2 cell = id * vec2(0.25, 0.2165);
      float field = smoothstep(0.47, 0.53, cNoise(cell * 0.42 + 3.0) + 0.1 * (cHash(id * 2.0) - 0.5));
      float band = 1.0 - step(0.3, abs(fract((cell.x + cell.y * 0.35) / 3.4) - 0.5) * 3.4);
      vec3 tone = mix(vec3(0.33, 0.31, 0.265), vec3(0.37, 0.205, 0.165), max(field, band * 0.9)) * (1.0 + 0.2 * (cHash(id * 2.0 + 7.0) - 0.5) * mid);
      c = tone * (1.0 + 0.16 * grain * near + 0.16 * blotch);
      c *= 1.0 - 0.45 * smoothstep(0.106, 0.112, best) * (1.0 - smoothstep(0.119, 0.125, best)) * near;
    } else if (kind == 5) {
      c = mix(vec3(0.085, 0.17, 0.035), vec3(0.13, 0.22, 0.05), cNoise(p * 2.3)) * (1.0 + 0.7 * grain * near + 0.25 * blotch);
    } else {
      c = mix(vec3(0.075, 0.052, 0.034), vec3(0.06, 0.13, 0.035), smoothstep(0.35, 0.7, cNoise(p * 1.4))) * (1.0 + 0.5 * grain * near);
    }
    diffuseColor.rgb = c;
  }
`;

export function createPaving(data, height) {
  const pos = [], tag = [], ground = [];
  const put = (x, z, kind, lift) => {
    const y = height(x, z);
    pos.push(x, y + lift, z);
    tag.push(x, z, kind, lift);
    ground.push(y);
  };
  const tri = (a, b, c, kind, lift) => { // split until it follows the ground
    const l = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1])];
    const k = l.indexOf(Math.max(...l));
    if (l[k] > 2.4) {
      const [p, q, r] = [[a, b, c], [b, c, a], [c, a, b]][k], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      tri(p, m, r, kind, lift);
      tri(m, q, r, kind, lift);
      return;
    }
    for (const p of [a, b, c]) put(p[0], p[1], kind, lift);
  };
  for (const [pts, w, kind] of data.centre.walks) {
    const lift = LIFT[kind];
    const side = pts.map((_, i) => { // mitred corners
      const a = pts[Math.max(i - 1, 0)], b = pts[i], c = pts[Math.min(i + 1, pts.length - 1)];
      const n = [[b[0] - a[0], b[1] - a[1]], [c[0] - b[0], c[1] - b[1]]].map(([x, z]) => {
        const l = Math.hypot(x, z);
        return l ? [-z / l, x / l] : [0, 0];
      });
      const s = [n[0][0] + n[1][0], n[0][1] + n[1][1]], l = Math.hypot(...s) || 1, r = i ? n[0] : n[1];
      const k = w / 2 / Math.max(0.4, (s[0] * r[0] + s[1] * r[1]) / l);
      return [s[0] / l * k, s[1] / l * k];
    });
    const e = (i, s) => [pts[i][0] + side[i][0] * s, pts[i][1] + side[i][1] * s];
    for (let i = 0; i < pts.length - 1; i++) {
      tri(e(i, -1), e(i, 1), e(i + 1, 1), kind, lift);
      tri(e(i, -1), e(i + 1, 1), e(i + 1, -1), kind, lift);
    }
  }
  for (const [ring, kind] of data.centre.areas) {
    const v = ring.map(([x, z]) => new THREE.Vector2(x, z));
    for (const f of THREE.ShapeUtils.triangulateShape(v, [])) tri(...f.map((i) => ring[i]), kind, LIFT[kind] + (kind < 3 ? AREA : 0));
  }
  const geo = new THREE.BufferGeometry(), base = new Float32Array(pos);
  geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
  geo.setAttribute('aPave', new THREE.Float32BufferAttribute(tag, 4));
  const up = new Float32Array(pos.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  geo.computeBoundingSphere();
  relief.push({ geo, base, ground: new Float32Array(ground) });
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPave = aPave.xyz;');
    layFlat(s, 'aPave.w', 'attribute vec4 aPave;\nvarying vec3 vPave;');
    // lit as ground seen from above, whatever the winding of the triangles
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vPave;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${BODY}`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
