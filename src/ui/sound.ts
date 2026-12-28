/* Kleine Klänge, mit der Web Audio API erzeugt. Kein Ton, bevor jemand geklickt hat (Browser-Regel). */
import { App } from './app';
import { $, $opt } from './dom';
import { loadSamples, startSample, type SampleName } from './samples';
import { dlog } from './devlog';
import { prefs } from './prefs';
// Auch für die Aufteilung der Stücke wichtig: ohne diesen Import lädt die Startseite 103 kB (gamesettings) vorab mit
import { trombone } from './soundboard';
import { isApp } from './native';

let AC: AudioContext | null = null;
/** Hauptregler zwischen allen Klängen und dem Ausgang: Lautstärke aus den Vorlieben, stumm auf null */
let MASTER: GainNode | null = null;

/** Der Hauptregler des Kontexts, beim ersten Mal angelegt */
export function master(ac: AudioContext): GainNode {
  if (!MASTER || MASTER.context !== ac) {
    MASTER = ac.createGain();
    MASTER.connect(ac.destination);
    MASTER.gain.value = App.muted ? 0 : prefs().volume;
  }
  return MASTER;
}

let primed = false;

/**
 * App (W95): Mit ausgeschaltetem Ton bleibt die Tonsitzung unberührt, sonst stoppt iOS Musik oder Podcast einer anderen
 * App. toggleSound holt es beim Einschalten über unlockAudio nach
 */
const handsOff = (): boolean => App.muted && isApp();

/** Art der Tonsitzung am iPhone */
function session(type: 'playback' | 'auto'): void {
  try {
    const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (s && s.type !== type) s.type = type;
  } catch {
    /* ältere Browser kennen das nicht */
  }
}

export function unlockAudio(): void {
  if (handsOff()) return;
  // iPhone: Ohne diese Einstellung schweigt Web Audio, sobald der Lautlos-Schalter an ist.
  // Den Ton im Spiel schaltet man über den eigenen Knopf ab.
  session('playback');
  if (!AC) {
    try {
      const Ctx =
        window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      AC = new Ctx();
      const ac = AC;
      dlog('audio', `Audio angelegt, ${ac.state}`);
      ac.onstatechange = () => {
        dlog('audio', `Audio ${ac.state}`);
        musicSync();
      };
    } catch (er) {
      dlog('err', `Audio ließ sich nicht anlegen: ${String(er)}`);
      return;
    }
  }
  // Safari kennt neben suspended auch interrupted
  if (AC.state !== 'running' || isApp()) revive();
  // Ein stummer Mini-Ton direkt im Tipp schaltet Web Audio auf iPhones zuverlässig frei
  if (!primed) {
    primed = true;
    try {
      const b = AC.createBuffer(1, 1, 22050);
      const src = AC.createBufferSource();
      src.buffer = b;
      src.connect(master(AC));
      src.start(0);
    } catch {
      primed = false;
    }
  }
  loadSamples(AC);
}

/** Ton oder Musik eingeschaltet: In der App fängt der Ton dann wirklich neu an, auch wenn die Uhr angeblich läuft (N1) */
export function restartAudio(): void {
  if (!AC || !isApp() || handsOff() || document.hidden) return unlockAudio();
  dlog('audio', 'Ton eingeschaltet, Audio fängt neu an');
  kick(AC, true);
}

/** Gerade wird geprüft oder neu angeworfen: pointerup, touchend und click desselben Tipps sind ein Anstoß */
let checking: ReturnType<typeof setTimeout> | undefined;

/**
 * iOS lässt den Kontext nach einem Tabwechsel, Anruf oder Sperrbildschirm oft stehen, manchmal sogar mit „running“.
 * Anwerfen und nach 300 ms prüfen, ob die Zeit läuft. Steht sie, kommt beim nächsten Tipp ein neuer Kontext, die
 * geladenen Aufnahmen bleiben (AudioBuffer gehören keinem Kontext).
 */
