/*
 * Kein Spruch steht mit einer Lücke da. Fund vom 27.12.2026: Alle Sprüche zu vollen Händen bei Rommé brauchten eine Zahl,
 * die der Aufruf nicht mitgab, am Tisch und in der App stand „Ben bleibt auf  Punkten sitzen“. Hier laufen ganze Partien
 * aller Spiele aus Sicht aller Plätze durch Meldungen, Zeremonie und Ergebnisblatt. Jeder Aufruf von `taunt` füllt dabei alle
 * Sprüche seines Topfs, und jeder Topf mit Zahl oder Titel muss drangekommen sein.
 */
import { beforeEach, expect, it, vi } from 'vitest';
import type { TauntData } from '../../src/ui/taunts';

const calls = vi.hoisted(() => new Map<string, Set<string>>());
vi.mock('../../src/ui/taunts', async (orig) => {
  const o = await orig<typeof import('../../src/ui/taunts')>();
  return {
    ...o,
    taunt: (cat: string, data?: TauntData | null, seed?: string | number): string => {
      const has = [data?.name && 'name', data?.n != null && !Number.isNaN(data.n) && 'n', data?.what && 'what'];
      if (!calls.has(cat)) calls.set(cat, new Set());
      calls.get(cat)!.add(JSON.stringify(has.filter(Boolean)));
      return o.taunt(cat, data, seed);
    },
  };
});
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  sfx: () => () => undefined,
  sfxCalm: () => undefined,
}));

import { loadTaunts, TAUNTS } from '../../src/content/taunt-pots';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, LogEntry, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { cabo } from '../../src/native/tisch/cabo';
import { durak } from '../../src/native/tisch/durak';
import { gier } from '../../src/native/tisch/gier';
import { glocke } from '../../src/native/tisch/glocke';
import { maumau } from '../../src/native/tisch/maumau';
import { bunt } from '../../src/native/tisch/bunt';
import { pasch } from '../../src/native/tisch/pasch';
import { raus } from '../../src/native/tisch/raus';
import { romme } from '../../src/native/tisch/romme';
import { schocken } from '../../src/native/tisch/schocken';
import { schnautz } from '../../src/native/tisch/schnautz';
import { shithead } from '../../src/native/tisch/shithead';
import { App } from '../../src/ui/app';
import { message } from '../../src/ui/ceremony';
import { planOf, type Stage } from '../../src/ui/ceremony-plan';
import { needUI } from '../../src/ui/game-ui';
import type { LevelCtx } from '../../src/ui/levels';
import { betEffect } from '../../src/ui/render/bets';
import { schnautzEffect } from '../../src/ui/schnautz/effects';
import { shitheadEffect } from '../../src/ui/shithead/effects';
import { LAZY_SCREEN } from '../../src/ui/taunts';
import { playOut, PLAYABLE, rngF } from './helpers';

const SCENE = { bunt, cabo, durak, gier, glocke, maumau, pasch, raus, romme, schnautz, schocken, shithead };
const IDS = ['h', 'a', 'b', 'c'];

const effect = (c: LevelCtx, e: LogEntry): void => {
  if (c.v.game === 'shithead') shitheadEffect(c, e);
  else if (c.v.game === 'schnautz') schnautzEffect(c, e);
  else needUI(c.v.game).effect(c, e);
};
/** Zeichnen braucht ein echtes DOM, der Spruch ist dann schon geholt */
const versuch = (f: () => unknown): void => {
  try {
    f();
  } catch {
    // siehe oben
  }
};
/** Als hätte jeder Platz an diesem Tisch schon dreimal verloren und gewonnen */
const oft = (v: View): View => {
  const x = structuredClone(v);
  for (const p of x.players) {
    Object.assign(p, { shc: 3, dkc: 3, cbc: 3 });
    p.stats = { ...p.stats, [v.game]: { games: 3, wins: 3, lost: 3 } } as typeof p.stats;
  }
  return x;
};

function partie(game: GameKind, seed: number): void {
  const rng = rngF(seed);
  const st: State = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game }, rng);
  // Volle Hände verspottet Rommé nur zwischen zwei Runden, „Alles weg“ gibt es nur mit „Wild“
  act(st, 'h', { type: 'rules', rules: { ro: { rounds: 5 }, bu: { wild: !(seed % 2) } } }, rng);
  IDS.slice(1, 2 + (seed % 3)).forEach((id, i) => addPlayer(st, id, ['Ben', 'Mia', 'Eva'][i]));
  expect(act(st, 'h', { type: 'start' }, rng), game).toBeNull();
  const ids = st.players.map((p) => p.id);
  let prev = Object.fromEntries(ids.map((id) => [id, viewFor(st, id)]));
  let seen = st.n;
  const schau = (): void => {
    if (st.n === seen) return;
    const now = Object.fromEntries(ids.map((id) => [id, viewFor(st, id)]));
    for (const id of ids) {
      const v = now[id];
      const fresh = v.log.filter((e) => e.n > seen);
      Object.assign(App, { me: id, role: id === 'h' ? 'host' : 'guest', view: v, zerHide: '' });
      const c = { prev: prev[id], v, fresh, me: id, seqd: false };
      for (const e of fresh) versuch(() => effect(c, e));
      // Tippt eine KI auf mich, das kommt in diesen Partien zu selten vor
      if (v.sh) versuch(() => betEffect(c, { n: v.n + 1, k: 'shbet', p: ids.find((x) => x !== id)!, on: id } as never));
      if (v.phase === 'end' || v.phase === 'over')
        for (const x of [v, oft(v)]) {
          versuch(() => SCENE[game as keyof typeof SCENE].build((App.view = x)));
          const look = planOf(game);
          for (const e of look.kind === 'none' ? [] : fresh.filter((y) => y.k === look.endKind))
            versuch(() => message(x, e as Parameters<typeof message>[1], look as Stage));
        }
    }
    prev = now;
    seen = st.n;
  };
  playOut(st, rng, () => {
    schau();
    return false;
  });
  schau();
  expect(st.phase, game).toBe('over');
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false, querySelector: () => null, querySelectorAll: () => [] });
  await loadTaunts();
  // Laden sonst erst nach dem Test zu Ende
  await Promise.all([import('../../src/ui/shithead/kino'), import('../../src/ui/schnautz/kino')]);
});

const braucht = (s: string): string[] => ['name', 'n', 'what'].filter((k) => s.includes(`{${k}}`));

it('jeder Spruch bekommt, was seine Platzhalter brauchen', () => {
  for (const g of PLAYABLE) for (let s = 1; s <= 12; s++) partie(g, s);
  const pots = { ...TAUNTS.screen, ...LAZY_SCREEN };
  const luecken: string[] = [];
  for (const [cat, daten] of calls)
    for (const s of pots[cat] ?? [])
      for (const d of daten) {
        const fehlt = braucht(s).filter((k) => !(JSON.parse(d) as string[]).includes(k));
        if (fehlt.length) luecken.push(`${cat} ohne ${fehlt.join(' und ')}: ${s}`);
      }
  // Ohne Namen steht „jemand“ da, ohne Zahl oder Titel bliebe eine Lücke
  const nie = Object.keys(pots).filter((k) => !calls.has(k) && pots[k].some((s) => /\{(n|what)\}/.test(s)));
  expect({ luecken, nie }).toEqual({ luecken: [], nie: [] });
}, 60_000);
