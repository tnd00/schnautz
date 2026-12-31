/**
 * Zentrale Typen für Spielzustand, Ansicht und Nachrichten.
 *
 * Der Gastgeber hält den vollständigen `State`. Alle Mitspieler (und die KI) sehen nur eine
 * gefilterte `View`, in der fremde Handkarten und verdeckte Karten durch Anzahlen ersetzt sind.
 */
import type { Reject } from './reject';
import type { GiAction, GiLog, GiRules, GiState } from './gier-typen';
import type { GlAction, GlLog, GlRules, GlState } from './glocke-typen';
import type { RaAction, RaLog, RaRules, RaState } from './raus-typen';
import type { BuAction, BuLog, BuRules, BuState, BuView } from './bunt-typen';
import type { MmAction, MmLog, MmRules, MmState, MmView } from './maumau-typen';
import type { RoAction, RoLog, RoRules, RoState, RoView } from './romme-typen';

export type Suit = 'C' | 'S' | 'H' | 'D';
/** Karte als Kürzel aus Farbe und Wert, zum Beispiel `H10` oder `SA`. */
export type Card = string;
export type Rank = string;
export type Rng = () => number;

export type GameKind =
  | 'schnautz'
  | 'shithead'
  | 'durak'
  | 'cabo'
  | 'pasch'
  | 'schocken'
  | 'romme'
  | 'maumau'
  | 'gier'
  | 'glocke'
  | 'raus'
  | 'bunt';
/** `peek`: Cabo, alle sehen sich zu Beginn der Runde zwei eigene Karten an */
/**
 * `pot` (W124): nur um Coins. Die Partie hat ihre Nummer, alle setzen, gegeben ist noch nichts, kein Spiel hat einen Stand
 */
export type Phase = 'lobby' | 'choose' | 'play' | 'end' | 'over' | 'swap' | 'peek' | 'pot';

export interface ShRules {
  two: boolean;
  three: boolean;
  seven: boolean;
  ten: boolean;
  eight: boolean;
  four: boolean;
  cut: boolean;
  /** Zweites Deck schon ab 5 Leuten (ab 6 immer) */
  deck5: boolean;
  /** „Mehr Zeit“ (Frage 107): Das 4er-Fenster steht SH_WIN_SLOW_MS offen, nur mit `four` */
  slow: boolean;
  /** Zusatzregeln (2.33): Jede 9 dreht die Richtung, vier Gleiche und Bombe nicht */
  nine: boolean;
  /** Statt einer Handkarte blind die oberste vom Nachziehstapel spielen. Passt sie nicht, nimmt man alles auf */
  luck: boolean;
}

/** Durak: Weiterschieben (Perevodnoy) an oder aus, dazu die Zusatzregeln (2.33) */
export interface DkRules {
  transfer: boolean;
  /** Kartenzahl aus DK_DECKS, 0 heißt automatisch. Reicht sie nicht für alle, gilt das nächstgrößere Deck */
  deck: number;
  /** Nachlegen dürfen nur die Nachbarn des Verteidigers */
  near: boolean;
  /** Bis zum ersten abgewehrten Angriff höchstens DK_FIRST_MAX Karten */
  five: boolean;
  /** Weiterschieben auch durch Zeigen des Trumpfs vom gleichen Wert, nur mit `transfer` */
  show: boolean;
  /** Kleinster Trumpf gegen die offene Karte unter dem Stapel */
  six: boolean;
  /** Schummeln: mit Unpassendem nachlegen oder schlagen, bis jemand es merkt. Wirkt nie um Coins (`dkCheats`) */
  cheat: boolean;
}

/** Cabo: Wer mehr als so viele Punkte hat, beendet die Partie. Schnappen außer der Reihe an oder aus */
export interface CbRules {
  target: number;
  snap: boolean;
  /** Karten von der Ablage (und per Blindtausch) liegen offen wie in der zweiten Ausgabe. Aus: sie bleiben verdeckt */
  open: boolean;
  /** Hausregeln aus Cambio (2.13), jede einzeln: roter König zählt −1 statt 0 */
  minus: boolean;
  /** Schwarzer König vom Stapel: eine eigene und eine fremde Karte ansehen, dann tauschen oder behalten */
  king: boolean;
  /** Beim Schnappen auch fremde Karten, dafür bekommt die Person eine eigene Karte */
  steal: boolean;
  /** Nach dem Ruf tauscht und schnappt niemand mehr mit der Person, die gerufen hat */
  guard: boolean;
  /** Kamikaze (zwei Damen und beide schwarzen Könige), Standard an */
  kami: boolean;
  /** „Mehr Zeit“ (Frage 107): Schnappen zählt noch CB_SNAP_SLOW_MS nach dem Überdecken, nur mit `snap` */
  slow: boolean;
  /** Zusatzregeln (2.33): Schluss nach CB_ROUNDS Runden, `target` gilt dann nicht */
  rounds: boolean;
  /** Der Blindtausch geht auch zwischen zwei anderen */
  among: boolean;
  /** Wer falsch ruft, beginnt die nächste Runde mit einer Karte mehr */
  fifth: boolean;
}

/** Pasch (Plan Hub): Einstellungen in der Lobby */
export interface PaRules {
  /**
   * „Weitere Pasche“, Standard an: Jeder weitere Fünferpasch, nachdem das Feld Pasch mit 50 eingetragen ist, gibt
   * 50 dazu und ist Joker (passendes oberes Feld frei: dorthin, sonst jedes untere Feld voll, sonst 0 in einem oberen)
   */
  more: boolean;
  /** „Kurze Partie“, Standard aus: nur Einer bis Sechser und Chance */
  short: boolean;
  /**
   * „Joker-Pflicht“ (Yahtzee), Standard aus: Ein weiterer Pasch muss zuerst ins passende obere Feld, dann nach unten.
   * Aus gilt Schmidt-Kniffel: oben im passenden Feld oder unten mit voller Punktzahl frei wählbar
   */
  force: boolean;
  /** „Mit Ansage“, Standard aus: Wer nach dem ersten Wurf weiterwürfeln will, sagt vorher sein Feld an und muss dorthin */
  call: boolean;
  /** „Von oben nach unten“, Standard aus: Eingetragen wird nur ins oberste freie Feld */
  order: boolean;
  /** „Weitere Pasche 100“, Standard aus: Jeder weitere Pasch gibt 100 statt 50 dazu (Yahtzee) */
  hundred: boolean;
  /** „Würfel fällt vom Tisch“, Standard an: Ab und zu kullert ein Würfel über den Rand und wird neu geworfen (nur Anzeige) */
  drop: boolean;
  /** Zusatzregeln (2.33): Nicht gebrauchte Würfe bleiben für später */
  save: boolean;
  /** Eine Kombination im ersten Wurf gibt PA_SERVED dazu, nicht in der kurzen Partie */
  served: boolean;
  /** Wer am Ende am wenigsten hat, gewinnt */
  low: boolean;
}

/** Schocken: Einstellungen in der Lobby */
export interface ScRules {
  /** Hälften: 0 automatisch (zwei, ab SC_AUTO_ONE Leuten eine), 1 oder 2. Um Coins immer zwei (scHalves) */
  halves: number;
  /** „Jule“, Standard an: 1-2-4 aus einem Wurf ist mehr als jeder Schock außer Schock aus und kostet 7 Deckel */
  jule: boolean;
  /** „Schock doof schlägt General“, Standard aus */
  doof: boolean;
  /** „Nur Einsen rauslegen“, Standard aus */
  ones: boolean;
  /** „Neuner“, Standard aus: 1-2-2 aus einem Wurf ist der zweithöchste Wurf und kostet 9 Deckel */
  nine: boolean;
  /** „Drei Sechsen drehen“, Standard aus: Drei Sechsen aus einem Wurf werden zwei Einsen statt einer */
  three: boolean;
  /** „Schock aus aus der Hand“, Standard aus: Schock aus in einem Wurf ist mehr als ein gesammelter */
  hand: boolean;
}

