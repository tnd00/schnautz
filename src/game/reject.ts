/*
 * Ablehnungen als Codes (Stufe 2.7 „Klare Worte“). Die Spiellogik sagt nur noch, warum etwas nicht geht, den Text
 * baut der Katalog in src/content/texts. Argumente kommen nur aus dem Host-Zustand: Zahlen, Platz-IDs, eigene oder
 * offene Karten und GameKind. Nie Namen, nie Schlüssel, nie fremde Handkarten, nie Werte aus dem Payload.
 */
import type { Table } from './types';

/** Alle Codes. Neue Codes kommen nur hier dazu, die Tabelle steht in codes-final.md. */
export const REJECT_CODES = [
  // Spielübergreifend
  'any.unknown',
  'any.notSeated',
  'any.noSuchSeat',
  'any.hostOnly',
  'any.lobbyOnly',
  'any.running',
  'any.notStarted',
  'any.over',
  'any.roundOver',
  'any.notYourTurn',
  'any.cardGone',
  'any.pickCard',
  'any.sameRank',
  'any.notPlaying',
  'any.done',
  'any.ready',
  'any.allHere',
  // Ziehen: Abwurf auf ein Ziel, das zu dieser Karte nicht passt (nur aus dropOf, nie vom Gastgeber)
  'any.noDrop',
  // Plätze
  'seat.tooFew',
  'seat.tooMany',
  'seat.full',
  'seat.fullPlaying',
  'seat.taken',
  // Rausgeworfen oder gesperrt (Rauswerfen in der Lobby), die Einladung endet
  'seat.kicked',
  // W100: nicht rechtzeitig bereit an einem Tisch mit Einsatz, die Einladung bleibt
  'seat.slow',
  // 2.30: Der Schlüssel stimmt, das Siegel dieses Geräts nicht (Tisch mit Einsatz). Der Platz bleibt reserviert
  'seat.seal',
  // W51 Anklopfen mitten in der Partie: Gastgeber sagt nein, keine Antwort (oder er ist weg), schon jemand vor der Tür
  'seat.knockNo',
  'seat.knockLate',
  'seat.knockBusy',
  // Draht
  'net.oldPage',
  // Gast mit älterem Build (Neulade-Pflicht ab 2.8). Die Vorlage nennt „Lade die Seite neu“, damit Gäste von 2.7
  // die Einladung behalten
  'net.update',
  // Gast mit neuerem Build an einem älteren Gastgeber: der Gast zeigt es selbst, die Einladung bleibt
  'net.hostOld',
  // Nachgeladenes Spiel (Plan Hub): Das Stück des Spiels ist beim Gastgeber noch nicht da
  'net.loading',
  // Offene Tische (2.16): freier Text, Name beim Beitritt, Namen beim Einschalten, Beitritt aus der Liste an privaten
  'open.chat',
  'open.name',
  'open.names',
  'open.private',
  // Zumachen, nachdem einmal ein Fremder beigetreten ist (W66), und Gäste ohne Gerätekennung an offenen Tischen
  'open.locked',
  'open.device',
  // Offener Tisch bleibt bei seinem Spiel (W14, seit W66 jeder offene Tisch)
  'open.game',
  // W62: an offenen Tischen nur drei Zeiten pro Zug und höchstens drei Sonderregeln, nur mit Premium
  'open.turn',
  'open.rules',
  // Aufmachen mit mehr Leuten, als an offenen Tischen sitzen dürfen (openSeats)
  'open.seats',
  // Shithead
  'sh.swapOver',
  'sh.swapping',
  'sh.noFour',
  'sh.winClosed',
  'sh.blindOnly',
  'sh.bombWin',
  'sh.bombLate',
  'sh.cutOff',
  'sh.winLock',
  'sh.handFirst',
  'sh.noFit',
  'sh.pileEmpty',
  'sh.blindLast',
  // Zusatzregel „Vom Stapel probieren“ (2.33)
  'sh.luckOff',
  'sh.luckEmpty',
  // Durak
  'dk.defending',
  'dk.notLead',
  'dk.rankNotOnTable',
  'dk.passed',
  'dk.passedTake',
  'dk.room',
  'dk.transferOff',
  'dk.notDefender',
  'dk.transferLate',
  'dk.taking',
  'dk.tableEmpty',
  'dk.transferRank',
  'dk.nextShort',
  'dk.pairGone',
  'dk.beaten',
  'dk.noBeat',
  'dk.allBeaten',
  'dk.leadFirst',
  'dk.openCards',
  'dk.noTarget',
  'dk.pickPair',
  'dk.oneCard',
  // Ziehen: verteidigen auf die freie Tischfläche, wenn nicht genau ein offener Angriff passt (nur aus dropOf)
  'dk.dropPair',
  // Zusatzregeln (2.33): Nachbarn, Trumpf zeigen, Trumpfsechs tauschen
  'dk.notNear',
  'dk.showOff',
  'dk.showNone',
  'dk.shown',
  'dk.sixOff',
  'dk.sixNone',
  'dk.sixGone',
  // Schummeln (2.35): `dk.cheat` sagt beim ersten Tipp, was der zweite tut
  'dk.cheat',
  'dk.cheatOff',
  'dk.cheatStake',
  'dk.look',
  'dk.off',
  'dk.hush',
  'dk.ownCard',
  // Cabo
  'cb.peekOver',
  'cb.pickTwo',
  'cb.peeking',
  'cb.drawn',
  'cb.pileNoCards',
  'cb.pileEmpty',
  'cb.deckEmpty',
  'cb.caboLate',
  'cb.called',
  'cb.drawFirst',
  'cb.mustSwap',
  'cb.noPeek',
  'cb.pickOwn',
  'cb.noSpy',
  'cb.pickOther',
  'cb.noBlind',
  'cb.pickPair',
  'cb.pickSwap',
  'cb.snapOff',
  // Schnappen mit `top`, aber oben liegt inzwischen eine andere Karte: kein Zug, keine Strafkarte
  'cb.snapLate',
  'cb.finishTurn',
  // Hausregeln aus Cambio (2.13)
  'cb.noKing',
  'cb.noTrade',
  'cb.kingGone',
  'cb.guarded',
  'cb.guardSelf',
  'cb.stealOff',
  'cb.pickGive',
  // Zusatzregel „Fremde Karten tauschen“ (2.33)
  'cb.amongOff',
  // Pasch (Plan Hub)
  'pa.noRoll',
  'pa.noRolls',
  'pa.allHeld',
  'pa.taken',
  'pa.noField',
  // Würfel-Index außerhalb 0 bis 4 oder doppelt (nur bei krummen Nachrichten, die Oberfläche schickt das nie)
  'pa.noDie',
  // Weitere Pasche als Joker: erst das passende obere Feld (`n` Augen), dann unten, erst danach 0 oben
  'pa.joker',
  'pa.jokerLow',
  'pa.stich',
  'pa.open',
  'pa.callFirst',
  'pa.called',
  'pa.callDone',
  'pa.noCall',
  'pa.order',
  // Nur in der Oberfläche (paWhy in src/ui/pasch/table.ts), der Gastgeber nimmt den Wurf an
  'pa.five',
  // Schocken. Den Würfel-Index gibt es nur bei krummen Nachrichten, die Oberfläche schickt ihn nie
  'sc.noRoll',
  'sc.noDie',
  'sc.fixed',
  'sc.onesOnly',
  'sc.allHeld',
  'sc.must',
  'sc.noSixes',
  // Nur in der Oberfläche (src/ui/schocken/logic.ts), solange die Becher hochgehen
  'sc.lift',
  // Rommé
  'ro.drawFirst',
  'ro.drawn',
  'ro.pileEmpty',
  'ro.pileLocked',
  'ro.noMeld',
  'ro.tooShort',
  'ro.sameSuit',
  'ro.setFull',
  'ro.aceMid',
  'ro.jokers',
  'ro.jokerPair',
  // `n`: so viele Punkte fehlen
  'ro.points',
  'ro.pure',
  'ro.addLate',
  'ro.noFit',
  'ro.jokerCard',
  'ro.jokerSet',
  'ro.jokerBack',
  'ro.keepOne',
  'ro.jokerDrop',
  'ro.sameCard',
  'ro.fixed',
  'ro.knockOff',
  'ro.knockLate',
  'ro.knockTurn',
  'ro.knockOwn',
  // Mau-Mau, `top` ist die oberste Karte, `s` die gewünschte Farbe
  'mm.noMatch',
  'mm.wish',
  'mm.jackJack',
  'mm.sevenOnly',
  'mm.sevenJack',
  'mm.sevenOff',
  'mm.eightOnly',
  'mm.drawnOnly',
  'mm.drawn',
  'mm.noKeep',
  'mm.noSit',
  'mm.pickSuit',
  'mm.noWish',
  'mm.lastSpecial',
  'mm.mauEarly',
  'mm.mauDone',
  'mm.mauLate',
  'mm.empty',
  // Bunt: `top` ist die oberste Karte, `f` die gewünschte Farbe (1 bis 4)
  'bu.noMatch',
  'bu.wish',
  'bu.penOnly',
  'bu.penFour',
  'bu.penOff',
  'bu.drawnOnly',
  'bu.drawn',
  'bu.noKeep',
  'bu.pickColor',
  'bu.noWish',
  'bu.pickSeat',
  'bu.noSwap',
  'bu.early',
  'bu.done',
  'bu.late',
  // `p` hat gerufen
  'bu.called',
  'bu.noCatch',
  'bu.empty',
  'bu.mustPlay',
  // Gier, `p` ist die gewählte Person
  'gi.empty',
  'gi.onlyPig',
  'gi.full',
  'gi.toast',
  'gi.serving',
  'gi.pickFirst',
  'gi.noPick',
  'gi.notIn',
  'gi.hasPig',
  'gi.selfPig',
  // Doppeltipp oder alte Vorwahl, die Oberfläche zeigt dazu nichts (showReject)
  'gi.stale',
  // Klingelstreich: ausgeschieden, vom Gastgeber gerade nicht angenommen (zeigt die Oberfläche nicht), Karten fliegen
  'gl.out',
  'gl.stale',
  'gl.wait',
  // Geklingelt ohne Folge: zu spät (`p` war schneller, um `n` ms), noch keine Karte offen, für dieses Bild schon geklingelt
  'gl.late',
  'gl.none',
  'gl.again',
  // Rausschmiss (raus-typen.ts). `ra.stale` zeigt die Oberfläche nicht
  'ra.open',
  'ra.roll',
  'ra.pick',
  'ra.six',
  'ra.gate',
  'ra.enter',
  'ra.clear',
  'ra.own',
  'ra.far',
  'ra.jump',
  'ra.zwang',
  'ra.fig',
  'ra.stale',
  // Schnautz
  'sz.chosen',
  'sz.dealerOnly',
  'sz.choosing',
  'sz.knocked',
  'sz.knockEarly',
  // Zusatzregel „Ohne Schieben“ (2.33)
  'sz.noPass',
  // Tipps
  'bet.closed',
  'bet.notDone',
  'bet.twice',
  'bet.targetDone',
  // Gastgeber weitergeben (W27): an sich selbst, an eine KI, an jemanden ohne Verbindung, an keinen Platz am Tisch
  'host.self',
  'host.bot',
  'host.offline',
  'host.unknown',
  // Abstimmen in der Lobby (W28): Der offene Tisch bleibt bei seinem Spiel
  'vote.fixed',
  // Herz des Abends (W40): an sich selbst, an eine KI, an niemanden des Abends
  'heart.self',
  'heart.bot',
  'heart.unknown',
  // Spielshow: Das Rad wählt, allein braucht es eine KI, neu drehen einmal je Show, kein Finale vor dem ersten Spiel,
  // nur privat und ohne Einsatz (in beide Richtungen), zwei Spiele bleiben auf dem Rad, nie kürzer als schon gespielt
  'show.game',
  'show.few',
  'show.spun',
  'show.early',
  'show.private',
  'show.least',
  'show.length',
  // Chat in der Lobby (W28): ein Wort aus der Liste für Namen
  'chat.word',
  // Einsatz am offenen Tisch (W37): steht seit dem Aufmachen fest
  'stake.fixed',
  // W100: Bereit geht um Coins nur mit Konto, los geht es erst, wenn alle bereit sind
  'stake.noAcc',
  'stake.wait',
  // Beitritt ohne Konto (Browser)
  'stake.app',
  // Beitritt so kurz vor dem festen Ende der Uhr, dass „Bereit“ nicht mehr zu schaffen ist
  'stake.soon',
  // Die App sagt, dass dieses Konto gerade nicht setzen kann (canStake): zu wenig Coins, gesperrt, Erstattung offen
  'stake.low',
  'stake.locked',
  'stake.refund',
  // Das Verzeichnis kennt die Konten am Tisch noch nicht, ohne könnte niemand setzen
  'stake.dir',
  // 2.30: Der Server kennt dieses Konto nicht an diesem Platz (src/net/beleg.ts)
  'stake.proof',
  // 2.30: Der Server lehnt den Tisch ab, um Coins geht es dort nicht weiter
  'stake.table',
  // 2.30: Der Einsatz kam nicht an, die KI hat den Platz (src/net/unpaid.ts)
  'stake.unpaid',
  /** W124: Noch ist nichts gegeben, erst kommen die Einsätze */
  'stake.pot',
  // Konto am Tisch mit Einsatz (W37): schon an einem anderen Platz, während der Partie fest
  'acc.taken',
  'acc.locked',
] as const;

