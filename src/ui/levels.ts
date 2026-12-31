/*
 * Rückmeldestufen je Logart, ohne DOM, damit Vitest die Tabelle prüfen kann. `src/ui/feedback.ts` setzt sie um.
 * Klein ist ein kurzer Hinweis am Platz ohne Meldeton, mittel derselbe Hinweis mit Meldeton und auf Wunsch Spruch,
 * groß ist die Ansage mit Zeichen in der Spielfläche. Der Klang des Ereignisses selbst (Karte, Tipp, Schnappen,
 * Blindtausch) spielt auf jeder Stufe. Was nur klingt (Karten legen) oder eine eigene Ebene hat (Chat, Reaktionen,
 * Klänge, Dev), bekommt keine Stufe.
 * Die Tabelle beschreibt die Stufe unabhängig vom Weg. Bei Shithead zeigt der Ablauf (`seqd`) dasselbe wie der Weg
 * ohne Ablauf, die Stufe hängt nicht daran.
 */
import { shBetsOn } from '../game/bets';
import { paRollsOf } from '../game/clock';
import { DK_MAX_ATTACK, PA_BONUS_AT, PA_ROLLS, PA_UPPER } from '../game/constants';
import { unreachable } from '../game/games';
import type { LogEntry, Table, View } from '../game/types';
import { heroOf } from './ceremony-plan';

export type Level = 'small' | 'mid' | 'big';

export interface Cue {
  level: Level;
  /**
   * Takt: Rundenstart, Rundenende, Fertig vor der Zeremonie, Revanche, Unentschieden, eigene Zeit um.
   * Zählt nicht gegen „ein Großes pro Zug“.
   */
  beat?: true;
  /** Ein Spruch gehört dazu (Schwellen in SAY) */
  taunt?: true;
  /**
   * Klein, aber mit leisem Meldeton. Was automatisch passiert (die KI übernimmt, die Uhr läuft ab), wird nach
   * CLAUDE.md mit Text und Ton gemeldet, auch wenn es sonst klein wäre.
   */
  sound?: true;
  /** Logart, aus der die Meldung kommt (`cueOf`), für den Rahmen der App (W10). Fehlt bei Hinweisen ohne Eintrag. */
  kind?: LogEntry['k'];
}

export interface LevelCtx {
  prev: View;
  v: View;
  fresh: readonly LogEntry[];
  me: string;
  /** Shithead: der Ablauf hat Karten, Verbrennen und Aufnehmen schon gezeigt */
  seqd: boolean;
}

/** Spruch- und Hinweisschwellen, die heute verstreut in effects.ts, sequence.ts und log.ts stehen. */
export const SAY = {
  /** Aufnehmen (Shithead und Durak): ab so vielen Karten Spruch und mittlere Stufe */
  pickupTaunt: 6,
  /** Durak: Spruch zum Aufnehmen anderer bei jeder so vielten Lognummer */
  dkTakeEvery: 3,
  /** Cabo: Spruch zum Spionieren bei mir bei jeder so vielten Lognummer */
  cbSpyEvery: 2,
  /** Durak: eigener Spruch zu Bito ab so vielen Karten */
  bitoTaunt: 6,
  /** Rommé: Spruch am Rundenende ab so vielen Punkten auf einer Hand */
  roStuck: 60,
  /** Mau-Mau: ab so vielen Karten auf einmal Spruch und höhere Stufe */
  mmChain: 4,
  /** Bunt: ab so vielen Karten auf einmal gibt es einen Spruch */
  buChain: 6,
  /** Zieh Vier: Ab so vielen Karten unter „Alles weg“ gibt es einen Spruch */
  buWeg: 4,
  /** Mau-Mau: Reime zu 7, 8 und Bube bei jeder so vielten Lognummer, sie sind mehr als ein Drittel aller Karten */
  mmRhyme: 5,
  /** Gier: Spruch zum Aufhören anderer ab so vielen und unter so vielen Punkten */
  giSatt: 25,
  giFrueh: 10,
  /** Gier: Rund ein Drittel ist je Runde futsch, bei anderen gibt es nur zu jeder so vielten Lognummer einen Spruch */
  giEvery: 2,
  /** Klingelstreich: Falsch geklingelt wird oft, bei anderen gibt es nur zu jeder so vielten Lognummer einen Spruch */
  glEvery: 2,
  /** Shithead: Verbrennen ab so vielen Karten ist groß, darunter mittel */
  burnBig: 10,
} as const;