export interface Rules {
  /** Plätze am Tisch, die Höchstzahl hängt vom Spiel ab (`maxSeats`) */
  seats: number;
  /** Freie Plätze in der Lobby mit KI füllen */
  fill: boolean;
  /** Offener Tisch (2.16): steht in der Liste, Chat nur mit Kurzsprüchen, Namen gefiltert. Nur in der Lobby änderbar */
  open: boolean;
  /** Bleibt bei seinem Spiel: offener Tisch von einer Spiel-Seite der App (W14), am privaten Tisch „Nur ein Spiel“ */
  fixed?: boolean;
  /**
   * W66, W70: Nur in der Ansicht, abgeleitet von `strangerSits` (src/game/open-guard.ts): Gerade sitzt ein Fremder am
   * offenen Tisch, zumachen geht nicht. Fällt zurück, sobald er geht. An die App als `openLocked`, nie im Stand
   */
  locked?: true;
  /** W37: Grundeinsatz (`STAKES`), nur an offenen Tischen, beim Aufmachen gesetzt und danach fest. Nur für die App */
  stake?: number;
  /** Zeit pro Zug in Sekunden (0 = aus, Standard 20), in der Tauschrunde immer doppelt. Danach zieht die KI einmal */
  turnSecs: number;
  lives: number;
  feuer: boolean;
  dealerChoice: boolean;
  knockFirst: boolean;
  knockDouble: boolean;
  /** Schnautz, Zusatzregeln (2.33): Nur wer als Erstes kein Leben mehr hat, schwimmt */
  oneSwim: boolean;
  /** Schnautz: Alle bis 20 verlieren ein Leben, dazu der Schlechteste darüber */
  low21: boolean;
  /** Schnautz: Schieben gibt es nicht, nur tauschen oder klopfen */
  noPass: boolean;
  sh: ShRules;
  dk: DkRules;
  cb: CbRules;
  pa: PaRules;
  sc: ScRules;
  ro: RoRules;
  mm: MmRules;
  gi: GiRules;
  gl: GlRules;
  ra: RaRules;
  bu: BuRules;
}

/** Bilanz in einem Spiel, seit der Tisch offen ist. Wie oft jemand Shithead war, steht in `Player.shc`. */
export interface PlayerStats {
  games: number;
  wins: number;
  /** Schnautz: verlorene Leben über alle Partien */
  coasters?: number;
  /** Schnautz: Runden, die man mit 31 oder Feuer beendet hat */
  hot?: number;
  /** Shithead und Durak: Summe der Plätze, für den Schnitt */
  places?: number;
  /** Schocken: so oft Letzter */
  lost?: number;
  /** Cabo: gerufen, davon mit den wenigsten Punkten, Kamikaze */
  cabos?: number;
  cabosOk?: number;
  kami?: number;
  /** Shithead und Durak: abgegebene Tipps, Treffer und Punkte daraus */
  bets?: number;
  betHits?: number;
  betPts?: number;
}

export interface Player {
  id: string;
  name: string;
  lives: number;
  out: boolean;
  ready: boolean;
  online: boolean;
  wins: number;
  bot?: boolean;
  /** KI-Platz, auf dem vorher ein Mensch saß (er kann ihn unter seinem Namen zurückholen) */
  left?: boolean;
  /** W36: Der Mensch ging mitten in dieser Partie, die KI spielt den Platz zu Ende. Jeder Partiestart räumt es */
  gone?: true;
  /** Shithead und Durak: Der Platz war schon fertig, als dieser Mensch kam. Die Partie zählt für ihn nicht (Frage 110) */
  late?: true;
  /** R1: Kam in eine Partie ohne Einsatz dazu (`freeGame`). Sie zählt für ihn nicht, sein Sieg am Tisch schon */
  joined?: true;
  offSince?: number;
  place?: number;
  /** Schnautz: In dieser Runde ist der Platz rausgeflogen (für Revanche, Duelle und die Rangliste am Ende) */
  outRound?: number;
  /** Schnautz, nur diese Partie (2.11, Endblatt): verlorene Leben, Runden mit 31 und mit Feuer. Fehlt bei 0 */
  szLost?: number;
  sz31?: number;
  szFire?: number;
  shc?: number;
  /** So oft Durak gewesen */
  dkc?: number;
  /** Cabo: Punkte in der laufenden Partie */
  cbp?: number;
  /** AFK (2.9): abgelaufene Uhren hintereinander, ein eigener Zug setzt zurück */
  afk?: number;
  /** AFK (2.9): Die KI spielt für diesen Menschen, bis er „Ich bin wieder da“ tippt. Der Platz bleibt sein Platz */
  away?: boolean;
  /** W70: kam aus der Liste offener Tische (`markStranger` in src/game/seats.ts), nur wahr oder fehlt */
  stranger?: true;
  /** Hash der Gerätekennung zum Blockieren (2.16 offene Tische, seit W34 an jedem Tisch in der Ansicht) */
  dh?: string;
  /**
   * W101: Siegel des Geräts am Platz (src/net/siegel.ts). In der Ansicht nur an Tischen mit Einsatz, dort gibt der
   * Nachfolger nach einem Absturz den Platz nur gegen den Beweis dazu zurück
   */
  sl?: string;
  /**
   * W37: Konto-Kennung der App (UUID aus Supabase Auth, klein geschrieben), nur vom Platz selbst gesetzt und nur an
   * Tischen mit Einsatz. Andere sehen sie ab dem Start (`viewFor`), damit jedes Gerät das Ergebnis vollständig melden kann
   */
  acc?: string;
  /**
   * W27: seit wann der Platz diesem Menschen gehört, aus dem Zähler `State.seq` (keine Uhrzeit). Das kleinste `since`
   * wird Gastgeber, wenn der alte geht (`successorOf`). Fehlt nur in alten Ständen, `migrate` trägt es nach
   */
  since?: number;
  /**
   * W31: Bis zu diesem Zeitpunkt (ms beim Gastgeber) kommt der Platz nach einem Gastgeberwechsel gerade zurück. Er
   * gilt beim Start und beim Weg in die Lobby noch als da, statt den Platz zu räumen. Fehlt sonst
   */
  rejoin?: number;
  /** W38: Kosmetik des Platzes in kurzer Form (src/game/cosmetics.ts). Andere sehen sie nur mit `vis` */
  cosm?: Cosm;
  stats?: Partial<Record<GameKind, PlayerStats>>;
}

/**
 * W38: Ausrüstung eines Platzes. Einzelne Teile als Name ohne die Art davor (`sticker` für `design.sticker`), die
 * Listen der eigenen Menüs (wurf, emote, klang) als Stellen im Katalog der Art, je ein Zeichen zur Basis 36 (`cosmIds`).
 * `vis`: Premium, auch andere am Tisch sehen sie
 */
export interface Cosm {
  design?: string;
  karten?: string;
  wuerfel?: string;
  wurf?: string;
  emote?: string;
  klang?: string;
  /** Avatar aus der App (Zeichen ohne Präfix), am Tisch vor dem Namen und im Lobby-Kreis */
  avatar?: string;
  /** W63: eigene Phrasen (Stellen im Katalog wie bei wurf), nur für den eigenen Bogen und die Prüfung beim Gastgeber */
  phrase?: string;
  vis?: true;
  /** W69: Premium-Abzeichen (Krone neben dem Namen), sehen alle, auch ohne vis */
  badge?: true;
}

/** W38: Kosmetik, wie die App sie schickt, mit vollen Kennungen (`design.sticker`, `emote.😂`) */
export interface CosmIn {
  design?: string;
  karten?: string;
  wuerfel?: string;
  wurf?: string[];
  emote?: string[];
  klang?: string[];
  avatar?: string;
  phrase?: string[];
  /** W69: Premium-Abzeichen, nur true zählt (Brücke: `cosmetics.badge`) */
  badge?: boolean;
}

/**
 * W33: Partien, Siege und letzte Plätze einer Person in einem Spiel an diesem Abend, dazu Tipps, Treffer und
 * Tipp-Punkte (Shithead und Durak), die erst mit dem ersten Tipp dazukommen
 */
export type EveningCount = [
  games: number,
  wins: number,
  last: number,
  bets?: number,
  betHits?: number,
  betPts?: number,
];

/** W33: eine Person am Abend. `id` ist ihr Platz, solange sie ihn hat, danach `<Platz>~<n>` (src/game/evening.ts) */
export interface EveningRow {
  id: string;
  name: string;
  /** Eine KI. Wer mitten in der Partie geht, behält seine Menschen-Zeile, die KI auf dem Platz bekommt eine eigene */
  bot?: true;
  g: Partial<Record<GameKind, EveningCount>>;
  /** W123: Momente über den Abend, Zahl je Weg. Bleibt beim Gastgeber (viewFor) */
  mo?: Record<string, number>;
  /** Spielshow: Sterne und davon neue aus dem letzten Spiel. Fehlen sie, war die Person in dieser Show noch nie dabei */
  s?: number;
  sn?: number;
  /** Spielshow: letzte Plätze und richtige Tipps für die Bonussterne. Bleiben beim Gastgeber (viewFor) */
  sl?: number;
  sh?: number;
}

