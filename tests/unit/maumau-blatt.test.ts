/* Mau-Mau: Liegen hinten mehrere gleichauf, gibt es keinen Verlierer. Der Spruch auf dem Blatt gilt dann dem Sieg */
import { expect, it, vi } from 'vitest';

vi.mock('../../src/ui/taunts', async (orig) => ({ ...(await orig<object>()), taunt: (topf: string) => topf }));

import { App } from '../../src/ui/app';
import { mmSheet } from '../../src/ui/maumau/sheet';
import { lage, leg, sicht } from './maumau-tisch';

it.each([
  ['h', 'C10', 'D10', 'mmWinSelf'],
  ['p1', 'C10', 'D10', 'mmWinOther'],
  ['p1', 'C10', 'D8', 'mmLoserSelf'],
  ['p2', 'C10', 'D8', 'mmLoserOther'],
])('%s liest nach %s gegen %s: %s', (me, a, b, topf) => {
  const st = lage(['H8', a, b], { pile: 'H9', r: 3 }, { rounds: 3 });
  leg(st, 'H8');
  App.me = me;
  const v = sicht(st, me);
  expect(v.phase).toBe('over');
  expect(mmSheet(v)?.taunt?.text).toBe(topf);
});
