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

/** Unter „Stechen!“: „Du und Lena liegen gleichauf bei 212. Wer die meisten Augen würfelt, gewinnt.“ */
export const paStichGo = (names: string, pts: number): string =>
  `${names} liegen gleichauf bei ${pts}. Wer die meisten Augen würfelt, gewinnt.`;

/** Bis zu diesem Abstand ist eine Führung knapp */
export const PA_CLOSE = 10;

/**
 * Wer vorn liegt, unter „Letzte Runde!“ und bei Halbzeit. `lead` schon maskiert („Lena“ oder „Du“), `next` der
 * Name dahinter, `gap` der Abstand. Bei Gleichstand vorn sind `lead` mehrere verbundene Namen und `gap` 0.
 */
export function paLeadLine(lead: string, me: boolean, pts: number, gap: number, next: string): string {
  if (!gap) return `${lead} liegen gleichauf vorn mit ${pts}.`;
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
export function paRollHint(how: 'shake' | 'touch' | 'mouse', first: boolean, stich: boolean): string {
  const head = stich ? 'Du stichst! ' : '';
  if (how === 'mouse') return head + (first ? 'Zieh vom Becher zur Mitte oder klick ihn an.' : 'Ziehen oder klicken');
  if (how === 'shake')
    return head + (first ? 'Wisch vom Becher zur Mitte oder schüttel das Handy.' : 'Wischen oder schütteln');
  return head + (first ? 'Wisch vom Becher zur Mitte oder tipp ihn an.' : 'Wischen oder tippen');
}
