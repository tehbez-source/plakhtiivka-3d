// Winter: falling snow, snow that settles on everything lit by the sun and stays, and the glow of the evening.
//
// Every lit material gets a few lines in its shader (see settle): surfaces that face the sky turn white as `cover`
// grows. A material may set userData.snow, a GLSL factor for places that hold less snow (wheel tracks on a street).
import * as THREE from 'three';
import { relief } from './mesher.js';

export const WINTER = {
  cover: { value: 0 },  // 0 bare ground .. 1 deep snow
  night: { value: 0 },  // 0 day .. 1 night: windows and lamps
};

const HEAD = /* glsl */`
  uniform float uSnow, uNight;
  float snHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float snNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(snHash(vec3(i, 1.0)), snHash(vec3(i + vec2(1.0, 0.0), 1.0)), f.x),
               mix(snHash(vec3(i + vec2(0.0, 1.0), 1.0)), snHash(vec3(i + vec2(1.0, 1.0), 1.0)), f.x), f.y);
  }
`;
const settle = (keep, leaf, ice) => /* glsl */`
  if (uSnow > 0.0) {
    ${ice ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.47, 0.54), smoothstep(0.25, 0.8, uSnow));' : ''}
    vec3 snUp = normalize(vec3(dot(normal, viewMatrix[0].xyz), dot(normal, viewMatrix[1].xyz), dot(normal, viewMatrix[2].xyz)));
    vec3 snAt = cameraPosition - vec3(dot(vViewPosition, viewMatrix[0].xyz), dot(vViewPosition, viewMatrix[1].xyz), dot(vViewPosition, viewMatrix[2].xyz));
    float snPix = fwidth(snAt.x) + fwidth(snAt.z);
    float snPatch = snNoise(snAt.xz * 0.35) * 0.6 + snNoise(snAt.xz * 1.9) * 0.4 * clamp(1.0 - snPix * 0.6, 0.0, 1.0) + 0.2 * clamp(snPix * 0.6, 0.0, 1.0);
    ${leaf ? /* glsl */`
    float snHold = smoothstep(-0.35, 0.75, snUp.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1))) * vec3(1.02, 0.93, 0.8), 0.72 * uSnow);
    snHold *= 0.82;` : /* glsl */`
    float snHold = smoothstep(0.3, 0.72, snUp.y);`}
    snHold *= ${keep || '1.0'};
    float snAmount = snHold * smoothstep(snPatch - 0.12, snPatch + 0.22, uSnow * 1.25);
    float snSpark = step(0.992, snHash(floor(snAt * 38.0))) * clamp(1.0 - snPix * 22.0, 0.0, 1.0);
    // what lies under it still shows a little: ploughed land, meadows and streets stay apart from above
    vec3 snWhite = vec3(0.8, 0.85, 0.92) * (0.72 + 0.62 * sqrt(clamp(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)), 0.0, 0.3))) * (0.96 + 0.07 * snNoise(snAt.xz * 0.8)) + 0.4 * snSpark;
    diffuseColor.rgb = mix(diffuseColor.rgb, snWhite, snAmount);
  }
`;
const WINDOWS = /* glsl */`
  if (uNight > 0.0) {
    totalEmissiveRadiance += uNight * step(0.01, vLit) * mix(vec3(1.0, 0.62, 0.24), vec3(1.0, 0.8, 0.5), vLit) * (0.35 + 0.9 * dot(diffuseColor.rgb, vec3(0.33)));
  }
`;

