/*
 * „Neue Version verfügbar“ in der App (Fund vom 16.12.2026): Die Swift-App hat noch kein Capgo und kann nichts
 * nachladen. Ihr Build endet auf den Git-Hash, der zur Basis 36 immer älter aussieht als der Zeitstempel der Webseite.
 * Gemeldet wird in der App deshalb erst, was wirklich geladen ist. Umgeschaltet wird nur auf ihr Wort (W102), und ein
 * Gast im Browser lädt nicht mitten in der Partie neu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { View } from '../../src/game/types';
import type { App as AppState } from '../../src/ui/app';

const upd = vi.hoisted(() => ({
  ready: vi.fn(),
  nativeVersion: vi.fn(() => Promise.resolve('')),
  fetchAppUpdate: vi.fn<() => Promise<{ id: string; build: string } | null>>(),
  switchTo: vi.fn(() => Promise.resolve(true)),
}));
vi.mock('../../src/native/updater', () => upd);
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast }));
vi.mock('../../src/ui/table/index', () => ({ tableBusy: () => false }));
const bar = vi.hoisted(() => ({ el: null as null | { innerHTML: string } }));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $opt: (q: string) => (q === '#updbar' ? bar.el : null),
}));

const FIVE_MIN = 5 * 60_000;

async function start(app: boolean): Promise<void> {
  if (app) vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  const { initUpdateCheck } = await import('../../src/ui/update');
  initUpdateCheck();
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  bar.el = null;
  upd.fetchAppUpdate.mockReset();
  upd.switchTo.mockClear();
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('document', {
    hidden: false,
    documentElement: { style: { setProperty: () => {}, removeProperty: () => {} } },
    addEventListener: () => {},
    createElement: () => ({
      innerHTML: '',
      setAttribute: () => {},
      getBoundingClientRect: () => ({ bottom: 0 }),
    }),
    body: { appendChild: (el: { innerHTML: string }) => (bar.el = el) },
  });
  // Die Webseite meldet einen Stand, der nach isNewerBuild neuer ist als dieser Bau
  vi.stubGlobal('fetch', () =>
    Promise.resolve({ ok: true, json: () => Promise.resolve({ build: '999.0.0-mxoxh1z4' }) }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Hinweis auf eine neue Version', () => {
  it('in der App ohne Nachladen: kein Hinweis, aber bei jeder Prüfung ein neuer Versuch', async () => {
    upd.fetchAppUpdate.mockResolvedValue(null);
    await start(true);
    await vi.advanceTimersByTimeAsync(2 * FIVE_MIN + 1000);
    expect(bar.el).toBeNull();
    expect(upd.fetchAppUpdate).toHaveBeenCalledTimes(2);
  });

  it('in der App mit geladenem Stand: meldet ihn und schaltet erst um, wenn sie es sagt', async () => {
    upd.fetchAppUpdate.mockResolvedValue({ id: 'capgo1', build: '999.0.0-mxoxh1z4' });
    const { watch } = await import('../../src/ui/app');
    const said = vi.fn();
    watch.update = said;
    await start(true);
    await vi.advanceTimersByTimeAsync(FIVE_MIN + 60_000);
    expect(said).toHaveBeenCalledWith('999.0.0-mxoxh1z4');
    expect(bar.el).toBeNull();
    expect(upd.switchTo).not.toHaveBeenCalled();
    const { reloadApp } = await import('../../src/ui/update');
    reloadApp();
    await vi.advanceTimersByTimeAsync(0);
    expect(upd.switchTo).toHaveBeenCalledExactlyOnceWith('capgo1');
    expect(said).not.toHaveBeenCalledWith(null);
  });

  it('in der App: meldet nach jedem ready gleich, aber keinen Stand, den Capgo zurückgerollt hat', async () => {
    upd.fetchAppUpdate.mockResolvedValue({ id: 'capgo1', build: '999.0.0-mxoxh1z4' });
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    const kept = new Map<string, string>();
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, x: string) => kept.set(k, x),
      removeItem: (k: string) => kept.delete(k),
    });
    const load = async (): Promise<{ said: ReturnType<typeof vi.fn>; reloadApp: () => void }> => {
      vi.resetModules();
      const { watch } = await import('../../src/ui/app');
      const { checkApp, reloadApp } = await import('../../src/ui/update');
      const said = vi.fn();
      watch.update = said;
      checkApp();
      await vi.advanceTimersByTimeAsync(0);
      return { said, reloadApp };
    };
    expect((await load()).said).toHaveBeenCalledExactlyOnceWith('999.0.0-mxoxh1z4');
    // Seite aus anderem Grund neu geladen: Der Stand wartet noch
    const again = await load();
    expect(again.said).toHaveBeenCalledExactlyOnceWith('999.0.0-mxoxh1z4');
    again.reloadApp();
    await vi.advanceTimersByTimeAsync(0);
    expect(upd.switchTo).toHaveBeenCalledOnce();
    // Zurückgerollt: dieselbe Fassung lädt wieder, sessionStorage ist noch da
    expect((await load()).said).not.toHaveBeenCalled();
  });

  it('in der App: Klappt das Umschalten nicht, erfährt sie es', async () => {
    upd.fetchAppUpdate.mockResolvedValue({ id: 'capgo1', build: '999.0.0-mxoxh1z4' });
    upd.switchTo.mockResolvedValueOnce(false);
    const { watch } = await import('../../src/ui/app');
    const said = vi.fn();
    watch.update = said;
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    const { reloadApp } = await import('../../src/ui/update');
    reloadApp();
    await vi.advanceTimersByTimeAsync(0);
    expect(said).toHaveBeenCalledExactlyOnceWith(null);
    expect(bar.el).toBeNull();
  });

  it('Gast mit neuerer Version, aber nichts Neues zu laden: Hinweis nur im Browser, nie in der App', async () => {
    upd.fetchAppUpdate.mockResolvedValue(null);
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    (await import('../../src/ui/update')).noteGuestVersion('Mia', '999.0.0');
    await vi.advanceTimersByTimeAsync(0);
    expect(upd.fetchAppUpdate).toHaveBeenCalledOnce();
    expect(bar.el).toBeNull();
    vi.resetModules();
    vi.stubGlobal('Capacitor', undefined);
    vi.stubGlobal('fetch', () => Promise.resolve({ ok: false }));
    (await import('../../src/ui/update')).noteGuestVersion('Mia', '999.0.0');
    await vi.advanceTimersByTimeAsync(0);
    expect(bar.el?.innerHTML).toContain('Mia hat schon eine neuere Version');
  });

  it('im Browser: Hinweis kommt wie bisher ohne Laden vorab', async () => {
    await start(false);
    await vi.advanceTimersByTimeAsync(FIVE_MIN + 1000);
    expect(bar.el?.innerHTML).toContain('Neue Version da.');
    expect(upd.fetchAppUpdate).not.toHaveBeenCalled();
  });
});

describe('Gast im Browser mitten in der Partie (W102)', () => {
  /** Sitzt als `role` am Tisch in dieser Phase, Zug hat jemand anderes */
  async function sit(role: 'host' | 'guest', phase: View['phase']): Promise<typeof AppState> {
    const { App } = await import('../../src/ui/app');
    App.role = role;
    App.code = 'ABCD';
    App.me = 'g1';
    App.view = { phase, game: 'schnautz', turn: 0, players: [{ id: 'h' }, { id: 'g1' }] } as unknown as View;
    return App;
  }

  it('wartet still bis zum Partieende', async () => {
    const App = await sit('guest', 'play');
    await start(false);
    await vi.advanceTimersByTimeAsync(3 * FIVE_MIN);
    expect(bar.el).toBeNull();
    App.view = { ...App.view!, phase: 'over' };
    await vi.advanceTimersByTimeAsync(600);
    expect(bar.el?.innerHTML).toContain('lädt gleich von selbst neu');
  });

  it('wartet nicht, wenn der Gastgeber die neuere Version hat, auch wenn schon gewartet wird', async () => {
    await sit('guest', 'play');
    await start(false);
    await vi.advanceTimersByTimeAsync(FIVE_MIN + 1000);
    expect(bar.el).toBeNull();
    const { newerThanMe, reloadSoon } = await import('../../src/ui/update');
    reloadSoon(newerThanMe(), { code: 'ABCD', name: 'Tina' });
    await vi.advanceTimersByTimeAsync(600);
    expect(bar.el?.innerHTML).toContain('lädt gleich von selbst neu');
  });

  it('gilt nicht für den Gastgeber', async () => {
    await sit('host', 'play');
    await start(false);
    await vi.advanceTimersByTimeAsync(FIVE_MIN + 1000);
    expect(bar.el?.innerHTML).toContain('lädt gleich von selbst neu');
  });

  it('ein fehlendes Stück lädt die Seite nicht neu, sondern sagt einmal, warum etwas fehlt', async () => {
    const App = await sit('guest', 'play');
    const { heldMissing } = await import('../../src/ui/update');
    vi.stubGlobal('Capacitor', undefined);
    expect(heldMissing()).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(toast.mock.calls[0]?.[0]).toContain('erst nach der Partie');
    expect(heldMissing()).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(toast).toHaveBeenCalledOnce();
    expect(bar.el).toBeNull();
    App.view = { ...App.view!, phase: 'over' };
    expect(heldMissing()).toBe(false);
  });
});
