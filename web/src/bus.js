// A ride through the village by bus: the route is put together from streets, seen from the cabin or from behind.
import * as THREE from 'three';
import { createBusModel, AXLES, SEAT_EYE } from './bus-model.js';
import { createNetwork, createTrack } from './bus-route.js';

const ROAD = 0.3; // the road sheet lies this high above the ground (road-surface.js)
const DWELL = 4;  // seconds at a stop
const clamp = THREE.MathUtils.clamp;

export function createBus({ scene, camera, ground, data }) {
  const net = createNetwork(data);
  const model = createBusModel();
  const { group } = model;
  group.visible = false;
  group.rotation.order = 'YZX';
  scene.add(group);

  let track = null, picks = [], active = false, view = 'behind', top = 30 / 3.6;
  let d = 0, v = 0, wait = 0, halts = [], called = null, time = 0;
  let yaw = 0, pitch = 0, zoom = 13, bump = 0, heading = 0;
  const swing = new THREE.Vector3();

  // ------------------------------------------------------------------ the route on the map
  const line = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#ff8a00', side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
  line.visible = false;
  line.renderOrder = 2;
  scene.add(line);
  function draw() {
    const pos = [];
    if (track) {
      const n = Math.floor(track.length / 3), W = 1.1;
      let last = null;
      for (let i = 0; i <= n; i++) {
        const a = track.at(i * 3 - 0.7), b = track.at(i * 3 + 0.7), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, nx = -(b[1] - a[1]) / l * W, nz = (b[0] - a[0]) / l * W;
        const e = [[x - nx, z - nz], [x + nx, z + nz]].map(([p, q]) => [p, ground(p, q) + ROAD + 0.35, q]);
        if (last) pos.push(...last[0], ...last[1], ...e[1], ...last[0], ...e[1], ...e[0]);
        last = e;
      }
    }
    line.geometry.dispose();
    line.geometry = new THREE.BufferGeometry();
    line.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  }
  function plan(next) {
    picks = next;
    const pts = picks.length ? net.route(picks) : null;
    track = pts ? createTrack(pts, true) : null;
    // stops of the village that lie on the way
    halts = track ? data.stops.map(([x, z, , , name]) => ({ name, ...track.nearest(x, z) })).filter((h) => h.dist < 14).sort((a, b) => a.d - b.d) : [];
    d = v = wait = 0;
    // a route past the market square starts there, not at the edge of the village
    const square = track && track.nearest(data.centre.objects.uprising.x, data.centre.objects.uprising.z);
    if (square && square.dist < 60) d = square.d;
    called = null;
    draw();
    return track && { length: track.length, stops: halts.length };
  }

  // ------------------------------------------------------------------ driving
  const pose = () => {
    const f = track.at(d + AXLES.front), r = track.at(d + AXLES.rear), far = track.at(d + AXLES.front + 4);
    const dx = f[0] - r[0], dz = f[1] - r[1], l = Math.hypot(dx, dz) || 1, c = dx / l, s = dz / l;
    const h = (x, z) => ground(x, z) + ROAD, w = 0.81;
    const y = [[f, -1], [f, 1], [r, -1], [r, 1]].map(([p, k]) => h(p[0] - s * k * w, p[1] + c * k * w));
    const front = (y[0] + y[1]) / 2, rear = (y[2] + y[3]) / 2, base = AXLES.front - AXLES.rear;
    const k = -AXLES.rear / base; // the origin lies between the axles
    group.position.set(r[0] + dx * k, rear + (front - rear) * k + bump, r[1] + dz * k);
    heading = Math.atan2(-s, c);
    const roll = Math.atan2((y[1] + y[3]) - (y[0] + y[2]), 4 * w);
    group.rotation.set(-roll, heading, Math.atan2(front - rear, base));
    const steer = Math.atan2(c * (far[1] - f[1]) - s * (far[0] - f[0]), c * (far[0] - f[0]) + s * (far[1] - f[1]));
    for (const q of model.wheels) if (q.front) q.holder.rotation.y = -clamp(steer, -0.7, 0.7);
    model.helm.rotation.z = -clamp(steer, -0.7, 0.7) * 5;
  };
  // the next stop ahead: { gap, halt }
  const ahead = () => {
    let best = null;
    for (const halt of halts) {
      if (halt === called) continue;
      const gap = (((halt.d - d) % track.length) + track.length) % track.length;
      if (!best || gap < best.gap) best = { gap, halt };
    }
    return best;
  };

  const eye = new THREE.Vector3(), aim = new THREE.Vector3();
  function look(dt, snap = false) {
    model.pane.opacity = view === 'cabin' ? 0.1 : 0.45;
    if (view === 'cabin') {
      group.updateMatrixWorld();
      camera.position.copy(group.localToWorld(eye.set(...SEAT_EYE)));
      camera.quaternion.copy(group.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw - Math.PI / 2, 0, 'YXZ')));
      return;
    }
    // behind the bus: opposite to the way it faces, turned by the mouse
    const dir = heading + yaw, up = clamp(0.24 - pitch, 0.03, 1.4);
    aim.copy(group.position).y += 1.7;
    eye.set(-Math.cos(dir) * Math.cos(up), Math.sin(up), Math.sin(dir) * Math.cos(up)).multiplyScalar(zoom);
    if (snap) swing.copy(eye); else swing.lerp(eye, 1 - Math.exp(-dt * 5));
    camera.position.copy(aim).add(swing);
    const floor = ground(camera.position.x, camera.position.z) + 0.8;
    if (camera.position.y < floor) camera.position.y = floor;
    camera.lookAt(aim);
  }

  return {
    get active() { return active; },
    get view() { return view; },
    get track() { return track; },
    get picks() { return picks; },
    group, plan, draw, net,
    showLine(on) { line.visible = on; },
    setSpeed(kmh) { top = kmh / 3.6; },
    setView(next) { view = next; yaw = 0; pitch = next === 'cabin' ? -0.04 : 0; if (active) { pose(); look(0, true); } },
    start() {
      if (!track) return false;
      active = true;
      group.visible = true;
      v = 0;
      wait = 1;
      camera.fov = view === 'cabin' ? 70 : 55;
      camera.updateProjectionMatrix();
      pose();
      this.setView(view);
      return true;
    },
    stop() { active = false; group.visible = false; },
    turn(dx, dy, k = 0.0022) { yaw -= dx * k; pitch = clamp(pitch - dy * k, view === 'cabin' ? -1.1 : -1.1, view === 'cabin' ? 1.0 : 0.21); },
    zoom(f) { zoom = clamp(zoom * f, 7, 60); },
    speed: () => v,
    // the name of the stop where the bus stands or which comes within 150 m
    notice() {
      if (!track) return null;
      if (wait > 0 && called) return { name: called.name, here: true };
      const n = ahead();
      return n && n.gap < 150 ? { name: n.halt.name, here: false } : null;
    },
    update(dt) {
      if (!active) return;
      time += dt;
      if (wait > 0) {
        wait -= dt;
        v = 0;
      } else {
        const n = ahead();
        let goal = Math.min(top, track.limit(d + 2));
        if (n && n.gap < 90) {
          goal = Math.min(goal, Math.sqrt(2 * 1.1 * Math.max(0, n.gap - 0.3)));
          if (n.gap < 0.6 || (n.gap < 1.5 && v < 0.25)) { wait = DWELL; called = n.halt; d = n.halt.d; v = 0; }
        }
        // forget a stop once the bus is well past it, so that it halts there on the next round
        if (called && (((d - called.d) % track.length) + track.length) % track.length > 40) called = null;
        if (wait <= 0) v += clamp(goal - v, -2.4 * dt, 1.15 * dt);
        v = Math.max(0, v);
        if (wait <= 0 && v < 0.2 && goal > 0.05) v = Math.min(0.2, goal);
      }
      d = (d + v * dt) % track.length;
      // the springs answer to the unevenness of the road
      bump = 0.012 * Math.sin(d * 1.9) * Math.min(1, v / 6) + 0.007 * Math.sin(d * 4.7 + 1);
      for (const q of model.wheels) q.spin.rotation.z -= v * dt / AXLES.radius;
      pose();
      look(dt);
    },
  };
}
