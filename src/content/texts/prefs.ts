/* Bogen „Bedienung“ (src/ui/render/prefs.ts). Nur dort importieren, sonst landet er im Einstiegsstück. */

export const PREFS_TEXT = {
  title: 'Bedienung',
  lead: 'Gilt nur auf diesem Gerät.',
  calm: 'Ruhig',
  calmSub: 'Weniger Bewegung am Tisch, jeder Text bleibt',
  calmOpts: [
    ['auto', 'Wie das Gerät'],
    ['on', 'An'],
    ['off', 'Aus'],
  ],
  drag: 'Karten ziehen',
  dragSub: 'Karten mit dem Finger auf den Stapel schieben, Tippen geht immer',
  zones: 'Trefferflächen anzeigen',
  zonesSub: 'Zeigt beim Ziehen, wo Loslassen zählt',
  zoom: 'Zoomen mit zwei Fingern',
  zoomSub: 'Aus, damit beim Spielen nichts verrutscht. Schalte es an, wenn du größer lesen willst',
  dragSame: 'Gleiche Karten mitziehen',
  dragSameSub: 'Bei Shithead kommen beim Ziehen ohne Wahl alle gleichen Karten mit',
  haptic: 'Vibration',
  hapticSub: 'Kurz brummen, wenn dir etwas passiert',
  shake: 'Schütteln zum Würfeln',
  shakeSub: 'Bei Pasch das Handy zwei-, dreimal schütteln, dann fliegen die Würfel',
} as const;
