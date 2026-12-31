/*
 * Ansagen und Hinweise am Pasch-Tisch (src/ui/pasch/say.ts), gleiche Stellen und Stufen wie bei den Kartenspielen.
 * Sätze mit `text` stehen ohne Namen, emit setzt Name oder „Du“ davor (`mine` ist die Du-Form). Namen in `sub` kommen
 * schon maskiert aus der Oberfläche.
 */

export const PA_SAY = {
  pasch: { text: 'würfelt einen Pasch!', mine: 'würfelst einen Pasch!' },
  large: { text: 'würfelt eine große Straße!', mine: 'würfelst eine große Straße!' },
  full: { text: 'würfelt ein Full House', mine: 'würfelst ein Full House' },
  stich: 'Stechen!',
  last: 'Letzte Runde!',
  again: 'Wieder gleich! Noch eine Runde Stechen.',
  /** Mit Ansage, einmal je Seitenaufruf nach dem ersten eigenen Wurf */
  callFirst: 'Erst ein Feld ansagen, dann weiterwürfeln. Oder gleich eintragen.',
  /** Würfel fällt vom Tisch, die Augen kommen danach vom Nachwerfen */
  drop: { text: 'lässt einen Würfel vom Tisch fallen', mine: 'lässt einen Würfel vom Tisch fallen' },
  /** Erklärung, wenn iOS gleich nach den Bewegungsdaten fragt */
  motion: 'Zum Würfeln per Schütteln fragt dein Handy gleich nach Bewegungsdaten.',
  /** W125: Geschüttelt, ohne seit der Landung einen Würfel gehalten zu haben. Auch als Fehler an die App */
  shakeLock: 'Dein Wurf bleibt liegen. Weiter geht es mit einem Tipp auf den Becher.',
} as const;

/** „trägt 25 bei Full House ein“, `f` der Feldname */
export const paScored = (pts: number, f: string): { text: string; mine: string } => ({
  text: `trägt ${pts} bei ${f} ein`,
  mine: `trägst ${pts} bei ${f} ein`,
});

export const paStrike = (f: string): { text: string; mine: string } => ({
  text: `streicht ${f}`,
  mine: `streichst ${f}`,
});

/** Serviert, eine Kombination gleich im ersten Wurf: „serviert Full House für 30 Punkte!“ */
export const paServedSay = (pts: number, f: string): { text: string; mine: string } => ({
  text: `serviert ${f} für ${pts} Punkte!`,
  mine: `servierst ${f} für ${pts} Punkte!`,
});

/** Pech: drei Würfe und nichts Gescheites */
export const paNothingSay = {
  text: 'hat nach drei Würfen nichts Gescheites',
  mine: 'hast nach drei Würfen nichts Gescheites',
};

/** Pech: mickrige Chance, „trägt mickrige 9 bei Chance ein“ */
export const paTinySay = (pts: number, f: string): { text: string; mine: string } => ({
  text: `trägt mickrige ${pts} bei ${f} ein`,
  mine: `trägst mickrige ${pts} bei ${f} ein`,
});

export const paBonusSay = (n: number): { text: string; mine: string } => ({
  text: `knackt den Bonus, ${n} obendrauf!`,
  mine: `knackst den Bonus, ${n} obendrauf!`,
});

/** Weiterer Pasch als Joker: „setzt noch einen Pasch als Joker ein, 50 obendrauf!“ (Du-Form klingt gleich) */
export const paJokerSay = (n: number): { text: string } => ({
  text: `setzt noch einen Pasch als Joker ein, ${n} obendrauf!`,
});

/** Führungswechsel, hinter dem Eintrag: „trägt 25 bei Full House ein und führt jetzt mit 143“ */
export const paLeadSay = (pts: number, chase: boolean): { text: string; mine: string } =>
  chase
    ? { text: `holt auf und führt jetzt mit ${pts}`, mine: `holst auf und führst jetzt mit ${pts}` }
    : { text: `führt jetzt mit ${pts}`, mine: `führst jetzt mit ${pts}` };