const SMALL: Cue = { level: 'small' };
const MID: Cue = { level: 'mid' };
const BIG: Cue = { level: 'big' };
const BEAT: Cue = { level: 'big', beat: true };
/** Klein mit leisem Ton für Automatisches */
const AUTO: Cue = { level: 'small', sound: true };

const withTaunt = (c: Cue, on: boolean): Cue => (on ? { ...c, taunt: true } : c);

/** Arten ohne eigene Bedeutung für den Ablauf (Chat und Co.), sie stehen zwischen Zügen im selben Schub */
const SIDE: ReadonlySet<string> = new Set(['chat', 'emote', 'toss', 'sound', 'dev', 'shbet']);

/** Hat die KI bei Durak nach Ablauf der Uhr nur gepasst? Dann reicht der kleine Hinweis statt der roten Ansage. */
function onlyPassAfter(e: LogEntry, fresh: readonly LogEntry[]): boolean {
  let pass = false;
  for (const x of fresh) {
    if (x.n <= e.n || SIDE.has(x.k)) continue;
    if (x.k === 'timeout') break;
    if (x.p !== e.p) continue;
    if (x.k !== 'dkpass') return false;
    pass = true;
  }
  return pass;
}

/** Eigene Zeit um je Spiel: groß als Takt, bei Durak nach reinem Passen klein. */
function ownTimeout(e: LogEntry, c: LevelCtx): Cue {
  switch (c.v.game) {
    case 'durak':
      return onlyPassAfter(e, c.fresh) ? AUTO : BEAT;
    case 'shithead':
    case 'cabo':
    case 'schnautz':
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return BEAT;
    default:
      return unreachable(c.v.game);
  }
}

/** Tipp bei Shithead und Durak: Tippt jemand auf mich, ist es mittel (der erste mit Spruch), sonst klein. */
function betCue(e: Extract<LogEntry, { k: 'shbet' }>, c: LevelCtx): Cue | null {
  switch (c.v.game) {
    case 'shithead':
    case 'durak': {
      if (e.on !== c.me || e.p === c.me) return SMALL;
      // Nur der erste Tipp auf mich hat einen Spruch (betEffect in src/ui/render/bets.ts)
      return withTaunt(MID, shBetsOn(c.v, c.me)[0]?.n === e.n);
    }
    case 'cabo':
    case 'schnautz':
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return null;
    default:
      return unreachable(c.v.game);
  }
}

/** Fertig bei Shithead und Durak: eigenes und Platz 1 groß, weitere Plätze anderer mittel, vor der Zeremonie Takt. */
function doneCue(e: Extract<LogEntry, { k: 'shdone' | 'dkout' }>, c: LevelCtx): Cue {
  const end = e.k === 'shdone' ? 'shend' : 'dkend';
  const toEnd = c.fresh.some((x) => x.k === end && x.p);
  const mine = e.p === c.me;
  const shared = e.k === 'dkout' && c.fresh.some((x) => x.k === 'dkout' && x.place === e.place && x.p !== e.p);
  const solo = e.place === 1 && !shared;
  if (toEnd) return BEAT;
  if (mine || e.place === 1) return withTaunt(BIG, mine && solo);
  return MID;
}

/**
 * Steht im Schub ein großes Fertig (eigenes oder Platz 1, kein Takt vor der Zeremonie)? Es hat Vorrang vor Bito
 * und Verbrennen im selben Zug, die dann mittel werden. So bleibt es bei höchstens einem Großen. Das gehört dem
 * Fertig, egal in welcher Reihenfolge die Einträge kommen.
 */
