// Smoke over the chimneys in winter. Houses here are heated with wood and coal; towards evening more stoves are lit.
// Every chimney the houses are built with is noted in CHIMNEYS (house-parts.js); each puff is a soft card that turns to
// the camera, rises, widens and drifts with the same wind as the snow.
import * as THREE from 'three';
import { LITE } from './device.js';

export const CHIMNEYS = []; // [x, y of the mouth, z, ground, strength]
const PUFFS = LITE ? 9 : 15, LIFE = 11, FAR = 1500;

export function createSmoke() {
  const n = CHIMNEYS.length * PUFFS, at = new Float32Array(n * 4), rnd = new Float32Array(n * 4);
  const chance = (k) => { const v = Math.sin(k * 91.17 + 47.3) * 43758.5453; return v - Math.floor(v); };
  CHIMNEYS.forEach(([x, y, z, ground, strength], c) => {
    for (let k = 0; k < PUFFS; k++) {
      const i = (c * PUFFS + k) * 4;
      at.set([x, y, z, ground], i);
      // when the puff leaves the chimney, which stoves burn first, strength, its own shape
      rnd.set([(k + chance(c * 31 + k) * 0.5) / PUFFS + chance(c), chance(c + 0.5), strength * (0.8 + 0.4 * chance(c + 0.7)), chance(c * 17 + k + 0.3)], i);
    }
  });
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
  geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 4));
  geo.instanceCount = n;
  const uniforms = { uTime: { value: 0 }, uBurn: { value: 0 }, uLift: { value: 1 }, uTint: { value: new THREE.Color() }, uAway: { value: new THREE.Color() }, uVeil: { value: new THREE.Vector2(4000, 20000) } };
  const smoke = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uTime, uBurn, uLift;
      attribute vec4 aAt, aRnd;
      varying vec2 vUv;
      varying float vA, vSeed, vDist;
      void main() {
        vec3 foot = vec3(aAt.x, aAt.y + (uLift - 1.0) * aAt.w, aAt.z);
        vDist = distance(foot, cameraPosition);
        float age = fract(uTime / ${LIFE.toFixed(1)} + aRnd.x), burns = smoothstep(aRnd.y - 0.06, aRnd.y + 0.06, uBurn);
        vA = burns * aRnd.z * smoothstep(0.0, 0.07, age) * pow(1.0 - age, 1.15) * smoothstep(${FAR.toFixed(1)}, ${(FAR * 0.5).toFixed(1)}, vDist);
        if (vA < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vSeed = aRnd.w * 17.0 + floor(uTime / ${LIFE.toFixed(1)} + aRnd.x);
        // gusts bend all plumes together, each puff wanders a little on its own
        float gust = 0.8 + 0.35 * sin(uTime * 0.23 + aAt.x * 0.004) + 0.2 * sin(uTime * 0.61 + aAt.z * 0.007), out_ = pow(age, 1.45) * 9.5 * gust;
        vec3 p = foot + vec3(0.9 * out_, 6.4 * pow(age, 0.72), 0.42 * out_);
        p.xz += 0.55 * age * vec2(sin(uTime * 0.7 + vSeed * 2.1), cos(uTime * 0.6 + vSeed * 3.3));
        float size = 0.26 + 2.3 * pow(age, 0.85) * (0.75 + 0.5 * aRnd.w), turn = vSeed * 1.7 + uTime * 0.12 * (aRnd.w - 0.5), c = cos(turn), s = sin(turn);
        vUv = position.xy;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += mat2(c, s, -s, c) * position.xy * size;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTint, uAway;
      uniform vec2 uVeil;
      varying vec2 vUv;
      varying float vA, vSeed, vDist;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        vec2 q = vUv * 1.9 + fract(vSeed) * 31.0 + floor(vSeed) * 1.3;
        float cloud = n(q) * 0.65 + n(q * 2.3) * 0.35;
        float a = vA * 0.9 * smoothstep(1.0, 0.1, r + (cloud - 0.5) * 0.55);
        if (a < 0.004) discard;
        vec3 c = uTint * (0.86 + 0.24 * cloud + 0.06 * vUv.y);
        gl_FragColor = vec4(mix(c, uAway, smoothstep(uVeil.x, uVeil.y, vDist)), a);
        #include <colorspace_fragment>
      }`,
  }));
  smoke.frustumCulled = false;
  smoke.renderOrder = 3;
  smoke.visible = false;
  const DAY = new THREE.Color('#aeb3bb'), NIGHT = new THREE.Color('#66748f'), DUSK = new THREE.Color('#c2a79a');
  // on: 0..1 how much winter there is; night, dusk: 0..1; k: exaggeration of the relief
  smoke.userData.update = (dt, on, night, dusk, k, fog) => {
    smoke.visible = on > 0.01;
    if (!smoke.visible) return;
    uniforms.uTime.value = (uniforms.uTime.value + dt) % (LIFE * 600);
    uniforms.uBurn.value = on * (0.5 + 0.28 * Math.max(night, dusk));
    uniforms.uLift.value = k;
    uniforms.uTint.value.copy(DAY).lerp(DUSK, dusk * 0.6).lerp(NIGHT, night);
    uniforms.uAway.value.copy(fog.color);
    uniforms.uVeil.value.set(fog.near, fog.far);
  };
  return smoke;
}
