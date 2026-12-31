/*
 * Schocken in der App: Am eigenen Platz (`hinweis`) steht immer, was gerade besonders ist. Die übliche Erklärung zum Zug
 * steht allein in `status.unter`, die zeigt die App nur in den ersten drei Partien (Wahl des Users 26.12.2026).
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const emit = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (o) => ({ ...(await o<object>()), emit }));

import { act } from '../../src/game/actions';
import { addPlayer, newState, sanitizeRules } from '../../src/game/state';
import type { ScState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J } from '../../src/native/tisch/base';
import { schocken } from '../../src/native/tisch/schocken';
import { RESULT } from '../../src/content/texts/ui-docs';
import { App } from '../../src/ui/app';
import '../../src/ui/schocken/index';
import { SC, scReset } from '../../src/ui/schocken/logic';
import { liftSay } from '../../src/ui/schocken/say';
import { scSheet } from '../../src/ui/schocken/sheet';
import { rngF } from './helpers';

beforeEach(scReset);
afterAll(() => {
  scReset();
  Object.assign(App, { me: '', role: null, view: null, zerHide: '' });
});

/** Vier Leute, h ist dran und hat noch nicht geworfen, alle haben Deckel in der Mitte */
function lage(more: Partial<ScState> = {}, turn = 0): State {
  const st = newState('h', 'Mia');
  st.game = 'schocken';
  st.rules = sanitizeRules({ turnSecs: 0, seats: 4 }, st.rules);
  for (let i = 1; i < 4; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rngF(2))).toBeNull();
  const S = st.sc!;
  // Wer vor der Person am Zug sitzt, hat schon gewürfelt
  for (const id of S.order.slice(0, S.order.indexOf(st.players[turn].id))) S.cups[id] = { d: [1, 2, 4], n: 1 };
  Object.assign(S, more);
  st.turn = turn;
  return st;
}
const wurf = { dice: [6, 6, 2], held: [false, false, false], fix: [] };

interface Fall {
  name: string;
  st: () => State;
  text: string;
}
const ueblich: Fall[] = [
  {
    name: 'first',
    st: () => lage(),
    text: 'Du beginnst. Mit deinen Würfen gibst du vor, wie oft alle dürfen.',
  },
  { name: 'roll', st: () => lage({ max: 2 }), text: 'Du hast 2 Würfe, der letzte bleibt unter dem Becher.' },
  { name: 'jemand wirft', st: () => lage({ ...wurf, roll: 1, max: 3 }, 2), text: 'P2 hat 1 von 3 Würfen.' },
  { name: 'max', st: () => lage({ max: 2 }, 2), text: 'Alle haben höchstens 2 Würfe' },
];
const MUST = 'Sechsen gedreht. Jetzt musst du nochmal werfen.';
const FINALE = 'Finale zwischen dir und P2.';
const SAFE = 'Du hast keine Deckel mehr und bist fein raus.';
const besonders: (Fall & { unter?: string })[] = [
  { name: 'must', st: () => lage({ ...wurf, roll: 1, must: true }), text: MUST },
  {
    name: 'mein Wurf',
    st: () => lage({ ...wurf, roll: 1 }),
    text: '6-6-2, 1 Deckel',
    unter: 'Rauslegen und nochmal werfen oder stehen lassen.',
  },
  {
    name: 'Straße, der nächste Wurf ist der letzte',
    st: () => lage({ ...wurf, dice: [4, 6, 5], roll: 2 }),
    text: 'Straße, 2 Deckel',
    unter: 'Rauslegen und nochmal werfen oder stehen lassen. Der nächste Wurf bleibt unter dem Becher.',
  },
  { name: 'only', st: () => lage({ max: 1 }), text: 'Du hast einen Wurf und er bleibt unter dem Becher.' },
  {
    name: 'Finale, ich spiele mit',
    st: () => lage({ half: 3, lost: ['h', 'p2'] }, 2),
    text: FINALE,
  },
  {
    name: 'Finale, ich schaue zu',
    st: () => lage({ half: 3, lost: ['p1', 'p2'] }, 2),
    text: 'Finale zwischen P1 und P2.',
  },
  {
    name: 'Finale, während jemand wirft',
    st: () => lage({ ...wurf, half: 3, lost: ['h', 'p2'], roll: 1, max: 3 }, 2),
    text: FINALE,
    unter: 'P2 hat 1 von 3 Würfen.',
  },
  {
    name: 'fein raus',
    st: () => lage({ pot: 0, P: { h: 0, p1: 5, p2: 5, p3: 3 } }, 2),
    text: SAFE,
  },
  {
    name: 'fein raus, während jemand wirft',
    st: () => lage({ ...wurf, pot: 0, P: { h: 0, p1: 5, p2: 5, p3: 3 }, roll: 1, max: 3 }, 2),
    text: SAFE,
    unter: 'P2 hat 1 von 3 Würfen.',
  },
];

function szene(st: State): { hinweis?: string; unter?: string } {
  const v = viewFor(st, 'h');
  Object.assign(App, { me: 'h', role: 'host', view: v, zerHide: '' });
  const s = schocken.build(v).szene;
  return { hinweis: (s.hinweis as J | undefined)?.text as string, unter: (s.status as J).unter as string };
}

