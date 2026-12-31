/*
 * Partieende in der App, alle zehn Spiele über ganze KI-Partien. Zwei Arten von Spielen (User, 28.12.2026): In Durak,
 * Shithead und Schocken steht groß, wer verliert, sonst groß, wer gewinnt, und der Letzte klein. Vor der Enthüllung
 * verrät die Szene weder Sieger noch Letzten, danach stimmen die Plätze im Blatt mit der Wertung überein.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  sfx: () => () => undefined,
  sfxCalm: () => undefined,
}));

import { loadTaunts } from '../../src/content/taunt-pots';
import { TISCH } from '../../src/content/texts/tisch';
import { act } from '../../src/game/actions';
import { finalRanking } from '../../src/game/evening';
import { LOSER_NAME } from '../../src/game/games';
import { paTotal } from '../../src/game/pasch';
import { addPlayer, maxSeats, newState } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J } from '../../src/native/tisch/base';
import { cabo } from '../../src/native/tisch/cabo';
import { durak } from '../../src/native/tisch/durak';
import { gier } from '../../src/native/tisch/gier';
import { glocke } from '../../src/native/tisch/glocke';
import { maumau } from '../../src/native/tisch/maumau';
import { bunt } from '../../src/native/tisch/bunt';
import { pasch } from '../../src/native/tisch/pasch';
import { raus } from '../../src/native/tisch/raus';
import { romme } from '../../src/native/tisch/romme';
import { schnautz } from '../../src/native/tisch/schnautz';
import { schocken } from '../../src/native/tisch/schocken';
import { shithead } from '../../src/native/tisch/shithead';
import { App } from '../../src/ui/app';
import { hideShithead } from '../../src/ui/ceremony';
import { heroOf, planOf } from '../../src/ui/ceremony-plan';
import { winHead } from '../../src/ui/render/result';
import { playOut, PLAYABLE, rngF } from './helpers';
import '../../src/ui/cabo/index';
import '../../src/ui/durak/index';
import '../../src/ui/gier/index';
import '../../src/ui/bunt/index';
import '../../src/ui/glocke/index';
import '../../src/ui/raus/index';
import '../../src/ui/maumau/index';
import '../../src/ui/pasch/index';
import '../../src/ui/romme/index';
import '../../src/ui/schocken/index';

const SPIEL = { bunt, cabo, durak, gier, glocke, maumau, pasch, raus, romme, schnautz, schocken, shithead };
const VERLIERER: readonly GameKind[] = ['durak', 'shithead', 'schocken'];
/** Hier hat der Letzte einen Titel, er steht klein unter dem Sieger */
const MIT_LETZTEM: readonly GameKind[] = ['bunt', 'gier', 'glocke', 'maumau', 'romme'];

/** Ganze Partie, dazu der Stand direkt vor dem letzten Zug */
function partie(game: GameKind, seed: number, leute: number): { st: State; prev: State } {
  const rng = rngF(seed);
  const st: State = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: leute } }, rng);
  for (let i = 1; i < leute; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng), game).toBeNull();
  let prev = st;
  playOut(st, rng, (s) => ((prev = structuredClone(s)), false));
  expect(st.phase, `${game} ${seed}`).toBe('over');
  return { st, prev };
}

const sicht = (st: State, me: string, zerHide = ''): J => {
  Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', view: viewFor(st, me), zerHide });
  return SPIEL[st.game as keyof typeof SPIEL].build(App.view!).szene;
};

beforeEach(async () => {
  vi.useFakeTimers();
  // Durak malt die Narrenschellen als eigenes Stück CSS, das kommt nach dem Laden auch hier an
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({}),
    head: { append: () => undefined },
  });
  await loadTaunts();
  await Promise.all([import('../../src/ui/shithead/kino'), import('../../src/ui/schnautz/kino')]);
});

