// The sky: lighter towards the horizon, where it takes the colour of the haze over the fields, drifting clouds, a glow
// round the sun, and stars at night.
import * as THREE from 'three';
import { LITE } from './device.js';

export function createSky() {
  const uniforms = {
    uHaze: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: new THREE.Color() },
    uNight: { value: 0 }, uDusk: { value: 0 }, uGrey: { value: 0 }, uTime: { value: 0 },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position * 100.0, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 uHaze, uTop, uSun, uGlow;
      uniform float uNight, uDusk, uGrey, uTime;
      float h(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.0); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float cloud(vec2 p) {
        float a = 0.5, s = 0.0;
        for (int i = 0; i < ${LITE ? 4 : 5}; i++) { s += a * n(p); p = p * 2.07 * mat2(0.8, 0.6, -0.6, 0.8) + 11.3; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
        vec3 c = mix(uHaze, uTop, pow(smoothstep(0.0, 0.62, up), 0.6));
        c += uGlow * (0.55 * pow(s, 14.0) * (0.35 + 0.65 * uDusk) + 1.6 * smoothstep(0.99965, 0.99985, s) + 0.35 * pow(s, 220.0)) * (1.0 - uGrey);
        if (uNight > 0.02 && up > 0.0) {
          vec3 q = d * 190.0, cell = floor(q);
          float r = h(cell.xy + cell.z * 17.0);
          c += vec3(0.75, 0.82, 1.0) * step(0.9965, r) * smoothstep(0.42, 0.05, length(fract(q) - 0.5)) * uNight * (1.0 - uGrey) * smoothstep(0.02, 0.2, up) * (0.35 + 0.65 * h(cell.yz));
        }
        if (up > 0.012) { // fair-weather clouds on a flat layer, thinning out towards the horizon
          vec2 p = d.xz / (up + 0.09) * 0.85 + uTime * vec2(0.0042, 0.0016);
          float m = cloud(p), cover = mix(0.53, 0.18, uGrey), a = smoothstep(cover, cover + 0.2, m) * smoothstep(0.012, 0.13, up);
          float lit = clamp((m - cloud(p + uSun.xz * 0.16)) * 3.2 + 0.62, 0.0, 1.0);
          vec3 white = mix(mix(vec3(0.62, 0.68, 0.76), vec3(1.0, 0.99, 0.965), lit), mix(vec3(0.55, 0.42, 0.45), vec3(1.0, 0.72, 0.5), lit), uDusk);
          white = mix(white, uHaze * mix(0.86, 1.06, lit), max(uGrey * 0.85, uNight * 0.93));
          c = mix(c, white, a * mix(0.88, 0.7, uNight));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  const DAY = new THREE.Color('#4f8fd0'), DARK = new THREE.Color('#070d1f'), EVENING = new THREE.Color('#5a78ab');
  sky.userData.update = (dt, camera, haze, sun, night, dusk, grey) => {
    sky.position.copy(camera.position);
    uniforms.uTime.value += dt;
    uniforms.uHaze.value.copy(haze);
    uniforms.uTop.value.copy(DAY).lerp(EVENING, dusk).lerp(haze, grey * 0.8).lerp(DARK, night);
    uniforms.uSun.value.copy(sun.userData.dir);
    uniforms.uGlow.value.copy(sun.color).multiplyScalar(night > 0.5 ? 0.35 : 1);
    uniforms.uNight.value = night; uniforms.uDusk.value = dusk; uniforms.uGrey.value = grey;
  };
  return sky;
}
