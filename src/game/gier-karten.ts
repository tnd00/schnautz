/*
 * Gier: die Karten. Nur diese Tabelle kennt Anzahl und Werte, alles andere fragt nach `art` und `tut`. Eine einzelne
 * Karte heißt `k:i` (`z7:3`), so ist jede für Flug und Szene eindeutig. `rankOf` und `suitOf` gelten hier nicht.
 */
export type GiTut = 'heim' | 'drei' | 'schwein';

export interface GiKind {
  k: string;
  art: 'zahl' | 'bonus' | 'aktion';
  /** So oft liegt sie im Stapel */
  n: number;
  /** Zahl: ihr Wert. Bonus: Pluspunkte */
  v?: number;
  /** Bonus: verdoppelt die Zahlen */
  mal?: number;
  tut?: GiTut;
}

export const GI_CARDS: readonly GiKind[] = [
  { k: 'z0', art: 'zahl', n: 1, v: 0 },
  ...Array.from({ length: 12 }, (_, i): GiKind => ({ k: `z${i + 1}`, art: 'zahl', n: i + 1, v: i + 1 })),
  ...[2, 4, 6, 8, 10].map((v): GiKind => ({ k: `p${v}`, art: 'bonus', n: 1, v })),
  { k: 'mal2', art: 'bonus', n: 1, mal: 2 },
  { k: 'heim', art: 'aktion', n: 3, tut: 'heim' },
  { k: 'drei', art: 'aktion', n: 3, tut: 'drei' },
  { k: 'schwein', art: 'aktion', n: 3, tut: 'schwein' },
];

/** So viele verschiedene Zahlen beenden die Runde, und so viel sind sie extra wert */
export const GI_ALL = 7;
export const GI_ALL_PTS = 15;
/** So viele Karten nimmt, wen „drei“ trifft */
export const GI_THREE = 3;
/** Nach so vielen Runden ist Schluss, auch ohne Ziel */
export const GI_BRAKE = 25;

const KINDS: ReadonlyMap<string, GiKind> = new Map(GI_CARDS.map((x) => [x.k, x]));
const ids = (list: readonly GiKind[]): string[] =>
  list.flatMap((x) => Array.from({ length: x.n }, (_, i) => `${x.k}:${i + 1}`));
const ALL = ids(GI_CARDS);
const PLAIN = ids(GI_CARDS.filter((x) => x.art !== 'aktion'));
const KNOWN: ReadonlySet<string> = new Set(ALL);

/** Alle Karten einer Partie, `plain` ohne Sonderkarten */
export const giAll = (plain: boolean): readonly string[] => (plain ? PLAIN : ALL);
export const isGiCard = (x: unknown): x is string => typeof x === 'string' && KNOWN.has(x);
/** Kennung der Karte ohne Nummer, so steht sie auch in der Szene als `bild` */
export const giKey = (c: string): string => c.slice(0, c.indexOf(':'));
/** Nur mit einer Karte aus der Tabelle fragen, Werte aus dem Netz vorher mit isGiCard prüfen */
export const giKind = (c: string): GiKind => KINDS.get(giKey(c))!;
