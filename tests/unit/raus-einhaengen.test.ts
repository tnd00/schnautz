/*
 * Rausschmiss, Einhängen in den gemeinsamen Kern: Coins, offene Tische, Prüfung beim Gast, Uhr, Pausen und Momente.
 * Die Regeln selbst prüfen raus.test.ts und raus-faelle.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { AFK_LIMIT, clockTurn, countTimeout, raShowMs } from '../../src/game/clock';
import { RA_SHOW } from '../../src/game/constants';
import { openRulesReject, ruleTags } from '../../src/game/games';
import { newMomente } from '../../src/game/lazy-games';
import { countMomente } from '../../src/game/momente';
import { RA_FULL, raMoves, raOf, raRules } from '../../src/game/raus';
import { abortRanking } from '../../src/game/abort';
import { lobbyFromView } from '../../src/game/flow';
import { addLog, addPlayer, newState, sanitizeRules } from '../../src/game/state';
import type { LogEntry, Rules, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeView } from '../../src/net/sanitize-view';
import { gameSettingsDoc } from '../../src/ui/render/gamesettings-doc';
import { bodyHTML } from '../../src/ui/render/gamesettings-sheet';
import { rulesDoc } from '../../src/ui/render/rules-doc';
import games from '../../src/content/games.json' with { type: 'json' };
import gamesEn from '../../src/content/games.en.json' with { type: 'json' };
import taunts from '../../src/content/taunts/raus.json' with { type: 'json' };
import tauntsEn from '../../src/content/taunts/raus.en.json' with { type: 'json' };
import { rngF } from './helpers';

const COINS = { open: true, stake: 100 } as const;
const regeln = (r: object, old?: Rules): Rules => sanitizeRules(r, old, 'raus');

/** Tisch zu dritt, Anwürfeln schon vorbei */
function tisch(seed = 5): State {
  const rng = rngF(seed);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'raus' }, rng);
  addPlayer(st, 'a', 'Lena');
  addPlayer(st, 'b', 'Tom');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  while (raOf(st)!.s) expect(act(st, st.players[st.turn].id, { type: 'raroll' }, rng)).toBeNull();
  return st;
}

describe('Regeln', () => {
  it('um Coins ist Rauswerfen Pflicht, wird gemeldet, zählt aber nicht als Sonderregel', () => {
    const r = regeln(COINS);
    expect(r.ra).toMatchObject({ zwang: true, figs: 3 });
    expect(ruleTags(r, 'raus')).toEqual(['ra.zwang']);
    // Ohne Premium ist keine Sonderregel erlaubt, der Tisch um Coins geht trotzdem auf
    expect(openRulesReject(r, 'raus', 0)).toBeNull();
    expect(openRulesReject(regeln({ ...COINS, ra: { figs: 4 } }), 'raus', 0)?.e).toBe('open.rules');
    // Ohne Einsatz ist es eine Sonderregel wie jede andere
    expect(openRulesReject(regeln({ open: true, ra: { zwang: true } }), 'raus', 0)?.e).toBe('open.rules');
  });

  it('die Pflicht greift auch, wenn der Einsatz später kommt, lässt sich nicht abschalten und geht mit ihm', () => {
    const offen = regeln({ open: true });
    expect(offen.ra.zwang).toBe(false);
    const coins = regeln(COINS, offen);
    expect(coins.ra.zwang).toBe(true);
    expect(regeln({ ra: { zwang: false } }, coins).ra.zwang).toBe(true);
    const zu = regeln({ open: false }, coins);
    expect(zu.stake).toBeUndefined();
    expect(zu.ra.zwang).toBe(false);
  });

  it('mit zwei Figuren geht es nie um Coins, und drei Zusatzregeln gibt es nur privat', () => {
    expect(regeln({ ...COINS, ra: { figs: 2 } }).ra.figs).toBe(3);
    expect(regeln({ ra: { figs: 2 } }).ra.figs).toBe(2);
    expect(regeln({ ra: { figs: 7 } }).ra.figs).toBe(3);
    const alle = regeln({ ra: { haus: true, tor: true, sechs: true } });
    expect(alle.ra).toMatchObject({ haus: true, tor: true, sechs: true });
    expect(regeln({ open: true }, alle).ra).toMatchObject({ haus: false, tor: false, sechs: false });
  });
});

