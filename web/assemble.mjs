// Bundle the viewer and inline the scene, giving one HTML file that opens by double click.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const worker = (await build({ entryPoints: [here('src/road-worker.js')], bundle: true, minify: !process.env.PLAIN, format: 'iife', write: false })).outputFiles[0].text.replaceAll('</script', '<\/script');
const out = await build({ entryPoints: [here('src/main.js')], bundle: true, minify: !process.env.PLAIN, format: 'esm', target: 'es2022', write: false });
const app = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
const scene = readFileSync(process.argv[3] || here('scene.json'), 'utf8').replaceAll('<', '\\u003c');
const html = readFileSync(here('src/index.html'), 'utf8').replace('/*WORKER*/', () => worker).replace('/*SCENE*/', () => scene).replace('/*APP*/', () => app);
const target = process.argv[2] || here('../plakhtiivka-3d.html');
writeFileSync(target, html);
if (!process.argv[2]) writeFileSync(here('../docs/index.html'), html); // the public page (GitHub Pages)
console.log(target, (html.length / 1e6).toFixed(1), 'MB');
