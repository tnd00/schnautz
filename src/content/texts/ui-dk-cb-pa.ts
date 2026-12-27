/*
 * Durak am Tisch: Texte, die vorher direkt in src/ui/render/durak.ts und src/ui/durak/effects.ts standen (Englisch am
 * Tisch, Weg A). Durak liegt im Einstiegsstück, deshalb stehen die Texte von Spicker und Pasch nicht hier, sondern in
 * ihren nachgeladenen Modulen (CB_UI in status-cb.ts, PA_UI in pasch-say.ts). Namen kommen schon maskiert.
 */

export const DK_UI = {
  /** Titel am offenen Trumpf */
  trump: 'Trumpf',
  /** Leerer Stapel zeigt das Trumpfzeichen, „Trumpf Herz“ */
  trumpOf: (suit: string): string => `Trumpf ${suit}`,
  /** Überschrift der Mitte, `sym` ist das Zeichen als HTML */
  cap: (sym: string, suit: string): string => `Trumpf ${sym} ${suit}`,
  deckLeft: 'Karten zum Nachziehen',
  deck: 'Nachziehstapel',
  bitoTitle: 'Bito, abgewehrte Karten',
  /** Zeile unter dem Angriff */
  upTo: (n: number): string => `Bis zu ${n} ${n === 1 ? 'Karte' : 'Karten'}`,
  /** „Lena nimmt auf · noch 2 dazu“, `who` als HTML */
  takeInfo: (who: string, me: boolean, room: number): string =>
    `${who} ${me ? 'nimmst' : 'nimmt'} auf · ${room ? `noch ${room} dazu` : 'voll'}`,
  room: (n: number): string => `Platz für ${n}`,
  full: 'voll',
  over: 'Vorbei',
  attackHere: 'Hier wird angegriffen',
  /** Knöpfe */
  btn: {
    attack: 'Angreifen',
    add: 'Nachlegen',
    pass: 'Passen',
    passed: 'Gepasst ✓',
    beat: 'Schlagen',
    take: 'Aufnehmen',
    /** Unter dem Stapel, wenn ich den kleinsten Trumpf tauschen kann */
    swap: 'Tauschen',
  },
  /** Titel des Ergebnisblatts mit dem Durak, `name` als HTML */
  sheetTitle: (name: string, me: boolean): string =>
    me ? 'Du bist der <span class="r">Durak!</span>' : `${name} ist der <span class="r">Durak!</span>`,
  tieLead: 'Die Letzten sind gleichzeitig fertig geworden. Diesmal gibt es keinen Durak.',
  /** Trumpffarben als Wort im Nominativ */
  suit: { C: 'Kreuz', S: 'Pik', H: 'Herz', D: 'Karo' } as Readonly<Record<string, string>>,
  /** Wen etwas trifft, aus meiner Sicht */
  whom: 'dich',
  /** Mit wem ich mir den Platz teile */
  withMe: 'dir',
  /** Ich in einer Liste von Namen */
  me: 'Du',
  /** Ziel beim Weiterschieben, wenn der Name fehlt */
  nextOne: 'den Nächsten',
  dealTitle: (suit: string): string => `Trumpf ist ${suit}`,
  dealPrevMe: 'Du warst zuletzt Durak. Rate mal, wer zuerst angegriffen wird.',
  dealPrev: (name: string): string => `${name} war zuletzt Durak und wird zuerst angegriffen.`,
  /** Niemand hat Trumpf: „das Los entscheidet: Lena greift dich an.“ */
  dealRandom: (att: string, me: boolean, def: string): string =>
    `Niemand hat Trumpf, das Los entscheidet: ${att} ${me ? 'greifst' : 'greift'} ${def} an.`,
  dealLow: (att: string, me: boolean, def: string): string =>
    `${att} ${me ? 'hast' : 'hat'} den kleinsten Trumpf und ${me ? 'greifst' : 'greift'} ${def} an.`,
  /** `shown` ist der Trumpf, der zum Weiterschieben nur gezeigt wurde */
  pushes: (to: string, shown?: string): { text: string; mine: string } => ({
    text: shown ? `zeigt ${shown} und schiebt an ${to}` : `schiebt weiter an ${to}`,
    mine: shown ? `zeigst ${shown} und schiebst an ${to}` : `schiebst weiter an ${to}`,
  }),
  /** Kleinster Trumpf gegen die Karte unter dem Stapel */
  swapped: (give: string, got: string): { text: string; mine: string } => ({
    text: `tauscht ${give} gegen ${got}`,
    mine: `tauschst ${give} gegen ${got}`,
  }),
  pickup: (n: number): { text: string; mine: string } => {
    const c = `${n} ${n === 1 ? 'Karte' : 'Karten'}`;
    return { text: `nimmt ${c}`, mine: `nimmst ${c}` };
  },
  bito: { text: 'wehrt alles ab', mine: 'wehrst alles ab' },
  bitoBig: (name: string, me: boolean): string => `Bito! ${name} ${me ? 'wehrst' : 'wehrt'} alles ab.`,
  bitoSub: (n: number): string => `${n} Karten gehen auf den Bito-Stapel.`,
  /** Schummeln: beim Schummeln erwischt, `to` ist der Name oder „dich“ */
  caughtTitle: 'Ertappt!',
  caught: (to: string, card: string): { text: string; mine: string } => ({
    text: `erwischt ${to} mit ${card}`,
    mine: `erwischst ${to} mit ${card}`,
  }),
  caughtSub: (by: string, byMe: boolean, to: string, card: string): string =>
    `${by} ${byMe ? 'hast' : 'hat'} ${to} mit ${card} erwischt.`,
  /** Schummeln: Die Karte lag zu Recht da */
  accused: (to: string): { text: string; mine: string } => ({
    text: `beschuldigt ${to}. Alles sauber`,
    mine: `beschuldigst ${to}. Alles sauber`,
  }),
  out: (place: number): { text: string; mine: string } => ({
    text: `ist fertig auf Platz ${place}`,
    mine: `bist fertig auf Platz ${place}`,
  }),
  outTitle: (name: string, me: boolean): string => `${name} ${me ? 'bist' : 'ist'} fertig!`,
  place: (n: number): string => `Platz ${n}.`,
  noDurak: 'Diesmal gibt es keinen Durak.',
} as const;
