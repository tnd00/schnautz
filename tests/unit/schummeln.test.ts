/*
 * Schummeln bei Durak (2.35): Unpassendes nachlegen oder damit schlagen, bis es jemand merkt. Nur der Gastgeber weiß,
 * was falsch liegt. Die feste Lage zeigt jede Regel, danach spielen Schummler viele Partien gegen die KI.
 */
import { strict as assert } from 'node:assert';
import { describe, expect, it } from 'vitest';
import { botDurak, dkWrong } from '../../src/bots/durak';
import { registerBot } from '../../src/bots/lazy';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { dkCatchError, dkCheatable, dkCheats, dkOpen, dkWaiting } from '../../src/game/durak';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, DkRules, DkState, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { codeOf, rngF } from './helpers';

registerBot('durak', botDurak);

function table(n: number, dk: Partial<DkRules>, seed = 5): { st: State; D: DkState } {
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'durak' });
  act(st, 'h', { type: 'rules', rules: { turnSecs: 20, seats: Math.max(4, n), dk } });
  for (let i = 1; i < n; i++) assert.equal(addPlayer(st, `p${i}`, `P${i}`), null);
  assert.equal(act(st, 'h', { type: 'start' }, rngF(seed)), null);
  return { st, D: st.dk! };
}

/** Feste Lage: Trumpf Herz, h greift p1 mit Kreuz 7 an, der Stapel ist leer */
function lay(dk: Partial<DkRules> = { cheat: true }): { st: State; D: DkState } {
  const { st, D } = table(3, dk);
  const P: Record<string, Card[]> = { h: ['C7', 'CK', 'SK'], p1: ['C8', 'D9', 'S9', 'DA'], p2: ['S7', 'D8', 'DD'] };
  Object.assign(D, { trump: 'H6', deck: [], P, att: 'h', def: 'p1', limit: 4, discard: 2, size: 36 });
  st.turn = 0;
  go(st, ['h', put('C7')]);
  return { st, D };
}
const put = (c: Card, f?: true): Action => ({ type: 'dkattack', idx: [], cards: [c], ...(f ? { f } : {}) });
const beat = (ac: Card, c: Card, f?: true): Action => ({ type: 'dkdefend', a: 0, i: 0, ac, c, ...(f ? { f } : {}) });
const blame = (c: Card): Action => ({ type: 'dkcatch', c });
const go = (st: State, ...moves: [string, Action][]): void => {
  for (const [pid, a] of moves) assert.equal(act(st, pid, a), null, `${pid}: ${JSON.stringify(a)}`);
};
const no = (st: State, pid: string, a: Action): string | null => codeOf(act(st, pid, a));

describe('Kaputte Nachrichten', () => {
  it('ein Zug ohne Karte oder mit Unsinn ändert nichts, und jede Ansicht bleibt lesbar', () => {
    const { st } = lay();
    const n = st.log.length;
    for (const c of [undefined, null, '', 0, {}, ['C7'], 'XX']) {
      for (const pid of ['h', 'p1', 'p2']) {
        expect(no(st, pid, { type: 'dkcatch', c } as unknown as Action), `${pid}: ${JSON.stringify(c)}`).toBe(
          'any.cardGone',
        );
      }
    }
    expect(st.log).toHaveLength(n);
    for (const pid of ['p1', 'p2']) expect(sanitizeView(viewFor(st, pid))).not.toBeNull();
  });
});

describe('Legen', () => {
  it('ohne die Regel und ohne das Zeichen im Zug bleibt alles wie immer', () => {
    const ehrlich = lay({}).st;
    expect(no(ehrlich, 'p2', put('DD', true))).toBe('dk.rankNotOnTable');
    expect(no(ehrlich, 'p1', beat('C7', 'D9', true))).toBe('dk.noBeat');
    expect(no(ehrlich, 'p2', blame('C7'))).toBe('dk.cheatOff');
    const { st } = lay();
    expect(no(st, 'p2', put('DD'))).toBe('dk.rankNotOnTable');
    expect(no(st, 'p1', beat('C7', 'D9'))).toBe('dk.noBeat');
  });

  it('gemerkt wird, was beim Legen falsch war, und was darauf aufbaut, ist es nicht', () => {
    const { st, D } = lay();
    go(st, ['p2', put('DD', true)], ['p1', beat('C7', 'D9', true)]);
    expect(D.fake).toEqual(['DD', 'D9']);
    // Die Neun liegt jetzt da, also darf man sie nachlegen
    D.P.h.push('C9');
    go(st, ['h', put('C9', true)]);
    expect(D.fake).toEqual(['DD', 'D9']);
  });

  it('nie beim Eröffnen, und alle anderen Grenzen gelten weiter', () => {
    const { st, D } = table(3, { cheat: true });
    D.P[D.att] = ['C7', 'SK'];
    expect(no(st, D.att, { type: 'dkattack', idx: [], cards: ['C7', 'SK'], f: true })).toBe('any.sameRank');
    const l = lay();
    l.D.limit = 1;
    expect(no(l.st, 'p2', put('DD', true))).toBe('dk.room');
    expect(dkCheatable(l.st, 'p2', 'DD')).toBe(false);
  });
});

