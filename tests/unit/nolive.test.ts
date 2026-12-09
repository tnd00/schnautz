/* Testmodus ohne Schreiben (W19): Ein Build mit VITE_NO_LIVE=1 schreibt kein Spiel-Log (logStats in src/net/host.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addBot, newState } from '../../src/game/state';

vi.mock('../../src/ui/native', async (orig) => ({ ...(await orig<object>()), isApp: () => true }));

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};

let fetchMock: ReturnType<typeof vi.fn>;
let host: typeof import('../../src/net/host');

beforeEach(async () => {
  fetchMock = vi.fn(async () => new Response('', { status: 201 }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('location', { hostname: 'localhost' });
  vi.resetModules();
  host = await import('../../src/net/host');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Ein frischer Partiestart im Verlauf, wie ihn hostCommit ans Spiel-Log gibt */
function started(): void {
  const st = newState('h', 'Tina');
  addBot(st);
  expect(act(st, 'h', { type: 'start' })).toBeNull();
  host.H.st = st;
  host.H.statN = 0;
}

describe('Spiel-Log im Testmodus (W19)', () => {
  it('schreibt mit VITE_NO_LIVE=1 nichts', async () => {
    vi.stubEnv('VITE_NO_LIVE', '1');
    started();
    host.logStats(false);
    host.logStats(true);
    // Das Stück fürs Log lädt gar nicht erst
    expect(host.statsLoading()).toBe(false);
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ohne die Variable schreibt die App wie bisher', async () => {
    started();
    host.logStats(false);
    expect(host.statsLoading()).toBe(true);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });
});
