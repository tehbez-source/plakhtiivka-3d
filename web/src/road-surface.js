// All road surfaces as one sheet, so that streets merge where they meet instead of lying on top of each other.
//
// The sheet is a fine grid along the roads. Every vertex knows how far inside the paved and the unpaved
// area it is (metres, negative outside), and the shader draws from that: one outline around the union of
// all roads, rounded corners at junctions, asphalt running through where an earth street joins it.
import * as THREE from 'three';
import { relief } from './mesher.js';
import { LITE } from './device.js';
import { layFlat } from './lay.js';
import { TILE, forRoads, roadField } from './road-field.js';

const FAR = 650;       // beyond this distance the coarse grid is used

const vec = (hex) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

const SHADER = /* glsl */`
  float rHash(vec2 i) {
    uvec2 q = uvec2(ivec2(i)) * uvec2(1597334677u, 3812015801u);
    uint n = (q.x ^ q.y) * 1597334677u;
    return float(n >> 8u) / 16777216.0;
  }
  float rNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), f.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float rBand(float x, float at, float width) { float d = (x - at) / width; return exp(-d * d); }
`;

// every pattern is tied to the ground, not to a road, so that two streets never disagree about a spot
const PAINT = /* glsl */`
  {
    float P = vA.x, E = vA.y, dp = vA.z, de = vA.w;
    float oldness = vB.x, stone = vB.y, track = vB.z, junc = vB.w, square = vSquare;
    vec2 p = vWorld;
    float texel = fwidth(p.x) + fwidth(p.y);              // metres covered by one pixel
    float fine = clamp(1.0 - texel * 7.0, 0.0, 1.0);      // grain only up close
    float mid = clamp(1.0 - texel * 0.9, 0.0, 1.0);
    float ragged = rNoise(p * 0.6) * 0.75 + rNoise(p * 2.3 + 17.0) * 0.25 * mid;
    float pe = max(P, square) - (ragged * mix(0.3, 0.65, oldness) - 0.1);
    float ee = E - (ragged * 0.9 - 0.1);
    float soft = max(texel * 0.6, 0.02);
    float cover = clamp(max(pe, ee) / soft + 0.5, 0.0, 1.0);
    if (cover <= 0.0) discard;
    float grain = rNoise(p * 17.0) + 0.6 * rNoise(p.yx * 7.0 + 3.1) - 0.8;
    float blotch = rNoise(p * 0.42) - 0.5;
    float patchy = rNoise(p * 0.13 + 5.0);

    // unpaved: graded soil, crushed stone or a field track, mixed where one turns into another
    vec3 soil = ${vec('#b8a487')} * (1.0 + grain * 0.3 * fine + blotch * 0.28);
    float wob = (rNoise(p * 0.09) - 0.5) * 0.45;
    float rut = rBand(de + wob, 0.85, 0.3) * (1.0 - junc);
    soil *= 1.0 - 0.16 * rut;
    soil *= 1.0 + 0.1 * rBand(de + wob, 0.0, 0.32) * (1.0 - junc);
    soil *= 1.0 + 0.24 * smoothstep(0.75, 0.88, rNoise(p * 9.0 + 3.0)) * (1.0 - rut) * fine;
    // ruts hold damp, darker soil in places; loose stones gather between them
    soil = mix(soil, vec3(0.17, 0.125, 0.08), 0.5 * rut * smoothstep(0.58, 0.8, rNoise(p * 0.16 + 21.0)));
    soil = mix(soil, vec3(0.42, 0.39, 0.34), smoothstep(0.8, 0.86, rNoise(p * 13.0 + 7.0)) * (1.0 - rut) * 0.7 * fine);
    soil *= 1.0 - 0.18 * smoothstep(0.74, 0.9, rNoise(p * 1.1 + 9.0)) * mid;
    soil = mix(soil, vec3(0.2, 0.24, 0.08), smoothstep(0.8, 0.0, E) * smoothstep(0.45, 0.7, rNoise(p * 1.8)));
    if (stone > 0.0) {
      vec3 g = ${vec('#b3aa98')} * (1.0 + grain * 0.36 * fine + blotch * 0.2);
      g *= 1.0 + 0.28 * smoothstep(0.72, 0.86, rNoise(p * 9.0 + 11.0)) * fine;
      g *= 1.0 - 0.22 * smoothstep(0.74, 0.88, rNoise(p * 8.0 + 29.0)) * fine;
      g *= 1.0 + 0.12 * rBand(de, 1.0, 0.45) * (1.0 - junc);
      soil = mix(soil, g, smoothstep(0.3, 0.7, stone + blotch * 0.5));
    }
    if (track > 0.0) {
      vec3 g = ${vec('#a38f70')} * (1.0 + grain * 0.3 * fine + blotch * 0.3);
      g *= 1.0 - 0.2 * rBand(de, 0.75, 0.24);
      float grass = max(1.0 - smoothstep(0.12, 0.45, de), smoothstep(0.7, 0.1, E)) * (1.0 - junc);
      g = mix(g, vec3(0.13, 0.22, 0.05), grass * smoothstep(0.35, 0.65, rNoise(p * 2.1)));
      soil = mix(soil, g, smoothstep(0.3, 0.7, track));
    }

    vec3 c = soil;
    float paved = clamp(pe / soft + 0.5, 0.0, 1.0);
    if (paved > 0.0) {
      float worn = smoothstep(0.25, 0.75, oldness + (rNoise(p * 0.35) - 0.5) * 0.6);
      vec3 a = mix(${vec('#737376')}, ${vec('#8d8982')}, worn);
      a *= 1.0 + grain * 0.32 * fine + blotch * 0.22;
      // darker repair patches
      vec2 broken = p + 0.35 * vec2(rNoise(p * 3.1), rNoise(p * 3.1 + 40.0)); // irregular outlines
      float repair = smoothstep(0.68, 0.7, rNoise(broken * 0.7 + 31.0)) * step(0.55, patchy);
      a *= 1.0 - mix(0.08, 0.2, worn) * repair * mid;
      // short jagged cracks, not long closed loops
      float crack = 1.0 - smoothstep(0.004, 0.02, abs(rNoise(broken * 1.6) - 0.5));
      crack *= smoothstep(0.6, 0.72, rNoise(p * 0.8 + 9.0));
      a *= 1.0 - mix(0.12, 0.2, worn) * crack * fine;
      float pit = smoothstep(0.86, 0.93, rNoise(p * 2.9 + 5.0)) * step(0.6, rNoise(p * 0.19)) * worn;
      a = mix(a, vec3(0.16, 0.13, 0.09), pit * 0.65 * mid);
      // the stone of the mix shows as a fine speckle
      a *= 1.0 + 0.2 * (rNoise(p * 61.0) - 0.5 + 0.7 * (rNoise(p.yx * 43.0) - 0.5)) * clamp(1.0 - texel * 22.0, 0.0, 1.0);
      float hw = dp + P;
      a *= 1.0 + 0.09 * rBand(dp, hw * 0.42, 0.4) * (1.0 - junc);
      // dust from the verge, and soil carried onto the asphalt where an earth street joins
      float shoulder = smoothstep(1.1, 0.15, max(P, square) + 0.6 * (rNoise(p * 0.8) - 0.5));
      a = mix(a, vec3(0.36, 0.29, 0.18) * (1.0 + grain * 0.3 * fine), shoulder * mix(0.55, 0.75, worn));
      float carried = smoothstep(0.0, 1.6, E) * smoothstep(3.2, 0.2, P) * smoothstep(0.25, 0.75, rNoise(p * 0.7 + 2.0) + 0.2);
      a = mix(a, soil, carried * 0.75);
      if (square > -16.0) {
        // the squares: worn grey asphalt laid in lanes, with seams, patches and sealed cracks (photos of 2008 and 2025)
        vec3 dusty = mix(${vec('#6d6d6f')}, ${vec('#807f7d')}, smoothstep(0.3, 0.75, rNoise(p * 0.07)));
        dusty *= 1.0 + 0.12 * (rNoise(p * 0.31 + 3.0) - 0.5);
        vec2 lane = vec2(p.x * 0.956 + p.y * 0.292, -p.x * 0.292 + p.y * 0.956);
        float seam = abs(fract(lane.x / 4.2 + 0.03 * rNoise(p * 0.5)) - 0.5);
        dusty *= 1.0 - 0.16 * smoothstep(0.494, 0.4985, seam) * mid;
        dusty *= 1.0 + 0.05 * (rHash(vec2(floor(lane.x / 4.2 + 0.5), 3.0)) - 0.5);
        dusty *= 1.0 + grain * 0.26 * fine - 0.22 * crack * fine - 0.16 * repair * mid;
        // the surface of the square runs out into the streets over some fifteen metres, in tongues
        a = mix(a, dusty, smoothstep(-15.0, 5.0, square + (patchy - 0.5) * 9.0 + (rNoise(p * 0.5) - 0.5) * 3.0));
      }
      c = mix(soil, a, ee > -0.5 ? paved : 1.0);
    }
    diffuseColor.rgb = c;
    diffuseColor.a = cover;
  }
`;

