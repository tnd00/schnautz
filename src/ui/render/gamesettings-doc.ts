// Englischer Zwilling: gamesettings-doc.en.ts, Logik dort gleich halten
/*
 * Einstellungen eines Spiels als Daten (W25): Die Swift-App zeigt „Spiel und Regeln“ in einem eigenen Bogen und holt
 * die Inhalte über die Brücke ({t:'get', what:'gamesettings'}, Typ GameSettingsDoc in BridgeData.swift). Quelle ist
 * dieselbe wie beim Bogen im Web: ruleDefs (gamesettings.ts), extraDef und turnSub von hier, die der Bogen
 * (gamesettings-sheet.ts) als HTML zeichnet. Nur per import() laden, nie ins Einstiegsstück.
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
  /** Pfad in `rules`, Unterobjekte mit Punkt (sh.four, cb.target, pa.call) */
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
  /** Grund, warum gesperrt, nur wenn gesperrt */
  locked?: string;
}

export interface GameSettingsDoc {
  game: GameKind;
  /** Nur der Gastgeber ändert */
  editable: boolean;
  host: string;
  items: GameSettingsItem[];
  /** Standardwerte, die vom aktuellen Wert abweichen, als eine act rules mit Punkt-Pfaden */
  reset: Record<string, Value>;
}

/** AFK (2.9): nach drei abgelaufenen Uhren hintereinander spielt die KI weiter, bis man wieder da ist */
const AFK = 'Danach zieht die KI einmal für dich, nach drei verpassten Zügen am Stück, bis du wieder da bist';
const AFK3 = 'nach drei verpassten Zügen am Stück spielt die KI, bis du wieder da bist';

/**
 * Untertitel zur Zeit pro Zug. Doppelte Zeit gibt es nur in der Shithead-Tauschrunde und beim Ansehen zu Beginn jeder
 * Cabo-Runde, bei Cabo dazu etwas mehr für Fähigkeiten (src/game/clock.ts).
 */
export function turnSub(s: number, game: GameKind): string {
  if (!s) return 'Niemand wird gehetzt';
  switch (game) {
    case 'shithead':
      return `${AFK}. In der Tauschrunde nach ${s * 2} s`;
    case 'cabo':
      return `${AFK}. Beim Ansehen nach ${s * 2} s, mit Fähigkeit ${CB_POWER_SECS} s später`;
    case 'pasch':
      // Die Uhr gilt pro Wurf, erste Runde eine Stufe kürzer, nach dem dritten die Hälfte mehr (src/game/clock.ts)
      return `${AFK}. Pro Wurf, erste Runde ${paFirstSecs(s)} s, nach dem dritten die Hälfte mehr`;
    case 'schocken':
      return `${AFK}. Gilt pro Wurf`;
    case 'schnautz':
    case 'durak':
    case 'romme':
      return AFK;
    // Wie im Kapitel „Zeitlimit“ (rules-doc.ts)
    case 'maumau':
    case 'bunt':
      return `Danach ziehst du von selbst, ${AFK3}`;
    case 'gier':
      return `Danach bist du satt, ${AFK3}`;
    case 'glocke':
      return `Danach drehst du von selbst um, ${AFK3}`;
    case 'raus':
      return `Danach würfelst und ziehst du von selbst, ${AFK3}`;
    default:
      return unreachable(game);
  }
}

export const timeTitle = (g: GameKind): string => `Zeit ${perTurn(g)}`;

/** Grenzen der Leben wie in sanitizeRules (src/game/state.ts) */
const LIVES_MIN = 1;
const LIVES_MAX = 6;

/** Zahlen und Auswahl, die es nur in einem Spiel gibt: Leben bei Schnautz, Zielpunkte bei Cabo. */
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

/** Um Coins ohne den Wert, den sanitizeRules dort still zurückstellt */
const unless = (r: Rules, all: readonly number[], bad: number): readonly number[] =>
  r.stake ? all.filter((n) => n !== bad) : all;

