// Builds the free web version (no server) into a folder, ready for GitHub Pages:
//   node tools/build-web.mjs <out folder>      (default: dist-web)
// It is the web/ folder plus the request-reading and matching code it shares with the server (lib/).
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || join(root, 'dist-web'));
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'lib'), { recursive: true });
cpSync(join(root, 'web'), out, { recursive: true });
for (const f of ['parse.js', 'match.js', 'countries.js', 'sizes.js']) cpSync(join(root, 'lib', f), join(out, 'lib', f));
console.log('Built the web version in', out);
