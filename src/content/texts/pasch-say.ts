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
  callFirst: 'Erst über „Ansagen“ ein Feld ansagen, dann weiterwürfeln. Oder gleich eintragen.',
  /** Würfel fällt vom Tisch, die Augen kommen danach vom Nachwerfen */
  drop: { text: 'lässt einen Würfel vom Tisch fallen', mine: 'lässt einen Würfel vom Tisch fallen' },
  /** Erklärung, wenn iOS gleich nach den Bewegungsdaten fragt */
  motion: 'Zum Würfeln per Schütteln fragt dein Handy gleich nach Bewegungsdaten.',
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

/** Unter „Stechen!“: „Du und Lena liegt gleichauf bei 212. Wer die meisten Augen würfelt, gewinnt.“, `me`: Du ist dabei */
export const paStichGo = (names: string, pts: number, me: boolean): string =>
  `${names} ${me ? 'liegt' : 'liegen'} gleichauf bei ${pts}. Wer die meisten Augen würfelt, gewinnt.`;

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
