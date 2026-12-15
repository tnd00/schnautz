/*
 * Englischer Zwilling von status-dk.ts (Weg A). Namen kommen schon maskiert und fett aus der Oberfläche.
 */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { SH_SHEET, SH_STATUS } from './status';
import { sign } from '../../ui/sign';

export const DK_STATUS = {
  lead: 'You attack.',
  leadSub: (def: string): string => `Tap a card or matching ranks and attack ${def}.`,
  defend: 'You defend.',
  defendSub: 'Tap a card, then the attack it should beat. Or pick it all up.',
  defendSubTransfer: 'Beat every card, pick it all up or transfer with the same rank.',
  taking: 'You pick up.',
  beatenMine: 'All beaten.',
  attackedSoon: 'You defend next.',
  /** „Lena attacks Tom“, „Lena attacks you“ */
  attacks: (att: string, def: string): string => `${att} attacks ${def}`,
  attacksShort: (att: string): string => `${att} attacks`,
  /** Werde ich angegriffen, heißt es you */
  you: 'you',
  defends: (def: string): string => `${def} defends`,
  takes: (def: string): string => `${def} picks up`,
  beaten: 'All beaten',
  /** „Lena can pile on“, „Lena and AI Igor can pile on“ */
  mayAdd: (names: string, _n: number): string => `${names} can pile on`,
  meMayAdd: 'you can pile on',
  meMayAddMain: 'You can pile on.',
  throwOpen: 'You can already pile on with ranks from the table.',
  throwFree: 'Pile on with ranks already on the table. Otherwise tap Pass.',
  passedTake: 'You passed. The others can still pile on.',
  passed: (def: string): string => `You passed. That holds until a new rank lands or ${def} picks up.`,
  doneSub: SH_STATUS.doneSub,
  overSub: SH_STATUS.overSub,
} as const;

/** Kernzahl in den Zeilen des Ergebnisblatts (dkSheet), dieselben Wörter wie bei Shithead */
export const DK_SHEET = {
  first: SH_SHEET.first,
  firstShort: SH_SHEET.firstShort,
  /** Platz 1 geteilt, ohne Krone */
  tie: 'out at the same time',
  tieShort: 'tied',
  done: SH_SHEET.done,
  left: SH_SHEET.left,
  /** „2× Durak“ in früheren Partien */
  count: (n: number): string => `${n}× Durak`,
  /** Kurz wie am Tisch: „🤡 2“, mit Erklärung beim Darüberfahren */
  countShort: (n: number): string =>
    `<span title="Times as Durak">${sign(LOSER_MARK.durak, LOSER_NAME.durak)} ${n}</span>`,
} as const;
