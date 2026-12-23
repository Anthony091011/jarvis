// Genera docs/, la carpeta que publica GitHub Pages.
import { build } from 'esbuild';
import { cp, rm, writeFile } from 'node:fs/promises';

await rm('docs', { recursive: true, force: true });
await cp('static', 'docs', { recursive: true });
await writeFile('docs/.nojekyll', '');
await build({
  entryPoints: ['src/app.js'],
  outfile: 'docs/app.js',
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'safari16',
  legalComments: 'none',
});