export type RejectCode = (typeof REJECT_CODES)[number];

/** Flache Argumente: Zahlen, Platz-IDs, Kartencodes, GameKind. */
export type RejectArgs = Record<string, string | number>;

export interface Reject {
  e: RejectCode;
  a?: RejectArgs;
}

const CODE_SET: ReadonlySet<string> = new Set(REJECT_CODES);

export const isRejectCode = (s: unknown): s is RejectCode => typeof s === 'string' && CODE_SET.has(s);

/** Ablehnung bauen. Ohne Argumente bleibt `a` weg. */
export const rj = (e: RejectCode, a?: RejectArgs): Reject => (a ? { e, a } : { e });

export const isReject = (x: unknown): x is Reject =>
  !!x && typeof x === 'object' && isRejectCode((x as { e?: unknown }).e);

/** Der Grund aus der Phase. In `play` gibt es keinen, dann entscheidet die aufrufende Stelle. Geht auch auf der View. */
export function phaseReject(t: Table): Reject | null {
  switch (t.phase) {
    case 'lobby':
      return rj('any.notStarted');
    case 'choose': {
      const dealer = t.players[t.dealer]?.id;
      return dealer ? rj('sz.choosing', { p: dealer }) : rj('sz.choosing');
    }
    case 'swap':
      return rj('sh.swapping');
    case 'peek':
      return rj('cb.peeking');
    case 'pot':
      return rj('stake.pot');
    case 'end':
      return rj('any.roundOver');
    case 'over':
      return rj('any.over');
    case 'play':
      return null;
  }
}
