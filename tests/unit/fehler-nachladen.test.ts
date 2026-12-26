/*
 * Frühere Fehler beim Nachladen: Scheitert ein Stück, lädt main.ts die Seite neu (vite:preloadError). Zweimal traf das
 * den Tisch ohne Grund, einmal bei jedem Start der App (41dc8ea) und einmal bei jedem Zeichnen ohne Netz (8178713).
 */
import { afterEach, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ ready: vi.fn() }));
vi.mock('@capgo/capacitor-updater', () => ({ CapacitorUpdater: { notifyAppReady: app.ready } }));
vi.mock('../../src/native/bridge', () => ({ bridgeFits: () => true }));
const bilder = vi.hoisted(() => ({ offline: true }));
vi.mock('../../src/ui/cosm-pics', () => {
  if (bilder.offline) throw new Error('offline');
  return { botPic: () => 'bot.webp' };
});

import { ready } from '../../src/native/updater';
import { loadTaunts, tauntsLoading } from '../../src/content/taunt-pots';
import { loadPics, pics, picsLoading } from '../../src/ui/pics';
import { loadSignPics, signPicsLoading } from '../../src/ui/sign';
import { loadSymbols, symbolsLoading } from '../../src/ui/symbols';

afterEach(() => void vi.useRealTimers());

it('Ohne Capgo lehnt notifyAppReady ab, abgefangen wird das direkt am Aufruf und nicht erst am Laden der Brücke', async () => {
  // Vite umschließt import().then(…) ganz: Was darin abgelehnt wird, gilt als Ladefehler, auch mit catch dahinter
  const antwort = Promise.reject(new Error('"CapacitorUpdater" plugin is not implemented on web'));
  const abgefangen = vi.spyOn(antwort, 'catch');
  app.ready.mockReturnValue(antwort);
  ready();
  await vi.waitFor(() => expect(app.ready).toHaveBeenCalledOnce());
  expect(abgefangen).toHaveBeenCalledOnce();
  await expect(abgefangen.mock.results[0].value).resolves.toBeUndefined();
});

it('Laden die Bilder nicht, versucht es nicht jedes Zeichnen neu, sondern erst nach 30 Sekunden', async () => {
  vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ['Date'] });
  const neuZeichnen = vi.fn();
  const erster = loadPics(neuZeichnen);
  expect(picsLoading()).toBe(true);
  await erster;
  expect([picsLoading(), pics()]).toEqual([false, null]);
  bilder.offline = false;
  vi.setSystemTime(Date.now() + 29_999);
  await loadPics(neuZeichnen);
  expect(pics()).toBeNull();
  vi.setSystemTime(Date.now() + 1);
  await loadPics(neuZeichnen);
  expect(pics()).not.toBeNull();
  expect(neuZeichnen).toHaveBeenCalledOnce();
});

it('Ein zweiter Aufruf nach dem Laden gilt nicht als stilles Laden, sonst schluckt die Seite jeden späteren Ladefehler', async () => {
  for (const [laden, laedt] of [
    [loadSymbols, symbolsLoading],
    [loadSignPics, signPicsLoading],
    [loadTaunts, tauntsLoading],
  ] as const) {
    const erster = laden();
    expect(laedt()).toBe(true);
    await erster;
    expect(laedt()).toBe(false);
    await laden();
    expect(laedt()).toBe(false);
  }
});
