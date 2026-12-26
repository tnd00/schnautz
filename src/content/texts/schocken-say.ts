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
  max: (n: number): string => `Vorgabe: ${throws(n)}`,
  safe: 'Du hast keine Deckel mehr und bist fein raus.',
  final: (names: string): string => `Finale zwischen ${names}.`,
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
  toFinal: (names: string): string => `Das Finale spielen ${names}, alle anderen schauen zu.`,
  wins: (name: string, me: boolean, n: number): string =>
    `👑 ${name} ${me ? 'gewinnst' : 'gewinnt'} ${n === 0 ? 'ohne einen Deckel' : n === 1 ? 'mit einem Deckel' : `mit ${n} Deckeln`}`,
  tie: `Vorne liegen mehrere gleichauf, die Krone bleibt, wo sie ist.`,
  got: (n: number): string => (n ? `${scCaps(n)} kassiert` : 'ohne Deckel'),
  gotShort: (n: number): string => scCaps(n),
  lostHalf: 'verlor eine Hälfte',
  lost: 'verlor die Partie',
  now: (n: number): string => (n ? scCaps(n) : 'ohne Deckel'),
} as const;

/** Vorleser: ein Wurf mit Namen und Augen, „Schock 4, 4-1-1“ */
export const scCupSay = (kind: string, dice: readonly number[]): string =>
  `${kind}, ${[...dice].sort((a, b) => b - a).join('-')}`;
