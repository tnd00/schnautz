/*
 * Emotes als Bilder (2.23, Runde 6 in ~/Developer/schnautz-kosmetik, Bewegung in emote/neu/bewegung.md). Die Kennung
 * bleibt das Zeichen, nur das Bild wechselt. Im Menü und bei weniger Bewegung immer das Standbild, animierte Emotes
 * (ANIM) spielen beim Aufsteigen ihr Bild einmal ab (letztes Bild = Standbild). Das Feuerwerk hat seinen eigenen Weg (toss.ts).
 */
const PIC = import.meta.glob<string>('../assets/cosmetics/emote/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** Bilddatei je Zeichen (bewegung.md) */
const FILE: Readonly<Record<string, string>> = {
  '😂': 'lachen',
  '🫵': 'zeigen',
  '🤡': 'clown',
  '💩': 'kacke',
  '🔥': 'feuer',
  '😭': 'heulen',
  '👏': 'klatschen',
  '🙈': 'affe',
  '🤝': 'handschlag',
  '🙏': 'bitte',
  '🥳': 'party',
  '😎': 'cool',
  '🫠': 'schmelzen',
  '🤯': 'explodieren',
  '🦄': 'einhorn',
  feuerwerk: 'feuerwerk-still',
  // AW3 (14.12.2026), Bewegung folgt später
  '😱': 'schrei',
  '👻': 'gespenst',
  '🍿': 'popcorn',
  '😈': 'teufelchen',
  '🐐': 'ziege',
  '🫢': 'ups',
  // Meister-Items Schnautz und Rommé (27.12.2026), ohne eigenes Zeichen wie das Feuerwerk
  asse: 'asse',
  joker: 'joker',
};
/**
 * Animiert nur ab episch (Entscheidung des Users G2-8, 14.12.2026, KW1). 🤯 und 🦄 sind selten und bleiben still,
 * ihre Fassungen -anim liegen für später bereit. Die Asse lodern 2 s, der Joker hüpft 2,4 s.
 */
const ANIM = new Set<string>(['asse', 'joker']);

const url = (name: string | undefined): string | undefined =>
  name ? PIC[`../assets/cosmetics/emote/${name}.webp`] : undefined;

/** Standbild eines Emotes, sonst undefined (dann bleibt das Zeichen) */
export const emoteStill = (e: string): string | undefined => url(FILE[e]);

/** Animierte Fassungen, einmal geladen. Jede Vorführung bekommt eine eigene Blob-Adresse, sonst läuft sie nicht neu */
const blobs = new Map<string, Promise<Blob | null>>();
const READY = new Map<string, Blob>();

/**
 * Bild für das Aufsteigen: animiert als frische Blob-Adresse, wenn sie schon geladen ist, sonst das Standbild (und die
 * Animation lädt fürs nächste Mal). `revoke` gibt die Adresse wieder frei.
 */
export function emoteFlyPic(e: string, still: boolean): { src: string; revoke: () => void } | null {
  const s = emoteStill(e);
  if (!s) return null;
  const a = !still && ANIM.has(e) ? url(`${FILE[e]}-anim`) : undefined;
  if (!a) return { src: s, revoke: () => undefined };
  if (!blobs.has(e))
    blobs.set(
      e,
      fetch(a)
        .then((r) => (r.ok ? r.blob() : null))
        .catch(() => null),
    );
  const ready = READY.get(e);
  if (!ready) {
    void blobs.get(e)!.then((b) => (b ? READY.set(e, b) : blobs.delete(e)));
    return { src: s, revoke: () => undefined };
  }
  const src = URL.createObjectURL(ready);
  return { src, revoke: () => URL.revokeObjectURL(src) };
}

/** Eigenes Menü mit animierten Emotes: schon laden, damit das erste Aufsteigen läuft */
export function preloadEmotes(list: readonly string[]): void {
  for (const e of list) if (ANIM.has(e) && !READY.has(e)) emoteFlyPic(e, false);
}
