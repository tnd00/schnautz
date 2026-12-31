import type { GameKind, PaField, Rank, Rules, Suit, TossItem } from './types';

export const SUITS: readonly Suit[] = ['C', 'S', 'H', 'D'];
export const SUIT_SYM: Record<Suit, string> = { C: '♣', S: '♠', H: '♥', D: '♦' };

/** Schnautz spielt mit 32 Karten. */
export const RANKS: readonly Rank[] = ['7', '8', '9', '10', 'B', 'D', 'K', 'A'];
export const RANK_VAL: Readonly<Record<Rank, number>> = { 7: 7, 8: 8, 9: 9, 10: 10, B: 10, D: 10, K: 10, A: 11 };

export const DEFAULT_RULES: Readonly<Rules> = {
  seats: 4,
  // Beim Start freie Plätze mit KI füllen. Die Spiellogik bleibt bei false (Unit-Tests, Sim), neue Tische schalten es
  // in hostNew (src/net/host.ts) ein
  fill: false,
  open: false,
  turnSecs: 20,
  lives: 3,
  feuer: true,
  dealerChoice: true,
  knockFirst: false,
  knockDouble: false,
  oneSwim: false,
  low21: false,
  noPass: false,
  sh: {
    two: true,
    three: true,
    seven: true,
    ten: true,
    eight: true,
    four: false,
    cut: true,
    deck5: false,
    slow: false,
    nine: false,
    luck: false,
  },
  dk: { transfer: false, deck: 0, near: false, five: false, show: false, six: false, cheat: false },
  cb: {
    target: 100,
    snap: false,
    open: true,
    minus: false,
    king: false,
    steal: false,
    guard: false,
    kami: true,
    slow: false,
    rounds: false,
    among: false,
    fifth: false,
  },
  pa: {
    more: true,
    short: false,
    force: false,
    call: false,
    order: false,
    hundred: false,
    drop: true,
    save: false,
    served: false,
    low: false,
  },
  sc: { halves: 0, jule: true, doof: false, ones: false, nine: false, three: false, hand: false },
  ro: { rounds: 1, first40: false, klopfen: false, late: false, around: false, pure: false },
  mm: { rounds: 3, stack: true, jack: false, ace: false, nine: false, eight: false, noplay: false, noend: false },
  gi: { goal: 200, plain: false, reihum: false },
  gl: { hauls: 10 },
  ra: { figs: 3, zwang: false, haus: false, tor: false, sechs: false },
  bu: { rounds: 1, stack: true, swap: false, draw: false, catch: true, wild: false },
};

export const EMOTES: readonly string[] = ['😂', '🫵', '🤡', '💩', '🔥', '😭', '👏', '🙈', '🤝', '🙏'];
/** Kosmetik (W38): Standard plus Freischaltbares in der Reihenfolge des Katalogs. Im Menü nur Eigenes, sehen alle */
export const EMOTES_ALL: readonly string[] = [
  ...EMOTES,
  '🥳',
  '😎',
  '🫠',
  '🤯',
  '🦄',
  'feuerwerk',
  '😱',
  '👻',
  '🍿',
  '😈',
  '🐐',
  '🫢',
  'asse',
  'joker',
];

