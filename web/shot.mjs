// Headless screenshots for checking the map: node shot.mjs <outDir> <view>...
// view: a place id, overview, walk, or cam_<lat>_<lon>_<distance>_<azimuth>_<polar>
// MAP_FILE=<html> opens another build than ../plakhtiivka-3d.html
import puppeteer from 'puppeteer-core';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const browser = await puppeteer.launch({
  executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync),
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--use-angle=d3d11'],
});
const [outDir, ...views] = process.argv.slice(2);
const file = pathToFileURL(process.env.MAP_FILE || fileURLToPath(new URL('../plakhtiivka-3d.html', import.meta.url))).href;
for (const view of views) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 950 });
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) console.log(view, 'console', m.text().slice(0, 300)); });
  page.on('pageerror', (e) => console.log(view, 'PAGE ERROR', e.message));
  const t = Date.now();
  await page.goto(`${file}#${view}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => document.getElementById('loading').hidden, { timeout: 120000 });
  await new Promise((r) => setTimeout(r, 3500));
  await page.screenshot({ path: `${outDir}/${view}.jpg`, quality: 85 });
  console.log(view, 'ok', Date.now() - t, 'ms');
  await page.close();
}
await browser.close();
