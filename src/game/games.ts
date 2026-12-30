/*
 * Alle Spiele an einem Ort: Reihenfolge, Namen und ab welcher Version eine Seite sie anzeigen kann. Die Daten stehen
 * als Steckbrief in src/content/games.json, die Spielfarbe zusätzlich in src/styles/games.css.
 * Neue Spiele kommen dort und in `GameKind` dazu. Weichen nach Spiel sind vollständige switch-Anweisungen
 * mit `unreachable` im default, dann meldet der Compiler jede Stelle, die das neue Spiel noch nicht kennt.
 */
import type { GameKind, Player, Reign, Result, Rules, SchnautzResult, State, Table } from './types';
import { cmpVersion } from '../content/version';
import { cloneRules, DEFAULT_RULES, openTurnSecs, turnDefault } from './constants';
import { rj, type Reject } from './reject';
import info from '../content/games.json' with { type: 'json' };
import { logicOf } from './lazy-games';

/** Kategorie auf der Startseite und in der Lobby */
export type GameCategory = 'karten' | 'wuerfel' | 'brett';

/** Anzeigename je Kategorie, gleich auf Startseite und in der Lobby */
export const CATEGORY_NAME: Readonly<Record<GameCategory, string>> = {
  karten: 'Karten',
  wuerfel: 'Würfel',
  brett: 'Brett',
};

/** Steckbrief eines Spiels (src/content/games.json): alles, was Startseite, Lobby und Rahmen über ein Spiel wissen. */
export interface GameInfo {
  name: string;
  /** Unter welchem Namen man es sonst kennt */
  aka: string;
  /** Frecher Halbsatz auf breiten Stickern der Startseite */
  tag: string;
  /** Zeichen, bis es gezeichnete Sticker gibt */
  mark: string;
  category: GameCategory;
  /** Spielfarbe, steht gleich in src/styles/games.css (tests/unit/games.test.ts) */
  color: string;
  /** Ab dieser Version kann eine Seite das Spiel zeigen, ältere würden es als Schnautz zeichnen */
  since: string;
  /** Neigungsklasse der Lobby-Karte aus sticker.css, höchstens 1 Grad */
  tilt: string;
  /** Neigung des Spiel-Stickers auf der Startseite in Grad, höchstens 5 */
  startTilt: number;
  /** Zeichen und Name des Verlierers, wo es einen gibt (Shithead, Durak) */
  loserMark: string;
  loserName: string;
  /** `false`: Hier geht es nie um Coins, ein Einsatz fällt still weg (sanitizeRules) */
  coins?: false;
}

export const GAME_INFO: Readonly<Record<GameKind, GameInfo>> = info as Record<GameKind, GameInfo>;
// Die JSON-Datei kennt genau die Spiele aus GameKind, nicht mehr und nicht weniger (prüft der Compiler)
const noExtra: [Exclude<keyof typeof info, GameKind>] extends [never] ? true : false = true;
const noMissing: [Exclude<GameKind, keyof typeof info>] extends [never] ? true : false = true;
void noExtra;
void noMissing;

/** Reihenfolge wie in src/content/games.json */
export const GAMES: readonly GameKind[] = Object.keys(info) as GameKind[];

const pick = <K extends keyof GameInfo>(k: K): Readonly<Record<GameKind, GameInfo[K]>> =>
  Object.fromEntries(GAMES.map((g) => [g, GAME_INFO[g][k]])) as Record<GameKind, GameInfo[K]>;

export const GAME_NAME = pick('name');

/** Kann es in diesem Spiel um Coins gehen? */
export const forCoins = (g: GameKind): boolean => GAME_INFO[g].coins !== false;

/** Zeichen für den Verlierer der letzten Partie, wo es einen gibt: Shithead und Durak */
export const LOSER_MARK = pick('loserMark');

/** Wie der Verlierer heißt */
export const LOSER_NAME = pick('loserName');

/** Ältere Seiten kennen spätere Spiele nicht und würden sie als Schnautz zeichnen */
export const GAME_SINCE = pick('since');

