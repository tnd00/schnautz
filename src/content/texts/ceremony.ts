/*
 * Zeremonie am Partieende (2.10): Titel für Krawatte und Schulterklappen bei Durak, Sticker im Anlauf der
 * Cabo-Krönung. Seit 2.11 Titel und Versinken bei Schnautz. Reiner Text, nur `won` trägt die Goldfarbe als HTML.
 */
import { LOSER_NAME } from '../../game/games';

export const ZER_TEXT = {
  /** Titel des Durak mit unbeantworteten Sechsen, etwa „Durak mit Krawatte“ */
  six: (n: number): string => `${LOSER_NAME.durak} mit ${n === 2 ? 'Schulterklappen' : 'Krawatte'}`,
  /** Sticker an der Punkte-Pille, wer im Anlauf über das Ziel geht */
  over: (target: number): string => `über ${target}!`,
  /** Titel der Schnautz-Krönung, `name` schon maskiert, leer für einen selbst */
  won: (name: string): string =>
    name ? `${name} <span class="g">gewinnt!</span>` : 'Du <span class="g">gewinnst!</span>',
  /** Schnautz: Wer zuletzt unterging, versinkt vor der Krönung. Mehrere (Feuer) ohne Namen, die nennt das Banner */
  sink: (name: string, n: number, me: boolean): string =>
    n > 1 ? `${n} Leute versinken. Blub!` : me ? 'Du versinkst. Blub!' : `${name} versinkt. Blub!`,
} as const;
