// Englischer Zwilling: maumau-say.en.ts
/*
 * Mau-Mau: Texte am Tisch (Knöpfe, Zeilen, Ergebnisblatt, Vorlesesätze). Lädt mit dem Stück src/ui/maumau nach. Wortlaut
 * aus docs/spiele/mau-mau-texte.md im Repo der App. Namen kommen schon maskiert aus der Oberfläche.
 */
import { LOSER_NAME } from '../../game/games';

const pts = (n: number): string => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;
/** Im Ergebnis: sagt, dass viele schlecht sind */
const bad = (n: number): string => `${n} ${n === 1 ? 'Strafpunkt' : 'Strafpunkte'}`;
const cards = (n: number): string => `${n} ${n === 1 ? 'Karte' : 'Karten'}`;

export const MM_UI = {
  play: 'Legen',
  draw: 'Ziehen',
  /** Ziehpflicht, lang und für schmale Knöpfe */
  drawN: (n: number): string => `${cards(n)} ziehen`,
  drawShort: (n: number): string => `${n} ziehen`,
  keep: 'Behalten',
  sit: 'Aussetzen',
  mau: 'Mau!',
  pick: 'Welche Farbe?',
  /** Unter der Farbe am Knopf und als Vorlesesatz */
  suitHave: (n: number): string => (n ? cards(n) : 'keine'),
  suitSay: (suit: string, n: number): string => `${suit}, ${n} auf der Hand`,
  wished: (suit: string): string => `${suit} gewünscht`,
  out: 'Du spielst diese Partie nicht mit.',
  notIn: 'spielt nicht mit',
  ai: 'KI',
  /** Etiketten am Platz */
  tag: { mau: 'Mau!', forgot: 'Mau verpennt', sits: 'setzt aus', out: 'Mau-Mau!' },
  points: pts,
  cards,
  /** Eine Zeile am Platz: „7 Karten, 45 Punkte“ */
  brief: (n: number, sum: number | null): string => (sum === null ? cards(n) : `${cards(n)}, ${pts(sum)}`),
  /** Kopf der Mitte, nur bei mehreren Runden */
  round: (r: number, of: number): string => `Runde ${r} von ${of}`,
  hand: (n: number): string => `Deine Hand, ${cards(n)}`,
  handOf: (n: number): string => `Hand, ${cards(n)}`,
  rest: (list: string): string => `Übrige Karten, ${list}`,
  deck: (n: number): string => (n ? `Stapel, ${cards(n)}` : 'Stapel leer'),
  /** Ziehpflicht, auf dem Stapel und im Satz dazu */
  more: (n: number): string => `+${n}`,
  moreSay: (n: number): string => `${cards(n)} zu ziehen`,
  pile: (top: string): string => `Ablage, oben ${top}`,
  picking: 'die Farbe fehlt noch',
  way: (back: boolean): string => (back ? 'es geht andersherum' : 'es geht reihum'),
};

/** Zeilen am eigenen Platz und für den Vorleser */
export const MM_LINE = {
  /** Zählt vor der Notbremse mit */
  last: (n: number): string => `Noch ${n} ${n === 1 ? 'Zug' : 'Züge'}, dann wird gezählt.`,
  match: (suit: string, rank: string): string => `${suit} oder ${rank}, sonst zieh eine Karte.`,
  /** Ein Bube liegt ohne Wunsch, auf den darf keiner */
  suit: (suit: string): string => `${suit}, sonst zieh eine Karte.`,
  wish: (suit: string): string => `${suit} ist gewünscht. Leg ${suit} oder zieh.`,
  /** Die Farbe steht schon am Schild und darunter */
  wishJack: 'Ein Bube geht auch.',
  seven: (n: number): string => `Leg eine 7 drauf oder zieh ${cards(n)}.`,
  sevenOff: 'Zwei Karten für dich, da hilft nichts.',
  eight: 'Leg eine 8 drauf oder setz aus.',
  fits: 'Die passt. Legen oder behalten?',
  ace: 'Noch eine Karte, das Ass will Gesellschaft.',
  pick: 'Such dir eine Farbe aus.',
  picks: (name: string): string => `${name} überlegt sich eine Farbe.`,
  think: 'Denk an „Mau“!',
  quick: 'Schnell, ruf „Mau“!',
  sits: 'Du setzt einmal aus.',
  sitsTwo: (name: string): string => `${name} setzt aus, du bist gleich noch mal dran.`,
  empty: 'Keine Karten mehr zum Ziehen. Leg eine.',
  over: 'Gleich steht fest, wer gewinnt.',
  roundOver: (r: number): string => `Runde ${r} ist vorbei.`,
  /** Wer sich was wünscht, `name` null: ich */
  wishBy: (name: string | null, suit: string): string =>
    name === null ? `Du wünschst dir ${suit}` : `${name} wünscht sich ${suit}`,
  satBy: (name: string): string => `${name} setzt aus`,
};

