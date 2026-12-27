/*
 * Mau-Mau bedienen: Ein Tipp wählt eine Karte, ein zweiter auf sie, auf die Ablage oder auf „Legen“ spielt sie. Was
 * gerade nicht geht, wackelt und nennt den Grund, ohne einen Zug als Probe zu schicken.
 */
import type { MmAction } from '../../game/maumau-typen';
import type { Card, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap, showReject } from '../feedback';
import { render } from '../render/index';
import { sfx, unlockAudio } from '../sound';
import { barGuard } from '../table/bar';
import {
  cardWhy,
  drawMove,
  handOf,
  keepMove,
  mauMove,
  MM,
  type Move,
  picked,
  playMove,
  sitMove,
  WISH,
  wishMove,
} from './logic';

export function mmSend(a: MmAction): void {
  unlockAudio();
  if (a.type !== 'mmmau') MM.sel = null;
  App.busy = true;
  doAct(a);
}

/** Zug schicken oder seinen Grund zeigen, `sels` wackelt dabei */
export function mmGo(m: Move, sels: string[] = []): void {
  if (!m.no) return mmSend(m.a);
  noteTap(m.a.type, sels);
  showReject(m.no, m.a.type);
}

/** Tipp auf eine Handkarte: wählen, gewählt legen. Was nicht passt, sagt warum */
export function mmPick(v: View, card: Card): Move | null {
  const a: MmAction = { type: 'mmplay', card };
  const no = cardWhy(v, card);
  if (no || picked(v) === card) return { a, no };
  MM.sel = card;
  sfx('card', 0.5);
  App.anim = {};
  render();
  return null;
}

export const mmBar: Readonly<Record<string, (v: View) => Move>> = {
  mmdraw: drawMove,
  mmkeep: keepMove,
  mmsit: sitMove,
  mmplay: playMove,
  mmmau: mauMove,
  ...Object.fromEntries(Object.entries(WISH).map(([act, s]) => [act, (v: View): Move => wishMove(v, s)])),
};

/** Tipp auf ein `[data-act]` am Tisch (GameUI.tap). true: erledigt */
export function mmTap(act: string, t: HTMLElement): boolean {
  const v = App.view;
  if (!v?.mm || v.game !== 'maumau' || !act.startsWith('mm')) return false;
  // „Mau!“ hat seinen eigenen Platz und vier Sekunden: Es wartet nicht auf den Zug, der noch unterwegs ist
  if (act === 'mmmau') {
    mmGo(mauMove(v), ['#table [data-act="mmmau"]']);
    return true;
  }
  if (App.busy) return true;
  if (act === 'mmcard') {
    const c = (t.dataset.fk ?? '').replace(/^hand:/, '');
    if (!handOf(v).includes(c)) return true;
    const m = mmPick(v, c);
    if (m) mmGo(m, [`#me .card[data-fk="hand:${CSS.escape(c)}"]`]);
  } else if (act === 'mmdeck') mmGo(drawMove(v), ['#center .deck[data-k="deck"]']);
  else if (act === 'mmpile') mmGo(playMove(v), ['#center .mmpile']);
  else if (Object.hasOwn(mmBar, act)) {
    if (!barGuard(act)) mmGo(mmBar[act](v), [`#table [data-act="${act}"]`]);
  } else return false;
  return true;
}

/** Tipp daneben: Auswahl loslassen */
export function mmAway(): void {
  if (!MM.sel) return;
  MM.sel = null;
  App.anim = {};
  render();
}
