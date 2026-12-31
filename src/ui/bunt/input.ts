/*
 * Bunt bedienen: Ein Tipp wählt eine Karte, ein zweiter auf sie, auf die Ablage oder auf „Legen“ spielt sie. Was
 * gerade nicht geht, wackelt und nennt den Grund, ohne einen Zug als Probe zu schicken.
 */
import type { BuAction } from '../../game/bunt-typen';
import type { Card, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap, showReject } from '../feedback';
import { render } from '../render/index';
import { sfx, unlockAudio } from '../sound';
import { barGuard } from '../table/bar';
import {
  BU,
  callMove,
  catchMove,
  cardWhy,
  drawMove,
  handOf,
  keepMove,
  type Move,
  picked,
  playMove,
  swapMove,
  WISH,
  wishMove,
} from './logic';

export function buSend(a: BuAction): void {
  unlockAudio();
  if (a.type !== 'buruf' && a.type !== 'bucatch') BU.sel = null;
  App.busy = true;
  doAct(a);
}

/** Zug schicken oder seinen Grund zeigen, `sels` wackelt dabei */
export function buGo(m: Move, sels: string[] = []): void {
  if (!m.no) return buSend(m.a);
  noteTap(m.a.type, sels);
  showReject(m.no, m.a.type);
}

/** Tipp auf eine Handkarte: wählen, gewählt legen. Was nicht passt, sagt warum */
export function buPick(v: View, card: Card): Move | null {
  const a: BuAction = { type: 'buplay', card };
  const no = cardWhy(v, card);
  if (no || picked(v) === card) return { a, no };
  BU.sel = card;
  sfx('card', 0.5);
  App.anim = {};
  render();
  return null;
}

export const buBar: Readonly<Record<string, (v: View) => Move>> = {
  budraw: drawMove,
  bukeep: keepMove,
  buplay: playMove,
  buruf: callMove,
  ...Object.fromEntries(Object.entries(WISH).map(([act, s]) => [act, (v: View): Move => wishMove(v, s)])),
};

/** Tipp auf ein `[data-act]` am Tisch (GameUI.tap). true: erledigt */
export function buTap(act: string, t: HTMLElement): boolean {
  const v = App.view;
  if (!v?.bu || v.game !== 'bunt' || !act.startsWith('bu')) return false;
  // Der Ruf hat seinen eigenen Platz und vier Sekunden: Er wartet nicht auf den Zug, der noch unterwegs ist
  if (act === 'buruf') {
    buGo(callMove(v), ['#table [data-act="buruf"]']);
    return true;
  }
  if (act === 'bucatch') {
    const to = t.dataset.to ?? '';
    buGo(catchMove(v, to), [`#opps [data-act="bucatch"][data-to="${CSS.escape(to)}"]`]);
    return true;
  }
  if (App.busy) return true;
  if (act === 'bucard') {
    const c = (t.dataset.fk ?? '').replace(/^hand:/, '');
    if (!handOf(v).includes(c)) return true;
    const m = buPick(v, c);
    if (m) buGo(m, [`#me .card[data-fk="hand:${CSS.escape(c)}"]`]);
  } else if (act === 'budeck') buGo(drawMove(v), ['#center .deck[data-k="deck"]']);
  else if (act === 'buseat') buGo(swapMove(v, t.dataset.to ?? ''));
  else if (act === 'bupile') buGo(playMove(v), ['#center .bupile']);
  else if (Object.hasOwn(buBar, act)) {
    if (!barGuard(act)) buGo(buBar[act](v), [`#table [data-act="${act}"]`]);
  } else return false;
  return true;
}

/** Tipp daneben: Auswahl loslassen */
export function buAway(): void {
  if (!BU.sel) return;
  BU.sel = null;
  App.anim = {};
  render();
}
