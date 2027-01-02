import * as THREE from 'three';
import { LITE, LEVEL, started, stage, stages } from './device.js';
import { sender } from './lite.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { relief } from './mesher.js';
import { createWorld, setRelief } from './world.js';
import { createTerrain } from './terrain.js';
import { startRoads, roadPaint } from './road-surface.js';
import { createReliefMap } from './reliefmap.js';
import { STRINGS } from './strings.js';
import { createNavigation } from './navigation.js';
import { createBus } from './bus.js';
import { WINTER, winterise, lightWindows, streetLight, createSnowfall } from './snow.js';
import { createHoliday, TREE } from './holiday.js';
import { createSmoke } from './smoke.js';
import { createSky } from './sky.js';
import { createGrass } from './grass.js';

const data = JSON.parse(document.getElementById('scene').textContent);
document.getElementById('scene').remove(); // ten megabytes of text
const sheet = startRoads(data);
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
let quality = Math.min(devicePixelRatio, LITE ? 1.25 : 1.5); // drawn pixels per CSS pixel, adjusted to the speed of the machine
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
sun.shadow.mapSize.setScalar([4096, 2048, 1024][LEVEL]);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(hemi, sun, sun.target);

stage('scene');
const terrain = createTerrain(data);
stage('ground');
const toCard = LITE ? sender(renderer) : null;
// Shaders take the graphics driver many seconds. Each kind of material is handed over as soon as it exists and is
// translated in the background while the rest of the village is built. All lamps must be there before the first one.
const holiday = createHoliday(data, terrain.height);
scene.add(holiday.userData.glow);
const warm = (part) => { winterise(part); renderer.compile(part, camera, scene); renderer.getContext().flush(); };
const skyDome = createSky(), grass = createGrass(data, terrain.height, terrain.tint), snowfall = createSnowfall();
for (const o of [terrain.group, holiday, grass, skyDome, new THREE.Mesh(new THREE.BufferGeometry(), roadPaint())]) warm(o);
// On a phone and in the tests the loading screen stays until everything stands.
let settled = Infinity; // the speed is judged only when everything stands and has reached the graphics card
const waits = LITE || hash === 'test', crops = [];
let built = 0, trees = { visible: true, userData: { update() {} } }, finished = null;
const { world, outline, lamps } = await new Promise((show) => { finished = createWorld(data, terrain, sheet, (part, keep) => {
  part.traverse((o) => { if (o.userData.summer) { crops.push(o); o.visible = WINTER.cover.value < 0.45; } });
  lightWindows(part, data);
  warm(part);
  if (LITE) { toCard(part, keep); relief.length = 0; }
  if (keep) trees = part;
  const share = Math.min(98, Math.round(100 * ++built / (LITE ? 496 : 84)));
  $('loaded').style.width = `${share}%`;
  $('share').textContent = `${share} %`;
}, show); });
if (waits) await finished;
stage('gardens, trees');
world.add(holiday);
scene.add(terrain.group, world);
// plain ground beyond the modelled area, so the edge does not float in the sky
const apron = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#9aa468' }));
apron.position.y = -1.5;
scene.add(apron);
apron.position.y = -8; // below the river bed
const smoke = createSmoke();
scene.add(smoke);
scene.add(skyDome, grass);
scene.add(snowfall);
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
let walking = false; // true in all three and on the bus
let bus = null;
const nav = createNavigation({
  camera, dom: renderer.domElement, ground, data,
  onChange(mode, locked) {
    walking = !!mode || !!bus?.active;
    controls.enabled = !walking;
    document.body.classList.toggle('moving', walking);
    for (const id of ['walk', 'drone', 'free']) $(id).classList.toggle('on', id === mode);
    $('help').textContent = helpText(locked);
    $('hud').hidden = !mode || mode === 'walk';
    $('lifts').hidden = mode === 'walk';
  },
});
const helpText = (locked = document.pointerLockElement === renderer.domElement) => {
  if (bus?.active) return T().helpBus;
  if (!nav.mode) return bus && !$('busPanel').hidden ? T().helpRoute : T().help;
  const touch = matchMedia('(pointer: coarse)').matches;
  return touch ? T().helpTouch : `${T().helpMode[nav.mode]} · ${locked ? T().helpLocked : T().helpUnlocked}`;
};
function startMove(mode) {
  closeBus();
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
  if (bus.active) { leaveBus(); return; }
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
  if (e.code === 'Digit4' && !e.ctrlKey && !e.metaKey && !bus.active) { rideBus(); return; }
  const mode = { Digit1: 'walk', Digit2: 'drone', Digit3: 'free' }[e.code];
  if (mode && mode !== nav.mode && !e.ctrlKey && !e.metaKey) { setReliefMode(false); hideInfo(); startMove(mode); }
});
renderer.domElement.addEventListener('pointerdown', () => { flight = null; });

