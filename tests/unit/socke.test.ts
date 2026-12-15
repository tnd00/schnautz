// Geschenk für Socke (src/ui/socke.ts): Thron und Kürbis nur im Browser, über die normale cosm-Aktion
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { View } from '../../src/game/types';
import { cosmOf, ownsCosm } from '../../src/game/cosmetics';

const doAct = vi.fn();
let app = false;
vi.mock('../../src/net/dispatch', () => ({ doAct: (a: unknown) => doAct(a) }));
vi.mock('../../src/ui/native', async (orig) => ({ ...(await orig<object>()), isApp: () => app }));

const { App } = await import('../../src/ui/app');
const { sockeSync } = await import('../../src/ui/socke');

const view = (name: string, phase = 'lobby', host = 'h'): View =>
  ({ me: 'a', host, phase, players: [{ id: 'a', name, bot: false }] }) as unknown as View;

describe('Socke', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    doAct.mockClear();
    app = false;
    App.role = 'guest';
    App.net = 'online';
  });

  it('schickt Thron und Kürbis samt der freien Würfe, und der Gastgeber nimmt sie an', () => {
    sockeSync(view(' socke '));
    vi.runAllTimers();
    expect(doAct).toHaveBeenCalledTimes(1);
    const a = doAct.mock.calls[0][0] as { c: unknown; vis: boolean };
    const c = cosmOf(a.c, a.vis);
    expect(c?.avatar).toBe('thron');
    const p = { id: 'a', name: 'Socke', cosm: c } as never;
    for (const n of ['kuerbis', 'tomato', 'egg', 'poo', 'crown', 'heart', 'bunny'])
      expect(ownsCosm(p, 'wurf', n)).toBe(true);
  });

  it('nur einmal je Lage, nichts für andere Namen, in der App oder ohne Verbindung', () => {
    sockeSync(view('Socke', 'lobby', 'x'));
    sockeSync(view('Socke', 'lobby', 'x'));
    vi.runAllTimers();
    expect(doAct).toHaveBeenCalledTimes(1);
    doAct.mockClear();
    sockeSync(view('Sockenschuss', 'game'));
    app = true;
    sockeSync(view('Socke', 'over'));
    app = false;
    App.net = 'offline' as never;
    sockeSync(view('Socke', 'over', 'y'));
    vi.runAllTimers();
    expect(doAct).not.toHaveBeenCalled();
  });
});
