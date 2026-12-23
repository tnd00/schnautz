/* Englischer Zwilling von ceremony.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */
import { LOSER_NAME } from '../../game/games';

export const ZER_TEXT = {
  /** "Durak with a necktie" or "Durak with epaulettes" */
  six: (n: number): string => `${LOSER_NAME.durak} with ${n === 2 ? 'epaulettes' : 'a necktie'}`,
  over: (target: number): string => `over ${target}!`,
  won: (name: string): string => (name ? `${name} <span class="g">wins!</span>` : 'You <span class="g">win!</span>'),
  sink: (name: string, n: number, me: boolean): string =>
    n > 1 ? `${n} people sink. Blub!` : me ? 'You sink. Blub!' : `${name} sinks. Blub!`,
} as const;