describe('Schocken: Zeile am eigenen Platz in der App', () => {
  it.each(ueblich)('üblich, nur in status.unter: $name', ({ st, text }) => {
    const s = szene(st());
    expect(s.unter).toBe(text);
    expect(s.hinweis).toBeUndefined();
  });

  it.each(besonders)('besonders, immer zu sehen: $name', ({ st, text, unter }) => {
    const s = szene(st());
    expect(s.hinweis).toBe(text);
    expect(s.unter).toBe(unter ?? text);
  });

  it('4-5-6 mit rausgelegter Sechs ist keine Straße mehr, im Flug steht nichts da', () => {
    const st = lage({ ...wurf, dice: [4, 6, 5], held: [false, true, false], fix: [1], roll: 2 });
    expect(szene(st).hinweis).toBe('6-5-4, 1 Deckel');
    SC.land = true;
    expect(szene(st).hinweis).toBeUndefined();
    SC.land = false;
  });

  it('Wer Deckel bekommt, erfährt, warum und für welchen Wurf, bei den anderen bleibt es kurz', () => {
    const v = viewFor(lage(), 'h');
    Object.assign(App, { me: 'h', role: 'host', view: v, zerHide: '' });
    const w = { h: { d: [2, 2, 1], n: 1 }, p1: { d: [3, 1, 1], n: 1, one: true }, p2: { d: [2, 3, 5], n: 2 } };
    const sagt = (hi: string, lo: string, n: number): unknown => {
      emit.mockReset();
      const e = { k: 'sclift', n, half: 1, r: 1, m: 2, w, hi, lo, c: 3 } as unknown as Parameters<typeof liftSay>[1];
      liftSay({ prev: v, v, fresh: [e], me: 'h', seqd: false }, e);
      return emit.mock.lastCall?.[1];
    };
    expect(sagt('p1', 'h', 9001)).toMatchObject({
      pid: 'h',
      mine: 'liegst am niedrigsten, 3 Deckel für Schock 3 von P1',
    });
    expect(sagt('p1', 'p2', 9002)).toMatchObject({ pid: 'p2', text: 'bekommt 3 Deckel' });
  });

  it('RH2: Machen es nur noch KIs unter sich aus, steht da, dass vorgespult werden kann', () => {
    const st = lage({ half: 3, lost: ['p1', 'p2'] }, 2);
    for (const p of st.players) if (p.id !== 'h') p.bot = true;
    const v = viewFor(st, 'h');
    Object.assign(App, { me: 'h', role: 'guest', view: v, zerHide: '' });
    const s = schocken.build(v).szene;
    expect((s.hinweis as J).text).toBe(RESULT.botsOnly(false));
    expect((s.status as J).unter).toBe('Finale zwischen KI P1 und KI P2.');
    // Spiele ich selbst im Finale, bleibt es bei dem Satz dazu
    st.sc!.lost = ['h', 'p2'];
    expect(szene(st).hinweis).toBe('Finale zwischen dir und KI P2.');
  });

  it('Blatt vor dem Finale: Wer selbst spielt, liest „du gegen“', () => {
    const st = lage({ half: 2, lost: ['h', 'p2'] });
    st.phase = 'end';
    const lead = (me: string): string | undefined => {
      const v = viewFor(st, me);
      Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', view: v, zerHide: '' });
      return scSheet(v)?.lead;
    };
    expect(lead('h')).toBe('Das Finale spielst du gegen P2, alle anderen schauen zu.');
    expect(lead('p1')).toBe('Das Finale spielen Mia und P2, alle anderen schauen zu.');
    st.sc!.P = { h: 0, p2: 13 };
    expect(lead('h')).toBe('Das Finale spielst du gegen P2.');
  });

  it('beim Lüften und nach der Hälfte steht nichts da', () => {
    const st = lage({ half: 3, lost: ['h', 'p2'] }, 2);
    st.phase = 'end';
    expect(szene(st).hinweis).toBeUndefined();
    st.phase = 'play';
    const prev = viewFor(st, 'h');
    const L = { half: 3, r: st.sc!.r, m: 3, w: {}, hi: 'h', lo: 'p2', c: 1 } as unknown as NonNullable<ScState['lift']>;
    SC.show = { L, prev, step: 1, at: { lead: 0, cup: 0, up: 0, ms: 0 } } as unknown as typeof SC.show;
    expect(szene(st).hinweis).toBeUndefined();
  });
});

it('General: Das Etikett am Platz ist kurz, der Vorleser nennt ihn ganz', () => {
  const st = lage({ cups: { p1: { d: [3, 3, 3], n: 1, one: true } } });
  Object.assign(App, { me: 'h', role: 'host', view: viewFor(st, 'h'), zerHide: '' });
  const p1 = (schocken.build(App.view!).szene.plaetze as J[]).find((p) => p.id === 'p1')!;
  expect([(p1.etikett as J).text, p1.sag]).toEqual(['3er-General', '0 Deckel, Dreier-General, 3-3-3']);
});
