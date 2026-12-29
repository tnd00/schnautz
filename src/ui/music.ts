/*
 * Musik in der Lobby (A und C im Wechsel) und leiser am Tisch, dort je Spiel eine eigene Funk-Schleife (ElevenLabs,
 * src/assets/sfx/QUELLEN.md). Lobby und Tisch lassen
 * sich im Bogen „Ton“ einzeln abschalten, die Lautstärke teilen sie. Beim Wechsel blendet die eine aus, die andere
 * weich ein und macht dort weiter, wo sie aufgehört hat. Während Jingles und Zeremonie schweigt sie (duck, ZER.on).
 * Lädt nach, musicSync in sound.ts stößt an. Jedes Stück (rund 0,5 MB) holt erst der erste Wunsch danach.
 */
import trommel from '../assets/music/drum-gi.mp3';
import lobbyA from '../assets/music/lobby-a.mp3';
import lobbyC from '../assets/music/lobby-c.mp3';
import cover from '../assets/cosmetics/avatar/krone.webp';
import tableCb from '../assets/music/table-cb.mp3';
import tableDk from '../assets/music/table-dk.mp3';
import tableGi from '../assets/music/table-gi.mp3';
import tableMm from '../assets/music/table-mm.mp3';
import tablePa from '../assets/music/table-pa.mp3';
import tableRa from '../assets/music/table-ra.mp3';
import tableRm from '../assets/music/table-rm.mp3';
import tableSc from '../assets/music/table-sc.mp3';
import tableSh from '../assets/music/table-sh.mp3';
import tableSz from '../assets/music/table-sz.mp3';
import type { GameKind } from '../game/types';
import { App } from './app';
import { ZER } from './ceremony';
import { $ } from './dom';
import { prefs } from './prefs';
import { type GameUI, lazyUI } from './game-ui';
import { nextSwitch, where as at } from './playlist';
import {
  audio,
  master,
  MUSIC_FAV,
  MUSIC_HALL,
  MUSIC_PAUSE,
  onceRan,
  revive,
  sfx,
  sfxCount,
  unlockAudio,
} from './sound';
import { dlog } from './devlog';
import { isApp } from './native';
import { screenNow } from './screens';

export type Track = 'lobby' | 'table';
/** `trommel` läuft nur über der Tischmusik von Gier (drumSync) */
type Piece = 'lobbyA' | 'lobbyC' | 'trommel' | GameKind;
const URL: Record<Piece, string> = {
  lobbyA,
  lobbyC,
  schnautz: tableSz,
  shithead: tableSh,
  durak: tableDk,
  cabo: tableCb,
  pasch: tablePa,
  schocken: tableSc,
  romme: tableRm,
  maumau: tableMm,
  gier: tableGi,
  // shortcut: Schnautz leiht seine Musik, für Klingelstreich gab es noch keine Auswahl (dann auch in FAV)
  glocke: tableSz,
  raus: tableRa,
  // shortcut: leiht die Musik von Mau-Mau, bis der User ein Stück gewählt hat (dann auch in FAV)
  bunt: tableMm,
  trommel,
};
/** Kennung aus der App (W64, `musik.lobby-a`, `musik.pasch`) auf ein Stück, Unbekanntes und `standard` auf null */
const FAV: Readonly<Record<string, Piece>> = {
  'lobby-a': 'lobbyA',
  'lobby-c': 'lobbyC',
  schnautz: 'schnautz',
  shithead: 'shithead',
  durak: 'durak',
  cabo: 'cabo',
  pasch: 'pasch',
  schocken: 'schocken',
  romme: 'romme',
  maumau: 'maumau',
  gier: 'gier',
  raus: 'raus',
};
const fav = (): Piece | null => (Object.hasOwn(FAV, MUSIC_FAV.piece) ? FAV[MUSIC_FAV.piece] : null);
/**
 * Stücke je Musik: in der Lobby wechseln A und C nach REPEAT Durchgängen (Wunsch des Users), am Tisch das des Spiels
 * oder das Lieblingsstück aus der App (W64), die Lobby bleibt
 */