// ------------------------------------------------------------- the bus
bus = createBus({ scene, camera, ground, data });
let speed = 30;
const isStreet = (s) => (p) => p.street === s;
function openBus() {
  if (nav.mode) stopWalk();
  setReliefMode(false);
  hideInfo();
  $('busPanel').hidden = false;
  $('bus').classList.add('on');
  bus.showLine(true);
  showRoute();
}
function closeBus() {
  if (bus.active) leaveBus();
  $('busPanel').hidden = true;
  $('bus').classList.remove('on');
  bus.showLine(false);
  $('help').textContent = helpText();
}
function setRoute(picks) {
  bus.plan(picks);
  showRoute();
}
function showRoute() {
  const { picks, track } = bus;
  $('streets').replaceChildren(...data.streets.map((s) => {
    const b = document.createElement('button'), n = picks.findIndex(isStreet(s));
    b.textContent = (n < 0 ? '' : `${n + 1}. `) + streetTitle(s);
    b.classList.toggle('on', n >= 0);
    b.onclick = () => setRoute(n < 0 ? [...bus.picks, { street: s }] : bus.picks.filter((p) => p.street !== s));
    return b;
  }));
  const points = picks.filter((p) => p.point).length;
  $('routeInfo').textContent = !picks.length ? T().routeEmpty
    : !track ? (picks.length < 2 ? T().routeMore : T().routeNone)
      : `${(track.length / 1000).toFixed(1).replace('.', lang === 'uk' ? ',' : '.')} ${T().km} · ${T().about} ${Math.max(1, Math.round(track.length / (speed / 3.6 * 0.72) / 60))} ${T().min}${points ? ` · ${T().points}: ${points}` : ''}`;
  $('go').disabled = picks.length > 0 && !track;
  $('go').textContent = bus.active ? T().busStop : T().go;
  for (const b of document.querySelectorAll('[data-kmh]')) b.classList.toggle('on', +b.dataset.kmh === speed);
  for (const b of document.querySelectorAll('[data-view]')) b.classList.toggle('on', b.dataset.view === bus.view);
  $('help').textContent = helpText();
}
function rideBus() {
  if ($('busPanel').hidden) openBus();
  if (!bus.track) { // nothing chosen: the two main streets
    const main = ['Tsentralna St', 'Soniachna St'].map((n) => data.streets.find((s) => s.name.en === n)).filter(Boolean);
    bus.plan(main.map((street) => ({ street })));
  }
  flight = null;
  if (!bus.start()) { showRoute(); return; }
  walking = true;
  controls.enabled = false;
  bus.showLine(false);
  document.body.classList.add('moving', 'riding');
  document.body.classList.remove('menu');
  $('hud').hidden = false;
  showRoute();
}
function leaveBus() {
  const p = bus.group.position;
  bus.stop();
  bus.showLine(true);
  walking = false;
  controls.enabled = true;
  document.body.classList.remove('moving', 'riding');
  $('hud').hidden = $('street').hidden = true;
  camera.fov = 45;
  camera.updateProjectionMatrix();
  controls.target.set(p.x, ground(p.x, p.z), p.z);
  camera.position.y = Math.max(camera.position.y, controls.target.y + 28);
  if (camera.position.distanceTo(controls.target) < 30) camera.position.x += 30;
  showRoute();
}
$('bus').onclick = () => { if ($('busPanel').hidden) openBus(); else closeBus(); document.body.classList.remove('menu'); };
$('go').onclick = (e) => { if (bus.active) leaveBus(); else rideBus(); e.currentTarget.blur(); };
$('undo').onclick = () => setRoute(bus.picks.slice(0, -1));
$('clear').onclick = () => setRoute([]);
$('busClose').onclick = closeBus;
for (const b of document.querySelectorAll('[data-kmh]')) b.onclick = () => { speed = +b.dataset.kmh; bus.setSpeed(speed); showRoute(); b.blur(); };
for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => {
  bus.setView(b.dataset.view);
  if (bus.active) { camera.fov = bus.view === 'cabin' ? 70 : 55; camera.updateProjectionMatrix(); }
  showRoute();
  b.blur();
};
addEventListener('keydown', (e) => { if (e.code === 'KeyV' && bus.active) document.querySelector(`[data-view="${bus.view === 'cabin' ? 'behind' : 'cabin'}"]`).click(); });
{ // turning the view on the ride, and clicks on the map while the route is made
  const el = renderer.domElement;
  let grab = null;
  el.addEventListener('pointerdown', (e) => { grab = { id: e.pointerId, x: e.clientX, y: e.clientY, way: 0 }; });
  addEventListener('pointermove', (e) => {
    if (!grab || grab.id !== e.pointerId) return;
    const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
    grab.way += Math.abs(dx) + Math.abs(dy);
    if (bus.active) bus.turn(-dx, -dy, 0.0045);
    grab.x = e.clientX;
    grab.y = e.clientY;
  });
  addEventListener('pointerup', (e) => {
    const g = grab;
    grab = null;
    if (!g || g.id !== e.pointerId || g.way > 6 || e.target !== el || e.button || $('busPanel').hidden || bus.active || walking) return;
    const r = el.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
    const hit = ray.intersectObject(terrain.group, true)[0];
    if (hit && bus.net.edges.some((k) => !k.dead && bus.net.closest(k.pts, [hit.point.x, hit.point.z]).d < 45)) setRoute([...bus.picks, { point: [hit.point.x, hit.point.z] }]);
  });
  el.addEventListener('wheel', (e) => { if (bus.active) bus.zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12); }, { passive: true });
}

