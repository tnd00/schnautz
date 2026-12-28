/*
 * Texte aus Ergebnisblatt (src/ui/render/result.ts), Zeichen vor dem Namen (marks.ts), Verlauf (log.ts) und dem
 * Fenster „Tisch“ hinter dem Punkt oben (netinfo.ts). Englischer Zwilling: ui-docs.en.ts.
 */
import { waitWho } from './status';

/** Liste mit „und“ vor dem letzten Namen */
export const listAnd = (a: string[]): string =>
  a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} und ${a[a.length - 1]}`;

/** Ergebnisblatt, Leiste bei „Tisch ansehen“ und Knöpfe, wenn nur noch KIs spielen */
export const RESULT = {
  newGame: 'Neue Partie',
  goOn: 'Weiter',
  nextRound: 'Nächste Runde',
  showResult: 'Ergebnis zeigen',
  showResultShort: 'Ergebnis',
  toLobby: 'Anderes Spiel',
  toLobbyShort: 'Wechseln',
  ffwdOn: '⏩ Die KIs spielen es aus.',
  ffwd: '⏩ Vorspulen',
  peek: 'Tisch ansehen',
  peekShort: 'Tisch',
  force: 'Nicht warten',
  forceShort: 'Los',
  again: 'Nochmal',
  rematch: '⚔️ Revanche',
  rematchAccept: 'Revanche annehmen',
  /** Gäste, wenn nur noch KIs spielen */
  botsOnly: (fast: boolean): string =>
    `Nur noch KIs im Spiel. ${fast ? 'Die KIs spielen es gleich aus.' : 'Der Gastgeber kann vorspulen.'}`,
  /** Blatt am Partieende: Vorne ist es niemand allein, in Durak und Shithead klein unter dem Verlierer mein Sieg */
  tieTop: 'Vorne liegen mehrere gleichauf',
  crownStays: 'Die Krone bleibt, wo sie ist.',
  youWin: 'Du gewinnst!',
  /** Wer noch tippen kann, `names` schon maskiert, „Du“ steht vorn, wenn ich es bin */
  me: 'Du',
  canBet: (names: string[], meBets: boolean): string => {
    const verb = names.length === 1 ? (meBets ? 'kannst' : 'kann') : meBets ? 'könnt' : 'können';
    return `${waitWho(names)} ${verb} noch tippen.`;
  },
  /** Revanche fordern, `vs` ist der maskierte Name des Siegers oder leer */
  rematchTip: (vs: string): string =>
    vs ? `Fordere ${vs} zum Duell, die nächste Partie entscheidet` : 'Duell, die nächste Partie entscheidet',
  rematchVs: (vs: string): string => `⚔️ Revanche${vs ? ` gegen ${vs}` : ''}`,
} as const;

/** Tippzeile im Blatt, Zahlen kommen schon geprüft */
export const BETS = {
  none: (what: string): string => `Ohne ${what} zählt kein Tipp.`,
  mineOk: (q: number, n: number): string =>
    `Richtig getippt! +${q} ${q === 1 ? 'Punkt' : 'Punkte'}` +
    (n ? `, wie ${n === 1 ? 'noch jemand' : `${n} andere`}.` : '.'),
  mineMiss: (n: number): string =>
    !n ? 'Dein Tipp lag daneben.' : `Daneben getippt, ${n === 1 ? 'jemand anders lag' : `${n} andere lagen`} richtig.`,
  one: (name: string): string => `${name} hat richtig getippt.`,
  many: (n: number): string => `${n} Leute haben richtig getippt.`,
  nobody: 'Niemand hat richtig getippt.',
} as const;

/** Zeichen vor dem Namen */
export const MARKS = {
  reigning: (loser: string): string => `Amtierender ${loser}`,
  caboKing: 'Amtierender Spicker-König',
  lastWin: 'Hat die letzte Partie gewonnen',
  dkc: 'So oft Durak gewesen',
  botTitle: 'KI-Platz',
  bot: 'KI',
  aim: (name: string): string => `Auf ${name} werfen`,
} as const;

/** Verlauf und Chat */
export const LOG_UI = {
  someone: 'Jemand',
  fab: 'Verlauf und Chat',
  fabNew: (n: number): string => `Verlauf und Chat, ${n > 9 ? 'mehr als 9' : n} neu`,
} as const;

/** Fenster „Einladen“ (src/ui/render/invite.ts), steht auch im Fenster „Tisch“. Zahlen kommen als fertiges HTML */
export const INVITE = {
  title: 'Freunde einladen',
  lead: 'Schick den Link oder sag den Code an, dann sitzt ihr am selben Tisch.',
  code: 'Tischcode',
  link: 'Einladungslink',
  copy: 'Link kopieren',
  share: 'Link teilen',
  full: 'Der Tisch ist gerade voll.',
  oneFree: 'Noch ein Platz frei.',
  free: (n: string): string => `Noch ${n} Plätze frei.`,
  /** `stuff` nennt, was der KI-Platz mitbringt (seatStuff), leer in der Lobby */
  bot: (stuff: string): string => `Wer jetzt kommt, übernimmt einen KI-Platz${stuff && ` ${stuff}`}.`,
} as const;

/** Fenster „Tisch“ mit Verbindung */
export const NETINFO = {
  state: {
    online: 'Verbunden',
    connecting: 'Verbinde…',
    reconnecting: 'Verbindung wird wiederhergestellt…',
    off: 'Getrennt',
  } as Record<string, string>,
  never: 'noch nie',
  justNow: 'gerade eben',
  ago: (s: number): string => `vor ${s} Sekunden`,
  quality: (ms: number): string => {
    if (ms < 120) return 'sehr gut';
    if (ms < 300) return 'gut';
    return ms < 800 ? 'etwas langsam' : 'langsam';
  },
  role: 'Rolle',
  roleHost: 'Du bist Gastgeber, alle sind direkt mit dir verbunden',
  /** `host` schon maskiert */
  roleGuest: (host: string): string => `Gast bei ${host}`,
  theHost: 'dem Gastgeber',
  rtt: 'Antwortzeit',
  pong: 'Letztes Lebenszeichen',
  left: 'gegangen, die KI spielt weiter',
  online: 'online',
  offline: 'offline',
  me: 'Du',
  title: 'Tisch',
  conn: 'Verbindung',
  lead: 'Ihr spielt direkt von Browser zu Browser, der Gastgeber hält den Tisch.',
  atTable: 'Am Tisch',
  bots: (n: number): string => `Dazu ${n === 1 ? 'eine KI' : `${n} KIs`}.`,
  version: 'Version',
} as const;
