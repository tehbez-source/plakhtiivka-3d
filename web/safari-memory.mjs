// Memory of the engine of Safari (WebKit) while the village is built, stage by stage: node safari-memory.mjs file.html [?mini]
// Chrome does not show the peak that closes the page on an iPhone. Windows only; first: npm i --no-save playwright && npx playwright install webkit
import { webkit, devices } from 'playwright'; import { pathToFileURL } from 'node:url'; import { spawn } from 'node:child_process';
const ps = spawn('powershell', ['-NoProfile', '-Command', "while($true){ $p=Get-Process | ? { $_.Name -match 'WebKit(Web|GPU)' }; if($p){ ($p | % { \"$($_.Name.Substring(6,3)) $([int]($_.WS/1MB))\" }) -join ' ' }; Start-Sleep -Milliseconds 250 }"]);
let last = '', max = 0, tag = 'start'; const rows = {};
ps.stdout.on('data', (d) => { for (const l of String(d).split('\n')) { const m = /Web (\d+)/.exec(l), g = /GPU (\d+)/.exec(l); if (m) { const r = rows[tag] ??= [1e9, 0, 0, 0]; r[0] = Math.min(r[0], +m[1]); r[1] = Math.max(r[1], +m[1]); r[2] = +m[1]; r[3] = +g?.[1] || 0; } } });
const b = await webkit.launch(), c = await b.newContext({ ...devices['iPhone 14'] }), p = await c.newPage();
p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.text().startsWith('STAGE ')) tag = 'after ' + m.text().slice(6); });
await p.addInitScript(() => { window.__stage = (n) => console.log('STAGE ' + n); });
p.goto(pathToFileURL(process.argv[2]).href + (process.argv[3] || '') + '#test', { timeout: 200000 }).catch(() => {});
await p.waitForFunction(() => document.getElementById('loading')?.hidden, null, { timeout: 90000 }); tag = 'shown'; await p.waitForTimeout(8000);
ps.kill(); await b.close(); for (const [k, v] of Object.entries(rows)) console.log(k.padEnd(26), 'web min/max/last', v.slice(0, 3).join('/'), 'gpu', v[3]);
process.exit(0);