/** Wurfgeschosse: Zeichen und wie lange sie am Ziel kleben */
export const TOSS_ITEMS: readonly TossItem[] = ['tomato', 'egg', 'poo', 'crown', 'heart', 'bunny'];
export const TOSS_ALL: readonly TossItem[] = [
  ...TOSS_ITEMS,
  'gummihuhn',
  'konfetti',
  'wasserbombe',
  'torte',
  'schneeball',
  'pokal',
  'melone',
  'sternschnuppe',
  'kuerbis',
  'bombe',
  'eselsmuetze',
  'becher',
  'wolle',
  'koffer',
];
/** Kosmetik fliegt als Bild (src/ui/toss.ts), das Zeichen steht nur noch in Textzeilen (Dev-Menü) */
export const TOSS_ICON: Readonly<Record<TossItem, string>> = {
  tomato: '🍅',
  egg: '🥚',
  poo: '💩',
  crown: '👑',
  heart: '❤️',
  bunny: '🐰',
  gummihuhn: '🐔',
  konfetti: '🎊',
  wasserbombe: '💧',
  torte: '🥧',
  schneeball: '❄️',
  pokal: '🏆',
  melone: '🍉',
  sternschnuppe: '🌠',
  kuerbis: '🎃',
  bombe: '💣',
  eselsmuetze: '🫏',
  becher: '🥤',
  wolle: '🧶',
  koffer: '🧳',
};
/** Soundboard in fester Reihenfolge */
export const SOUNDS: readonly string[] = ['horn', 'roll', 'ooh', 'clap', 'sad', 'crick'];
export const SOUNDS_ALL: readonly string[] = [
  ...SOUNDS,
  'tusch',
  'kuhglocke',
  'trommelwirbel',
  'trompete',
  'buh',
  'chor',
  'gong',
];
/** Am ganzen Tisch höchstens so viele hörbare Klänge in diesem Fenster, darüber fliegt nur das Symbol */
export const SOUND_TABLE_MAX = 4;
export const SOUND_TABLE_WINDOW_MS = 6000;
/** So lange steht die große Ansage einer Revanche-Forderung */
export const REMATCH_ANN_MS = 2400;
/**
 * Reaktionen, Würfe und Klänge: drei gehen schnell hintereinander, danach sperrt der Knopf. Die Pause beginnt
 * erst nach der vorigen neu und wächst bei weiterem Spammen bis höchstens 5 Sekunden. Nach 6 Sekunden Ruhe
 * gehen wieder drei auf einmal.
 */
export const BURST = 3;
export const BURST_MAX_MS = 5000;
export const BURST_CALM_MS = 6000;
/** Erste Pause nach drei schnellen, je Art */
export const EMOTE_GAP_MS = 800;
export const TOSS_GAP_MS = 2000;
export const SOUND_GAP_MS = 3000;
/** Beim Host höchstens drei pro Platz in diesem Fenster, etwas großzügiger als die Oberfläche, damit nichts verfällt */
export const EMOTE_HOST_WINDOW_MS = 550;
export const TOSS_HOST_WINDOW_MS = 1400;
export const SOUND_HOST_WINDOW_MS = 2100;
/** So lange wartet die Person am Zug bei einem neuen Stapel, damit alle ihre 4er reinwerfen können. */
export const SH_WIN_MS = 2000;
/** Dasselbe mit „Mehr Zeit“ (`sh.slow`) */
export const SH_WIN_SLOW_MS = 5000;
/** Klingelstreich: Nach so vielen gewonnenen Haufen ist Schluss. Fünf nie um Coins und nie als Vorgabe (sanitizeRules) */
export const GL_HAULS: readonly number[] = [5, 10, 15];
/** Rausschmiss: Figuren je Person, zur Wahl. Mit 2 geht es nie um Coins */
export const RA_FIGS: readonly number[] = [2, 3, 4];
/** Gierschlund: Wahl der Punkte zum Sieg. 100 nie um Coins und nie als Vorgabe (sanitizeRules) */
export const GI_GOALS: readonly number[] = [100, 200, 300];
/** Gier: so viel sind sieben verschiedene Zahlen extra wert, und nach so vielen Runden ist Schluss, auch ohne Ziel */
export const GI_ALL_PTS = 15;
export const GI_BRAKE = 25;
/**
 * Gier, Zwischenbilder (ms): So lange liegt die entscheidende Karte noch ohne Folge da (alle Ausgänge gleich lang), so
 * lange ist die Reihe leer, bevor neue Karten kommen, und so lange liegt eine Sonderkarte ohne Wahl in der Mitte
 */
