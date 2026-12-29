/*
 * KI für Bunt. Sieht nur die Ansicht ihres Platzes und merkt sich nichts, auch keine Hand, die sie weggetauscht hat.
 *
 * Alles Zufällige kommt aus `luck`, einem festen Wert je Zug: Dieselbe Frage im selben Zug ergibt dieselbe Antwort, sonst
 * kippte der geplante Zug bei jeder Nachricht. Sie ruft nur im eigenen Zug, bevor sie die Karte legt, und vergisst es so
 * oft, wie ihre Stufe Fehler macht. Eine übernommene Frist beantwortet src/net/bunt.ts.
 */
import { buAfter, buBestColor, buFewest, buPlayable, buRules } from '../game/bunt';
import { buKind } from '../game/bunt-karten';
import type { BuAction } from '../game/bunt-typen';
import type { Action, Card, Rng, View } from '../game/types';
import { BOT_CFG, type BotLevel, hash01 } from './config';

const cnt = (x: Card[] | number): number => (typeof x === 'number' ? x : x.length);

/** Ab so wenigen Karten bei jemand anderem wird es eng */
const CLOSE = 2;

export function botBunt(v: View, _rng: Rng | undefined, lvl: BotLevel): Action | null {
  const S = v.bu;
  const me = v.me;
  const hand = S?.P[me];
  if (!S || v.phase !== 'play' || v.players[v.turn]?.id !== me || !Array.isArray(hand)) return null;
  const say = (a: BuAction): Action => a;
  const luck = (what: string): number => hash01([what, me, S.r, S.t, S.pile.at(-1), S.piles].join('/'));
  const slip = BOT_CFG[lvl].mistake;

  if (S.pick) return say({ type: 'buwish', f: buBestColor(hand) });
  const few = buFewest(v, S, me);
  if (S.seat) return say({ type: 'buswap', p: few });
  const R = buRules(v);
  const can = buPlayable(S, R, hand);
  if (!can.length) return say({ type: !S.pen && S.drew ? 'bukeep' : 'budraw' });

  const next = cnt(S.P[buAfter(v, S, me)]);
  const least = cnt(S.P[few]);
  /** Wie gern sie diese Karte jetzt legt */
  const worth = (c: Card): number => {
    const a = buKind(c);
    const rest = hand.filter((x) => x !== c);
    // Mit einer schwarzen Karte wartet sie, bis es eng wird, sie passt fast immer. Sonst hohe Karten zuerst
    let w = a.f ? a.pts : least > CLOSE && hand.length > 2 ? -10 : a.pts;
    // Lieber eine Farbe, von der noch mehr da ist
    w += 2 * rest.filter((x) => a.f && buKind(x).f === a.f).length;
    if (next <= CLOSE && a.art !== 'zahl') w += 25;
    // Tauschen lohnt sich, wenn danach weniger auf der Hand ist. Die letzte Karte tauscht nie
    if (R.swap && rest.length && a.art === 'zahl' && a.pts === 7) w += 8 * (rest.length - least);
    if (R.swap && rest.length && a.art === 'zahl' && a.pts === 0)
      w += 8 * (rest.length - cnt(S.P[buAfter(v, S, me, -1)]));
    return w;
  };
  const card =
    luck('card') < slip
      ? can[Math.floor(luck('which') * can.length)]
      : can.reduce((a, b) => (worth(b) > worth(a) ? b : a));

  const due = !S.ruf.includes(me) && (hand.length === 2 || S.late.includes(me));
  if (due && luck('ruf') >= slip) return say({ type: 'buruf' });
  return say({ type: 'buplay', card });
}
