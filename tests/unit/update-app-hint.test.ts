/*
 * „Neue Version verfügbar“ in der App (Fund vom 16.12.2026): Die Swift-App hat noch kein Capgo und kann nichts
 * nachladen. Ihr Build endet auf den Git-Hash, der zur Basis 36 immer älter aussieht als der Zeitstempel der Webseite.
 * Der Hinweis kommt in der App deshalb erst, wenn der neue Stand wirklich geladen ist.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const upd = vi.hoisted(() => ({
  ready: vi.fn(),
  nativeVersion: vi.fn(() => Promise.resolve('')),
  fetchAppUpdate: vi.fn<() => Promise<string | null>>(),
  switchTo: vi.fn(() => Promise.resolve(true)),
}));
vi.mock('../../src/native/updater', () => upd);
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn() }));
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

  it('in der App mit geladenem Stand: Hinweis kommt', async () => {
    upd.fetchAppUpdate.mockResolvedValue('neu');
    await start(true);
    await vi.advanceTimersByTimeAsync(FIVE_MIN + 1000);
    expect(bar.el?.innerHTML).toContain('Neue Version da.');
  });

  it('im Browser: Hinweis kommt wie bisher ohne Laden vorab', async () => {
    await start(false);
    await vi.advanceTimersByTimeAsync(FIVE_MIN + 1000);
    expect(bar.el?.innerHTML).toContain('Neue Version da.');
    expect(upd.fetchAppUpdate).not.toHaveBeenCalled();
  });
});