function bigDoneIn(c: LevelCtx, k: 'shdone' | 'dkout'): boolean {
  return c.fresh.some((x) => {
    if ((x.k !== 'shdone' && x.k !== 'dkout') || x.k !== k) return false;
    const d = doneCue(x, c);
    return d.level === 'big' && !d.beat;
  });
}

/**
 * Verbrennen bei Shithead: Bombe groß, sonst ab `SAY.burnBig` verbrannten Karten groß, darunter mittel. Ein großes
 * Fertig im selben Schub macht es mittel. `n` ist die Zahl der Karten, die dieses Verbrennen auf den Stapel
 * gelegt hat. Ohne Ablauf rechnet `cueOf` sie aus den Ansichten, der Ablauf (src/ui/shithead/sequence.ts) aus
 * seinem Stand vor und nach dem Schritt. `c.fresh` ist auf beiden Wegen der ganze Schub.
 */
export function burnCue(e: Extract<LogEntry, { k: 'shburn' }>, n: number, c: LevelCtx): Cue {
  if (bigDoneIn(c, 'shdone')) return MID;
  return e.four || n >= SAY.burnBig ? BIG : MID;
}

/** Pasch: fünf gleiche Augen in einem Wurf */
const paPasch = (d: unknown): boolean =>
  Array.isArray(d) && d.length === 5 && typeof d[0] === 'number' && d[0] >= 1 && d.every((x) => x === d[0]);

/** Pasch: große Straße (fünf in Folge) oder Full House (drei und zwei Gleiche) in einem Wurf, sonst null */
export function paRollKind(d: unknown): 'large' | 'full' | null {
  if (!Array.isArray(d) || d.length !== 5) return null;
  const s = [...d].map(Number).sort((a, b) => a - b);
  if (s.every((x, i) => i === 0 || x === s[i - 1] + 1)) return 'large';
  const n = [...new Set(s)].map((x) => s.filter((y) => y === x).length).sort();
  return n.length === 2 && n[0] === 2 ? 'full' : null;
}

/** Pasch: Unter dieser Summe ist die Chance mickrig */
export const PA_TINY = 12;

/**
 * Pasch: nichts Gescheites nach dem dritten Wurf, also kein Drilling, keine Folge von drei und höchstens ein Paar.
 * Fünf Würfel ganz ohne Paar sind immer eine Straße oder haben eine Folge von drei, deshalb darf es ein Paar sein.
 */
export function paNothing(d: readonly number[]): boolean {
  const n = [1, 2, 3, 4, 5, 6].map((x) => d.filter((y) => y === x).length);
  if (n.some((c) => c >= 3) || n.filter((c) => c === 2).length > 1) return false;
  return !n.some((c, i) => i <= 3 && c && n[i + 1] && n[i + 2]);
}

/** Pasch mit „Wenigste Punkte gewinnen“: Ab so vielen Punkten in einem Feld ist es ein Unglück */
export const PA_MUCH = 20;

/**
 * Pasch: Pech-Momente mit Spott (Wunsch des Users). Streichen, Pasch-Feld gestrichen (eigener Spott), mickrige
 * Chance und drei Würfe ohne Gescheites. Mit „Wenigste Punkte gewinnen“ ist all das Glück, dort sind viele Punkte das
 * Pech (`much`). Ohne Prüfung, wer und wann, das machen Oberfläche und KI selbst.
 */
export type PaPech = 'strike' | 'paschgone' | 'tiny' | 'nothing' | 'much';

/** Pasch, Würfel fällt vom Tisch: im Schnitt jeder so vielte Wurf */
export const PA_DROP_EVERY = 40;

/** mulberry32, gleich auf allen Geräten */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pasch, „Würfel fällt vom Tisch“ (rules.pa.drop): Welcher Würfel dieses Wurfs über die Kante kullert, sonst null.
 * Eine Entscheidung für alle: Bild und Klang im Pasch-Stück (src/ui/pasch/dice3d.ts reicht sie weiter), Spruch am
 * Tisch und die KI (src/net/bots.ts), die mitspottet. Liegt hier, weil die KI im Einstiegsstück sie braucht.
 */
