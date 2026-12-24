// Test of moving about: node movecheck.mjs <outDir>. Keys, and the mouse without a button held down.
import puppeteer from 'puppeteer-core';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const browser = await puppeteer.launch({
  executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync),
  headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.setViewport({ width: 1600, height: 950 });
await page.goto(`${pathToFileURL(process.env.MAP_FILE || fileURLToPath(new URL('../plakhtiivka-3d.html', import.meta.url))).href}#test`);
await page.waitForFunction(() => document.getElementById('loading').hidden, { timeout: 120000 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cam = () => page.evaluate(() => window.__cam().map((v) => +v.toFixed(2)));
for (const mode of ['walk', 'drone', 'free']) {
  if (mode === 'walk') await page.click('#walk'); else await page.keyboard.press(mode === 'drone' ? 'Digit2' : 'Digit3');
  await wait(700);
  await page.mouse.move(800, 400); await wait(100); // back from where the last mode left it, before measuring
  const a = await cam(), locked = await page.evaluate(() => !!document.pointerLockElement);
  for (let i = 1; i <= 20; i++) { await page.mouse.move(800 + i * 12, 400 + i * 2); await wait(16); } // no button pressed
  const b = await cam();
  await page.keyboard.down('KeyW'); await wait(2500); await page.keyboard.up('KeyW');
  const c = await cam();
  await page.keyboard.down('KeyE'); await wait(1500); await page.keyboard.up('KeyE');
  const d = await cam();
  console.log(mode, '| pointer lock', locked, '| turned by mouse, degrees', ((b[3] - a[3]) * 57.3).toFixed(0), '| went, m', Math.hypot(c[0] - b[0], c[2] - b[2]).toFixed(1), '| rose, m', (d[1] - c[1]).toFixed(1), '|', await page.$eval('#hud', (e) => e.hidden ? 'no hud' : e.textContent));
  await page.screenshot({ path: `${process.argv[2]}/move_${mode}.jpg`, quality: 85 });
}
// walls stop a walker: from the middle of the lyceum park straight at the lyceum for ten seconds of running
console.log('wall test', await page.evaluate(() => window.__wall()));
await page.keyboard.press('Escape'); await wait(300); await page.keyboard.press('Escape'); await wait(300);
console.log('back on the map', await page.evaluate(() => !document.body.classList.contains('moving')), 'errors', errors);
await browser.close();
