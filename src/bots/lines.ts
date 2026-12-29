import { TAUNTS, tauntsWanted } from '../content/taunt-pots';
import type { TAUNT_BOT } from '../content/taunts';
import { LINE_ID } from '../game/chat-ids';
import type { LazyKind } from '../game/lazy-games';

export type BotLineCategory = keyof typeof TAUNT_BOT;

type Lines = Readonly<Record<string, readonly string[]>>;
/** KI-Sprüche der nachgeladenen Spiele (taunts/<spiel>.json), nachgeladen mit ihrem ersten Tisch, nicht im Einstieg */
const LAZY: Record<LazyKind, { lines: Lines; wait: Promise<void> | null; load: () => Promise<Lines> }> = {
  // Ohne Importattribut: Der Dev-Server liefert JSON hier als Modul aus JavaScript, mit `type: 'json'` lehnt der
  // Browser das ab (Befund B6). Im Build löst Vite beides gleich auf
  pasch: { lines: {}, wait: null, load: () => import('../content/taunts/pasch.json').then((m) => m.default.bot) },
  schocken: { lines: {}, wait: null, load: () => import('../content/taunts/schocken.json').then((m) => m.default.bot) },
  romme: { lines: {}, wait: null, load: () => import('../content/taunts/romme.json').then((m) => m.default.bot) },
  maumau: { lines: {}, wait: null, load: () => import('../content/taunts/maumau.json').then((m) => m.default.bot) },
  gier: { lines: {}, wait: null, load: () => import('../content/taunts/gier.json').then((m) => m.default.bot) },
  glocke: { lines: {}, wait: null, load: () => import('../content/taunts/glocke.json').then((m) => m.default.bot) },
  bunt: { lines: {}, wait: null, load: () => import('../content/taunts/bunt.json').then((m) => m.default.bot) },
  raus: { lines: {}, wait: null, load: () => import('../content/taunts/raus.json').then((m) => m.default.bot) },
};

/** Lädt die Sprüche eines Spiels höchstens einmal, ein Fehler gibt den nächsten Versuch frei */
export function loadLines(g: LazyKind): Promise<void> {
  const L = LAZY[g];
  L.wait ??= L.load().then(
    (lines) => void (L.lines = lines),
    (e: unknown) => {
      L.wait = null;
      throw e;
    },
  );
  return L.wait;
}

/** Vorsilbe eines Anlasses je Spiel, mit oder ohne `mock` davor. Pasch hat keine, dort landet der Rest */
const PRE: Readonly<Record<string, LazyKind>> = {
  sc: 'schocken',
  ro: 'romme',
  mm: 'maumau',
  gi: 'gier',
  gl: 'glocke',
  ra: 'raus',
  bu: 'bunt',
};
/** Zu welchem nachgeladenen Spiel ein Anlass gehört: Schocken sc… oder mockSc…, Rommé ro…, Mau-Mau mm…, Gier gi…, Rausschmiss ra…, Bunt bu…, sonst Pasch */
export const linesGame = (cat: string): LazyKind =>
  PRE[/^(?:mock)?([a-z]{2}|[A-Z][a-z])[A-Z]/.exec(cat)?.[1].toLowerCase() ?? ''] ?? 'pasch';

/** Sprüche zu einem Anlass aus den nachgeladenen Töpfen (TAUNTS.bot), dann die der nachgeladenen Spiele */
export const botLines = (cat: string): readonly string[] | undefined => {
  const own = (o: Readonly<Record<string, readonly string[]>> | undefined) =>
    o && Object.hasOwn(o, cat) ? o[cat] : undefined;
  return own(TAUNTS.bot) ?? own(LAZY[linesGame(cat)].lines);
};

/** Text zu einer Kennung in der Sprache dieses Baus, undefined, solange der Topf fehlt (dann gilt der mitgeschickte Text) */
export function botLineText(id: string | undefined): string | undefined {
  if (!id || !LINE_ID.test(id)) return undefined;
  const [cat, i] = id.split('.');
  const arr = botLines(cat);
  if (!arr) {
    tauntsWanted();
    void loadLines(linesGame(cat)).catch(() => {});
  }
  return arr?.[Number(i)];
}