/**
 * Party als Spielshow (2.35): drei, fünf oder sieben Spiele, das Rad wählt, nach jedem gibt es Sterne, am Ende ein
 * Finale. Steht im Abend und zieht so beim Gastgeberwechsel mit um, ohne ist die Party „Ohne Ende“. Regeln in
 * src/game/show.ts, Fristen in src/net/show.ts
 */
export interface Show {
  of: number;
  /**
   * `start`: noch kein Spiel, der Gastgeber dreht. `wahl`: Siegertreppe, dann abstimmen. `rad`: Es dreht sich, das Spiel
   * steht fest. `halt`: Lobby mit dem gezogenen Spiel, auch nach einem Abbruch. Die App kennt nur diese, ein neuer
   * braucht ihr Update
   */
  at: 'start' | 'wahl' | 'rad' | 'spiel' | 'halt' | 'finale';
  /** Beendete Spiele der Reihe nach */
  done: GameKind[];
  /** Gezogenes Spiel, von `rad` bis zum Ende der Partie */
  next?: GameKind;
  /** Felder des Rads mit Gewicht und die Stelle im gezogenen Feld (0 bis 1), nur in `rad` */
  w?: [GameKind, number][];
  pos?: number;
  /** Zählt jede Drehung, damit jedes Gerät sie genau einmal zeigt */
  dreh: number;
  /** Das eine Neudrehen dieser Show ist verbraucht */
  neu?: true;
  /** Neu drehen kostet jetzt nichts: Die Partie wurde abgebrochen oder das gezogene Spiel vom Rad genommen */
  frei?: true;
  /** Spiele, die der Gastgeber vom Rad genommen hat */
  off?: GameKind[];
  /** Was der Gastgeber vor der kurzen Fassung von `next` eingestellt hatte, bei Schocken die Hälften, bei Rausschmiss die Figuren, bei Bunt alle Regeln */
  keep?: boolean | number | BuRules;
  /** Allein gegen die KI: Auch sie sammelt Sterne und Bonussterne und kann gewinnen. Fällt weg, sobald ein zweiter Mensch da ist */
  ki?: true;
  /** Zeilen der Ersten und Letzten im letzten Spiel, nur wer um Sterne spielt */
  res?: [first: string[], last: string[]];
  /** Nur im Finale: Bonussterne (Titel, seine Zahl, Zeilen) und wer den Abend gewonnen hat */
  bonus?: ShowBonus[];
  win?: string[];
}

export interface ShowBonus {
  t: string;
  n: number;
  ids: string[];
}

/** W37 Fall 12: Platz in der Abbruch-Wertung, `f` Bits: 1 ging (Gastgeber, der abbricht, oder Mensch mitten in der Partie), 2 KI */
/** W37 Fall 12: Kennung, Platz, Bits (1 left, 2 KI, 4 zählt für die Person dort nicht) und Konto-Kennung, wenn bekannt */
export type AbortSeat = [id: string, place: number, f?: number, acc?: string];

/**
 * W97: Wertung der zuletzt beendeten Partie, festgehalten im Moment des Endes (countEvening). Wer das Ende verpasst
 * hat, bekommt sein Ergebnis daraus nach. Bit 4 in `rk` heißt: Den Platz hat jemand anderes erspielt
 */
export interface LastGame {
  g: GameKind;
  /** Beginn des Abends und Nummer der Partie, der Schlüssel von damals (matchOf) */
  s: number;
  m: number;
  rk: AbortSeat[];
  /** Shithead: Bomben je Platz */
  b?: Record<string, number>;
  /** W123: Momente je Platz und Weg (src/game/momente.ts), in der Ansicht nur der eigene Platz */
  mo?: Record<string, Record<string, number>>;
}

/** W123: Zählwerk der laufenden Partie, steht in keiner Ansicht */
export interface Momente {
  /** So weit ist der Verlauf ausgewertet */
  at: number;
  /** Zahl je Platz und Weg */
  n: Record<string, Record<string, number>>;
  /** Plätze, auf denen in dieser Partie irgendwann die KI saß */
  ki: string[];
  /** Merker für Momente, die erst später fertig werden */
  m: Record<string, string>;
  /** Spielshow allein gegen die KI: eigenes Zählwerk für ihre Bonussterne, damit niemand mit dem Platz ihre Momente übernimmt */
  k?: Momente;
  /** Dieses Zählwerk zählt auch die KI */
  alle?: true;
}

/** W33: Bilanz des Abends, solange der Tisch lebt (Gastgeberwechsel, Spielwechsel, Gehen und Übernehmen) */
export interface Evening {
  /** ms beim Gastgeber, als der Tisch aufging, 0 wenn unbekannt */
  since: number;
  games: number;
  /** W37: gestartete Partien des Abends, auch abgebrochene (beginGame), die Nummer der laufenden Partie */
  starts: number;
  rows: EveningRow[];
  /** W40: Herzen, Platz-ID des Menschen, der es vergibt, auf die Zeilen-ID. Zählt nur, solange er als Mensch sitzt */
  hearts?: Record<string, string>;
  show?: Show;
}

export type HandKind = 'none' | 'feuer' | 'drei' | 'schnautz' | 'normal';
export interface HandValue {
  v: number;
  kind: HandKind;
  suit: Suit | null;
}

export interface LifeChange {
  n: number;
  to: 'out' | 'swim' | 'life';
}

export type SchnautzReason = 'feuer' | 'schnautz' | 'knock';

export interface SchnautzResult {
  reason: SchnautzReason;
  by: string | null;
  knocker: string | null;
  hands: Record<string, Card[]>;
  vals: Record<string, HandValue>;
  losers: string[];
  changes: Record<string, LifeChange>;
  round: number;
}

export interface ShitheadResult {
  reason: 'shithead';
  ranking: string[];
  shithead: string | null;
  names: Record<string, string>;
  /** Alle Tipps dieser Partie mit Treffer oder nicht */
  bets?: ShBetResult[];
}

/** Ein Tipp, wer Shithead wird: Ziel, festgeschriebene Punkte, Lognummer beim Tippen. */
export interface ShBet {
  on: string;
  q: number;
  n: number;
}

export interface ShBetResult {
  p: string;
  on: string;
  q: number;
  ok: boolean;
}

/** Wer nach der Partie Revanche fordern darf und ob es schon jemand getan hat. */
export interface RematchOffer {
  game: number;
  can: string[];
  by: string | null;
}

/** Das Duell in der Revanche-Partie: `by` fordert, `vs` war Sieger, `n` zählt Revanchen in Folge. */
export interface RematchDuel {
  by: string;
  vs: string;
  game: number;
  n: number;
  res?: 'won' | 'lost' | 'tie';
}

export interface DurakResult {
  reason: 'durak';
  /** Reihenfolge, in der alle fertig wurden */
  ranking: string[];
  /** null heißt unentschieden: Die Letzten sind gleichzeitig fertig geworden */
  durak: string | null;
  names: Record<string, string>;
  bets?: ShBetResult[];
}

/** Cabo: Wertung einer Runde. Am Partieende steht zusätzlich der Sieger fest */
export interface CaboResult {
  reason: 'cabo';
  /** Summe der Karten je Person */
  sums: Record<string, number>;
  /** Punkte dieser Runde je Person (nach Cabo-Ruf, Strafe und Kamikaze) */
  scores: Record<string, number>;
  /** Stand danach */
  totals: Record<string, number>;
  caller: string | null;
  /** Hatte wer Cabo rief am wenigsten? */
  ok: boolean | null;
  kami: string | null;
  /** Wer genau 100 erreicht hat und zurück auf 50 fällt */
  resets: string[];
  hands: Record<string, Card[]>;
  /** Nur am Partieende */
  winner?: string | null;
  names: Record<string, string>;
}

export type Result = SchnautzResult | ShitheadResult | DurakResult | CaboResult;

/**
 * Neuer Stapel bei Shithead: Ist der Stapel leer, dürfen alle außer der Person am Zug ihre 4er
 * reinwerfen. Die Person am Zug wartet kurz (`lock`), danach schließt ihre erste Karte das Fenster.
 */
