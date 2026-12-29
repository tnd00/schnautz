/* Hilfen, um aus der Ansicht Namen, Zugrecht und Reihenfolge abzulesen. */
import { pIdx } from '../game/state';
import type { Player, SchnautzResult, View } from '../game/types';
import { App } from './app';
import { esc } from './dom';
import { szResult, unreachable } from '../game/games';
export { livePlayers, onlyBotsPlaying } from '../game/games';
import { dkWaiting } from '../game/durak';
import { cbWaiting } from '../game/cabo';
import { WHO } from '../content/texts/who';
import { zuWord as lineup } from './lineup';

export function schnautzResult(v: View): SchnautzResult | null {
  return szResult(v.result);
}

/** Wer hatte in dieser Schnautz-Runde die beste Hand? */
export function roundBest(v: View): string[] {
  const r = schnautzResult(v);
  if (!r?.vals) return [];
  if ((r.reason === 'feuer' || r.reason === 'schnautz') && r.by) return [r.by];
  const max = Math.max(-1, ...Object.values(r.vals).map((x) => x.v));
  return Object.keys(r.vals).filter((id) => r.vals[id].v === max);
}

export const pById = (v: { players: Player[] }, id: string | null | undefined): Player | null =>
  v.players.find((p) => p.id === id) ?? null;

/** Anzeigename aus Sicht dieses Browsers: der eigene Name heißt "Du". */
export function nameOf(v: View, id: string | null | undefined, fallback?: string): string {
  if (id === App.me) return WHO.me;
  return pById(v, id)?.name ?? fallback ?? WHO.someone;
}

export const turnId = (v: View): string | null => (v.turn >= 0 ? (v.players[v.turn]?.id ?? null) : null);
export const dealerId = (v: View): string | null => (v.dealer >= 0 ? (v.players[v.dealer]?.id ?? null) : null);
export const myTurn = (v: View): boolean => v.phase === 'play' && turnId(v) === App.me;
/**
 * Bin ich nach der Person am Zug dran (Kachel „Du“ im Karussell)? Wer raus oder bei Shithead fertig ist und wer bei
 * Cabo, Rommé oder Mau-Mau erst später dazukam, wird übersprungen, bei Gier auch, wer satt oder futsch ist. Wer gerufen
 * oder geklopft hat, kommt nicht mehr dran. Durak hat keine feste Reihe.
 */
export function nextIsMe(v: View): boolean {
  if (v.game === 'durak' || v.phase !== 'play' || v.turn < 0) return false;
  if (v.knocker === App.me || v.cb?.cabo === App.me) return false;
  // Nach einem Spielwechsel liegt der alte Stand noch da, es zählt nur der des laufenden Spiels
  const sc = v.game === 'schocken' ? v.sc : null;
  const gi = v.game === 'gier' ? v.gi : null;
  // Bunt führt Richtung und Plätze wie Mau-Mau
  const mm = v.game === 'maumau' ? v.mm : v.game === 'bunt' ? v.bu : null;
  const ro = v.game === 'romme' ? v.ro : null;
  // Schocken: Wer in dieser Runde schon gewürfelt hat, ist durch
  if (sc) return sc.order.find((id) => id !== turnId(v) && !sc.cups[id]) === App.me;
  // Gier: Beim Austeilen, bei einem Nachschlag und bei einer Wahl steht noch nicht fest, wer drin bleibt
  if (gi && (gi.ask || gi.todo.length || gi.deal.length)) return false;
  const seats = v.cb?.P ?? (mm ?? ro)?.sum;
  const n = v.players.length;
  for (let k = 1; k < n; k++) {
    // Shithead mit „9 dreht die Richtung“ und Mau-Mau mit Richtungswechsel gehen gerade andersherum
    const p = v.players[(v.turn + (v.sh?.rev || mm?.rev ? n - k : k)) % n];
    if (p.out || v.sh?.finished.includes(p.id) || (seats && !(p.id in seats)) || (gi && gi.P[p.id]?.s !== 'in'))
      continue;
    return p.id === App.me;
  }
  return false;
}

/** Muss ich gerade etwas tun? Bei Durak können mehrere dran sein, auch wer nur passen soll. */
export function myMoveNow(v: View): boolean {
  switch (v.game) {
    case 'durak':
      return v.phase === 'play' && dkWaiting(v).includes(App.me);
    case 'cabo':
      return v.phase === 'play' && cbWaiting(v).includes(App.me);
    case 'shithead':
    case 'schnautz':
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return myTurn(v);
    default:
      return unreachable(v.game);
  }
}

/** Verbform passend zu "Du" oder einem Namen, zum Beispiel vb(id, ' legst', ' legt'). */
export const vb = (id: string | null | undefined, du: string, er: string): string => (id === App.me ? du : er);

/** Fett gesetzter, escapter Name. */
export const W = (v: View, id: string | null | undefined, fallback?: string): string =>
  `<b>${esc(nameOf(v, id, fallback))}</b>`;

/** „zu dritt“ (src/ui/lineup.ts) */
export const zuWord = lineup;

/**
 * „Cabo-König“ für HTML, ohne Umbruch am Bindestrich. Der Bindestrich bleibt ein normaler, die E2E-Tests suchen
 * genau dieses Wort.
 */
export const CABO_KING_HTML = `<span style="white-space:nowrap">${WHO.cbKing}</span>`;

/** Leute in Sitzreihenfolge, beginnend links von mir. */
export function seatOrder(v: View): Player[] {
  const idx = pIdx(v, App.me);
  const n = v.players.length;
  const out: Player[] = [];
  for (let k = 1; k < n; k++) out.push(v.players[(idx + k + n) % n]);
  return out;
}
