/*
 * Cabo am gemeinsamen Tisch (Plan 2.8 Runde 4b): Namen, Etiketten und Sätze für Vorleser und Gruppen, die
 * src/ui/render/cabo.ts in die Modelle schreibt. Reiner Text ohne HTML, die Bausteine maskieren ihn.
 */
import { TABLE } from './table';

export const CB_TABLE = {
  /** Zahl mit echtem Minuszeichen (U+2212), mit der Hausregel kann der rote König −1 zählen */
  val: (n: number): string => (n < 0 ? `−${-n}` : String(n)),
  /** Punkte dieser Partie, auch sichtbar im Wert am Platz und in der Pille am eigenen Platz */
  points: (n: number): string => `${CB_TABLE.val(n)} ${Math.abs(n) === 1 ? 'Punkt' : 'Punkte'}`,
  /**
   * Satz am Gegnerplatz ohne Namen, etwa „KI, trägt die Krone, 23 Punkte, Cabo gerufen, ist dran“. Krone und
   * Etikett sind bis zur Krönung leer, die Punkte zeigen dann noch den Stand vor der letzten Runde.
   */
  seat: (o: { bot: boolean; crown: boolean; points: number; called: boolean; tag: string }): string =>
    [o.bot && 'KI', o.crown && TABLE.crown, CB_TABLE.points(o.points), o.called && 'Spick gerufen', o.tag]
      .filter(Boolean)
      .join(', '),
  /** Eigener Platz, etwa „Du bist dran, Cabo gerufen, 12 Punkte“ */
  me: (o: { turn: boolean; called: boolean; points: number }): string =>
    [o.turn && 'Du bist dran', o.called && 'Spick gerufen', CB_TABLE.points(o.points)].filter(Boolean).join(', '),
  /** Wer diese Runde nicht mitspielt */
  out: 'Du spielst diese Runde nicht mit.',
  /** Gegner ohne Reihe */
  later: 'spielt ab der nächsten Runde mit',
  /** Gruppe der eigenen Reihe */
  row: 'Deine Karten',
  /** Eigene Karte, `i` ab 0 */
  mine: (i: number): string => `Deine ${i + 1}. Karte`,
  /** Fremde Karte, `i` ab 0 */
  theirs: (i: number, name: string): string => `${i + 1}. Karte von ${name}`,
  /** Anhang am Namen einer Karte, die niemand gerade sieht */
  hidden: ', verdeckt',
  /** Zeichen und Anhang am Namen einer Karte, die offen in einer Reihe liegt (von der Ablage, daneben gegriffen) */
  open: 'offen',
  openSay: ', liegt offen',
  /** Einmal je Partie, wenn ich von der Ablage nehme, je nach Schalter „offen liegen“ */
  pileOpen: 'Karten von der Ablage liegen danach offen vor dir, alle haben sie gesehen.',
  pileHidden: 'Karten von der Ablage liegen danach verdeckt vor dir. Merk sie dir gut.',
  /** Kurzer Tipp auf eine eigene Karte, wenn ich nicht dran bin und schnappen könnte */
  holdHint: 'Zum Schnappen die Karte kurz halten.',
  /** Fremde gezogene Karte über der Reihe */
  held: 'Gezogene Karte',
  /** Stapel und Ablage, antippbar */
  pile: 'Von der Ablage nehmen',
  discard: 'Ablegen',
  deckCount: 'Karten im Stapel',
  /** Name des Stapels mit der Zahl, die sichtbar darauf steht */
  deckSay: (n: number): string =>
    `Vom Stapel ziehen, ${n ? `${n} ${n === 1 ? 'Karte' : 'Karten'} im Stapel` : TABLE.empty}`,
  /** Tischmitte, dahinter die Zeile über den Stapeln */
  center: (cap: string): string => `Tischmitte, ${cap}`,
  /** Ab 15 Punkten vor dem Ziel als Sticker in der Gegnerkachel */
  rest: (n: number): string => `noch ${n}`,
  /** Merkpause nach eigenem Ansehen, nur am eigenen Gerät */
  memo: 'Gut merken',
  /** Kurzer Tipp auf „Cabo!“ fragt nach, Halten ruft sofort */
  callAsk: 'Spick rufen?',
  callOk: 'Ja, Spick!',
  /** Etiketten, die es nur bei Cabo gibt */
  tag: {
    look: 'schaut',
    spy: 'spioniert',
    blind: 'tauscht blind',
    hold: 'überlegt',
    again: 'letzter Zug',
    lastDone: '✓ letzter Zug',
    call: '📣 Spick!',
    king: '👑 Spicker-König',
  },
} as const;