export interface ShWindow {
  r: Rank;
  /** Wer in diesem Fenster schon etwas reingeworfen hat. */
  by: string[];
  id: number;
  /** Solange gesperrt, darf die Person am Zug noch nicht legen. */
  lock: boolean;
  /** Ende der Sperre beim Gastgeber (nur im Zustand des Gastgebers). */
  until?: number;
  /** Restzeit der Sperre in ms zum Zeitpunkt des Versands (nur in Ansichten). */
  left?: number;
  /** Lokales Ende der Sperre beim Empfänger (nur in Ansichten). */
  at?: number;
}

export interface ShPlayerState {
  hand: Card[];
  up: Card[];
  down: Card[];
}

export interface ShState {
  deck: Card[];
  pile: Card[];
  burned: Card[];
  P: Record<string, ShPlayerState>;
  finished: string[];
  shithead: string | null;
  win?: ShWindow | null;
  /** Mit wie vielen Decks gespielt wird (52 Karten je Deck), fehlt bei älteren Partien */
  decks?: number;
  /** Tipps der Fertigen, Schlüssel ist die tippende Person */
  bets?: Record<string, ShBet>;
  /** W36: Bomben (vier Gleiche verbrannt) je Platz in dieser Partie, fehlt ohne */
  bombs?: Record<string, number>;
  /** „9 dreht die Richtung“: Es geht gerade gegen den Uhrzeigersinn, fehlt sonst */
  rev?: true;
}

/** Krone für den letzten Sieger, Titel für den letzten Verlierer (Shithead), je Spiel */
/** Ein Angriff bei Durak: Angriffskarte, wer sie gelegt hat, und die Karte, die sie geschlagen hat. */
export interface DkPair {
  a: Card;
  by: string;
  d?: Card;
}

export interface DkState {
  /** Nachziehstapel, gezogen wird vom Ende. Die erste Karte ist der offene Trumpf und kommt zuletzt */
  deck: Card[];
  /** Offene Trumpfkarte. Bei sechs Leuten mit 36 Karten bleibt sie in der Hand der letzten Person */
  trump: Card;
  P: Record<string, Card[]>;
  table: DkPair[];
  /** Wer angreift (zuerst legt und als Erster nachzieht) und wer verteidigt */
  att: string;
  def: string;
  /** Der Verteidiger gibt auf und nimmt, die anderen dürfen noch nachlegen */
  take: boolean;
  /** Wer seit der letzten Änderung am Tisch nichts mehr nachlegen will */
  done: string[];
  /** Höchstens so viele Angriffskarten in diesem Angriff */
  limit: number;
  /** Zählt die Angriffe der Partie */
  bout: number;
  /** Karten, die nach geglückter Verteidigung weg sind */
  discard: number;
  finished: string[];
  durak: string | null;
  /** 24, 36 oder 52 Karten */
  size: number;
  /** Trumpf, der in diesem Angriff schon zum Weiterschieben gezeigt wurde (nur mit `rules.dk.show`) */
  shown?: Card;
  /** Tipps der Fertigen wie bei Shithead */
  bets?: Record<string, ShBet>;
  /** Schummeln: falsch gelegte Karten auf dem Tisch. Weiß nur der Gastgeber, `viewFor` nimmt sie heraus */
  fake?: Card[];
  /** Schummeln: Der Angriff ist vorbei, alle dürfen noch hinsehen (`DK_LOOK_MS`). `until` nur beim Gastgeber */
  end?: { id: number; until?: number };
  /** Schummeln: ertappt oder falsch beschuldigt, legt in diesem Angriff nichts mehr nach */
  off?: string[];
  /** Schummeln: falsch beschuldigt, darf in diesem Angriff niemanden mehr beschuldigen */
  hush?: string[];
}

export interface DkView extends Omit<DkState, 'deck' | 'P' | 'fake'> {
  deck: number;
  P: Record<string, Card[] | number>;
}

export type CbPower = 'peek' | 'spy' | 'swap' | 'king';

/** Ein Platz in der Cabo-Reihe: feste ID, Karte und ob sie offen liegt (dann sehen sie alle) */
export interface CbSlot {
  id: number;
  c: Card;
  up?: boolean;
}

/** Was jemand über einen Platz weiß, und in welchem Zug er es erfahren hat */
export interface CbKnow {
  c: Card;
  t: number;
}

/** Eine kurze Einblendung: diese Plätze sehe nur ich für ein paar Sekunden */
export interface CbReveal {
  id: number;
  /** Zug, in dem es gezeigt wurde: Die Ansicht schickt es nur bis zum Ende des nächsten Zugs mit */
  t: number;
  items: { owner: string; slot: number; c: Card }[];
}

export interface CbState {
  /** Gezogen wird vom Ende */
  deck: Card[];
  /** Ablagestapel, oben liegt die letzte Karte */
  pile: Card[];
  P: Record<string, CbSlot[]>;
  /** Nächste freie Platz-ID */
  sid: number;
  /** Gezogene Karte der Person am Zug */
  hold: { by: string; c: Card; from: 'deck' | 'pile' } | null;
  /**
   * Fähigkeit nach dem Ablegen: eigene ansehen, fremde ansehen, blind tauschen, mit schwarzem König (Hausregel)
   * ansehen und dann tauschen. `look` sind die beiden angesehenen Plätze des Königs
   */
  power: { by: string; kind: CbPower; c: Card; look?: { id: number; to: string; oid: number } } | null;
  cabo: string | null;
  /** Wer nach dem Cabo-Ruf noch einmal dran ist */
  left: string[];
  /** Zählt die Züge, für das Gedächtnis der KI */
  t: number;
  /** Wissen je Person über Plätze (Platz-ID), wandert beim Tauschen mit der Karte */
  know: Record<string, Record<number, CbKnow>>;
  /** Letzte Einblendung je Person */
  reveal: Record<string, CbReveal>;
  rid: number;
  /** Wer in dieser Partie schon einmal von 100 auf 50 zurückgefallen ist */
  resets: string[];
  /** Wer diese Runde beginnt */
  start: string;
  decks: number;
  /** „Falsch gerufen, fünf Karten“ (`cb.fifth`): Dieser Platz bekommt beim nächsten Austeilen eine Karte mehr */
  five?: string;
}

/** Ein Platz aus fremder Sicht: Karte nur, wenn sie offen liegt oder die Runde vorbei ist */
export interface CbSlotView {
  id: number;
  c?: Card;
  up?: boolean;
}

export interface CbView extends Omit<CbState, 'deck' | 'P' | 'hold' | 'know' | 'reveal'> {
  deck: number;
  P: Record<string, CbSlotView[]>;
  hold: { by: string; c?: Card; from: 'deck' | 'pile' } | null;
  /** Nur für KIs: ihr Wissen. Menschen müssen sich Karten merken */
  know?: Record<number, CbKnow>;
  /** Nur die eigene Einblendung */
  reveal?: CbReveal;
}

/**
 * Pasch: die Felder des Blocks. Oben Einer bis Sechser (`n1` bis `n6`), unten Dreierpasch (`k3`), Viererpasch (`k4`),
 * Full House, kleine und große Straße, Pasch und Chance. Reihenfolge und Punkte in src/game/constants.ts (PA_*)
 */
export type PaField =
  'n1' | 'n2' | 'n3' | 'n4' | 'n5' | 'n6' | 'k3' | 'k4' | 'full' | 'small' | 'large' | 'pasch' | 'chance';

/** Pasch: ein Block. Eingetragene Felder mit ihren Punkten (auch 0), freie Felder fehlen. Der Bonus oben wird gerechnet */
export type PaCard = Partial<Record<PaField, number>>;

/**
 * Pasch: Es gibt nichts Verdecktes, die Ansicht trägt den Zustand unverändert (`View.pa`). Wer dran ist, sagt
 * `State.turn` (Index in `players`). Vertrag und Abläufe stehen oben in src/game/pasch.ts.
 */
/**
 * Wurf per Geste (Pasch): `a` Richtung in Grad (0 vom Werfer weg zur Tischmitte, positiv nach rechts, -180 bis 180),
 * `v` Schwung 0 bis 100. Der Gastgeber rundet und begrenzt, jedes Gerät rechnet daraus und aus der Lognummer dieselbe
 * Flugbahn. Die Augen bestimmt allein der Gastgeber.
 */
export interface PaFling {
  a: number;
  v: number;
}

