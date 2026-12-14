import { TAUNTS, tauntsWanted } from '../content/taunt-pots';
import { hashStr } from './dom';
import { TABLE } from '../content/texts/table';

/** Daten für die Platzhalter. `what` ist der Titel des Verlierers im laufenden Spiel, etwa „Shithead“ oder „Durak“. */
export interface TauntData {
  name?: string;
  n?: number;
  what?: string;
}

/** Bildschirm-Töpfe nachgeladener Spiele (Pasch), ihr Stück trägt sie beim Laden ein, nie ins Einstiegsstück */
export const LAZY_SCREEN: Record<string, readonly string[]> = {};

/**
 * Frecher Spruch aus einer Kategorie. Mit `seed` immer derselbe (stabil über Neuzeichnen),
 * sonst zufällig. Platzhalter {name}, {n} und {what} werden ersetzt. Fehlt `what` (oder ist leer,
 * wie bei Spielen ohne Verlierertitel), steht dort „Verlierer“.
 */
export function taunt(cat: string, data?: TauntData | null, seed?: string | number): string {
  const arr = TAUNTS.screen[cat] ?? LAZY_SCREEN[cat] ?? [];
  if (!arr.length) {
    tauntsWanted();
    return '';
  }
  const i = seed != null ? hashStr(String(seed) + cat) % arr.length : Math.floor(Math.random() * arr.length);
  const name = data?.name || TABLE.someone;
  const n = data?.n != null ? String(data.n) : '';
  const what = data?.what || TABLE.loser;
  // Ersetzen per Funktion, damit $-Zeichen im Namen nicht als Muster gelten
  return (
    arr[i]
      .replace(/\{name\}/g, () => name)
      .replace(/\{n\}/g, () => n)
      .replace(/\{what\}/g, () => what)
      // Ein Zeichen am Ende bricht nie allein in die nächste Zeile
      .replace(/ (\p{Extended_Pictographic}[\p{Extended_Pictographic}\uFE0F\u200D]*)$/u, '\u00A0$1')
  );
}
