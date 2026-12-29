import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const [html, css, result] = await Promise.all([
  readFile('game/index.html', 'utf8'),
  readFile('game/panel.css', 'utf8'),
  build({ entryPoints: ['game/main.mjs'], bundle: true, write: false, minify: true, loader: { '.bin':'dataurl' } }),
]);
const standalone = html
  .replace('<link rel="stylesheet" href="./panel.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="./main.mjs"></script>', () => `<script>${result.outputFiles[0].text}</script>`);
if (!standalone.includes('<style>') || !standalone.includes('<script>')) {
  throw new Error('Missing inline resources. Check the script and stylesheet tags in game/index.html.');
}
await mkdir('dist', { recursive: true });
await writeFile('dist/Cel-Shift.html', standalone);
console.log('Open dist/Cel-Shift.html in a browser to play offline.');
