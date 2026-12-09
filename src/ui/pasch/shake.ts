/*
 * Handy schütteln zum Würfeln (Pasch). `shakeStep` ist die reine Erkennung (Stärke der Beschleunigung rein, Ereignis
 * raus, Test in tests/unit/pasch-wurf.test.ts): Zwei bis drei kräftige Schüttler starten das Klappern, wird das Handy
 * gut eine Drittelsekunde ruhig, fliegen die Würfel mit Schwung aus der Stärke. Danach eine Sperre, damit nichts aus
 * Versehen nachwirft. `watchShake` hängt die Erkennung an devicemotion, ob gerade geschüttelt werden darf, entscheidet
 * der Aufrufer (./throw.ts). iOS fragt die Erlaubnis nur aus einem Tipp heraus und nur je Seitenaufruf
 * (`askMotion`), schon beim ersten Tipp, sobald Pasch gewählt ist (`askOnFirstTap`, ./say.ts). Ohne sicheren Kontext (http im WLAN) liefert der Browser keine Bewegungsdaten.
 */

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
  /** Sperre nach dem Wurf in ms */
  lock: 1500,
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
  if (t < s.lock || !Number.isFinite(m)) return null;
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
  if (typeof window === 'undefined') return;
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
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return;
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
    if (!open) return;
    const ev = shakeStep(s, motionMag(e), t);
    if (ev) on(ev);
  });
}
