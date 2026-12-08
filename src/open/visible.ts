/* Welche offenen Tische die Liste zeigt (2.16), ohne DOM, Test in tests/unit/open-list.test.ts */
import type { GameKind } from '../game/types';
import type { OpenRow } from '../net/directory';

/**
 * Ohne Spiele, die dieses Gerät nicht anbietet, und ohne blockierte Gastgeber. Lobby vor laufend, sonst bleibt die
 * gemischte Reihenfolge der Datenbank, damit erfundene Tische mit vielen freien Plätzen nicht alle echten verdrängen.
 */
export function visibleTables(
  rows: OpenRow[],
  offered: readonly GameKind[],
  blocked: (dh: string) => boolean,
): OpenRow[] {
  return rows
    .filter((r) => offered.includes(r.spiel) && !blocked(r.kennung))
    .sort((a, b) => Number(a.laeuft) - Number(b.laeuft));
}
