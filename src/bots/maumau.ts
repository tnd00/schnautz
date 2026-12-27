/*
 * KI für Mau-Mau. Sieht nur die Ansicht ihres Platzes und merkt sich nichts.
 *
 * Alles Zufällige kommt aus `luck`, einem festen Wert je Zug: Dieselbe Frage im selben Zug ergibt dieselbe Antwort, sonst
 * kippte der geplante Zug bei jeder Nachricht. „Mau“ ruft sie nur im eigenen Zug, bevor sie die Karte legt, und
 * vergisst es so oft, wie ihre Stufe Fehler macht (BOT_CFG.mistake).
 */
import { rankOf, suitOf } from '../game/cards';
import { mmBestSuit, mmPlayable, mmPts, mmRules } from '../game/maumau';
import type { MmAction, MmRules, MmView } from '../game/maumau-typen';
import type { Action, Card, Rng, View } from '../game/types';
import { BOT_CFG, type BotLevel, hash01 } from './config';

const cnt = (x: Card[] | number): number => (typeof x === 'number' ? x : x.length);
const special = (c: Card): boolean => ['7', '8', 'B'].includes(rankOf(c));

/** Ab so wenigen Karten bei jemand anderem wird es eng */
const CLOSE = 2;

/** Wie gern sie diese Karte jetzt legt */
function worth(c: Card, S: MmView, R: MmRules, hand: readonly Card[], next: number, least: number): number {
  const r = rankOf(c);
  const rest = hand.filter((x) => x !== c);
  // Hohe Karten zuerst los, und lieber eine Farbe, von der noch mehr da ist
  let w = mmPts(c) + 2 * rest.filter((x) => rankOf(x) !== 'B' && suitOf(x) === suitOf(c)).length;
  // Der Bube passt fast immer, also aufheben, bis es eng wird
  if (r === 'B' && least > CLOSE && hand.length > 2) w -= 30;
  if ((r === '7' || r === '8') && next <= CLOSE) w += 25;
  if (r === '9' && R.nine && next <= CLOSE) w += 15;
  // Nach dem Ass geht es weiter: gut, wenn dann noch eine passt
  if (r === 'A' && R.ace) w += rest.some((x) => suitOf(x) === suitOf(c) || rankOf(x) === 'A') ? 15 : -8;
  // Mit einer Sonderkarte als letzter kommt man nicht hinaus
  if (R.noend && rest.length && rest.every(special)) w -= 60;
  return w;
}

export function botMaumau(v: View, _rng: Rng | undefined, lvl: BotLevel): Action | null {
  const S = v.mm as MmView | undefined;
  const me = v.me;
  const hand = S?.P[me];
  if (!S || v.phase !== 'play' || v.players[v.turn]?.id !== me || !Array.isArray(hand)) return null;
  const say = (a: MmAction): Action => a as Action;
  const luck = (what: string): number => hash01([what, me, S.r, S.t, S.pile.at(-1), S.piles].join('/'));
  const slip = BOT_CFG[lvl].mistake;

  if (S.pick) {
    const rest = hand.filter((c) => rankOf(c) !== 'B');
    return say({ type: 'mmwish', s: mmBestSuit(rest.length ? rest : hand) });
  }
  const R = mmRules(v);
  const can = mmPlayable(S, R, hand);
  if (!can.length) return say({ type: S.pen ? 'mmdraw' : S.skip ? 'mmsit' : S.drew ? 'mmkeep' : 'mmdraw' });

  // Reihenfolge am Tisch, die Richtung zählt mit
  const ids = v.players.map((p) => p.id).filter((id) => id in S.P);
  const at = ids.indexOf(me) + (S.rev ? -1 : 1);
  const next = cnt(S.P[ids[(at + ids.length) % ids.length]]);
  const least = Math.min(...ids.filter((id) => id !== me).map((id) => cnt(S.P[id])));
  const val = (c: Card): number => worth(c, S, R, hand, next, least);
  const card =
    luck('card') < slip ? can[Math.floor(luck('which') * can.length)] : can.reduce((a, b) => (val(b) > val(a) ? b : a));

  const due = !S.mau.includes(me) && (hand.length === 2 || S.late.includes(me));
  if (due && luck('mau') >= slip) return say({ type: 'mmmau' });
  return say({ type: 'mmplay', card });
}
