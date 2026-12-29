/*
 * Texte aus Oberflächen-Dateien am Tisch: Würfe, Soundboard, Reaktionsmenü, Menü ⋯, Kopfzeile und Rückfragen.
 * Englischer Zwilling: ui-sheets.en.ts, gleiche Schlüssel und Stelligkeit halten.
 */
import type { TossApp, TossItem } from '../../game/types';

export interface TossText {
  hit: string;
  title: string;
  ask: string;
  btn: string;
  on: string;
}

/** Wurfdinge: Treffer-Satz (mit „dich“ oder „dir“, siehe ui-sheets-say.ts), Spur, Frage, Knopf und Ziel */
export const TOSS_TEXT: Readonly<Record<Exclude<TossItem, TossApp>, TossText>> = {
  tomato: {
    hit: 'wirft eine Tomate auf dich',
    title: 'Tomate von',
    ask: 'Tomate auf wen?',
    btn: 'Tomate werfen',
    on: 'Tomate auf',
  },
  egg: { hit: 'wirft ein Ei auf dich', title: 'Ei von', ask: 'Ei auf wen?', btn: 'Ei werfen', on: 'Ei auf' },
  poo: {
    hit: 'wirft einen Kackhaufen auf dich',
    title: 'Kackhaufen von',
    ask: 'Kackhaufen auf wen?',
    btn: 'Kackhaufen werfen',
    on: 'Kackhaufen auf',
  },
  crown: { hit: 'krönt dich', title: 'Gekrönt von', ask: 'Wen krönst du?', btn: 'Krone aufsetzen', on: 'Krone für' },
  heart: {
    hit: 'wirft dir ein Herz zu',
    title: 'Herz von',
    ask: 'Herz für wen?',
    btn: 'Herz zuwerfen',
    on: 'Herz für',
  },
  bunny: {
    hit: 'schickt dir einen Hasen',
    title: 'Hase von',
    ask: 'Hase zu wem?',
    btn: 'Hasen schicken',
    on: 'Hase zu',
  },
  gummihuhn: {
    hit: 'wirft ein Gummihuhn auf dich',
    title: 'Gummihuhn von',
    ask: 'Gummihuhn auf wen?',
    btn: 'Gummihuhn werfen',
    on: 'Gummihuhn auf',
  },
  konfetti: {
    hit: 'wirft Konfetti auf dich',
    title: 'Konfetti von',
    ask: 'Konfetti für wen?',
    btn: 'Konfetti werfen',
    on: 'Konfetti für',
  },
  wasserbombe: {
    hit: 'wirft eine Wasserbombe auf dich',
    title: 'Wasserbombe von',
    ask: 'Wasserbombe auf wen?',
    btn: 'Wasserbombe werfen',
    on: 'Wasserbombe auf',
  },
  torte: {
    hit: 'wirft dir eine Torte ins Gesicht',
    title: 'Torte von',
    ask: 'Torte auf wen?',
    btn: 'Torte werfen',
    on: 'Torte auf',
  },
  schneeball: {
    hit: 'wirft einen Schneeball auf dich',
    title: 'Schneeball von',
    ask: 'Schneeball auf wen?',
    btn: 'Schneeball werfen',
    on: 'Schneeball auf',
  },
  pokal: {
    hit: 'überreicht dir den Pokal',
    title: 'Pokal von',
    ask: 'Wer bekommt den Pokal?',
    btn: 'Pokal überreichen',
    on: 'Pokal für',
  },
};

/** Zeichen und Name je Klang, `short` steht auf schmalen Knöpfen (am PC 50 px, Sechserreihe im Ergebnisblatt) */
export const SOUND_META: Readonly<Record<string, { icon: string; label: string; short?: string }>> = {
  horn: { icon: '📯', label: 'Tröte' },
  roll: { icon: '🥁', label: 'Wirbel' },
  ooh: { icon: '😮', label: 'Uuuh' },
  clap: { icon: '👏', label: 'Applaus' },
  sad: { icon: '😢', label: 'Wah wah' },
  crick: { icon: '🦗', label: 'Grillen' },
  tusch: { icon: '🎉', label: 'Tusch' },
  kuhglocke: { icon: '🐮', label: 'Kuhglocke' },
  trommelwirbel: { icon: '💨', label: 'Furzkissen', short: 'Furz' },
  trompete: { icon: '🎺', label: 'Trompete' },
  buh: { icon: '👎', label: 'Buh' },
  chor: { icon: '😇', label: 'Chor' },
  gong: { icon: '🔔', label: 'Gong' },
};