function move(dt) {
  if (bus.active) {
    bus.update(dt);
    const p = bus.group.position, on = streetAt(p.x, p.z, 14), stop = bus.notice();
    $('hud').textContent = [on && streetTitle(on), `${Math.round(bus.speed() * 3.6)} ${T().hud[1]}`,
      stop && `${stop.here ? T().stopHere : T().stopNext}${stop.name ? ` «${stop.name}»` : ''}`].filter(Boolean).join(' · ');
    return;
  }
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

data.marks.unshift({ id: 'xmas', x: TREE.x, z: TREE.z, y: terrain.height(TREE.x, TREE.z), h: TREE.h + 2.5, sure: true, src: '',
  name: { uk: 'Новорічна ялинка', en: 'New Year tree' },
  text: { uk: 'Святкове оздоблення центру. Увечері загоряються вогні: пересуньте повзунок часу.', en: 'Festive decorations of the centre. The lights glow in the evening: move the time slider.' } });
const marks = data.marks.map((m) => {
  const el = document.createElement('button');
  el.className = 'label' + (m.sure ? '' : ' unsure');
  const select = () => {
    setReliefMode(false, false);
    const near = ['elev1', 'elev2', 'farm', 'stadium', 'cemetery'].includes(m.id) ? 420
      : (m.id === 'dam' ? 1100 : (['grave', 'ww1', 'ww2', 'playground', 'shevchenko', 'sign'].includes(m.id) ? 45 : (m.id === 'field' ? 90 : (m.id === 'xmas' ? 48 : 130))));
    const azimuth = m.id === 'dk' || m.id === 'shevchenko' ? -1.45 : (['grave', 'ww2', 'ww1', 'sign'].includes(m.id) ? -0.3 : (m.id === 'church' ? -0.9 : (m.id === 'xmas' ? 0.55 : -0.5)));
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
  { const h = +$('time').value; $('dayNight').textContent = h > 18.5 || h < 6.5 ? T().toDay : T().toNight; }
  for (const m of marks) m.el.textContent = m.item.textContent = m.name[lang] + (m.sure ? '' : ' ?');
  for (const b of document.querySelectorAll('[data-lang]')) b.classList.toggle('on', b.dataset.lang === lang);
  for (const p of roadLabels) p.el.textContent = streetTitle(p.s);
  $('help').textContent = helpText();
  for (const p of spots) p.el.textContent = `${T().spots[p.key]} · ${metres(p.y)} ${T().m}`;
  $('low').textContent = `${metres(reliefMap.low)} ${T().m}`;
  $('high').textContent = `${metres(reliefMap.high)} ${T().m}`;
  if (current) info.innerHTML = current();
  if (bus && !$('busPanel').hidden) showRoute();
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
    let visible = showLabels && !reliefMode && v.z < 1 && x > 0 && x < w && y > 0 && y < h && d < (nav.mode === 'walk' || bus.active ? 450 : 16000) && (m.id !== 'xmas' || holiday.visible);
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
    let visible = showLabels && !reliefMode && d < (nav.mode === 'walk' || bus.active ? 260 : 3200);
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
  if (!hit || walking || !$('busPanel').hidden) return;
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
const DAY = new THREE.Color(), NIGHT_SNOW = new THREE.Color('#2a3140'), DUSK = new THREE.Color('#ff9a4d'), sky = new THREE.Color();
let dusk = 0, clouds = 0; // clouds: 0 clear .. 1 snowing hard
function setSun(hour) {
  const S = THREE.MathUtils.smoothstep, t = THREE.MathUtils.clamp((hour - 6) / 14, 0.015, 0.985); // 6:00 .. 20:00
  const az = Math.PI * (0.05 + 0.9 * t), el = Math.max(0.12, Math.sin(Math.PI * t) * 1.0);
  // one lamp in the sky serves for both: the sun goes out before the moon comes up in its place
  const day = Math.min(S(hour, 6.2, 7.6), 1 - S(hour, 18.3, 19.5)), moon = Math.max(S(hour, 19.5, 20.8), 1 - S(hour, 4.9, 6.2));
  if (day > 0) sun.userData.dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el) * 0.9).normalize();
  else sun.userData.dir = new THREE.Vector3(-0.42, 0.78, 0.46).normalize();
  const warm = 1 - Math.min(1, Math.sin(el) * 1.5);
  const night = Math.max(S(hour, 18.6, 20.6), 1 - S(hour, 5.3, 7.3));
  WINTER.night.value = Math.max(S(hour, 18, 19.8), 1 - S(hour, 6, 7.4));
  dusk = warm * (1 - night);
  if (day > 0) sun.color.set('#fff3dc').lerp(DUSK, warm * (1 - clouds)); else sun.color.set('#8fa9d8');
  sun.intensity = 2.1 * (1 - 0.62 * clouds) * day + (0.55 + 0.25 * WINTER.cover.value) * (1 - 0.4 * clouds) * moon;
  hemi.color.set('#dfeeff').lerp(DAY.set('#42587f'), night);
  hemi.groundColor.set('#7c6a4e').lerp(DAY.set('#a9b0ba'), WINTER.cover.value * 0.8).lerp(DAY.set('#1d2536'), night);
  hemi.intensity = (1.55 + 0.25 * clouds) * (1 - night) + (1.1 + 0.5 * WINTER.cover.value) * night;
  sky.set('#bcd6ea').lerp(DAY.set('#f0b98c'), warm).lerp(DAY.set('#c3cbd3'), clouds * 0.9).lerp(DAY.set('#39445f').lerp(NIGHT_SNOW, clouds), night);
  scene.background.copy(sky);
  scene.fog.color.copy(sky);
  $('dayNight').textContent = hour > 18.5 || hour < 6.5 ? T().toDay : T().toNight;
  $('clock').textContent = `${Math.floor(hour) % 24}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`;
}
$('time').addEventListener('input', (e) => { glide = null; setSun(+e.target.value); });
// the button lets the evening fall or the morning come, always forwards through the hours
let glide = null;
$('dayNight').onclick = (e) => {
  const from = +$('time').value, dark = from > 18.5 || from < 6.5, to = dark ? 10 : 21;
  glide = { t: 0, from, way: (to - from + 24) % 24 };
  e.currentTarget.blur();
};
function runClock(dt) {
  if (!glide) return;
  glide.t = Math.min(1, glide.t + dt / 9);
  const k = glide.t * glide.t * (3 - 2 * glide.t), hour = (glide.from + glide.way * k) % 24;
  $('time').value = hour;
  setSun(hour);
  if (glide.t >= 1) glide = null;
}

// ------------------------------------------------------------- winter: snow falls, lies until it is cleared, and is remembered
const winter = { falling: false, lying: false, cover: 0 };
{
  const day = new Date(), md = (day.getMonth() + 1) * 100 + day.getDate();
  let festive = md >= 1210 || md <= 120, saved = null;
  try { saved = JSON.parse(localStorage.getItem('winter')); } catch { /* storage blocked */ }
  if (saved) { winter.falling = !!saved.falling; winter.lying = !!saved.lying; winter.cover = saved.lying ? THREE.MathUtils.clamp(+saved.cover || 0, 0, 1) : 0; }
  const keep = () => { try { localStorage.setItem('winter', JSON.stringify(winter)); } catch { /* storage blocked */ } };
  const show = () => { $('snowfall').checked = winter.falling; $('snowCover').checked = winter.lying; };
  $('snowfall').onchange = (e) => { winter.falling = e.target.checked; if (winter.falling) winter.lying = true; show(); keep(); };
  $('snowCover').onchange = (e) => { winter.lying = e.target.checked; if (!winter.lying) winter.falling = false; else winter.cover = Math.max(winter.cover, 0.02); show(); keep(); };
  $('festive').onchange = (e) => setFestive(e.target.checked);
  addEventListener('pagehide', keep);
  setFestive(festive);
  show();
}
function setFestive(on) {
  holiday.visible = $('festive').checked = on;
  marks.find((m) => m.id === 'xmas').item.hidden = !on;
}
function updateWinter(dt) {
  const before = winter.cover, sky0 = clouds;
  // while it snows the cover grows to full in about a minute; ticked by hand it is there in a few seconds
  if (winter.lying) winter.cover = Math.min(1, winter.cover + dt * (winter.falling ? 1 / 55 : 1 / 5));
  else winter.cover = Math.max(0, winter.cover - dt / 4);
  clouds = THREE.MathUtils.clamp(clouds + (winter.falling ? dt : -dt) / 4, 0, 1);
  if (before !== winter.cover || sky0 !== clouds || WINTER.cover.value !== winter.cover) {
    WINTER.cover.value = winter.cover;
    setSun(+$('time').value);
    for (const o of crops) o.visible = winter.cover < 0.45; // vegetables and sunflowers do not stand in the snow
  }
}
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
    exaggeration = WINTER.lift.value = k;
    terrain.group.scale.y = k;
    setRelief(k);
    terrain.setMode(reliefMode, k);
    bus.draw();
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
    const h = bus.active ? 3 : nav.altitude();
    focus = bus.active ? bus.group.position.clone() : camera.position.clone().addScaledVector(nav.direction(), Math.min(40 + h, 600));
    focus.y = ground(focus.x, focus.z);
  }
  const reach = walking ? THREE.MathUtils.clamp(100 + (camera.position.y - ground(camera.position.x, camera.position.z)) * 2.2, 110, 2600) : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.75, 120, 2600);
  const s = sun.shadow.camera;
  if (Math.abs(s.right - reach) > reach * 0.05) {
    s.left = -reach; s.right = reach; s.top = reach; s.bottom = -reach;
    s.near = 100; s.far = 9000;
    s.updateProjectionMatrix();
  }
  const texel = (2 * s.right) / sun.shadow.mapSize.x;
  sun.target.position.set(Math.round(focus.x / texel) * texel, focus.y, Math.round(focus.z / texel) * texel);
  sun.position.copy(sun.target.position).addScaledVector(sun.userData.dir, 4000);
}