describe('Ertappen', () => {
  it('falsch nachgelegt: Karte und Abwehr gehen zurück, mehr legt die Person in diesem Angriff nicht nach', () => {
    const { st, D } = lay();
    go(st, ['p2', put('DD', true)], ['p1', { type: 'dkdefend', a: 1, i: 0, ac: 'DD', c: 'DA' }], ['p1', blame('DD')]);
    expect(D.table.map((p) => p.a)).toEqual(['C7']);
    expect(D.P.p2).toContain('DD');
    expect(D.P.p1).toContain('DA');
    expect(st.log.at(-1)).toMatchObject({ k: 'dkcatch', p: 'p1', c: 'DD', to: 'p2', ok: true, back: 'DA' });
    expect(no(st, 'p2', put('S7'))).toBe('dk.off');
    expect(D.fake).toEqual([]);
  });

  it('falsch geschlagen: die Karte geht zurück und wer verteidigt, nimmt auf', () => {
    const { st, D } = lay();
    go(st, ['p1', beat('C7', 'D9', true)], ['p2', blame('D9')]);
    expect(D.take).toBe(true);
    expect(D.table).toEqual([{ a: 'C7', by: 'h' }]);
    expect(D.P.p1).toContain('D9');
    go(st, ['p2', put('S7')]);
  });

  it('danebengelegen: kein zweiter Versuch und kein Nachlegen, wer verteidigt, verliert nur das Beschuldigen', () => {
    const { st } = lay();
    go(st, ['p2', blame('C7')], ['p1', blame('C7')]);
    expect(no(st, 'p2', blame('C7'))).toBe('dk.hush');
    expect(no(st, 'p2', put('S7'))).toBe('dk.off');
    expect(no(st, 'p1', blame('C7'))).toBe('dk.hush');
    go(st, ['p1', beat('C7', 'C8')]);
  });

  it('sich selbst nicht, Fertige nicht und nichts, was nicht daliegt', () => {
    const { st, D } = lay();
    expect(no(st, 'h', blame('C7'))).toBe('dk.ownCard');
    expect(no(st, 'p2', blame('DA'))).toBe('any.cardGone');
    D.finished.push('p2');
    expect(no(st, 'p2', blame('C7'))).toBe('any.done');
  });

  it('der nächste Angriff fängt sauber an', () => {
    const { st, D } = lay();
    go(st, ['p2', blame('C7')], ['p1', beat('C7', 'C8')], ['h', { type: 'dkpass' }]);
    expect(D.end).toBeTruthy();
    go(st, ['h', { type: 'dkunlock', id: D.end!.id }]);
    expect([D.fake, D.off, D.hush, D.end]).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('Hinsehen', () => {
  it('jeder Angriff bleibt am Ende liegen, auch ein ehrlicher, und nur der Gastgeber räumt ihn ab', () => {
    const { st, D } = lay();
    go(st, ['p1', beat('C7', 'C8')], ['h', { type: 'dkpass' }], ['p2', { type: 'dkpass' }]);
    expect(D.end).toBeTruthy();
    expect(dkWaiting(st)).toEqual([]);
    expect(no(st, 'p2', put('D8'))).toBe('dk.look');
    act(st, 'p2', { type: 'dkunlock', id: D.end!.id });
    act(st, 'h', { type: 'dkunlock', id: -1 });
    expect(D.end).toBeTruthy();
    go(st, ['h', { type: 'dkunlock', id: D.end!.id }]);
    expect(D.table).toEqual([]);
    expect(st.log.some((e) => e.k === 'dkbito')).toBe(true);
  });

  it('der Gastgeber räumt auch ab, wenn er selbst schon fertig ist, sonst stünde die Partie', () => {
    const { st, D } = lay();
    D.P.h = [];
    D.finished.push('h');
    go(st, ['p1', beat('C7', 'C8')], ['p2', { type: 'dkpass' }]);
    go(st, ['h', { type: 'dkunlock', id: D.end!.id }]);
    expect(D.end).toBeUndefined();
  });

  it('auch die letzte Karte einer Hand ist noch zu ertappen, der Angriff geht dann weiter', () => {
    const { st, D } = lay();
    D.P.p1 = ['D9'];
    D.limit = 1;
    go(st, ['p1', beat('C7', 'D9', true)]);
    expect(D.end).toBeTruthy();
    go(st, ['h', blame('D9')]);
    expect(D.P.p1).toEqual(['D9']);
    expect(D.take).toBe(true);
  });
});

it('um Coins nie: Der Schalter geht nicht an und wirkt nicht', () => {
  const { st } = lay();
  st.rules.stake = 100;
  expect(dkCheats(st)).toBe(false);
  expect(dkCheatable(st, 'p2', 'DD')).toBe(false);
  const lobby = newState('h', 'Host');
  act(lobby, 'h', { type: 'game', game: 'durak' });
  act(lobby, 'h', { type: 'rules', rules: { stake: 100 } });
  if (lobby.rules.stake)
    expect(no(lobby, 'h', { type: 'rules', rules: { dk: { cheat: true } } })).toBe('dk.cheatStake');
});

/** Alle Karten der Partie, jede genau einmal */
function vollzaehlig(st: State): void {
  const D = st.dk!;
  const all = [...D.deck, ...Object.values(D.P).flat(), ...D.table.flatMap((p) => (p.d ? [p.a, p.d] : [p.a]))];
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.length + D.discard, D.size);
}

it('300 Partien mit Schummlern: nichts verrät sie, keine Karte fehlt und die KI ertappt nur Falsches', () => {
  let falsch = 0;
  let erwischt = 0;
  let geirrt = 0;
  let ki = 0;
  for (let g = 0; g < 300; g++) {
    const n = 2 + (g % 6);
    const rng = rngF(700 + g);
    const { st, D } = table(n, { cheat: true, transfer: g % 2 === 0, near: g % 3 === 0, show: g % 5 === 0 }, 700 + g);
    // Die letzten zwei sind KI, alle anderen schummeln
    st.players.slice(-2).forEach((p) => p.id !== 'h' && (p.bot = true));
    let guard = 0;
    while (st.phase === 'play' && guard++ < 4000) {
      vollzaehlig(st);
      // Dieselbe Lage ohne Betrug sieht genau gleich aus, je Zug für eine andere Person
      const wen = st.players[guard % n].id;
      const sauber = { ...D };
      delete sauber.fake;
      const v = JSON.stringify(viewFor(st, wen));
      if (v !== JSON.stringify(viewFor({ ...st, dk: sauber }, wen)) || /"fake"|"until"/.test(v)) expect(v).toBe('');
      const liegt = D.table.flatMap((p) => (p.d ? [p.a, p.d] : [p.a]));
      const wahr = (D.fake ?? []).filter((c) => liegt.includes(c)).sort();
      assert.deepEqual(dkWrong(viewFor(st, 'h')!).sort(), wahr);
      const bot = st.players.find((p) => p.bot && botDecide(viewFor(st, p.id), rng, 'normal')?.type === 'dkcatch');
      if (bot) {
        const a = botDecide(viewFor(st, bot.id), rng, 'normal') as Extract<Action, { type: 'dkcatch' }>;
        expect(wahr).toContain(a.c);
        go(st, [bot.id, a]);
        ki++;
        continue;
      }
      const wer = st.players[Math.floor(rng() * n)].id;
      const c = liegt[Math.floor(rng() * liegt.length)];
      if (c && rng() < 0.08 && !dkCatchError(st, wer, c)) {
        go(st, [wer, blame(c)]);
        if (wahr.includes(c)) erwischt++;
        else geirrt++;
        continue;
      }
      if (D.end) {
        go(st, ['h', { type: 'dkunlock', id: D.end.id }]);
        continue;
      }
      const hand = D.P[wer] ?? [];
      const karte = hand.find((x) => dkCheatable(st, wer, x));
      if (karte && rng() < 0.25 && !st.players.find((p) => p.id === wer)?.bot) {
        const i = D.table.findIndex((p) => !p.d);
        go(st, [wer, wer === D.def ? ({ ...beat(dkOpen(D)[0].a, karte, true), a: i } as Action) : put(karte, true)]);
        falsch++;
        continue;
      }
      const zug = dkWaiting(st)
        .map((id) => ({ id, a: botDecide(viewFor(st, id), rng, 'normal') }))
        .find((x) => x.a && x.a.type !== 'dkcatch');
      assert.ok(zug?.a, `niemand zieht: ${JSON.stringify(D)}`);
      go(st, [zug.id, zug.a]);
    }
    expect(st.phase).toBe('over');
  }
  // Sonst hätte der Lauf nichts bewiesen
  for (const x of [falsch, erwischt, geirrt, ki]) expect(x).toBeGreaterThan(20);
});

it('die Übergabe an den nächsten Gastgeber behält, was falsch liegt, eine Ansicht kommt unverändert durch', () => {
  const { st, D } = lay();
  go(st, ['p2', put('DD', true)], ['h', blame('DD')]);
  D.fake = ['C7'];
  const s = JSON.parse(JSON.stringify(st)) as State;
  expect(sanitizeState(s)).toBe(true);
  expect(s.dk).toEqual(D);
  const v = JSON.parse(JSON.stringify(viewFor(st, 'p1'))) as View;
  const w = structuredClone(v);
  expect(sanitizeView(w)).toBe(true);
  expect(w).toEqual(v);
});
