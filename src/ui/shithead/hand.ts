/* Weiterleitung bis 4a: Die Hand lebt in src/ui/table/hand.ts, hier bleibt nur die alte Form von grabRects. */
import { grabRects as grab } from '../table/hand';

export { fitHand } from '../table/hand';

/** Alte Form: Merkt sich die Lage der Karten `idx` aus Hand oder offenen Tischkarten für den Flug zum Stapel. */
export function grabRects(src: 'hand' | 'up', idx: number[]): void {
  // Die Hand über data-i: In der Stapelhand stehen die Karten nicht in ihrer Reihenfolge
  const all = document.querySelectorAll<HTMLElement>('#me .tcards .upc .card');
  grab(
    idx.flatMap(
      (i) => (src === 'hand' ? document.querySelector<HTMLElement>(`#me .shhand .card[data-i="${i}"]`) : all[i]) ?? [],
    ),
    src,
  );
}
