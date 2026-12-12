// Empaqueta cada Lambda en dist/<nombre>/index.js, con el núcleo de ../src incluido. SAM solo copia el resultado.
import { readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const raiz = fileURLToPath(new URL('.', import.meta.url));
await rm(`${raiz}dist`, { recursive: true, force: true });
await Promise.all((await readdir(`${raiz}src/lambdas`)).map((archivo) => build({
  entryPoints: [`${raiz}src/lambdas/${archivo}`],
  outfile: `${raiz}dist/${archivo.replace('.js', '')}/index.js`,
  bundle: true, minify: true, keepNames: true, platform: 'node', target: 'node24', format: 'cjs', logLevel: 'warning',
})));