export function extraDef(r: Rules, g: GameKind): ExtraDef | null {
  switch (g) {
    case 'schnautz':
      return {
        key: 'lives',
        title: 'Leben pro Person',
        sub: 'Wer das letzte verliert, schwimmt und darf weiterspielen',
        value: r.lives,
        def: DEFAULT_RULES.lives,
      };
    case 'durak':
      return {
        key: 'dk.deck',
        title: 'Kartenzahl',
        sub: 'Auto heißt 36, ab 7 Leuten 52. 24 reichen bis 4 Leute, danach kommt das nächstgrößere Deck',
        value: (r.dk ?? DEFAULT_RULES.dk).deck,
        def: DEFAULT_RULES.dk.deck,
        options: DK_DECKS,
      };
    case 'cabo':
      if (r.cb?.rounds) return null;
      return {
        key: 'cb.target',
        title: 'Zielpunkte',
        sub: 'Wer drüber kommt, beendet die Partie',
        value: (r.cb ?? DEFAULT_RULES.cb).target,
        def: DEFAULT_RULES.cb.target,
        options: CB_TARGETS,
      };
    case 'schocken':
      // Um Coins sind es immer zwei (scHalves in src/game/schocken.ts)
      return {
        key: 'sc.halves',
        title: 'Hälften',
        sub: 'Auto heißt zwei, ab 7 Leuten eine. Um Coins sind es immer zwei',
        value: (r.sc ?? DEFAULT_RULES.sc).halves,
        def: DEFAULT_RULES.sc.halves,
        options: unless(r, SC_HALVES, 1),
      };
    case 'romme':
      return {
        key: 'ro.rounds',
        title: 'Runden',
        sub: 'Die Punkte aller Runden zählen zusammen',
        value: (r.ro ?? DEFAULT_RULES.ro).rounds,
        def: DEFAULT_RULES.ro.rounds,
        options: RO_ROUNDS,
      };
    case 'maumau':
      // Um Coins nie fünf (sanitizeRules in src/game/state.ts)
      return {
        key: 'mm.rounds',
        title: 'Runden',
        sub: 'Die Punkte aller Runden zählen zusammen. Um Coins höchstens 3',
        value: (r.mm ?? DEFAULT_RULES.mm).rounds,
        def: DEFAULT_RULES.mm.rounds,
        options: unless(r, MM_ROUNDS, 5),
      };
    case 'gier':
      // Um Coins nie 100 (sanitizeRules)
      return {
        key: 'gi.goal',
        title: 'Ziel',
        sub: 'Mit 100 Punkten seid ihr in ein paar Minuten durch. Um Coins mindestens 200',
        value: (r.gi ?? DEFAULT_RULES.gi).goal,
        def: DEFAULT_RULES.gi.goal,
        options: unless(r, GI_GOALS, 100),
      };
    case 'glocke':
      // Um Coins nie 5 (sanitizeRules)
      return {
        key: 'gl.hauls',
        title: 'Haufen',
        sub: 'Nach so vielen gewonnenen Haufen ist Schluss. Um Coins mindestens 10',
        value: (r.gl ?? DEFAULT_RULES.gl).hauls,
        def: DEFAULT_RULES.gl.hauls,
        options: unless(r, GL_HAULS, 5),
      };
    case 'bunt':
      return {
        key: 'bu.rounds',
        title: 'Runden',
        sub: 'Die Punkte aller Runden zählen zusammen. Um Coins immer nur eine',
        value: (r.bu ?? DEFAULT_RULES.bu).rounds,
        def: DEFAULT_RULES.bu.rounds,
        options: BU_ROUNDS,
        ...(r.stake ? { lock: 'Um Coins gibt es das nicht.' } : {}),
      };
    case 'raus':
      return {
        key: 'ra.figs',
        title: 'Figuren je Person',
        sub: 'Mit mehr Figuren dauert es deutlich länger. Um Coins mindestens 3',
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

/** Die Zeilen des Bogens in seiner Reihenfolge: Zahl oder Auswahl des Spiels, Schalter, Zeit pro Zug */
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
      // W62: am offenen Tisch nur die drei Stufen des Spiels
      options: (r.open ? openTurnSecs(g) : TURN_SECS).map((n) => ({ value: n, label: turnLabel(n, g) })),
    },
  ];
}

/** Standardwerte wie beim Knopf „Zurücksetzen“ (resetRulesFor), flach mit Punkt-Pfaden, nur was abweicht */
function resetOf(r: Rules, g: GameKind): Record<string, Value> {
  const cur = r as unknown as Record<string, unknown>;
  const out: Record<string, Value> = {};
  for (const [k, d] of Object.entries(resetRulesFor(g))) {
    if (d && typeof d === 'object') {
      const now = (cur[k] ?? DEFAULT_RULES[k as keyof Rules]) as Record<string, unknown>;
      for (const [sk, sd] of Object.entries(d as unknown as Record<string, Value>))
        // Um Coins fest, da gibt es nichts zurückzusetzen
        if (now[sk] !== sd && !(r.stake && k === 'ra' && sk === 'zwang')) out[`${k}.${sk}`] = sd;
    } else if (cur[k] !== d) out[k] = d as Value;
  }
  return out;
}

/** Einstellungen des gewählten Spiels aus Sicht dieses Geräts (`v.me`). Ändern geht nur in der Lobby. */
/**
 * W67: Standardregeln eines Spiels ohne Tisch, für das Blatt „Gleich spielen“ in der App. Gleiche Form wie am Tisch,
 * die App macht daraus Wunsch-Sonderregeln (Abweichungen wie ruleTags)
 */
export function gameSettingsDocFor(g: GameKind): GameSettingsDoc {
  // Gleich spielen sucht nur offene Tische, also nur die drei Stufen der Zugzeit (W62)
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
