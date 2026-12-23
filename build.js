// Genera docs/, la carpeta que publica GitHub Pages.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';

await rm('docs', { recursive: true, force: true });
await cp('static', 'docs', { recursive: true });
await writeFile('docs/.nojekyll', '');
// El nombre lleva la huella del contenido: el teléfono solo vuelve a descargarla si cambia.
const voice = await readFile('voice-pack/voice.json');
const voiceFile = `voz-${createHash('sha256').update(voice).digest('hex').slice(0, 10)}.json`;
await writeFile(`docs/${voiceFile}`, voice);
await writeFile('docs/sw.js', (await readFile('static/sw.js', 'utf8')).replace('__VOICE__', JSON.stringify(voiceFile)));
await build({
  entryPoints: ['src/app.js'],
  outfile: 'docs/app.js',
  bundle: true,
  define: { __VOICE__: JSON.stringify(voiceFile) },
  minify: true,
  format: 'iife',
  target: 'safari16',
  legalComments: 'none',
});
