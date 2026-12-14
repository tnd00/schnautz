/* Wächter offener Tische (2.16): Kurzsprüche, Namensfilter, gesperrte und blockierte Geräte. Mehrfach aufrufen schadet nicht */
import { PHRASES, phraseOf } from '../content/texts/quick';
import { ownsCosm } from '../game/cosmetics';
import { nameOk } from '../game/names-filter';
import { setOpenGuard } from '../game/open-guard';
import { rj } from '../game/reject';
import { isBlocked } from './blocked';

export function registerGuard(): void {
  setOpenGuard({
    chat: (t, p) => {
      const name = phraseOf(t);
      return !!name && ownsCosm(p, 'phrase', name);
    },
    phrase: (name) => (Object.hasOwn(PHRASES, name) ? PHRASES[name] : undefined),
    names: (st) => st.players.every((p) => nameOk(p.name)),
    hello: (st, name, dh) => {
      // Ohne Kennung ließe sich niemand blockieren oder sperren
      if (!dh) return rj('open.device');
      if (st.ban?.includes(dh) || isBlocked(dh)) return rj('seat.kicked');
      return nameOk(name) ? null : rj('open.name');
    },
  });
}
