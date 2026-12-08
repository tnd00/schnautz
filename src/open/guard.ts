/* Wächter offener Tische (2.16): Kurzsprüche, Namensfilter, gesperrte und blockierte Geräte. Mehrfach aufrufen schadet nicht */
import { QUICK } from '../content/texts/quick';
import { nameOk } from '../game/names-filter';
import { setOpenGuard } from '../game/open-guard';
import { rj } from '../game/reject';
import { setMuted } from '../ui/blocked';
import { isBlocked, mutedEntry } from './blocked';

export function registerGuard(): void {
  setMuted(mutedEntry);
  setOpenGuard({
    chat: (t) => QUICK.includes(t),
    names: (st) => st.players.every((p) => nameOk(p.name)),
    hello: (st, name, dh) => {
      // Ohne Kennung ließe sich niemand blockieren oder sperren
      if (!dh) return rj('open.device');
      if (st.ban?.includes(dh) || isBlocked(dh)) return rj('seat.kicked');
      return nameOk(name) ? null : rj('open.name');
    },
  });
}
