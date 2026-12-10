// Packt einen Build als Zip für die App und trägt Pfad und Prüfsummen in seine version.json ein.
// Aufruf: node scripts/app-zip.mjs [dist]   Der Deploy ruft es nach dem Bauen auf, src/native/updater.ts lädt das Zip.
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
