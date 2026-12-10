/*
 * Pasch-KI (Plan Hub, Stufe 1): sichere Entscheidungen, Fehler der schwachen Stufe, nie ein ungültiger Zug und die
 * Rechenzeit. Die Erwartungen stehen hier selbst, damit die Tests nicht an den Hilfen aus src/game/pasch.ts hängen.
 * Der Abgleich mit paWhyNot und eine ganze Partie über act() laufen, sobald die Logik steht.
 */
import { describe, expect, it } from 'vitest';
import { botPasch } from '../../src/bots/pasch';
import type { BotLevel } from '../../src/bots/config';
import { act } from '../../src/game/actions';
import { DEFAULT_RULES, PA_FIELDS, PA_LOWER, PA_SHORT, PA_UPPER } from '../../src/game/constants';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic, paOpen, paTotal, paWhyNot } from '../../src/game/pasch';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, PaCard, PaField, PaRules, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

const LEVELS: BotLevel[] = ['weak', 'normal', 'strong'];
/** Erst wenn src/game/pasch.ts fertig ist: Abgleich mit der echten Logik */
const logicReady = paOpen({}, DEFAULT_RULES.pa).length === PA_FIELDS.length;

function view(dice: number[], roll: number, card: PaCard = {}, rules: Partial<PaRules> = {}, turn = 0): View {
  return {
    phase: 'play',
    game: 'pasch',
    me: 'b',
    turn,
    players: [
      { id: 'b', name: 'KI', bot: true },
      { id: 'h', name: 'Hanna' },
    ],
    rules: { ...DEFAULT_RULES, pa: { ...DEFAULT_RULES.pa, ...rules } },
    pa: { dice, held: dice.map(() => false), roll, t: 0, r: 1, P: { b: card, h: {} }, x: {} },
  } as unknown as View;
}

/** Ganzer Block bis auf die genannten Felder, alle mit 0 */
const fullBut = (...free: PaField[]): PaCard =>
  Object.fromEntries(PA_FIELDS.filter((f) => !free.includes(f)).map((f) => [f, 0]));

/** Unabhängige Prüfung nach dem Vertrag: würde der Gastgeber diese Aktion annehmen? */
function invalid(v: View, a: Action | null): string | null {
  const A = v.pa!;
  if (!a) return 'null';
  if (a.type === 'paroll') {
    if (A.roll >= 3) return 'vierter Wurf';
    if (A.roll === 0) return a.keep ? 'keep im ersten Wurf' : null;
    const k = a.keep ?? [];
    if (new Set(k).size !== k.length || k.some((i) => !Number.isInteger(i) || i < 0 || i > 4)) return 'keep krumm';
    return k.length === 5 ? 'alle gehalten' : null;
  }
  if (a.type !== 'pascore') return `fremde Aktion ${a.type}`;
  if (A.roll === 0) return 'eintragen vor dem Wurf';
  const card = A.P[v.me];
  const rules = v.rules.pa;
  if (!(rules.short ? PA_SHORT : PA_FIELDS).includes(a.f)) return 'Feld gibt es nicht';
  if (card[a.f] !== undefined) return 'Feld belegt';
  const d = A.dice;
  if (rules.force && d.every((n) => n === d[0]) && rules.more && !rules.short && card.pasch === 50) {
    const n = PA_UPPER[d[0] - 1];
    if (card[n] === undefined && a.f !== n) return 'Joker nach oben';
    const lowFree = PA_LOWER.some((f) => card[f] === undefined);
    if (card[n] !== undefined && lowFree && PA_UPPER.includes(a.f)) return 'Joker nach unten';
  }
  return null;
}

describe('botPasch: wann sie zieht', () => {
  it('nicht dran, keine Partie oder schon vorbei: null', () => {
    expect(botPasch(view([1, 2, 3, 4, 5], 1, {}, {}, 1), undefined, 'normal')).toBeNull();
    expect(botPasch({ ...view([1, 2, 3, 4, 5], 1), pa: null }, undefined, 'normal')).toBeNull();
    expect(botPasch({ ...view([1, 2, 3, 4, 5], 1), phase: 'over' }, undefined, 'normal')).toBeNull();
  });
  it('erster Wurf ohne keep', () => {
    for (const l of LEVELS) expect(botPasch(view([0, 0, 0, 0, 0], 0), rngF(1), l)).toEqual({ type: 'paroll' });
  });
  it('krumme Würfel: null statt Absturz', () => {
    expect(botPasch(view([1, 2, 9, 4, 5], 1), rngF(1), 'normal')).toBeNull();
    expect(botPasch(view([1, 2], 1), rngF(1), 'normal')).toBeNull();
  });
});

