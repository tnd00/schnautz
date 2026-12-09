// Packt einen Build als Zip für die App und trägt Pfad und SHA-256-Summe in seine version.json ein.
// Aufruf: node scripts/app-zip.mjs [dist]   Der Deploy ruft es nach dem Bauen auf, src/native/updater.ts lädt das Zip.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? 'dist');
const vfile = join(dir, 'version.json');
const v = JSON.parse(readFileSync(vfile, 'utf8'));
if (typeof v.build !== 'string' || !/^[\w.-]+$/.test(v.build)) throw new Error(`Kein gültiger Build in ${vfile}`);

const zip = `app/${v.build}.zip`;
rmSync(join(dir, 'app'), { recursive: true, force: true });
mkdirSync(join(dir, 'app'));
// Ohne Quellkarten, die braucht die App nicht. version.json darf rein: der eingebaute Build zählt, nicht die Datei.
execFileSync('zip', ['-qr', zip, '.', '-x', 'app/*', '*.map'], { cwd: dir });
const sum = createHash('sha256')
  .update(readFileSync(join(dir, zip)))
  .digest('hex');
writeFileSync(vfile, JSON.stringify({ ...v, zip, sum }));
console.log(`${zip} (${(readFileSync(join(dir, zip)).byteLength / 1e6).toFixed(1)} MB, sha256 ${sum.slice(0, 12)}…)`);
