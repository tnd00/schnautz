import { describe, expect, it } from 'vitest';
import { appBundleUrl } from '../../src/native/bundle';

const BASE = 'https://tnd00.github.io/schnautz/';
const SIGNED = { checksum: 'a'.repeat(512), session_key: 'AAAAAAAAAAAAAAAAAAAAAA==:QUJD', sig: 'QUJD' };

describe('Neuer Stand für die App', () => {
  it('baut die Adresse des Zips aus version.json', () => {
    expect(
      appBundleUrl({ version: '2.15.0', build: '2.15.0-abc', zip: 'app/2.15.0-abc.zip', ...SIGNED }, BASE),
    ).toEqual({
      url: 'https://tnd00.github.io/schnautz/app/2.15.0-abc.zip',
      build: '2.15.0-abc',
      sessionKey: SIGNED.session_key,
      checksum: SIGNED.checksum,
      sig: SIGNED.sig,
    });
  });

  it('verlangt signierte Prüfsumme, Sitzungsschlüssel und Signatur, sonst lädt die App nichts', () => {
    expect(appBundleUrl({ build: 'x', zip: 'app/x.zip', sum: 'a'.repeat(64), unsigned: true }, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x', zip: 'app/x.zip', ...SIGNED, checksum: 'a'.repeat(64) }, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x', zip: 'app/x.zip', ...SIGNED, session_key: 'QUJD' }, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x', zip: 'app/x.zip', ...SIGNED, sig: undefined }, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x:y', zip: 'app/x.zip', ...SIGNED }, BASE)).toBeNull();
  });

  it('nimmt nur Zips unter app/ auf derselben Seite', () => {
    expect(appBundleUrl({ build: 'x', zip: '../x.zip', ...SIGNED }, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x', zip: 'https://evil.example/x.zip', ...SIGNED }, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x', zip: 'app/../../x.zip', ...SIGNED }, BASE)).toBeNull();
  });

  it('übersteht kaputte oder fehlende Angaben', () => {
    expect(appBundleUrl(null, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x' }, BASE)).toBeNull();
    expect(appBundleUrl({ zip: 'app/x.zip', ...SIGNED }, BASE)).toBeNull();
    expect(appBundleUrl('quatsch', BASE)).toBeNull();
  });
});
