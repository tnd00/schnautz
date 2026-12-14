/*
 * Zustandszeichen in Tinte (2.26.2, Regel von a0): Was am Tisch einen Zustand zeigt (Sieger, Verlierer, Titel, Folgen
 * einer Runde), ist einfarbig in der Farbe des Textes. Was jemand besitzt und schickt, bleibt bunt. Die Bilder liegen
 * in src/assets/ink und bleiben eigene Dateien (vite.config.ts), die Masken stehen in shithead-flow.css.
 */

export type Ink =
  | 'crown'
  | 'heap'
  | 'cap'
  | 'medal'
  | 'broken'
  | 'buoy'
  | 'bubbles'
  | 'boom'
  | 'mega'
  | 'trophy'
  | 'wave'
  | 'shake'
  | 'cards'
  | 'target'
  | 'miss'
  | 'knock'
  | 'star'
  | 'flame'
  | 'wait'
  | 'ball';

/** Mit `say` liest der Vorleser das Zeichen als Bild vor, ohne bleibt es stumm, weil der Text daneben es schon sagt */
export const ink = (i: Ink, say?: string): string =>
  `<i class="ink i-${i}"${say ? ` role="img" aria-label="${say}"` : ' aria-hidden="true"'}></i>`;