export interface PaState {
  /** Die fünf Würfel mit Augen 1 bis 6, vor dem ersten Wurf eines Zugs alle 0 */
  dice: number[];
  /** Gehalten, gleicher Index wie `dice`. Ein neuer Zug beginnt ohne gehaltene Würfel */
  held: boolean[];
  /** Würfe im laufenden Zug, 0 bis PA_ROLLS, mit Guthaben mehr (paRollsOf in clock.ts) */
  roll: number;
  /** Zählt die Züge der Partie, jedes Eintragen zählt weiter. Schlüssel der Uhr (Uhr pro Zug wie cb.t) */
  t: number;
  /** Runde ab 1. Sind alle Blöcke voll, ist die Partie vorbei */
  r: number;
  /** Block je Platz-ID */
  P: Record<string, PaCard>;
  /** Zusatzbonus aus weiteren Paschen je Platz-ID (Vielfache von PA_EXTRA), fehlt bei 0 */
  x: Record<string, number>;
  /**
   * Stechen (alle Blöcke voll, vorn Gleichstand): `top` lag anfangs gleichauf, `ids` stechen in dieser Runde, `d` ihre
   * Würfe, `o` je ausgeschiedener Person die Stechrunde (später ausgeschieden steht weiter vorn), `k: 'open'` heißt
   * Anwürfeln zu Beginn (höchste Summe beginnt) statt Stechen am Ende. Jede Person aus `ids`
   * würfelt selbst einmal alle fünf (paroll), st.turn zeigt auf die nächste. Fehlt sonst.
   */
  s?: { top: string[]; ids: string[]; d: Record<string, number[]>; o?: Record<string, number>; k?: 'open' };
  /** Mit Ansage: das angesagte Feld dieses Zugs, fehlt sonst */
  c?: PaField;
  /** Würfe aufsparen: gesparte Würfe je Platz-ID, ohne die Regel fehlt es */
  sv?: Record<string, number>;
  /** Seit dem letzten Wurf schon geschüttelt (pashake loggt nur einmal je Wurf), fehlt sonst */
  shk?: boolean;
}

/** Schocken: ein fertiger Becher. 0 heißt, der Würfel liegt verdeckt und fällt erst beim Lüften */
export interface ScCup {
  d: number[];
  /** Zahl der Würfe */
  n: number;
  /** Alle drei Würfel stammen aus einem Wurf, beim letzten lag nichts fest */
  one?: true;
}

/** Schocken: eine gelüftete Runde, im Verlauf und bis zum nächsten Wurf auf dem Tisch */
export interface ScLift {
  half: number;
  r: number;
  /** Vorgabe der Runde */
  m: number;
  w: Record<string, ScCup>;
  hi: string;
  lo: string;
  /** So viele Deckel wandern zu `lo`, aus der Mitte oder von `from` */
  c: number;
  from?: string;
  /** Schock aus: `lo` bekommt alle */
  all?: true;
}

/** Schocken: alles offen, die Ansicht trägt den Zustand unverändert. Vertrag oben in src/game/schocken.ts */
export interface ScState {
  /** Hälfte 1 oder 2, 3 ist das Finale */
  half: number;
  /** Runde dieser Hälfte ab 1 */
  r: number;
  /** Zählt die Züge der Partie, Schlüssel der Uhr */
  t: number;
  /** Deckel in der Mitte */
  pot: number;
  /** Deckel je Platz-ID */
  P: Record<string, number>;
  /** Wer in dieser Runde wirft, ab der Person, die beginnt */
  order: string[];
  /** Vorgabe: so viele Würfe haben alle, 0 solange die erste Person noch wirft */
  max: number;
  dice: number[];
  /** Rausgelegt, mit dem nächsten Wurf liegen diese Würfel fest (`fix`) */
  held: boolean[];
  fix: number[];
  roll: number;
  /** Sechsen gedreht: Jetzt muss weitergeworfen werden */
  must?: true;
  shk?: true;
  cups: Record<string, ScCup>;
  lift?: ScLift;
  /** Wer Hälfte 1 und 2 verloren hat */
  lost: string[];
  /** Wer in dieser Hälfte schon Deckel kassiert hat */
  had: string[];
  /** Je Platz-ID über die ganze Partie: kassierte Deckel, höchste Würfe, Wert des besten Wurfs */
  got: Record<string, number>;
  top: Record<string, number>;
  best: Record<string, number>;
}

export interface Reign {
  win: string | null;
  lose?: string | null;
  game: GameKind;
}

/** Letzter Zug, damit die Oberfläche passende Animationen abspielen kann. */
export interface LastMove {
  k: string;
  n: number;
  p?: string;
  h?: number;
  m?: number;
  take?: Card | Card[];
  give?: Card | Card[] | null;
  old?: Card[];
  cards?: Card[];
  src?: ShSource;
  cnt?: number;
  thrown?: boolean;
}

/** `deck`: blind vom Nachziehstapel gespielt („Vom Stapel probieren“) */
export type ShSource = 'hand' | 'up' | 'down' | 'deck';

/** Was sich werfen lässt, ab Gummihuhn Kosmetik (W38) als Bild */
export type TossItem =
  | 'tomato'
  | 'egg'
  | 'poo'
  | 'crown'
  | 'heart'
  | 'bunny'
  | 'gummihuhn'
  | 'konfetti'
  | 'wasserbombe'
  | 'torte'
  | 'schneeball'
  | 'pokal'
  | TossApp;
/** Würfe nur aus der App (AW3 Runde 3): Texte und Farben laden mit cosm-pics nach */
export type TossApp = 'melone' | 'sternschnuppe' | 'kuerbis' | 'bombe' | 'eselsmuetze' | 'becher' | 'wolle' | 'koffer';

/** W27: Warum der Gastgeber wechselt: von Hand weitergegeben, gegangen oder Verbindung abgerissen */
/** `slow` (W100): nicht rechtzeitig bereit an einem Tisch mit Einsatz */
export type HostWhy = 'hand' | 'leave' | 'lost' | 'slow' | 'unpaid';

/** Effekt aus dem Dev-Menü des Hosts, der bei allen am Tisch läuft (src/ui/devfx.ts) */
export type DevFx = 'confetti' | 'poo' | 'ann' | 'toast' | 'updbar' | 'ceremony' | 'sfx';

interface LogBase {
  n: number;
  p?: string;
  name?: string;
}

