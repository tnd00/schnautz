/*
 * Gier beim Gastgeber und beim Gast: eine Uhr je Entscheidung, ein Ablauf nimmt offene Wahl und Pflichtkarten mit. Um
 * Coins samt Abbruch und Gleichstand. Jede Ansicht und jeder Stand kommt unverändert durch
 * die Prüfung. Die Momente für die Herausforderungen zählen nur, was jemand selbst getan hat.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GI_LOG } from '../../src/content/texts/gier';
import { botDecide } from '../../src/bots/index';
import { linesGame } from '../../src/bots/lines';
import { abortRanking } from '../../src/game/abort';
import { act } from '../../src/game/actions';
import { clockTurn, giShowMs } from '../../src/game/clock';
import { autoNextMs, DEFAULT_RULES, GI_BRAKE, GI_SHOW } from '../../src/game/constants';
import { lobbyFromView } from '../../src/game/flow';
import { forCoins, GAME_INFO, GAMES, ruleTags } from '../../src/game/games';
import { giAll } from '../../src/game/gier-karten';
import type { GiSeat } from '../../src/game/gier-typen';
import { newState, migrate, sanitizeRules } from '../../src/game/state';
import type { Action, LogEntry, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { gameInfo } from '../../src/native/bridge';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
import { GI_KINDS, sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { kommt, roh, wuerfel } from './gier-tisch';
import { rngF } from './helpers';

vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: () => {},
}));

function table(n: number, seed = 5, gi: Record<string, unknown> = {}): State {
  const st = roh(n, gi);
  st.rules.turnSecs = 15;
  st.players.forEach((p) => (p.online = true));
  expect(act(st, 'h', { type: 'start' }, wuerfel(seed))).toBeNull();
  App.role = 'host';
  H.st = st;
  return st;
}

/** Feste Lage: Was vor wem liegt, wer dran ist. Nichts offen */
function lage(P: Record<string, string>, dran = 'h', r = 1): State {
  const st = table(Object.keys(P).length);
  const S = st.gi!;
  st.phase = 'play';
  const pot = [...giAll(false)];
  S.P = Object.fromEntries(
    Object.entries(P).map(([id, k]): [string, GiSeat] => [
      id,
      {
        c: k
          .split(' ')
          .filter(Boolean)
          .map(
            (x) =>
              pot.splice(
                pot.findIndex((c) => c.startsWith(x + ':')),
                1,
              )[0],
          ),
        s: 'in',
      },
    ]),
  );
  Object.assign(S, { r, used: [], deal: [], todo: [], after: dran });
  delete S.ask;
  st.round = r;
  st.turn = st.players.findIndex((p) => p.id === dran);
  return st;
}
const go = (st: State, pid: string, a: Action, karten = '', ki = false): void => {
  expect(act(st, pid, a, kommt(st, karten), ki), `${pid}: ${JSON.stringify(a)}`).toBeNull();
};
const zieh = (st: State, pid: string, karte: string, ki = false): void => go(st, pid, { type: 'gidraw' }, karte, ki);
const zahl = (st: State, id: string): Record<string, number> => st.mo?.n[id] ?? st.prev?.mo?.[id] ?? {};

