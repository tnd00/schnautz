/*
 * Notbremse in Zieh Vier und Mau-Mau: Sie wird vorher angesagt, der Hinweis in der App zählt mit, und am Ergebnis steht,
 * warum Schluss war (Person 8 verlor 200 Coins und wusste es nicht)
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const emit = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (o) => ({ ...(await o<object>()), emit }));
vi.mock('../../src/ui/sound', async (o) => ({ ...(await o<object>()), sfx: vi.fn() }));

import { buMoves } from '../../src/game/bunt';
import { mmBrake } from '../../src/game/maumau';
import { addLog } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import type { J } from '../../src/native/tisch/base';
import { bunt } from '../../src/native/tisch/bunt';
import { maumau } from '../../src/native/tisch/maumau';
import { App } from '../../src/ui/app';
import '../../src/ui/bunt/index';
import '../../src/ui/maumau/index';
import { buSays } from '../../src/ui/bunt/say';
import { buSheet } from '../../src/ui/bunt/sheet';
import { mmSays } from '../../src/ui/maumau/say';
import { mmSheet } from '../../src/ui/maumau/sheet';
import * as B from './bunt-tisch';
import * as M from './maumau-tisch';

const SPIELE = [
  {
    name: 'Zieh Vier',
    zuege: buMoves(3, { draw: false } as Parameters<typeof buMoves>[1]),
    kopf: 55,
    /** h legt und behält drei Karten */
    lage: (rounds: number): State => B.lage(['11 12 22 33', '13 14 24', '18 19 35'], {}, { rounds }),
    leg: (st: State): void => B.leg(st, '11'),
    stand: (st: State): { n: number; stuck: number } => st.bu!,
    zwei: (st: State): void => void (st.bu!.P.h = ['u11:0', 'u22:0']),
    eine: (st: State): void => void Object.assign(st.bu!, { P: { ...st.bu!.P, h: ['u11:0'] }, ruf: ['h'] }),
    sicht: B.sicht,
    says: buSays,
    szene: (v: View): J => bunt.build(v).szene as unknown as J,
    blatt: buSheet,
    halt: 'bustop' as const,
  },
  {
    name: 'Mau-Mau',
    zuege: 3 * mmBrake(3),
    kopf: 45,
    lage: (rounds: number): State => M.lage(['H10 HK C9 S10', 'HD D9 C10', 'HA D10 SK'], { pile: 'H9' }, { rounds }),
    leg: (st: State): void => M.leg(st, 'H10'),
    stand: (st: State): { n: number; stuck: number } => st.mm!,
    zwei: (st: State): void => void (st.mm!.P.h = ['H10', 'S10']),
    eine: (st: State): void => void Object.assign(st.mm!, { P: { ...st.mm!.P, h: ['H10'] }, mau: ['h'] }),
    sicht: M.sicht,
    says: mmSays,
    szene: (v: View): J => maumau.build(v).szene as unknown as J,
    blatt: mmSheet,
    halt: 'mmstop' as const,
  },
];

let code = 0;
beforeEach(() => {
  vi.useFakeTimers();
  emit.mockClear();
  Object.assign(App, { me: 'h', role: 'guest', code: `NB${++code}`, zerHide: '' });
});

