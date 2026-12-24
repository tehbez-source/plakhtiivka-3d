// Smoke test of the controls: node check.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const browser = await puppeteer.launch({
  executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync),
  headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
});
const out = process.argv[2];
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.setViewport({ width: 1600, height: 950 });
await page.goto(pathToFileURL(process.env.MAP_FILE || fileURLToPath(new URL('../plakhtiivka-3d.html', import.meta.url))).href);
await page.waitForFunction(() => document.getElementById('loading').hidden, { timeout: 120000 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fps = () => page.evaluate(() => new Promise((done) => {
  let n = 0; const t = performance.now();
  const tick = () => { n++; performance.now() - t < 3000 ? requestAnimationFrame(tick) : done(Math.round(n / (performance.now() - t) * 1000)); };
  requestAnimationFrame(tick);
}));
const gpu = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; });
console.log('gpu', gpu);
console.log('fps centre', await fps());
await page.click('[data-relief="3"]');
await page.mouse.click(900, 500, { count: 2 });
await wait(800);
console.log('info', await page.$eval('#info', (e) => e.hidden ? 'hidden' : e.innerText.replace(/\n+/g, ' | ')));
await page.screenshot({ path: `${out}/relief3.jpg`, quality: 85 });
// language switch: the open card and the list must both change
await page.click('#places button');
await wait(300);
for (const l of ['en', 'uk']) {
  await page.click(`[data-lang="${l}"]`);
  console.log(l, await page.$eval('#info b', (e) => e.textContent), '|', await page.$eval('#places button:nth-child(2)', (e) => e.textContent), '|', await page.title());
}
// relief map on and off
await page.click('#reliefMap');
await wait(2500);
console.log('relief legend', await page.$eval('#legend', (e) => e.hidden ? 'hidden' : e.innerText.split(String.fromCharCode(10)).join(' | ')), '| fps', await fps());
await page.screenshot({ path: `${out}/relief_map3.jpg`, quality: 85 });
await page.click('#reliefMap');
console.log('legend after', await page.$eval('#legend', (e) => e.hidden));
await page.click('#overview');
await wait(2500);
console.log('fps overview', await fps());
await page.screenshot({ path: `${out}/overview3.jpg`, quality: 85 });
await page.click('#walk');
await page.keyboard.down('KeyW'); await wait(1500); await page.keyboard.up('KeyW');
await page.screenshot({ path: `${out}/walk3.jpg`, quality: 85 });
await page.setViewport({ width: 390, height: 800 });
await page.click('#menu').catch((e) => errors.push('menu ' + e.message));
await wait(800);
await page.screenshot({ path: `${out}/phone.jpg`, quality: 85 });
console.log('errors', errors);
await browser.close();
