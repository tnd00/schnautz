/* W38 Abnahme: Die Reihe unter einem Platz (openPick) zeigt Reaktionen und Würfe aus der eigenen Ausrüstung (menuOf). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addPlayer, newState } from '../../src/game/state';
import type { Cosm } from '../../src/game/types';
import { viewFor } from '../../src/game/view';

const pick = vi.hoisted(() => ({ el: null as null | Record<string, unknown> }));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $opt: (q: string) =>
    q === '#tosspick'
      ? pick.el
      : q.startsWith('#seats .lseat')
        ? { getClientRects: () => [1], isConnected: false, contains: () => false }
        : null,
}));

beforeEach(() => {
  pick.el = {
    setAttribute: () => {},
    removeAttribute: () => {},
    classList: { toggle: () => {} },
    innerHTML: '',
    remove: () => {},
    contains: () => false,
  };
  vi.stubGlobal('document', { body: { classList: { contains: () => false } }, addEventListener: () => {} });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => vi.unstubAllGlobals());

async function rowFor(pid: string, cosm?: Cosm): Promise<string[]> {
  const { App } = await import('../../src/ui/app');
  const { openPick } = await import('../../src/ui/toss');
  const st = newState('h', 'Host');
  addPlayer(st, 'p1', 'Paul');
  if (cosm) st.players[0].cosm = cosm;
  Object.assign(App, { me: 'h', role: 'host', view: viewFor(st, 'h') });
  openPick(pid);
  return [...String(pick.el!.innerHTML).matchAll(/data-(?:e|item)="([^"]+)"/g)].map((m) => m[1]);
}

describe('openPick mit Ausrüstung', () => {
  it('eigene Reihe: nur die Reaktionen der eigenen Liste in ihrer Reihenfolge', async () => {
    // Stellen im Katalog: 0 ist 😂, 2 ist 🤡
    expect(await rowFor('h', { emote: '20' })).toEqual(['🤡', '😂']);
  });

  it('Reihe unter Paul: nur die Würfe der eigenen Liste', async () => {
    // Stellen im Katalog: 1 ist egg, 0 ist tomato
    expect(await rowFor('p1', { wurf: '10' })).toEqual(['egg', 'tomato']);
  });

  it('ohne Ausrüstung alles wie bisher', async () => {
    const { EMOTES, TOSS_ITEMS } = await import('../../src/game/constants');
    expect(await rowFor('h')).toEqual([...EMOTES]);
    expect(await rowFor('p1')).toEqual([...TOSS_ITEMS]);
  });
});