/** Stechwurf: „sticht mit 23“ */
export const paStichRoll = (n: number): { text: string; mine: string } => ({
  text: `sticht mit ${n}`,
  mine: `stichst mit ${n}`,
});

/** Anwurf: „wirft mit 17 an“ */
export const paOpenRoll = (n: number): { text: string; mine: string } => ({
  text: `wirft mit ${n} an`,
  mine: `wirfst mit ${n} an`,
});

/** Anwürfeln entschieden: „fängt mit 24 an!“ */
export const paOpenFirst = (n: number): { text: string; mine: string } => ({
  text: `fängt mit ${n} an!`,
  mine: `fängst mit ${n} an!`,
});

/** Anwürfeln gleichauf: „Gleichstand bei 21! Du und Lena werft nochmal.“, `names` schon verbunden */
export const paOpenTie = (names: string, n: number, me: boolean): string =>
  `Gleichstand bei ${n}! ${names} ${me ? 'werft' : 'werfen'} nochmal.`;

/** Mit Ansage: „sagt Full House an“ */
export const paCallSay = (f: string): { text: string; mine: string } => ({
  text: `sagt ${f} an`,
  mine: `sagst ${f} an`,
});

/** Angesagt und verfehlt: „sagt Full House an und muss es streichen“ */
export const paCallMiss = (f: string): { text: string; mine: string } => ({
  text: `sagt ${f} an und muss es streichen`,
  mine: `sagst ${f} an und musst es streichen`,
});

/**
 * Unter „Stechen!“: „Du und Lena liegt gleichauf bei 212. Wer die meisten Augen würfelt, gewinnt.“, `me`: Du ist dabei,
 * `low`: Wenigste Punkte gewinnen
 */
export const paStichGo = (names: string, pts: number, me: boolean, low: boolean): string =>
  `${names} ${me ? 'liegt' : 'liegen'} gleichauf bei ${pts}. Wer die ${low ? 'wenigsten' : 'meisten'} Augen würfelt, gewinnt.`;

/** Bis zu diesem Abstand ist eine Führung knapp */
export const PA_CLOSE = 10;

/**
 * Wer vorn liegt, unter „Letzte Runde!“ und bei Halbzeit. `lead` schon maskiert („Lena“ oder „Du“), `next` der
 * Name dahinter, `gap` der Abstand. Bei Gleichstand vorn sind `lead` mehrere verbundene Namen und `gap` 0, `me` heißt
 * dann, dass „Du“ dabei ist („Du und Lena liegt gleichauf“).
 */
export function paLeadLine(lead: string, me: boolean, pts: number, gap: number, next: string): string {
  if (!gap) return `${lead} ${me ? 'liegt' : 'liegen'} gleichauf vorn mit ${pts}.`;
  const has = me ? 'führst' : 'führt';
  if (gap <= PA_CLOSE) return `Knapp! ${lead} ${has} mit ${pts}, nur ${gap} vor ${next}.`;
  return `${lead} ${has} mit ${pts}, ${gap} vor ${next}.`;
}

/** Halbzeit, kleiner Hinweis in der Spielfläche */
export const paHalf = (line: string): string => `Halbzeit! ${line}`;

/**
 * Hinweis zum Würfeln am Anfang jedes eigenen Zugs. `first` ist deutlicher (einmal je Seitenaufruf), danach kurz.
 * `how`: Touch mit Bewegungsdaten, Touch ohne, Maus.
 */
