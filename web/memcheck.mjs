// How much memory the page needs on a phone: node memcheck.mjs [html]. Safari on an iPhone closes a page that takes too
// much (roughly 1 to 1.5 GB for everything), so watch the peak while the village is built and the totals afterwards.
import puppeteer from 'puppeteer-core';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
const browser = await puppeteer.launch({
  executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync),
  headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-precise-memory-info', '--js-flags=--expose-gc'],
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack.slice(0, 700)));
if (!process.argv.includes('desktop')) await page.emulate({ viewport: { width: 393, height: 760, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
const client = await page.createCDPSession(), pid = (await (await browser.target().createCDPSession()).send('SystemInfo.getProcessInfo')).processInfo;
const { execFileSync } = await import('node:child_process');
let peak = 0, on = true;
const renderers = () => { try { return JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | ? { $_.CommandLine -match 'type=(renderer|gpu-process)' -and $_.CommandLine -match 'puppeteer' } | % { $p = Get-Process -Id $_.ProcessId; [pscustomobject]@{ k = $_.CommandLine -match 'gpu-process'; mb = [int]($p.PrivateMemorySize64 / 1MB); top = [int]($p.PeakPagedMemorySize64 / 1MB) } } | ConvertTo-Json`]).toString() || '[]'); } catch { return []; } };
await page.goto(`${pathToFileURL(process.argv[2] && process.argv[2] !== 'desktop' ? process.argv[2] : fileURLToPath(new URL('../plakhtiivka-3d.html', import.meta.url))).href}${process.argv.includes('mini') ? '?mini' : ''}#test`, { timeout: 180000 });
await page.waitForFunction(() => document.getElementById('loading').hidden, { timeout: 180000 });
await new Promise((r) => setTimeout(r, 4000));
const m = await page.evaluate(() => ({ js: performance.memory.usedJSHeapSize / 1e6, ...window.__bytes() }));
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0), show = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `  ${v.toFixed(1).padStart(7)}  ${k}`).join('\n');
console.log(`JS heap ${m.js.toFixed(0)} MB, buffers ${sum(m.out).toFixed(0)} MB, textures ${sum(m.tex).toFixed(0)} MB, canvas ${m.size}, shadow map ${m.shadow}`, m.info);
console.log('build, before/after clearing:', m.stages.join(', ')); console.log(show(m.out)); console.log(show(m.tex));
for (const r of [].concat(renderers())) console.log(r.k ? 'gpu process' : 'page process', 'now', r.mb, 'MB, peak', r.top, 'MB');
await browser.close();