describe.each(SPIELE)('$name', (S) => {
  /** h legt, alle neuen Einträge laufen durch die Meldungen. Gibt die großen zurück */
  const zug = (st: State): { title?: string; sub?: string; text?: string }[] => {
    const prev = S.sicht(st, 'h');
    const ab = st.log.at(-1)?.n ?? 0;
    S.leg(st);
    const v = S.sicht(st, 'h');
    App.view = v;
    const fresh = st.log.filter((e) => e.n > ab);
    emit.mockClear();
    for (const e of fresh) S.says({ prev, v, fresh, me: 'h', seqd: false }, e);
    return emit.mock.calls.filter(([c]) => (c as J).level === 'big').map(([, m]) => m as { title?: string });
  };
  const hinweis = (st: State): unknown => {
    const v = S.sicht(st, 'h');
    App.view = v;
    return (S.szene(v).hinweis as J | undefined)?.text;
  };

  it('zwei Züge je Person vorher kommt die Ansage, genau einmal', () => {
    const st = S.lage(1);
    S.stand(st).n = S.zuege - 8;
    expect(zug(st), 'noch sieben').toEqual([]);
    const neu = S.lage(1);
    S.stand(neu).n = S.zuege - 7;
    expect(zug(neu)).toMatchObject([
      { title: 'Gleich wird gezählt!', sub: 'Noch 6 Züge für alle zusammen.', text: 'Noch 6 Züge, dann wird gezählt.' },
    ]);
    // Derselbe Schub noch einmal, etwa nach einem Funkloch
    const v = S.sicht(neu, 'h');
    emit.mockClear();
    S.says({ prev: S.sicht(S.lage(1), 'h'), v, fresh: neu.log, me: 'h', seqd: false }, neu.log.at(-1)!);
    expect(JSON.stringify(emit.mock.calls)).not.toContain('Gleich wird gezählt');
  });

  it('danach zählt der Hinweis mit bis eins, und was man tun muss, geht vor', () => {
    const st = S.lage(1);
    S.stand(st).n = S.zuege - 7;
    expect(hinweis(st)).toBeUndefined();
    S.stand(st).n = S.zuege - 6;
    expect(hinweis(st)).toBe('Noch 6 Züge, dann wird gezählt.');
    S.stand(st).n = S.zuege - 1;
    expect(hinweis(st)).toBe('Noch 1 Zug, dann wird gezählt.');
    // Was gerade passt, steht weiter darunter
    expect((S.szene(S.sicht(st, 'h')).status as J).unter).toBeTruthy();
    S.zwei(st);
    expect(hinweis(st)).toMatch(/„|[Rr]uf/);
    expect(hinweis(st)).not.toContain('gezählt');
  });

  it.each([1, 3])('am Ende stehen Meldung und Grund da, Runden: %i', (rounds) => {
    const st = S.lage(rounds);
    S.stand(st).n = S.zuege - 1;
    const gross = zug(st);
    expect(st.phase).toBe(rounds === 1 ? 'over' : 'end');
    expect(gross).toMatchObject([
      { title: 'Schluss, jetzt wird gezählt!', sub: `${S.kopf} Züge pro Kopf, das reicht.` },
    ]);
    const lead = S.blatt(App.view!)!.lead!;
    expect(lead).toMatch(new RegExp(`^Schluss nach ${S.kopf} Zügen pro Kopf\\. .+`));
    if (rounds === 3) expect(lead).toContain('Noch 2 Runden.');
    // Dieselbe Zeile bekommt die App, zwischen zwei Runden erst nach den Meldungen
    App.holdUntil = 0;
    expect((S.szene(App.view!).ergebnis as J).text).toBe(lead);
    // Ging gar nichts mehr, steht das da
    const e = st.log.find((x) => x.k === S.halt)!;
    Object.assign(e, { how: 'stuck' });
    expect(S.blatt(S.sicht(st, 'h'))!.lead).toMatch(/^Niemand konnte mehr legen oder ziehen\./);
  });

  it('zweite Partie am selben Tisch: Die Notbremse der ersten steht nicht mehr am Ergebnis', () => {
    const st = S.lage(1);
    addLog(st, { k: S.halt, how: 'brake' });
    addLog(st, { k: 'game', g: 2, game: st.game });
    S.stand(st).n = 3;
    S.eine(st);
    S.leg(st);
    expect(st.phase).toBe('over');
    App.view = S.sicht(st, 'h');
    expect(S.blatt(App.view)!.lead).not.toMatch(/Schluss nach|Niemand konnte/);
  });

  it('beim Vorspulen und ohne Notbremse bleibt es still', () => {
    const st = S.lage(1);
    addLog(st, { k: 'ffwd', p: 'h' });
    S.stand(st).n = S.zuege - 7;
    expect(JSON.stringify(zug(st))).not.toContain('Gleich wird gezählt');
  });
});