export function paRollHint(
  how: 'shake' | 'touch' | 'mouse',
  first: boolean,
  s: 'stich' | 'open' | null,
  now = '',
): string {
  const head = s === 'stich' ? 'Du stichst! ' : s === 'open' ? 'Du wirfst an! ' : '';
  // Von oben nach unten: welches Feld diesmal zählt
  const tail = now ? (first ? ` Dran ist das Feld ${now}.` : `, Feld ${now}`) : '';
  if (how === 'mouse')
    return head + (first ? 'Zieh vom Becher zur Mitte oder klick ihn an.' : 'Ziehen oder klicken') + tail;
  if (how === 'shake')
    return head + (first ? 'Wisch vom Becher zur Mitte oder schüttel das Handy.' : 'Wischen oder schütteln') + tail;
  return head + (first ? 'Wisch vom Becher zur Mitte oder tipp ihn an.' : 'Wischen oder tippen') + tail;
}

/** „trägt 29 bei Dreierpasch ein, holt auf und führt jetzt mit 32“, ohne Aufholen mit „und“ */
export const paScoredLead = (scored: string, lead: string, chase: boolean): string =>
  `${scored}${chase ? ',' : ' und'} ${lead}`;

/** Satz unter der Siegerzeile nach dem Stechen, `name` schon maskiert, `others` die verbundenen Summen */
export function paStichNote(
  rounds: number,
  name: string,
  me: boolean,
  total: number,
  sum: number,
  others: string,
): string {
  const head = rounds > 1 ? `Nach ${rounds} Runden Stechen` : 'Das Stechen';
  const who = me ? 'gewinnst du' : `gewinnt ${name}`;
  return `Gleichstand bei ${total} Punkten. ${head} ${who} mit ${sum} zu ${others}.`;
}

/**
 * Texte, die vorher direkt in src/ui/pasch (Tisch, Blatt, fremder Block, Zeremonie) standen (Englisch am Tisch,
 * Weg A). Sie stehen hier statt in ui-dk-cb-pa.ts, weil Pasch nachlädt und Durak im Einstiegsstück liegt.
 */