const list = (t: Track): Piece[] => (t === 'lobby' ? ['lobbyA', 'lobbyC'] : [fav() ?? App.view?.game ?? 'schnautz']);
const REPEAT = 3;
/** Beim Wechsel blenden die Stücke über zwei Takte (105 BPM) ineinander, taktgenau */
const XF = (2 * 240) / 105;
/** Unter den Klängen, am Tisch leiser (eigener Regler tableVol, Standard 60 % davon), damit Sprüche und Tipps durchkommen. 2.14: beide halbiert (User) */
const VOL: Record<Track, number> = { lobby: 0.175, table: 0.125 };
/**
 * Die Dateien tragen je 0,5 s echte Musik vor und nach der Schleife, wiederholt wird nur [PRE, PRE + LEN). So stören
 * Polster und Stille des MP3-Kodierers an den Dateienden nicht. LEN sind ganze Phrasen (loopfind2.py beim Schneiden).
 */
const PRE = 0.5;
const LEN: Record<Piece, number> = {
  lobbyA: 73.138435,
  lobbyC: 73.145079,
  schnautz: 76.809206,
  shithead: 76.800317,
  durak: 60.004989,
  cabo: 60.002721,
  pasch: 38.403265,
  schocken: 55.394512,
  romme: 58.774762,
  maumau: 56.47161,
  gier: 34.287891,
  glocke: 76.809206,
  raus: 35.557007,
  bunt: 56.47161,
  trommel: 34.287891 / 4,
};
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
let cur: {
  track: Track;
  /** Stücke der Playlist, am Tisch hängt es am Spiel */
  key: string;
  /** Zuletzt angesteuerte Lautstärke (gain.value liest während einer Rampe je nach Browser einen alten Wert) */
  lv: number;
  src: AudioBufferSourceNode;
  /** Eigene Lautstärke der Quelle fürs Überblenden, g ist die der ganzen Musik */
  sg: GainNode;
  g: GainNode;
  at: number;
  from: number;
} | null = null;
/** Nächster Stückwechsel der laufenden Playlist */
let nextT: ReturnType<typeof setTimeout> | null = null;
/** Bis wann ein Jingle läuft (Musik still) */
let duckUntil = 0;
/** Bis wann der eigene Countdown läuft: Musik nur leiser, damit man das Ticken hört (Wunsch des Users) */
let dimUntil = 0;
const DIM = 0.3;

/** Was das nachgeladene Spiel am Tisch gerade will, etwa Stille nach „Futsch“ (GameUI.music) */
const wish = (): ReturnType<NonNullable<GameUI['music']>> | undefined =>
  App.view ? lazyUI(App.view.game)?.music?.(App.view) : undefined;

/**
 * Trommel über der Tischmusik. Sie hängt an deren Ausgang, folgt also Regler, Jingles und Zeremonie. Ihre Lautstärken
 * hat assets gegen die Musik bei Standardeinstellung gemessen (VOL.table mal 60 %). Ihre Schleife ist genau ein Viertel
 * der Musikschleife und beginnt an derselben Stelle im Takt, deshalb setzt sie dort ein, wo die Musik gerade steht.
 * Bei einem Lieblingsstück aus der App bleibt sie stumm, neben dem Takt klänge sie wie ein Fehler
 */