export function revive(): void {
  const ac = AC;
  if (!ac || document.hidden || handsOff()) return;
  void ac.resume().catch(() => undefined);
  if (checking) return;
  const t0 = ac.currentTime;
  checking = setTimeout(() => {
    checking = undefined;
    if (AC === ac && ac.currentTime === t0 && ac.state === 'running' && isApp()) {
      dlog('audio', 'Audio läuft, aber die Uhr steht: kurz angehalten');
      return kick(ac);
    }
    // App: Befehle sind keine Tipps, der Kontext läuft dann nicht an. close() blockiert in WKWebView den Hauptthread
    // (Audio-Sitzung wartet auf den GPU-Prozess), bis WebKit den Web-Teil beendet (Hänger 14.12.2026)
    if (AC !== ac || ac.currentTime > t0 || isApp()) return;
    dlog('audio', `Audio steht (${ac.state}), neu beim nächsten Tipp`);
    void ac.close().catch(() => undefined);
    AC = null;
    primed = false;
  }, 300);
}

/**
 * App (N1): WebKit meldet nach einer Unterbrechung manchmal „running“, die Uhr steht aber und resume() allein bewirkt
 * nichts (WebKit 263627). Einmal anhalten und wieder anwerfen, die Musik kommt über onstatechange. Nach fester Zeit statt
 * nach dem Versprechen von suspend(), denn das löst ein hängender Kontext womöglich nie ein. `neu` setzt dazu die
 * Tonsitzung neu, denn „playback“ auf „playback“ bewirkt nichts
 */
function kick(ac: AudioContext, neu = false): void {
  if (neu) session('auto');
  void ac.suspend().catch(() => undefined);
  clearTimeout(checking);
  checking = setTimeout(() => {
    checking = undefined;
    if (document.hidden || handsOff()) return;
    session('playback');
    void ac.resume().catch(() => undefined);
  }, 250);
}

/**
 * Seite verdeckt (anderer Tab, Browser verlassen, Handy gesperrt): alles anhalten. Mit der Audio-Sitzung „playback“
 * spielt iOS sonst im Hintergrund weiter (User 02.12.2026). Zurück wirft revive den Kontext an, die Musik kommt über
 * onstatechange wieder.
 */
function hush(): void {
  if (AC?.state === 'running') void AC.suspend().catch(() => undefined);
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    musicSync();
    if (document.hidden) hush();
    else revive();
  });
  addEventListener('pagehide', hush);
  // Am PC auch, wenn das Fenster den Fokus verliert (anderes Programm davor), am Handy nicht
  addEventListener('blur', () => matchMedia('(pointer: fine)').matches && hush());
  addEventListener('focus', revive);
}

/** Musik für `sec` Sekunden stumm (Jingle) oder mit `dim` nur leiser (eigener Countdown), danach weich wieder ein */
export const musicDuck = (sec: number, dim = false): void => void import('./music').then((m) => m.duck(sec, dim), NOOP);
/** Musik nach Ansicht, Ton und Vorliebe: entscheidet und spielt src/ui/music.ts (lädt nach, die Stücke erst bei Bedarf) */
export const musicSync = (): void => void import('./music').then((m) => m.sync(), NOOP);

/** App (W24): Lobby-Musik auch in der Spielhalle, also auf der Startseite, solange die App das will */
export const MUSIC_HALL = { on: false };
/** App (W77): Lobby- und Tischmusik pausiert, solange die App ein Stück vorspielt, danach weiter an derselben Stelle */
export const MUSIC_PAUSE = { on: false };

/**
 * App (W64): Lieblingsstück aus der Ausrüstung (`musik.<stück>`), läuft am Tisch in jedem Spiel statt der Musik des
 * Spiels. Leer heißt Standard. Nur auf diesem Gerät, nie im Netz; music.ts prüft den Namen gegen seine Stücke
 */
export const MUSIC_FAV = { piece: '' };

/** Laufender Audio-Kontext oder null. Solange er nicht läuft, wird nichts eingeplant, sonst plärrt es später auf einmal. */
export function audio(): AudioContext | null {
  return AC && AC.state === 'running' ? AC : null;
}

/** Der Kontext in jedem Zustand, wenn er schon einmal lief. Vor dem ersten Ton null, da fehlt noch ein Tipp */
export const onceRan = (): AudioContext | null => (AC && (AC.state === 'running' || AC.currentTime > 0) ? AC : null);

/** Kontext existiert, läuft aber nicht (meist fehlt am Handy noch ein Tipp). */
export function audioLocked(): boolean {
  return !AC || AC.state !== 'running';
}

