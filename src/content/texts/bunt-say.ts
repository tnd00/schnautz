// Englischer Zwilling: bunt-say.en.ts
/*
 * Bunt: Texte am Tisch (Knöpfe, Zeilen, Ergebnisblatt, Vorlesesätze). Lädt mit dem Stück src/ui/bunt nach. Namen kommen
 * schon maskiert aus der Oberfläche, Farben mit ihrem Zeichen aus bunt-namen.ts.
 */
import { LOSER_NAME } from '../../game/games';
import { BU_CALL } from './bunt-namen';

const pts = (n: number): string => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;
const cards = (n: number): string => `${n} ${n === 1 ? 'Karte' : 'Karten'}`;

export const BU_UI = {
  play: 'Legen',
  draw: 'Ziehen',
  /** Ziehpflicht, lang und für schmale Knöpfe */
  drawN: (n: number): string => `${cards(n)} ziehen`,
  drawShort: (n: number): string => `${n} ziehen`,
  keep: 'Behalten',
  call: BU_CALL,
  /** Unter der Farbe am Knopf und als Vorlesesatz */
  colorHave: (n: number): string => (n ? cards(n) : 'keine'),
  colorSay: (color: string, n: number): string => `${color}, ${n} auf der Hand`,
  wished: (color: string): string => `${color} gewünscht`,
  /** Nach einer 7 auf dem Platz der anderen */
  swapWith: (name: string, n: number): string => `Hand mit ${name} tauschen, ${cards(n)}`,
  /** Am Platz, solange man jemanden mit einer Karte erwischen kann, mit oder ohne Ruf */
  catch: 'Erwischen!',
  catchWho: (name: string): string => `Erwischen! Hat ${name} das Rufen vergessen?`,
  canCatch: 'lässt sich gerade erwischen, falls der Ruf fehlt',
  out: 'Du spielst diese Partie nicht mit.',
  notIn: 'spielt nicht mit',
  ai: 'KI',
  /** Etiketten am Platz */
  tag: { call: BU_CALL, forgot: 'Ruf verpennt', sits: 'setzt aus', out: 'Hand leer!' },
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
export const BU_LINE = {
  /** Zählt vor der Notbremse mit */
  last: (n: number): string => `Noch ${n} ${n === 1 ? 'Zug' : 'Züge'}, dann wird gezählt.`,
  /** `black`: Ich halte eine schwarze Karte, die gerade geht */
  match: (color: string, value: string, black: boolean): string =>
    black
      ? `${color}, ${value} oder eine schwarze Karte, sonst zieh.`
      : `${color} oder ${value}, sonst zieh eine Karte.`,
  /** Eine Farbwahl liegt ohne Wunsch, das kommt nur kurz vor */
  color: (color: string): string => `${color}, sonst zieh eine Karte.`,
  wish: (color: string, black: boolean): string =>
    `${color} ist gewünscht. Leg ${color} oder ${black ? 'eine schwarze Karte, sonst zieh' : 'zieh'}.`,
  pen: (n: number): string => `Leg eine Ziehkarte drauf oder zieh ${cards(n)}.`,
  penOff: (n: number): string => `${cards(n)} für dich, da hilft nichts.`,
  fits: 'Die passt. Legen oder behalten?',
  pick: 'Such dir eine Farbe aus.',
  picks: (name: string): string => `${name} überlegt sich eine Farbe.`,
  seat: 'Mit wem tauschst du die Hand? Tipp auf einen Platz.',
  seats: (name: string): string => `${name} überlegt, mit wem getauscht wird.`,
  think: `Vergiss nicht zu rufen: „${BU_CALL}“`,
  quick: `Schnell, ruf „${BU_CALL}“`,
  sits: 'Du setzt einmal aus.',
  sitsTwo: (name: string): string => `${name} setzt aus, du bist gleich noch mal dran.`,
  /** Nur um Coins und solange etwas passt (R20, vorläufig) */
  must: 'Um Coins musst du legen, wenn du kannst.',
  empty: 'Keine Karten mehr zum Ziehen. Leg eine.',
  over: 'Gleich steht fest, wer gewinnt.',
  roundOver: (r: number): string => `Runde ${r} ist vorbei.`,
  /** Wer sich was wünscht, `name` null: ich */
  wishBy: (name: string | null, color: string): string =>
    name === null ? `Du wünschst dir ${color}` : `${name} wünscht sich ${color}`,
  satBy: (name: string): string => `${name} setzt aus`,
};

/** Meldungen am Tisch, `text` hinter dem Namen, `mine` hinter „Du“ */
export const BU_SAY = {
  begins: { text: 'fängt an', mine: 'fängst an' },
  wish: (color: string) => ({ text: `wünscht sich ${color}`, mine: `wünschst dir ${color}` }),
  wishLate: (color: string): string => `Zeit um. Gewünscht ist ${color}.`,
  /** Um Coins legt die Uhr */
  playLate: (card: string): string => `Zeit um. Gelegt ist ${card}.`,
  turn: 'Andersrum! Jetzt geht es in die andere Richtung.',
  /** „Alles weg“, `n` mit ihr zusammen */
  sweep: (n: number): string => `${n} auf einmal!`,
  sweeps: (n: number) => ({ text: `legt ${cards(n)} auf einmal`, mine: `legst ${cards(n)} auf einmal` }),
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
  /** Nur um Coins: Die gezogene Karte passte */
  laid: 'Passt, also gleich gelegt.',
  mix: 'Der Stapel ist leer, die Ablage wird gemischt.',
  call: { text: `ruft „${BU_CALL}“`, mine: `rufst „${BU_CALL}“` },
  one: { text: 'hat noch eine Karte!', mine: 'hast noch eine Karte!' },
  forgot: 'Ruf verpennt!',
  gotcha: 'Erwischt!',
  /** `name` hat es gemerkt, null: ich */
  caught: (name: string | null, n: number) => ({
    text: `wird von ${name ?? 'dir'} erwischt${n ? ` und zieht ${cards(n)}` : ', aber es gibt keine Karten mehr'}`,
    mine: `wirst von ${name ?? 'dir'} erwischt${n ? ` und ziehst ${cards(n)}` : ', aber es gibt keine Karten mehr'}`,
  }),
  forgets: (n: number) => ({
    text: `hat das Rufen vergessen${n ? ` und zieht ${cards(n)}` : ', aber es gibt keine Karten mehr'}`,
    mine: `hast das Rufen vergessen${n ? ` und ziehst ${cards(n)}` : ', aber es gibt keine Karten mehr'}`,
  }),
  /** `name` null: mit mir */
  swaps: (name: string | null) => ({
    text: `tauscht die Hand mit ${name ?? 'dir'}`,
    mine: `tauschst die Hand mit ${name ?? 'dir'}`,
  }),
  gives: 'Alle geben ihre Hand weiter!',
  out: 'Hand leer!',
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

export const BU_SHEET = {
  /** Warum Schluss war, obwohl niemand fertig wurde. `n`: Züge pro Kopf, null, wenn nichts mehr ging */
  why: (n: number | null): string =>
    n === null ? 'Niemand konnte mehr legen oder ziehen.' : `Schluss nach ${n} Zügen pro Kopf.`,
  /** Titel nach einer Runde, `name` null: Niemand wurde fertig */
  out: (name: string | null, me: boolean): string =>
    name === null
      ? 'Niemand wurde fertig, gezählt wird trotzdem'
      : me
        ? 'Hand leer! Du gewinnst die Runde.'
        : `Hand leer! ${name} gewinnt die Runde.`,
  next: (left: number): string => (left === 1 ? 'Noch eine Runde.' : `Noch ${left} Runden.`),
  loser: (name: string, me: boolean): string =>
    me ? `Du bist das ${LOSER_NAME.bunt}!` : `${name} ist das ${LOSER_NAME.bunt}!`,
  /** Kernzahl: Punkte dieser Runde und zusammen. „auf der Hand“ sagt, dass viele schlecht sind */
  core: (round: number, sum: number, many: boolean): string =>
    many ? `+${round} auf der Hand · ${pts(sum)}` : `${pts(sum)} auf der Hand`,
  short: (sum: number): string => `${sum} auf der Hand`,
  tiny: (sum: number): string => `${sum} P`,
  count: (n: number): string => `${n === 1 ? 'einmal' : `${n}-mal`} ${LOSER_NAME.bunt}`,
};