/** So viele Minor-Versionen nach seiner Einführung trägt das neueste Spiel auf der Startseite „Neu“. */
const NEW_FOR_MINORS = 1;

/** Ist das Spiel das zuletzt dazugekommene und für diese Version noch frisch? */
export function isNewGame(game: GameKind, version: string): boolean {
  const since = GAME_SINCE[game];
  // Ein späteres Spiel nimmt die Marke weg, sobald es in dieser Version erschienen ist
  if (GAMES.some((g) => cmpVersion(GAME_SINCE[g], since) > 0 && cmpVersion(GAME_SINCE[g], version) <= 0)) return false;
  const [va = 0, vb = 0] = version.split('.').map(Number);
  const [sa = 0, sb = 0] = since.split('.').map(Number);
  return va === sa && vb >= sb && vb - sb <= NEW_FOR_MINORS;
}

export const isGame = (x: unknown): x is GameKind => typeof x === 'string' && (GAMES as readonly string[]).includes(x);

const SZ_REASONS: ReadonlySet<string> = new Set(['feuer', 'schnautz', 'knock']);

/** Schnautz-Ergebnis oder null, ohne andere Spiele für Schnautz zu halten. */
export const szResult = (r: Result | null | undefined): SchnautzResult | null =>
  r && SZ_REASONS.has(r.reason) ? (r as SchnautzResult) : null;

/** Für den default-Zweig einer vollständigen Weiche nach Spiel. */
export function unreachable(x: never): never {
  throw new Error(`Unbekanntes Spiel: ${String(x)}`);
}

/**
 * Wer in der laufenden Partie noch mitspielt. Gilt für den Zustand beim Host und für jede Ansicht.
 * Durak wie `dkLive` aus durak.ts, hier nachgebaut, denn durak.ts importiert diese Datei.
 */
export function livePlayers(t: Table): Player[] {
  switch (t.game) {
    case 'shithead':
      return t.players.filter((p) => !p.out && !!t.sh?.P[p.id] && !t.sh.finished.includes(p.id));
    case 'durak':
      return t.players.filter((p) => !!t.dk && p.id in t.dk.P && !t.dk.finished.includes(p.id));
    case 'cabo':
      return t.players.filter((p) => !!t.cb?.P[p.id]);
    case 'schnautz':
      return t.players.filter((p) => !p.out);
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return logicOf(t.game)?.live(t) ?? [];
    default:
      return unreachable(t.game);
  }
}

/** Spielen gerade nur noch KIs? Dann darf der Gastgeber vorspulen oder die Partie beenden. */
export function onlyBotsPlaying(t: Table): boolean {
  if (t.phase !== 'play' && t.phase !== 'choose' && t.phase !== 'swap' && t.phase !== 'peek') return false;
  const live = livePlayers(t);
  return live.length > 0 && live.every((p) => p.bot);
}

/** Krone und Titel des Verlierers gelten pro Spiel, bis dort jemand Neues gewinnt oder verliert. */
export const reignOf = (t: Pick<Table, 'reigns' | 'game'>, game: GameKind = t.game): Reign | null =>
  t.reigns?.[game] ?? null;

export function setReign(st: State, game: GameKind, win: string | null, lose: string | null = null): void {
  st.reigns = { ...(st.reigns ?? {}), [game]: { win, lose, game } };
}

/** Was „Auf Standard zurücksetzen“ im Einstellungsfenster schickt: die Regeln dieses Spiels und die Zeit pro Zug wie im Standard. */
export function resetRulesFor(g: GameKind): Partial<Rules> {
  const d = cloneRules(DEFAULT_RULES);
  const base = { turnSecs: turnDefault(g) };
  switch (g) {
    case 'schnautz':
      return {
        ...base,
        lives: d.lives,
        feuer: d.feuer,
        dealerChoice: d.dealerChoice,
        knockFirst: d.knockFirst,
        knockDouble: d.knockDouble,
        oneSwim: d.oneSwim,
        low21: d.low21,
        noPass: d.noPass,
      };
    case 'shithead':
      return { ...base, sh: d.sh };
    case 'durak':
      return { ...base, dk: d.dk };
    case 'cabo':
      return { ...base, cb: d.cb };
    case 'pasch':
      return { ...base, pa: d.pa };
    case 'schocken':
      return { ...base, sc: d.sc };
    case 'romme':
      return { ...base, ro: d.ro };
    case 'maumau':
      return { ...base, mm: d.mm };
    case 'gier':
      return { ...base, gi: d.gi };
    case 'glocke':
      return { ...base, gl: d.gl };
    case 'raus':
      return { ...base, ra: d.ra };
    case 'bunt':
      return { ...base, bu: d.bu };
    default:
      return unreachable(g);
  }
}

