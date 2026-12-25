/* Frage 102 und 107 (Ja des Users, 25.12.2026): Regeltext und Spiel sagen dasselbe. Pasch, Karenz und Uhr stehen in ihren Dateien. */
import { describe, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { cbWhyNot } from '../../src/game/cabo';
import { SH_WIN_MS, SH_WIN_SLOW_MS, shWinMs } from '../../src/game/constants';
import { ruleTags } from '../../src/game/games';
import { settleDuel } from '../../src/game/rematch';
import { finishRound } from '../../src/game/schnautz';
import { addPlayer, newState, sanitizeRules } from '../../src/game/state';
import type { Card, GameKind, Rules, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { cbCanSnap, cbProbe } from '../../src/ui/render/cabo';
import { legendItems } from '../../src/ui/render/legend';
import { ruleDefs } from '../../src/ui/render/gamesettings';
import { codeOf, rngF } from './helpers';

const P = (st: State, id: string) => st.players.find((p) => p.id === id)!;

function table(game: GameKind, rules: Partial<Rules> = {}, seed = 7): State {
  const rng = rngF(seed);
  const st = newState('h', 'Mia');
  addPlayer(st, 'p1', 'Ben');
  addPlayer(st, 'p2', 'Lena');
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, ...rules } }, rng);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  if (game === 'cabo')
    st.players.forEach((p) => act(st, p.id, { type: 'cblook', ids: st.cb!.P[p.id].slice(0, 2).map((s) => s.id) }));
  return st;
}
const row = (...cs: Card[]) => cs.map((c, i) => ({ id: 90 + i, c }));

/** Letzter Zug der Runde: Danach stehen die Punkte, `p1` und `p2` haben die genannten Karten */
function rundenende(target: number, vorher: Record<string, number>, karten: Record<string, Card[]>): State {
  const st = table('cabo', { cb: { target } as Rules['cb'] });
  for (const [id, n] of Object.entries(vorher)) P(st, id).cbp = n;
  for (const [id, cs] of Object.entries(karten)) st.cb!.P[id] = row(...cs);
  st.cb!.deck = ['D7'];
  st.cb!.hold = null;
  const wer = st.players[st.turn].id;
  expect(act(st, wer, { type: 'cbdraw', from: 'deck' })).toBeNull();
  expect(act(st, wer, { type: 'cbdiscard' })).toBeNull();
  if (st.phase === 'play') expect(act(st, wer, { type: 'cbskip' })).toBeNull();
  return st;
}

describe('Spicker', () => {
  const HAND: Record<string, Card[]> = { h: ['S2'], p1: ['CD', 'HD', 'DD', 'C9', 'S5'], p2: ['H3'] };

  it('Zielpunkte 50: Genau 100 beendet die Partie, der Rückfall gilt nur bei 100', () => {
    // p1 hat 50 und bekommt genau 50 dazu
    const kurz = rundenende(50, { p1: 50 }, HAND);
    expect(P(kurz, 'p1').cbp).toBe(100);
    expect(kurz.phase).toBe('over');
    const lang = rundenende(100, { p1: 50 }, HAND);
    expect(P(lang, 'p1').cbp).toBe(50);
    expect(lang.phase).toBe('end');
    const zeile = (target: number) =>
      legendItems('cabo', { ...kurz.rules, cb: { ...kurz.rules.cb, target } }).some(([z]) => z === '100');
    expect([zeile(50), zeile(100)]).toEqual([false, true]);
  });

  it('Rufer geschützt: Wer gerufen hat, schnappt selbst auch nicht mehr, die KI versucht es nicht', () => {
    for (const guard of [true, false]) {
      const st = table('cabo', { cb: { snap: true, guard } as Rules['cb'] });
      const wer = st.players[st.turn].id;
      expect(act(st, wer, { type: 'cbcabo' })).toBeNull();
      const C = st.cb!;
      C.pile.push('S5');
      C.P[wer][0].c = 'H5';
      const a = { type: 'cbsnap', id: C.P[wer][0].id } as const;
      expect(codeOf(cbWhyNot(viewFor(st, wer), wer, a)), String(guard)).toBe(guard ? 'cb.guardSelf' : null);
      if (guard) for (let i = 0; i < 20; i++) expect(botDecide(viewFor(st, wer, true), rngF(i), 'normal')).toBeNull();
      // Am Tisch schon vorher: kein Knopf, und die angetippte Karte nennt den Grund
      App.me = wer;
      const v = viewFor(st, wer);
      expect(cbCanSnap(v)).toBe(!guard);
      expect(codeOf(cbWhyNot(v, wer, cbProbe(v, a.id)!))).toBe(guard ? 'cb.guardSelf' : 'any.notYourTurn');
      App.me = '';
      expect(codeOf(act(st, wer, a)), String(guard)).toBe(guard ? 'cb.guardSelf' : null);
    }
  });

  it('Duell bei gleichen Punkten: Der bessere Platz gewinnt, auch bei Pasch', () => {
    for (const game of ['cabo', 'pasch'] as const) {
      const st = newState('h', 'Mia');
      addPlayer(st, 'p1', 'Ben');
      st.game = game;
      for (const [a, b, res] of [
        [1, 2, 'won'],
        [3, 2, 'lost'],
        [1, 1, 'tie'],
      ] as const) {
        Object.assign(P(st, 'h'), { cbp: 40, place: a });
        Object.assign(P(st, 'p1'), { cbp: 40, place: b });
        st.rematchDuel = { by: 'h', vs: 'p1', game: st.games, n: 1 };
        settleDuel(st);
        expect(st.rematchDuel.res, game).toBe(res);
      }
    }
  });
});