let drum: { who: string; g: GainNode; src?: AudioBufferSourceNode } | null = null;
function drumOff(): void {
  const d = drum;
  drum = null;
  if (!d?.src) return;
  try {
    const t = d.g.context.currentTime;
    d.g.gain.setTargetAtTime(0, t, 0.015);
    d.src.stop(t + 0.1);
  } catch {
    /* Kontext schon zu */
  }
}
function drumSync(ac: AudioContext): void {
  const c = cur;
  const d = c?.key === 'gier' ? wish()?.drum : undefined;
  if (!c || !d) return drumOff();
  if (drum?.who !== d.who) {
    drumOff();
    const g = ac.createGain();
    g.gain.value = 0;
    g.connect(c.g);
    const mine: NonNullable<typeof drum> = { who: d.who, g };
    drum = mine;
    void load(ac, 'trommel').then((b) => {
      // Inzwischen ist jemand anderes dran, oder die Musik ist aus
      if (!b || drum !== mine) return;
      mine.src = source(ac, b, 'trommel', g, 0, c.from + ac.currentTime - c.at).src;
      drumSync(ac);
    });
  } else if (drum.src) drum.g.gain.setTargetAtTime(d.gain / (VOL.table * 0.6), ac.currentTime, 0.1);
}

/** Welches Stück der Playlist an Stelle `pos` läuft und wie weit es darin ist */
const where = (t: Track, pos: number): { i: number; off: number } => at(list(t).map(span), pos);

/**
 * Musik aus. Wer den Tisch verlässt, hört die Tischmusik sofort enden (Wunsch des Users), sonst blendet sie weich aus.
 * Danach hängt die Musik fest vom Ausgang ab: Steht der Audio-Kontext gerade (Seite verdeckt), friert sonst das
 * Ausblenden ein und die alte Musik spielt beim Weiterlaufen neben der neuen.
 */
function fadeOut(now = false): void {
  if (nextT) clearTimeout(nextT);
  nextT = null;
  drumOff();
  if (!cur) return;
  const { track, src, g, at, from } = cur;
  cur = null;
  try {
    const t = g.context.currentTime;
    POS[track] = from + Math.max(0, t - at);
    if (now) {
      g.disconnect();
      src.stop();
      return;
    }
    g.gain.setTargetAtTime(0, t, 0.4);
    src.stop(t + 2.5);
  } catch {
    /* Kontext schon zu */
  }
  setTimeout(() => g.disconnect(), 2600);
}

