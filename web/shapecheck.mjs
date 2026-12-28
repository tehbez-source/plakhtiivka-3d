// No triangle may stretch across the village: node shapecheck.mjs [html]. Looks at everything handed to the graphics card,
// A few long ones are right: indexed ground and wires, which this reads as triangles. On a phone (?lite) and on a computer (?full). Run it before every publication: a lost corner shows only in one of the two.
import puppeteer from 'puppeteer-core';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
const file = pathToFileURL(process.argv[2] || fileURLToPath(new URL('../plakhtiivka-3d.html', import.meta.url))).href;
let failed = false;
for (const mode of ['lite', 'full']) {
  const browser = await puppeteer.launch({ executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync), headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => { failed = true; console.log('PAGE ERROR', e.message); });
  await page.evaluateOnNewDocument(() => {
    const send = WebGL2RenderingContext.prototype.bufferData;
    window.__long = []; window.__buffers = 0;
    WebGL2RenderingContext.prototype.bufferData = function (target, a, ...rest) {
      if (target === this.ARRAY_BUFFER && a instanceof Float32Array && a.length % 9 === 0 && a.length > 90) {
        window.__buffers++;
        let worst = 0, at = 0;
        for (let i = 0; i < a.length; i += 9) for (let j = 0; j < 3; j++) { const u = i + j * 3, v = i + ((j + 1) % 3) * 3, e = Math.hypot(a[u] - a[v], a[u + 1] - a[v + 1], a[u + 2] - a[v + 2]); if (e > worst) { worst = e; at = i; } }
        if (worst > 400) window.__long.push([Math.round(worst), a.length / 9, [...a.slice(at, at + 9)].map(Math.round).join(',')]);
      }
      return send.call(this, target, a, ...rest);
    };
  });
  await page.goto(`${file}?${mode}#test`, { timeout: 180000 });
  await page.waitForFunction(() => document.getElementById('loading').hidden, { timeout: 180000 });
  await new Promise((r) => setTimeout(r, 2500));
  const [n, long] = await page.evaluate(() => [window.__buffers, window.__long.sort((a, b) => b[0] - a[0])]);
  console.log(mode, 'buffers', n, 'with stretched triangles', long.length, long.slice(0, 5));
  await browser.close();
  if (long.length > 15) failed = true;
}
process.exit(failed ? 1 : 0);
