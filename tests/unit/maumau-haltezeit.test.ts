/*
 * Nach der Runde wartet das Blatt auf die Meldungen (App.holdUntil und `hold`). Beim Vorspulen gibt es keins und am
 * Partieende führt die Zeremonie, dort darf Mau-Mau nichts verzögern.
 */
import { beforeEach, expect, it, vi } from 'vitest';

const emit = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), emit }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn() }));

import { addLog } from '../../src/game/state';
import { App } from '../../src/ui/app';
import { mmSays } from '../../src/ui/maumau/say';
import { lage, leg, sicht } from './maumau-tisch';

/** h legt die letzte Karte in Runde `r` von `rounds`, danach laufen alle neuen Einträge durch die Meldungen */
function ende(
  card: string,
  r: number,
  rounds: number,
  ffwd = false,
): { hold: number; spaet: number; gross: unknown[] } {
  const st = lage([card, 'C10 S7', 'D8 SA'], { pile: `${card[0]}9`, r }, { rounds });
  if (ffwd) addLog(st, { k: 'ffwd', p: 'h' });
  const prev = sicht(st, 'h');
  const n = st.log.length;
  leg(st, card);
  const v = sicht(st, 'h');
  expect(v.phase).toBe(r === rounds ? 'over' : 'end');
  const fresh = st.log.slice(n);
  for (const e of fresh) mmSays({ prev, v, fresh, me: 'h', seqd: false }, e);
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
  const { hold, spaet, gross } = ende('HK', 1, 3);
  expect(hold).toBe(1900);
  expect(spaet, 'gezählt ab dem Erscheinen').toBe(1900);
  const [fertig, vorbei] = emit.mock.calls.map(([c, m]) => ({ ...(c as object), ...(m as object) }));
  // Der Spruch steht auf dem Blatt, in der kleinen Meldung hielte er es fast drei Sekunden auf
  expect(fertig).toMatchObject({ level: 'mid', taunt: '' });
  expect(vorbei).toMatchObject({ level: 'big', text: 'Runde 1 ist vorbei.' });
  expect(gross).toEqual([undefined, 250]);
});

it('Rundenende mit dem Buben: Auch die große Meldung hält das Blatt', () => {
  const { hold, gross } = ende('HB', 1, 3);
  expect(hold).toBe(1900);
  expect(gross).toEqual([250, 250]);
});

for (const [name, card, r, ffwd] of [
  ['Vorspulen', 'HK', 1, true],
  ['Vorspulen mit dem Buben', 'HB', 1, true],
  ['Partieende', 'HK', 3, false],
  ['Partieende mit dem Buben', 'HB', 3, false],
] as const)
  it(`${name}: Mau-Mau hält nichts auf`, () => {
    const { hold, spaet, gross } = ende(card, r, 3, ffwd);
    expect([hold, spaet]).toEqual([0, 0]);
    expect(emit).toHaveBeenCalled();
    expect(gross.every((h) => h === undefined)).toBe(true);
  });

it('Partieende: Keine Meldung nennt Punkte oder den Hamster', () => {
  ende('HK', 3, 3);
  const text = JSON.stringify(emit.mock.calls.map(([, m]) => m as object));
  expect(text).not.toMatch(/Hamster|Punkt|Runde 3/);
});