describe.each(PLAYABLE)('%s', (game) => {
  it('nennt groß die richtige Person, Plätze wie in der Wertung, und vorher verrät nichts den Ausgang', () => {
    let gekroent = 0;
    for (let s = 1; s <= 6; s++) {
      const { st, prev } = partie(game, s, s % 2 ? maxSeats(game) : 2 + (s % 3));
      const look = planOf(game);
      const end = st.log.filter((e) => look.kind !== 'none' && e.k === look.endKind).pop()!;
      const held = heroOf(end);
      const wer = (id: string, me: string): string => (id === me ? 'Du' : st.players.find((p) => p.id === id)!.name);
      if (held) {
        expect(held === st.winner, `${game}: Hauptperson`).toBe(!VERLIERER.includes(game));
        gekroent++;
      }
      for (const { id: me } of st.players) {
        // Vor der Enthüllung
        if (MIT_LETZTEM.includes(game)) {
          sicht(prev, me);
          const v = viewFor(st, me);
          hideShithead(
            v,
            v.log.filter((e) => e.n > prev.n),
          );
          expect(App.zerHide).toBe(held ?? '');
          if (held) {
            const vor = sicht(st, me, held);
            expect(vor.ergebnis).toBeUndefined();
            for (const p of vor.plaetze as J[]) {
              expect([p.zeichen, p.marken, p.etikett], `${game} ${s} ${me}`).toEqual([undefined, undefined, undefined]);
              expect(p.zustaende ?? []).not.toContain('vorn');
              expect(p.sag).not.toContain(LOSER_NAME[game]);
            }
          }
        }
        // Danach
        const e = sicht(st, me).ergebnis as { titel: string; text?: string; schluessel?: string; zeilen: J[] };
        expect(Object.fromEntries(e.zeilen.map((z) => [z.platz, z.rang]))).toEqual(
          Object.fromEntries(finalRanking(st).map(([id, place]) => [id, place])),
        );
        expect(e.schluessel).toBe(held);
        if (held) expect(e.titel).toContain(wer(held, me));
        if (MIT_LETZTEM.includes(game) && end.p) {
          expect(e.text).toContain(wer(end.p, me));
          expect(e.text).toContain(LOSER_NAME[game]);
        }
        if (VERLIERER.includes(game) && held)
          expect(/Du gewinnst/.test(e.text ?? ''), `${game}: mein Sieg`).toBe(me === st.winner);
      }
    }
    // Ohne eine einzige Enthüllung hätte der Test nichts geprüft
    expect(gekroent).toBeGreaterThan(1);
  }, 60_000);
});

/** Endpunkte je Platz, wo es welche gibt */
const PUNKTE: Partial<Record<GameKind, (st: State, id: string) => number>> = {
  bunt: (st, id) => st.bu!.sum[id],
  cabo: (st, id) => st.players.find((p) => p.id === id)!.cbp ?? 0,
  gier: (st, id) => st.gi!.sum[id],
  maumau: (st, id) => st.mm!.sum[id],
  pasch: (st, id) => paTotal(st.pa!.P[id], st.pa!.x[id]),
  romme: (st, id) => st.ro!.sum[id],
};
it.each(PLAYABLE)(
  '%s um Coins: Neben dem Betrag passt `kurz`, wo es Punkte gibt, sind es die Endpunkte',
  (game) => {
    for (let s = 1; s <= 6; s++) {
      const { st } = partie(game, s, s % 2 ? maxSeats(game) : 2 + (s % 3));
      const zeilen = (me: string): J[] => (sicht(st, me).ergebnis as { zeilen: J[] }).zeilen;
      for (const { id: me } of st.players) {
        delete st.rules.stake;
        const ohne = zeilen(me);
        st.rules.stake = 100;
        const mit = zeilen(me);
        // Nur `kurz` ist anders
        expect(mit.map((z) => ({ ...z, kurz: 0 }))).toEqual(ohne.map((z) => ({ ...z, kurz: 0 })));
        for (const z of mit) {
          const kurz = z.kurz as string;
          expect(kurz, `${game} ${s}`).toBeTruthy();
          expect(kurz.length, `${game} ${s}: ${kurz}`).toBeLessThanOrEqual(9);
          const punkte = PUNKTE[game]?.(st, z.platz as string);
          if (punkte !== undefined) expect(kurz).toBe(TISCH.points(punkte < 0 ? `−${-punkte}` : punkte));
        }
      }
      console.log(
        game,
        s,
        zeilen('h')
          .map((z) => z.kurz)
          .join(' | '),
      );
    }
  },
  60_000,
);

it('Schnautz: Wer in derselben Runde rausfliegt, teilt sich den Platz', () => {
  const { st } = partie('schnautz', 1, 4);
  const [a, b, c] = st.players.filter((p) => p.id !== st.winner);
  a.outRound = b.outRound = 5;
  c.outRound = 3;
  const e = sicht(st, 'h').ergebnis as { zeilen: J[] };
  expect(e.zeilen.map((z) => z.rang)).toEqual([1, 2, 2, 4]);
});

it('Kopf im Blatt: Sieger und Letzter, nur Sieger, nur Letzter, keiner von beiden', () => {
  const st = newState('h', 'Mia');
  addPlayer(st, 'a', 'Lena');
  App.me = 'h';
  const kopf = (win: string | null, last: string): string[] => {
    const { title, lead } = winHead(viewFor(st, 'h'), win, last);
    return [title.replace(/<[^>]+>/g, ''), lead];
  };
  expect([
    kopf('a', 'Rudi ist der Hamster!'),
    kopf('h', ''),
    kopf(null, 'Rudi ist der Hamster!'),
    kopf(null, ''),
  ]).toEqual([
    ['Lena gewinnt!', 'Rudi ist der Hamster!'],
    ['Du gewinnst!', ''],
    ['Vorne liegen mehrere gleichauf', 'Rudi ist der Hamster!'],
    ['Vorne liegen mehrere gleichauf', 'Die Krone bleibt, wo sie ist.'],
  ]);
});
