/*
 * Zusatzregeln (2.33): Je Spiel spielen KIs Partien mit zufällig gemischten neuen und alten Regeln. Jede Partie endet,
 * jede Ansicht und jeder Stand besteht die Prüfung des Gasts, auch wenn zwischendurch die Uhr abläuft (Ersatzzug).
 * Die Bedeutung jeder einzelnen Regel steht in regeln-<spiel>.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots';
import { registerBot } from '../../src/bots/lazy';
import { botCabo } from '../../src/bots/cabo';
import { botPasch } from '../../src/bots/pasch';
import { act, fallbackMove } from '../../src/game/actions';
import { DEFAULT_RULES, DK_DECKS, MAX_SEATS, turnDefault } from '../../src/game/constants';
import { RULE_TAGS_MAX, ruleTags } from '../../src/game/games';
import { roLogic } from '../../src/game/romme';
import { botRomme } from '../../src/bots/romme';
import { mmLogic } from '../../src/game/maumau';
import { botMaumau } from '../../src/bots/maumau';
import { giLogic } from '../../src/game/gier';
import { glLogic } from '../../src/game/glocke';
import { raLogic } from '../../src/game/raus';
import { botRaus } from '../../src/bots/raus';
import { botGier } from '../../src/bots/gier';
import { registerLogic } from '../../src/game/lazy-games';
import { scLogic } from '../../src/game/schocken';
import { botSchocken } from '../../src/bots/schocken';
import { paLogic } from '../../src/game/pasch';
import { addPlayer, migrate, newState, sanitizeRules } from '../../src/game/state';
import type { Action, GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { imBau, rngF } from './helpers';

registerLogic('pasch', paLogic);
registerBot('cabo', botCabo);
registerBot('pasch', botPasch);
registerLogic('schocken', scLogic);
registerBot('schocken', botSchocken);
registerLogic('romme', roLogic);
registerBot('romme', botRomme);
registerLogic('maumau', mmLogic);
registerBot('maumau', botMaumau);
registerLogic('gier', giLogic);
registerLogic('glocke', glLogic);
registerLogic('raus', raLogic);
registerBot('raus', botRaus);
registerBot('glocke', (v) => (v.phase === 'play' && v.gl?.turn === v.me ? { type: 'glflip' } : null));
registerBot('gier', botGier);

/** Neue Regeln je Spiel als Punkt-Pfade wie im Verzeichnis */
const NEU: Readonly<Record<GameKind, readonly string[]>> = {
  schnautz: ['oneSwim', 'low21', 'noPass'],
  shithead: ['sh.nine', 'sh.luck'],
  durak: ['dk.deck=24', 'dk.deck=36', 'dk.deck=52', 'dk.near', 'dk.five', 'dk.show', 'dk.six', 'dk.cheat'],
  cabo: ['cb.rounds', 'cb.among', 'cb.fifth'],
  pasch: ['pa.save', 'pa.served', 'pa.low'],
  schocken: ['sc.doof', 'sc.ones', 'sc.nine', 'sc.three', 'sc.hand', 'sc.halves=1', 'sc.halves=2'],
  romme: ['ro.first40', 'ro.klopfen', 'ro.late', 'ro.around', 'ro.pure', 'ro.rounds=3', 'ro.rounds=5'],
  maumau: ['mm.jack', 'mm.ace', 'mm.nine', 'mm.eight', 'mm.noplay', 'mm.noend', 'mm.rounds=1', 'mm.rounds=5'],
  bunt: ['bu.swap', 'bu.draw', 'bu.rounds=3'],
  gier: ['gi.plain', 'gi.goal=100', 'gi.goal=300'],
  glocke: ['gl.hauls=5', 'gl.hauls=15'],
  raus: ['ra.zwang', 'ra.haus', 'ra.tor', 'ra.sechs', 'ra.figs=2', 'ra.figs=4'],
};
const SUB = {
  shithead: 'sh',
  durak: 'dk',
  cabo: 'cb',
  pasch: 'pa',
  schocken: 'sc',
  romme: 'ro',
  maumau: 'mm',
  bunt: 'bu',
  gier: 'gi',
  glocke: 'gl',
  raus: 'ra',
} as const;
const GAMES = Object.keys(NEU) as GameKind[];

/** Alle Schalter eines Spiels zufällig, Zahlen bleiben im Standard */
function gemischt(game: GameKind, rnd: () => number): NonNullable<Extract<Action, { type: 'rules' }>['rules']> {
  const mix = (o: object): Record<string, unknown> =>
    Object.fromEntries(Object.entries(o).flatMap(([k, d]) => (typeof d === 'boolean' ? [[k, rnd() < 0.5]] : [])));
  if (game === 'schnautz') {
    const r = mix(DEFAULT_RULES);
    delete r.fill;
    delete r.open;
    return r;
  }
  const s = SUB[game];
  return { [s]: { ...mix(DEFAULT_RULES[s]), ...(game === 'durak' ? { deck: DK_DECKS[Math.floor(rnd() * 4)] } : {}) } };
}