describe('botPasch: sichere Entscheidungen', () => {
  const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
  const each = (lv: BotLevel[], v: View, want: Action): void => {
    for (const l of lv) for (const s of seeds) expect(botPasch(v, rngF(s), l), `${l} ${s}`).toEqual(want);
  };

  it('Fünferpasch im ersten Wurf: Pasch eintragen', () => {
    each(['normal', 'strong'], view([6, 6, 6, 6, 6], 1), { type: 'pascore', f: 'pasch' });
  });
  it('Große Straße im ersten Wurf: eintragen', () => {
    each(['normal', 'strong'], view([3, 1, 5, 2, 4], 1), { type: 'pascore', f: 'large' });
  });
  it('vier Sechser: die Sechser halten und weiterwürfeln', () => {
    each(['normal', 'strong'], view([6, 2, 6, 6, 6], 1), { type: 'paroll', keep: [0, 2, 3, 4] });
  });
  it('Full House im letzten Wurf mit freiem Full House: eintragen', () => {
    each(['normal', 'strong'], view([2, 5, 2, 5, 2], 3), { type: 'pascore', f: 'full' });
  });
  it('Joker-Pflicht: weiterer Pasch geht zuerst in das passende obere Feld', () => {
    each(['normal', 'strong'], view([3, 3, 3, 3, 3], 1, { pasch: 50 }, { force: true }), { type: 'pascore', f: 'n3' });
  });
  it('Joker frei: oberes Feld voll, dann zählt unten die große Straße voll', () => {
    each(['normal', 'strong'], view([3, 3, 3, 3, 3], 3, { pasch: 50, n3: 9 }), { type: 'pascore', f: 'large' });
  });
  it('Mit Ansage: nach dem ersten Wurf erst ansagen, dann mit Ansage weiterwürfeln', () => {
    const a = botPasch(view([6, 6, 6, 2, 1], 1, {}, { call: true }), rngF(1), 'strong');
    expect(a?.type).toBe('pacall');
    const v = view([6, 6, 6, 2, 1], 1, {}, { call: true });
    if (a?.type === 'pacall') (v.pa as { c?: string }).c = a.f;
    const b = botPasch(v, rngF(1), 'strong');
    expect(b?.type === 'paroll' || (b?.type === 'pascore' && a?.type === 'pacall' && b.f === a.f)).toBe(true);
  });
  it('Joker mit vollem oberen Feld: die große Straße zählt voll', () => {
    each(['normal', 'strong'], view([3, 3, 3, 3, 3], 3, { pasch: 50, n3: 9 }), { type: 'pascore', f: 'large' });
  });
  it('nur noch ein Feld frei: genau das', () => {
    each(LEVELS, view([1, 1, 2, 3, 6], 3, fullBut('k4')), { type: 'pascore', f: 'k4' });
  });
  it('kurze Partie: nie ein unteres Feld außer Chance', () => {
    for (const s of seeds) {
      const a = botPasch(view([4, 4, 4, 4, 4], 3, {}, { short: true }), rngF(s), 'strong');
      expect(a).toEqual({ type: 'pascore', f: 'n4' });
    }
  });
});

describe('botPasch: Stufen', () => {
  const cases: View[] = [
    view([6, 2, 6, 6, 1], 1),
    view([1, 2, 3, 4, 6], 1),
    view([5, 5, 2, 2, 3], 2),
    view([3, 3, 1, 4, 6], 1, { n3: 9, k3: 20 }),
    view([2, 2, 4, 5, 6], 3),
  ];
  const key = (a: Action | null): string => JSON.stringify(a);

  it('weak weicht in einem Teil der Fälle von strong ab, aber nicht immer', () => {
    let diff = 0;
    let n = 0;
    cases.forEach((v, c) => {
      for (let s = 1; s <= 60; s++) {
        n++;
        if (key(botPasch(v, rngF(s * 7919 + c), 'weak')) !== key(botPasch(v, rngF(s * 7919 + c), 'strong'))) diff++;
      }
    });
    expect(diff).toBeGreaterThan(n * 0.1);
    expect(diff).toBeLessThan(n * 0.8);
  });
  it('normal liegt meist bei strong', () => {
    let same = 0;
    let n = 0;
    cases.forEach((v, c) => {
      for (let s = 1; s <= 60; s++) {
        n++;
        if (key(botPasch(v, rngF(s * 7919 + c), 'normal')) === key(botPasch(v, rngF(s * 7919 + c), 'strong'))) same++;
      }
    });
    expect(same).toBeGreaterThan(n * 0.75);
  });
});