// Which panes are lit in the evening: whole floors of a building, never a part of a window. Upper floors always, ground
// floors and small houses in about two cases of three. aLit: 0 dark, else the warmth of the lamp.
export function lightWindows(root, data) {
  const homes = [...data.buildings.map(([x, z, L, W, a]) => [x, z, L, W, a]), ...data.big.flatMap((e) => e.parts.map((p) => [p.x, p.z, p.L, p.W, p.ang]))];
  const cells = new Map(), C = 40, key = (i, j) => i * 4096 + j;
  homes.forEach((h, n) => {
    const r = Math.hypot(h[2], h[3]) / 2 + 2;
    for (let i = Math.floor((h[0] - r) / C); i <= (h[0] + r) / C; i++) for (let j = Math.floor((h[1] - r) / C); j <= (h[1] + r) / C; j++) {
      const k = key(i, j);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(n);
    }
  });
  const home = (x, z) => { // the building whose wall the pane is in
    let best = -1, near = 2.5;
    for (const n of cells.get(key(Math.floor(x / C), Math.floor(z / C))) || []) {
      const [hx, hz, L, W, a] = homes[n], c = Math.cos(a), s = Math.sin(a);
      const d = Math.abs(Math.max(Math.abs((x - hx) * c + (z - hz) * s) - L / 2, Math.abs((z - hz) * c - (x - hx) * s) - W / 2));
      if (d < near) { near = d; best = n; }
    }
    return best;
  };
  const chance = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  root.traverse((o) => {
    if (!o.isMesh || !o.material.userData?.glow) return;
    const p = o.geometry.attributes.position, lit = new Float32Array(p.count), entry = relief.find((r) => r.geo === o.geometry);
    for (let i = 0; i < p.count; i += 3) {
      const mid = (get) => (get(i) + get(i + 1) + get(i + 2)) / 3;
      const n = home(mid((k) => p.getX(k)), mid((k) => p.getZ(k))), above = mid((k) => p.getY(k)) - (entry ? entry.ground[i] : 0);
      lit.fill(above > 4.0 || chance(n) < 0.68 ? 0.05 + 0.95 * chance(n + 0.5) : 0, i, i + 3);
    }
    o.geometry.setAttribute('aLit', new THREE.BufferAttribute(lit, 1));
  });
}

const done = new WeakSet();
// Call once everything is built. Sprites, lines and unlit things are left alone.
export function winterise(root) {
  root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (done.has(m) || !(m.isMeshLambertMaterial || m.isMeshPhongMaterial)) continue;
      done.add(m);
      const own = m.onBeforeCompile, { snow = '', leaf = false, ice = false, glow = false, dry = false } = m.userData;
      const key = `${own.toString()}|${snow}|${leaf}|${ice}|${glow}|${dry}`;
      m.onBeforeCompile = (s, r) => {
        own.call(m, s, r);
        s.uniforms.uSnow = WINTER.cover;
        s.uniforms.uNight = WINTER.night;
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>\n${HEAD}${glow ? 'varying float vLit;' : ''}`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${dry ? '' : settle(snow, leaf, ice)}\n${glow ? WINDOWS : ''}`);
        if (glow) {
          s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLit;\nvarying float vLit;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit;');
        }
      };
      m.customProgramCacheKey = () => key;
      m.needsUpdate = true;
    }
  });
}

// Flakes fill a box around the camera and wrap round in it, so a few thousand are enough anywhere on the map.
export function createSnowfall() {
  const n = matchMedia('(pointer: coarse)').matches ? 7000 : 24000, BOX = 64;
  const pos = new Float32Array(n * 3), rnd = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) pos[i] = Math.random() * BOX;
  for (let i = 0; i < n * 2; i++) rnd[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 2));
  const uniforms = { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uSize: { value: 900 }, uAmount: { value: 0 }, uFree: { value: 0.6 }, uLight: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uTime, uSize, uAmount, uFree;
      uniform vec3 uEye;
      attribute vec2 aRnd;
      varying float vA;
      void main() {
        float t = uTime;
        vec3 p = position + vec3(t * 1.1 + sin(t * 0.7 + aRnd.x * 40.0) * 0.7, -t * (1.3 + aRnd.y * 1.1), t * 0.5 + cos(t * 0.6 + aRnd.y * 50.0) * 0.7);
        p = mod(p - uEye, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
        float d = length(p);
        vec4 mv = viewMatrix * vec4(p + uEye, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * (0.034 + 0.045 * aRnd.x) / max(-mv.z, 0.4), 1.2, 26.0);
        vA = smoothstep(${(BOX / 2).toFixed(1)}, 18.0, d) * smoothstep(uFree, uFree + 1.0, d) * step(aRnd.y, uAmount);
      }`,
    fragmentShader: /* glsl */`
      uniform float uLight;
      varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = vA * smoothstep(1.0, 0.35, r) * 0.92;
        if (a < 0.02) discard;
        gl_FragColor = vec4(vec3(0.97, 0.98, 1.0) * uLight, a);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 5;
  points.userData.update = (dt, camera, amount, pixels, free, light) => {
    points.visible = amount > 0.01;
    if (!points.visible) return;
    uniforms.uTime.value = (uniforms.uTime.value + dt) % 7000;
    uniforms.uEye.value.copy(camera.position);
    uniforms.uAmount.value = amount;
    uniforms.uFree.value = free;
    uniforms.uLight.value = light;
    uniforms.uSize.value = pixels / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / 2;
  };
  return points;
}
