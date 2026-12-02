/*
 * Musik in der Lobby und leiser am Tisch: je eine Funk-Schleife (ElevenLabs, src/assets/sfx/QUELLEN.md). Beide lassen
 * sich im Bogen „Ton“ einzeln abschalten, die Lautstärke teilen sie. Beim Wechsel blendet die eine aus, die andere
 * weich ein und macht dort weiter, wo sie aufgehört hat. Während Jingles und Zeremonie schweigt sie (duck, ZER.on).
 * Lädt nach, musicSync in sound.ts stößt an. Jedes Stück (rund 0,5 MB) holt erst der erste Wunsch danach.
 */
import lobbyA from '../assets/music/lobby-a.mp3';
import lobbyC from '../assets/music/lobby-c.mp3';
import table from '../assets/music/table.mp3';
import { App } from './app';
import { ZER } from './ceremony';
import { $ } from './dom';
import { prefs } from './prefs';
import { noteTap } from './dialog';
import { audio, master, sfx, sfxCount, unlockAudio } from './sound';

export type Track = 'lobby' | 'table';
type Piece = 'lobbyA' | 'lobbyC' | 'table';
const URL: Record<Piece, string> = { lobbyA, lobbyC, table };
/** Stücke je Musik: mehrere wechseln sich nach REPEAT Durchgängen ab (Lobby A und C, Wunsch des Users) */
const LIST: Record<Track, Piece[]> = { lobby: ['lobbyA', 'lobbyC'], table: ['table'] };
const REPEAT = 3;
/** Unter den Klängen, am Tisch deutlich leiser, damit Sprüche und Tipps durchkommen */
const VOL: Record<Track, number> = { lobby: 0.35, table: 0.1 };
/**
 * Die Dateien tragen je 0,5 s echte Musik vor und nach der Schleife, wiederholt wird nur [PRE, PRE + LEN). So stören
 * Polster und Stille des MP3-Kodierers an den Dateienden nicht. LEN sind ganze Phrasen (loopfind2.py beim Schneiden).
 */
const PRE = 0.5;
const LEN: Record<Piece, number> = { lobbyA: 73.138435, lobbyC: 73.145079, table: 41.74839 };
/** Ein Stück liegt REPEAT Durchgänge lang in der Playlist */
const span = (p: Piece): number => REPEAT * LEN[p];

let want: Track | '' = '';
/** Dev-Menü: dieses Stück statt des üblichen ('' still), null wie eingestellt */
let force: Track | '' | null = null;
const BUF = new Map<Piece, Promise<AudioBuffer | null>>();
/** Fertig dekodierte Stücke, fürs Dev-Menü */
const READY = new Set<Piece>();
/**
 * Wo jede Musik zuletzt stand, in Sekunden durch ihre ganze Playlist, damit sie nach dem Tisch nicht von vorn beginnt
 * und der Wechsel A/C mitzählt
 */
const POS: Record<Track, number> = { lobby: 0, table: 0 };
/** at: Audio-Zeit, zu der die Playlist-Stelle `from` erklang */
let cur: { track: Track; src: AudioBufferSourceNode; g: GainNode; at: number; from: number } | null = null;
/** Nächster Stückwechsel der laufenden Playlist */
let nextT: ReturnType<typeof setTimeout> | null = null;
/** Bis wann ein Jingle läuft */
let duckUntil = 0;
let duckT: ReturnType<typeof setTimeout> | null = null;

/** Welches Stück der Playlist an Stelle `pos` läuft und wie weit es darin ist */
function where(t: Track, pos: number): { i: number; off: number } {
  const l = LIST[t];
  let x = pos % l.reduce((s, p) => s + span(p), 0);
  for (let i = 0; i < l.length; i++) {
    if (x < span(l[i])) return { i, off: x };
    x -= span(l[i]);
  }
  return { i: 0, off: 0 };
}

function fadeOut(): void {
  if (nextT) clearTimeout(nextT);
  nextT = null;
  if (!cur) return;
  const { track, src, g, at, from } = cur;
  cur = null;
  try {
    const t = g.context.currentTime;
    POS[track] = from + Math.max(0, t - at);
    g.gain.setTargetAtTime(0, t, 0.4);
    src.stop(t + 2.5);
  } catch {
    /* Kontext schon zu */
  }
}

function load(ac: AudioContext, p: Piece): Promise<AudioBuffer | null> {
  let b = BUF.get(p);
  if (!b) {
    b = fetch(URL[p])
      .then((r) => r.arrayBuffer())
      .then((x) => ac.decodeAudioData(x))
      .then((d) => (READY.add(p), d))
      .catch(() => {
        BUF.delete(p);
        return null;
      });
    BUF.set(p, b);
  }
  return b;
}

/** Eine Quelle für Stück `p`, die ab Audio-Zeit `when` an Stelle `off` (innerhalb der Schleife) spielt */
function source(
  ac: AudioContext,
  b: AudioBuffer,
  p: Piece,
  g: GainNode,
  when: number,
  off: number,
): AudioBufferSourceNode {
  const src = ac.createBufferSource();
  src.buffer = b;
  src.loop = true;
  src.loopStart = PRE;
  src.loopEnd = PRE + LEN[p];
  src.connect(g);
  src.start(when, PRE + (off % LEN[p]));
  return src;
}

/**
 * Hat die Playlist mehrere Stücke, wechselt sie am Ende des Abschnitts genau auf der Schleifengrenze (Audio-Uhr) zum
 * nächsten. Eine Sekunde vorher wird die neue Quelle geplant, das nächste Stück lädt schon beim Start mit.
 */
function plan(ac: AudioContext): void {
  if (!cur || LIST[cur.track].length < 2) return;
  const c = cur;
  const { i, off } = where(c.track, c.from + Math.max(0, ac.currentTime - c.at));
  const l = LIST[c.track];
  const np = l[(i + 1) % l.length];
  void load(ac, np);
  const left = span(l[i]) - off;
  const when = ac.currentTime + left;
  nextT = setTimeout(
    () => {
      void load(ac, np).then((b) => {
        if (!b || cur !== c || ac.state !== 'running') return;
        const s = source(ac, b, np, c.g, when, 0);
        c.src.stop(when + 0.02);
        cur = { ...c, src: s, at: when, from: c.from + (when - c.at) };
        plan(ac);
      });
    },
    Math.max(0, left - 1) * 1000,
  );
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
  const { i, off } = where(t, POS[t]);
  const piece = LIST[t][i];
  void load(ac, piece).then((b) => {
    if (!b || want !== t || cur || ac.state !== 'running') return;
    const g = ac.createGain();
    g.gain.value = 0;
    // Weich einblenden, rund drei Sekunden
    g.gain.setTargetAtTime(level(t), ac.currentTime, 1);
    g.connect(out);
    const src = source(ac, b, piece, g, 0, off);
    cur = { track: t, src, g, at: ac.currentTime, from: POS[t] };
    plan(ac);
  });
}

/** Dev-Menü: Stand der Musik */
export const musicStatus = (): {
  want: Track | '';
  force: Track | '' | null;
  cur: Track | '';
  ready: string[];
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
    setTimeout(() => {
      if (sfxCount() !== n) return;
      noteTap();
      sfx('tap', 0.6);
    }, 0);
  },
  true,
);
