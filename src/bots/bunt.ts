/*
 * KI für Bunt. Sieht nur die Ansicht ihres Platzes und merkt sich nichts, auch keine Hand, die sie weggetauscht hat.
 *
 * Alles Zufällige kommt aus `luck`, einem festen Wert je Zug: Dieselbe Frage im selben Zug ergibt dieselbe Antwort, sonst
 * kippte der geplante Zug bei jeder Nachricht. Sie ruft nur im eigenen Zug, bevor sie die Karte legt, und vergisst es so
 * oft, wie ihre Stufe Fehler macht. Mit „Erwischen“ holt sie es nicht nach, sonst gäbe es zu zweit nie etwas zu merken.
 * Eine übernommene Frist beantwortet src/net/bunt.ts, dort erwischt sie auch andere.
 */
import { buRest } from '../game/bunt-karten';
import { buBestColor, buChoose, buFewest, buPlayable, buRules } from '../game/bunt';
import type { BuAction } from '../game/bunt-typen';
import type { Action, Rng, View } from '../game/types';
import { BOT_CFG, type BotLevel, hash01 } from './config';

export function botBunt(v: View, _rng: Rng | undefined, lvl: BotLevel): Action | null {
  const S = v.bu;
  const me = v.me;
  const hand = S?.P[me];
  if (!S || v.phase !== 'play' || v.players[v.turn]?.id !== me || !Array.isArray(hand)) return null;
  const say = (a: BuAction): Action => a;
  const luck = (what: string): number => hash01([what, me, S.r, S.t, S.pile.at(-1), S.piles].join('/'));
  const slip = BOT_CFG[lvl].mistake;

  if (S.pick) return say({ type: 'buwish', f: buBestColor(hand) });
  if (S.seat) return say({ type: 'buswap', p: buFewest(v, S, me) });
  const R = buRules(v);
  const can = buPlayable(S, R, hand);
  if (!can.length) return say({ type: !S.pen && S.drew ? 'bukeep' : 'budraw' });

  const card = luck('card') < slip ? can[Math.floor(luck('which') * can.length)] : buChoose(v, S, me, can);

  const due = !S.ruf.includes(me) && (buRest(hand, card).length === 1 || (!R.catch && S.late.includes(me)));
  if (due && luck('ruf') >= slip) return say({ type: 'buruf' });
  return say({ type: 'buplay', card });
}
