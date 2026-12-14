import { cosmIds, isStd } from '../game/cosmetics';
import type { CosmIn } from '../game/types';

/**
 * Kosmetik zum Vorführen ohne App (W38): Eis-Würfel und jede Liste mit dem ganzen Katalog, das Freischaltbare zuerst.
 * Geht wie aus der App als Aktion `cosm` über den Gastgeber, der damit auch jeden Wurf aus dem Katalog annimmt
 * (ownsCosm). Ganz zu sehen sind die Listen, solange der Merker `allcosm` steht (myMenu in src/ui/toss.ts).
 */
export function cosmAll(): CosmIn {
  const list = (art: 'wurf' | 'emote' | 'klang' | 'phrase'): string[] => {
    const ids = cosmIds(art);
    const std = ids.filter((id) => isStd(art, id.slice(art.length + 1)));
    return [...ids.filter((id) => !std.includes(id)), ...std];
  };
  return {
    wuerfel: 'wuerfel.eis',
    wurf: list('wurf'),
    emote: list('emote'),
    klang: list('klang'),
    phrase: list('phrase'),
    badge: true,
  };
}
