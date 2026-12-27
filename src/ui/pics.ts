/*
 * Zugriff auf die Bilder der Kosmetik im Einstiegsstück: Das Stück cosm-pics.ts lädt mit dem ersten Zeichnen nach
 * (render/index.ts), danach zeichnet die Seite einmal neu. Bis dahin Zeichen und Initialen.
 */
import type { View } from '../game/types';

type Pics = typeof import('./cosm-pics');
let P: Pics | null = null;
let loading: Promise<void> | null = null;
let failedAt = 0;
/** Nach einem Fehler so lange kein neuer Versuch, sonst lädt jedes Zeichnen das Stück erneut */
const RETRY_MS = 30_000;

export const pics = (): Pics | null => P;
/** Zeichen eines Emotes, solange sein Bild fehlt. Asse und Joker haben kein eigenes */
export const signOf = (e: string): string => (e === 'asse' ? '🔥' : e === 'joker' ? '🃏' : e);
/** Lädt das Stück gerade still? Dann lädt ein Fehler die Seite nicht neu (vite:preloadError in main.ts) */
export const picsLoading = (): boolean => !!loading && !P;

/** Lädt das Stück einmal (nach einem Fehler frühestens nach RETRY_MS wieder), `done` zeichnet danach neu */
export function loadPics(done?: () => void): Promise<void> {
  if (P || Date.now() - failedAt < RETRY_MS) return Promise.resolve();
  loading ??= import('./cosm-pics').then(
    (m) => {
      P = m;
      loading = null;
      done?.();
    },
    () => {
      loading = null;
      failedAt = Date.now();
    },
  );
  return loading;
}

/**
 * Avatar eines Platzes als <img>, leer ohne (Web, unsichtbar, Bilder noch nicht geladen). Eine KI zeigt immer ihren
 * Roboter (A4). `cls` setzt die Größe
 */
export function avatarImg(v: View | null | undefined, pid: string, cls: string): string {
  const p = v?.players.find((x) => x.id === pid);
  const src = p?.bot ? P?.botPic() : P?.avatarPic(p?.cosm?.avatar);
  return src ? `<img class="${cls}" src="${src}" alt="" draggable="false">` : '';
}
