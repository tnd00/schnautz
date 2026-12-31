/*
 * English twin of gamesettings-doc.ts: game settings as data for the bridge and the web sheet. Logic must stay the
 * same as in the original. Only load via import(), never in the entry chunk.
 */
import { rejectText, ctxOfView } from '../../content/texts';
import { CB_POWER_SECS, paFirstSecs } from '../../game/clock';
import {
  CB_TARGETS,
  DEFAULT_RULES,
  DK_DECKS,
  GI_GOALS,
  GL_HAULS,
  RA_FIGS,
  openTurnSecs,
  BU_ROUNDS,
  MM_ROUNDS,
  RO_ROUNDS,
  SC_HALVES,
  TURN_SECS,
} from '../../game/constants';
import { unreachable } from '../../game/games';
import { rj } from '../../game/reject';
import type { GameKind, Rules, View } from '../../game/types';
import { num } from '../dom';
import { pById } from '../helpers';
import { deckLabel, perTurn, resetRulesFor, ruleDefs, turnLabel, type RuleDef } from './gamesettings';

type Value = boolean | number | string;

export interface GameSettingsItem {
  /** Path in `rules`, sub objects with a dot (sh.four, cb.target, pa.call) */
  key: string;
  title: string;
  text?: string;
  kind: 'toggle' | 'choice' | 'stepper';
  value: Value;
  options?: { value: Value; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** Why it is locked, only when locked */
  locked?: string;
}

export interface GameSettingsDoc {
  game: GameKind;
  /** Only the host changes things */
  editable: boolean;
  host: string;
  items: GameSettingsItem[];
  /** Defaults that differ from the current value, as one act rules with dot paths */
  reset: Record<string, Value>;
}

/** AFK (2.9): after three timeouts in a row the AI keeps playing until you are back */
const AFK = "Then the AI moves once for you, after three missed turns in a row it plays until you're back";
const AFK3 = "after three missed turns in a row the AI plays until you're back";

/** Subtitle for time per turn (src/game/clock.ts). */
export function turnSub(s: number, game: GameKind): string {
  if (!s) return 'Nobody gets rushed';
  switch (game) {
    case 'shithead':
      return `${AFK}. In the swap round after ${s * 2} s`;
    case 'cabo':
      return `${AFK}. First look ${s * 2} s, a power adds ${CB_POWER_SECS} s`;
    case 'pasch':
      // The clock runs per roll, first round one step shorter, half again after the third (src/game/clock.ts)
      return `${AFK}. Per roll, first round ${paFirstSecs(s)} s, half as long again after the third`;
    case 'schocken':
      return `${AFK}. Counts per roll`;
    case 'schnautz':
    case 'durak':
    case 'romme':
      return AFK;
    // As in the chapter "Time limit" (rules-doc.en.ts)
    case 'maumau':
    case 'bunt':
      return `Then you draw automatically, ${AFK3}`;
    case 'gier':
      return `Then you're full, ${AFK3}`;
    case 'glocke':
      return `Then your card flips by itself, ${AFK3}`;
    case 'raus':
      return `Then you roll and move by yourself, ${AFK3}`;
    default:
      return unreachable(game);
  }
}

export const timeTitle = (g: GameKind): string => `Time ${perTurn(g)}`;

/** Lives limits as in sanitizeRules (src/game/state.ts) */
const LIVES_MIN = 1;
const LIVES_MAX = 6;

/** Numbers and choices only one game has: lives in Thirty-One, target points in Sneak Peek. */
export type ExtraDef =
  | { key: 'lives'; title: string; sub: string; value: number; def: number }
  | {
      key:
        | 'cb.target'
        | 'dk.deck'
        | 'sc.halves'
        | 'ro.rounds'
        | 'mm.rounds'
        | 'gi.goal'
        | 'gl.hauls'
        | 'ra.figs'
        | 'bu.rounds';
      title: string;
      sub: string;
      value: number;
      def: number;
      options: readonly number[];
      lock?: string;
    };

/** With coins at stake without the value sanitizeRules would quietly reset */
const unless = (r: Rules, all: readonly number[], bad: number): readonly number[] =>
  r.stake ? all.filter((n) => n !== bad) : all;

export function extraDef(r: Rules, g: GameKind): ExtraDef | null {
  switch (g) {
    case 'schnautz':
      return {
        key: 'lives',
        title: 'Lives each',
        sub: 'Lose your last one and you swim, but you keep playing',
        value: r.lives,
        def: DEFAULT_RULES.lives,
      };
    case 'durak':
      return {
        key: 'dk.deck',
        title: 'Deck size',
        sub: 'Auto means 36, or 52 from 7 people. 24 is enough for up to 4, beyond that the next bigger deck is used',
        value: (r.dk ?? DEFAULT_RULES.dk).deck,
        def: DEFAULT_RULES.dk.deck,
        options: DK_DECKS,
      };
    case 'cabo':
      if (r.cb?.rounds) return null;
      return {
        key: 'cb.target',
        title: 'Target points',
        sub: 'Whoever goes over ends the game',
        value: (r.cb ?? DEFAULT_RULES.cb).target,
        def: DEFAULT_RULES.cb.target,
        options: CB_TARGETS,
      };
    case 'schocken':
      // For coins it's always two (scHalves in src/game/schocken.ts)
      return {
        key: 'sc.halves',
        title: 'Halves',
        sub: 'Auto means two, or one with 7 or more people. Always two when playing for coins',
        value: (r.sc ?? DEFAULT_RULES.sc).halves,
        def: DEFAULT_RULES.sc.halves,
        options: unless(r, SC_HALVES, 1),
      };
    case 'romme':
      return {
        key: 'ro.rounds',
        title: 'Rounds',
        sub: 'Points from all rounds are added up',
        value: (r.ro ?? DEFAULT_RULES.ro).rounds,
        def: DEFAULT_RULES.ro.rounds,
        options: RO_ROUNDS,
      };
    case 'maumau':
      // Um Coins nie fünf (sanitizeRules in src/game/state.ts)
      return {
        key: 'mm.rounds',
        title: 'Rounds',
        sub: 'Points from all rounds are added up. With coins at stake, 3 at most',
        value: (r.mm ?? DEFAULT_RULES.mm).rounds,
        def: DEFAULT_RULES.mm.rounds,
        options: unless(r, MM_ROUNDS, 5),
      };
    case 'gier':
      // Never 100 for coins (sanitizeRules)
      return {
        key: 'gi.goal',
        title: 'Goal',
        sub: "With 100 points you're done in a few minutes. With coins at stake, at least 200",
        value: (r.gi ?? DEFAULT_RULES.gi).goal,
        def: DEFAULT_RULES.gi.goal,
        options: unless(r, GI_GOALS, 100),
      };
    case 'glocke':
      // Never 5 for coins (sanitizeRules)
      return {
        key: 'gl.hauls',
        title: 'Piles',
        sub: 'The game ends after this many piles have been won. With coins at stake, at least 10',
        value: (r.gl ?? DEFAULT_RULES.gl).hauls,
        def: DEFAULT_RULES.gl.hauls,
        options: unless(r, GL_HAULS, 5),
      };
    case 'bunt':
      return {
        key: 'bu.rounds',
        title: 'Rounds',
        sub: 'Points from all rounds are added up. With coins at stake, always just one',
        value: (r.bu ?? DEFAULT_RULES.bu).rounds,
        def: DEFAULT_RULES.bu.rounds,
        options: BU_ROUNDS,
        ...(r.stake ? { lock: 'Not when playing for coins.' } : {}),
      };
    case 'raus':
      return {
        key: 'ra.figs',
        title: 'Pieces per person',
        sub: 'More pieces take a good deal longer. With coins at stake, at least 3',
        value: (r.ra ?? DEFAULT_RULES.ra).figs,
        def: DEFAULT_RULES.ra.figs,
        options: unless(r, RA_FIGS, 2),
      };
    case 'shithead':
    case 'pasch':
      return null;
    default:
      return unreachable(g);
  }
}

const PREFIX: Record<RuleDef['attr'], string> = {
  rule: '',
  shrule: 'sh.',
  dkrule: 'dk.',
  cbrule: 'cb.',
  parule: 'pa.',
  scrule: 'sc.',
  rorule: 'ro.',
  mmrule: 'mm.',
  girule: 'gi.',
  rarule: 'ra.',
  burule: 'bu.',
};

/** The sheet rows in order: number or choice of the game, switches, time per turn */
function itemsOf(r: Rules, g: GameKind): GameSettingsItem[] {
  const x = extraDef(r, g);
  const extra: GameSettingsItem[] = !x
    ? []
    : x.key === 'lives'
      ? [
          {
            key: x.key,
            title: x.title,
            text: x.sub,
            kind: 'stepper',
            value: num(x.value),
            min: LIVES_MIN,
            max: LIVES_MAX,
            step: 1,
          },
        ]
      : [
          {
            key: x.key,
            title: x.title,
            text: x.sub,
            kind: 'choice',
            value: x.value,
            options: x.options.map((n) => ({ value: n, label: x.key === 'cb.target' ? String(num(n)) : deckLabel(n) })),
            ...(x.lock ? { locked: x.lock } : {}),
          },
        ];
  const s = r.turnSecs;
  return [
    ...extra,
    ...ruleDefs(r, g).map((d): GameSettingsItem => ({
      key: PREFIX[d.attr] + d.key,
      title: d.label,
      text: d.sub,
      kind: 'toggle',
      value: d.on,
      ...(d.lock ? { locked: d.lock } : {}),
    })),
    {
      key: 'turnSecs',
      title: timeTitle(g),
      text: turnSub(s, g),
      kind: 'choice',
      value: s,
      // W62: at an open table only the three steps of the game
      options: (r.open ? openTurnSecs(g) : TURN_SECS).map((n) => ({ value: n, label: turnLabel(n, g) })),
    },
  ];
}

/** Defaults like the reset button (resetRulesFor), flat with dot paths, only what differs */
function resetOf(r: Rules, g: GameKind): Record<string, Value> {
  const cur = r as unknown as Record<string, unknown>;
  const out: Record<string, Value> = {};
  for (const [k, d] of Object.entries(resetRulesFor(g))) {
    if (d && typeof d === 'object') {
      const now = (cur[k] ?? DEFAULT_RULES[k as keyof Rules]) as Record<string, unknown>;
      for (const [sk, sd] of Object.entries(d as unknown as Record<string, Value>))
        // Fixed with coins at stake, nothing to reset
        if (now[sk] !== sd && !(r.stake && k === 'ra' && sk === 'zwang')) out[`${k}.${sk}`] = sd;
    } else if (cur[k] !== d) out[k] = d as Value;
  }
  return out;
}

/** W67: default rules of a game without a table, for the Play now sheet in the app */
export function gameSettingsDocFor(g: GameKind): GameSettingsDoc {
  // Play now only looks for open tables, so only the three turn time steps (W62)
  const r = { ...DEFAULT_RULES, ...resetRulesFor(g), open: true } as Rules;
  return { game: g, editable: true, host: '', items: itemsOf(r, g), reset: resetOf(r, g) };
}

export function gameSettingsDoc(v: View): GameSettingsDoc {
  const g = v.game;
  const editable = v.me === v.host;
  const locked = v.phase === 'lobby' ? undefined : rejectText(rj('any.lobbyOnly'), ctxOfView(v));
  return {
    game: g,
    editable,
    host: pById(v, v.host)?.name ?? '',
    items: itemsOf(v.rules, g).map((it) => (locked ? { ...it, locked } : it)),
    reset: resetOf(v.rules, g),
  };
}
