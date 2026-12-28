// Plan views of the map for comparison with the satellite picture: node topdown.mjs <points.json> <outDir>
// points: [[x, z, metres across, name], ...] in local metres; the pictures are square, north up, without labels and trees.
import puppeteer from 'puppeteer-core';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
const browser = await puppeteer.launch({
  executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync),
  headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
const [list, out, keepTrees] = process.argv.slice(2), page = await browser.newPage(), N = 700;
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await page.setViewport({ width: N, height: N });
await page.goto(`${pathToFileURL(process.env.MAP_FILE || fileURLToPath(new URL('../plakhtiivka-3d.html', import.meta.url))).href}#test`, { timeout: 180000 });
await page.waitForFunction(() => document.getElementById('loading').hidden, { timeout: 180000 });
await page.evaluate((trees) => {
  for (const [id, on] of [['showLabels', false], ['showBoundary', false], ['showTrees', trees], ['festive', false]]) { const e = document.getElementById(id); e.checked = on; e.onchange({ target: e }); }
  document.head.insertAdjacentHTML('beforeend', '<style>body > :not(#view) { display: none !important; }</style>');
}, !!keepTrees);
for (const [x, z, across, name] of JSON.parse(readFileSync(list, 'utf8'))) {
  await page.evaluate((a, b, d) => window.__look(a, b, d), x, z, across / 2 / Math.tan(Math.PI / 8));
  await new Promise((r) => setTimeout(r, 350));
  await page.screenshot({ path: `${out}/${name}.png` });
}
await browser.close();
