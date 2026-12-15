/*
 * Handy schütteln zum Würfeln (Pasch). `shakeStep` ist die reine Erkennung (Stärke der Beschleunigung rein, Ereignis
 * raus, Test in tests/unit/pasch-wurf.test.ts): Zwei bis drei kräftige Schüttler starten das Klappern, wird das Handy
 * gut eine Drittelsekunde ruhig, fliegen die Würfel mit Schwung aus der Stärke. Danach eine Sperre, damit nichts aus
 * Versehen nachwirft. Sie endet erst, wenn das Handy wirklich ruhig war, so wird aus einer Geste nie ein zweiter Wurf. `watchShake` hängt die Erkennung an devicemotion, ob gerade geschüttelt werden darf, entscheidet
 * der Aufrufer (./throw.ts). iOS fragt die Erlaubnis nur aus einem Tipp heraus und nur je Seitenaufruf
 * (`askMotion`), schon beim ersten Tipp, sobald Pasch gewählt ist (`askOnFirstTap`, ./say.ts). Ohne sicheren Kontext (http im WLAN) liefert der Browser keine Bewegungsdaten.
 * In der App erkennt sie das Schütteln selbst und schickt start und end (W26, `appShakeStep`), der Web-Teil fragt dort
 * nie nach Bewegungsdaten und hört nicht auf devicemotion.
 */
import { isApp } from '../native';

export const SHAKE = {
  /** Ab hier zählt ein Ausschlag als Schüttler (m/s² ohne Schwerkraft) */
  strong: 15,
  /** Darunter liegt das Handy ruhig */
  quiet: 4,
  /** Mindestabstand zweier Schüttler in ms */
  gap: 90,
  /** Schüttler zählen so lange in ms */
  window: 1200,
  /** So viele Ausschläge starten das Klappern (ein Hin und Her sind zwei) */
  need: 3,
  /** So lange ruhig in ms, dann fliegen die Würfel */
  still: 350,
  /** Sperre nach dem Wurf in ms, mindestens */
  lock: 1500,
  /** Die Sperre endet erst, wenn das Handy so lange ruhig war (ms) */
  rest: 600,
  /** App: ein start gilt so lange (ms), auch wenn das Klappern vorher aufgehört hat */
  arm: 20000,
} as const;

export interface ShakeState {
  peaks: number[];
  on: boolean;
  max: number;
  moved: number;
  lock: number;
}

export type ShakeEv = { ev: 'start' } | { ev: 'throw'; v: number } | { ev: 'stop' } | null;

export const shakeInit = (lock = 0): ShakeState => ({ peaks: [], on: false, max: 0, moved: 0, lock });

/** Ein Messwert: Stärke `m` (m/s², ohne Schwerkraft) zur Zeit `t` (ms). Ändert `s`. */
export function shakeStep(s: ShakeState, m: number, t: number): ShakeEv {
  if (!Number.isFinite(m) || shakeRest(s, m, t)) return null;
  const last = s.peaks[s.peaks.length - 1];
  if (m >= SHAKE.strong && (last === undefined || t - last >= SHAKE.gap)) s.peaks.push(t);
  s.peaks = s.peaks.filter((p) => t - p <= SHAKE.window);
  if (m > SHAKE.quiet) s.moved = t;
  if (!s.on) {
    if (s.peaks.length < SHAKE.need) return null;
    s.on = true;
    s.max = m;
    return { ev: 'start' };
  }
  s.max = Math.max(s.max, m);
  if (t - s.moved < SHAKE.still) return null;
  const v = Math.round(Math.min(100, Math.max(30, 30 + (s.max - SHAKE.strong) * 4)));
  Object.assign(s, shakeInit(t + SHAKE.lock));
  return { ev: 'throw', v };
}

/**
 * Sperre nach einem Wurf: Wer weiterschüttelt, verlängert sie, bis das Handy `SHAKE.rest` ruhig war. Sonst würde aus
 * langem Schütteln nach dem ersten Wurf ein zweiter. true, solange sie gilt.
 */
export function shakeRest(s: ShakeState, m: number, t: number): boolean {
  if (t >= s.lock) return false;
  if (m > SHAKE.quiet) s.lock = Math.max(s.lock, t + SHAKE.rest);
  return true;
}

/** Stärke eines devicemotion-Ereignisses ohne Schwerkraft, wo das Gerät sie nicht selbst abzieht, grob geschätzt */
export function motionMag(e: DeviceMotionEvent): number {
  const a = e.acceleration;
  if (a && a.x != null && a.y != null && a.z != null) return Math.hypot(a.x, a.y, a.z);
  const g = e.accelerationIncludingGravity;
  if (g && g.x != null && g.y != null && g.z != null) return Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81);
  return NaN;
}

/** Gibt es hier Bewegungsdaten? Nur Touch-Geräte im sicheren Kontext, Rechner melden das Ereignis ohne Sensor. */
export const motionAvail = (): boolean =>
  typeof window !== 'undefined' &&
  !isApp() &&
  'DeviceMotionEvent' in window &&
  window.isSecureContext &&
  !!window.matchMedia?.('(pointer: coarse)').matches;

type AskFn = () => Promise<'granted' | 'denied'>;
let asked = false;

