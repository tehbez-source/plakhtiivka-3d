// Pictures of the winter mode: node winter.mjs <outDir> <name:hash:hour:falling:cover>...
import puppeteer from 'puppeteer-core';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
const browser = await puppeteer.launch({
  executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync),
  headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
const [out, ...shots] = process.argv.slice(2);
const file = pathToFileURL(process.env.MAP_FILE || fileURLToPath(new URL('../plakhtiivka-3d.html', import.meta.url))).href;
for (const s of shots) {
  const [name, hash, hour, falling, cover] = s.split(':'), page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 950 });
  page.on('console', (m) => { if (!m.text().startsWith('[')) console.log(name, m.text().slice(0, 600)); });
  page.on('pageerror', (e) => console.log(name, 'PAGE ERROR', e.message));
  await page.evaluateOnNewDocument((f, c) => localStorage.setItem('winter', JSON.stringify({ falling: f, lying: c > 0, cover: c })), falling === '1', +cover);
  await page.goto(`${file}#${hash}`, { timeout: 180000 });
  await page.waitForFunction(() => document.getElementById('loading').hidden, { timeout: 180000 });
  await page.$eval('#time', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, hour);
  await new Promise((r) => setTimeout(r, 6000));
  await page.screenshot({ path: `${out}/w_${name}.jpg`, quality: 88 });
  console.log(name, 'ok', 'fps', await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); (function f() { n++; performance.now() - t > 2000 ? r(Math.round(n / 2)) : requestAnimationFrame(f); })(); })));
  await page.close();
}
await browser.close();
