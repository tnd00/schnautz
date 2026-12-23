/*
 * Englischer Zwilling von table-cb.ts (Weg A): Namen, Etiketten und Sätze am Sneak-Peek-Tisch. Reiner Text ohne HTML.
 */
import { TABLE } from './table';

export const CB_TABLE = {
  /** Zahl mit echtem Minuszeichen (U+2212), mit der Hausregel kann der rote König −1 zählen */
  val: (n: number): string => (n < 0 ? `−${-n}` : String(n)),
  /** Punkte dieser Partie, auch sichtbar im Wert am Platz und in der Pille am eigenen Platz */
  points: (n: number): string => `${CB_TABLE.val(n)} ${Math.abs(n) === 1 ? 'point' : 'points'}`,
  /** Satz am Gegnerplatz ohne Namen, etwa „AI, wears the crown, 23 points, called Peek, is up“ */
  seat: (o: { bot: boolean; crown: boolean; points: number; called: boolean; tag: string }): string =>
    [o.bot && 'AI', o.crown && TABLE.crown, CB_TABLE.points(o.points), o.called && 'called Peek', o.tag]
      .filter(Boolean)
      .join(', '),
  /** Eigener Platz, etwa „Your turn, called Peek, 12 points“ */
  me: (o: { turn: boolean; called: boolean; points: number }): string =>
    [o.turn && 'Your turn', o.called && 'called Peek', CB_TABLE.points(o.points)].filter(Boolean).join(', '),
  /** Wer diese Runde nicht mitspielt */
  out: 'You are sitting this round out.',
  /** Gegner ohne Reihe */
  later: 'joins from the next round',
  /** Gruppe der eigenen Reihe */
  row: 'Your cards',
  /** Eigene Karte, `i` ab 0 */
  mine: (i: number): string => `Your card ${i + 1}`,
  /** Fremde Karte, `i` ab 0 */
  theirs: (i: number, name: string): string => `${/s$/i.test(name) ? `${name}'` : `${name}'s`} card ${i + 1}`,
  /** Anhang am Namen einer Karte, die niemand gerade sieht */
  hidden: ', face down',
  /** Zeichen und Anhang am Namen einer Karte, die offen in einer Reihe liegt */
  open: 'open',
  openSay: ', face up',
  /** Einmal je Partie, wenn ich von der Ablage nehme, je nach Schalter „offen liegen“ */
  pileOpen: 'Cards from the discard lie face up in front of you, everyone has seen them.',
  pileHidden: 'Cards from the discard lie face down in front of you. Remember them well.',
  /** Kurzer Tipp auf eine eigene Karte, wenn ich nicht dran bin und schnappen könnte */
  holdHint: 'Hold the card briefly to snap.',
  /** Fremde gezogene Karte über der Reihe */
  held: 'Drawn card',
  /** Stapel und Ablage, antippbar */
  pile: 'Take from the discard',
  discard: 'Discard',
  deckCount: 'Cards in the deck',
  /** Name des Stapels mit der Zahl, die sichtbar darauf steht */
  deckSay: (n: number): string =>
    `Draw from the deck, ${n ? `${n} ${n === 1 ? 'card' : 'cards'} in the deck` : TABLE.empty}`,
  /** Tischmitte, dahinter die Zeile über den Stapeln */
  center: (cap: string): string => `Middle of the table, ${cap}`,
  /** Ab 15 Punkten vor dem Ziel als Sticker in der Gegnerkachel */
  rest: (n: number): string => `${n} to go`,
  /** Merkpause nach eigenem Ansehen, nur am eigenen Gerät */
  memo: 'Remember it',
  /** Kurzer Tipp auf „Peek!“ fragt nach, Halten ruft sofort */
  callAsk: 'Call Peek?',
  callOk: 'Yes, Peek!',
  /** Etiketten, die es nur bei Sneak Peek gibt */
  tag: {
    look: 'looking',
    spy: 'spying',
    blind: 'swaps blind',
    hold: 'thinking',
    again: 'last turn',
    lastDone: '✓ last turn',
    call: '📣 Peek!',
    king: 'Peek King',
  },
} as const;
