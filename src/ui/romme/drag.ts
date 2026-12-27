/*
 * Rommé ziehen, Adapter für den Motor (src/ui/table/drag-motor.ts, lädt mit ihm nach). Regeln in src/game/drop/romme.ts.
 * Vertrag mit ./table.ts nur über data-Attribute, damit nichts aus dem Stück mit dem Motor zu jedem Kartenspiel kommt:
 * Karten tragen `data-fk` (hand:, fig:, pile:), Figuren `data-f`, gewählte Handkarten die Klasse `sel`.
 */
import { dropOf, type DragKey, type DropKey } from '../../game/drop';
import type { Action, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap } from '../feedback';
import { unlockAudio } from '../sound';
import type { DragAdapter } from '../table/drag';

const code = (el: HTMLElement): string => (el.dataset.fk ?? '').replace(/^\w+:/, '');

function source(el: HTMLElement): { key: DragKey; els: HTMLElement[] } | null {
  const c = code(el);
  if (!c) return null;
  if (el.closest('#me')) {
    // Eine gewählte Karte nimmt alle gewählten mit, eine andere zieht allein
    const els = el.classList.contains('sel')
      ? [...document.querySelectorAll<HTMLElement>('#me .rohand .card.sel')]
      : [el];
    return { key: { g: 'romme', from: 'hand', cards: els.map(code) }, els };
  }
  if (el.closest('.ropile')) return { key: { g: 'romme', from: 'pile' }, els: [el] };
  return el.closest('.rofig') ? { key: { g: 'romme', from: 'fig', c }, els: [el] } : null;
}

/** Passt die gezogene Karte auch ans andere Ende der Reihe? Sonst nimmt die ganze Reihe sie, nicht nur eine Hälfte */
function bothEnds(dst: Extract<DropKey, { z: 'fig' }>): boolean {
  const v = App.view;
  const cards = [...document.querySelectorAll<HTMLElement>('#me .rohand .card.tb-dragsrc')].map(code);
  const other: DropKey = dst.lo ? { z: 'fig', i: dst.i } : { z: 'fig', i: dst.i, lo: true };
  return !!v && cards.length > 0 && dropOf(v, v.me, { g: 'romme', from: 'hand', cards }, other).ok;
}

function zone(dst: DropKey): HTMLElement | null {
  const q = (s: string): HTMLElement | null => document.querySelector<HTMLElement>(s);
  switch (dst.z) {
    case 'table':
      return q('#center .rofigs');
    case 'pile':
      return q('#center .ropile');
    case 'hand':
      return q('#me .shrow');
    case 'joker':
      return q(`#center .rofig .card[data-fk="fig:X${Number(dst.i)}"]`);
    case 'fig': {
      const f = `#center .rofig[data-f="${Number(dst.i)}"]`;
      return (bothEnds(dst) ? q(`${f} > .roend.${dst.lo ? 'lo' : 'hi'}`) : null) ?? q(f);
    }
    default:
      return null;
  }
}

function commit(_v: View, a: Action): void {
  if (!a.type.startsWith('ro')) return;
  unlockAudio();
  noteTap(a.type, ['#me .rohand .card.sel']);
  App.busy = true;
  doAct(a);
}

export const adapter: DragAdapter = { source, zone, commit };