describe('botPasch: nie ein ungültiger Zug', () => {
  it('zufällige Lagen auf allen Stufen und in beiden Partielängen', () => {
    const rng = rngF(99);
    const die = (): number => 1 + Math.floor(rng() * 6);
    for (let i = 0; i < 1500; i++) {
      const short = rng() < 0.25;
      const fields = short ? PA_SHORT : PA_FIELDS;
      const card: PaCard = {};
      // nie alles voll, sonst gibt es nichts zu tun
      const keepFree = fields[Math.floor(rng() * fields.length)];
      fields.forEach((f) => {
        if (f !== keepFree && rng() < 0.5) card[f] = f === 'pasch' ? (rng() < 0.5 ? 50 : 0) : Math.floor(rng() * 25);
      });
      const roll = 1 + Math.floor(rng() * 3);
      const five = rng() < 0.2;
      const d0 = die();
      const dice = Array.from({ length: 5 }, () => (five ? d0 : die()));
      const v = view(dice, roll, card, { short, more: rng() < 0.7 });
      const lvl = LEVELS[i % 3];
      const a = botPasch(v, rngF(i), lvl);
      const msg = `${lvl} ${JSON.stringify({ dice, roll, card, short })} ${JSON.stringify(a)}`;
      expect(invalid(v, a), msg).toBeNull();
      if (logicReady) expect(paWhyNot(v, 'b', a!), msg).toBeNull();
    }
  });
});

describe('botPasch: Rechenzeit', () => {
  // Gemessen wird Rechenzeit des eigenen Prozesses statt Uhrzeit, sonst zählt unter Last jede Pause des Rechners mit
  const cpuMs = (): number => {
    const u = process.cpuUsage();
    return (u.user + u.system) / 1000;
  };
  it('eine Entscheidung mit neuem Block bleibt weit unter 50 ms', () => {
    botPasch(view([1, 2, 3, 4, 6], 1), rngF(1), 'strong'); // Tabellen einmal bauen
    const rng = rngF(5);
    let worst = 0;
    for (let i = 0; i < 40; i++) {
      // jeder Block anders, damit der Zwischenspeicher nicht hilft
      const card: PaCard = { chance: 100 + i };
      PA_FIELDS.forEach((f) => {
        if (f !== 'chance' && rng() < 0.4) card[f] = Math.floor(rng() * 20);
      });
      const dice = Array.from({ length: 5 }, () => 1 + Math.floor(rng() * 6));
      const t0 = cpuMs();
      botPasch(view(dice, 1, card), rngF(i), 'strong');
      worst = Math.max(worst, cpuMs() - t0);
    }
    expect(worst).toBeLessThan(50);
  });
});

describe.skipIf(!logicReady)('botPasch mit der echten Logik', () => {
  it('ganze Partien zu dritt: jeder Zug geht durch und paWhyNot hat nichts', () => {
    registerLogic('pasch', paLogic);
    for (const [seed, lvl, pa] of [
      [1, 'normal', {}],
      [2, 'weak', { short: true }],
      [3, 'strong', { more: false }],
      [4, 'strong', { call: true }],
      [5, 'normal', { order: true, hundred: true }],
      [6, 'weak', { call: true, order: true, force: true }],
      [7, 'strong', { force: true }],
    ] as const) {
      const rng = rngF(seed);
      const st: State = newState('h', 'Hanna');
      expect(act(st, 'h', { type: 'game', game: 'pasch' }, rng)).toBeNull();
      act(st, 'h', { type: 'rules', rules: { turnSecs: 0, pa } }, rng);
      addPlayer(st, 'p1', 'P1');
      addPlayer(st, 'p2', 'P2');
      expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
      let steps = 0;
      while (st.phase === 'play' && steps++ < 2000) {
        const pid = st.players[st.turn].id;
        const v = viewFor(st, pid, true);
        const a = botPasch(v, rng, lvl);
        expect(a, `Schritt ${steps}`).not.toBeNull();
        expect(paWhyNot(v, pid, a!)).toBeNull();
        expect(act(st, pid, a!, rng)).toBeNull();
      }
      expect(st.phase).toBe('over');
    }
  });

  it('Kalibrierung: strong vor normal vor weak im Schnitt', () => {
    registerLogic('pasch', paLogic);
    const avg = (lvl: BotLevel): number => {
      let tot = 0;
      const G = 30;
      for (let g = 0; g < G; g++) {
        const rng = rngF(g * 7919 + 13);
        const st: State = newState('h', 'Hanna');
        act(st, 'h', { type: 'game', game: 'pasch' }, rng);
        act(st, 'h', { type: 'rules', rules: { turnSecs: 0 } }, rng);
        addPlayer(st, 'p1', 'P1');
        act(st, 'h', { type: 'start' }, rng);
        while (st.phase === 'play') {
          const pid = st.players[st.turn].id;
          const a = botPasch(viewFor(st, pid, true), rng, lvl);
          if (!a || act(st, pid, a, rng)) throw new Error(`Zug ${JSON.stringify(a)}`);
        }
        st.players.forEach((p) => (tot += paTotal(st.pa!.P[p.id], st.pa!.x[p.id] ?? 0)));
      }
      return tot / G / 2;
    };
    const [w, n, s] = (['weak', 'normal', 'strong'] as const).map(avg);
    // gemessen 08.12.: weak 160, normal 221, strong 233 (bestmöglich wären rund 250)
    expect(s).toBeGreaterThan(n);
    expect(n).toBeGreaterThan(w + 30);
    expect(s).toBeGreaterThan(215);
  });
});