export const GI_SHOW = { hold: 1100, gone: 450, card: 800 } as const;
/** Rausschmiss, Regel 15: Nach so vielen Runden wird gezählt */
export const RA_BRAKE = 200;
/** Rausschmiss: ein Wurf, je Feld beim Laufen, ein Rauswurf, Luft zwischen zwei Würfen beim Anwürfeln (raShowMs) */
export const RA_SHOW = { roll: 1100, step: 150, kick: 900, open: 700 } as const;
/** Länger zeigt niemand etwas nach (Grenze eines Kinos, v1.md). Kommt mehr auf einmal, etwa nach einem Funkloch, steht der Stand gleich da */
export const RA_MAX_MS = 12_000;
/** Durak mit „Schummeln“: so lange liegt ein fertiger Angriff noch zum Hinsehen, immer, sonst verriete es den Betrug */
export const DK_LOOK_MS = 2500;
export const shWinMs = (r: Pick<Rules, 'sh'>): number => (r.sh?.slow ? SH_WIN_SLOW_MS : SH_WIN_MS);
/** Höchstzahl am Tisch je Spiel. */
/** Alle vier Spiele gehen mit 2 bis 8 Leuten (Shithead bis 2.5 mit bis zu 10) */
/** W51: So lange wartet ein Anklopfen mitten in der Partie auf Ja oder Nein des Gastgebers */
export const KNOCK_MS = 30_000;
export const MAX_SEATS: Readonly<Record<GameKind, number>> = {
  schnautz: 8,
  shithead: 8,
  durak: 8,
  cabo: 8,
  pasch: 8,
  schocken: 8,
  romme: 6,
  maumau: 8,
  gier: 8,
  glocke: 8,
  raus: 8,
  bunt: 8,
};
/** Cabo: vier Karten je Person, ab so vielen Leuten zwei Decks, wählbare Zielpunkte */
export const CB_HAND = 4;
export const CB_TWO_DECKS = 7;
/** Zusatzregel „Vier Runden“ (2.33) */
export const CB_ROUNDS = 4;
export const CB_TARGETS: readonly number[] = [50, 100];
/** Cabo: falsches Cabo kostet so viel, Kamikaze gibt allen anderen so viel, genau so viele Punkte fallen einmal zurück */
export const CB_PENALTY = 10;
export const CB_KAMI = 50;
export const CB_RESET_AT = 100;
export const CB_RESET_TO = 50;
/** So lange sieht man eine Karte, die man sich angesehen hat */
export const CB_REVEAL_MS = 3500;
/** Merkpause (2.10): Nach dem eigenen Ansehen oder Spionieren eines Menschen warten KI und Uhr so lange */
export const CB_MEMO_MS = 2000;
/** Durak: so viele Karten auf der Hand, höchstens so viele Angriffskarten, ab so vielen Leuten das volle Deck */
export const DK_HAND = 6;
export const DK_MAX_ATTACK = 6;
export const DK_FULL_DECK = 7;
/** Durak mit 36 Karten spielt von der 6 aufwärts */
export const DK_RANKS: readonly Rank[] = ['6', '7', '8', '9', '10', 'B', 'D', 'K', 'A'];
/** Zusatzregeln (2.33): wählbare Kartenzahl (0 automatisch) und Grenze bis zum ersten abgewehrten Angriff */
export const DK_DECKS: readonly number[] = [0, 24, 36, 52];
export const DK_FIRST_MAX = 5;
/** Ab so vielen Leuten spielt Shithead immer mit zwei Decks, eins weniger auf Wunsch. */
export const SH_TWO_DECKS = 6;
/** Wählbare Zeiten pro Zug in Sekunden, 0 heißt aus. */
export const TURN_SECS: readonly number[] = [0, 10, 15, 20, 30, 45, 60, 90];
/** W61: Standardzeit pro Zug je Spiel. Pasch hat 30 s (pro Wurf), Rommé 45 s, Gier und Klingelstreich 15 s, alle anderen DEFAULT_RULES.turnSecs */
export const turnDefault = (g: GameKind): number =>
  g === 'pasch' ? 30 : g === 'romme' ? 45 : g === 'gier' || g === 'glocke' ? 15 : DEFAULT_RULES.turnSecs;
/** W62: An offenen Tischen gibt es nur diese drei Zeiten, ohne Zeitlimit geht dort nicht (konto.regeln_ok des Servers) */
export const openTurnSecs = (g: GameKind): readonly number[] =>
  g === 'pasch' ? [20, 30, 45] : g === 'romme' ? [30, 45, 60] : [15, 20, 30];