export function tone(
  ac: AudioContext,
  f: number,
  t0: number,
  dur: number,
  type: OscillatorType = 'sine',
  gain = 0.12,
  out: AudioNode = ac.destination,
  to?: number,
): void {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(out);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

/** Weißes Rauschen mit Hüllkurve, durch einen Filter. Grundlage für Klatschen, Platschen und Becken. */
export function noise(
  ac: AudioContext,
  t0: number,
  dur: number,
  type: BiquadFilterType,
  freq: number,
  gain: number,
  out: AudioNode = ac.destination,
  q = 1,
  curve = 3,
): void {
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, curve);
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  s.buffer = buf;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.value = gain;
  s.connect(f);
  f.connect(g);
  g.connect(out);
  s.start(t0);
}

/** Dumpfes Klopfen auf den Tisch (gefiltertes Rauschen). */
function thump(ac: AudioContext, t0: number, out: AudioNode = ac.destination): void {
  noise(ac, t0, 0.12, 'lowpass', 220, 0.9, out);
}

type Sfx = (a: AudioContext, t: number, out: AudioNode) => void;

const SFX = {
  /** Du bist dran: deutlich, aber freundlich */
  turn: (a, t, o) => {
    tone(a, 659, t, 0.22, 'triangle', 0.13, o);
    tone(a, 988, t + 0.1, 0.28, 'triangle', 0.12, o);
    tone(a, 1319, t + 0.2, 0.45, 'sine', 0.1, o);
  },
  /** Die letzten Sekunden der Uhr */
  tick: (a, t, o) => {
    noise(a, t, 0.03, 'bandpass', 2400, 0.5, o, 3);
    tone(a, 1760, t, 0.05, 'square', 0.025, o);
  },
  /** Zeit abgelaufen, die KI hat übernommen */
  timeout: (a, t, o) => {
    tone(a, 523, t, 0.16, 'square', 0.05, o);
    tone(a, 392, t + 0.15, 0.16, 'square', 0.05, o);
    tone(a, 262, t + 0.3, 0.4, 'square', 0.05, o);
  },
  /** Leises Signal, wenn eine Meldung erscheint */
  msg: (a, t, o) => {
    tone(a, 1047, t, 0.09, 'sine', 0.04, o);
    tone(a, 1568, t + 0.06, 0.14, 'sine', 0.035, o);
  },
  /** Karten werden ausgeteilt */
  deal: (a, t, o) => [0, 0.07, 0.14].forEach((d) => noise(a, t + d, 0.05, 'highpass', 3000, 0.25, o)),
  card: (a, t, o) => tone(a, 320, t, 0.06, 'triangle', 0.05, o),
  /** Stapel aufnehmen (Aufnahme take, bis dahin kurzes Rascheln) */
  take: (a, t, o) => [0, 0.05, 0.1, 0.15].forEach((d) => noise(a, t + d, 0.05, 'highpass', 2500, 0.2, o)),
  knock: (a, t, o) => {
    thump(a, t, o);
    thump(a, t + 0.17, o);
  },
  /** Leiser Tipp auf Knöpfe und Schalter (music.ts), Ersatz bis die Aufnahme lädt */
  tap: (a, t, o) => tone(a, 1150, t, 0.05, 'sine', 0.05, o, 800),
  pop: (a, t, o) => {
    tone(a, 880, t, 0.08, 'sine', 0.06, o);
    tone(a, 1320, t + 0.05, 0.1, 'sine', 0.05, o);
  },
  burn: (a, t, o) => {
    tone(a, 220, t, 0.25, 'sawtooth', 0.035, o);
    tone(a, 140, t + 0.08, 0.4, 'sawtooth', 0.035, o);
  },
  bomb: (a, t, o) => {
    thump(a, t, o);
    thump(a, t + 0.12, o);
    tone(a, 90, t, 0.55, 'square', 0.045, o);
  },
  /** Bito, 31 und Blubbern: Ersatz, solange die Aufnahme lädt */
  bito: (a, t, o) => tone(a, 440, t, 0.12, 'triangle', 0.06, o),
  thirtyone: (a, t, o) => tone(a, 1047, t, 0.3, 'triangle', 0.07, o),
  blub: (a, t, o) => tone(a, 300, t, 0.15, 'sine', 0.1, o, 700),
  nope: (a, t, o) => {
    tone(a, 260, t, 0.14, 'square', 0.04, o);
    tone(a, 200, t + 0.13, 0.22, 'square', 0.04, o);
  },
  /** Tomate klatscht auf */
  splat: (a, t, o) => {
    noise(a, t, 0.22, 'bandpass', 900, 1.4, o, 0.8, 2);
    tone(a, 130, t, 0.16, 'sine', 0.12, o, 60);
  },
  /** Ei: kurzes Knacken, dann Platschen */
  crack: (a, t, o) => {
    noise(a, t, 0.025, 'highpass', 3200, 0.9, o);
    noise(a, t + 0.05, 0.02, 'highpass', 2600, 0.7, o);
    noise(a, t + 0.09, 0.2, 'bandpass', 1100, 1.1, o, 0.9, 2);
  },
  /** Haufen plumpst */
  plop: (a, t, o) => tone(a, 420, t, 0.22, 'sine', 0.14, o, 110),
  /** Herz: Herzklopfen mit Spieluhr (erzeugter Ersatz, solange die Aufnahme lädt) */
  love: (a, t, o) => {
    tone(a, 784, t, 0.25, 'sine', 0.08, o);
    tone(a, 1175, t + 0.12, 0.4, 'sine', 0.07, o);
  },
  /** Hase: Schmatzer (erzeugter Ersatz, solange die Aufnahme lädt) */
  smack: (a, t, o) => {
    noise(a, t, 0.035, 'bandpass', 2200, 0.7, o, 2);
    tone(a, 1100, t + 0.01, 0.07, 'sine', 0.07, o, 380);
  },
  /** Revanche: Schlag und zwei Fanfarentöne */
  duel: (a, t, o) => {
    thump(a, t, o);
    tone(a, 392, t + 0.05, 0.22, 'sawtooth', 0.05, o);
    tone(a, 523, t + 0.25, 0.4, 'sawtooth', 0.05, o);
  },
  /** Verlierer-Jingles bei Shithead und Durak: bis die Aufnahme lädt, die erzeugte Posaune */
  jlose_sh: (a, t, o) => void trombone(a, t, o),
  jlose_dk: (a, t, o) => void trombone(a, t, o),
  /** Zeitlupe: tiefer, fallender Ton */
  slowmo: (a, t, o) => tone(a, 300, t, 1.6, 'sine', 0.06, o, 100),
  /** Pasch: Würfel klappern über den Tisch (erzeugt, bis die Aufnahme geladen ist) */
  dice: (a, t, o) =>
    [0, 0.06, 0.11, 0.19, 0.26].forEach((d, i) => noise(a, t + d, 0.035, 'bandpass', 1700 + i * 260, 0.32, o)),
  /** Krone funkelt */
  crown: (a, t, o) => [1047, 1319, 1568, 2093].forEach((f, i) => tone(a, f, t + i * 0.06, 0.3, 'triangle', 0.05, o)),
} satisfies Record<string, Sfx>;

