/*
 * Rommé in der App: Über der Hand (`hinweis`) steht immer nur, was gerade besonders ist. Die übliche Erklärung zum Zug
 * steht allein in `status.unter`, die zeigt die App nur in den ersten drei Partien (Wahl des Users 26.12.2026).
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoAction } from '../../src/game/romme-typen';
import type { State } from '../../src/game/types';
import type { J } from '../../src/native/tisch/base';
import { romme } from '../../src/native/tisch/romme';
import { RO_UI } from '../../src/content/texts/romme-say';
import { App } from '../../src/ui/app';
import { roReset } from '../../src/ui/romme/logic';
import { act, lage, ok, sicht, zieh } from './romme-tisch';

const HAND = 'H4 H5 H6 S9 D9 C9 CK SK DK C4';
beforeEach(roReset);
afterAll(() => void Object.assign(App, { me: '', role: null, view: null, zerHide: '' }));

/** Zug von h, `vor` ist schon gezogen */
const zug = (st: State, ...a: RoAction[]): State => {
  zieh(st, 'D5');
  for (const x of a) ok(st, x);
  return st;
};
const reihe = { by: 'p1', k: 'run' as const, c: ['S5', 'S6', 'S7'], at: 5 };
const drei: RoAction = { type: 'rolay', cards: ['H4', 'H5', 'H6'] };
const klopfen = (): State => lage({ h: HAND, p1: 'S2 S3', p2: 'S4 S5' }, { klopfen: true });

interface Fall {
  name: string;
  st: () => State;
  text: string | RegExp;
  ich?: string;
}
const ueblich: Fall[] = [
  { name: 'draw', st: () => lage({ h: HAND }), text: 'Zieh vom Stapel oder nimm die Ablage.' },
  { name: 'drawLate', st: () => lage({ h: HAND }, { late: true }), text: /^Zieh vom Stapel\. Die Ablage gibt es erst/ },
  { name: 'lay', st: () => zug(lage({ h: HAND })), text: 'Leg aus oder leg eine Karte ab.' },
  { name: 'progress', st: () => zug(lage({ h: HAND }), drei), text: '15 von 30 Punkten' },
  {
    name: 'enough',
    st: () => zug(lage({ h: HAND }), drei, { type: 'rolay', cards: ['S9', 'D9', 'C9'] }),
    text: '42 Punkte, das reicht. Leg eine Karte ab.',
  },
  {
    name: 'add',
    st: () => zug(lage({ h: 'S8 C2 C3', open: ['h'], figs: [reihe], p1: 'D7 D8' })),
    text: 'Leg aus, leg an oder leg eine Karte ab.',
  },
];
const besonders: Fall[] = [
  {
    name: 'last',
    st: () => zug(lage({ h: 'S8', open: ['h'], figs: [reihe] }), { type: 'roadd', f: 1, cards: ['S8'] }),
    text: 'Leg sie ab, dann hast du ausgemacht.',
  },
  {
    name: 'joker',
    st: () =>
      zug(lage({ h: 'S6 C2 C3', open: ['h'], figs: [{ ...reihe, c: ['S5', 'X1', 'S7'] }], p1: 'D7 D8' }), {
        type: 'roswap',
        f: 1,
        card: 'S6',
      }),
    text: 'Der getauschte Joker muss in diesem Zug wieder raus.',
  },
  { name: 'mayKnock', st: klopfen, ich: 'p1', text: 'Willst du die Ablage? Dann klopf.' },
  {
    name: 'knocked',
    st: () => {
      const st = klopfen();
      expect(act(st, 'p1', { type: 'roknock', card: 'D2' })).toBeNull();
      return st;
    },
    ich: 'p1',
    text: 'Geklopft. Nimmt Mia vom Stapel, gehört sie dir.',
  },
];

function szene({ st, ich = 'h' }: Pick<Fall, 'st' | 'ich'>): { hinweis?: string; unter?: string; punkte?: string } {
  const v = sicht(st(), ich);
  Object.assign(App, { me: ich, role: ich === 'h' ? 'host' : 'guest', view: v, zerHide: '' });
  const s = romme.build(v).szene;
  const figuren = ((s.mitte as J).zonen as J[]).find((z) => z.id === 'figuren')!;
  return {
    hinweis: (s.hinweis as J | undefined)?.text as string,
    unter: (s.status as J).unter as string,
    punkte: (figuren.wert as J | undefined)?.text as string,
  };
}
const passt = (text: string | RegExp) => (typeof text === 'string' ? text : expect.stringMatching(text));

describe('Rommé: Zeile über der Hand in der App', () => {
  it.each(ueblich)('üblich, nur in status.unter: $name', (f) => {
    const s = szene(f);
    expect(s.unter).toEqual(passt(f.text));
    expect(s.hinweis).toBeUndefined();
  });

  it.each(besonders)('besonders, immer zu sehen: $name', (f) => {
    const s = szene(f);
    expect(s.hinweis).toEqual(passt(f.text));
    expect(s.unter).toEqual(passt(f.text));
  });

  it('Ab Runde 2 stehen meine Punkte am Platz, die der anderen neben ihrer Kartenzahl', () => {
    const stand = (r: number): unknown[] => {
      const st = lage({ h: HAND });
      Object.assign(st.ro!, { r, sum: { h: 45, p1: 12 } });
      const v = sicht(st, 'h');
      Object.assign(App, { me: 'h', role: 'host', view: v, zerHide: '' });
      const p = (romme.build(v).szene.plaetze as J[]).map((x) => [(x.wert as J).text, x.kurz]);
      return [p[0], p[1]];
    };
    const st = lage({ h: HAND });
    const [ich, p1] = ['h', 'p1'].map((id) => RO_UI.cards(st.ro!.P[id].length));
    expect(stand(1)).toEqual([
      [ich, undefined],
      [p1, p1],
    ]);
    expect(stand(2)).toEqual([
      ['45 Punkte', undefined],
      [p1, `${p1}, 12 Punkte`],
    ]);
  });

  it('Punkte an den Figuren: Die App zeigt sie vor status.unter, also sagen sie selbst, ob es reicht (RH1)', () => {
    const neun: RoAction = { type: 'rolay', cards: ['S9', 'D9', 'C9'] };
    expect(szene({ st: () => zug(lage({ h: HAND })) }).punkte).toBeUndefined();
    expect(szene({ st: () => zug(lage({ h: HAND }), drei) }).punkte).toBe('15 von 30 Punkten');
    expect(szene({ st: () => zug(lage({ h: HAND }), drei, neun) }).punkte).toBe('42 Punkte, das reicht.');
    // Nach dem ersten Auslegen zählt die Grenze nicht mehr, auch wenn wieder etwas Neues liegt
    const st = zug(lage({ h: HAND, open: ['h'] }), drei);
    expect(st.ro!.pts).toBe(15);
    expect(szene({ st: () => st }).punkte).toBeUndefined();
  });
});

it('letzte Karte: Das Etikett ist kurz, der Vorleser nennt sie nur einmal', () => {
  const st = lage({ h: 'S8 S9', p1: 'CK', p2: 'H4 H5' }, { rounds: 3 });
  const v = (App.view = sicht(st, (App.me = 'h')));
  const { plaetze } = romme.build(v).szene as { plaetze: { id: string; sag: string; etikett?: { text: string } }[] };
  const p1 = plaetze.find((p) => p.id === 'p1')!;
  expect([p1.etikett?.text, p1.sag]).toEqual(['1 Karte', '1 Karte']);
});
