/*
 * Zeremonie am Partieende (2.10): Titel für Krawatte und Schulterklappen bei Durak, Sticker im Anlauf der
 * Cabo-Krönung. Reiner Text ohne HTML.
 */
import { LOSER_NAME } from '../../game/games';

export const ZER_TEXT = {
  /** Titel des Durak mit unbeantworteten Sechsen, etwa „Durak mit Krawatte“ */
  six: (n: number): string => `${LOSER_NAME.durak} mit ${n === 2 ? 'Schulterklappen' : 'Krawatte'}`,
  /** Sticker an der Punkte-Pille, wer im Anlauf über das Ziel geht */
  over: (target: number): string => `über ${target}!`,
} as const;
