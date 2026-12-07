import { describe, expect, it } from 'vitest';
import { appBundleUrl } from '../../src/native/bundle';

const BASE = 'https://tnd00.github.io/schnautz/';
const SUM = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

describe('Neuer Stand für die App', () => {
  it('baut die Adresse des Zips aus version.json', () => {
    expect(appBundleUrl({ version: '2.15.0', build: '2.15.0-abc', zip: 'app/2.15.0-abc.zip', sum: SUM }, BASE)).toEqual(
      {
        url: 'https://tnd00.github.io/schnautz/app/2.15.0-abc.zip',
        build: '2.15.0-abc',
        sum: SUM,
      },
    );
  });

  it('verlangt die Prüfsumme des Zips, sonst lädt die App nichts', () => {
    expect(appBundleUrl({ build: 'x', zip: 'app/x.zip' }, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x', zip: 'app/x.zip', sum: 'abc' }, BASE)).toBeNull();
  });

  it('nimmt nur Zips unter app/ auf derselben Seite', () => {
    expect(appBundleUrl({ build: 'x', zip: '../x.zip', sum: SUM }, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x', zip: 'https://evil.example/x.zip', sum: SUM }, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x', zip: 'app/../../x.zip', sum: SUM }, BASE)).toBeNull();
  });

  it('übersteht kaputte oder fehlende Angaben', () => {
    expect(appBundleUrl(null, BASE)).toBeNull();
    expect(appBundleUrl({ build: 'x' }, BASE)).toBeNull();
    expect(appBundleUrl({ zip: 'app/x.zip', sum: SUM }, BASE)).toBeNull();
    expect(appBundleUrl('quatsch', BASE)).toBeNull();
  });
});
