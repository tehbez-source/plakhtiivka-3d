// Moving through the village: on foot, with a drone, or flying freely. The map view (OrbitControls) stays in main.js.
// The mouse turns the view without a button held down (pointer lock); on a touch screen there is a stick on the left
// and the rest of the picture turns the view.
import * as THREE from 'three';

const MODES = {
  walk: { fov: 65, speed: 5, fast: 16 },
  drone: { fov: 62, speed: 13, fast: 38 },
  free: { fov: 60, speed: 30, fast: 120 },
};
const EYE = 1.75;
const clamp = THREE.MathUtils.clamp;

// Buildings as turned rectangles on a grid, so that a walker slides along the walls.
function obstacles(data) {
  const cell = 24, grid = new Map();
  const add = (x, z, L, W, ang) => {
    const o = { x, z, l: L / 2 + 0.45, w: W / 2 + 0.45, c: Math.cos(ang), s: Math.sin(ang) }, r = Math.hypot(o.l, o.w);
    for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) {
      for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) {
        const k = i * 8192 + j;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(o);
      }
    }
  };
  for (const [x, z, L, W, ang] of data.buildings) add(x, z, L, W, ang);
  for (const b of data.big) for (const p of b.parts) add(p.x, p.z, p.L, p.W, p.ang);
  add(data.dk.x, data.dk.z, data.dk.L, 24, data.dk.ang);
  const o = data.centre.objects;
  add(o.uprising.x, o.uprising.z, 8, 8, o.uprising.ang);
  add(o.fountain.x, o.fountain.z, 5, 5, 0);
  add(o.sign.x, o.sign.z, 14, 2, o.sign.ang);
  // moves (x, z) out of every wall it has got into
  return (x, z) => {
    for (const q of grid.get(Math.floor(x / cell) * 8192 + Math.floor(z / cell)) || []) {
      const dx = x - q.x, dz = z - q.z, u = dx * q.c + dz * q.s, v = -dx * q.s + dz * q.c;
      const du = q.l - Math.abs(u), dv = q.w - Math.abs(v);
      if (du <= 0 || dv <= 0) continue;
      const nu = du < dv ? Math.sign(u || 1) * q.l : u, nv = du < dv ? v : Math.sign(v || 1) * q.w;
      x = q.x + nu * q.c - nv * q.s;
      z = q.z + nu * q.s + nv * q.c;
    }
    return [x, z];
  };
}