export type LogEntry = LogBase &
  (
    | { k: 'join'; bot?: boolean }
    | { k: 'leave' }
    /** Der Gastgeber (`p`) wirft jemanden aus der Lobby, `to` ist dessen Platz, `out` sein Name */
    /** `slow` (W100): nicht rechtzeitig bereit, ohne Sperre, `table` (2.30): Hier geht es gerade nicht um Coins */
    | { k: 'kick'; to: string; out: string; slow?: true | 'table' }
    /** Ein Mensch übernimmt einen KI-Platz, `from` ist der alte Name. `lobby`: in der Lobby, also ohne Karten */
    | { k: 'takeover'; from: string; lobby?: true }
    /** Jemand geht mitten in der Partie, die KI spielt unter dem Namen weiter */
    | { k: 'tobot'; pay?: true }
    /** Wer gegangen war, übernimmt den eigenen Platz wieder von der KI */
    | { k: 'back' }
    /** Zeit abgelaufen, die KI hat einen Zug für die Person gemacht */
    | { k: 'timeout' }
    /** AFK (2.9): dreimal hintereinander abgelaufen, die KI spielt für die Person, bis sie wieder da ist */
    | { k: 'away' }
    /** AFK (2.9): Die Person ist wieder da und spielt selbst */
    | { k: 'here' }
    | { k: 'game'; g: number; game?: GameKind }
    | { k: 'round'; r: number; start?: string }
    | { k: 'keep' }
    | { k: 'take' }
    | { k: 'swap'; take: Card; give: Card }
    | { k: 'swapAll' }
    | { k: 'pass' }
    | { k: 'renew' }
    | { k: 'knock' }
    | {
        k: 'result';
        reason: SchnautzReason;
        by: string | null;
        changes: Record<string, LifeChange>;
        tie: boolean;
        names: Record<string, string>;
      }
    /** Schnautz-Partieende (2.11, ersetzt `winner`): `p` gewinnt, `down` ging zuletzt unter (Feuer: auch mehrere) */
    | { k: 'szend'; down: string[] }
    | { k: 'lobby' }
    /**
     * Der Gastgeber bricht die laufende Partie ab (Neue Partie oder Zur Lobby). `bets`: Es lagen Tipps, sie verfallen.
     * W37 Fall 12, nur mit Einsatz: `m` Nummer der Partie im Abend, `rk` die Abbruch-Wertung (src/game/result.ts)
     */
    | { k: 'abort'; game: GameKind; bets?: boolean; m?: number; rk?: AbortSeat[] }
    /** Der Gastgeber spult vor, die KIs spielen die Partie zügig aus. Nur der Host schreibt ihn, es gibt keine Aktion */
    | { k: 'ffwd' }
    /**
     * W27: `p` ist neuer Gastgeber, `from` der alte mit Namen `fn` (sein Platz kann danach weg sein). hand: von Hand
     * weitergegeben, leave: gegangen, lost: Verbindung abgerissen
     */
    | { k: 'host'; from: string; fn?: string; why: HostWhy }
    /** `at`: Zeit beim Gastgeber in ms (W28), fehlt ohne Uhr (Tests, Sim) */
    | {
        k: 'chat';
        text: string;
        bot?: boolean;
        at?: number;
        /** Englisch am Tisch: Kurzspruch (Name der Phrase) und KI-Spruch (`anlass.stelle`), jedes Gerät zeigt seine Sprache */
        ph?: string;
        line?: string;
      }
    | { k: 'emote'; e: string }
    | { k: 'toss'; item: TossItem; to: string }
    | { k: 'sound'; s: string; quiet?: boolean }
    | { k: 'shdeal' }
    | { k: 'shstart'; card: Card | null }
    | { k: 'shplay'; cards: Card[]; src: ShSource }
    | { k: 'shthrow'; cards: Card[]; src?: ShSource }
    | { k: 'shbomb'; cards: Card[]; src: ShSource; out: boolean }
    /** cut: außer der Reihe, jemand anderes war dran (nicht zu verwechseln mit rules.sh.cut, der Regel „Bombe einwerfen“) */
    | { k: 'shburn'; four: boolean; cut: boolean; cnt: number }
    | { k: 'shpickup'; cnt: number }
    /** `src`: vom Nachziehstapel probiert („Vom Stapel probieren“), fehlt bei einer verdeckten Tischkarte */
    | { k: 'shblindfail'; card: Card; cnt: number; src?: 'deck' }
    /** „9 dreht die Richtung“: Ab jetzt geht es andersherum */
    | { k: 'shturn' }
    | { k: 'shdone'; place: number }
    | { k: 'shend'; hits?: Record<string, { q: number; name: string }> }
    | { k: 'shbet'; on: string; onName: string; q: number }
    | { k: 'rematch'; to: string | null; tn?: string; c: number }
    | { k: 'rematchend'; to: string; tn: string; res: 'won' | 'lost' | 'tie'; c: number }
    | { k: 'dkdeal'; trump: Card; att: string; def: string; prev?: boolean; rnd?: boolean }
    | { k: 'dkattack'; cards: Card[]; lead?: boolean }
    | { k: 'dkdefend'; a: Card; d: Card }
    /** show: weitergegeben durch Zeigen dieses Trumpfs, `cards` ist dann leer */
    | { k: 'dktransfer'; cards: Card[]; to: string; tn?: string; show?: Card }
    /** Kleinster Trumpf `give` gegen die offene Karte `got` unter dem Stapel */
    | { k: 'dksix'; give: Card; got: Card }
    | { k: 'dktake' }
    /** Schummeln: `p` beschuldigt `to`. `ok`: `c` war falsch und geht zurück, `back` ist die Karte, die sie schlug */
    | { k: 'dkcatch'; c: Card; to: string; tn?: string; ok: boolean; back?: Card }
    | { k: 'dkpass' }
    | { k: 'dkbito'; cnt: number }
    | { k: 'dkpickup'; cnt: number }
    | { k: 'dkout'; place: number }
    /** six (2.10): Durak mit Krawatte (1) oder Schulterklappen (2), nur mit 36 Karten, unbeantwortete Sechsen beim
     * letzten Aufnehmen */
    | { k: 'dkend'; hits?: Record<string, { q: number; name: string }>; six?: 1 | 2 }
    /** five (`cb.fifth`): Dieser Platz beginnt mit einer Karte mehr */
    | { k: 'cbdeal'; r: number; start: string; five?: string }
    | { k: 'cblook'; ids?: number[] }
    | { k: 'cbdraw'; from: 'deck' | 'pile'; c?: Card }
    /** at und oat (W119): welche Karte in der Reihe, ab 1. Ohne diese Angabe wüsste nur Bescheid, wer den Tisch sieht */
    | { k: 'cbswap'; out: Card[]; ok: boolean; slots: number; ids?: number[]; up?: boolean; pen?: boolean; at?: number }
    | { k: 'cbdiscard'; c: Card; power?: CbPower }
    | { k: 'cbpeek'; id?: number; at?: number }
    | { k: 'cbspy'; to: string; tn?: string; id?: number; at?: number }
    /** from und fn (`cb.among`): `id` und `at` gehören zur Reihe von `from` statt zu der von `p` */
    | {
        k: 'cbblind';
        to: string;
        tn?: string;
        id: number;
        oid: number;
        king?: boolean;
        at?: number;
        oat?: number;
        from?: string;
        fn?: string;
      }
    | { k: 'cbking'; to: string; tn?: string; id: number; oid: number; at?: number; oat?: number }
    | { k: 'cbskip' }
    | { k: 'cbcabo' }
    | { k: 'cbsnap'; c: Card; ok: boolean; id?: number; to?: string; tn?: string; give?: number }
    | { k: 'cbround'; scores: Record<string, number>; caller: string | null; ok: boolean | null; kami: string | null }
    | { k: 'cbreset' }
    | { k: 'cbend'; again?: boolean }
    /** Pasch: `p` würfelt, `d` sind alle fünf Würfel danach, `r` der Wurf im Zug (ab 1), `h` die gehaltenen Indizes */
    | { k: 'paroll'; d: number[]; r: number; h?: number[]; fl?: PaFling; s?: true; o?: true }
    /** Pasch mit Ansage: `p` sagt das Feld `f` an */
    | { k: 'pacall'; f: PaField }
    /** Pasch-Anwürfeln: `d` die Würfe dieser Runde je Platz-ID, `first` beginnt (fehlt bei Gleichstand, dann nochmal) */
    | { k: 'paopen'; d: Record<string, number[]>; first?: string }
    /** Pasch: `p` schüttelt den Becher, der Wurf folgt gleich (nur Klang und Bild, der Verlauf zeigt ihn nicht) */
    | { k: 'pashake' }
    /**
     * Pasch: `p` trägt `pts` Punkte bei `f` ein, `x`: Zusatzbonus eines weiteren Paschs (PA_EXTRA), `srv`: serviert,
     * in `pts` steckt PA_SERVED schon drin
     */
    | { k: 'pascore'; f: PaField; pts: number; x?: number; srv?: true }
    /** Pasch-Stechen bei Gleichstand vorn: `d` die fünf Würfel je Platz-ID dieser Runde (der Gastgeber würfelt), vor paend */
    | { k: 'pastich'; d: Record<string, number[]> }
    /** Pasch-Partieende wie cbend: `p` gewinnt (bei Gleichstand vorn nach dem Stechen), `again`: Krone verteidigt */
    | { k: 'paend'; again?: boolean }
    /** Schocken-Anwürfeln: `w` die Würfe je Platz-ID, `first` beginnt (fehlt bei Gleichstand, dann stechen die Gleichen) */
    | { k: 'scopen'; w: Record<string, number[]>; first?: string }
    /** Schocken: `p` wirft `c` Würfel, `r` der Wurf im Zug, `d` alle drei danach, `h` die festen. Verdeckt: `u` statt `d` */
    | { k: 'scthrow'; r: number; c: number; d?: number[]; u?: true; h?: number[]; fl?: PaFling }
    | { k: 'scshake' }
    /** Schocken: `p` dreht Sechsen zu `n` Einsen */
    | { k: 'scturn'; c: number }
    /** Schocken: `p` lässt nach Wurf `r` stehen, `max`: Das ist jetzt die Vorgabe für alle */
    | { k: 'scstand'; r: number; max?: true }
    | ({ k: 'sclift' } & ScLift)
    /** Schocken: `p` verliert Hälfte `half`, `z` hat darin keinen Deckel kassiert */
    | { k: 'schalf'; half: number; z: string[] }
    /** Schocken: Die nächste Hälfte beginnt, `ids` spielen sie, `p` wirft zuerst */
    | { k: 'scnew'; half: number; ids: string[] }
    /** Schocken-Partieende: `p` hat verloren, `w` gewinnt (fehlt bei geteiltem ersten Platz), `again`: Krone verteidigt */
    | { k: 'scend'; w?: string; again?: true }
    /** Rommé, alle in romme-typen.ts */
    | RoLog
    /** Mau-Mau, alle in maumau-typen.ts */
    | MmLog
    /** Gier, alle in gier-typen.ts */
    | GiLog
    /** Klingelstreich, alle in glocke-typen.ts */
    | GlLog
    /** Rausschmiss, alle in raus-typen.ts */
    | RaLog
    /** Bunt, alle in bunt-typen.ts */
    | BuLog
    // Nur der Host schreibt ihn direkt, es gibt keine Aktion dafür. Der Verlauf zeigt ihn nicht
    | { k: 'dev'; fx: DevFx; s?: string; to?: string }
  );

