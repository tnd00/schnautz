/*
 * Zustandszeichen am Tisch wieder bunt (Wunsch des Users 15.12.2026, löst „In Tinte“ aus 2.26.2 ab). Jede Stelle zeigt,
 * was sie vor 2.26.2 zeigte, als Emoji. Krone, Haufen, Durak, Pokal und Handschlag zeigen ein generiertes Bild in einem
 * festen Kasten (.sg): bis sign-pics.ts geladen ist mit dem Emoji darin, danach mit dem Bild, so springt nichts.
 * Texte (Verlauf, Regeln, Chat, Sprüche, Ansagen) bleiben Emojis (Entscheidung des Users).
 */
import { esc } from './dom';
import { sym } from './symbols';

/** Emojis mit generiertem Bild, Schlüssel in sign-pics.ts */
export const SIGN_PIC: Readonly<Record<string, string>> = {
  '👑': 'crown',
  '💩': 'heap',
  '🤡': 'cap',
  '🏆': 'trophy',
  '🤝': 'shake',
  '🎩': 'lidhat',
  '🫏': 'mule',
  '🟤': 'dung',
  '🐹': 'hamster',
  '🚪': 'doormat',
  '🛋️': 'sofa',
};

let URLS: Readonly<Record<string, string>> = {};
let wait: Promise<void> | null = null;
let quiet = false;

/** Lädt die Bilder höchstens einmal, ein Fehler gibt den nächsten Versuch frei */
export function loadSignPics(): Promise<void> {
  if (!wait) quiet = true;
  wait ??= import('./sign-pics')
    .then((m) => {
      URLS = m.SIGN_PICS;
      // Gleich mitholen, sonst steht beim ersten Zeigen kurz ein leerer Kasten
      if (typeof Image !== 'undefined') for (const url of Object.values(URLS)) new Image().src = url;
    })
    .catch(() => {
      wait = null;
    })
    .finally(() => (quiet = false));
  return wait;
}

/** Lädt das Stück gerade still? Dann lädt ein Fehler die Seite nicht neu (vite:preloadError in main.ts) */
export const signPicsLoading = (): boolean => quiet;

/**
 * HTML eines Zeichens aus seinem Emoji. Mit `say` liest der Vorleser es mit diesem Namen, vor und nach dem Laden
 * gleich. Ohne `say` bleibt ein Bild stumm (der Text daneben sagt es), ein Emoji liest sich wie früher selbst.
 */
export function sign(ch: string, say?: string): string {
  const a = say ? ` role="img" aria-label="${esc(say)}"` : '';
  const key = Object.hasOwn(SIGN_PIC, ch) ? SIGN_PIC[ch] : undefined;
  if (!key) return say ? `<span${a}>${esc(ch)}</span>` : esc(ch);
  if (!wait) void loadSignPics();
  const url = Object.hasOwn(URLS, key) ? URLS[key] : undefined;
  return `<i class="sg"${a || ' aria-hidden="true"'}>${url ? `<img src="${url}" alt="" draggable="false">` : esc(ch)}</i>`;
}

/** Zeichen über einer großen Meldung: die sechs als Bild über sign, alle anderen wie bisher über sym */
export const annIcon = (ch: string): string => (Object.hasOwn(SIGN_PIC, ch) ? sign(ch) : sym(ch));
