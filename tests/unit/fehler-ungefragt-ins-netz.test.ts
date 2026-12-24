/*
 * Frühere Fehler: Die versteckte Startseite fragte in der App das Verzeichnis noch einmal, obwohl Swift das selbst
 * macht (a7c737e), und Testbauten der App schrieben ins echte Spiel-Log (3a28de0). Den Schalter VITE_NO_LIVE prüft
 * nolive.test.ts.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const ist = vi.hoisted(() => ({ app: false }));
vi.mock('../../src/ui/native', async (orig) => ({ ...(await orig<object>()), isApp: () => ist.app }));
const openTables = vi.hoisted(() => vi.fn(async () => []));
vi.mock('../../src/core/api', async (orig) => ({
  ...(await orig<object>()),
  openTables,
  openTablesAllowed: () => true,
}));
// Kein Weg ins Netz: Was hier ankommt, ginge sonst hinaus
const sendStats = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/stats', () => ({ sendStats, tischRow: () => ({}), statRows: () => [] }));

import { initPreview } from '../../src/frame/preview';
import { newState } from '../../src/game/state';
import { H, logStats, statsLoading } from '../../src/net/host';

beforeEach(() => void vi.clearAllMocks());
afterEach(() => {
  H.st = null;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  ['In der App fragt die versteckte Startseite das Verzeichnis nie', true, 0],
  ['Im Browser fragt sie gleich und dann alle 25 Sekunden', false, 3],
])('%s', async (_, app, fragen) => {
  vi.useFakeTimers();
  ist.app = app;
  const el = { hidden: false, dataset: {}, innerHTML: '', addEventListener: vi.fn(), setAttribute: vi.fn() };
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn(), querySelector: () => el });
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe = vi.fn();
    },
  );
  initPreview();
  await vi.advanceTimersByTimeAsync(55_000);
  expect(openTables).toHaveBeenCalledTimes(fragen);
});

it('Ins Spiel-Log schreiben nur die Live-Seite und die App aus dem Store, nie ein Testbau oder der eigene Rechner', async () => {
  const schreibt = async (hostname: string, app: boolean, testbau: string): Promise<boolean> => {
    ist.app = app;
    vi.stubGlobal('location', { hostname });
    vi.stubEnv('VITE_UPDATE_BASE', testbau);
    H.st = newState('h', 'Mia');
    logStats(true);
    const laedt = statsLoading();
    await vi.waitFor(() => expect(statsLoading()).toBe(false));
    return laedt;
  };
  const TESTBAU = 'https://test.example/schnautz/';
  expect(await schreibt('localhost', true, TESTBAU)).toBe(false);
  expect(await schreibt('tnd00.github.io', false, TESTBAU)).toBe(false);
  expect(await schreibt('localhost', false, '')).toBe(false);
  expect(sendStats).not.toHaveBeenCalled();
  expect(await schreibt('localhost', true, '')).toBe(true);
  expect(await schreibt('tnd00.github.io', false, '')).toBe(true);
  expect(sendStats).toHaveBeenCalledTimes(2);
});