export function createNavigation({ camera, dom, ground, data, onChange }) {
  const keys = new Set(), vel = new THREE.Vector3(), push = obstacles(data);
  const stick = { x: 0, y: 0, up: 0 };
  let mode = null, yaw = 0, pitch = 0, roll = 0, bob = 0, pace = 1, locked = false;

  const turn = (dx, dy, k = 0.0022) => {
    yaw -= dx * k;
    pitch = clamp(pitch - dy * k, -1.5, 1.5);
  };
  const lock = () => {
    // only with a mouse: on a touch screen a captured pointer would block the stick
    if (!matchMedia('(any-pointer: fine)').matches || matchMedia('(pointer: coarse)').matches) return;
    // not available in every browser: then dragging still turns the view
    try { dom.requestPointerLock?.()?.catch?.(() => {}); } catch { /* refused */ }
  };

  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    keys.add(e.code);
    if (e.code.startsWith('Arrow') || (mode && e.code === 'Space')) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === dom;
    onChange(mode, locked);
  });
  document.addEventListener('mousemove', (e) => {
    // a jump of the pointer that some browsers report right after locking is not a movement of the hand
    if (mode && locked && Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) turn(e.movementX, e.movementY);
  });
  dom.addEventListener('wheel', (e) => {
    if (mode) pace = clamp(pace * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 0.25, 6);
  }, { passive: true });
  // without a lock (touch, or a browser that refuses it) the view is dragged
  let drag = null;
  dom.addEventListener('pointerdown', (e) => {
    if (!mode) return;
    if (e.pointerType === 'mouse' && !locked) lock();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', (e) => {
    if (!mode || locked || !drag || drag.id !== e.pointerId) return;
    turn(drag.x - e.clientX, drag.y - e.clientY, 0.0045);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  addEventListener('pointerup', (e) => { if (drag?.id === e.pointerId) drag = null; });

  // on-screen stick and height buttons
  const pad = document.getElementById('stick'), knob = pad.firstElementChild;
  const hold = (e) => {
    const r = pad.getBoundingClientRect(), k = r.width / 2;
    let x = (e.clientX - r.left - k) / k, y = (e.clientY - r.top - k) / k;
    const l = Math.max(1, Math.hypot(x, y));
    stick.x = x / l;
    stick.y = y / l;
    knob.style.transform = `translate(${stick.x * k * 0.6}px, ${stick.y * k * 0.6}px)`;
  };
  const release = () => { stick.x = stick.y = 0; knob.style.transform = ''; };
  pad.addEventListener('pointerdown', (e) => { try { pad.setPointerCapture(e.pointerId); } catch { /* the finger is followed over the stick only */ } hold(e); e.stopPropagation(); });
  pad.addEventListener('pointermove', (e) => { if (stick.x || stick.y || pad.hasPointerCapture(e.pointerId)) hold(e); });
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);
  for (const b of document.querySelectorAll('[data-lift]')) {
    b.addEventListener('pointerdown', () => { stick.up = +b.dataset.lift; });
    for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, () => { stick.up = 0; });
  }

  const nav = {
    get mode() { return mode; },
    keys,
    // place: { x, z, y?, yaw, pitch? }
    start(next, place) {
      mode = next;
      yaw = place.yaw;
      pitch = place.pitch ?? 0.02;
      vel.set(0, 0, 0);
      roll = bob = 0;
      pace = 1;
      camera.position.set(place.x, place.y ?? ground(place.x, place.z) + EYE, place.z);
      camera.fov = MODES[mode].fov;
      camera.updateProjectionMatrix();
      lock();
      onChange(mode, locked);
    },
    stop() {
      mode = null;
      camera.rotation.z = 0;
      if (locked) document.exitPointerLock();
      onChange(null, false);
    },
    direction: () => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)),
    heading: () => (((-yaw * 180 / Math.PI) % 360) + 360) % 360,
    altitude: () => camera.position.y - ground(camera.position.x, camera.position.z),
    speed: () => vel.length(),
    update(dt) {
      if (!mode) return;
      const on = (...k) => k.some((c) => keys.has(c));
      const fwd = clamp((on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) - stick.y, -1, 1);
      const side = clamp((on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + stick.x, -1, 1);
      const up = clamp((on('KeyE', 'Space', 'PageUp') ? 1 : 0) - (on('KeyQ', 'KeyC', 'PageDown') ? 1 : 0) + stick.up, -1, 1);
      const cfg = MODES[mode], top = (on('ShiftLeft', 'ShiftRight') ? cfg.fast : cfg.speed) * pace;
      const level = mode === 'free' ? Math.cos(pitch) : 1;
      const want = new THREE.Vector3(
        (-Math.sin(yaw) * fwd * level + Math.cos(yaw) * side) * top,
        (mode === 'walk' ? 0 : up * 0.6 + (mode === 'free' ? Math.sin(pitch) * fwd : 0)) * top,
        (-Math.cos(yaw) * fwd * level - Math.sin(yaw) * side) * top,
      );
      // a walker stops at once, a drone gathers way and glides
      vel.lerp(want, 1 - Math.exp(-dt * (mode === 'walk' ? 12 : mode === 'drone' ? 1.9 : 6)));
      if (!fwd && !side && !up && vel.length() < 0.02) vel.set(0, 0, 0);
      const p = camera.position;
      let x = p.x + vel.x * dt, z = p.z + vel.z * dt;
      const t = data.terrain;
      x = clamp(x, t.x0 + 5, t.x0 + (t.nx - 1) * t.step - 5);
      z = clamp(z, t.z0 + 5, t.z0 + (t.nz - 1) * t.step - 5);
      if (mode === 'walk') {
        [x, z] = push(x, z);
        const pace_ = Math.hypot(vel.x, vel.z);
        bob += pace_ * dt * 1.9;
        // feet follow the ground softly, so small breaks of slope do not jolt the view
        const y = ground(x, z) + EYE + Math.sin(bob) * 0.028 * Math.min(1, pace_ / 3);
        p.set(x, Math.abs(y - p.y) > 3 ? y : p.y + (y - p.y) * (1 - Math.exp(-dt * 14)), z);
      } else {
        const floor = ground(x, z) + (mode === 'drone' ? 1.6 : 0.6);
        p.set(x, clamp(p.y + vel.y * dt, floor, floor + 3500), z);
        if (p.y === floor && vel.y < 0) vel.y = 0;
      }
      const bank = mode === 'drone' ? clamp(-(vel.x * Math.cos(yaw) - vel.z * Math.sin(yaw)) / 38, -0.22, 0.22) : 0;
      const nose = mode === 'drone' ? clamp((vel.x * Math.sin(yaw) + vel.z * Math.cos(yaw)) / 38 * 0.12, -0.1, 0.1) : 0;
      roll += (bank - roll) * (1 - Math.exp(-dt * 4));
      camera.rotation.set(clamp(pitch + nose, -1.55, 1.55), yaw, roll, 'YXZ');
    },
  };
  return nav;
}