/** W62: höchstens so viele Sonderregeln an offenen Tischen, nur wenn der Gastgeber Premium (`cosm.vis`) hat */
export const OPEN_RULES_MAX = 3;
/** An offenen Tischen sitzen höchstens so viele, in der Party gilt MAX_SEATS (Entscheidung des Users, 26.12.2026) */
export const OPEN_SEATS_MAX = 6;
/** Dieselbe Zahl je Spiel, bei Bunt eins weniger (Vorgabe für Coins, 29.12.2026) */
export const openSeats = (g: GameKind): number => (g === 'bunt' ? 5 : OPEN_SEATS_MAX);
/** W37: Grundeinsätze an offenen Tischen, 100 mal 1 bis 32 (docs/konzept-geld.md der App) */
export const STAKES: readonly number[] = [100, 200, 400, 800, 1600, 3200];

/** Mit weniger als zwei geht keine Partie. */
export const MIN_SEATS = 2;
export const LOG_LIMIT = 150;

/** Shithead spielt mit 52 Karten, das Ass ist am höchsten. */
export const SH_RANKS: readonly Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K', 'A'];
export const SH_ORD: Readonly<Record<Rank, number>> = {
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
  8: 8,
  9: 9,
  10: 10,
  B: 11,
  D: 12,
  K: 13,
  A: 14,
};
/** Pasch: fünf Würfel, bis zu drei Würfe pro Zug */
export const PA_DICE = 5;
export const PA_ROLLS = 3;
/** Pasch: Felder in Blockreihenfolge. Oben zählt `n<k>` die Augen k. Die kurze Partie spielt nur PA_SHORT */
export const PA_UPPER: readonly PaField[] = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'];
export const PA_LOWER: readonly PaField[] = ['k3', 'k4', 'full', 'small', 'large', 'pasch', 'chance'];
// Ausgeschrieben statt gespreizt, damit das Einstiegsstück sie beim Tree-Shaking verliert
export const PA_FIELDS: readonly PaField[] = [
  'n1',
  'n2',
  'n3',
  'n4',
  'n5',
  'n6',
  'k3',
  'k4',
  'full',
  'small',
  'large',
  'pasch',
  'chance',
];
export const PA_SHORT: readonly PaField[] = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'chance'];
/** Pasch: Bonus oben ab so vielen Punkten, feste Punkte unten, Zusatzbonus je weiterem Pasch */
export const PA_BONUS_AT = 63;
export const PA_BONUS = 35;
export const PA_FIXED: Readonly<Partial<Record<PaField, number>>> = { full: 25, small: 30, large: 40, pasch: 50 };
export const PA_EXTRA = 50;
/** Weitere Pasche mit der Hausregel „Weitere Pasche 100“ (Yahtzee) */
export const PA_EXTRA_BIG = 100;
/** Zusatzregel „Serviert“ (2.33): so viel mehr gibt eine Kombination im ersten Wurf */
export const PA_SERVED = 5;
/** Schocken: Würfel, Würfe je Zug, Deckel im Spiel, ab so vielen Leuten im Standard nur eine Hälfte */
export const SC_DICE = 3;
export const SC_ROLLS = 3;
export const SC_CAPS = 13;
export const SC_AUTO_ONE = 7;
/** Schocken: Wahl der Hälften */
export const SC_HALVES: readonly number[] = [0, 1, 2];
/**
 * Schocken, Lüften (ms): Vorlauf, in dem der letzte Becher runtergeht, jeder Becher einzeln, Blick auf alle Würfe, dann
 * wandern die Deckel. Beim Vorspulen dauert alles zusammen `fast`
 */