export function paDropOf(e: LogEntry, rules: { drop?: boolean } | undefined, ffwd = false): number | null {
  if (!rules?.drop || ffwd || e.k !== 'paroll') return null;
  const r = mulberry(Math.imul(e.n | 0, 0x9e3779b1) ^ 0x2545f491);
  if (r() * PA_DROP_EVERY >= 1) return null;
  const kept = e.s || e.o ? [] : (e.h ?? []);
  const free = [0, 1, 2, 3, 4].filter((i) => !kept.includes(i));
  return free.length ? free[Math.floor(r() * free.length)] : null;
}

/**
 * Pasch mit Ansage: Welches Feld hatte `e.p` für diesen Eintrag angesagt? Sucht im Verlauf vor `e` bis zum letzten
 * Eintrag davor (pascore) oder Partiestart, sonst null.
 */
export function paCalledOf(log: readonly LogEntry[], e: LogEntry): string | null {
  if (e.k !== 'pascore') return null;
  for (let i = log.length - 1; i >= 0; i--) {
    const x = log[i];
    if (x.n >= e.n) continue;
    if (x.k === 'pascore' || x.k === 'game') return null;
    if (x.k === 'pacall' && x.p === e.p) return x.f;
  }
  return null;
}

export function paPechOf(e: LogEntry, t?: Pick<Table, 'rules' | 'pa'>): PaPech | null {
  if (t?.rules.pa?.low) return e.k === 'pascore' && (e.x || e.pts >= PA_MUCH) ? 'much' : null;
  // Die Sprüche reden von drei Würfen, mit gesparten Würfen (Würfe aufsparen) schweigen sie
  if (e.k === 'paroll')
    return !e.s && e.r === PA_ROLLS && !(t && paRollsOf(t, e.p) > PA_ROLLS) && paNothing(e.d) ? 'nothing' : null;
  if (e.k !== 'pascore' || e.x) return null;
  if (e.pts <= 0) return e.f === 'pasch' ? 'paschgone' : 'strike';
  return e.f === 'chance' && e.pts < PA_TINY ? 'tiny' : null;
}

/**
 * Pasch: Hat dieses Eintragen den Bonus oben erreicht? Der Block in der neuen Ansicht ist schon fertig gerechnet,
 * spätere obere Einträge derselben Person im Schub (Vorspulen) werden abgezogen. Rechnet ohne src/game/pasch.ts,
 * das Stück lädt nach.
 */
function paBonusBy(e: Extract<LogEntry, { k: 'pascore' }>, c: LevelCtx): boolean {
  const card = c.v.pa?.P[e.p ?? ''];
  if (!card || !PA_UPPER.includes(e.f)) return false;
  let after = PA_UPPER.reduce((a, f) => a + (card[f] ?? 0), 0);
  for (const x of c.fresh) if (x.k === 'pascore' && x.p === e.p && x.n > e.n && PA_UPPER.includes(x.f)) after -= x.pts;
  return after >= PA_BONUS_AT && after - e.pts < PA_BONUS_AT;
}

/** Partieende mit Zeremonie oder Unentschieden, nur beim Wechsel nach „over“. */
function endCue(
  e: Extract<
    LogEntry,
    { k: 'shend' | 'dkend' | 'cbend' | 'paend' | 'scend' | 'roend' | 'mmend' | 'giend' | 'glend' | 'raend' | 'buend' }
  >,
  c: LevelCtx,
): Cue | null {
  if (c.prev.phase === 'over' || c.v.phase !== 'over') return null;
  if (heroOf(e)) return BIG;
  // Shithead ohne Shithead zeigt heute nichts, Durak und Cabo melden das Unentschieden
  return e.k === 'shend' ? null : BEAT;
}

/** Wie stark meldet dieser Browser den Eintrag? `null` heißt keine Meldung (nur Ton, eigene Ebene oder nichts). */
export function cueOf(e: LogEntry, c: LevelCtx): Cue | null {
  const cue = cueRaw(e, c);
  return cue && { ...cue, kind: e.k };
}

