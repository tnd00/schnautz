/*
 * Mau-Mau beim Gastgeber: Wer die vorletzte Karte ohne „Mau“ legt, hat noch MM_MAU_MS zum Rufen. Wessen Frist offen ist,
 * steht im Stand (`mm.late`), die Zeit misst nur dieses Gerät. Nach Neuladen und Gastgeberwechsel laufen offene Fristen
 * deshalb ganz neu. Lädt mit dem Stück src/ui/maumau und trägt sich in `H.mauSync` ein.
 */
import { act } from '../game/actions';
import { MM_MAU_MS } from '../game/constants';
import type { State } from '../game/types';
import { App } from '../ui/app';
import type { Timer } from '../ui/dom';
import { testMs } from './directory';
import { H, hostCommit } from './host';

/** So viel länger wartet der Gastgeber: Bei Gästen steht der Knopf einen Weg später da, und ihr Ruf braucht noch einen */
export const MM_GRACE_MS = 1000;

let of: State | null = null;
const open = new Map<string, Timer>();

/** Vor jedem Versand (hostCommit): neue Fristen starten, erledigte vergessen */
export function mauSync(st: State): void {
  const late = (st.game === 'maumau' && st.phase === 'play' && st.mm?.late) || [];
  for (const [id, t] of open)
    if (st !== of || !late.includes(id)) {
      clearTimeout(t);
      open.delete(id);
    }
  of = st;
  for (const id of late)
    if (!open.has(id))
      open.set(
        id,
        setTimeout(
          () => {
            open.delete(id);
            if (App.role !== 'host' || H.st !== st || !H.live) return;
            if (!act(st, st.host, { type: 'mmlate', p: id }, undefined, true)) hostCommit();
          },
          testMs(MM_MAU_MS + MM_GRACE_MS),
        ),
      );
}

H.mauSync = mauSync;
