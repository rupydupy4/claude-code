// Small file-based storage in ShopScout/data/ (no database needed).
// JSON files are written atomically (temp file + rename) so a crash can't leave half a file.
import { mkdirSync, readFileSync, writeFileSync, renameSync, appendFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DATA_DIR = process.env.SHOPSCOUT_DATA || join(fileURLToPath(new URL('..', import.meta.url)), 'data');
mkdirSync(DATA_DIR, { recursive: true });

export function readJson(name, fallback) {
  try { return JSON.parse(readFileSync(join(DATA_DIR, name), 'utf8')); } catch { return fallback; }
}

export function writeJson(name, value) {
  const file = join(DATA_DIR, name);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2));
  renameSync(tmp, file);
}

// Append-only log, one JSON object per line. Rolls over to <name>.old at ~5 MB.
export function appendLine(name, obj) {
  const file = join(DATA_DIR, name);
  try {
    if (existsSync(file) && statSync(file).size > 5 * 1024 * 1024) renameSync(file, `${file}.old`);
  } catch { /* ignore */ }
  appendFileSync(file, JSON.stringify(obj) + '\n');
}

export function replaceLines(name, objs) {
  const file = join(DATA_DIR, name);
  writeFileSync(`${file}.tmp`, objs.map(o => JSON.stringify(o)).join('\n') + (objs.length ? '\n' : ''));
  renameSync(`${file}.tmp`, file);
}

export function readLines(name, { limit = 5000 } = {}) {
  try {
    const lines = readFileSync(join(DATA_DIR, name), 'utf8').trim().split('\n');
    return lines.slice(-limit).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}
