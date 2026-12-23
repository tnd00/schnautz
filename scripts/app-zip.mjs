// Packt einen Build als Zip für die App und trägt Pfad und Prüfsummen in seine version.json ein.
// Aufruf: node scripts/app-zip.mjs [dist] [dist-en]   Der Deploy ruft es nach dem Bauen auf, src/native/updater.ts lädt
// das Zip. Mit dist-en liegt darin auch der englische Bau, sein index.html als index-en.html (W82, wie web/build.sh im
// Swift-Repo). Die Webseite in dist bleibt, wie sie ist.
// Mit CAPGO_PRIVATE_KEY (PEM, RSA-2048, Secret im Deploy) wird das Zip so verschlüsselt und signiert, wie
// @capgo/capacitor-updater 9 es mit gesetztem publicKey prüft (W53): AES-128-CBC, Sitzungsschlüssel `iv:key` (Base64,
// key per privateEncrypt), Prüfsumme = privateEncrypt(SHA-256 Klartext + SHA-256 verschlüsselt) als hex. Dazu `sig`
// über Build, Prüfsumme und Sitzungsschlüssel (src/native/bundle.ts, signedText). Ohne Schlüssel bleibt das Zip
// unverschlüsselt und version.json trägt `unsigned: true`, die App lädt es dann nicht.
import { execFileSync } from 'node:child_process';
import {
  constants,
  createCipheriv,
  createHash,
  createPrivateKey,
  privateEncrypt,
  randomBytes,
  sign,
} from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? 'dist');
const en = process.argv[3] ? resolve(process.argv[3]) : null;
const vfile = join(dir, 'version.json');
const v = JSON.parse(readFileSync(vfile, 'utf8'));
if (typeof v.build !== 'string' || !/^[\w.-]+$/.test(v.build)) throw new Error(`Kein gültiger Build in ${vfile}`);

const zip = `app/${v.build}.zip`;
rmSync(join(dir, 'app'), { recursive: true, force: true });
mkdirSync(join(dir, 'app'));

/** Legt den englischen Bau in eine Kopie des deutschen. Gleicher Name mit anderem Inhalt hieße, die Fassungen passen nicht. */
function both() {
  if (!readFileSync(join(en, 'index.html'), 'utf8').includes('lang="en"')) throw new Error(`${en} ist nicht englisch`);
  const box = mkdtempSync(join(tmpdir(), 'app-zip-'));
  cpSync(dir, box, { recursive: true });
  for (const f of readdirSync(en, { recursive: true })) {
    const from = join(en, f);
    if (statSync(from).isDirectory()) continue;
    const to = join(box, f === 'index.html' ? 'index-en.html' : f);
    if (!existsSync(to)) {
      mkdirSync(dirname(to), { recursive: true });
      cpSync(from, to);
    } else if (!readFileSync(from).equals(readFileSync(to)))
      throw new Error(`Deutsch und Englisch unterscheiden sich in ${f}`);
  }
  return box;
}

const src = en ? both() : dir;
// Ohne Quellkarten, die braucht die App nicht. version.json darf rein: der eingebaute Build zählt, nicht die Datei.
execFileSync('zip', ['-qr', join(dir, zip), '.', '-x', 'app/*', '*.map'], { cwd: src });
if (en) rmSync(src, { recursive: true, force: true });
const plain = readFileSync(join(dir, zip));
const sha = (b) => createHash('sha256').update(b).digest();
const sum = sha(plain).toString('hex');

let extra = { unsigned: true };
const pem = process.env.CAPGO_PRIVATE_KEY;
if (pem) {
  const key = createPrivateKey(pem);
  const rsa = (b) => privateEncrypt({ key, padding: constants.RSA_PKCS1_PADDING }, b);
  const aes = randomBytes(16);
  const iv = randomBytes(16);
  const c = createCipheriv('aes-128-cbc', aes, iv);
  const enc = Buffer.concat([c.update(plain), c.final()]);
  writeFileSync(join(dir, zip), enc);
  const session_key = `${iv.toString('base64')}:${rsa(aes).toString('base64')}`;
  const checksum = rsa(Buffer.concat([sha(plain), sha(enc)])).toString('hex');
  const sig = sign('sha256', Buffer.from(`${v.build}:${checksum}:${session_key}`), key).toString('base64');
  extra = { session_key, checksum, sig };
}
writeFileSync(vfile, JSON.stringify({ ...v, zip, sum, ...extra }));
console.log(
  `${zip} (${(plain.byteLength / 1e6).toFixed(1)} MB, sha256 ${sum.slice(0, 12)}…, ${pem ? 'signiert' : 'unsigniert'})`,
);
