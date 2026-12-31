/*
 * Schocken: Texte am Tisch (Lage, Knöpfe, Ergebnisblatt). Lädt mit dem Stück src/ui/schocken nach. Namen der Würfe und
 * `scCaps` stehen in common.ts, der Titel für die Person, die verliert, in games.json (loserName). Namen kommen schon
 * maskiert aus der Oberfläche.
 */
import { LOSER_NAME } from '../../game/games';
import { scCaps } from './common';

/** „einen Wurf“, „2 Würfe“ */
const throws = (n: number): string => (n === 1 ? 'einen Wurf' : `${n} Würfe`);

export const SC_UI = {
  roll: 'Würfeln',
  stand: 'Stehen lassen',
  turn: 'Sechsen drehen',
  middle: 'Mitte',
  half: (n: number): string => (n === 3 ? 'Finale' : `Hälfte ${n}`),
  /** Unter „Stehen lassen“ bei der Person, die beginnt */
  gives: (n: number): string => `Dann hat jeder ${throws(n)}`,
  out: 'Du spielst diese Partie nicht mit.',
  hidden: 'Der Becher bleibt drauf, bis alle fertig sind.',
  /** W125: Schütteln lässt den Wurf liegen, bis man etwas rauslegt */
  shakeLock: 'Dein Wurf bleibt liegen. Weiter geht es mit einem Tipp auf den Becher.',
  /** Mitte: „Hälfte 1, Runde 3“ und die Vorgabe */
  cap: (half: number, r: number): string => `${half === 3 ? 'Finale' : `Hälfte ${half}`}, Runde ${r}`,
  limit: (n: number): string => `Jeder hat ${throws(n)}`,
  pot: (n: number): string => (n ? `${scCaps(n)} in der Mitte` : 'Mitte leer'),
  /** Würfel für den Vorleser */
  die: (n: number, out: boolean): string => (n ? `Würfel ${n}${out ? ', rausgelegt' : ''}` : 'verdeckter Würfel'),
  tray: (dice: readonly number[]): string => (dice.some((d) => d) ? `Würfel ${dice.join(', ')}` : 'Becher'),
  /** Etiketten am Platz */
  under: 'unterm Becher',
  safe: 'fein raus',
  notIn: 'spielt nicht mit',
  ai: 'KI',
  now: (name: string): string => `Da liegt ${name}`,
  cupOf: (name: string): string => `Wurf von ${name}`,
  myCup: 'Dein Wurf',
  lostHalf: 'eine Hälfte verloren',
  throws: 'würfelt',
  cup: (word: string, next: string): string => `Becher, ${word}, ${next}`,
  meSay: (turn: boolean, caps: string): string => `${turn ? 'Du bist dran, ' : ''}${caps}`,
  lift: 'Becher hoch!',
  /** Einmal je Seitenaufruf vor dem ersten eigenen Wurf, danach die kurze Form */
  hint: (how: 'shake' | 'touch' | 'mouse', first: boolean): string =>
    how === 'mouse'
      ? first
        ? 'Zieh vom Becher zur Mitte oder klick ihn an.'
        : 'Ziehen oder klicken'
      : how === 'shake'
        ? first
          ? 'Wisch vom Becher zur Mitte oder schüttel das Handy.'
          : 'Wischen oder schütteln'
        : first
          ? 'Wisch vom Becher zur Mitte oder tipp ihn an.'
          : 'Wischen oder tippen',
  motion: 'Zum Würfeln per Schütteln fragt dein Handy gleich nach Bewegungsdaten.',
} as const;

/** Meldungen am Tisch, `text` hinter dem Namen, `mine` hinter „Du“ */
interface Say {
  text: string;
  mine: string;
}
export const SC_SAY = {
  open: { text: 'hat den niedrigsten Wurf und fängt an', mine: 'hast den niedrigsten Wurf und fängst an' } as Say,
  tie: 'Gleichstand unten, nochmal!',
  turn: (n: number): Say => ({
    text: n === 2 ? 'dreht drei Sechsen zu zwei Einsen' : 'dreht zwei Sechsen zu einer Eins',
    mine: n === 2 ? 'drehst drei Sechsen zu zwei Einsen' : 'drehst zwei Sechsen zu einer Eins',
  }),
  max: (n: number): Say => ({
    text: `lässt stehen, jeder hat ${throws(n)}`,
    mine: `lässt stehen, jeder hat ${throws(n)}`,
  }),
  /** `top`: der höchste Wurf, er bestimmt die Zahl. `by`: wem er gehört. Zwei Sätze, bei wenig Platz lässt die App den zweiten weg */
  gets: (n: number, top: string, by: string): Say => ({
    text: `bekommt ${scCaps(n)}`,
    mine: top ? `liegst hinten, ${scCaps(n)}. Vorn: ${top} von ${by}.` : `bekommst ${scCaps(n)}`,
  }),
  /** Unter dem Titel „Schock aus!“ */
  all: (name: string, me: boolean): string => `${name} ${me ? 'bekommst' : 'bekommt'} alle Deckel.`,
  half: (n: number): string => (n === 3 ? 'Finale vorbei!' : `Hälfte ${n} vorbei!`),
  halfLost: (name: string, me: boolean): string => `${name} ${me ? 'hast' : 'hat'} alle Deckel.`,
  begins: { text: 'fängt an', mine: 'fängst an' } as Say,
  /** `other`: gegen wen ich selbst spiele */
  final: (names: string, other?: string): string =>
    other ? `Finale! Du gegen ${other}.` : `Finale! ${names} machen es unter sich aus.`,
} as const;