export type LogKind = LogEntry['k'];
/** Log-Eintrag vor dem Einfügen, die laufende Nummer vergibt `addLog`. */
export type LogInput = LogEntry extends infer E ? (E extends LogEntry ? Omit<E, 'n'> : never) : never;

export interface State {
  phase: Phase;
  game: GameKind;
  sh: ShState | null;
  host: string;
  rules: Rules;
  players: Player[];
  round: number;
  dealer: number;
  turn: number;
  deck: Card[];
  discard: Card[];
  hands: Record<string, Card[]>;
  middle: Card[];
  spare: Card[] | null;
  knocker: string | null;
  afterKnock: number;
  passes: number;
  turns: number;
  last: LastMove | null;
  result: Result | null;
  winner: string | null;
  log: LogEntry[];
  n: number;
  games: number;
  dk?: DkState | null;
  cb?: CbState | null;
  /** Pasch: alles offen, die Ansicht trägt es unverändert */
  pa?: PaState | null;
  sc?: ScState | null;
  /** Rommé: Hände, Stapel und der laufende Zug. In die Ansicht kommt davon nur `RoView` */
  ro?: RoState | null;
  /** Mau-Mau: Hände und Stapel. In die Ansicht kommt davon nur `MmView` */
  mm?: MmState | null;
  /** Gier: Der ganze Stand liegt offen, er geht unverändert in jede Ansicht */
  gi?: GiState | null;
  /** Klingelstreich: ebenso offen, verdeckte Karten sind nur gezählt */
  gl?: GlState | null;
  /** Rausschmiss: nichts ist geheim, der ganze Stand geht an alle */
  ra?: RaState | null;
  /** Bunt: Hände und Stapel. In die Ansicht kommt davon nur `BuView` */
  bu?: BuState | null;
  /** Krone und Verlierer-Titel je Spiel, sie bleiben, bis dort jemand Neues gewinnt (src/game/games.ts) */
  reigns?: Partial<Record<GameKind, Reign>>;
  /** Nach der Partie: Revanche anbieten */
  rematch?: RematchOffer | null;
  /** Läuft oder lief gerade ein Revanche-Duell */
  rematchDuel?: RematchDuel | null;
  /** Wer bei Schnautz zuletzt verloren hat und deshalb die nächste Runde anfängt. */
  loser?: string | null;
  /** Sperrliste nach dem Rauswerfen: Namen klein und Schlüssel (src/game/seats.ts). Nur beim Gastgeber, nie in der View */
  ban?: string[];
  /** 2.30: Nummer der Partie (`evening.starts`), deren Einsätze geprüft sind (src/net/unpaid.ts). Nie in der View */
  paid?: number;
  /** W27: Zähler für `Player.since`, zählt bei jedem neuen Menschen oder jeder KI am Tisch weiter */
  seq?: number;
  /** W28: Stimmen in der Lobby je Platz-ID, welches Spiel als Nächstes. Fehlt ohne Stimmen, leert sich beim Start */
  votes?: Record<string, GameKind>;
  /** W33: Bilanz des Abends (src/game/evening.ts), fehlt nur in alten Ständen */
  evening?: Evening;
  /** W97: Wertung der zuletzt beendeten Partie, in der Ansicht nur für Leute, die in ihr saßen */
  prev?: LastGame;
  /** W123: Momente der laufenden Partie, nur beim Gastgeber */
  mo?: Momente;
  /**
   * Nummer der letzten Partie um Coins (`evening.starts`), die mit nur einem Menschen begann (goStake). Dort setzt
   * niemand, auch nicht, wer später dazukommt (R1: Der Tisch bleibt dafür offen, `freeGame`). Kämen die Coins allein in den Topf und ginge die Person mittendrin, gäbe
   * der Server sie erst nach einem Tag zurück
   */
  solo?: number;
}

/** Shithead-Spieler aus Sicht eines Mitspielers: fremde Hand und verdeckte Karten nur als Anzahl. */
export interface ShPlayerView {
  hand: Card[] | number;
  up: Card[];
  down: Card[] | number;
}

export interface ShView extends Omit<ShState, 'deck' | 'burned' | 'P'> {
  deck: number;
  burned: number;
  P: Record<string, ShPlayerView>;
}

export interface View extends Omit<
  State,
  'deck' | 'discard' | 'spare' | 'hands' | 'sh' | 'dk' | 'cb' | 'ro' | 'mm' | 'bu' | 'ban'
> {
  deck: number;
  discard: number;
  spare: number;
  hands: Record<string, Card[] | number>;
  sh: ShView | null;
  dk?: DkView | null;
  cb?: CbView | null;
  ro?: RoView | null;
  mm?: MmView | null;
  bu?: BuView | null;
  me: string;
  /** Zeitlimit: wer gerade die Uhr hat, Restzeit und volle Zeit in ms (beim Host auch das Ende als `at`) */
  clock?: { ids: string[]; left: number; total: number; at?: number } | null;
  /** Schnautz: Millisekunden, bis der Host die nächste Runde von selbst startet, in der Lobby bis zum Start (W16) */
  next?: number | null;
  /**
   * W100: Uhr am Tisch mit Einsatz: auf wen gewartet wird und wie lange noch, für diesen Platz (src/net/call.ts).
   * Leeres `wait`: Alle sind bereit, gleich geht es los
   */
  call?: { ms: number; wait: string[] };
  /** 2.30: Um Coins wartet der Tisch auf den Server, vorher läuft keine Uhr. `long`: schon über 90 Sekunden */
  hold?: 'wait' | 'long';
  /** So viele haben in dieser Partie gesetzt (`stakersOf`), nur zur Anzeige. Fehlt, bis der Server alle bestätigt hat */
  stakers?: number;
  /** Spielshow: Millisekunden, bis sie von selbst weitergeht (src/net/show.ts), fehlt ohne laufende Frist */
  show?: number;
  /**
   * W36: Beginn, Partien und Starts des Abends (`evening.since`, `.games`, `.starts`) in jeder Ansicht, auch ohne
   * `evening`. Die vierte Zahl gibt es nur in einer Spielshow
   */
  eve?: [since: number, games: number, starts?: number, show?: number];
}

/** Alles, was sowohl im vollen Zustand als auch in einer Ansicht vorkommt. */
export type Table = State | View;

