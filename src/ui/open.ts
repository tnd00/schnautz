/*
 * Öffner für das Stück offener Tische (src/open, 2.16). Nichts aus src/open statisch importieren, sonst landet es im
 * Einstiegsstück (npm run size).
 */
import type { OpenCmd } from '../open';

const mod = () => import('../open');

/** Wächter für Chat und Namen anmelden (src/game/open-guard.ts). Liefert false, wenn das Stück nicht lädt. */
export const loadGuard = (): Promise<boolean> =>
  mod().then(
    (m) => (m.registerGuard(), true),
    () => false,
  );

/** Bögen „Offene Tische“, „Melden oder blockieren“, „Kurzsprüche“ und der Knopf „Offener Tisch“ in der Lobby */
export const openCmd = (k: OpenCmd, stake?: number): void => void mod().then((m) => m.run(k, stake));
