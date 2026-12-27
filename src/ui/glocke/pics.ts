/* Bilder von Klingelstreich (Satz „Haustür“, Wahl des Users 27.12.2026). Lädt mit dem Stück */
const KARTEN = import.meta.glob<string>('../../assets/klingel/*-*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
import gedrueckt from '../../assets/klingel/gedrueckt.webp?url';
import ruecken from '../../assets/klingel/ruecken.webp?url';
import ruhe from '../../assets/klingel/ruhe.webp?url';

export const BELL = { ruhe, gedrueckt };
const MOTIV: Readonly<Record<string, string>> = { a: 'pizza', b: 'paket', c: 'katze', d: 'stiefel' };

/** Bild zur Karte `a31`: drei Pizzen */
export const cardPic = (c: string): string => KARTEN[`../../assets/klingel/${MOTIV[c[0]]}-${c[1]}.webp`] ?? ruecken;

let warm: HTMLImageElement[] = [];
/** Alle Karten vorher holen und entpacken, sonst wären manche später zu sehen als andere */
export function preload(): void {
  if (warm.length || typeof Image === 'undefined') return;
  warm = [...Object.values(KARTEN), ruecken, ruhe, gedrueckt].map((src) => {
    const i = new Image();
    i.src = src;
    i.decode?.().catch(() => 0);
    return i;
  });
}