export const PA_UI = {
  /** Ich in einer Liste von Namen und als Ziel nach „vor“ */
  me: 'Du',
  toMe: 'dir',
  /** Feldname fehlt */
  aField: 'ein Feld',
  /** Wort der Zeremonie */
  winner: 'Sieger',
  points: (n: number): string => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`,
  /** Würfel für den Vorleser, `n` 0 vor dem ersten Wurf */
  die: (n: number, held: boolean): string =>
    n ? `Würfel ${n}${held ? ', gehalten' : ''}` : 'Würfel, noch nicht geworfen',
  open: 'Anwürfeln',
  stich: 'Stechen',
  roll: 'Würfeln',
  /** Verb nach dem Namen auf dem Becher */
  verb: { open: 'wirft an', stich: 'sticht', roll: 'würfelt' },
  stichWin: 'Stechen um den Sieg',
  /** „Stechen, Runde 2“ */
  capRound: (word: string, r: number): string => `${word}, Runde ${r}`,
  openWho: 'Anwürfeln, wer beginnt?',
  meBegins: 'Du beginnst',
  begins: (name: string): string => `${name} beginnt`,
  over: 'Partie vorbei',
  /** Im Stechen noch ohne Wurf */
  pending: 'noch offen',
  sayOpen: (cap: string, sums: string): string => `${cap}, beim Anwürfeln ${sums}`,
  thrown: 'Geworfen',
  held: 'Gehalten',
  heldLbl: 'gehalten',
  /** Letzter Eintrag an der Kachel, gestrichen */
  struck: (f: string): string => `${f} gestrichen`,
  notIn: 'spielt nicht mit',
  ai: 'KI',
  seatPts: (pts: string, done: number, all: number): string => `${pts}, ${done} von ${all} Feldern`,
  seatCall: (f: string): string => `sagt ${f} an`,
  seatLast: (last: string): string => `zuletzt ${last}`,
  /** Großer Vorschlag (Block zu) für den Vorleser */
  fieldSay: (name: string, called: boolean, pts: number | null): string =>
    `${name}${called ? ', angesagt' : ''}, ${pts != null ? `möglich ${pts}` : 'frei'}`,
  /** Feld im offenen Block für den Vorleser */
  tile: {
    set: (name: string, n: number, max: number): string => `${name}, eingetragen ${n} von ${max}`,
    struck: (name: string): string => `${name}, gestrichen`,
    call: (name: string, pts: number, max: number): string => `${name} ansagen, gerade ${pts} von ${max}`,
    can: (name: string, called: boolean, pts: number, max: number): string =>
      `${name}${called ? ', angesagt' : ''}, möglich ${pts} von ${max}`,
    lock: (name: string): string => `${name}, gesperrt`,
    free: (name: string, max: number): string => `${name}, frei, bis ${max}`,
  },
  /** Weitere Pasche am Feld Pasch */
  more: (x: number): string => `weitere Pasche ${x}`,
  /** Dasselbe als Anfang für den Vorleser vor „+2“ */
  moreSr: 'weitere Pasche',
  /** Vorleser vor dem Höchstwert eines freien Felds im fremden Block, dahinter folgt die Zahl */
  freeTo: 'frei, bis',
  calledSr: 'angesagt:',
  myBlock: 'Dein Block',
  myBlockCall: 'Dein Block, Feld ansagen',
  callMode: '📣 Feld ansagen',
  callBack: 'Lieber eintragen',
  upper: 'Oben',
  lower: 'Unten',
  entered: 'Eingetragen',
  best: 'Beste freie Felder',
  /** Steht auch unter dem Zug von anderen, deshalb immer mit „Du“ */
  bonusDone: (n: number): string => `Du hast den Bonus, ${n} obendrauf`,
  bonusWay: (up: number, at: number, n: number): string => `Du hast oben ${up} von ${at} für ${n} Bonus`,
  /** Wenigste Punkte gewinnen: Dort schadet der Bonus */
  bonusHit: (n: number): string => `Du hast den Bonus erwischt, ${n} obendrauf`,
  bonusNear: (up: number, at: number): string => `Du hast oben ${up}, ab ${at} droht der Bonus`,
  /** Würfe aufsparen, am eigenen Platz und für den Vorleser */
  saved: (n: number): string => `${n} ${n === 1 ? 'Wurf' : 'Würfe'} gespart`,
  /** Serviert, Zusatz am Feld für den Vorleser */
  served: (n: number): string => `serviert, davon ${n} extra`,
  oneRoll: 'ein Wurf, alle fünf',
  callFirst: 'erst ansagen',
  enter: 'Feld eintragen',
  blockClose: 'Block zu',
  blockCall: '<span>Ansagen<small>Feld wählen</small></span>',
  block: (free: number): string => `<span>Block<small>${free} frei</small></span>`,
  blockCloseSay: 'Block zuklappen',
  blockCallSay: 'Block aufklappen und ein Feld ansagen',
  blockSay: (free: number): string => `Block aufklappen, ${free} ${free === 1 ? 'Feld' : 'Felder'} frei`,
  cup: (word: string, next: string): string => `Becher, ${word}, ${next}`,
  out: 'Du spielst diese Partie nicht mit.',
  meSay: (turn: boolean, pts: string): string => `${turn ? 'Du bist dran, ' : ''}${pts}`,
  /** Fremder Block, `name` im Klartext oder als HTML */
  blockOf: (name: string): string => `Block von ${name}`,
  peekSay: (name: string): string => `Block von ${name}, nur zum Ansehen`,
  /** Zeile im Ergebnisblatt */
  upOf: (up: number, at: number): string => `oben ${up} von ${at}`,
  yachts: 'Pasche',
  stichLost: 'Stechen verloren',
  tie: 'Unentschieden!',
  winMe: 'Du <span class="g">gewinnst!</span>',
  wins: (name: string): string => `${name} <span class="g">gewinnt!</span>`,
  decided: '<span class="g">Partie entschieden!</span>',
} as const;
