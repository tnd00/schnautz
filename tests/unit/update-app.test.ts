import { afterEach, describe, expect, it, vi } from 'vitest';
import { appBundleUrl } from '../../src/native/bundle';
import { fetchAppUpdate } from '../../src/native/updater';

const capgo = vi.hoisted(() => ({ list: vi.fn(), download: vi.fn() }));
vi.mock('@capgo/capacitor-updater', () => ({ CapacitorUpdater: capgo }));
vi.mock('../../src/native/bundle', async (orig) => ({ ...(await orig<object>()), bundleSigned: async () => true }));

const BASE = 'https://tnd00.github.io/schnautz/';
const SIGNED = { checksum: 'a'.repeat(512), session_key: 'AAAAAAAAAAAAAAAAAAAAAA==:QUJD', sig: 'QUJD' };

describe('Laden über Capgo (W102)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const NEW = '2.99.0-my0hijfk';
  const load = async (status: string | null): Promise<unknown> => {
    vi.stubGlobal('fetch', async () => Response.json({ build: NEW, zip: `app/${NEW}.zip`, ...SIGNED }));
    capgo.list.mockResolvedValue({ bundles: status ? [{ id: 'alt', version: NEW, status }] : [] });
    capgo.download.mockReset().mockResolvedValue({ id: 'neu', version: NEW });
    return fetchAppUpdate(BASE, '2.28.1-my0hijfk');
  };

  it('holt einen schon geladenen Stand nicht noch einmal', async () => {
    expect(await load('pending')).toEqual({ id: 'alt', build: NEW });
    expect(capgo.download).not.toHaveBeenCalled();
  });

  it('lädt, was fehlt oder kaputt ist', async () => {
    for (const status of [null, 'error', 'downloading'])
      expect(await load(status), String(status)).toEqual({ id: 'neu', build: NEW });
  });

  it('nimmt nur Neueres', async () => {
    await load(null);
    capgo.list.mockClear();
    expect(await fetchAppUpdate(BASE, NEW)).toBeNull();
    expect(capgo.list).not.toHaveBeenCalled();
  });
});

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
