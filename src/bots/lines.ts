import content from '../content/botlines.json' with { type: 'json' };
import { TAUNTS } from '../content/taunt-pots';
import type { TAUNT_BOT } from '../content/taunts';

export type BotLineCategory = keyof typeof content.lines | keyof typeof TAUNT_BOT;

/** Chat-Sprüche der KI, nach Anlass sortiert, ohne die Spruchtöpfe (die laden nach, TAUNTS.bot) */
export const BOT_LINES: Readonly<Record<string, readonly string[]>> = content.lines;

/** Sprüche zu einem Anlass, die Töpfe gehen vor wie früher beim Zusammenführen */
export const botLines = (cat: string): readonly string[] | undefined => TAUNTS.bot[cat] ?? BOT_LINES[cat];
