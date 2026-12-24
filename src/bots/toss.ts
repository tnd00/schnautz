/* Wirft die KI zurück? Entscheidet nur auf Basis ihrer eigenen Ansicht. */
import { stdOf } from '../game/cosmetics';
import { wasHuman } from '../game/seats';
import type { LogEntry, TossItem, View } from '../game/types';

type TossEntry = Extract<LogEntry, { k: 'toss' }>;

/**
 * Antwort auf einen Treffer: Tomate, Ei und Haufen kommen oft zurück, eine Krone selten. Nie gegen andere KIs.
 * KIs haben keine Kosmetik (W38): Sie antworten mit dem passenden Standardteil, auf Pokal, Konfetti und
 * Sternschnuppe nie.
 */
export function botTossReply(v: View, e: TossEntry, roll: number): { item: TossItem; to: string } | null {
  if (e.to !== v.me || !e.p || e.p === v.me) return null;
  const me = v.players.find((p) => p.id === v.me);
  const from = v.players.find((p) => p.id === e.p);
  if (!me || wasHuman(me) || !from || from.bot) return null;
  if (e.item === 'pokal' || e.item === 'konfetti' || e.item === 'sternschnuppe') return null;
  const item = stdOf('wurf', e.item) as TossItem;
  if (item === 'crown') return roll < 0.15 ? { item, to: e.p } : null;
  return roll < 0.4 ? { item, to: e.p } : null;
}