{
  const xs = data.boundary.map((p) => p[0]), zs = data.boundary.map((p) => p[1]);
  streetLight(lamps.userData.places, { x0: Math.min(...xs) - 60, z0: Math.min(...zs) - 60, x1: Math.max(...xs) + 60, z1: Math.max(...zs) + 60 });
}
winterise(scene);
$('rest').hidden = waits;
for (const b of document.querySelectorAll('[data-relief]')) b.disabled = true; // until everything can be lifted together
finished.then(() => {
  if (hash === 'test') window.__parts = built;
  setTimeout(grass.userData.prepare, 1500);
  trees.visible = $('showTrees').checked;
  $('rest').hidden = true;
  for (const b of document.querySelectorAll('[data-relief]')) b.disabled = false;
  settled = performance.now() + (LITE ? 5000 : 2500);
});
let shadeAge = 0, shadeKey = '';
if (LITE) { // heights ×2 and ×3 need a second copy of everything
  document.querySelector('[data-relief]').parentNode.style.display = 'none';
  relief.length = 0;
  stage('all');
  renderer.shadowMap.autoUpdate = false;
}
// The phone may take the graphics memory back while the page is in the background: then the map starts again.
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  if (!LITE) return;
  e.preventDefault();
  const again = () => { if (!document.hidden) location.reload(); };
  if (document.hidden) document.addEventListener('visibilitychange', again); else setTimeout(again, 1500);
});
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
if (hash === 'bus' || hash === 'cabin') { centre(true); controls.update(); if (hash === 'cabin') bus.setView('cabin'); rideBus(); }
if (hash === 'stars') { // the night sky over the western square, where the picture was taken
  $('time').value = 21; setSun(21);
  nav.start('walk', { x: -644, z: 446, yaw: -2.26, pitch: 0.405 });
  camera.fov = 67.5;
  camera.updateProjectionMatrix();
}
if (['walk', 'drone', 'free'].includes(hash)) { centre(true); controls.update(); startMove(hash); }