function load(ac: AudioContext, p: Piece): Promise<AudioBuffer | null> {
  let b = BUF.get(p);
  if (!b) {
    b = fetch(URL[p])
      .then((r) => r.arrayBuffer())
      .then((x) => ac.decodeAudioData(x))
      .then((d) => (READY.add(p), d))
      .catch((e: unknown) => {
        dlog('audio', `Musik ${p} lädt nicht: ${String(e)}`);
        // Scheitert ein altes Laden spät, läuft vielleicht schon ein neues (watch)
        if (BUF.get(p) === b) BUF.delete(p);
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
): { src: AudioBufferSourceNode; sg: GainNode } {
  const src = ac.createBufferSource();
  const sg = ac.createGain();
  src.buffer = b;
  src.loop = true;
  src.loopStart = PRE;
  src.loopEnd = PRE + LEN[p];
  src.connect(sg);
  sg.connect(g);
  src.start(when, PRE + (off % LEN[p]));
  return { src, sg };
}

/**
 * Hat die Playlist mehrere Stücke, blendet sie zum Ende des Abschnitts über XF ins nächste: Das neue setzt XF vor der
 * Schleifengrenze des alten an seinem Schleifenanfang ein, so bleiben die Takte deckungsgleich (beide 105 BPM).
 * Eine Sekunde vorher wird die neue Quelle geplant, das nächste Stück lädt schon beim Start mit.
 */
function plan(ac: AudioContext): void {
  if (!cur || list(cur.track).length < 2) return;
  const c = cur;
  const l = list(c.track);
  const { ni, end, when, next } = nextSwitch(l.map(span), ac.currentTime, c.at, c.from, XF);
  const np = l[ni];
  void load(ac, np);
  nextT = setTimeout(
    () => {
      void load(ac, np).then((b) => {
        if (!b || cur !== c || ac.state !== 'running') return;
        // Unter Last verpasst: das neue Stück setzt trotzdem taktgenau ein, mit dem schon vergangenen Stück Vorlauf
        const t0 = Math.max(when, ac.currentTime + 0.05);
        const t1 = Math.max(end, t0 + 0.1);
        const n = source(ac, b, np, c.g, t0, t0 - when);
        n.sg.gain.setValueAtTime(0, t0);
        n.sg.gain.linearRampToValueAtTime(1, t1);
        c.sg.gain.setValueAtTime(1, t0);
        c.sg.gain.linearRampToValueAtTime(0, t1);
        c.src.stop(t1 + 0.05);
        // Das neue Stück lief zur Audio-Zeit `when` am Anfang seines Abschnitts (Playlist-Stelle `next`)
        cur = { ...c, ...n, at: when, from: next };
        plan(ac);
      });
    },
    Math.max(0, when - ac.currentTime - 1) * 1000,
  );
}

/** Ziel-Lautstärke jetzt: still während Jingle, Zeremonie und wenn das Spiel es will, sonst Stück mal Musiklautstärke */
const level = (t: Track): number =>
  ZER.on || Date.now() < duckUntil || (t === 'table' && wish()?.still)
    ? 0
    : VOL[t] * (t === 'table' ? prefs().tableVol : prefs().musicVol) * (Date.now() < dimUntil ? DIM : 1);

/** So oft wird nachgesehen, ob die Uhr noch läuft */
const WATCH_MS = 4000;
/**
 * Steht sie, kommt in diesem Abstand ein Versuch, egal wie lange schon (User 28.12.2026): Wer den Stummschalter umlegt,
 * hört mit Anlauf und Einblenden nach höchstens rund fünf Sekunden wieder Musik. Ein Versuch ist nur ein resume()
 */
const WATCH_STILL_MS = 2500;
let watching: ReturnType<typeof setTimeout> | undefined;
/** Musik soll laufen, egal ob der Kontext gerade mitmacht. `want` ist dagegen leer, solange er nicht läuft */
let due = false;

/**
 * App (N1): Den Stummschalter meldet iOS nicht, und nach ihm oder einem Anruf stand die Musik, bis jemand tippte.
 * Solange sie laufen soll, wirft das hier den Kontext von selbst wieder an, je Prüfung höchstens einmal: wenn er
 * unterbrochen ist und wenn er angeblich läuft, seine Uhr aber steht.
 * T9: Läuft die Uhr und fehlt nur die Musik, kam ihr Stück nie an. `leer` zählt die Prüfungen, seit es fehlt, neu geladen
 * wird bei der zweiten (nach höchstens 8 Sekunden) und dann alle 32
 */
function watch(still = false, last = -1, leer = 0): void {
  if (watching || !due || !isApp()) return;
  watching = setTimeout(
    () => {
      watching = undefined;
      const ac = onceRan();
      if (!due || !ac) return;
      const steht = ac.state !== 'running' || ac.currentTime === last;
      const n = steht || !want || cur ? 0 : leer + 1;
      // Erst die nächste Prüfung stellen, sonst setzt ein sync aus dem Versuch heraus den Abstand zurück
      watch(steht, ac.currentTime, n);
      if (want && n % 8 === 2) {
        dlog('audio', `Musik fehlt (${want}), Stück lädt neu`);
        // Ein Laden, das nie endet, bekäme sonst jedes sync wieder, auch nach „Ton“ aus und an
        for (const p of list(want)) if (!READY.has(p)) BUF.delete(p);
        return sync();
      }
      if (!steht) return;
      if (!still) dlog('audio', `Musik steht (${ac.state}), Versuche alle ${WATCH_STILL_MS} ms`);
      revive();
    },
    still ? WATCH_STILL_MS : WATCH_MS,
  );
}

/**
 * Lobby-Musik erst ab Lobby (Tisch eröffnet oder beigetreten), am Tisch die leise, auf der Startseite keine. Dazu Ton
 * an, das jeweilige Stück an und Tab sichtbar. Ausgang ist der Hauptregler, also gilt die Lautstärke mit.
 */
/** In der App spielt die Lobby-Musik auch in der Spielhalle (Startseite), wenn Swift es will (W24) */
const hall = (): boolean => MUSIC_HALL.on && isApp() && screenNow === 'start';

export function sync(): void {
  const ac = audio();
  const p = prefs();
  const track: Track | '' =
    force ??
    (document.body.classList.contains('ingame')
      ? p.musicTable
        ? 'table'
        : ''
      : ($('#scr-lobby').hidden && !hall()) || !p.music
        ? ''
        : 'lobby');
  // Ein Stück belegt entpackt rund 27 MB. Im Speicher bleibt nur, was hierher gehört, auch wenn der Ton gerade aus ist
  for (const k of BUF.keys()) {
    if (track && (list(track).includes(k) || (track === 'table' && k === 'trommel'))) continue;
    BUF.delete(k);
    READY.delete(k);
  }
  // W77: Pause der App blendet aus, fadeOut merkt die Stelle (POS)
  due = !!track && !App.muted && !document.hidden && !MUSIC_PAUSE.on;
  want = ac && due ? track : '';
  watch();
  // Tisch verlassen: Tischmusik sofort aus
  const leave = cur?.track === 'table' && want !== 'table';
  if (!want || !ac) return fadeOut(leave);
  // Läuft schon im selben Kontext: nur die Lautstärke nachführen (Regler, Jingle vorbei, Zeremonie vorbei)
  if (cur?.track === want && cur.key === list(want).join() && cur.g.context === ac) {
    // Leiser werden geht schnell, lauter weich
    const lv = level(want);
    cur.g.gain.setTargetAtTime(lv, ac.currentTime, lv < cur.lv ? 0.08 : 0.8);
    cur.lv = lv;
    return drumSync(ac);
  }
  fadeOut(leave);
  const t = want;
  const out = master(ac);
  const { i, off } = where(t, POS[t]);
  const piece = list(t)[i];
  const key = list(t).join();
  void load(ac, piece).then((b) => {
    // Inzwischen kann ein anderes Spiel begonnen haben, dessen Stück holt sein eigener Aufruf
    if (!b || want !== t || key !== list(t).join() || cur || ac.state !== 'running') return;
    const g = ac.createGain();
    g.gain.value = 0;
    // Weich einblenden, rund drei Sekunden
    const lv = level(t);
    g.gain.setTargetAtTime(lv, ac.currentTime, 1);
    g.connect(out);
    cur = {
      track: t,
      key,
      lv,
      ...source(ac, b, piece, g, 0, off),
      g,
      at: ac.currentTime,
      from: POS[t],
    };
    // W109: Sonst steht im Kontrollzentrum des iPhones die Adresse der Seite
    if (navigator.mediaSession && typeof MediaMetadata === 'function')
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'Schnautz', artwork: [{ src: cover }] });
    plan(ac);
    drumSync(ac);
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

/** Ein Jingle läuft `sec` Sekunden: Musik schnell aus (mit `dim` nur leiser), danach weich wieder ein. */
export function duck(sec: number, dim = false): void {
  // W72: 0 hebt das Dämpfen sofort auf (Befehl duck der App)
  if (sec <= 0) {
    duckUntil = dimUntil = 0;
    return sync();
  }
  const until = Date.now() + sec * 1000 + 300;
  if (dim) dimUntil = Math.max(dimUntil, until);
  else duckUntil = Math.max(duckUntil, until);
  sync();
  // Je Ende ein eigener Nachzug, so kommt die Musik auch zurück, wenn Jingle und Countdown sich überlappen
  setTimeout(sync, until - Date.now() + 20);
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
    // Schalter klicken eigen, alles andere bekommt den Tipp-Ton
    const sw = el.matches('input[type=checkbox], [role=switch]');
    setTimeout(() => {
      if (sfxCount() !== n) return;
      sfx(sw ? 'toggle' : 'tap', sw ? 1 : 0.6);
    }, 0);
  },
  true,
);
