/*
 * Zugriff auf die Bilder der Kosmetik im Einstiegsstück: Das Stück cosm-pics.ts lädt mit dem ersten Zeichnen nach
 * (render/index.ts), danach zeichnet die Seite einmal neu. Bis dahin Zeichen und Initialen.
 */
import type { View } from '../game/types';

type Pics = typeof import('./cosm-pics');
let P: Pics | null = null;
let loading: Promise<void> | null = null;

export const pics = (): Pics | null => P;

/** Lädt das Stück einmal (bei einem Fehler beim nächsten Mal wieder), `done` zeichnet danach neu */
export function loadPics(done?: () => void): Promise<void> {
  if (P) return Promise.resolve();
  loading ??= import('./cosm-pics').then(
    (m) => {
      P = m;
      done?.();
    },
    () => {
      loading = null;
    },
  );
  return loading;
}

/** Avatar eines Platzes als <img>, leer ohne (Web, KI, unsichtbar, Bilder noch nicht geladen). `cls` setzt die Größe */
export function avatarImg(v: View | null | undefined, pid: string, cls: string): string {
  const src = P?.avatarPic(v?.players.find((p) => p.id === pid)?.cosm?.avatar);
  return src ? `<img class="${cls}" src="${src}" alt="" draggable="false">` : '';
}
