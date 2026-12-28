// Small lamps as points: a bright core and, after dusk, a halo. Used for the New Year lights and the street lamps.
import * as THREE from 'three';
import { relief } from './mesher.js';
import { WINTER } from './snow.js';

// bulbs: [x, y, z, ground, colour, size, phase]; phase 0..1 blinks, -1 burns steadily, -2 burns only at night
export function bulbPoints(bulbs) {
  const n = bulbs.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), a = new Float32Array(n * 2), g = new Float32Array(n), c = new THREE.Color();
  bulbs.forEach(([x, y, z, ground, colour, size, phase], i) => {
    pos.set([x, y, z], i * 3);
    c.set(colour);
    col.set([c.r, c.g, c.b], i * 3);
    a.set([size, phase], i * 2);
    g[i] = ground;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aB', new THREE.BufferAttribute(a, 2));
  relief.push({ geo, base: pos.slice(), ground: g });
  const uniforms = { uTime: { value: 0 }, uSize: { value: 900 }, uNight: WINTER.night };
  const lights = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, vertexColors: true, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime, uSize, uNight;
      attribute vec2 aB;
      varying vec3 vC;
      varying float vCore;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        if (aB.y < -1.5) mv.xyz -= normalize(mv.xyz) * 0.35; // in front of the glass it shines through
        gl_Position = projectionMatrix * mv;
        gl_Position.z -= 0.0004 * gl_Position.w;
        float blink = aB.y < 0.0 ? 1.0 : 0.35 + 0.65 * smoothstep(-0.2, 0.5, sin(uTime * 2.4 + aB.y * 6.2832));
        if (aB.y < -1.5) blink *= uNight;
        float px = uSize * 0.075 * aB.x / max(-mv.z, 0.5), halo = mix(1.8, 5.0, uNight);
        float shown = clamp(px * halo, 1.6, 90.0);
        gl_PointSize = shown;
        vCore = clamp(1.0 / halo, 0.0, 1.0);
        vC = color * blink * mix(0.8, 1.35, uNight) * clamp(px * halo / 1.6, 0.12, 1.0);
        if (blink < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vC;
      varying float vCore;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float core = smoothstep(vCore, vCore * 0.45, r), halo = pow(max(1.0 - r, 0.0), 2.6) * 0.55;
        gl_FragColor = vec4(vC * (core * 1.2 + halo) + vec3(core * 0.25), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  lights.renderOrder = 4;
  lights.frustumCulled = false;
  lights.userData.places = bulbs.map(([x, y, z, ground, colour]) => [x, y, z, ground, c.set(colour).b > c.r]);
  lights.userData.update = (dt, pixels, fov) => {
    uniforms.uTime.value += dt;
    uniforms.uSize.value = pixels / Math.tan(THREE.MathUtils.degToRad(fov / 2)) / 2;
  };
  return lights;
}
