import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createWorld, setRelief } from './world.js';
import { createTerrain } from './terrain.js';
import { createReliefMap } from './reliefmap.js';
import { STRINGS } from './strings.js';
import { createNavigation } from './navigation.js';

const data = JSON.parse(document.getElementById('scene').textContent);
const $ = (id) => document.getElementById(id);
const REPORT = 'https://github.com/tehbez-source/plakhtiivka-3d/issues/new';

// #church,en opens a place in a given language
const [hash, hashLang] = location.hash.slice(1).split(',');
let lang = 'uk';
if (hashLang === 'en') lang = 'en';
else if (!hashLang) try { if (localStorage.getItem('lang') === 'en') lang = 'en'; } catch { /* storage blocked */ }
const T = () => STRINGS[lang];

// An ordinary depth buffer: a logarithmic one is written per pixel, which switches off the smoothing of edges wherever
// two surfaces meet (walls and ground, eaves and walls). Precision comes from a near plane that follows the height.
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let quality = Math.min(devicePixelRatio, 1.5); // drawn pixels per CSS pixel, adjusted to the speed of the machine
renderer.setPixelRatio(quality);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('view').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#bcd6ea');
scene.fog = new THREE.Fog('#c6dbea', 4000, 20000);
const camera = new THREE.PerspectiveCamera(45, 1, 1, 40000);