// Sharper edges where the machine has time to spare, fewer pixels where it has not.
let slow = 0, fast = 0, ceiling = LITE ? Math.min(devicePixelRatio, 2 - 0.5 * (LEVEL - 1)) : Math.max(2, devicePixelRatio);
function adapt(dt) {
  if (document.hidden || (dt >= 0.1 && !LITE) || performance.now() < settled) return;
  slow = dt > 1 / 42 ? slow + 1 : Math.max(0, slow - 0.5);
  fast = dt < 1 / 57 ? fast + 1 : Math.max(0, fast - 2);
  let next = quality;
  if (slow > 40 && quality > (LITE ? 0.8 : 0.7)) { next = quality - 0.25; ceiling = next; } else if (fast > 150 && quality + 0.25 <= ceiling) next = quality + 0.25;
  if (next === quality) return;
  quality = next;
  slow = fast = 0;
  renderer.setPixelRatio(quality);
}

if (hash === 'test') { // hooks for movecheck.mjs
  window.__cam = () => [...camera.position.toArray(), camera.rotation.y];
  window.__bus = bus;
  window.__look = (x, z, distance, azimuth = 0, polar = 0.02) => { flyTo(x, z, distance, azimuth, polar, true); controls.update(); }; // topdown.mjs
  window.__data = data;
  // memory of the page by part, MB: memcheck.mjs
  window.__bytes = () => {
    const seen = new Set(), out = {}, tex = {}, add = (k, n) => { out[k] = (out[k] || 0) + n / 1e6; };
    const image = (t, k) => { if (!t?.isTexture || seen.has(t)) return; seen.add(t); const i = t.image, n = i?.data ? i.data.byteLength : (i?.width || 0) * (i?.height || 0) * 4 * (t.generateMipmaps ? 1.33 : 1); tex[`${k} ${i?.width}x${i?.height}`] = (tex[`${k} ${i?.width}x${i?.height}`] || 0) + n / 1e6; };
    const walk = (o, name) => {
      const take = (a) => { const b = (a?.data || a)?.array?.buffer; if (b && !seen.has(b)) { seen.add(b); add(name, b.byteLength); } };
      if (o.geometry) { for (const a of Object.values(o.geometry.attributes)) take(a); take(o.geometry.index); }
      take(o.instanceMatrix); take(o.instanceColor);
      for (const m of [].concat(o.material || [])) for (const [k, v] of Object.entries(m)) image(v, k);
      for (const c of o.children) walk(c, name);
    };
    scene.children.forEach((c, i) => { if (c === world) world.children.forEach((w, j) => walk(w, `world ${j} ${w.type}`)); else walk(c, `scene ${i} ${c.type}`); });
    return { stages, out, tex, info: { ...renderer.info.memory, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }, size: [renderer.domElement.width, renderer.domElement.height], shadow: sun.shadow.mapSize.x };
  };
  window.__scene = scene;
  window.__lens = (v) => { camera.fov = v; camera.updateProjectionMatrix(); };
  window.__walk = (at) => { nav.start('walk', at); };
  window.__winter = winter;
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
let loaded = !LITE;
terrain.ready().then(() => { loaded = true; for (const t of data.textures) t.data = ''; });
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
  if (clouds > 0) { // falling snow closes the view, but never hides what one looks at from above
    const seen = walking ? 60 + nav.altitude() * 2 : far;
    scene.fog.near = THREE.MathUtils.lerp(scene.fog.near, seen * 0.7, clouds);
    scene.fog.far = THREE.MathUtils.lerp(scene.fog.far, Math.max(seen * 5, 900) + 400, clouds);
  }
  runClock(dt);
  updateWinter(dt);
  // stoves are lit when it is winter on the map
  smoke.userData.update(dt, reliefMode ? 0 : Math.max(clouds, Math.min(1, winter.cover * 3)), WINTER.night.value, dusk, exaggeration, scene.fog);
  skyDome.userData.update(dt, camera, scene.fog.color, sun, WINTER.night.value, dusk, clouds, +$('time').value, renderer.domElement.height);
  grass.userData.update(dt, camera, exaggeration, reliefMode ? 1 : WINTER.cover.value, camera.position.y - ground(camera.position.x, camera.position.z));
  const pixels = renderer.domElement.height;
  snowfall.userData.update(dt, camera, reliefMode ? 0 : clouds, pixels, bus.active && bus.view === 'cabin' ? 6 : 0.6, 1 - 0.55 * WINTER.night.value);
  if (WINTER.night.value > 0) lamps.userData.update(dt, pixels, camera.fov);
  if (holiday.visible || holiday.userData.glow.intensity) holiday.userData.update(dt, pixels, camera.fov, exaggeration);
  placeSun();
  trees.userData.update(camera, ground, exaggeration);
  adapt(dt); // before drawing: a change of size clears the canvas
  if (LITE) { // shadows are drawn anew only when they change, and then every third picture
    const p = sun.target.position, d = sun.userData.dir, key = [p.x, p.z, sun.shadow.camera.right, d.x, d.y, trees.visible, holiday.visible, bus.active && bus.group.position.x].join();
    if (++shadeAge > 2 && (key !== shadeKey || shadeAge > 200)) { renderer.shadowMap.needsUpdate = true; shadeKey = key; shadeAge = 0; }
  }
  renderer.render(scene, camera);
  placeLabels();
  if (loaded && !$('loading').hidden) { $('loading').hidden = true; setTimeout(started, 6000); }
});