/** iOS: Erlaubnis für Bewegungsdaten, nur aus einem Tipp heraus und nur einmal je Seitenaufruf. Sonst nichts. */
export function askMotion(): void {
  if (asked || !motionAvail()) return;
  asked = true;
  const ask = (window.DeviceMotionEvent as unknown as { requestPermission?: AskFn }).requestPermission;
  if (typeof ask === 'function') ask().catch(() => undefined);
}

/** iPhone oder iPad (das iPad meldet sich als Mac mit Touch). Nur dort öffnet requestPermission eine Abfrage */
const isIOS = (): boolean =>
  /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * Fragt `askMotion` gleich wirklich nach (iOS, noch nicht gefragt)? Dann lohnt eine Erklärung. Chromium kennt
 * requestPermission auch, erlaubt aber ohne Abfrage, deshalb zählt nur iOS (Befund B3).
 */
export const motionAsks = (): boolean =>
  !asked &&
  motionAvail() &&
  isIOS() &&
  typeof (window.DeviceMotionEvent as unknown as { requestPermission?: AskFn }).requestPermission === 'function';

/**
 * Früh fragen: beim ersten Tipp, für den `want` gilt (der Tipp kommt mit). touchend und click zählen in WebKit als
 * Tipp, der eine Erlaubnis öffnen darf, pointerdown nicht. `explain` kommt direkt davor.
 */
export function askOnFirstTap(want: (e: Event) => boolean, explain: () => void): void {
  if (typeof window === 'undefined' || isApp()) return;
  const on = (e: Event): void => {
    if (!asked && !want(e)) return;
    if (!asked) {
      explain();
      askMotion();
    }
    window.removeEventListener('touchend', on, true);
    window.removeEventListener('click', on, true);
  };
  window.addEventListener('touchend', on, true);
  window.addEventListener('click', on, true);
}

/** Erkennung an devicemotion hängen. `ok` sagt, ob gerade geschüttelt werden darf, sonst vergisst sie alles. */
export function watchShake(ok: () => boolean, on: (e: NonNullable<ShakeEv>) => void): void {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window) || isApp()) return;
  let s = shakeInit();
  let gate = 0;
  let open = false;
  window.addEventListener('devicemotion', (e) => {
    const t = performance.now();
    // Die Bedingungen prüfen kostet (Speicher, DOM), devicemotion kommt 60-mal je Sekunde
    if (t - gate > 250) {
      gate = t;
      const was = open;
      open = ok();
      if (!open && was) {
        if (s.on) on({ ev: 'stop' });
        s = shakeInit(s.lock);
      }
    }
    // Auch ohne Erlaubnis (etwa solange die Würfel nach dem Wurf noch fliegen) zählt Bewegung für die Sperre
    if (!open) return void shakeRest(s, motionMag(e), t);
    const ev = shakeStep(s, motionMag(e), t);
    if (ev) on(ev);
  });
}

/**
 * Schütteln aus der App: Zeit des angenommenen start (-1 ohne), Zeit eines verworfenen start, dessen end noch fehlt
 * (-1 ohne), und Sperre nach dem letzten Wurf
 */
export interface AppShakeState {
  armed: number;
  held: number;
  lock: number;
}

export const appShakeInit = (): AppShakeState => ({ armed: -1, held: -1, lock: 0 });

/**
 * Schütteln aus der App (W26): Was start oder end zur Zeit `t` tut, wenn `ok` (dieselben Sperren wie die Geste).
 * start klappert, end wirft, aber nur nach einem angenommenen start, auch wenn das Klappern inzwischen aufgehört hat.
 * Nach dem Wurf gilt die Sperre wie beim Handy im Browser: Jedes start oder end darin gehört noch zur selben Geste,
 * wird verworfen (`hold`) und verlängert sie, ein verworfenes start hält sie bis zu seinem end zu. Ältere Apps schicken bei langem Schütteln mitten in der Geste end und dann
 * wieder start, daraus würde sonst ein zweiter Wurf. Geht es gerade nicht, hört das Klappern auf und nichts bleibt
 * hängen, der nächste erlaubte Wurf geht normal. Ändert `s`.
 */
export function appShakeStep(
  s: AppShakeState,
  phase: 'start' | 'end',
  ok: boolean,
  t: number,
): 'start' | 'throw' | 'stop' | 'hold' | null {
  // Zwischen einem verworfenen start und seinem end schüttelt das Handy weiter, ohne dass etwas ankommt
  if (t < s.lock || (s.held >= 0 && t - s.held <= SHAKE.arm)) {
    s.held = phase === 'start' ? t : -1;
    s.lock = Math.max(s.lock, t + SHAKE.lock);
    return 'hold';
  }
  s.held = -1;
  const armed = s.armed >= 0 && t - s.armed <= SHAKE.arm;
  if (!ok) {
    s.armed = -1;
    return armed ? 'stop' : null;
  }
  if (phase === 'start') {
    if (!armed) s.armed = t;
    return 'start';
  }
  s.armed = -1;
  if (!armed) return null;
  s.lock = t + SHAKE.lock;
  return 'throw';
}

/**
 * Eigener Wurf auf anderem Weg (Tipp, Wischen am Becher) oder Landung der eigenen Würfel: Ein gemerktes start wirft
 * nicht mehr, und die Sperre gilt ab `t` neu, damit ein end aus der App nicht nachwirft, solange die Würfel fliegen.
 */
export function appShakeThrown(s: AppShakeState, t: number): void {
  s.armed = -1;
  s.lock = Math.max(s.lock, t + SHAKE.lock);
}