/** W57: höchstens so viele Einträge, so lang und nur diese Zeichen nimmt das Verzeichnis (tisch_melden) an */
export const RULE_TAGS_MAX = 16;
const RULE_TAG_RE = /^[A-Za-z0-9_.=]{1,24}$/;

/**
 * W57: Abweichungen vom Standard des Spiels für das Verzeichnis offener Tische, als Punkt-Pfade wie in den
 * Spieleinstellungen der Brücke (W25): `key` für einen angeschalteten Schalter, `key=0` für einen ausgeschalteten,
 * `key=wert` für Zahlen und Auswahl. Etwa `lives=3`, `turnSecs=0`, `sh.four=0`, `pa.call`.
 */
export function ruleTags(r: Rules, g: GameKind): string[] {
  const cur = r as unknown as Record<string, unknown>;
  const tag = (k: string, v: unknown): string => (v === true ? k : v === false ? `${k}=0` : `${k}=${String(v)}`);
  const out: string[] = [];
  for (const [k, d] of Object.entries(resetRulesFor(g))) {
    if (d && typeof d === 'object') {
      const now = (cur[k] ?? DEFAULT_RULES[k as keyof Rules]) as unknown as Record<string, unknown>;
      for (const [sk, sd] of Object.entries(d as unknown as Record<string, unknown>))
        if (now?.[sk] !== undefined && now[sk] !== sd) out.push(tag(`${k}.${sk}`, now[sk]));
    } else if (cur[k] !== undefined && cur[k] !== d) out.push(tag(k, cur[k]));
  }
  return out.filter((t) => RULE_TAG_RE.test(t)).slice(0, RULE_TAGS_MAX);
}

/**
 * W62: Was an offenen Tischen nicht geht, gezählt wie konto.regeln_ok des Servers: die Zeit nur in den drei Stufen des
 * Spiels, Sonderregeln je Schlüssel vor `=` ohne turnSecs, höchstens `max`. Nichts wird still gekürzt. Mit `old` (der
 * Tisch ist schon offen) lehnt nur ab, was schlechter wird: eine neue Zeit außerhalb der Stufen oder ein neuer Schlüssel
 * über der Grenze. So bleibt ein Tisch bedienbar, dessen neuer Gastgeber kein Premium hat (Übergabe, W27). `bu.wild` allein
 * geht auch ohne Premium (User, 30.12.2026), neben anderen zählt es mit wie am Server.
 */
export function openRulesReject(r: Rules, g: GameKind, max: number, old?: Rules): Reject | null {
  const steps = openTurnSecs(g);
  if (!steps.includes(r.turnSecs) && r.turnSecs !== old?.turnSecs)
    return rj('open.turn', { min: steps[0], max: steps[steps.length - 1] });
  const keys = openKeys(r, g);
  if (keys.size === 1 && keys.has('bu.wild')) return null;
  const was = old ? openKeys(old, g) : new Set<string>();
  return keys.size > max && [...keys].some((k) => !was.has(k)) ? rj('open.rules', { max }) : null;
}

/**
 * Schlüssel der Sonderregeln wie in konto.regeln_ok, ohne turnSecs. Um Coins ist `ra.zwang` Pflicht und nicht gewählt: Der
 * Tisch meldet es, damit der Server es prüfen kann, es zählt aber nicht mit
 */
function openKeys(r: Rules, g: GameKind): Set<string> {
  const keys = new Set(ruleTags(r, g).map((t) => t.split('=')[0]));
  keys.delete('turnSecs');
  if (r.stake) keys.delete('ra.zwang');
  return keys;
}
