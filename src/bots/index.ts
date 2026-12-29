import { pIdx } from '../game/state';
import type { Action, Rng, View } from '../game/types';
import type { BotLevel } from './config';
import { botSchnautz } from './schnautz';
import { botShithead } from './shithead';
import { unreachable } from '../game/games';
import { botOf } from './lazy';

export function botReady(v: View): Action | null {
  const p = v.players[pIdx(v, v.me)];
  if ((v.phase === 'end' || v.phase === 'over') && p && !p.ready) return { type: 'ready' };
  return null;
}

/** Nächster Zug der KI auf Basis ihrer eigenen Ansicht. `null` heißt: gerade nichts zu tun. */
/** `loose`: Das Endspiel dreht sich im Kreis (`isLoop` in net/pace.ts), die Karte fällt per Los */
export function botDecide(v: View | null, rng?: Rng, lvl: BotLevel = 'normal', loose = false): Action | null {
  if (!v || v.phase === 'lobby') return null;
  const ready = botReady(v);
  if (ready) return ready;
  switch (v.game) {
    case 'shithead':
      return botShithead(v, rng, lvl, loose);
    case 'schnautz':
      return botSchnautz(v, rng, lvl);
    case 'durak':
    case 'cabo':
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return botOf(v.game)?.(v, rng, lvl, loose) ?? null;
    default:
      return unreachable(v.game);
  }
}