const hemi = new THREE.HemisphereLight('#dfeeff', '#7c6a4e', 1.55);
const sun = new THREE.DirectionalLight('#fff1d6', 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(hemi, sun, sun.target);

const terrain = createTerrain(data);
const { world, outline, trees } = createWorld(data, terrain);
scene.add(terrain.group, world);
// plain ground beyond the modelled area, so the edge does not float in the sky
const apron = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#9aa468' }));
apron.position.y = -1.5;
scene.add(apron);
apron.position.y = -8; // below the river bed
scene.add(outline); // stays visible on the relief map

let exaggeration = 1;
const ground = (x, z) => terrain.height(x, z) * exaggeration;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.5;
controls.minDistance = 15;
controls.maxDistance = 14000;
controls.screenSpacePanning = false;

// ------------------------------------------------------------- camera moves
let flight = null;
function flyTo(x, z, distance, azimuth, polar, instant = false) {
  stopWalk();
  const target = new THREE.Vector3(x, ground(x, z) + 6, z);
  const eye = new THREE.Vector3().setFromSphericalCoords(distance, polar, azimuth).add(target);
  if (instant) {
    controls.target.copy(target);
    camera.position.copy(eye);
    flight = null;
    return;
  }
  flight = { t: 0, from: camera.position.clone(), to: eye, a: controls.target.clone(), b: target };
}
const overview = (instant) => flyTo(100, -500, 10800, -0.3, 0.6, instant);
const centre = (instant) => flyTo(-330, 520, 850, -0.55, 0.95, instant);

// ------------------------------------------------------------- on foot, by drone, free flight
let walking = false; // true in all three
const nav = createNavigation({
  camera, dom: renderer.domElement, ground, data,
  onChange(mode, locked) {
    walking = !!mode;
    controls.enabled = !mode;
    document.body.classList.toggle('moving', walking);
    for (const id of ['walk', 'drone', 'free']) $(id).classList.toggle('on', id === mode);
    $('help').textContent = helpText(locked);
    $('hud').hidden = !mode || mode === 'walk';
    $('lifts').hidden = mode === 'walk';
  },
});
const helpText = (locked = document.pointerLockElement === renderer.domElement) => {
  if (!nav.mode) return T().help;
  const touch = matchMedia('(pointer: coarse)').matches;
  return touch ? T().helpTouch : `${T().helpMode[nav.mode]} · ${locked ? T().helpLocked : T().helpUnlocked}`;
};
function startMove(mode) {
  if (nav.mode === mode) { stopWalk(); return; }
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  let yaw = Math.atan2(-dir.x, -dir.z);
  const from = nav.mode ? camera.position : controls.target;
  let x = from.x, z = from.z;
  flight = null;
  if (mode === 'walk') {
    // step onto the nearest street and look along it
    let best = null;
    for (const r of data.roads) for (let i = 0; i < r.p.length - 1; i++) {
      const d = Math.hypot(r.p[i][0] - x, r.p[i][1] - z) + (r.c === 2 ? 60 : 0);
      if (!best || d < best.d) best = { d, a: r.p[i], b: r.p[i + 1] };
    }
    if (best && best.d < 250) {
      [x, z] = best.a;
      let dx = best.b[0] - best.a[0], dz = best.b[1] - best.a[1];
      if (dx * dir.x + dz * dir.z < 0) { dx = -dx; dz = -dz; }
      yaw = Math.atan2(-dx, -dz);
    }
    nav.start('walk', { x, z, yaw });
    return;
  }
  // a drone takes off nearby and looks a little down; free flight goes on from where the camera is
  const y = camera.position.y, above = y - ground(camera.position.x, camera.position.z);
  if (mode === 'free' || above < 140) nav.start(mode, { x: camera.position.x, z: camera.position.z, y: Math.max(y, ground(camera.position.x, camera.position.z) + 12), yaw, pitch: Math.max(Math.asin(dir.y), -0.7) });
  else nav.start(mode, { x: x + Math.sin(yaw) * 70, z: z + Math.cos(yaw) * 70, y: ground(x, z) + 45, yaw, pitch: -0.45 });
}
function stopWalk() {
  if (!nav.mode) return;
  const dir = nav.direction(), low = nav.altitude() < 20;
  nav.stop();
  camera.fov = 45;
  camera.updateProjectionMatrix();
  const reach = Math.max(60, nav.altitude() * 1.4);
  controls.target.copy(camera.position).addScaledVector(dir, reach);
  controls.target.y = ground(controls.target.x, controls.target.z);
  if (low) camera.position.y += 30;
}

addEventListener('keydown', (e) => {
  if (e.code === 'Escape') stopWalk();
  // the pointer is captured while moving, so the modes also have keys
  const mode = { Digit1: 'walk', Digit2: 'drone', Digit3: 'free' }[e.code];
  if (mode && mode !== nav.mode && !e.ctrlKey && !e.metaKey) { setReliefMode(false); hideInfo(); startMove(mode); }
});
renderer.domElement.addEventListener('pointerdown', () => { flight = null; });

function move(dt) {
  if (nav.mode) {
    nav.update(dt);
    if (nav.mode !== 'walk') {
      const h = nav.heading(), names = T().compass;
      $('hud').textContent = `${T().hud[0]} ${Math.round(nav.altitude())} ${T().m} · ${Math.round(nav.speed() * 3.6)} ${T().hud[1]} · ${names[Math.round(h / 45) % 8]} ${Math.round(h)}°`;
    }
    return;
  }
  const keys = nav.keys;
  const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const side = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  if (!fwd && !side) return;
  flight = null;
  const d = new THREE.Vector3().subVectors(controls.target, camera.position).setY(0).normalize();
  const step = camera.position.distanceTo(controls.target) * 0.8 * dt;
  const delta = new THREE.Vector3(d.x * fwd - d.z * side, 0, d.z * fwd + d.x * side).multiplyScalar(step);
  camera.position.add(delta);
  controls.target.add(delta);
}

// ------------------------------------------------------------- labels and places
const info = $('info');
let current = null; // builds the open info card again when the language changes
function showInfo(render) {
  current = render;
  info.innerHTML = render();
  info.hidden = false;
}
function hideInfo() { current = null; info.hidden = true; }
const geo = (x, z) => [data.origin.lat - z / data.origin.mz, data.origin.lon + x / data.origin.mx];

const marks = data.marks.map((m) => {
  const el = document.createElement('button');
  el.className = 'label' + (m.sure ? '' : ' unsure');
  const select = () => {
    setReliefMode(false, false);
    const near = ['elev1', 'elev2', 'farm', 'stadium', 'cemetery'].includes(m.id) ? 420
      : (m.id === 'dam' ? 1100 : (['grave', 'ww1', 'ww2', 'playground', 'shevchenko', 'sign'].includes(m.id) ? 45 : (m.id === 'field' ? 90 : 130)));
    const azimuth = m.id === 'dk' || m.id === 'shevchenko' ? -1.45 : (['grave', 'ww2', 'ww1', 'sign'].includes(m.id) ? -0.3 : (m.id === 'church' ? -0.9 : -0.5));
    flyTo(m.x, m.z, near, azimuth, 1.15);
    const [lat, lon] = geo(m.x, m.z);
    showInfo(() => `<b>${m.name[lang]}</b><p>${m.text[lang]}</p>${m.sure ? '' : `<p class="warn">${T().unsure}</p>`}
      <p class="dim">${lat.toFixed(5)}, ${lon.toFixed(5)}</p>${m.src ? `<a href="${m.src}" target="_blank" rel="noopener">${T().source}</a>` : ''}`);
    document.body.classList.remove('menu');
  };
  el.addEventListener('click', select);
  $('labels').appendChild(el);
  const item = document.createElement('button');
  item.addEventListener('click', select);
  $('places').appendChild(item);
  return { ...m, el, item, select };
});

// street names: a label every few hundred metres along each named street
const roadLabels = [];
for (const s of data.streets) for (const line of s.lines) {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = at[at.length - 1];
  const n = Math.max(1, Math.round(total / 420));
  for (let k = 0; k < n; k++) {
    const d = total * (k + 0.5) / n;
    const i = Math.max(1, at.findIndex((v) => v >= d));
    const t = (d - at[i - 1]) / (at[i] - at[i - 1] || 1);
    const x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, z = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t;
    const el = document.createElement('div');
    el.className = 'label street' + (s.sure ? '' : ' unsure');
    $('labels').appendChild(el);
    roadLabels.push({ s, x, z, y: terrain.height(x, z), el });
  }
}
const streetTitle = (s) => s.name[lang] + (s.sure ? '' : ' ?');
// the named street within `reach` metres of a point
function streetAt(x, z, reach) {
  let best = null, dist = reach;
  for (const s of data.streets) for (const line of s.lines) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i];
    const dx = bx - ax, dz = bz - az;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
    if (d < dist) { dist = d; best = s; }
  }
  return best;
}