it('der Schalter ist um Coins gesperrt und nennt den Grund, sonst nicht', () => {
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'raus' }, rngF(1));
  const zwang = () => gameSettingsDoc(viewFor(st, 'h')).items.find((i) => i.key === 'ra.zwang');
  expect(zwang()).toMatchObject({ value: false });
  expect(zwang()?.locked).toBeUndefined();
  st.rules = regeln(COINS, st.rules);
  expect(zwang()).toMatchObject({ value: true, locked: expect.stringContaining('Coins') });
  expect(gameSettingsDoc(viewFor(st, 'h')).reset).toEqual({});
  expect(bodyHTML(st.rules, 'raus', true, false)).toMatch(/data-rarule="zwang" checked disabled/);
});

describe('Gast prüft die Ansicht', () => {
  it('eine echte geht durch, jede außerhalb der Grenzen nicht', () => {
    expect(sanitizeView(viewFor(tisch(), 'a'))).toBe(true);
    const kaputt: ((s: Record<string, unknown> & { P: Record<string, unknown> }) => void)[] = [
      (s) => (s.L = 17),
      (s) => (s.W = 20),
      (s) => (s.W = 24.5),
      (s) => (s.d = 7),
      (s) => (s.left = 4),
      (s) => (s.P.h = [-2, 0, 0]),
      (s) => (s.P.h = [0]),
      (s) => (s.P.h = [0, 0, 99]),
      (s) => delete s.P.h,
      (s) => (s.P.x = [0, 0, 0]),
      (s) => (s.ids = ['h', 'h', 'a']),
      (s) => (s.ids = ['h']),
      (s) => (s.s = { ids: ['h'], d: { h: 9 } }),
    ];
    for (const f of kaputt) {
      const v = structuredClone(viewFor(tisch(), 'a'));
      f(v.ra as never);
      expect(sanitizeView(v), String(f)).toBe(false);
    }
  });
});

describe('Uhr', () => {
  it('jeder Wurf und jeder Zug bekommt eine neue Uhr', () => {
    const st = tisch();
    const vor = clockTurn(st).key;
    st.ra!.t++;
    expect(clockTurn(st).key).not.toBe(vor);
  });

  it('abwesend wird nur, wer gleich beim ersten Wurf nicht da ist', () => {
    const lauf = (neu: boolean): boolean => {
      const st = tisch();
      for (let i = 0; i < AFK_LIMIT; i++) {
        const from = st.n;
        addLog(st, { k: 'raroll', p: 'a', x: 6, ...(neu ? { neu: true as const } : {}) });
        countTimeout(st, 'a', from, false);
      }
      return !!st.players.find((p) => p.id === 'a')!.away;
    };
    expect(lauf(true)).toBe(true);
    expect(lauf(false)).toBe(false);
  });

  it('wartet Würfel, Laufen und Rauswurf ab', () => {
    const ms = (...e: object[]): number => raShowMs(e as LogEntry[]);
    expect(ms({ k: 'raroll', p: 'a', x: 3 })).toBe(RA_SHOW.roll);
    expect(ms({ k: 'raroll', p: 'a', x: 3, o: true })).toBe(RA_SHOW.roll + RA_SHOW.open);
    expect(ms({ k: 'ramove', p: 'a', i: 0, v: 2, z: 6 })).toBe(4 * RA_SHOW.step);
    // Von zu Hause aufs Tor ist es ein Schritt
    expect(ms({ k: 'ramove', p: 'a', i: 0, v: -1, z: 0 })).toBe(RA_SHOW.step);
    expect(ms({ k: 'ramove', p: 'a', i: 0, v: 2, z: 3, to: 'b' })).toBe(RA_SHOW.step + RA_SHOW.kick);
    expect(ms({ k: 'chat', p: 'a' })).toBe(0);
  });
});

