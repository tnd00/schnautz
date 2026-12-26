/*
 * Rommé, solange sein Stück fehlt: Die Ansicht geht ohne Karten hinaus, die Prüfung beim Gast nimmt sie trotzdem an und
 * niemand stolpert. Kommt das Stück später, schickt der Gastgeber den Stand gleich neu. Ohne helpers.ts, die es lüde.
 */
import { expect, it, vi } from 'vitest';
import { logText, persp } from '../../src/content/texts/log';
import { rejectText } from '../../src/content/texts/reject';
import { act } from '../../src/game/actions';
import { registerLogic } from '../../src/game/lazy-games';
import { addPlayer, newState } from '../../src/game/state';
import type { View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeView } from '../../src/net/sanitize-view';

const host = vi.hoisted(() => ({ H: { st: null as unknown }, hostCommit: vi.fn() }));
vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  ...host,
}));

const fmt = persp({ me: 'h', game: 'romme', name: (id) => id, wrap: (s) => s, esc: (s) => s, card: (c) => c });
const wire = (v: View): View => JSON.parse(JSON.stringify(v)) as View;

it('ohne Stück geht nichts Geheimes hinaus, mit Stück kommt der ganze Stand nach', async () => {
  const { roLogic } = await import('../../src/game/romme');
  const st = newState('h', 'Hanna');
  st.game = 'romme';
  addPlayer(st, 'p1', 'Paul');
  expect(act(st, 'h', { type: 'start' })).toMatchObject({ e: 'net.loading' });
  const leer = viewFor({ ...st, ro: { P: { p1: ['H5'] } } } as never, 'h');
  expect(JSON.stringify(leer)).not.toContain('H5');
  expect(leer.ro).toBeUndefined();

  registerLogic('romme', roLogic);
  expect(act(st, 'h', { type: 'start' })).toBeNull();
  const zieht = st.players[st.turn].id;
  expect(act(st, zieht, { type: 'rodraw', from: 'deck' })).toBeNull();
  // Beim Gast ist nur die Prüfung da: Sie nimmt Ansicht und Verlauf an, Sätze gibt es noch nicht
  expect(sanitizeView(wire(viewFor(st, 'p1')))).toBe(true);
  const e = st.log.find((x) => x.k === 'rodraw')!;
  expect(logText(fmt, e)).toBeNull();
  expect(rejectText({ e: 'ro.drawn' }, { me: 'h', name: () => undefined }, 'Nein')).toBe('Nein');

  host.H.st = st;
  await import('../../src/ui/romme/index');
  expect(host.hostCommit).toHaveBeenCalledTimes(1);
  expect(logText(fmt, e)?.[1]).toContain('Stapel');
  expect(rejectText({ e: 'ro.drawn' }, { me: 'h', name: () => undefined }, 'Nein')).toBe('Du hast schon gezogen.');
});
