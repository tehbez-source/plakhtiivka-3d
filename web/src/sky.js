// The sky: lighter towards the horizon, where it takes the colour of the haze over the fields, drifting clouds, a glow
// round the sun. At night the real stars stand over the village: the colours of the sky and its turn at 21:00 were taken
// from a phone picture of the western square looking south-east, in which 123 of 132 catalogue stars were recognised.
import * as THREE from 'three';
import { LITE } from './device.js';
import { STARS } from './stars.js';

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
        float clear = uNight * (1.0 - uGrey);
        if (clear > 0.0) {
          // fitted to the picture over the sine of the altitude: grey-blue low down, blue-violet at 20 degrees, navy above
          vec3 k = vec3(0.275, 0.315, 0.38) + up * (vec3(-0.2, 0.11, 1.1) + up * (vec3(1.62, 0.55, -0.72) + up * (vec3(-4.4, -2.86, -3.2) + up * vec3(2.717, 1.928, 2.558))));
          k = mix(uHaze, pow(clamp(k, 0.0, 1.0), vec3(2.2)), smoothstep(0.0, 0.1, up));
          c = mix(c, k + uGlow * (0.05 * pow(s, 30.0) + 0.25 * pow(s, 900.0) + 7.0 * smoothstep(0.99995, 0.99997, s)), clear);
        }
        if (up > 0.012 && clear < 0.99) { // fair-weather clouds on a flat layer, thinning out towards the horizon
          vec2 p = d.xz / (up + 0.09) * 0.85 + uTime * vec2(0.0042, 0.0016);
          float m = cloud(p), cover = mix(0.53, 0.18, uGrey), a = smoothstep(cover, cover + 0.2, m) * smoothstep(0.012, 0.13, up);
          float lit = clamp((m - cloud(p + uSun.xz * 0.16)) * 3.2 + 0.62, 0.0, 1.0);
          vec3 white = mix(mix(vec3(0.62, 0.68, 0.76), vec3(1.0, 0.99, 0.965), lit), mix(vec3(0.55, 0.42, 0.45), vec3(1.0, 0.72, 0.5), lit), uDusk);
          white = mix(white, uHaze * mix(0.86, 1.06, lit), max(uGrey * 0.85, uNight * 0.93));
          c = mix(c, white, a * mix(0.88, 0.7, uNight) * (1.0 - smoothstep(0.1, 0.6, clear))); // a night without snow is cloudless
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (h(gl_FragCoord.xy) - 0.5) / 255.0; // no steps in the dark slopes of colour
      }`,
  }));
  sky.add(createStars(uniforms));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  const DAY = new THREE.Color('#4f8fd0'), DARK = new THREE.Color('#070d1f'), EVENING = new THREE.Color('#5a78ab');
  sky.userData.update = (dt, camera, haze, sun, night, dusk, grey, hour, pixels) => {
    sky.position.copy(camera.position);
    uniforms.uTime.value += dt;
    uniforms.uHaze.value.copy(haze);
    uniforms.uTop.value.copy(DAY).lerp(EVENING, dusk).lerp(haze, grey * 0.8).lerp(DARK, night);
    uniforms.uSun.value.copy(sun.userData.dir);
    uniforms.uGlow.value.copy(sun.color).multiplyScalar(night > 0.5 ? 0.35 : 1);
    uniforms.uNight.value = night; uniforms.uDusk.value = dusk; uniforms.uGrey.value = grey;
    sky.children[0].userData.update(hour, pixels, night * (1 - grey));
  };
  return sky;
}

const LAT = 46.0958 * Math.PI / 180, TURN = 1.31 * Math.PI / 180; // TURN: sidereal time at 21:00, as in the picture (early in November)
function createStars({ uTime }) {
  const raw = Uint8Array.from(atob(STARS), (c) => c.charCodeAt(0)), view = new DataView(raw.buffer), n = raw.length / 6;
  const pos = new Float32Array(n * 3), look = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const ra = view.getUint16(i * 6, true) / 65536 * 2 * Math.PI, de = view.getInt16(i * 6 + 2, true) / 32767 * Math.PI / 2;
    pos.set([Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)], i * 3);
    look.set([raw[i * 6 + 4] / 25 - 2, raw[i * 6 + 5] / 100 - 0.4], i * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aLook', new THREE.BufferAttribute(look, 2));
  const uniforms = { uTime, uTurn: { value: new THREE.Matrix3() }, uPx: { value: 1 }, uShown: { value: 0 } };
  const stars = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, // not `transparent`: drawn with the sky, before the land
    vertexShader: /* glsl */`
      uniform mat3 uTurn;
      uniform float uTime, uPx, uShown;
      attribute vec2 aLook;
      varying vec3 vC;
      void main() {
        vec3 d = uTurn * position;
        gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * d * 100.0, 1.0);
        float m = aLook.x + 0.25 * (1.0 / (max(d.y, 0.0) + 0.06) - 0.94); // thicker air lower down
        float peak = 0.15 * exp2(6.0 - m) - (1.0 - uShown) * 4.0; // the brightest come out first
        peak *= smoothstep(0.5, 0.85, uShown) * (1.0 + 0.16 * sin(uTime * (3.0 + fract(position.x * 91.7) * 5.0) + position.y * 400.0) * (1.0 - 0.6 * d.y));
        float size = uPx * (1.9 + 1.3 * clamp(peak, 0.0, 1.0) + 0.8 * clamp(log2(max(peak, 1.0)), 0.0, 4.0)), shown = max(size, 1.5);
        gl_PointSize = shown * 2.0;
        vC = mix(mix(vec3(0.72, 0.83, 1.0), vec3(1.0), smoothstep(-0.2, 0.6, aLook.y)), vec3(1.0, 0.78, 0.55), smoothstep(0.7, 1.9, aLook.y)) * min(peak, 2.2) * min(1.0, size * size / (shown * shown) + 0.15);
        if (d.y < 0.0 || peak < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vC;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r = dot(p, p);
        gl_FragColor = vec4(vC * (exp(-r * 7.0) + 0.06 * max(1.0 - r, 0.0)) * smoothstep(1.0, 0.8, r), 1.0); // added to the picture as light on the screen
      }`,
  }));
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  stars.userData.update = (hour, pixels, shown) => {
    stars.visible = shown > 0.5;
    if (!stars.visible) return;
    const t = TURN + (hour - 21) * 15.041 * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), a = Math.sin(LAT), b = Math.cos(LAT);
    // east, up, south from the equator: x to the meridian, z to the pole
    uniforms.uTurn.value.set(-s, c, 0, c * b, s * b, a, c * a, s * a, -b);
    uniforms.uPx.value = pixels / 800;
    uniforms.uShown.value = shown;
  };
  return stars;
}