/** Klänge nur als Aufnahme, ohne erzeugten Ersatz: still, bis sie geladen sind (spart Platz im Einstiegsstück) */
export type SoundName = keyof typeof SFX | SampleName;
/** Alle Klänge, fürs Dev-Menü */
export const SOUND_NAMES = Object.keys(SFX) as SoundName[];

/** Für diese Töne gibt es Aufnahmen, die erzeugten Klänge springen nur ein, solange sie noch laden. */
const SAMPLE_OF: Partial<Record<SoundName, SampleName>> = {
  card: 'card',
  take: 'take',
  splat: 'tomato',
  crack: 'egg',
  plop: 'poo',
  pop: 'emote',
  deal: 'deal',
  love: 'heart',
  smack: 'bunny',
  bomb: 'bomb',
  knock: 'knock',
  bito: 'bito',
  blub: 'blub',
  thirtyone: 'thirtyone',
  duel: 'jduel',
  tap: 'tap',
  burn: 'burn',
  msg: 'msg',
  turn: 'turn',
  nope: 'nope',
  jlose_sh: 'jlose_sh',
  jlose_dk: 'jlose_dk',
  slowmo: 'slowmo',
  tick: 'tick',
  timeout: 'timeout',
  dice: 'dice',
};

const NOOP = (): void => undefined;

/** Spielton. `vol` unter 1 dämpft, etwa für fremde Würfe, `rate` legt die Tonhöhe einer Aufnahme fest. Gibt eine Funktion zurück, die den Ton abbricht. */
let LAST = 0;
/** Zähler aller gespielten Töne, der Tipp-Ton (music.ts) sieht daran, ob eine Aktion schon selbst klang */
export const sfxCount = (): number => LAST;

