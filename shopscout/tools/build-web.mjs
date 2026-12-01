// Builds the free web version (no server) into a folder, ready for GitHub Pages:
//   node tools/build-web.mjs <out folder>      (default: dist-web)
// It is the web/ folder plus the request-reading and matching code it shares with the server (lib/).
import { cpSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || join(root, 'dist-web'));
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'lib'), { recursive: true });
cpSync(join(root, 'web'), out, { recursive: true });
for (const f of ['parse.js', 'match.js', 'countries.js', 'sizes.js', 'brandsites.js']) cpSync(join(root, 'lib', f), join(out, 'lib', f));

// Each build's files get a version tag (app.js?v=...), so a phone never mixes an old saved copy
// of one file with a new copy of another after an update.
const v = Date.now().toString(36);
const tag = (file, re) => writeFileSync(file, readFileSync(file, 'utf8').replace(re, (m, a, p, b) => `${a}${p}?v=${v}${b}`));
for (const dir of [out, join(out, 'lib')]) {
  for (const f of readdirSync(dir).filter(f => f.endsWith('.js'))) tag(join(dir, f), /(from\s+['"])(\.{1,2}\/[^'"?]+\.js)(['"])/g);
}
tag(join(out, 'index.html'), /(src=")((?:app|theme)\.js)(")/g);
tag(join(out, 'index.html'), /(href=")(styles\.css)(")/g);
console.log('Built the web version in', out);
