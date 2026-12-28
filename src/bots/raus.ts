/*
 * KI für Rausschmiss. Alles liegt offen, den nächsten Wurf kennt niemand. Sie bewertet jeden erlaubten Zug: weiter
 * kommen, rauswerfen (je weiter jemand schon war, desto lieber), ins Ziel kommen, einer Gefahr davonlaufen und keine neue
 * suchen. Ob ein Mensch oder eine KI fliegt, ist ihr gleich. Die Zusatzregeln stecken schon in raMoves.
 *
 * Stufen: weak zieht oft irgendeine Figur, normal selten, strong fast nie (BOT_CFG).
 */
import { raFeld, raMoves, raOf, raRules } from '../game/raus';
import type { RaAction, RaMove, RaState } from '../game/raus-typen';
import type { Rng, View } from '../game/types';
import { BOT_CFG, type BotLevel, botRand } from './config';

/** Wie viele fremde Figuren das Feld mit einem Wurf treffen. Auf einem fremden Tor kommt dazu, wer dort herauskommt */
function gefahr(S: RaState, me: string, x: number): number {
  const f = raFeld(S, me, x);
  if (f < 0) return 0;
  const ring = S.ids.length * S.L;
  let n = 0;
  for (const id of S.ids) {
    if (id === me) continue;
    for (const y of S.P[id]) {
      const von = raFeld(S, id, y);
      if (von < 0) continue;
      const weit = (f - von + ring) % ring;
      if (weit >= 1 && weit <= 6 && y + weit < S.W) n++;
    }
    if (raFeld(S, id, 0) === f && S.P[id].includes(-1)) n += 1.5;
  }
  return n;
}

function wert(S: RaState, me: string, m: RaMove): number {
  const v = Math.max(0, m.v);
  let w = m.z / S.W;
  if (m.to) w += 3 + (2 * S.P[m.to][m.j!]) / S.W;
  if (m.z >= S.W && v < S.W) w += 2;
  return w + 0.7 * ((gefahr(S, me, m.v) * v) / S.W - (gefahr(S, me, m.z) * m.z) / S.W);
}

export function botRaus(v: View, rng: Rng | undefined, lvl: BotLevel): RaAction | null {
  const S = raOf(v);
  if (!S || v.phase !== 'play' || v.players[v.turn]?.id !== v.me) return null;
  const { t } = S;
  if (!S.pick) return { type: 'raroll', t };
  const all = raMoves(S, raRules(v), v.me, S.d);
  if (!all.length) return null;
  if (botRand(rng) < BOT_CFG[lvl].mistake)
    return { type: 'ramove', i: all[Math.floor(botRand(rng) * all.length)].i, t };
  // Ein Hauch Zufall, sonst entschiede bei Gleichstand immer die Nummer der Figur
  const list = all.map((m) => ({ m, w: wert(S, v.me, m) + botRand(rng) * 0.05 }));
  return { type: 'ramove', i: list.reduce((a, b) => (b.w > a.w ? b : a)).m.i, t };
}
