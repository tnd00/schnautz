// Englischer Zwilling: romme-say.en.ts
/*
 * Rommé: Texte am Tisch (Knöpfe, Zeilen, Ergebnisblatt, Vorlesesätze). Lädt mit dem Stück src/ui/romme nach. Wortlaut aus
 * docs/spiele/romme-texte.md im Repo der App. Namen kommen schon maskiert aus der Oberfläche.
 */
import { LOSER_NAME } from '../../game/games';

const pts = (n: number): string => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;
const cards = (n: number): string => `${n} ${n === 1 ? 'Karte' : 'Karten'}`;

export const RO_UI = {
  lay: 'Auslegen',
  add: 'Anlegen',
  swap: 'Joker tauschen',
  back: 'Zurücknehmen',
  backAll: 'Alles zurück',
  drop: 'Ablegen',
  last: 'Ausmachen',
  draw: 'Ziehen',
  take: 'Nehmen',
  knock: 'Klopfen',
  /** Der Knopf nennt immer die andere Ordnung */
  sort: { run: 'Nach Reihen', set: 'Nach Sätzen' },
  joker: 'Joker',
  jokerAs: (card: string): string => `Joker als ${card}`,
  layHere: 'Hier auslegen',
  out: 'Du spielst diese Partie nicht mit.',
  notIn: 'spielt nicht mit',
  ai: 'KI',
  /** Etiketten am Platz */
  tag: { knock: 'klopft', out: 'hat ausgemacht', one: 'noch eine Karte' },
  meTag: { knock: 'geklopft', out: 'ausgemacht', one: 'noch eine Karte' },
  opened: 'hat ausgelegt',
  points: pts,
  cards,
  /** Eselsbollen am Platz, einer je verlorener Runde */
  bollen: (n: number): string => `${n} Bollen`,
  /** An der Marke in der App, dort steht sonst nichts dazu */
  bollenWhy: (n: number): string => `${n} Bollen, ${n === 1 ? 'Runde' : 'Runden'} verloren`,
  /** Eine Zeile am Platz: „7 Karten, 45 Punkte“ */
  brief: (n: number, sum: number | null): string => (sum === null ? cards(n) : `${cards(n)}, ${pts(sum)}`),
  /** Kopf der Mitte, nur bei mehreren Runden */
  round: (r: number, of: number): string => `Runde ${r} von ${of}`,
  one: 'Eine Runde',
  hand: (n: number): string => `Deine Hand, ${cards(n)}`,
  handOf: (n: number): string => `Hand, ${cards(n)}`,
  rest: (list: string): string => `Übrige Karten, ${list}`,
  deck: (n: number): string => (n ? `Stapel, ${cards(n)}` : 'Stapel leer'),
  pile: (top: string, n: number): string => (n ? `Ablage, oben ${top}, ${cards(n)}` : 'Ablage leer'),
  figs: (n: number): string => (n ? `Ausgelegt, ${n} ${n === 1 ? 'Figur' : 'Figuren'}` : 'Noch nichts ausgelegt'),
  /** Vorlesesatz einer Figur, `name` null: meine */
  fig: (run: boolean, name: string | null, n: number, neu: boolean): string =>
    `${run ? 'Reihe' : 'Satz'} von ${name ?? 'dir'}, ${cards(n)}${neu ? ', vorläufig' : ''}`,
  neu: (card: string): string => `${card}, vorläufig`,
  progress: (n: number, of: number): string => (n >= of ? `${pts(n)}, das reicht.` : `${n} von ${of} Punkten`),
};

/** Zeilen am eigenen Platz und für den Vorleser */
export const RO_LINE = {
  draw: 'Zieh vom Stapel oder nimm die Ablage.',
  drawLate: 'Zieh vom Stapel. Die Ablage gibt es erst, wenn du ausgelegt hast.',
  lay: 'Leg aus oder leg eine Karte ab.',
  add: 'Leg aus, leg an oder leg eine Karte ab.',
  enough: (n: number): string => `${pts(n)}, das reicht. Leg eine Karte ab.`,
  joker: 'Der getauschte Joker muss in diesem Zug wieder raus.',
  last: 'Leg sie ab, dann hast du ausgemacht.',
  knocked: (name: string): string => `Geklopft. Nimmt ${name} vom Stapel, gehört sie dir.`,
  knocks: (name: string): string => `${name} klopft und will die Karte.`,
  /** Außer der Reihe, mit „Klopfen“ */
  mayKnock: 'Willst du die Ablage? Dann klopf.',
  over: 'Gleich steht fest, wer der Packesel ist.',
  roundOver: (r: number): string => `Runde ${r} ist vorbei.`,
};

/** Meldungen am Tisch, `text` hinter dem Namen, `mine` hinter „Du“ */
export const RO_SAY = {
  begins: { text: 'fängt an', mine: 'fängst an' },
  first: { text: 'legt zum ersten Mal aus', mine: 'legst zum ersten Mal aus' },
  joker: { text: 'tauscht einen Joker', mine: 'tauschst einen Joker' },
  one: { text: 'hat noch eine Karte!', mine: 'hast noch eine Karte!' },
  knocks: { text: 'klopft und will die Karte', mine: 'klopfst und willst die Karte' },
  takes: { text: 'bekommt die Karte', mine: 'bekommst die Karte' },
  out: { text: 'macht aus!', mine: 'machst aus!' },
  hand: 'Hand-Rommé!',
  handSub: (name: string, me: boolean): string =>
    me ? 'Du machst in einem Zug aus.' : `${name} macht in einem Zug aus.`,
  mix: 'Der Stapel ist leer, die Ablage wird gemischt. Das passiert nur einmal.',
  empty: 'Der Stapel ist wieder leer, jetzt wird gezählt.',
};

export const RO_SHEET = {
  /** Titel nach einer Runde, `name` null: Der Stapel war leer */
  out: (name: string | null, me: boolean, hand: boolean): string =>
    name === null
      ? 'Stapel leer, gezählt wird trotzdem'
      : hand
        ? `Hand-Rommé von ${me ? 'dir' : name}!`
        : me
          ? 'Du hast ausgemacht!'
          : `${name} hat ausgemacht!`,
  next: (left: number): string => (left === 1 ? 'Noch eine Runde.' : `Noch ${left} Runden.`),
  loser: (name: string, me: boolean): string =>
    me ? `Du bist der ${LOSER_NAME.romme}!` : `${name} ist der ${LOSER_NAME.romme}!`,
  tied: 'Hinten liegen mehrere gleichauf',
  wins: (name: string, me: boolean, n: number): string =>
    `${me ? 'Du gewinnst' : `${name} gewinnt`} mit ${n} ${n === 1 ? 'Punkt' : 'Punkten'}.`,
  tie: 'Vorne liegen mehrere gleichauf, die Krone bleibt, wo sie ist.',
  /** Kernzahl: Punkte dieser Runde und zusammen */
  core: (round: number, sum: number, many: boolean): string => (many ? `+${round} · ${pts(sum)}` : pts(sum)),
  short: (sum: number): string => `${sum} P`,
  count: (n: number): string => `${n === 1 ? 'einmal' : `${n}-mal`} ${LOSER_NAME.romme}`,
  countShort: (n: number): string => `🫏 ${n}`,
};