/** Lage, Hauptzeile und Unterzeile */
export const SC_STATUS = {
  first: 'Du beginnst. Mit deinen Würfen gibst du vor, wie oft alle dürfen.',
  roll: (left: number): string => `Du hast ${throws(left)}, der letzte bleibt unter dem Becher.`,
  only: 'Du hast einen Wurf und er bleibt unter dem Becher.',
  keep: (last: boolean): string =>
    last
      ? 'Rauslegen und nochmal werfen oder stehen lassen. Der nächste Wurf bleibt unter dem Becher.'
      : 'Rauslegen und nochmal werfen oder stehen lassen.',
  must: 'Sechsen gedreht. Jetzt musst du nochmal werfen.',
  rollOf: (n: number, of: number): string => `Wurf ${n} von ${of}`,
  /** Mein offener Wurf und was er die niedrigste Person kostet: „Straße, 2 Deckel“ */
  worth: (name: string, caps: number): string => `${name}, ${scCaps(caps)}`,
  max: (n: number): string => `Alle haben höchstens ${throws(n)}`,
  safe: 'Du hast keine Deckel mehr und bist fein raus.',
  final: (names: string): string => `Finale zwischen ${names}.`,
  /** Ich selbst in `final`, hinter „zwischen“ */
  finalMe: 'dir',
  watch: 'Du spielst ab der nächsten Partie mit.',
  halfOver: (n: number): string => `Hälfte ${n} ist vorbei.`,
  overSub: 'Gleich kommt das Ergebnis.',
} as const;

/** „Lena wirft noch, 2 von 3.“ */
export const scOther = (name: string, n: number, of: number): string => `${name} hat ${n} von ${of} Würfen.`;

/** Ergebnisblatt */
export const SC_SHEET = {
  loser: (name: string, me: boolean): string =>
    me ? `Du bist der ${LOSER_NAME.schocken}!` : `${name} ist der ${LOSER_NAME.schocken}!`,
  half: (name: string, me: boolean, n: number): string =>
    n === 3
      ? `${name} ${me ? 'verlierst' : 'verliert'} das Finale`
      : `${name} ${me ? 'verlierst' : 'verliert'} Hälfte ${n}`,
  nextHalf: 'Alle Deckel zurück in die Mitte, gleich geht es weiter.',
  /** `more`: Es sitzen noch andere am Tisch */
  toFinal: (names: string, other: string | undefined, more: boolean): string =>
    `Das Finale ${other ? `spielst du gegen ${other}` : `spielen ${names}`}${more ? ', alle anderen schauen zu' : ''}.`,
  wins: (name: string, me: boolean, n: number): string =>
    `👑 ${name} ${me ? 'gewinnst' : 'gewinnt'} ${n === 0 ? 'ohne einen Deckel' : n === 1 ? 'mit einem Deckel' : `mit ${n} Deckeln`}`,
  tie: `Vorne liegen mehrere gleichauf, die Krone bleibt, wo sie ist.`,
  got: (n: number): string => (n ? `${scCaps(n)} kassiert` : 'ohne Deckel'),
  /** Kassiert, nicht vor sich: Am Ende liegen oft keine mehr da */
  gotShort: (n: number): string => `${n} kassiert`,
  lostHalf: 'verlor eine Hälfte',
  lost: 'verlor die Partie',
  /** Zähler am Platz über alle Partien */
  count: (n: number): string => `${n === 1 ? 'einmal' : `${n}-mal`} ${LOSER_NAME.schocken}`,
} as const;

/** Vorleser: ein Wurf mit Namen und Augen, „Schock 4, 4-1-1“. Ohne Namen stehen die Augen schon im ersten Teil */
export const scCupSay = (kind: string, dice: readonly number[]): string => {
  const augen = [...dice].sort((a, b) => b - a).join('-');
  return kind === augen ? augen : `${kind}, ${augen}`;
};
