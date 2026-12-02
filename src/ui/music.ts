/*
 * Musik in der Lobby und leiser am Tisch: je eine Funk-Schleife (ElevenLabs, src/assets/sfx/QUELLEN.md). Beide lassen
 * sich im Bogen „Ton“ einzeln abschalten, die Lautstärke teilen sie. Beim Wechsel blendet die eine aus, die andere
 * weich ein und macht dort weiter, wo sie aufgehört hat. Während Jingles und Zeremonie schweigt sie (duck, ZER.on).
 * Lädt nach, musicSync in sound.ts stößt an. Jedes Stück (rund 0,5 MB) holt erst der erste Wunsch danach.
 */
import lobby from '../assets/music/lobby.mp3';
import table from '../assets/music/table.mp3';
import { App } from './app';
import { ZER } from './ceremony';
import { $ } from './dom';
import { prefs } from './prefs';
import { audio, master, sfx, sfxCount, unlockAudio } from './sound';

export type Track = 'lobby' | 'table';
const URL: Record<Track, string> = { lobby, table };
/** Unter den Klängen, am Tisch deutlich leiser, damit Sprüche und Tipps durchkommen */
const VOL: Record<Track, number> = { lobby: 0.35, table: 0.1 };
/**
 * Die Dateien tragen je 0,5 s echte Musik vor und nach der Schleife, wiederholt wird nur [PRE, PRE + LEN). So stören
 * Polster und Stille des MP3-Kodierers an den Dateienden nicht. LEN sind je 16 Takte (loopfind.py beim Schneiden).
 */
const PRE = 0.5;
const LEN: Record<Track, number> = { lobby: 36.569206, table: 41.74839 };

let want: Track | '' = '';
/** Dev-Menü: dieses Stück statt des üblichen ('' still), null wie eingestellt */
let force: Track | '' | null = null;
const BUF = new Map<Track, Promise<AudioBuffer | null>>();
/** Fertig dekodierte Stücke, fürs Dev-Menü */
const READY = new Set<Track>();
/** Wo jedes Stück zuletzt stand (Sekunden ab Schleifenanfang), damit es nach dem Tisch nicht von vorn beginnt */
const POS: Record<Track, number> = { lobby: 0, table: 0 };
let cur: { track: Track; src: AudioBufferSourceNode; g: GainNode; at: number; from: number } | null = null;
/** Bis wann ein Jingle läuft */
let duckUntil = 0;
let duckT: ReturnType<typeof setTimeout> | null = null;

function fadeOut(): void {
  if (!cur) return;
  const { track, src, g, at, from } = cur;
  cur = null;
  try {
    const t = g.context.currentTime;
    POS[track] = (from + t - at) % LEN[track];
    g.gain.setTargetAtTime(0, t, 0.4);
    src.stop(t + 2.5);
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
      .then((d) => (READY.add(track), d))
      .catch(() => {
        BUF.delete(track);
        return null;
      });
    BUF.set(track, b);
  }
  return b;
}

/** Ziel-Lautstärke jetzt: still während Jingle und Zeremonie, sonst Stück mal Musiklautstärke */
const level = (t: Track): number => (ZER.on || Date.now() < duckUntil ? 0 : VOL[t] * prefs().musicVol);

/**
 * Lobby-Musik erst ab Lobby (Tisch eröffnet oder beigetreten), am Tisch die leise, auf der Startseite keine. Dazu Ton
 * an, das jeweilige Stück an und Tab sichtbar. Ausgang ist der Hauptregler, also gilt die Lautstärke mit.
 */
export function sync(): void {
  const ac = audio();
  const p = prefs();
  const track: Track | '' =
    force ??
    (document.body.classList.contains('ingame')
      ? p.musicTable
        ? 'table'
        : ''
      : $('#scr-lobby').hidden || !p.music
        ? ''
        : 'lobby');
  want = ac && !App.muted && !document.hidden ? track : '';
  if (!want || !ac) return fadeOut();
  // Läuft schon im selben Kontext: nur die Lautstärke nachführen (Regler, Jingle vorbei, Zeremonie vorbei)
  if (cur?.track === want && cur.g.context === ac) {
    cur.g.gain.setTargetAtTime(level(want), ac.currentTime, level(want) ? 0.8 : 0.08);
    return;
  }
  fadeOut();
  const t = want;
  const out = master(ac);
  void load(ac, t).then((b) => {
    if (!b || want !== t || cur || ac.state !== 'running') return;
    const src = ac.createBufferSource();
    const g = ac.createGain();
    src.buffer = b;
    src.loop = true;
    src.loopStart = PRE;
    src.loopEnd = PRE + LEN[t];
    g.gain.value = 0;
    // Weich einblenden, rund drei Sekunden
    g.gain.setTargetAtTime(level(t), ac.currentTime, 1);
    src.connect(g);
    g.connect(out);
    const from = POS[t] % LEN[t];
    src.start(0, PRE + from);
    cur = { track: t, src, g, at: ac.currentTime, from };
  });
}

/** Dev-Menü: Stand der Musik */
export const musicStatus = (): {
  want: Track | '';
  force: Track | '' | null;
  cur: Track | '';
  ready: Track[];
  duck: number;
} => ({
  want,
  force,
  cur: cur?.track ?? '',
  ready: [...READY],
  duck: Math.max(0, duckUntil - Date.now()),
});

/** Dev-Menü: ein Stück erzwingen, '' für Stille, null für wie eingestellt */
export function musicForce(t: Track | '' | null): void {
  force = t;
  sync();
}

/** Ein Jingle läuft `sec` Sekunden: Musik schnell aus, danach weich wieder ein. */
export function duck(sec: number): void {
  duckUntil = Math.max(duckUntil, Date.now() + sec * 1000 + 300);
  sync();
  if (duckT) clearTimeout(duckT);
  duckT = setTimeout(sync, duckUntil - Date.now() + 20);
}

/** Was beim Antippen klingt: Knöpfe, Schalter, Reiter, Regler und alles mit einer Aktion, keine Textfelder */
const TAPPABLE =
  'button, a[href], [data-act], [role=button], [role=radio], [role=tab], [role=switch], input[type=checkbox], input[type=range]';

/**
 * Jede Aktion klingt: Ein Tipp bekommt einen leisen Ton, außer die Aktion spielt im selben Moment selbst einen (Karte,
 * Emoji, Ablehnung). Der erste Tipp schaltet den Ton frei, Musik gibt es trotzdem erst ab der Lobby.
 */
document.addEventListener(
  'click',
  (e) => {
    const el = e.target instanceof Element ? e.target.closest(TAPPABLE) : null;
    if (!el || el.matches(':disabled')) return;
    unlockAudio();
    const n = sfxCount();
    setTimeout(() => sfxCount() === n && sfx('tap', 0.6), 0);
  },
  true,
);