export type Action =
  | { type: 'chat'; text: string; bot?: boolean; phrase?: string; line?: string }
  | { type: 'emote'; e: string; bot?: boolean }
  /** Gegenstand auf jemanden werfen, reine Stichelei ohne Einfluss aufs Spiel */
  | { type: 'toss'; item: TossItem; to: string; bot?: boolean }
  /** Klang vom Soundboard für alle am Tisch. `quiet` setzt nur der Host, wenn am Tisch gerade zu viel los ist */
  | { type: 'sound'; s: string; bot?: boolean; quiet?: boolean }
  | {
      type: 'rules';
      rules: Partial<Omit<Rules, 'sh' | 'dk' | 'cb' | 'pa' | 'sc' | 'ro' | 'mm' | 'gi' | 'gl' | 'ra' | 'bu'>> & {
        sh?: Partial<ShRules>;
        dk?: Partial<DkRules>;
        cb?: Partial<CbRules>;
        pa?: Partial<PaRules>;
        sc?: Partial<ScRules>;
        ro?: Partial<RoRules>;
        mm?: Partial<MmRules>;
        gi?: Partial<GiRules>;
        gl?: Partial<GlRules>;
        ra?: Partial<RaRules>;
        bu?: Partial<BuRules>;
      };
    }
  | { type: 'game'; game: GameKind }
  | { type: 'start' }
  /** AFK (2.9): „Ich bin wieder da“, die KI gibt den Platz zurück */
  | { type: 'here' }
  | { type: 'addbot' }
  | { type: 'rmbot'; id: string }
  /** Gastgeber wirft einen Menschen aus der Lobby, Name und Schlüssel bleiben an diesem Tisch gesperrt */
  | { type: 'kick'; id: string }
  /** W27: Gastgeber gibt den Tisch an einen Menschen weiter, der online am Tisch sitzt */
  | { type: 'host'; id: string }
  /** W28: Stimme für das nächste Spiel in der Lobby, `null` nimmt sie zurück. Wählen tut weiter der Gastgeber */
  | { type: 'vote'; game: GameKind | null }
  /** W40: Herz des Abends an eine Zeile des Abends (Mensch, nicht man selbst), `null` nimmt es zurück */
  | { type: 'heart'; to: string | null }
  /** Spielshow: mit 3, 5 oder 7 Spielen beginnen, 0 heißt „Ohne Ende“, `off` nimmt Spiele vom Rad. showset ändert die laufende */
  | { type: 'show'; of: number; off?: GameKind[] }
  | { type: 'showset'; of?: number; off?: GameKind[] }
  | { type: 'spin' }
  | { type: 'finale' }
  /** W37: Konto-Kennung des eigenen Platzes (UUID), `null` nimmt sie zurück */
  | { type: 'acc'; id: string | null }
  /** W38: eigene Kosmetik mit vollen Kennungen (`design.sticker`), `vis` macht sie für alle sichtbar */
  | { type: 'cosm'; c: CosmIn; vis: boolean }
  | { type: 'tolobby' }
  /** Nach der Partie: Revanche fordern, zählt auch als bereit */
  | { type: 'rematch'; bot?: boolean }
  /** Host: laufende Partie beenden und sofort eine neue starten (etwa wenn nur noch KIs spielen) */
  | { type: 'restart' }
  | { type: 'skip' }
  | { type: 'force' }
  /** `off` (W100): Bereit zurücknehmen, nur um Coins und zwischen zwei Partien (die Coins reichen nicht mehr) */
  | { type: 'ready'; off?: true }
  | { type: 'keep' }
  | { type: 'take' }
  | { type: 'swap'; h: number; m: number }
  | { type: 'swapAll' }
  | { type: 'pass' }
  | { type: 'knock' }
  | { type: 'shswap'; h: number; u: number }
  | { type: 'shready' }
  | { type: 'shplay'; from: 'hand' | 'up'; idx: number[] }
  | { type: 'shpickup' }
  | { type: 'shblind'; i: number }
  /** „Vom Stapel probieren“: oberste Karte vom Nachziehstapel blind spielen */
  | { type: 'shtry' }
  | { type: 'shthrow' }
  | { type: 'shbomb' }
  | { type: 'shunlock'; id: number }
  /** Wer fertig ist, tippt, wer Shithead oder Durak wird */
  | { type: 'shbet'; on: string }
  /**
   * Durak: angreifen oder passende Karten nachlegen. Die Oberfläche schickt die gemeinten Karten mit,
   * dann zählen sie statt der Indizes, falls sich die Hand inzwischen verschoben hat.
   */
  | { type: 'dkattack'; idx: number[]; cards?: Card[]; f?: true }
  /** Durak: Angriffskarte `a` mit der Handkarte `i` schlagen, mit Karten wie oben */
  | { type: 'dkdefend'; a: number; i: number; ac?: Card; c?: Card; f?: true }
  /** Schummeln: `f` legt absichtlich Unpassendes, `dkcatch` beschuldigt, `dkunlock` schließt das Hinsehen (Gastgeber) */
  | { type: 'dkcatch'; c: Card }
  | { type: 'dkunlock'; id: number }
  | { type: 'dktake' }
  /** Durak: nichts mehr nachlegen */
  | { type: 'dkpass' }
  /** Durak mit Weiterschieben: gleiche Werte dazulegen und an den Nächsten geben */
  | { type: 'dktransfer'; idx: number[]; cards?: Card[] }
  /** Durak: den Trumpf vom Wert des Angriffs zeigen und weitergeben, die Karte bleibt */
  | { type: 'dkshow' }
  /** Durak: kleinster Trumpf gegen die offene Karte unter dem Stapel, jederzeit */
  | { type: 'dksix' }
  /** Cabo: zu Beginn zwei eigene Plätze ansehen */
  | { type: 'cblook'; ids: number[] }
  | { type: 'cbdraw'; from: 'deck' }
  /**
   * Von der Ablage nehmen. Mit `into` (ziehen.md 6.2, Ablage auf eigene Karte gezogen) tauscht der Gastgeber im selben
   * Aufruf gegen diese eigenen Plätze, Regeln und Logeinträge wie cbdraw plus cbswap. Ungültige Plätze: nichts passiert.
   * Vom Stapel gibt es das nicht, man tauschte sonst eine Karte ein, die man nie gesehen hat.
   */
  | { type: 'cbdraw'; from: 'pile'; into?: number[] }
  | { type: 'cbcabo' }
  /** Gezogene Karte gegen einen oder mehrere eigene Plätze tauschen (mehrere nur mit gleichem Wert) */
  | { type: 'cbswap'; ids: number[] }
  | { type: 'cbdiscard' }
  /** Fähigkeit: eigene Karte ansehen, fremde ansehen, blind tauschen oder verzichten */
  | { type: 'cbpeek'; id: number }
  | { type: 'cbspy'; to: string; id: number }
  /** Mit `from` (Zusatzregel `cb.among`) gehört `id` jemand anderem als mir und als `to` */
  | { type: 'cbblind'; id: number; to: string; oid: number; from?: string }
  | { type: 'cbskip' }
  /** Schwarzer König (Hausregel): eine eigene und eine fremde Karte ansehen */
  | { type: 'cbking'; id: number; to: string; oid: number }
  /** Nach `cbking`: die beiden angesehenen Karten tauschen, behalten ist `cbskip` */
  | { type: 'cbtrade' }
  /**
   * Schnappen: eigene Karte außer der Reihe auf eine gleiche oben auf der Ablage werfen. `top` ist die Oberkarte, die
   * man gesehen hat (ziehen.md 6.1). Liegt inzwischen eine andere oben, lehnt der Gastgeber mit `cb.snapLate` ab, ohne
   * Strafkarte. Ohne `top` gilt die Regel von vorher. Mit `to` (Hausregel „fremde Karten schnappen“) ist `id` ein Platz
   * von `to`, passt sie, bekommt `to` dafür den eigenen Platz `give` (Pflicht, solange man noch Karten hat).
   */
  | { type: 'cbsnap'; id: number; top?: Card; to?: string; give?: number }
  /**
   * Pasch: alle nicht gehaltenen Würfel werfen. Mit `keep` (Indizes 0 bis 4, für die KI) hält der Gastgeber vorher
   * genau diese Würfel, im ersten Wurf eines Zugs gilt `keep` nicht
   */
  | { type: 'paroll'; keep?: number[]; fl?: PaFling }
  /** Pasch: Becher schütteln (Geste), alle am Tisch hören es. Einmal je Wurf, danach ohne Wirkung */
  | { type: 'pashake' }
  /** Pasch mit Ansage: Feld ansagen, nach dem ersten Wurf, bevor weitergewürfelt wird */
  | { type: 'pacall'; f: PaField }
  /** Pasch: Würfel `i` halten oder wieder freigeben (umschalten), erst nach dem ersten Wurf */
  | { type: 'pahold'; i: number }
  /** Pasch: Feld eintragen, das beendet den Zug */
  | { type: 'pascore'; f: PaField }
  /** Schocken: werfen. Mit `keep` (Indizes 0 bis 2) legt der Gastgeber vorher genau diese Würfel raus */
  | { type: 'scthrow'; keep?: number[]; fl?: PaFling }
  | { type: 'scshake' }
  /** Schocken: Würfel `i` rauslegen oder zurücknehmen */
  | { type: 'schold'; i: number }
  | { type: 'scstand' }
  | { type: 'scturn' }
  | RoAction
  | MmAction
  | GiAction
  | GlAction
  | RaAction
  | BuAction;

export type ActionType = Action['type'];

/** Ergebnis einer Aktion: `null` bei Erfolg, sonst der Grund als Code (src/game/reject.ts), nie ein Text. */
export type ActResult = Reject | null;
