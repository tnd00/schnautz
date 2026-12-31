/*
 * Kommen, Gehen, Zurück, Übernahme und fremde Zeit um als kurze Meldung am Tisch (src/ui/effects.ts).
 * Reiner Text ohne HTML, die Meldung setzt ihn als textContent. In der Lobby gibt es kein „samt Karten“.
 */
import type { GameKind } from '../../game/types';

/** Was beim Übernehmen eines Platzes mitkommt: bei Pasch der Block, sonst die Karten */
export const seatStuff = (g: GameKind): string =>
  g === 'pasch' ? 'samt Block' : g === 'schocken' ? 'samt Deckeln' : g === 'raus' ? 'samt Figuren' : 'samt Karten';

/** Zweiter Fall für „Platz von X“: Uschis Platz, Klaus' Platz, Max' Platz. */
export function genitive(name: string): string {
  const n = name.trim();
  if (!n) return n;
  return /(s|ß|x|z|ce)$/i.test(n) ? `${n}'` : `${n}s`;
}

export const SEAT = {
  /** Andere am Tisch und in der Lobby */
  takeover: (name: string, from: string) => `${name} setzt sich an ${genitive(from)} Platz.`,
  /** Wer selbst übernimmt, sieht es einmal nach der ersten Ansicht */
  takeoverSelf: (from: string, g: GameKind) => `Du übernimmst ${genitive(from)} Platz ${seatStuff(g)}.`,
  /** `pay` (2.30): Der Einsatz kam nicht an */
  tobot: (name: string, pay?: true) =>
    pay
      ? `Der Einsatz von ${name} ist nicht angekommen, die KI spielt weiter.`
      : `${name} ist gegangen, die KI spielt weiter.`,
  back: (name: string) => `${name} ist zurück.`,
  backSelf: 'Du bist zurück an deinem Platz.',
  /** Inzwischen kamen Züge der KI an diesem Platz dazu */
  backPlayed: 'Du bist zurück. Die KI hat für dich gespielt.',
  join: (name: string) => SEAT.joined(name, 1),
  /** Mehrere auf einmal, `names` schon verbunden („Lena und Tom“) */
  joined: (names: string, n: number) => `${names} ${n === 1 ? 'sitzt' : 'sitzen'} jetzt mit am Tisch.`,
  left: (names: string, n: number) => `${names} ${n === 1 ? 'ist' : 'sind'} gegangen.`,
  /** Der Gastgeber wirft in der Lobby jemanden raus, `me` heißt, ich bin der Gastgeber */
  kick: (name: string, _me: boolean, out: string) => `${name} wirft ${out} raus. Tschüss!`,
  /** W100: nicht rechtzeitig bereit an einem Tisch mit Einsatz */
  slow: (out: string) => `${out} war nicht rechtzeitig bereit und ist raus.`,
  /** 2.30: Der Server lehnt den Tisch ab */
  table: (out: string) => `${out} ist raus, hier kann es gerade nicht um Coins gehen.`,
  /** Fremde Zeit um, klein mit leisem Ton */
  timeout: (name: string) => `⏰ Zeit um, die KI spielt einmal für ${name}.`,
  /** Eigene Zeit um bei Durak, wenn die KI nur gepasst hat */
  timeoutPassSelf: '⏰ Zeit um, die KI hat für dich gepasst.',
  /** Eigene Zeit um als große Meldung */
  timeoutTitle: 'Zeit um!',
  /** Ohne Zahl: Wer länger weg war, sieht nach der Rückkehr eine Meldung für mehrere Züge */
  timeoutSub: 'Die KI hat für dich gespielt.',
  timeoutPeekSub: 'Die KI hat dir zwei Karten gezeigt.',
  /** W27: neuer Gastgeber, ohne Geschlecht („Mia übernimmt den Tisch“) */
  host: (name: string) => `${name} übernimmt den Tisch.`,
  hostSelf: 'Du übernimmst den Tisch. Starten und Einstellungen liegen jetzt bei dir.',
  /** Nach einem Absturz mitten in der Partie */
  hostLost: (name: string) => `${name} übernimmt den Tisch, die Partie ist abgebrochen.`,
  hostLostSelf: 'Du übernimmst den Tisch, die Partie ist abgebrochen.',
  /** Nach einem Absturz ohne vorige Ansicht (Rückkehr des alten Gastgebers, neu geladen) */
  hostBack: (name: string) => `${name} hat den Tisch übernommen, du sitzt wieder mit am Tisch.`,
  /** Von Hand weitergegeben, aber der Nachfolger hat nicht bestätigt */
  handFailed: (name: string) => `Die Übergabe an ${name} hat nicht geklappt, du bleibst Gastgeber.`,
  /** Rückfrage beim Verlassen: mit Nachfolger, in der Partie spielt die KI weiter, ohne Nachfolger wird aufgelöst */
  leaveTo: (name: string, playing: boolean) =>
    `Tisch verlassen? ${name} übernimmt den Tisch${playing ? ', die KI spielt für dich weiter' : ''}.`,
  /** Um Coins, mitten in der Partie und selbst gesetzt */
  leaveStakeTo: (name: string, n: number) =>
    `Tisch verlassen? ${name} übernimmt den Tisch. Deine ${n.toLocaleString('de')} Coins Einsatz sind dann weg.`,
  close: 'Tisch auflösen? Dann ist der Tisch für alle zu.',
  /** Um Coins, solange noch alle setzen: Der Server zahlt jeden Einsatz zurück */
  closeStake:
    'Tisch auflösen? Dann ist der Tisch für alle zu. Die Einsätze kommen zurück, das kann bis zu zwei Stunden dauern.',
  /** Um Coins, vom Geben bis zum Ergebnis: Auflösen zählt wie „Zur Lobby“ (Frage 89) */
  closeStakeLost: (n: number) =>
    `Tisch auflösen? Deine ${n.toLocaleString('de')} Coins Einsatz sind dann weg. Wer noch mitspielt, bekommt den eigenen Einsatz zurück. Der Tisch ist für alle zu.`,
  /** Q36: Haben genau zwei gesetzt, gewinnt dann die andere Person */
  closeStakeTwo: (n: number) =>
    `Tisch auflösen? Deine ${n.toLocaleString('de')} Coins Einsatz sind dann weg und dein Gegenüber gewinnt. Der Tisch ist für alle zu.`,
  /** Dasselbe, wenn alle anderen selbst gegangen sind */
  closeStakeGone: (n: number) =>
    `Tisch auflösen? Deine ${n.toLocaleString('de')} Coins Einsatz sind dann weg. Spielst du zu Ende, gewinnst du.`,
  /** Platzmenü des Gastgebers */
  handBtn: 'Gastgeber weitergeben',
  handAsk: (name: string) => `Gastgeber an ${name} weitergeben? Dann startet ${name} die Partien.`,
  handOk: 'Weitergeben',
  /** Rauswerfen in der Lobby, mit Rückfrage */
  kickAsk: (name: string) => `${name} rauswerfen? An diesen Tisch kommt ${name} nicht mehr zurück.`,
  kickOk: 'Rauswerfen',
} as const;

/** W28: Chat, Abstimmen und Reaktionen in der Lobby (src/ui/render/lobby.ts) */
export const LOBBY_TALK = {
  placeholder: 'Schreib was…',
  send: 'Senden',
  quick: 'Kurzspruch senden',
  /** Steht nur der eigene Platz nicht im Bild (Handy, Reiter Spiel), kommt die Nachricht als Toast */
  toast: (name: string, text: string) => `${name}: ${text}`,
  vote: (game: string) => `Für ${game} stimmen`,
  unvote: (game: string) => `Stimme für ${game} zurücknehmen`,
  votes: (n: number) => (n === 1 ? 'eine Stimme' : `${n} Stimmen`),
  aimMe: 'Reaktion senden',
  aimOther: (name: string) => `Auf ${name} werfen`,
} as const;
