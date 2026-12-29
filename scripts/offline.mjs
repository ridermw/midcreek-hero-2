import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const worker = await build({ entryPoints: ['game/press-worker.mjs'], bundle: true, write: false, minify: true });
const [html, css, result] = await Promise.all([
  readFile('game/index.html', 'utf8'),
  readFile('game/panel.css', 'utf8'),
  build({
    entryPoints: ['game/main.mjs'], bundle: true, write: false, minify: true, format:'esm',
    loader: { '.bin':'dataurl' }, define: {
      __TECHNICIAN__: JSON.stringify(process.env.OWNER_TECHNICIAN === '1'),
      __PRESS_SOURCE__: JSON.stringify(worker.outputFiles[0].text),
    },
  }),
]);
const standalone = html
  .replace('<link rel="stylesheet" href="./panel.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="./main.mjs"></script>', () => `<script type="module">${result.outputFiles[0].text}</script>`);
if (!standalone.includes('<style>') || !standalone.includes('<script type="module">')) {
  throw new Error('Missing inline resources. Check the script and stylesheet tags in game/index.html.');
}
await mkdir('dist', { recursive: true });
await writeFile('dist/Cel-Shift.html', standalone);
console.log('Open dist/Cel-Shift.html in a browser to play offline.');
