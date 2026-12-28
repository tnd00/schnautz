/*
 * Frist der Spielshow (src/game/show.ts) beim Gastgeber: Nur das Rad hält von selbst an, danach sitzen alle mit dem
 * gezogenen Spiel in der Lobby. Sie kommt nur aus dem Stand (`at` und `dreh`), deshalb läuft sie nach Neuladen und
 * Gastgeberwechsel neu an. Lädt mit der Brücke, der Übergabe (handover.ts) oder beim Fortsetzen (hostResume) und trägt
 * sich in `H.showSync` ein.
 */
import { REJECT_TEXT } from '../content/texts/reject';
import { SHOW_REJECT } from '../content/texts/show';
import { halt } from '../game/show';
import type { State } from '../game/types';
import { App } from '../ui/app';
import type { Timer } from '../ui/dom';
import { loadGame } from '../ui/game-ui';
import { H, hostCommit } from './host';

/** Millisekunden: das Rad bis zur Lobby. `spin` dreht es, dann bleibt Zeit zum Lesen und der Gastgeber darf neu drehen */
export const SHOW_MS = { wheel: 6000, spin: 4000 };

const T = { st: null as State | null, dreh: 0, t: null as Timer | null };

function stop(): void {
  if (T.t) clearTimeout(T.t);
  Object.assign(T, { st: null, t: null });
  H.show = 0;
}

/** Vor jedem Versand (hostCommit): Frist zum Zustand der Show, `H.show` geht als `show` in alle Ansichten */
export function showSync(st: State): void {
  const s = st.evening?.show;
  if (st.phase !== 'lobby' || s?.at !== 'rad') return stop();
  if (T.st !== st || T.dreh !== s.dreh) {
    stop();
    Object.assign(T, { st, dreh: s.dreh });
    H.show = Date.now() + SHOW_MS.wheel;
    // Das gezogene Spiel gleich holen, bis zum Start ist es meistens da
    void loadGame(st.game, true).catch(() => 0);
  }
  if (T.t) clearTimeout(T.t);
  T.t = setTimeout(() => {
    // War die Leitung gerade weg, stellt der nächste Versand die Uhr neu
    if (App.role !== 'host' || H.st !== st || !H.live || T.st !== st) return;
    halt(st);
    hostCommit();
  }, H.show - Date.now());
}

Object.assign(REJECT_TEXT, SHOW_REJECT);
H.showSync = showSync;