export const SC_SHOW = { lead: 900, cup: 700, look: 1000, caps: 2200, fast: 2000 } as const;
/** Rommé: Wahl der Runden */
export const RO_ROUNDS: readonly number[] = [1, 3, 5];
/** Mau-Mau: Wahl der Runden. Fünf nie um Coins und nie als Vorgabe, der Server sieht nur Abweichungen (sanitizeRules) */
export const MM_ROUNDS: readonly number[] = [1, 3, 5];
/** Mau-Mau: fünf Handkarten, ab so vielen Leuten zwei Blätter */
export const MM_HAND = 5;
export const MM_TWO_DECKS = 5;
/** Mau-Mau: so lange nach der vorletzten Karte darf man noch „Mau“ rufen, sonst kostet es so viele Karten */
export const MM_MAU_MS = 4000;
export const MM_FORGOT = 2;
/** Mau-Mau, Notbremse: nach so vielen Zügen je Person wird gezählt, mit einem Blatt (bis vier) und zu zweit später */
export const MM_BRAKE = 30;
export const MM_BRAKE_FEW = 45;
export const MM_BRAKE_TWO = 60;
/** Mau-Mau: so viele Sekunden mehr fürs Aussuchen der Farbe */
export const MM_WISH_SECS = 10;
/** Bunt: Wahl der Runden, um Coins nur eine (sanitizeRules) */
export const BU_ROUNDS: readonly number[] = [1, 3];
export const BU_HAND = 7;
/** Bunt: so lange nach der vorletzten Karte darf man noch rufen, sonst kostet es so viele Karten */
export const BU_RUF_MS = 4000;
export const BU_FORGOT = 2;
/**
 * „Erwischen“: So lange hat man zum Rufen, bevor jemand tippen darf. Um Coins BU_RUF_MS, sonst wäre eine umgebaute App
 * immer schneller (server). Danach mindestens BU_CATCH_MS und bis die nächste Person fertig ist (a0, 31.12.2026)
 */
export const BU_QUICK_MS = 1000;
export const BU_CATCH_MS = 3000;
/** Bunt, Notbremse: Züge je Platz nach Zahl der Leute, ab fünf gilt der letzte Wert. Gezählt werden alle zusammen */
const BU_BRAKE: readonly number[] = [0, 0, 100, 55, 40, 35];
/**
 * „Wild“ um Coins (User, 30.12.2026): Nur hier geht es an und aus. An seit 109 in cards ist (31.12.2026). Zum Abschalten
 * zuerst hier aus, erst danach nimmt server 109 zurück, sonst fallen laufende Tische aus der Liste
 */
export const BU_WILD_COINS: boolean = true;
/** Mit „Ziehen, bis es passt“ dauern Runden länger, dort sind es doppelt so viele (a0, 29.12.2026) */
export const buTurns = (people: number, draw: boolean): number =>
  BU_BRAKE[Math.min(people, BU_BRAKE.length - 1)] * (draw ? 2 : 1);
/** Bunt: so viele Sekunden mehr, um die Farbe oder die Person zum Tauschen auszusuchen */
export const BU_PICK_SECS = 10;
/** Bunt: genau die 232 Karten von „Wild“ aus bunt-karten.ts (lädt nach), der Gast prüft damit jede Ansicht */
export const BU_CARD = /^u(?:[1-4](?:0:[01]|[1-9srpa]:[0-3])|w4?:[0-7])$/;
/** Schnautz und Cabo: so lange wartet die nächste Runde, wenn nicht alle bereit sind */
export const AUTO_NEXT_MS = 10_000;
/** Gier hat viele kurze Runden, dort geht es schneller weiter */
export const autoNextMs = (g: GameKind): number => (g === 'gier' ? 5000 : AUTO_NEXT_MS);

export const SUIT_ORD: Readonly<Record<Suit, number>> = { C: 0, S: 1, H: 2, D: 3 };

export function cloneRules(r: Readonly<Rules> = DEFAULT_RULES): Rules {
  return {
    ...r,
    sh: { ...r.sh },
    dk: { ...(r.dk ?? DEFAULT_RULES.dk) },
    cb: { ...(r.cb ?? DEFAULT_RULES.cb) },
    pa: { ...(r.pa ?? DEFAULT_RULES.pa) },
    sc: { ...(r.sc ?? DEFAULT_RULES.sc) },
    ro: { ...(r.ro ?? DEFAULT_RULES.ro) },
    mm: { ...(r.mm ?? DEFAULT_RULES.mm) },
    gi: { ...(r.gi ?? DEFAULT_RULES.gi) },
    gl: { ...(r.gl ?? DEFAULT_RULES.gl) },
    ra: { ...(r.ra ?? DEFAULT_RULES.ra) },
    bu: { ...(r.bu ?? DEFAULT_RULES.bu) },
  };
}

/** So lang darf eine Chatnachricht am Tisch werden */
export const CHAT_MAX = 240;
/** W28: Und so lang in der Lobby */
export const LOBBY_CHAT_MAX = 120;

/** Größter Zähler aus dem Netz: Bei 1e308 ändert + 1 nichts mehr, und die Nummer der Partie ist beim Server ein integer */
export const COUNT_MAX = 2e9;