export const UI_TEXT = {
  toss: {
    /** Eigener Name an Flug und Treffer */
    me: 'Du',
    /** „Tomate von dir“, nie „von Du“ */
    byMe: 'dir',
    /** Emotes ohne eigenes Zeichen, auf ihrem Knopf vorgelesen */
    pic: { feuerwerk: 'Feuerwerk', asse: 'Brennende Asse', joker: 'Joker' } as Readonly<Record<string, string>>,
    own: 'Reaktion senden',
    at: (name: string) => `Auf ${name} werfen`,
    emote: (what: string) => `Reaktion ${what}`,
  },
  sb: {
    unlock: 'Tippe kurz auf den Tisch, dann hörst du die Sounds.',
    play: (label: string) => `Klang ${label} abspielen`,
  },
  emo: {
    tabs: { emo: 'Reaktionen', snd: 'Klänge', toss: 'Werfen' },
    close: 'Menü schließen',
    back: 'Zurück',
    none: 'Gerade ist niemand zu sehen.',
    dialog: 'Reaktionen, Klänge und Werfen',
  },
  /** KI-Zeichen vor dem Namen */
  bot: 'KI',
  menu: { close: 'Tisch auflösen', leave: 'Tisch verlassen' },
  frame: {
    rules: 'Regeln',
    rulesSpecial: 'Regeln, mit Sonderregeln',
    online: 'verbunden',
    off: 'getrennt',
    wait: 'verbinde',
    waitDots: 'verbinde…',
    net: (code: string, state: string) => `${code ? `Tisch ${code}, ` : ''}${state}. Tisch und Verbindung ansehen`,
    copied: 'Link kopiert. Jetzt einfach verschicken.',
    copiedBtn: 'Kopiert!',
    copyBtn: 'Link kopieren',
    turn: '● Du bist dran',
    tabEnd: 'Online',
  },
  lazyFail: 'Das Fenster ließ sich nicht laden, bitte noch einmal tippen.',
  ask: {
    cancel: 'Abbrechen',
    bets: 'Tipps verfallen.',
    stake: 'Hinschmeißen kostet dich deinen Einsatz. Wer noch mitspielt, bekommt den eigenen zurück. Trotzdem?',
    /** Q36: Haben genau zwei gesetzt, gewinnt beim Abbruch die andere Person */
    stakeTwo: 'Hinschmeißen kostet dich deinen Einsatz und dein Gegenüber gewinnt. Trotzdem?',
    /** Solange noch alle setzen (Phase pot) */
    stakeBack:
      'Die Partie hat noch nicht begonnen. Die Einsätze kommen zurück, das kann bis zu zwei Stunden dauern. Trotzdem abbrechen?',
    noShithead: 'Partie ohne Shithead beenden?',
    noDurak: 'Partie ohne Durak beenden?',
    noWinner: 'Partie ohne Sieger beenden?',
    noKing: 'Partie ohne Spicker-König beenden?',
    toLobby: 'Partie beenden und zurück zur Spielauswahl?',
    toLobbyOk: 'Ja, beenden',
    restartOk: 'Ja, neue Partie',
    leaveGame: 'Tisch verlassen? Die KI spielt für dich weiter, später kannst du an deinen Platz zurück.',
    /** Um Coins kommt man an den eigenen Platz nicht zurück, der Einsatz ist nur weg, wenn man selbst gesetzt hat */
    leaveCoins: 'Tisch verlassen? Die KI spielt für dich zu Ende.',
    leaveStake: (n: number) =>
      `Tisch verlassen? Deine ${n.toLocaleString('de')} Coins Einsatz sind dann weg, die KI spielt für dich zu Ende.`,
    leaveSure: 'Tisch wirklich verlassen?',
    leaveOk: 'Verlassen',
    closeOk: 'Auflösen',
  },
} as const;
