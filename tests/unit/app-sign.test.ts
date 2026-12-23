// W53: Rundlauf von scripts/app-zip.mjs gegen die Prüfung, die @capgo/capacitor-updater 9.0.6 mit publicKey macht
// (CryptoCipher.swift: decryptBundleChecksum, verifyCiphertextChecksum, prepareDecryptionKey, AES-128-CBC), und gegen
// bundleSigned. Mit einem Testschlüssel, der echte liegt nur im Deploy.
import { execFileSync } from 'node:child_process';
import { constants, createDecipheriv, createHash, generateKeyPairSync, publicDecrypt } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { appBundleUrl, bundleSigned } from '../../src/native/bundle';

const BASE = 'https://tnd00.github.io/schnautz/';
const BUILD = '2.20.0-test';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
const SPKI = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const dirs: string[] = [];

/** Baut einen Mini-Build und lässt das Skript laufen, gibt version.json und das ausgelieferte Zip zurück. */
function pack(key?: string): { v: Record<string, unknown>; served: Buffer } {
  const dir = mkdtempSync(join(tmpdir(), 'app-zip-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>x</title>');
  writeFileSync(join(dir, 'version.json'), JSON.stringify({ version: '2.20.0', build: BUILD }));
  const env = { ...process.env, CAPGO_PRIVATE_KEY: key ?? '' };
  execFileSync(process.execPath, ['scripts/app-zip.mjs', dir], { env, stdio: 'pipe' });
  const v = JSON.parse(readFileSync(join(dir, 'version.json'), 'utf8')) as Record<string, unknown>;
  return { v, served: readFileSync(join(dir, `app/${BUILD}.zip`)) };
}

const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
// publicDecrypt mit Polsterung Typ 1 wie RSAPublicKey.decrypt plus unpadSignature im Plugin
const unsign = (b: Buffer): Buffer => publicDecrypt({ key: publicKey, padding: constants.RSA_PKCS1_PADDING }, b);

afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('Signierte App-Bündel (W53)', () => {
  const { v, served } = pack(PEM);

  it('liefert, was Capgo 9 mit publicKey prüft, und entschlüsselt zum Zip', () => {
    const checksum = Buffer.from(v.checksum as string, 'hex');
    expect(checksum.length).toBe(256);
    const payload = unsign(checksum).toString('hex');
    expect(payload.length).toBe(128);
    // Erst die verschlüsselten Bytes, dann der Klartext
    expect(sha(served)).toBe(payload.slice(64));
    const [iv, enc] = (v.session_key as string).split(':').map((s) => Buffer.from(s, 'base64'));
    expect(iv.length).toBe(16);
    const aes = unsign(enc);
    expect(aes.length).toBe(16);
    const d = createDecipheriv('aes-128-cbc', aes, iv);
    const plain = Buffer.concat([d.update(served), d.final()]);
    expect(plain.subarray(0, 2).toString()).toBe('PK');
    expect(sha(plain)).toBe(payload.slice(0, 64));
    expect(v.sum).toBe(payload.slice(0, 64));
    expect(v.unsigned).toBeUndefined();
  });

  it('bindet den Build an Prüfsumme und Sitzungsschlüssel', async () => {
    const b = appBundleUrl(v, BASE);
    expect(b).not.toBeNull();
    if (!b) return;
    expect(await bundleSigned(b, SPKI)).toBe(true);
    // Fremder Schlüssel, alter Build als neuer ausgegeben, andere Prüfsumme: alles abgelehnt
    expect(await bundleSigned(b)).toBe(false);
    expect(await bundleSigned({ ...b, build: '2.99.0-alt' }, SPKI)).toBe(false);
    expect(await bundleSigned({ ...b, checksum: 'b'.repeat(512) }, SPKI)).toBe(false);
    expect(await bundleSigned({ ...b, sig: 'QUJD' }, SPKI)).toBe(false);
  });

  it('ohne Schlüssel bleibt das Zip wie bisher und gilt als unsigniert', () => {
    const u = pack();
    expect(u.v.unsigned).toBe(true);
    expect(u.v.checksum).toBeUndefined();
    expect(u.served.subarray(0, 2).toString()).toBe('PK');
    expect(sha(u.served)).toBe(u.v.sum);
    expect(appBundleUrl(u.v, BASE)).toBeNull();
  });
});

describe('Beide Sprachen im Zip (W82)', () => {
  /** Mini-Bauten Deutsch und Englisch, `extra` überschreibt Dateien im englischen */
  function two(extra: Record<string, string> = {}): string {
    const box = mkdtempSync(join(tmpdir(), 'app-zip-'));
    dirs.push(box);
    const put = (lang: string, files: Record<string, string>) =>
      Object.entries(files).forEach(([f, text]) => {
        mkdirSync(join(box, lang, f, '..'), { recursive: true });
        writeFileSync(join(box, lang, f), text);
      });
    const same = { 'version.json': JSON.stringify({ version: '2.20.0', build: BUILD }), 'assets/gleich-1.js': '1' };
    put('de', { ...same, 'index.html': '<html lang="de">', 'assets/text-de.js': 'hallo' });
    put('en', { ...same, 'index.html': '<html lang="en">', 'assets/text-en.js': 'hello', ...extra });
    execFileSync(process.execPath, ['scripts/app-zip.mjs', join(box, 'de'), join(box, 'en')], {
      env: { ...process.env, CAPGO_PRIVATE_KEY: '' },
      stdio: 'pipe',
    });
    return join(box, 'de');
  }

  it('legt Englisch als index-en.html dazu, die Webseite bleibt deutsch', () => {
    const de = two();
    const zip = join(de, `app/${BUILD}.zip`);
    const list = execFileSync('unzip', ['-Z1', zip]).toString().split('\n');
    for (const f of ['index.html', 'index-en.html', 'version.json']) expect(list.filter((x) => x === f)).toEqual([f]);
    for (const f of ['gleich-1', 'text-de', 'text-en']) expect(list).toContain(`assets/${f}.js`);
    expect(execFileSync('unzip', ['-p', zip, 'index.html']).toString()).toContain('lang="de"');
    expect(execFileSync('unzip', ['-p', zip, 'index-en.html']).toString()).toContain('lang="en"');
    expect(existsSync(join(de, 'index-en.html'))).toBe(false);
    expect(existsSync(join(de, 'assets/text-en.js'))).toBe(false);
  });

  it('bricht ab, wenn die Fassungen nicht zusammenpassen oder Englisch fehlt', () => {
    expect(() => two({ 'assets/gleich-1.js': '2' })).toThrow();
    expect(() => two({ 'version.json': '{"build":"2.20.0-anders"}' })).toThrow();
    expect(() => two({ 'index.html': '<html lang="de">' })).toThrow();
  });
});
