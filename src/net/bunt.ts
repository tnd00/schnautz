/*
 * Bunt beim Gastgeber: Wer die vorletzte Karte ohne Ruf legt, hat noch BU_RUF_MS dafür. Wessen Frist offen ist, steht im
 * Stand (`bu.late`), die Zeit misst nur dieses Gerät. Nach Neuladen und Gastgeberwechsel laufen offene Fristen deshalb
 * ganz neu. Lädt mit dem Stück src/ui/bunt und trägt sich in `H.buSync` ein.
 */
import { act } from '../game/actions';
import { BU_RUF_MS } from '../game/constants';
import type { State } from '../game/types';
import { App } from '../ui/app';
import type { Timer } from '../ui/dom';
import { testMs } from './directory';
import { H, hostCommit } from './host';

/** So viel länger wartet der Gastgeber: Bei Gästen steht der Knopf einen Weg später da, und ihr Ruf braucht noch einen */
export const BU_GRACE_MS = 1000;

let of: State | null = null;
const open = new Map<string, Timer>();

/** Ging die Person erst, als ihre Karte schon lag? Eine KI, die selbst vergessen hat, zahlt dagegen ihre Strafe (R18) */
function took(st: State, id: string): boolean {
  if (!st.players.find((p) => p.id === id)?.bot) return false;
  const e = st.log.filter((x) => (x.k === 'tobot' || x.k === 'buplay') && x.p === id).at(-1);
  return e?.k === 'tobot';
}

/** Vor jedem Versand (hostCommit): übernommene Fristen beantworten, neue starten, erledigte vergessen */
export function buSync(st: State): void {
  const on = st.game === 'bunt' && st.phase === 'play';
  if (on) for (const id of [...(st.bu?.late ?? [])]) if (took(st, id)) act(st, id, { type: 'buruf' }, undefined, true);
  const late = (on && st.bu?.late) || [];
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
            if (!act(st, st.host, { type: 'bulate', p: id }, undefined, true)) hostCommit();
          },
          testMs(BU_RUF_MS + BU_GRACE_MS),
        ),
      );
}

H.buSync = buSync;
