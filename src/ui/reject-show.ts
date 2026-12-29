/*
 * Grund am Tisch nach einer Ablehnung. Ein eigenes Stück, das beim ersten Mal nachlädt (feedback.ts, showReject),
 * denn das Einstiegsstück ist ausgeschöpft.
 */
import { say } from './a11y/say';
import { App, watch } from './app';
import { $opt } from './dom';
import type { Reject } from '../game/reject';
import { ctxOfView, rejectText } from '../content/texts';
import { sfxCalm } from './sound';
import { fixedLabel, shakeEl, TAP, toast } from './feedback';

/** Aktionen am Tisch: Ablehnungen dazu erscheinen am Stapel, alles andere als Toast. */
export const TABLE_ACT = /^(sh(?!bet)|dk|cb|pa|sc|ro|mm|gi|gl|ra|bu)[a-z]*$|^(swap|swapAll|pass|knock|keep|take|skip)$/;

/** Ablehnungen, die nie an den Tisch gehören: Plätze und Netz. */
const isSeatOrNet = (r: Reject): boolean => /^(seat|net)\./.test(r.e);

/** Was soll wackeln? Erst die gemerkten Karten, sonst der Knopf zur Aktion, sonst der eigene Platz. */
function rejectTargets(act: string | null): HTMLElement[] {
  if (act && TAP.act === act && Date.now() - TAP.at < 8000) {
    const els = TAP.sel.map((q) => $opt(q)).filter((x): x is HTMLElement => !!x);
    if (els.length) return els;
  }
  const btn = act ? $opt(`#me [data-act="${act}"], #center [data-act="${act}"]`) : null;
  if (btn) return [btn];
  const me = $opt('#me');
  return me ? [me] : [];
}

/**
 * Grund am Tisch: Lehnt der Gastgeber einen Zug ab, wackelt die angetippte Karte und der Grund steht klein am
 * Stapel. Lobby, Plätze, Netz und alles in Fenstern bleiben Toasts. `act` ist der Typ der abgelehnten Aktion.
 */
export function showReject(r: Reject, act?: string | null, fallback?: string): void {
  // Gier: Doppeltipp oder alte Vorwahl. Der neue Stand ist schon da, dazu gibt es nichts zu sagen
  if (r.e === 'gi.stale' || r.e === 'gl.stale' || r.e === 'ra.stale') return;
  const text = rejectText(r, ctxOfView(App.view), fallback);
  if (!text) return;
  watch.rej?.(r.e, act ?? null, text, r.a);
  const v = App.view;
  const atTable =
    !!v &&
    v.phase !== 'lobby' &&
    document.body.classList.contains('ingame') &&
    !!act &&
    TABLE_ACT.test(act) &&
    !isSeatOrNet(r) &&
    !$opt('#overlay .modal') &&
    !$opt('#modal .paper') &&
    !!$opt('#center');
  if (!atTable) {
    toast(text);
    return;
  }
  for (const el of rejectTargets(act ?? null)) shakeEl(el);
  // Toasts liest der Vorleser schon über #toasts, der Grund am Stapel kommt hierüber
  say(text, 'mine');
  sfxCalm('nope', 400);
  fixedLabel('nopelbl', text, $opt('#center .pile') ?? $opt('#center'), 2600, 14);
}