/** Meldungen am Tisch, `text` hinter dem Namen, `mine` hinter „Du“ */
export const MM_SAY = {
  begins: { text: 'fängt an', mine: 'fängst an' },
  wish: (suit: string) => ({ text: `wünscht sich ${suit}`, mine: `wünschst dir ${suit}` }),
  wishLate: (suit: string): string => `Zeit um. Gewünscht ist ${suit}.`,
  turn: 'Andersrum! Jetzt geht es in die andere Richtung.',
  draws: (n: number) =>
    n
      ? { text: `zieht ${cards(n)}`, mine: `ziehst ${cards(n)}` }
      : {
          text: 'hat Glück, es gibt keine Karten mehr zum Ziehen',
          mine: 'hast Glück, es gibt keine Karten mehr zum Ziehen',
        },
  chain: (n: number): string => `+${n}`,
  sits: { text: 'setzt aus', mine: 'setzt aus' },
  pass: { text: 'legt nichts und zieht nichts', mine: 'legst nichts und ziehst nichts' },
  mix: 'Der Stapel ist leer, die Ablage wird gemischt.',
  mau: { text: 'ruft „Mau“', mine: 'rufst „Mau“' },
  one: { text: 'hat noch eine Karte!', mine: 'hast noch eine Karte!' },
  forgot: 'Mau verpennt!',
  forgets: (n: number) => ({
    text: `hat „Mau“ vergessen${n ? ` und zieht ${cards(n)}` : ', aber es gibt keine Karten mehr'}`,
    mine: `hast „Mau“ vergessen${n ? ` und ziehst ${cards(n)}` : ', aber es gibt keine Karten mehr'}`,
  }),
  out: 'Mau-Mau!',
  outs: { text: 'hat keine Karten mehr', mine: 'hast keine Karten mehr' },
  /** Notbremse kurz vorher, `n`: Züge aller zusammen */
  soon: 'Gleich wird gezählt!',
  soonSub: (n: number): string => `Noch ${n} ${n === 1 ? 'Zug' : 'Züge'} für alle zusammen.`,
  stop: 'Schluss, jetzt wird gezählt!',
  stuckSub: 'Niemand kann mehr legen oder ziehen.',
  brakeSub: (n: number): string => `${n} Züge pro Kopf, das reicht.`,
  stuck: 'Niemand kann mehr legen oder ziehen, jetzt wird gezählt.',
  brake: (n: number): string => `${n} Züge pro Kopf, das reicht. Jetzt wird gezählt.`,
};

/** Klang zum Ruf bei der letzten Karte und zu „Mau-Mau“ */
export const MM_RUF = { mau: 'mm_mau', out: 'mm_maumau' } as const;

export const MM_SHEET = {
  /** Warum Schluss war, obwohl niemand fertig wurde. `n`: Züge pro Kopf, null, wenn nichts mehr ging */
  why: (n: number | null): string =>
    n === null ? 'Niemand konnte mehr legen oder ziehen.' : `Schluss nach ${n} Zügen pro Kopf.`,
  /** Titel nach einer Runde, `name` null: Niemand wurde fertig */
  out: (name: string | null, me: boolean): string =>
    name === null
      ? 'Niemand wurde fertig, gezählt wird trotzdem'
      : me
        ? 'Mau-Mau! Du gewinnst die Runde.'
        : `Mau-Mau! ${name} gewinnt die Runde.`,
  next: (left: number): string => (left === 1 ? 'Noch eine Runde.' : `Noch ${left} Runden.`),
  loser: (name: string, me: boolean): string =>
    me ? `Du bist der ${LOSER_NAME.maumau}!` : `${name} ist der ${LOSER_NAME.maumau}!`,
  /** Kernzahl: Punkte dieser Runde und zusammen */
  core: (round: number, sum: number, many: boolean): string => (many ? `+${round} · ${bad(sum)}` : bad(sum)),
  short: (sum: number): string => bad(sum),
  tiny: (sum: number): string => `${sum} P`,
  count: (n: number): string => `${n === 1 ? 'einmal' : `${n}-mal`} ${LOSER_NAME.maumau}`,
};
