import { build } from 'esbuild';
import fs from 'fs';
// Bundles src/ and three.js into one self-contained page.
const entry = process.argv[2] || 'main', out = process.argv[3] || 'index.html';
const o = await build({ entryPoints: [`src/${entry}.js`], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', legalComments: 'none' });
const js = o.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const html = fs.readFileSync('src/index.html', 'utf8').replace('/*BUNDLE*/', () => js);
fs.writeFileSync(out, html);
console.log(out, Math.round(html.length / 1024) + ' KB');