function cueRaw(e: LogEntry, c: LevelCtx): Cue | null {
  const mine = e.p === c.me;
  const lobby = c.v.phase === 'lobby';
  const ending = (
    k: 'dkend' | 'cbend' | 'paend' | 'scend' | 'roend' | 'mmend' | 'giend' | 'glend' | 'raend' | 'buend',
  ) => c.fresh.some((x) => x.k === k);
  const rhyme = e.n % SAY.mmRhyme === 0;
  switch (e.k) {
    // Kommen und Gehen: in der Lobby ein Toast (lobbyPeople), am Tisch klein
    case 'join':
    case 'leave':
    case 'kick':
    case 'back':
      return lobby || mine || !e.p ? null : SMALL;
    // Wieder da: alle hören es (AFK, 2.9)
    case 'here':
      return lobby || mine || !e.p ? null : AUTO;
    // AFK: alle hören es, die KI übernimmt (wie tobot), die Person selbst bekommt es groß
    case 'away':
      return mine ? BIG : AUTO;
    case 'takeover':
    case 'tobot':
      return lobby || mine || !e.p ? null : AUTO;
    // Neuer Gastgeber (W27): alle hören es, auch in der Lobby (dort als Toast), wer übernimmt, mittel
    case 'host':
      return mine ? MID : AUTO;
    case 'game':
    case 'lobby':
    case 'abort':
    case 'ffwd':
      return null;
    case 'timeout':
      return mine ? ownTimeout(e, c) : AUTO;
    // Eigene Ebenen außerhalb der Stufen
    case 'chat':
    case 'emote':
    case 'sound':
    case 'dev':
      return null;
    case 'toss':
      return e.to === c.me && !mine ? SMALL : null;
    case 'shbet':
      return betCue(e, c);
    case 'rematch':
      return BEAT;
    case 'rematchend':
      return c.v.players.length > 2 && [e.p, e.to].some((id) => !c.v.players.find((p) => p.id === id)?.bot)
        ? BEAT
        : null;
    // Schnautz
    case 'round':
    case 'swap':
      return null;
    case 'keep':
    case 'take':
    case 'pass':
    case 'swapAll':
      return mine ? null : SMALL;
    case 'renew':
      return SMALL;
    case 'knock':
      return BIG;
    case 'result': {
      const taunt = Object.keys(e.changes || {}).length > 0;
      return withTaunt(e.reason === 'schnautz' || e.reason === 'feuer' ? BIG : BEAT, taunt);
    }
    case 'szend':
      return e.p ? withTaunt(BEAT, true) : null;
    // Shithead
    case 'shdeal':
    case 'shstart':
      return null;
    case 'shplay':
      return e.src === 'down' || e.src === 'deck' ? SMALL : null;
    case 'shthrow':
    case 'shbomb':
      return SMALL;
    case 'shburn':
      // Seit 2.11 zählt der Eintrag selbst (`cnt`), ältere Einträge rechnen aus den Ansichten
      return burnCue(e, typeof e.cnt === 'number' ? e.cnt : (c.v.sh?.burned ?? 0) - (c.prev.sh?.burned ?? 0), c);
    case 'shpickup':
      return e.cnt >= SAY.pickupTaunt ? withTaunt(MID, true) : SMALL;
    case 'shblindfail':
      return withTaunt(MID, true);
    case 'shturn':
      return MID;
    case 'shdone':
      return doneCue(e, c);
    case 'shend':
      return endCue(e, c);
    // Durak
    case 'dkdeal':
      return BEAT;
    case 'dkattack':
    case 'dkdefend':
    case 'dkpass':
      return null;
    case 'dksix':
      return MID;
    case 'dkcatch':
      // Endet die Partie im selben Schub, gehört die Bühne der Enthüllung
      return e.ok && !ending('dkend') ? BIG : MID;
    case 'dktransfer':
      // Endet die Partie im selben Schub, bleibt es mittel: Ein neues Großes verschöbe die Enthüllung
      return e.to === c.me && !mine && !ending('dkend') ? withTaunt(BIG, true) : MID;
    case 'dktake': {
      // Folgt das Aufnehmen sofort, sprechen Hinweis und Spruch dort
      if (c.fresh.some((x) => x.k === 'dkpickup' && x.n > e.n)) return null;
      return withTaunt(SMALL, !ending('dkend') && (mine || e.n % SAY.dkTakeEvery === 0));
    }
    case 'dkbito': {
      // Groß nur nach vollem Tisch mit sechs geschlagenen Angriffen. Das Limit allein reicht nicht, mit ein oder
      // zwei Handkarten beim Verteidiger wäre sonst jedes Bito groß
      const full = e.cnt >= 2 * DK_MAX_ATTACK;
      // Wird jemand im selben Zug groß fertig (meist der Verteidiger selbst), gehören Ansage und Spruch dem Fertig
      const quiet = ending('dkend') || bigDoneIn(c, 'dkout');
      return withTaunt(full && !quiet ? BIG : MID, mine && e.cnt >= SAY.bitoTaunt && !quiet);
    }
    case 'dkpickup':
      return e.cnt >= SAY.pickupTaunt ? withTaunt(MID, !ending('dkend')) : SMALL;
    case 'dkout':
      return doneCue(e, c);
    case 'dkend':
      return endCue(e, c);
    // Cabo
    case 'cbdeal':
      return BEAT;
    case 'cblook':
    case 'cbskip':
      return null;
    case 'cbdraw':
      return !mine && e.from === 'pile' ? SMALL : null;
    case 'cbswap':
      if (!e.ok) return MID;
      return e.slots > 1 ? SMALL : null;
    case 'cbdiscard':
      return e.power ? SMALL : null;
    case 'cbpeek':
      return mine ? null : SMALL;
    case 'cbspy':
    case 'cbking':
      if (mine) return null;
      return e.to === c.me ? withTaunt(MID, e.n % SAY.cbSpyEvery === 0) : SMALL;
    case 'cbblind':
      return (e.to === c.me || e.from === c.me) && !mine ? withTaunt(MID, true) : SMALL;
    case 'cbcabo':
      return withTaunt(BIG, true);
    case 'cbsnap':
      return e.ok ? SMALL : withTaunt(MID, mine);
    case 'cbround':
      return e.kami ? BIG : BEAT;
    case 'cbreset':
      return SMALL;
    case 'cbend':
      return endCue(e, c);
    // Pasch: Der Wurf selbst ist der Effekt. Fünf Gleiche sind groß für alle, außer die Partie endet im selben
    // Schub (Vorspulen, Uhr), dann gehört die Bühne der Enthüllung
    case 'paroll': {
      // Stech- und Anwurf: die Summe klein, ein Pasch auch hier groß, der letzte gehört der Krönung
      if (e.s || e.o) return ending('paend') ? null : paPasch(e.d) ? withTaunt(BIG, true) : SMALL;
      if (paPasch(e.d)) return ending('paend') ? MID : withTaunt(BIG, true);
      // Große Straße und Full House nur, solange das Feld noch frei ist (die kurze Partie hat sie nicht)
      const open = (f: 'large' | 'full'): boolean => !c.v.rules?.pa?.short && c.v.pa?.P[e.p ?? '']?.[f] === undefined;
      const kind = paRollKind(e.d);
      if (kind === 'large' && open('large')) return MID;
      if (kind === 'full' && open('full')) return SMALL;
      return null;
    }
    case 'pascore':
      // Joker, Serviertes und Bonus oben sind mittel mit Spruch, Streichen klein mit Spruch (bei anderen jedes zweite
      // Mal), alles andere nur bei anderen klein
      if (e.x || e.srv) return withTaunt(MID, true);
      if (e.pts <= 0) return withTaunt(SMALL, mine || e.n % 2 === 0);
      if (paBonusBy(e, c)) return withTaunt(MID, true);
      return mine ? null : SMALL;
    case 'pashake':
      return null;
    case 'pacall':
      return mine ? null : SMALL;
    case 'paopen':
      // Wer anfängt, mittel mit Spruch, Gleichstand klein (es wird nochmal geworfen)
      return e.first ? withTaunt(MID, true) : SMALL;
    case 'pastich':
      // Wieder gleich: noch eine Runde Stechen. Sonst sagt die Krönung, wer gewonnen hat
      return c.v.phase === 'play' && c.v.pa?.s ? MID : null;
    case 'paend':
      return endCue(e, c);
    // Schocken: Bis zum Lüften ist jeder Wurf nur zu sehen. Das Lüften ist der Moment, Schock aus gehört allen
    case 'scopen':
      return e.first ? MID : SMALL;
    case 'scthrow':
    case 'scshake':
      return null;
    case 'scturn':
      return mine ? null : SMALL;
    case 'scstand':
      return e.max && !mine ? SMALL : null;
    case 'sclift':
      if (e.all) return ending('scend') ? MID : withTaunt(BIG, true);
      return e.lo === c.me ? MID : SMALL;
    case 'schalf':
      return ending('scend') ? null : withTaunt(BEAT, true);
    case 'scnew':
      return e.half === 3 ? MID : SMALL;
    case 'scend':
    case 'roend':
    case 'mmend':
    case 'giend':
    case 'glend':
    case 'raend':
    case 'buend':
      return endCue(e, c);
    // Rommé: Bis zum Ablegen ist alles vorläufig und nur zu sehen. Ausmachen und Zählen kommen im selben Schub
    case 'rodeal':
      return BEAT;
    case 'rodraw':
    case 'rolay':
    case 'roadd':
    case 'roswap':
    case 'roback':
      return null;
    case 'rodrop':
      return e.swap ? withTaunt(MID, true) : e.first && !mine ? SMALL : null;
    case 'roknock':
      return mine ? null : SMALL;
    case 'rotake':
      return withTaunt(mine ? MID : SMALL, true);
    case 'romix':
      return SMALL;
    case 'roout':
      return ending('roend') ? MID : withTaunt(e.hand ? BIG : MID, true);
    case 'roscore':
      return ending('roend')
        ? null
        : withTaunt(
            BEAT,
            Object.values(e.pts).some((n) => n >= SAY.roStuck),
          );
    // Mau-Mau: Karten sieht man fliegen. Gemeldet wird, was jemanden trifft
    case 'mmdeal':
      return BEAT;
    case 'mmplay':
      return e.rev ? SMALL : null;
    case 'mmwish':
      return rhyme ? withTaunt(MID, true) : mine ? (e.auto ? MID : null) : SMALL;
    case 'mmdraw':
      if (!e.must) return null;
      if (e.cnt >= SAY.mmChain) return withTaunt(mine ? BIG : MID, true);
      // Der Spruch sagt „zwei“, mit weniger Karten kommt keiner (src/ui/maumau/say.ts)
      return rhyme && e.cnt === 2 ? withTaunt(MID, true) : mine ? MID : SMALL;
    case 'mmsit':
      return rhyme ? withTaunt(MID, true) : mine ? MID : SMALL;
    case 'mmpass':
    case 'mmmix':
      return SMALL;
    case 'mmmau':
      return withTaunt(MID, true);
    case 'mmforgot':
      return withTaunt(mine ? BIG : MID, true);
    case 'mmout':
      return ending('mmend') ? MID : withTaunt(e.jack ? BIG : MID, true);
    case 'mmstop':
      return BEAT;
    case 'mmscore':
      return ending('mmend') ? null : BEAT;
    // Bunt: wie Mau-Mau, dazu der Tausch der Hände. Weitergeben betrifft alle
    case 'budeal':
    case 'bustop':
      return BEAT;
    case 'buplay':
      if (e.off && !e.last) return e.off >= SAY.buWeg ? withTaunt(mine ? BIG : MID, true) : SMALL;
      return e.rev ? SMALL : null;
    case 'buwish':
      return mine ? (e.auto ? MID : null) : SMALL;
    case 'budraw':
      if (!e.must) return null;
      return e.cnt >= SAY.buChain ? withTaunt(mine ? BIG : MID, true) : mine ? MID : SMALL;
    case 'busit':
      return mine ? MID : SMALL;
    case 'bupass':
    case 'bumix':
      return SMALL;
    case 'buruf':
      return withTaunt(MID, true);
    case 'buforgot':
      return withTaunt(mine ? BIG : MID, true);
    case 'buswap':
      return withTaunt(MID, mine || e.to === c.me);
    case 'bugive':
      return MID;
    case 'buout':
      return ending('buend') ? MID : withTaunt(e.four ? BIG : MID, true);
    case 'buscore':
      return ending('buend') ? null : BEAT;
    // Gier: Karten sieht man fliegen. Gemeldet wird, wen es trifft und was die Runde beendet
    case 'giround':
      return BEAT;
    case 'gicard': {
      // Randvoll: Es fehlt nur noch eine Zahl
      const c6 = c.v.gi?.P[e.p]?.c.filter((x) => x.startsWith('z')) ?? [];
      return c6.length === 6 && c6[5] === e.c ? withTaunt(MID, true) : null;
    }
    case 'gibust':
      return withTaunt(mine ? BIG : MID, mine || e.n % SAY.giEvery === 0);
    case 'gisave':
      return withTaunt(mine ? MID : SMALL, mine || e.n % SAY.giEvery === 0);
    case 'gigive':
      if (e.p === c.me || e.c.startsWith('schwein')) return SMALL;
      return e.to === c.me ? withTaunt(MID, e.to !== e.p) : withTaunt(SMALL, e.to !== e.p && e.n % SAY.giEvery === 0);
    case 'gistop': {
      const said = e.pts >= SAY.giSatt || (!mine && e.pts < SAY.giFrueh);
      return mine ? (said ? withTaunt(SMALL, true) : null) : withTaunt(SMALL, said && e.n % SAY.giEvery === 0);
    }
    case 'gilost':
    case 'gimix':
      return SMALL;
    case 'gidry':
      return BEAT;
    case 'giall':
      return ending('giend') ? MID : withTaunt(BIG, true);
    case 'giscore':
      return ending('giend') ? null : BEAT;
    // Klingelstreich: Karten sieht man liegen. Gemeldet wird, was die Klingel gebracht hat
    case 'glcard':
      return null;
    case 'glwin':
      return ending('glend') ? MID : withTaunt(MID, true);
    case 'gltie':
      return withTaunt(BIG, true);
    case 'glfalse':
      return withTaunt(mine ? MID : SMALL, mine || e.n % SAY.glEvery === 0);
    case 'glout':
      return withTaunt(mine ? BIG : MID, true);
    case 'glre':
      return SMALL;
    case 'gllast':
    case 'glstop':
      return BEAT;
    // Rausschmiss: Würfel und Figuren sieht man. Gemeldet wird, wer rausfliegt, wer heimkommt und wer beginnt
    case 'raroll':
      return e.no && !e.left ? SMALL : BEAT;
    case 'rashake':
      return null;
    case 'raopen':
      return withTaunt(e.first ? MID : SMALL, !!e.first);
    case 'ramove':
      // Fliegt mit der Notbremse noch jemand raus, gehört die Bühne dem Schluss
      if (e.to) return withTaunt(!ending('raend') && (e.to === c.me || (mine && e.rest! <= 6)) ? BIG : MID, true);
      return e.home && !ending('raend') ? withTaunt(SMALL, mine) : BEAT;
    case 'rastop':
      return BEAT;
    default: {
      // Der Compiler meldet jede fehlende Art. Eine unbekannte Art von einem neueren Gastgeber bleibt still
      const unknown: never = e;
      void unknown;
      return null;
    }
  }
}

export const levelOf = (e: LogEntry, c: LevelCtx): Level | null => cueOf(e, c)?.level ?? null;