export function sfx(name: SoundName, vol = 1, rate?: number): () => void {
  const ac = audio();
  if (App.muted || !ac || ((name === 'turn' || name === 'turnsoft') && !turnToneNow())) return NOOP;
  LAST++;
  try {
    const gen = SFX[name as keyof typeof SFX] as Sfx | undefined;
    const sample = gen ? SAMPLE_OF[name as keyof typeof SFX] : (name as SampleName);
    const out = master(ac);
    const played = sample ? startSample(ac, sample, out, Math.max(0, vol), 0, false, rate) : null;
    if (played) {
      // Jingles (jstart, jround_*, jwin_*, jlose_*, jduel, jtie): Musik schweigt so lange
      if (sample?.[0] === 'j') musicDuck(played.dur);
      return played.stop;
    }
    if (!gen) return NOOP;
    // Eigener Bus pro Ton, damit er sich sanft abbrechen lässt
    const g = ac.createGain();
    g.gain.value = Math.max(0, vol);
    g.connect(out);
    gen(ac, ac.currentTime + 0.01, g);
    return () => {
      try {
        g.gain.setTargetAtTime(0, ac.currentTime, 0.015);
        setTimeout(() => g.disconnect(), 300);
      } catch {
        /* schon vorbei */
      }
    };
  } catch {
    /* Ton ist nicht wichtig genug für einen Fehler */
    return NOOP;
  }
}

const lastAt: Partial<Record<SoundName, number>> = {};

/** Wie sfx, aber höchstens einmal in `gap` Millisekunden, für Töne, die sich sonst häufen. */
export function sfxCalm(name: SoundName, gap: number, vol = 1): void {
  const now = Date.now();
  if (now - (lastAt[name] ?? 0) < gap) return;
  lastAt[name] = now;
  void sfx(name, vol);
}

let SB: GainNode | null = null;

/** Eigener Ausgang fürs Soundboard mit Kompressor, damit mehrere Klänge nicht übersteuern. */
export function sbBus(ac: AudioContext): GainNode {
  if (!SB || SB.context !== ac) {
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    comp.connect(master(ac));
    SB = ac.createGain();
    SB.connect(comp);
  }
  SB.gain.value = App.muted || App.sbOff ? 0 : 0.7;
  return SB;
}

/** Stummschalten und Lautstärke wirken sofort, auch mitten in einem Klang. */
export function setSbVolume(): void {
  musicSync();
  if (SB) SB.gain.value = App.muted || App.sbOff ? 0 : 0.7;
  if (MASTER) MASTER.gain.value = App.muted ? 0 : prefs().volume;
}

/** So lange ohne Tipp oder Taste gilt als weggeschaut */
const AWAY_MS = 3000;
let lastInput = 0;
/** Tipp oder Taste gesehen. W103: Am nativen Tisch meldet src/native/tisch die Eingaben der App hier an */
export const noteInput = (): void => void (lastInput = Date.now());
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', noteInput, { capture: true, passive: true });
  document.addEventListener('keydown', noteInput, { capture: true, passive: true });
}

/** Zug-Ton nach Vorliebe: immer, nie oder nur bei verdecktem Tab oder nach kurzer Ruhe */
export function turnToneNow(): boolean {
  switch (prefs().turnTone) {
    case 'always':
      return true;
    case 'off':
      return false;
    case 'away':
      return document.hidden || Date.now() - lastInput > AWAY_MS;
  }
}

/** Musiknote für den Knopf oben in der Lobby, durchgestrichen, wenn die Lobby-Musik aus ist */
const NOTE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>';
const ICON_SOUND = NOTE + '</svg>';
const ICON_MUTED = NOTE + '<path d="m3 3 18 18"/></svg>';

export function renderSoundBtn(): void {
  // Oben steht der Knopf nur in der Lobby und schaltet dort die Musik
  $('#btn-sound').innerHTML = prefs().music ? ICON_SOUND : ICON_MUTED;
  // Die Schalter im Bogen „Ton“, falls er offen ist
  const sw = (act: string, on: boolean) => {
    const el = $opt<HTMLInputElement>(`#modal input[data-act="${act}"]`);
    if (el) el.checked = on;
  };
  sw('sound', !App.muted);
  sw('sbtoggle', !App.sbOff);
}
