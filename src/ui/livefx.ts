/*
 * Würfe, Klänge und Effekte aus dem Dev-Menü laufen sofort, auch während eine Shithead-Sequenz die Ansicht zurückhält.
 * Ein eigener Wasserstand sorgt dafür, dass nach Laden, Neuverbinden oder Aufwachen nichts nachgespielt wird.
 */
import type { View } from '../game/types';
import { App, watch } from './app';
import { muted } from './blocked';
import { playDevFx, type DevEntry } from './devfx';
import { playSounds, type SoundEntry } from './soundboard';
import { clearTossMarks, playToss, type TossEntry } from './toss';

/** So lange nach dem Sichtbarwerden nur abgleichen, gestaute Nachrichten dröhnen sonst auf einmal los. */
export const FX_WAKE_MS = 1500;
/** Mehr neue Würfe auf einmal heißt, es fehlten Ansichten: nicht nachspielen. */
const MAX_TOSS_BURST = 3;
/** Mehr Dev-Effekte auf einmal spielen nicht ab, nur die letzten */
const MAX_DEV_FX = 4;

export function liveFx(v: View): void {
  const top = v.log.reduce((mx, e) => Math.max(mx, e.n), 0);
  // Zurück in die Lobby: Zeichen vom Tisch weg, was mit dieser Ansicht noch vom Tisch kam, spielt nicht mehr.
  // In der Lobby selbst kleben Würfe an den Plätzen (W28)
  const fromTable = v.phase === 'lobby' && !!App.view && App.view.phase !== 'lobby';
  if (fromTable) clearTossMarks();
  if (fromTable || App.fxSync || document.hidden || Date.now() < App.fxQuietUntil || top < App.fxN) {
    App.fxN = top;
    App.fxSync = false;
    return;
  }
  const fresh = v.log.filter((e) => e.n > App.fxN && !muted(v, e));
  App.fxN = top;
  // Effekte aus dem Dev-Menü des Hosts, auch in der Lobby
  fresh
    .filter((e): e is DevEntry => e.k === 'dev')
    .slice(-MAX_DEV_FX)
    .forEach(playDevFx);
  if (!fresh.length) return;
  const tosses = fresh.filter((e): e is TossEntry => e.k === 'toss');
  if (tosses.length && tosses.length <= MAX_TOSS_BURST) tosses.forEach(playToss);
  // Klänge gibt es in der Lobby nicht (act lehnt ab), Altes aus der Partie spielt dort nicht nach
  if (v.phase === 'lobby') return;
  for (const e of fresh)
    if (e.k === 'emote' || e.k === 'sound' || (e.k === 'toss' && tosses.length <= MAX_TOSS_BURST)) watch.fx?.(v, e);
  const sounds = fresh.filter((e): e is SoundEntry => e.k === 'sound');
  if (sounds.length) playSounds(sounds);
}
