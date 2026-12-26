/* Rommé: Zeile am eigenen Platz und Lage für den Vorleser, je Fall eine (src/ui/romme/status.ts) */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { RO_SHEET } from '../../src/content/texts/romme-say';
import type { State } from '../../src/game/types';
import { App } from '../../src/ui/app';
import { roReset } from '../../src/ui/romme/logic';
import { roNote, roStatus } from '../../src/ui/romme/status';
import { act, lage, ok, sicht, zieh } from './romme-tisch';

const HAND = 'H4 H5 H6 S9 D9 C9 CK SK DK C4';
const note = (st: State, ich = 'h'): string => {
  Object.assign(App, { me: ich, role: ich === 'h' ? 'host' : 'guest', view: sicht(st, ich), zerHide: '' });
  return roNote(App.view!);
};
beforeEach(roReset);
afterAll(() => void Object.assign(App, { me: '', role: null, view: null, zerHide: '' }));

describe('roNote', () => {
  it('Ziehen, mit gesperrter Ablage anders', () => {
    expect(note(lage({ h: HAND }))).toBe('Zieh vom Stapel oder nimm die Ablage.');
    expect(note(lage({ h: HAND }, { late: true }))).toMatch(/^Zieh vom Stapel\. Die Ablage gibt es erst/);
    expect(note(lage({ h: HAND, open: ['h'] }, { late: true }))).toBe('Zieh vom Stapel oder nimm die Ablage.');
  });

  it('Auslegen: nichts, zu wenig, genug, schon offen', () => {
    const st = lage({ h: HAND });
    zieh(st, 'D5');
    expect(note(st)).toBe('Leg aus oder leg eine Karte ab.');
    ok(st, { type: 'rolay', cards: ['H4', 'H5', 'H6'] });
    expect(note(st)).toBe('15 von 30 Punkten');
    ok(st, { type: 'rolay', cards: ['S9', 'D9', 'C9'] });
    expect(note(st)).toBe('42 Punkte, das reicht. Leg eine Karte ab.');
    ok(st, { type: 'rodrop', card: 'D5' });
    expect(note(st)).toBe('');
  });

  it('Letzte Karte, getauschter Joker', () => {
    const st = lage({
      h: 'S6 C2 C3',
      open: ['h'],
      figs: [{ by: 'p1', k: 'run', c: ['S5', 'X1', 'S7'], at: 5 }],
      p1: 'D7 D8',
    });
    zieh(st, 'D5');
    expect(note(st)).toBe('Leg aus, leg an oder leg eine Karte ab.');
    ok(st, { type: 'roswap', f: 1, card: 'S6' });
    expect(note(st)).toBe('Der getauschte Joker muss in diesem Zug wieder raus.');
    const eine = lage({ h: 'S8', open: ['h'], figs: [{ by: 'p1', k: 'run', c: ['S5', 'S6', 'S7'], at: 5 }] });
    zieh(eine, 'D5');
    ok(eine, { type: 'roadd', f: 1, cards: ['S8'] });
    expect(note(eine)).toBe('Leg sie ab, dann hast du ausgemacht.');
  });

  it('Klopfen: anbieten, warten, und wer nicht mitspielt, liest nichts', () => {
    const st = lage({ h: HAND, p1: 'S2 S3', p2: 'S4 S5' }, { klopfen: true });
    expect(note(st, 'p1')).toBe('Willst du die Ablage? Dann klopf.');
    expect(act(st, 'p1', { type: 'roknock', card: 'D2' })).toBeNull();
    expect(note(st, 'p1')).toBe('Geklopft. Nimmt Mia vom Stapel, gehört sie dir.');
    expect(note(st, 'p2')).toBe('');
  });
});

describe('roStatus', () => {
  it('nennt, wer dran ist, und bietet dem Gastgeber an, für Abwesende zu spielen', () => {
    const st = lage({ h: HAND });
    note(st);
    expect(roStatus(App.view!)).toMatchObject({ tone: 'turn' });
    note(st, 'p1');
    expect(roStatus(App.view!)).toMatchObject({ tone: 'calm', main: expect.stringContaining('Mia') });
    st.turn = 1;
    st.players[1].online = false;
    note(st);
    expect(roStatus(App.view!).quick).toContain('data-act="skip"');
  });

  it('verrät am Ende nichts, bis der Packesel feststeht', () => {
    const st = lage({ h: 'S9', p1: 'D7 D8' });
    zieh(st, 'D5');
    st.phase = 'over';
    note(st);
    App.zerHide = 'p1';
    const s = roStatus(App.view!);
    expect(s.sub).toBe('Gleich steht fest, wer der Packesel ist.');
    expect(`${s.main} ${s.sub}`).not.toContain('P1');
  });

  it('Gewinner im Blatt mit richtigem Fall', () => {
    expect([0, 1, 12].map((n) => RO_SHEET.wins('Paul', false, n))).toEqual([
      'Paul gewinnt mit 0 Punkten.',
      'Paul gewinnt mit 1 Punkt.',
      'Paul gewinnt mit 12 Punkten.',
    ]);
  });
});
