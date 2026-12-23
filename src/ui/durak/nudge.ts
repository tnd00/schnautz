/*
 * Passen-Erinnerung bei Durak (2.9): Darf ich nachlegen, aber keine Handkarte geht, pulsiert nach `DK_NUDGE_MS` der
 * Knopf „Passen“, ein Ton kommt und ein Kurzhinweis sagt es. Einmal je Lage und nur an diesem Gerät, nichts im Log
 * und nichts im Netz, sonst wüssten die anderen, dass ich nichts habe.
 */
import { DK_TABLE } from '../../content/texts/table-dk';
import { App, watch } from '../app';
import { emit } from '../feedback';
import { frameOpen } from '../frame-pause';

export const DK_NUDGE_MS = 3000;
const CLS = 'dknudge';
const N: { on: boolean; lit: boolean; t?: ReturnType<typeof setTimeout> } = { on: false, lit: false };

/** Pulsiert der Knopf „Passen“ gerade? dkBar schreibt die Klasse dann bei jedem Zeichnen wieder an den Knopf. */
export const dkNudgeLit = (): boolean => N.lit;

/**
 * Nach jedem Zeichnen des Durak-Tischs. `must` ist die Lage jetzt, `still` prüft sie beim Ablauf der Wartezeit neu.
 * Eine Lage endet, sobald `must` einmal falsch ist (gepasst, neuer Wert, neuer Angriff), erst dann gibt es wieder eine.
 */
export function dkNudge(must: boolean, still: () => boolean): void {
  if (must === N.on) return;
  N.on = must;
  N.lit = false;
  clearTimeout(N.t);
  // Lage vorbei (gepasst, neuer Wert): Der Knopf hört sofort auf zu pulsieren, nicht erst beim nächsten Zeichnen
  document.querySelector(`#me .${CLS}`)?.classList.remove(CLS);
  if (!must) return;
  N.t = setTimeout(() => {
    // Rahmen der App offen (W11): kein Puls und kein Hinweis, die Lage holt das beim Schließen nicht nach
    if (!still() || frameOpen()) return;
    N.lit = true;
    document.querySelector('#me [data-act=dkpass]')?.classList.add(CLS);
    // W104: Der native Tisch hebt den Knopf mit der nächsten Szene hervor
    watch.table?.();
    emit({ level: 'small', sound: true }, { pid: App.me, text: DK_TABLE.mustPass, mine: DK_TABLE.mustPass });
  }, DK_NUDGE_MS);
}
