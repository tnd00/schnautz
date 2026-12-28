/*
 * Rausschmiss beim Gastgeber (Regel 14): Gibt es nur einen Zug, wartet die Figur drei Sekunden auf den Finger, dann läuft
 * sie allein. Die Zeit misst nur dieses Gerät, nach Neuladen und Gastgeberwechsel beginnt sie neu. Für die KI und für
 * Leute, die weg sind, zieht ohnehin die KI. Lädt mit dem Stück src/ui/raus und trägt sich in `H.raSync` ein.
 */
import { act } from '../game/actions';
import { raMoves, raOf, raRules } from '../game/raus';
import type { State } from '../game/types';
import { App } from '../ui/app';
import type { Timer } from '../ui/dom';
import { testMs } from './directory';
import { H, hostCommit } from './host';

export const RA_ALONE_MS = 3000;

let of: State | null = null;
let at = -1;
let timer: Timer | null = null;

/** Der Würfel liegt und es gibt genau einen Zug */
function einziger(st: State): boolean {
  const S = raOf(st);
  const p = st.players[st.turn];
  return st.phase === 'play' && !!S?.pick && !!p && raMoves(S, raRules(st), p.id, S.d).length === 1;
}

/** Vor jedem Versand, nach noteMemo: Die drei Sekunden beginnen erst, wenn der Würfel liegt */
export function raSync(st: State): void {
  const S = raOf(st);
  const p = st.players[st.turn];
  const allein = !!p && !p.bot && !p.away && einziger(st);
  const t = allein && S ? S.t : -1;
  if (st === of && t === at) return;
  if (timer) clearTimeout(timer);
  timer = null;
  of = st;
  at = t;
  if (!allein) return;
  timer = setTimeout(
    () => {
      timer = null;
      // Vor der Prüfung: War der Gastgeber gerade nicht verbunden, beginnt die Zeit mit dem nächsten Versand neu
      at = -1;
      if (App.role !== 'host' || H.st !== st || !H.live) return;
      if (!act(st, st.host, { type: 'rago', t }, undefined, true)) hostCommit();
    },
    Math.max(0, H.memoUntil - Date.now()) + testMs(RA_ALONE_MS),
  );
}

H.raSync = raSync;
H.raOnly = einziger;
