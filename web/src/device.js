// How much the machine can hold. 0: a computer, everything. 1: a phone or tablet: Safari closes a page that takes more
// than about 1 to 1.5 GB, so there the model is lighter. 2: on this phone a start did not come to an end (the page was
// closed while the village was being built): lighter still. "?lite", "?mini" and "?full" in the address choose by hand.
const asked = (/[?&](full|lite|mini)\b/.exec(location.search) || [])[1];
const phone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  || (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
const MONTH = 30 * 86400e3;
let weak = false; // remembered for a month
if (phone) try {
  if (localStorage.getItem('starting')) localStorage.setItem('weak', Date.now());
  weak = Date.now() - (+localStorage.getItem('weak') || 0) < MONTH;
  localStorage.setItem('starting', '1');
} catch { /* storage blocked */ }
export const LEVEL = asked ? ['full', 'lite', 'mini'].indexOf(asked) : phone ? (weak ? 2 : 1) : 0;
export const LITE = LEVEL > 0;
export function started() { try { localStorage.removeItem('starting'); } catch { /* storage blocked */ } }
addEventListener('pagehide', started); // leaving the page while it loads is no failure

// Memory after each part of the build, for memcheck.mjs: before and after the rubbish is cleared, MB.
export const stages = [];
export function stage(name) {
  window.__stage?.(name);
  if (!window.gc || !performance.memory) return;
  const used = () => Math.round(performance.memory.usedJSHeapSize / 1e6), a = used();
  window.gc();
  stages.push(`${name} ${a}/${used()}`);
}