describe('Zusatzregeln', () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_700_000_000_000 }));
  afterEach(() => void vi.useRealTimers());

  it.each(GAMES.filter((g) => !imBau(g)))(
    '%s: jede Partie mit gemischten Regeln endet, Gäste nehmen jede Ansicht an',
    (game) => {
      for (let seed = 1; seed <= 60; seed++) {
        const rng = rngF(seed);
        const wahl = rngF(seed + 5000);
        const st: State = newState('h', 'Hanna');
        expect(act(st, 'h', { type: 'game', game }, rng)).toBeNull();
        const rules = { turnSecs: 0, seats: 8, ...gemischt(game, wahl) };
        expect(act(st, 'h', { type: 'rules', rules }, rng)).toBeNull();
        for (let i = 1; i < Math.min(MAX_SEATS[game], 2 + (seed % 7)); i++)
          expect(addPlayer(st, `p${i}`, `Gast ${i}`)).toBeNull();
        expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
        const wo = `${game} ${seed} ${st.players.length} Leute ${ruleTags(st.rules, game).join(' ')}`;
        let step = 0;
        for (; st.phase !== 'over' && step < 6000; step++) {
          if (st.sh?.win?.lock) act(st, st.host, { type: 'shunlock', id: st.sh.win.id }, rng);
          if (st.dk?.end) {
            // Eigener Schritt: Damit kann die Partie zu Ende sein
            act(st, st.host, { type: 'dkunlock', id: st.dk.end.id }, rng);
            continue;
          }
          let moved = false;
          if (st.phase !== 'play' || wahl() > 0.1)
            for (const p of st.players) {
              const a = botDecide(viewFor(st, p.id), rng, 'normal');
              if (!a) continue;
              const err = act(st, p.id, a, rng);
              expect(err, `${wo}: KI ${JSON.stringify(a)}`).toBeNull();
              moved = true;
              if (a.type !== 'ready') break;
            }
          if (!moved) fallbackMove(st, st.players[st.turn]?.id ?? 'h', rng);
          vi.advanceTimersByTime(1500);
          if (step % 7) continue;
          const me = st.players[step % st.players.length]!.id;
          expect(sanitizeView(JSON.parse(JSON.stringify(viewFor(st, me)))), `${wo}: Ansicht`).toBeTruthy();
          expect(sanitizeState(JSON.parse(JSON.stringify(st))), `${wo}: Stand`).toBeTruthy();
        }
        expect(st.phase, wo).toBe('over');
      }
    },
  );

  it('jeder Schlüssel passt ins Verzeichnis: höchstens 24 Zeichen, keiner doppelt, keiner fällt still weg', () => {
    for (const game of GAMES) {
      for (const tag of NEU[game]) {
        const [path, wert] = tag.split('=') as [string, string?];
        const [a, b] = path.split('.') as [string, string?];
        const v = wert ? Number(wert) : true;
        const extra = path === 'dk.show' ? { transfer: true } : {};
        const zeit = { turnSecs: turnDefault(game) };
        const r = sanitizeRules({ ...zeit, ...(b ? { [a]: { ...extra, [b]: v } } : { [a]: v }) });
        expect(ruleTags(r, game), tag).toEqual(path === 'dk.show' ? ['dk.transfer', tag] : [tag]);
        expect(tag).toMatch(/^[A-Za-z0-9_.=]{1,24}$/);
      }
      // Auch mit allen Schaltern auf einmal verkehrt bleibt nichts liegen
      const alle = (o: object) =>
        Object.fromEntries(Object.entries(o).flatMap(([k, d]) => (typeof d === 'boolean' ? [[k, !d]] : [])));
      const s = game === 'schnautz' ? null : SUB[game];
      const top = alle(DEFAULT_RULES) as Record<string, unknown>;
      delete top.fill;
      delete top.open;
      const tags = ruleTags(sanitizeRules(s ? { [s]: alle(DEFAULT_RULES[s]) } : { ...top, lives: 5 }), game);
      expect(tags.length, game).toBeLessThan(RULE_TAGS_MAX);
      expect(new Set(tags.map((t) => t.split('=')[0])).size).toBe(tags.length);
    }
  });

  it('was an einer anderen Regel hängt, fällt mit ihr weg, alte Stände bekommen die neuen Schalter aus', () => {
    expect(sanitizeRules({ dk: { show: true } }).dk.show).toBe(false);
    expect(sanitizeRules({ cb: { rounds: true, target: 50 } }).cb.target).toBe(DEFAULT_RULES.cb.target);
    expect(sanitizeRules({ pa: { short: true, served: true } }).pa.served).toBe(false);
    expect(sanitizeRules({ dk: { deck: 40 } }).dk.deck).toBe(0);
    const st = newState('h', 'Hanna');
    st.rules = JSON.parse(
      JSON.stringify({
        ...st.rules,
        dk: { transfer: true },
        oneSwim: undefined,
        pa: { more: true },
        cb: { snap: true },
      }),
    ) as State['rules'];
    migrate(st);
    expect(st.rules.dk).toEqual({ ...DEFAULT_RULES.dk, transfer: true });
    expect(st.rules.oneSwim).toBe(false);
    expect(st.rules.pa.low).toBe(false);
    expect(st.rules.cb.rounds).toBe(false);
  });
});
