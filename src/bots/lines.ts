import content from '../content/botlines.json' with { type: 'json' };
import { TAUNTS, tauntsWanted } from '../content/taunt-pots';
import type { TAUNT_BOT } from '../content/taunts';
import { LINE_ID } from '../game/chat-ids';

export type BotLineCategory = keyof typeof content.lines | keyof typeof TAUNT_BOT;

/** Chat-Sprüche der KI, nach Anlass sortiert, ohne die Spruchtöpfe (die laden nach, TAUNTS.bot) */
export const BOT_LINES: Readonly<Record<string, readonly string[]>> = content.lines;

/** Pasch-Sprüche der KI, nachgeladen mit dem ersten Pasch-Tisch (taunts/pasch.json, nicht im Einstieg) */
const PA_LINES: { lines: Readonly<Record<string, readonly string[]>>; wait: Promise<void> | null } = {
  lines: {},
  wait: null,
};

/** Lädt die Pasch-Sprüche höchstens einmal, ein Fehler gibt den nächsten Versuch frei */
export function loadPaLines(): Promise<void> {
  // Ohne Importattribut: Der Dev-Server liefert JSON hier als Modul aus JavaScript, mit `type: 'json'` lehnt der
  // Browser das ab (Befund B6). Im Build löst Vite beides gleich auf
  PA_LINES.wait ??= import('../content/taunts/pasch.json').then(
    (m) => void (PA_LINES.lines = m.default.bot),
    (e: unknown) => {
      PA_LINES.wait = null;
      throw e;
    },
  );
  return PA_LINES.wait;
}

/** Sprüche zu einem Anlass, die Töpfe gehen vor wie früher beim Zusammenführen, dann die von Pasch */
export const botLines = (cat: string): readonly string[] | undefined => {
  const own = (o: Readonly<Record<string, readonly string[]>> | undefined) =>
    o && Object.hasOwn(o, cat) ? o[cat] : undefined;
  return own(TAUNTS.bot) ?? own(BOT_LINES) ?? own(PA_LINES.lines);
};

/** Text zu einer Kennung in der Sprache dieses Baus, undefined, solange der Topf fehlt (dann gilt der mitgeschickte Text) */
export function botLineText(id: string | undefined): string | undefined {
  if (!id || !LINE_ID.test(id)) return undefined;
  const [cat, i] = id.split('.');
  const arr = botLines(cat);
  if (!arr) {
    tauntsWanted();
    void loadPaLines().catch(() => {});
  }
  return arr?.[Number(i)];
}