describe('Momente', () => {
  const zaehl = (zuege: [string | null, object][]): Record<string, number> => {
    const st = tisch();
    st.mo = newMomente(st.n);
    for (const [wer, e] of zuege) {
      const vor = st.n;
      addLog(st, e as never);
      countMomente(st, wer, vor);
    }
    return st.mo.n.a ?? {};
  };
  const wurf = (o = {}): object => ({ k: 'raroll', p: 'a', x: 4, neu: true, ...o });
  const raus = (o = {}): object => ({
    k: 'ramove',
    p: 'a',
    i: 0,
    v: 1,
    z: 5,
    to: 'b',
    j: 0,
    at: 9,
    rest: 20,
    cnt: 1,
    ...o,
  });

  it('vor der Haustür heißt höchstens sechs Schritte, jeder Moment zählt einmal je Partie', () => {
    expect(
      zaehl([
        ['a', wurf()],
        ['a', raus()],
      ]),
    ).toEqual({});
    expect(
      zaehl([
        ['a', wurf()],
        ['a', raus({ rest: 6 })],
      ]),
    ).toEqual({ tuer: 1 });
    expect(
      zaehl([
        ['a', wurf()],
        ['a', raus({ rest: 7 })],
      ]),
    ).toEqual({});
    const alles = raus({ rest: 2, rache: true, cnt: 2 });
    expect(
      zaehl([
        ['a', wurf()],
        ['a', alles],
        ['a', wurf()],
        ['a', alles],
      ]),
    ).toEqual({ tuer: 1, rache: 1, doppel: 1 });
  });

  it('hat die KI gewürfelt oder gezogen, zählt der ganze Zug nicht, der nächste wieder', () => {
    const tuer = raus({ rest: 3 });
    expect(
      zaehl([
        [null, wurf()],
        ['a', tuer],
      ]),
    ).toEqual({});
    expect(
      zaehl([
        ['a', wurf()],
        [null, tuer],
      ]),
    ).toEqual({});
    expect(
      zaehl([
        [null, wurf()],
        ['a', wurf({ neu: undefined })],
        ['a', tuer],
      ]),
    ).toEqual({});
    expect(
      zaehl([
        [null, wurf()],
        ['a', wurf()],
        ['a', tuer],
      ]),
    ).toEqual({ tuer: 1 });
    // Der einzige Zug lief nach drei Sekunden allein, gewürfelt hat aber die Person
    expect(
      zaehl([
        ['a', wurf()],
        [null, { ...tuer, auto: true }],
      ]),
    ).toEqual({ tuer: 1 });
  });
});

it('die Anleitung nennt den halben Weg ab derselben Zahl wie die Regeln', () => {
  expect(RA_FULL).toBe(4);
  expect(JSON.stringify(rulesDoc('raus', null))).toMatch(/Bis zu viert .* ab fünf Leuten/);
});

it('nichts am Spiel klingt nach der bekannten Marke', () => {
  const texte = [rulesDoc('raus', null), taunts, tauntsEn, games.raus, gamesEn.raus].map((x) => JSON.stringify(x));
  for (const t of texte) expect(t).not.toMatch(/ärger|annoy|mensch|pachisi|parcheesi|sorry/i);
});

it('Abbruch: Wer weiter ist, steht vorn', () => {
  const st = tisch();
  const S = raOf(st)!;
  S.P = { h: [3, -1, -1], a: [20, 5, -1], b: [-1, -1, -1] };
  // Wer abbricht, wird Letzter
  expect(abortRanking(st, 'b').map(([id, place]) => [id, place])).toEqual([
    ['a', 1],
    ['h', 2],
    ['b', 3],
  ]);
  expect(raMoves(S, raRules(st), 'b', 6)).toHaveLength(1);
});

it('Abbruch um Coins: Mehr Figuren im Ziel schlagen mehr Felder, beim Gastgeber wie beim Nachfolger', () => {
  const st = tisch();
  st.rules = regeln(COINS, st.rules);
  // a 102 Felder und keine im Ziel, b 36 und eine
  raOf(st)!.P = { h: [3, -1, -1], a: [35, 34, 33], b: [36, -1, -1] };
  const v = JSON.parse(JSON.stringify(viewFor(st, 'a'))) as View;
  expect(sanitizeView(v)).toBe(true);
  expect(act(st, 'h', { type: 'tolobby' })).toBeNull();
  for (const t of [st, lobbyFromView(v, 'a')]) {
    const e = t.log.filter((x) => x.k === 'abort').at(-1) as Extract<LogEntry, { k: 'abort' }>;
    expect(e.rk?.map(([id, place]) => [id, place])).toEqual([
      ['b', 1],
      ['a', 2],
      ['h', 3],
    ]);
  }
});