// ------------------------------------------------------------- relief map: bare ground coloured by height
const reliefMap = createReliefMap(data, terrain);
scene.add(reliefMap.group);
let reliefMode = false;
const spots = reliefMap.spots.map((p) => {
  const el = document.createElement('div');
  el.className = 'label spot';
  $('labels').appendChild(el);
  return { ...p, el };
});
const metres = (y) => Math.round(y + data.origin.base);
function setReliefMode(on, fly = true) {
  if (on === reliefMode) return;
  reliefMode = on;
  if (on) { stopWalk(); hideInfo(); }
  terrain.setMode(on, exaggeration);
  world.visible = !on;
  apron.visible = !on;
  reliefMap.group.visible = on;
  $('legend').hidden = !on;
  $('reliefMap').classList.toggle('on', on);
  if (on && fly) flyTo(100, -300, 11000, -0.3, 0.6);
}

function setLang(next) {
  lang = next;
  document.documentElement.lang = lang;
  document.title = T().title;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = T()[e.dataset.t];
  for (const m of marks) m.el.textContent = m.item.textContent = m.name[lang] + (m.sure ? '' : ' ?');
  for (const b of document.querySelectorAll('[data-lang]')) b.classList.toggle('on', b.dataset.lang === lang);
  for (const p of roadLabels) p.el.textContent = streetTitle(p.s);
  $('help').textContent = helpText();
  for (const p of spots) p.el.textContent = `${T().spots[p.key]} · ${metres(p.y)} ${T().m}`;
  $('low').textContent = `${metres(reliefMap.low)} ${T().m}`;
  $('high').textContent = `${metres(reliefMap.high)} ${T().m}`;
  if (current) info.innerHTML = current();
}
for (const b of document.querySelectorAll('[data-lang]')) {
  b.onclick = () => {
    setLang(b.dataset.lang);
    try { localStorage.setItem('lang', lang); } catch { /* storage blocked */ }
  };
}

