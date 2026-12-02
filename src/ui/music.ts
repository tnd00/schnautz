/*
 * Musik auf Startseite und in der Lobby: eine Funk-Schleife (ElevenLabs, src/assets/sfx/QUELLEN.md), am Tisch blendet
 * sie aus. Lädt nach, ob sie laufen soll, entscheidet musicSync in sound.ts. Die Datei (rund 0,5 MB) holt erst der
 * erste Wunsch nach Musik, ein Fehlschlag bleibt still und der nächste Wunsch versucht es neu.
 */
import url from '../assets/music/lobby.mp3';

/** Unter den Klängen, damit Sprüche und Tipps durchkommen */
const VOL = 0.35;

let want = false;
let buf: Promise<AudioBuffer | null> | null = null;
let cur: { src: AudioBufferSourceNode; g: GainNode } | null = null;

function fadeOut(): void {
  if (!cur) return;
  const { src, g } = cur;
  cur = null;
  try {
    const t = g.context.currentTime;
    g.gain.setTargetAtTime(0, t, 0.25);
    src.stop(t + 1.5);
  } catch {
    /* Kontext schon zu */
  }
}

/** Musik an oder aus. `out` ist der Hauptregler des Kontexts, also gelten Stumm und Lautstärke mit. */
export function sync(ac: AudioContext | null, on: boolean, out: AudioNode | null): void {
  want = on && !!ac && !!out;
  if (!want || !ac || !out) return fadeOut();
  // Läuft schon im selben Kontext: nur wieder hochblenden
  if (cur?.g.context === ac) {
    cur.g.gain.setTargetAtTime(VOL, ac.currentTime, 0.5);
    return;
  }
  fadeOut();
  buf ??= fetch(url)
    .then((r) => r.arrayBuffer())
    .then((b) => ac.decodeAudioData(b))
    .catch(() => (buf = null));
  void buf.then((b) => {
    if (!b || !want || cur || ac.state !== 'running') return;
    const src = ac.createBufferSource();
    const g = ac.createGain();
    src.buffer = b;
    src.loop = true;
    g.gain.value = 0;
    g.gain.setTargetAtTime(VOL, ac.currentTime, 0.6);
    src.connect(g);
    g.connect(out);
    src.start();
    cur = { src, g };
  });
}
