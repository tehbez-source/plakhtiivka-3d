// Test of the bus: node buscheck.mjs <outDir>. The network, the panel, a ride at both speeds, both views.
import puppeteer from 'puppeteer-core';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const browser = await puppeteer.launch({
  executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync),
  headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
const page = await browser.newPage(), errors = [], out = process.argv[2];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.setViewport({ width: 1600, height: 950 });
await page.goto(`${pathToFileURL(process.env.MAP_FILE || fileURLToPath(new URL('../plakhtiivka-3d.html', import.meta.url))).href}#test`, { timeout: 180000 });
await page.waitForFunction(() => document.getElementById('loading').hidden, { timeout: 120000 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => page.screenshot({ path: `${out}/bus_${n}.jpg`, quality: 88 });
const hud = () => page.$eval('#hud', (e) => e.textContent);

console.log('network', await page.evaluate(() => {
  const { nodes, edges } = window.__bus.net, seen = new Set(), sizes = [];
  nodes.forEach((_, i) => {
    if (seen.has(i)) return;
    const open = [i], mine = new Set();
    seen.add(i);
    while (open.length) for (const e of nodes[open.pop()].edges) {
      mine.add(e);
      for (const v of [edges[e].a, edges[e].b]) if (!seen.has(v)) { seen.add(v); open.push(v); }
    }
    sizes.push([...mine].reduce((s, e) => s + edges[e].len / 1000, 0));
  });
  return `nodes ${nodes.length}, edges ${edges.length}, connected parts, km: ${sizes.sort((a, b) => b - a).slice(0, 6).map((v) => v.toFixed(1))}`;
}));

// every pair of named streets must be reachable, and the bus must keep to the road
console.log('all pairs', await page.evaluate(() => {
  const s = window.__data.streets, bad = [];
  let n = 0, off = 0, all = 0, wide = 0;
  for (const a of s) for (const b of s) {
    if (a === b) continue;
    n++;
    if (!window.__bus.plan([{ street: a }, { street: b }])) { bad.push(`${a.name.en} - ${b.name.en}`); continue; }
    const t = window.__bus.track;
    for (let d = 0; d < t.length; d += 5) {
      const p = t.at(d);
      let best = 99;
      for (const e of window.__bus.net.edges) if (!e.dead) { const c = window.__bus.net.closest(e.pts, p); best = Math.min(best, c.d - e.pts[c.i][2] / 2); }
      all++;
      if (best > 0) off++;
      if (best > 1.5) wide++;
    }
  }
  return `${n} routes, impossible: ${bad.join('; ') || 'none'}; middle of the bus off the road ${(100 * off / all).toFixed(2)} % of the way, by over 1.5 m ${(100 * wide / all).toFixed(2)} %`;
}));

await page.evaluate(() => window.__bus.plan([]));
await page.click('#bus');
await wait(300);
for (const k of [0, 2, 3]) { await (await page.$$('#streets button'))[k].click(); await wait(150); }
console.log('panel', await page.$$eval('#streets button', (b) => b.map((e) => e.textContent).join(' | ')), '||', await page.$eval('#routeInfo', (e) => e.textContent));
await wait(400);
await shot('plan');
// points added by clicks on the map
const before = await page.evaluate(() => window.__bus.picks.length);
for (const [x, y] of [[800, 520], [900, 600], [700, 450], [1000, 500]]) { await page.mouse.click(x, y); await wait(150); }
console.log('points added by 4 clicks on the map', await page.evaluate(() => window.__bus.picks.length) - before);

await page.click('#clear');
await page.click('#go');
await wait(16000);
await shot('behind');
console.log('30 km/h |', await hud());
await page.click('[data-kmh="50"]');
await page.click('[data-view="cabin"]');
let max = 0;
const notices = new Set();
for (let i = 0; i < 60; i++) {
  await wait(500);
  max = Math.max(max, await page.evaluate(() => window.__bus.speed() * 3.6));
  notices.add((await hud()).split(' · ').slice(2).join());
  if (i === 24) await shot('cabin');
}
console.log('50 km/h | top speed', max.toFixed(1), '| notices', [...notices].filter(Boolean));
await page.mouse.move(800, 400);
await page.mouse.down();
await page.mouse.move(500, 400, { steps: 8 });
await page.mouse.up();
await wait(400);
await shot('cabin_side');
await page.keyboard.press('KeyV');
await wait(1500);
await page.evaluate(() => window.__bus.turn(-1150, 60));
await wait(1200);
await shot('front');
// the stops: put the bus shortly before each of them and let it run
console.log('stops', await page.evaluate(() => {
  const s = window.__data.streets.find((q) => q.name.en === 'Tsentralna St'), b = window.__bus, seen = new Map();
  b.plan([{ street: s }]);
  b.start();
  for (let t = 0; t < 1500; t += 0.05) {
    b.update(0.05);
    const n = b.notice();
    if (n?.here) seen.set(n.name, (seen.get(n.name) || 0) + 0.05);
  }
  return [...seen].map(([k, v]) => `${k} ${v.toFixed(0)} s`).join(', ');
}));
await page.keyboard.press('Escape');
await wait(500);
console.log('left the bus', await page.evaluate(() => !document.body.classList.contains('riding')), 'errors', errors);
await browser.close();