const v = new THREE.Vector3();
let showLabels = true;
function placeLabels() {
  const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
  const taken = [];
  const main = ['church', 'dk', 'lyceum', 'dam'];
  const order = marks.map((m) => ({ m, d: camera.position.distanceTo(v.set(m.x, m.y * exaggeration + m.h, m.z)) }))
    .sort((a, b) => main.includes(b.m.id) - main.includes(a.m.id) || a.d - b.d);
  for (const { m, d } of order) {
    v.set(m.x, m.y * exaggeration + m.h, m.z).project(camera);
    const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
    let visible = showLabels && !reliefMode && v.z < 1 && x > 0 && x < w && y > 0 && y < h && d < (nav.mode === 'walk' ? 450 : 16000);
    if (visible) {
      const half = m.el.offsetWidth / 2 || 70;
      visible = !taken.some((t) => Math.abs(t.x - x) < t.half + half && Math.abs(t.y - y) < 24);
      if (visible) taken.push({ x, y, half });
    }
    m.el.style.visibility = visible ? 'visible' : 'hidden';
    if (visible) m.el.style.transform = `translate(-50%,-100%) translate(${x}px,${y}px)`;
  }
  // streets come after the places: nearest first, only where they can be told apart
  const near = roadLabels.map((p) => ({ p, d: camera.position.distanceTo(v.set(p.x, p.y * exaggeration + 4, p.z)) }))
    .sort((a, b) => a.d - b.d);
  for (const { p, d } of near) {
    let visible = showLabels && !reliefMode && d < (nav.mode === 'walk' ? 260 : 3200);
    let x = 0, y = 0;
    if (visible) {
      v.set(p.x, p.y * exaggeration + 4, p.z).project(camera);
      x = (v.x + 1) / 2 * w; y = (1 - v.y) / 2 * h;
      visible = v.z < 1 && x > 0 && x < w && y > 0 && y < h;
    }
    if (visible) {
      const half = p.el.offsetWidth / 2 || 55;
      visible = !taken.some((t) => Math.abs(t.x - x) < t.half + half + 6 && Math.abs(t.y - y) < 24);
      if (visible) taken.push({ x, y, half });
    }
    p.el.style.visibility = visible ? 'visible' : 'hidden';
    if (visible) p.el.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px)`;
  }
  // while walking, say which street this is
  const on = nav.mode === 'walk' ? streetAt(camera.position.x, camera.position.z, 14) : null;
  $('street').hidden = !on;
  if (on) $('street').textContent = streetTitle(on);
  const used = [];
  for (const p of spots) {
    v.set(p.x, p.y * exaggeration + 8, p.z).project(camera);
    const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
    let visible = showLabels && reliefMode && v.z < 1 && x > 0 && x < w && y > 0 && y < h;
    if (visible) {
      const half = p.el.offsetWidth / 2 || 70;
      visible = !used.some((t) => Math.abs(t.x - x) < t.half + half && Math.abs(t.y - y) < 24);
      if (visible) used.push({ x, y, half });
    }
    p.el.style.visibility = visible ? 'visible' : 'hidden';
    if (visible) p.el.style.transform = `translate(-50%,-100%) translate(${x}px,${y}px)`;
  }
}

// double click: coordinates of a point, handy for reporting corrections
const ray = new THREE.Raycaster();
renderer.domElement.addEventListener('dblclick', (e) => {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const hit = ray.intersectObject(terrain.group, true)[0];
  if (!hit || walking) return;
  const [lat, lon] = geo(hit.point.x, hit.point.z);
  const text = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  const alt = Math.round(hit.point.y / exaggeration + data.origin.base);
  const on = streetAt(hit.point.x, hit.point.z, 30);
  showInfo(() => `<b>${T().point}</b>${on ? `<p>${streetTitle(on)}</p>` : ''}<p>${text}</p><p class="dim">${T().altitude.replace('%', alt)}</p><button data-copy="${text}">${T().copy}</button>
      <p><a target="_blank" rel="noopener" href="${REPORT}?title=${encodeURIComponent(`${T().reportTitle} ${text}`)}&body=${encodeURIComponent(T().reportBody.replace('%', text))}">${T().report}</a></p>`);
});
info.addEventListener('click', (e) => {
  const text = e.target.dataset.copy;
  if (text) navigator.clipboard?.writeText(text).then(() => { e.target.textContent = T().copied; });
});

// ------------------------------------------------------------- panel
function setSun(hour) {
  const t = (hour - 6) / 14; // 6:00 .. 20:00
  const az = Math.PI * (0.05 + 0.9 * t), el = Math.max(0.12, Math.sin(Math.PI * t) * 1.0);
  sun.userData.dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el) * 0.9).normalize();
  const warm = 1 - Math.min(1, Math.sin(el) * 1.5);
  sun.color.set('#fff3dc').lerp(new THREE.Color('#ff9a4d'), warm);
  scene.background.set('#bcd6ea').lerp(new THREE.Color('#f0b98c'), warm);
  scene.fog.color.copy(scene.background);
  $('clock').textContent = `${Math.floor(hour)}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`;
}
$('time').addEventListener('input', (e) => setSun(+e.target.value));
$('overview').onclick = () => { hideInfo(); overview(); };
$('centre').onclick = () => { hideInfo(); centre(); };
for (const id of ['walk', 'drone', 'free']) $(id).onclick = (e) => { setReliefMode(false); hideInfo(); startMove(id); e.currentTarget.blur(); document.body.classList.remove('menu'); };
$('leave').onclick = stopWalk;
$('reliefMap').onclick = () => { setReliefMode(!reliefMode); document.body.classList.remove('menu'); };
$('menu').onclick = () => document.body.classList.toggle('menu');
for (const b of document.querySelectorAll('[data-relief]')) {
  b.onclick = () => {
    const k = +b.dataset.relief;
    const dy = (k - exaggeration) * terrain.height(controls.target.x, controls.target.z);
    exaggeration = k;
    terrain.group.scale.y = k;
    setRelief(k);
    terrain.setMode(reliefMode, k);
    controls.target.y += dy;
    camera.position.y += dy;
    document.querySelectorAll('[data-relief]').forEach((o) => o.classList.toggle('on', o === b));
  };
}
$('showLabels').onchange = (e) => { showLabels = e.target.checked; };
$('showBoundary').onchange = (e) => { outline.visible = e.target.checked; };
$('showTrees').onchange = (e) => { trees.visible = e.target.checked; };

function resize() {
  const w = $('view').clientWidth, h = $('view').clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

function placeSun() {
  let focus = controls.target;
  if (walking) { // what lies in front of the walker or below the drone
    const h = nav.altitude();
    focus = camera.position.clone().addScaledVector(nav.direction(), Math.min(40 + h, 600));
    focus.y = ground(focus.x, focus.z);
  }
  const reach = walking ? THREE.MathUtils.clamp(100 + nav.altitude() * 2.2, 110, 2600) : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.75, 120, 2600);
  const s = sun.shadow.camera;
  if (Math.abs(s.right - reach) > reach * 0.05) {
    s.left = -reach; s.right = reach; s.top = reach; s.bottom = -reach;
    s.near = 100; s.far = 9000;
    s.updateProjectionMatrix();
  }
  const texel = (2 * s.right) / 4096;
  sun.target.position.set(Math.round(focus.x / texel) * texel, focus.y, Math.round(focus.z / texel) * texel);
  sun.position.copy(sun.target.position).addScaledVector(sun.userData.dir, 4000);
}

setSun(+$('time').value);
setLang(lang);

// #church, #dk ... opens the map at that place; #overview shows everything
const wanted = marks.find((m) => m.id === hash);
if (hash === 'overview') overview(true);
else if (hash === 'relief') { setReliefMode(true); flight.t = 0.999; }
else if (hash.startsWith('cam_')) {
  const [lat, lon, distance, azimuth, polar] = hash.slice(4).split('_').map(Number);
  flyTo((lon - data.origin.lon) * data.origin.mx, (data.origin.lat - lat) * data.origin.mz, distance, azimuth, polar, true);
} else centre(true);
if (wanted) { wanted.select(); flight.t = 0.999; }
if (['walk', 'drone', 'free'].includes(hash)) { centre(true); controls.update(); startMove(hash); }

// Sharper edges where the machine has time to spare, fewer pixels where it has not.
let slow = 0, fast = 0, ceiling = Math.max(2, devicePixelRatio);
function adapt(dt) {
  if (document.hidden || dt >= 0.1) return;
  slow = dt > 1 / 42 ? slow + 1 : Math.max(0, slow - 0.5);
  fast = dt < 1 / 57 ? fast + 1 : Math.max(0, fast - 2);
  let next = quality;
  if (slow > 40 && quality > 0.7) { next = quality - 0.25; ceiling = next; } else if (fast > 150 && quality + 0.25 <= ceiling) next = quality + 0.25;
  if (next === quality) return;
  quality = next;
  slow = fast = 0;
  renderer.setPixelRatio(quality);
}

if (hash === 'test') { // hooks for movecheck.mjs
  window.__cam = () => [...camera.position.toArray(), camera.rotation.y];
  window.__wall = () => {
    const b = data.big.find((e) => e.id === 'lyceum').parts[0];
    nav.start('walk', { x: b.x + 45, z: b.z + 14, yaw: Math.atan2(45, 14) });
    nav.keys.add('KeyW');
    let depth = -99;
    for (let i = 0; i < 1200; i++) {
      nav.update(1 / 60);
      const dx = camera.position.x - b.x, dz = camera.position.z - b.z, c = Math.cos(b.ang), n = Math.sin(b.ang);
      depth = Math.max(depth, Math.min(b.L / 2 - Math.abs(dx * c + dz * n), b.W / 2 - Math.abs(dz * c - dx * n)));
    }
    nav.keys.clear();
    return `deepest inside the building: ${depth.toFixed(2)} m`;
  };
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (flight) {
    flight.t = Math.min(1, flight.t + dt / 1.4);
    const k = flight.t * flight.t * (3 - 2 * flight.t);
    camera.position.lerpVectors(flight.from, flight.to, k);
    controls.target.lerpVectors(flight.a, flight.b, k);
    if (flight.t >= 1) flight = null;
  }
  move(dt);
  if (!walking) {
    controls.update();
    const floor = ground(camera.position.x, camera.position.z) + 3;
    if (camera.position.y < floor) camera.position.y = floor;
  }
  const far = camera.position.distanceTo(controls.target);
  scene.fog.near = walking ? 1500 + nav.altitude() * 6 : Math.max(4000, far * 1.3);
  const near = THREE.MathUtils.clamp((camera.position.y - ground(camera.position.x, camera.position.z)) * 0.12, 0.3, 500);
  if (Math.abs(near / camera.near - 1) > 0.08) { camera.near = near; camera.updateProjectionMatrix(); }
  scene.fog.far = scene.fog.near + 18000;
  placeSun();
  trees.userData.update(camera, ground, exaggeration);
  renderer.render(scene, camera);
  placeLabels();
  adapt(dt);
  $('loading').hidden = true;
});
