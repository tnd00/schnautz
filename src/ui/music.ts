/*
 * Musik in der Lobby und leiser am Tisch: je eine Funk-Schleife (ElevenLabs, src/assets/sfx/QUELLEN.md), beim Wechsel
 * blendet die eine aus und die andere ein. Lädt nach, was laufen soll, entscheidet musicSync in sound.ts. Jedes Stück
 * (rund 0,5 MB) holt erst der erste Wunsch danach, ein Fehlschlag bleibt still und der nächste versucht es neu.
 */
import lobby from '../assets/music/lobby.mp3';
import table from '../assets/music/table.mp3';
import { App } from './app';
import { $ } from './dom';
import { prefs } from './prefs';
import { audio, master } from './sound';

export type Track = 'lobby' | 'table';
const URL: Record<Track, string> = { lobby, table };
/** Unter den Klängen, am Tisch noch leiser, damit Sprüche und Tipps durchkommen */
const VOL: Record<Track, number> = { lobby: 0.35, table: 0.2 };

let want: Track | '' = '';
const BUF = new Map<Track, Promise<AudioBuffer | null>>();
let cur: { track: Track; src: AudioBufferSourceNode; g: GainNode } | null = null;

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

function load(ac: AudioContext, track: Track): Promise<AudioBuffer | null> {
  let b = BUF.get(track);
  if (!b) {
    b = fetch(URL[track])
      .then((r) => r.arrayBuffer())
      .then((x) => ac.decodeAudioData(x))
      .catch(() => {
        BUF.delete(track);
        return null;
      });
    BUF.set(track, b);
  }
  return b;
}

/**
 * Musik erst ab Lobby (Tisch eröffnet oder beigetreten), am Tisch leiser ein eigenes Stück, auf der Startseite keine.
 * Dazu Ton an, Musik an und Tab sichtbar. Ausgang ist der Hauptregler, also gilt die Lautstärke mit.
 */
export function sync(): void {
  const ac = audio();
  const track: Track | '' = document.body.classList.contains('ingame')
    ? 'table'
    : $('#scr-lobby').hidden
      ? ''
      : 'lobby';
  want = ac && !App.muted && prefs().music && !document.hidden ? track : '';
  if (!want || !ac) return fadeOut();
  const out = master(ac);
  // Läuft schon im selben Kontext: nur wieder hochblenden
  if (cur?.track === want && cur.g.context === ac) {
    cur.g.gain.setTargetAtTime(VOL[want], ac.currentTime, 0.5);
    return;
  }
  fadeOut();
  const t = want;
  void load(ac, t).then((b) => {
    if (!b || want !== t || cur || ac.state !== 'running') return;
    const src = ac.createBufferSource();
    const g = ac.createGain();
    src.buffer = b;
    src.loop = true;
    g.gain.value = 0;
    g.gain.setTargetAtTime(VOL[t], ac.currentTime, 0.6);
    src.connect(g);
    g.connect(out);
    src.start();
    cur = { track: t, src, g };
  });
}
