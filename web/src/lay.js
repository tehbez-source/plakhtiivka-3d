// Roads, walks, yards and pitches are painted sheets that lie exactly on the ground. Two surfaces in one place flicker,
// so the sheet has to come out in front of the ground without being lifted: every vertex moves a little towards the eye
// along its line of sight. On the screen it stays where the ground is, only its depth is smaller.
export const RISE = 0.3;   // what the heights of the sheets in the geometry hold above the ground; the shader takes it off
const from = 45, to = 260; // metres from the camera; beyond, the depth buffer needs the whole `lift`

// `lift`: GLSL, how high the geometry of the sheet lies; it also puts overlapping sheets in order. `head`: declarations.
// The text of onBeforeCompile tells programs apart (snow.js): materials with another lift need another function.
export function layFlat(shader, lift = RISE.toFixed(3), head = '') {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${head}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat layLift = ${lift};\ntransformed.y -= layLift;`)
    .replace('#include <project_vertex>', `#include <project_vertex>
      {
        vec3 toEye = cameraPosition - transformed;
        float far = length(toEye), edge = mix(0.035 + 0.07 * layLift, layLift, smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, far));
        // as if the line of sight met a surface higher by \`edge\` (the folds of the ground are under 3 cm); limited, or a road
        // on a far slope would cover what stands before it
        float move = min(edge / max(toEye.y, 0.2), (0.7 + layLift) * (0.02 + 0.6 / max(far, 2.0)));
        gl_Position = projectionMatrix * viewMatrix * vec4(transformed + toEye * min(move, 0.25), 1.0);
      }`);
}
