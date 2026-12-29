/*
 * Bunt nach der Runde: Das Blatt wartet auf die Meldungen (App.holdUntil und `hold`). Beim Vorspulen gibt es keins und am
 * Partieende führt die Zeremonie, dort darf Bunt nichts verzögern und nichts verraten. Dazu der Spruch auf dem Blatt.
 */
import { beforeEach, expect, it, vi } from 'vitest';

const emit = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), emit }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn() }));
vi.mock('../../src/ui/taunts', async (orig) => ({ ...(await orig<object>()), taunt: (topf: string) => topf }));

import { addLog } from '../../src/game/state';
import { App } from '../../src/ui/app';
import { buSays } from '../../src/ui/bunt/say';
import { buSheet } from '../../src/ui/bunt/sheet';
import { lage, leg, sicht } from './bunt-tisch';

/** h legt die letzte Karte in Runde `r` von `rounds`, danach laufen alle neuen Einträge durch die Meldungen */
function ende(
  card: string,
  r: number,
  rounds: number,
  ffwd = false,
): { hold: number; spaet: number; gross: unknown[] } {
  const st = lage([card, '28 33', '39 41'], { r }, { rounds });
  if (ffwd) addLog(st, { k: 'ffwd', p: 'h' });
  const prev = sicht(st, 'h');
  const n = st.log.length;
  leg(st, card);
  const v = sicht(st, 'h');
  expect(v.phase).toBe(r === rounds ? 'over' : 'end');
  const fresh = st.log.slice(n);
  for (const e of fresh) buSays({ prev, v, fresh, me: 'h', seqd: false }, e);
  const hold = App.holdUntil - Date.now();
  // Das Zeichnen dauert 850 ms, erst danach kommen die kleinen Meldungen und mit ihnen der zweite Anstoß
  vi.setSystemTime(Date.now() + 850);
  vi.advanceTimersByTime(60);
  return {
    hold,
    spaet: Math.max(0, App.holdUntil - Date.now()),
    gross: emit.mock.calls.map(([, m]) => (m as { hold?: number }).hold),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  emit.mockClear();
  App.me = 'h';
  App.holdUntil = Date.now();
});

it('Rundenende: Das Blatt wartet auf die kleine und die große Meldung', () => {
  const { hold, spaet, gross } = ende('16', 1, 3);
  expect(hold).toBe(1900);
  expect(spaet, 'gezählt ab dem Erscheinen').toBe(1900);
  const [fertig, vorbei] = emit.mock.calls.map(([c, m]) => ({ ...(c as object), ...(m as object) }));
  // Der Spruch steht auf dem Blatt, in der kleinen Meldung hielte er es fast drei Sekunden auf
  expect(fertig).toMatchObject({ level: 'mid', taunt: '' });
  expect(vorbei).toMatchObject({ level: 'big', text: 'Runde 1 ist vorbei.' });
  expect(gross).toEqual([undefined, 250]);
});

it('Rundenende mit der +4: Auch die große Meldung hält das Blatt', () => {
  const { hold, gross } = ende('w4', 1, 3);
  expect(hold).toBe(1900);
  // Vorher zieht noch jemand die vier Karten
  expect(gross).toEqual([undefined, 250, 250]);
});

for (const [name, card, r, ffwd] of [
  ['Vorspulen', '16', 1, true],
  ['Vorspulen mit der +4', 'w4', 1, true],
  ['Partieende', '16', 3, false],
  ['Partieende mit der +4', 'w4', 3, false],
] as const)
  it(`${name}: Bunt hält nichts auf`, () => {
    const { hold, spaet, gross } = ende(card, r, 3, ffwd);
    expect([hold, spaet]).toEqual([0, 0]);
    expect(emit).toHaveBeenCalled();
    expect(gross.every((h) => h === undefined)).toBe(true);
  });

it('Partieende: Keine Meldung nennt Punkte oder das Schlusslicht', () => {
  ende('16', 3, 3);
  expect(JSON.stringify(emit.mock.calls.map(([, m]) => m as object))).not.toMatch(/Schlusslicht|Punkt|Runde 3/);
});

// Liegen hinten mehrere gleichauf, gibt es kein Schlusslicht. Der Spruch gilt dann dem Sieg
it.each([
  ['h', '28', '38', 'buWinSelf'],
  ['p1', '28', '38', 'buWinOther'],
  ['p1', '29', '38', 'buLoserSelf'],
  ['p2', '29', '38', 'buLoserOther'],
])('%s liest nach %s gegen %s: %s', (me, a, b, topf) => {
  const st = lage(['16', a, b], { r: 3 }, { rounds: 3 });
  leg(st, '16');
  App.me = me;
  const v = sicht(st, me);
  expect(v.phase).toBe('over');
  expect(buSheet(v)?.taunt?.text).toBe(topf);
});