/** Die Uhr zieht ohne festen Zufall (`rnd` nimmt crypto), hier bekommt sie genau diese Zahlen */
const los = (f: () => number): void => {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((a) => {
    (a as unknown as Uint32Array)[0] = Math.floor(f() * 4294967296);
    return a;
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  resetClock();
});
afterEach(() => {
  resetClock();
  vi.restoreAllMocks();
  H.st = null;
  App.role = null;
  vi.useRealTimers();
});

describe('Uhr', () => {
  it('beginnt nach jeder Entscheidung neu, auch bei derselben Person', () => {
    const st = lage({ h: 'z5', p1: 'z6' });
    const vor = clockTurn(st);
    expect(vor.ids).toEqual(['h']);
    st.gi!.P.p1.s = 'done';
    zieh(st, 'h', 'z7');
    expect(clockTurn(st).ids).toEqual(['h']);
    expect(clockTurn(st).key).not.toBe(vor.key);
  });

  it('ein Ablauf hört mit einer Zahl auf und nimmt ohne Zahl genau eine Karte', () => {
    const st = lage({ h: 'z5', p1: '' });
    hostClock(st, 0);
    expect(expireClock()).toBe(true);
    expect(st.gi!.P.h.s).toBe('done');
    // p1 hat noch nichts und nimmt, jetzt mit einer festen Karte
    los(kommt(st, 'z8'));
    hostClock(st, 0);
    expect(CLOCK.ids).toEqual(['p1']);
    expect(expireClock()).toBe(true);
    expect(st.gi!.P.p1).toMatchObject({ c: ['z8:1'], s: 'in' });
  });

  it('eine Wahl und die Pflichtkarten danach gehören zu einem Ablauf', () => {
    const st = lage({ h: '', p1: 'z6', p2: 'z4' });
    // Nachschlag kommt, das Los trifft p1, nie h selbst. Bei p1 laufen dann alle drei Karten in einem Ablauf
    const folge = ['drei', null, 'z1', 'z2', 'z3'];
    los(() => {
      const k = folge.shift();
      return k ? kommt(st, k)() : 0;
    });
    const n = st.n;
    hostClock(st, 0);
    expect(expireClock()).toBe(true);
    expect(st.gi!.P.h.c).toEqual([]);
    expect(st.players[st.turn].id).toBe('p1');
    expect(st.log.filter((e) => e.n > n && e.k === 'timeout')).toHaveLength(1);
    const vor = st.gi!.P.p1.c.length;
    hostClock(st, 0);
    expect(expireClock()).toBe(true);
    expect(st.gi!.P.p1.c.slice(vor)).toEqual(['z1:1', 'z2:1', 'z3:1']);
    expect(st.log.filter((e) => e.n > n && e.k === 'timeout')).toHaveLength(2);
    expect(st.players[0].afk).toBe(1);
  });

  it('hängt nicht, wenn der Ersatzzug nicht geht', () => {
    const st = lage({ h: 'z5', p1: 'z6' });
    st.gi!.todo = [{ k: 'take', p: 'p1', by: 'h', left: 2, held: [] }];
    st.gi!.P.h.s = 'done';
    hostClock(st, 0);
    st.phase = 'end';
    expect(expireClock()).toBe(true);
  });

  it('nach der Runde geht es nach 5 Sekunden weiter, in anderen Spielen nach 10', () => {
    expect(GAMES.map(autoNextMs)).toEqual(GAMES.map((g) => (g === 'gier' ? 5000 : 10_000)));
  });

  it('wartet die Zwischenbilder ab', () => {
    const ms = (...e: object[]): number => giShowMs(e as LogEntry[]);
    expect(ms({ k: 'gicard', p: 'h', c: 'z7:1' })).toBe(0);
    expect(ms({ k: 'gicard', p: 'h', c: 'z7:1' }, { k: 'gibust', p: 'h', c: 'z7:1' })).toBe(GI_SHOW.hold);
    expect(ms({ k: 'gigive', p: 'h', c: 'drei:1', to: 'p1' })).toBe(0);
    expect(ms({ k: 'gigive', p: 'h', c: 'drei:1', to: 'h', only: true })).toBe(GI_SHOW.card);
    expect(ms({ k: 'giround', r: 1, start: 'h' })).toBe(0);
    expect(ms({ k: 'giround', r: 2, start: 'h' })).toBe(GI_SHOW.gone);
  });
});

describe('Um Coins', () => {
  const COINS = { open: true, stake: 100 } as const;
  it('Klingelstreich geht nur um 100, das Spiel wechselt an einem Tisch um Coins nie', () => {
    const hoch = { open: true, stake: 800 };
    expect(sanitizeRules(hoch, undefined, 'glocke').stake).toBe(100);
    expect(sanitizeRules(hoch, undefined, 'gier').stake).toBe(800);
    expect(sanitizeRules({ stake: 800 }, undefined, 'glocke').stake).toBeUndefined();
    const st = newState('h', 'Mia');
    act(st, 'h', { type: 'game', game: 'gier' }, rngF(1));
    st.rules = sanitizeRules(hoch, st.rules, 'gier');
    expect(act(st, 'h', { type: 'game', game: 'glocke' }, rngF(1))?.e).toBe('open.game');
    expect(st.rules.stake).toBe(800);
  });

  it('jedes Spiel geht um Coins, die kurze Partie fällt dann auf die Vorgabe zurück', () => {
    expect(GAMES.filter((g) => !forCoins(g))).toEqual([]);
    expect(sanitizeRules({ ...COINS, gi: { goal: 100 } }, undefined, 'gier')).toMatchObject({
      stake: 100,
      gi: { goal: 200 },
    });
    expect(sanitizeRules({ ...COINS, gi: { goal: 300 } }, undefined, 'gier').gi.goal).toBe(300);
    // Auch wenn der Einsatz erst danach dazukommt
    expect(sanitizeRules(COINS, sanitizeRules({ gi: { goal: 100 } }), 'gier').gi.goal).toBe(200);
    expect(sanitizeRules({ gi: { goal: 100 } }, undefined, 'gier').gi.goal).toBe(100);
    expect(sanitizeRules({ ...COINS, gl: { hauls: 5 } }, undefined, 'glocke').gl.hauls).toBe(10);
    expect(sanitizeRules({ gl: { hauls: 5 } }, undefined, 'glocke').gl.hauls).toBe(5);
  });

  it('Abbruch: Wer mehr Punkte hat, liegt vorn, Gleiche teilen, der Gastgeber wird Letzter', () => {
    const st = lage({ h: 'z12 z11', p1: 'z3', p2: 'z9', p3: 'z3' });
    st.rules = { ...st.rules, ...COINS };
    Object.assign(st.gi!.sum, { h: 150, p1: 40, p2: 90, p3: 40 });
    expect(abortRanking(st, 'h').map(([id, place]) => [id, place])).toEqual([
      ['p2', 1],
      ['p1', 2],
      ['p3', 2],
      ['h', 4],
    ]);
  });

  it('Gleichstand ganz vorn spielt weiter, erst die Notbremse teilt den ersten Platz', () => {
    const ende = (r: number): State => {
      const st = lage({ h: 'z5', p1: 'z5', p2: 'z4' }, 'h', r);
      Object.assign(st.gi!.sum, { h: 200, p1: 200, p2: 20 });
      for (let i = 0; i < 3; i++) expect(act(st, st.players[st.turn].id, { type: 'gistop', t: st.gi!.t })).toBeNull();
      return st;
    };
    expect(ende(3).phase).toBe('end');
    const st = ende(GI_BRAKE);
    expect(st.phase).toBe('over');
    expect(st.winner).toBeNull();
    expect(st.players.map((p) => p.place)).toEqual([1, 1, 3]);
  });
});

describe('Schalter `coins: false` im Steckbrief (GS1)', () => {
  const COINS = { open: true, stake: 100 } as const;
  const info = GAME_INFO.gier as { coins?: false };
  beforeEach(() => void (info.coins = false));
  afterEach(() => void delete info.coins);

  it('nimmt den Einsatz aus den Regeln, die App erfährt es im Steckbrief', () => {
    expect(gameInfo('gier')).toHaveProperty('coins', false);
    expect(gameInfo('maumau')).not.toHaveProperty('coins');
    expect(sanitizeRules(COINS, undefined, 'gier').stake).toBeUndefined();
    expect(sanitizeRules(COINS, undefined, 'gier').open).toBe(true);
    expect(sanitizeRules(COINS, undefined, 'maumau').stake).toBe(100);
    expect(sanitizeRules(COINS).stake).toBe(100);
    // Auch einer, der schon in den alten Regeln stand
    expect(sanitizeRules({ turnSecs: 15 }, sanitizeRules(COINS), 'gier').stake).toBeUndefined();
  });

  it('der Gastgeber lehnt ihn nicht ab, er setzt ihn nur nicht', () => {
    const st = newState('h', 'Mia');
    st.game = 'gier';
    st.rules.open = true;
    expect(act(st, 'h', { type: 'rules', rules: { ...COINS } })).toBeNull();
    expect(st.rules.stake).toBeUndefined();
    st.game = 'maumau';
    expect(act(st, 'h', { type: 'rules', rules: { ...COINS } })).toEqual({ e: 'stake.fixed' });
  });

  it('auch nicht aus dem Speicher, aus einer Übergabe oder nach einem Absturz des Gastgebers', () => {
    const krumm = (): State => {
      const st = table(3);
      st.rules = { ...st.rules, ...COINS };
      st.players[1].acc = 'eeeeeee1-aaaa-4bbb-8ccc-dddddddddddd';
      return st;
    };
    const alt = krumm();
    migrate(alt);
    expect(alt.rules.stake).toBeUndefined();
    expect(alt.players[1].acc).toBeUndefined();
    const da = krumm();
    expect(sanitizeState(da)).toBe(true);
    expect(da.rules.stake).toBeUndefined();
    expect(lobbyFromView(viewFor(krumm(), 'p1'), 'p1').rules.stake).toBeUndefined();
  });
});

describe('Beim Gast', () => {
  it('jede Ansicht und jeder Stand einer ganzen Partie kommt unverändert durch die Prüfung', () => {
    for (const [seed, n, gi] of [
      [3, 2, {}],
      [4, 8, {}],
      [5, 5, { plain: true, goal: 100 }],
    ] as const) {
      const st = table(n, seed, gi);
      const rng = wuerfel(seed);
      const same = (): void => {
        for (const p of st.players) {
          const v = JSON.parse(JSON.stringify(viewFor(st, p.id))) as View;
          const vor = structuredClone(v);
          expect(sanitizeView(v)).toBe(true);
          expect(v).toEqual(vor);
        }
        const s = JSON.parse(JSON.stringify(st)) as State;
        const vor = structuredClone(s);
        expect(sanitizeState(s)).toBe(true);
        expect(s).toEqual(vor);
      };
      let wahl = 0;
      for (let i = 0; st.phase !== 'over' && i < 6000; i++) {
        for (const p of st.players) {
          const a = botDecide(viewFor(st, p.id), rng, 'normal');
          if (!a) continue;
          expect(act(st, p.id, a, rng)).toBeNull();
          break;
        }
        const offen = !!st.gi?.ask || !!st.gi?.todo.length;
        if (offen) wahl++;
        if (i % 7 === 0 || (offen && wahl % 4 === 0)) same();
      }
      expect(st.phase).toBe('over');
      expect(wahl > 0).toBe(!st.rules.gi.plain);
      same();
    }
  });

  it('kennt jede Logart, auch bevor das Stück mit den Sätzen da ist', () => {
    expect([...GI_KINDS].sort()).toEqual(Object.keys(GI_LOG).sort());
  });

  it('nimmt jede Karte an und verwirft alles andere', () => {
    const mit = (f: (v: View) => void): boolean => {
      const v = JSON.parse(JSON.stringify(viewFor(lage({ h: 'z5', p1: 'z6' }), 'h'))) as View;
      f(v);
      return sanitizeView(v);
    };
    expect(mit((v) => (v.gi!.used = [...giAll(false)]))).toBe(true);
    for (const c of ['<b>', 'z13:1', 'z7', 'z7:0', 'z7:13', 'p3:1', 'H7', '', null, 7])
      expect(
        mit((v) => (v.gi!.P.h.c = [c as string])),
        String(c),
      ).toBe(false);
    expect(mit((v) => (v.gi!.P.h.pig = '<b>'))).toBe(false);
    expect(mit((v) => (v.gi!.P.h.s = 'x' as never))).toBe(false);
    expect(mit((v) => (v.gi!.start = '<b>'))).toBe(false);
    expect(mit((v) => (v.gi!.ask = { c: '<b>', to: ['h'] }))).toBe(false);
    expect(mit((v) => (v.gi!.ask = { c: 'drei:1', to: ['<b>'] }))).toBe(false);
    expect(mit((v) => (v.gi!.todo = [{ k: 'x', p: 'h' } as never]))).toBe(false);
    expect(mit((v) => v.log.push({ n: 99, k: 'gicard', p: 'h', c: '<b>' }))).toBe(false);
    expect(mit((v) => v.log.push({ n: 99, k: 'gisave', p: 'h', c: 'z7:1', pig: '<b>' }))).toBe(false);
    expect(mit((v) => v.log.push({ n: 99, k: 'giscore', r: 1, pts: {}, sum: {}, all: '<b>' }))).toBe(false);
  });

  it('Zielpunkte und „Ohne Sonderkarten“ sind Abweichungen, Unbekanntes fällt weg', () => {
    expect(sanitizeRules({ gi: { goal: 150, plain: 'x', fremd: 1 } }).gi).toEqual({
      goal: 200,
      plain: true,
      reihum: false,
    });
    expect(ruleTags(sanitizeRules({ turnSecs: 15, gi: { goal: 100, plain: true, reihum: true } }), 'gier')).toEqual([
      'gi.goal=100',
      'gi.plain',
      'gi.reihum',
    ]);
    expect(DEFAULT_RULES.gi).toEqual({ goal: 200, plain: false, reihum: false });
  });
});

describe('Momente', () => {
  it('sieben: nur selbst genommen', () => {
    for (const ki of [false, true]) {
      const st = lage({ h: 'z1 z2 z3 z4 z5 z6', p1: 'z9' });
      zieh(st, 'h', 'z7', ki);
      expect(st.gi!.res?.all).toBe('h');
      expect(zahl(st, 'h')).toEqual(ki ? {} : { sieben: 1 });
    }
  });

  /** h gibt p1 Nachschlag, p1 nimmt die Karten */
  const nachschlag = (karten: string, ki = false, to = 'p1'): State => {
    const st = lage({ h: 'z5', p1: 'z6 z8', p2: 'z4' });
    zieh(st, 'h', 'drei', ki);
    go(st, 'h', { type: 'gipick', to }, '', ki);
    for (const k of karten.split(' ')) zieh(st, to, k);
    return st;
  };
  it('nachschlag: Wer davon futsch geht, zählt für die Person, die ihn gegeben hat', () => {
    expect(zahl(nachschlag('z1 z6'), 'h')).toEqual({ nachschlag: 1 });
    expect(zahl(nachschlag('z1 z2 z3'), 'h')).toEqual({});
    expect(zahl(nachschlag('z6', true), 'h')).toEqual({});
    // Sich selbst zu schicken zählt nicht
    expect(zahl(nachschlag('z5', false, 'h'), 'h')).toEqual({});
  });

  it('nachschlag: Futsch erst danach, aus eigenem Willen, zählt nicht', () => {
    const st = nachschlag('z1 z2 z3');
    expect(st.players[st.turn].id).toBe('p1');
    zieh(st, 'p1', 'z6');
    expect(st.gi!.P.p1.s).toBe('bust');
    expect(zahl(st, 'h')).toEqual({});
  });

  /** h gewinnt in Runde `r` mit 230 Punkten. `vorher` läuft in derselben Partie davor */
  const sieg = (r: number, vorher?: (st: State) => void, ki = false): State => {
    const st = lage({ h: 'z5', p1: 'z6' }, 'h', r);
    vorher?.(st);
    Object.assign(st.gi!, { r, sum: { h: 225, p1: 20 } });
    st.gi!.P.h.s = st.gi!.P.p1.s = 'in';
    delete st.gi!.P.h.bad;
    st.turn = 0;
    go(st, 'h', { type: 'gistop' }, '', ki);
    go(st, 'p1', { type: 'gistop' });
    expect(st.phase).toBe('over');
    return st;
  };
  it('sauber: ab fünf Runden gewonnen, nie futsch, jede Entscheidung selbst getroffen', () => {
    expect(zahl(sieg(5), 'h')).toEqual({ sauber: 1 });
    expect(zahl(sieg(5), 'p1')).toEqual({});
    expect(zahl(sieg(4), 'h')).toEqual({});
    expect(zahl(sieg(5, undefined, true), 'h')).toEqual({});
    const futsch = sieg(6, (st) => {
      st.gi!.P.h.c = ['z5:1'];
      zieh(st, 'h', 'z5');
      expect(st.gi!.P.h.s).toBe('bust');
    });
    expect(zahl(futsch, 'h')).toEqual({});
  });

  it('sauber: Ein Ablauf der Uhr in der Partie nimmt ihn', () => {
    const st = sieg(5, (s) => {
      s.gi!.P.h.c = [];
      los(kommt(s, 'z5'));
      hostClock(s, 0);
      expect(expireClock()).toBe(true);
      vi.restoreAllMocks();
    });
    expect(zahl(st, 'h')).toEqual({});
  });
});

it('KI-Sprüche finden ihr Spiel über die Vorsilbe', () => {
  for (const k of ['giFutsch', 'mockGiLose']) expect(linesGame(k), k).toBe('gier');
  for (const k of ['gewinn', 'mockPaStrich']) expect(linesGame(k), k).toBe('pasch');
});

it('ganze Partie über act(): Abend, Krone und Bilanz zählen mit', () => {
  const st = table(4, 11);
  const rng = rngF(11);
  for (let i = 0; st.phase !== 'over' && i < 6000; i++)
    for (const p of st.players) {
      const a = botDecide(viewFor(st, p.id), rng, 'normal');
      if (a) {
        expect(act(st, p.id, a, rng)).toBeNull();
        break;
      }
    }
  expect(st.phase).toBe('over');
  expect(st.evening?.rows.every((r) => r.g.gier?.[0] === 1)).toBe(true);
  expect(st.reigns?.gier?.win ?? null).toBe(st.winner);
});