// Close up the surface is not flat: the light is bent by the same grain that colours it.
const BUMP = /* glsl */`
  {
    float px = fwidth(vWorld.x) + fwidth(vWorld.y), k = clamp(1.0 - px * 9.0, 0.0, 1.0) * (1.0 - 0.9 * uSnow); // snow is smooth
    if (k > 0.0) {
      bool hard = max(vA.x, vSquare) > 0.1;
      vec2 p = vWorld;
      float f = hard ? 46.0 : 9.0, amp = hard ? 0.3 : 0.8;
      float h0 = rNoise(p * f) + (hard ? 0.0 : 0.7 * rNoise(p * 27.0));
      vec2 e = vec2(0.012, 0.0);
      float hx = rNoise((p + e.xy) * f) + (hard ? 0.0 : 0.7 * rNoise((p + e.xy) * 27.0));
      float hz = rNoise((p + e.yx) * f) + (hard ? 0.0 : 0.7 * rNoise((p + e.yx) * 27.0));
      vec3 n = normalize(vec3(h0 - hx, e.x * f / amp * 2.0, h0 - hz));
      normal = normalize(mix(normal, normalize((viewMatrix * vec4(n, 0.0)).xyz), k));
    }
  }
`;

// Apart from roadSheet: what a material keeps must not hold on to the arrays the roads are worked out in.
function roadMaterial() {
  // alphaToCoverage smooths the outline; the canvas keeps its own alpha, or the page would shine through there
  const material = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  // wheels keep two tracks half clear
  material.userData.snow = '1.0 - 0.62 * (rBand(min(vA.z, vA.w), 0.95, 0.42) * (1.0 - vB.w)) * smoothstep(0.2, 0.7, rNoise(vWorld * 0.23) + 0.35)';
  material.onBeforeCompile = (shader) => {
    layFlat(shader);
    const varyings = 'varying vec4 vA;\nvarying vec4 vB;\nvarying float vSquare;\nvarying vec2 vWorld;';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aA;\nattribute vec4 aB;\nattribute float aSquare;\n${varyings}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA / 256.0;\nvB = aB;\nvSquare = aSquare / 256.0;\nvWorld = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${varyings}\n${SHADER}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PAINT}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(vNormal);\n${BUMP}`);
  };
  return material;
}

// The grid is worked out in a worker, if the browser lets us have one. Call it early: it takes seconds.
export function startRoads(data) {
  const step = LITE ? 1.8 : 1.2, need = forRoads(data), here = () => roadField(need, step);
  return new Promise((done) => {
    let open = true, late = 0;
    const end = (value) => { if (!open) return; open = false; clearTimeout(late); done(value()); };
    try {
      const url = URL.createObjectURL(new Blob([document.getElementById('worker').textContent], { type: 'text/javascript' })), w = new Worker(url);
      const stop = () => { w.terminate(); URL.revokeObjectURL(url); };
      w.onmessage = (e) => { stop(); end(() => e.data); };
      w.onerror = w.onmessageerror = () => { stop(); end(here); };
      late = setTimeout(() => { stop(); end(here); }, 25000); // it never answered
      w.postMessage([need, step]);
    } catch { end(here); }
  });
}

let material = null;
export const roadPaint = () => (material ||= roadMaterial());

export function roadSheet(data, height, { pos, up, ground, a, b, sq, tiles }) {
  const shared = {
    position: new THREE.BufferAttribute(pos, 3),
    normal: new THREE.BufferAttribute(up, 4, true), // lit like flat ground
    aA: new THREE.BufferAttribute(a, 4),
    aB: new THREE.BufferAttribute(b, 4, true),
    aSquare: new THREE.BufferAttribute(sq, 2),
  };
  const geometry = (faces) => {
    const geo = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(shared)) geo.setAttribute(name, attribute);
    geo.setIndex(new THREE.BufferAttribute(faces, 1));
    return geo;
  };
  relief.push({ geo: geometry(new Uint32Array(0)), ground }); // one entry: the tiles share the vertices

  const material = roadPaint();
  const group = new THREE.Group();
  for (const [key, ...levels] of tiles) {
    const tx = Math.floor(key / 4096), tz = key - tx * 4096 - 2048;
    const x = (tx + 0.5) * TILE, z = (tz + 0.5) * TILE;
    const lod = new THREE.LOD();
    lod.position.set(x, height(x, z), z);
    levels.forEach((faces, level) => {
      const geo = geometry(faces);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, height(x, z), z), TILE * 0.75 + 250); // also when exaggerated
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.copy(lod.position).negate(); // the vertices are already in world coordinates
      mesh.receiveShadow = true;
      lod.addLevel(mesh, level ? FAR : 0);
    });
    group.add(lod);
  }
  return group;
}