describe('Schnautz: Wer fängt an', () => {
  it('Verlieren mehrere und der Erste davon ist raus, beginnt der andere', () => {
    const st = table('schnautz');
    st.phase = 'play';
    st.dealer = 0;
    st.hands = { h: ['HA', 'HK', 'S9'], p1: ['C7', 'S8', 'H9'], p2: ['D7', 'H8', 'S9'] };
    P(st, 'p1').lives = 0;
    finishRound(st, 'knock', 'h');
    expect([P(st, 'p1').out, P(st, 'p2').out]).toEqual([true, false]);
    expect(st.loser).toBe('p2');
    // Sind alle Verlierer raus, zählt weiter der Erste
    P(st, 'p2').lives = 0;
    P(st, 'p1').out = false;
    finishRound(st, 'knock', 'h');
    expect(st.loser).toBe('p1');
  });
});

describe('„Bereit“ holt zurück', () => {
  it('ein eigener Tipp ja, das Bereitmelden für Abwesende nicht', () => {
    for (const auto of [false, true]) {
      const st = table('schnautz');
      finishRound(st, 'knock', 'h');
      expect(st.phase).toBe('end');
      Object.assign(P(st, 'p1'), { away: true, afk: 3 });
      expect(act(st, 'p1', { type: 'ready' }, rngF(1), auto)).toBeNull();
      expect(P(st, 'p1').away).toBe(auto ? true : undefined);
      expect(st.log.some((e) => e.k === 'here')).toBe(!auto);
    }
  });
});

describe('Mehr Zeit (Frage 107)', () => {
  it('steht erst mit seiner Regel zur Wahl und zählt als Sonderregel', () => {
    for (const [g, sub, regel] of [
      ['shithead', 'sh', 'four'],
      ['cabo', 'cb', 'snap'],
    ] as const) {
      const wahl = (r: Rules) => ruleDefs(r, g).some((d) => d.key === 'slow');
      const nur = sanitizeRules({ [sub]: { slow: true } });
      expect(nur[sub].slow, g).toBe(false);
      expect(wahl(nur), g).toBe(false);
      const an = sanitizeRules({ [sub]: { slow: true, [regel]: true } });
      expect(an[sub].slow, g).toBe(true);
      expect(wahl(an), g).toBe(true);
      expect(ruleTags(an, g).filter((t) => t.startsWith(sub))).toEqual([`${sub}.${regel}`, `${sub}.slow`]);
      expect(
        legendItems(g, an).some(([z]) => z === '⏱️'),
        g,
      ).toBe(true);
      // Regel aus: „Mehr Zeit“ geht mit
      expect(sanitizeRules({ [sub]: { [regel]: false } }, an)[sub].slow, g).toBe(false);
    }
  });

  it('das Fenster zum Reinwerfen steht 5 statt 2 Sekunden offen', () => {
    expect([SH_WIN_MS, SH_WIN_SLOW_MS]).toEqual([2000, 5000]);
    expect(shWinMs(sanitizeRules({ sh: { four: true } }))).toBe(2000);
    expect(shWinMs(sanitizeRules({ sh: { four: true, slow: true } }))).toBe(5000);
  });
});
