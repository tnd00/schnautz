/*
 * Handy schütteln zum Würfeln (Pasch). `shakeStep` ist die reine Erkennung (Stärke der Beschleunigung rein, Ereignis
 * raus, Test in tests/unit/pasch-wurf.test.ts): Zwei bis drei kräftige Schüttler starten das Klappern, wird das Handy
 * gut eine Drittelsekunde ruhig, fliegen die Würfel mit Schwung aus der Stärke. Danach eine Sperre, damit nichts aus
 * Versehen nachwirft. Sie gilt, bis die eigenen Würfel gelandet sind (`shakeLanded`), und noch kurz danach. Bewegung
 * davor gehört zur alten Geste, erst danach zählt neues Schütteln. `watchShake` hängt die Erkennung an devicemotion, ob gerade geschüttelt werden darf, entscheidet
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
  /** Sperre nach dem Wurf in ms, bis die eigenen Würfel gelandet sind, höchstens so lange */
  lock: 4000,
  /** Nach der Landung zählt ein start so lange (ms) noch nicht, die App merkt es sich und nimmt es danach an */
  grace: 300,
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
  if (!Number.isFinite(m) || t < s.lock) return null;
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

/** Landung der eigenen Würfel (oder Ablehnung des Wurfs), die laufende Erkennung im Browser holt sie sich ab */
let landedAt = -1;

/** Die eigenen Würfel liegen (oder der Wurf ging nicht): Die Sperre im Browser endet `SHAKE.grace` danach */
export function shakeLanded(t: number): void {
  landedAt = t;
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
    if (landedAt >= 0) {
      s.lock = Math.min(s.lock, landedAt + SHAKE.grace);
      landedAt = -1;
    }
    if (!open) return;
    const ev = shakeStep(s, motionMag(e), t);
    if (ev) on(ev);
  });
}

/**
 * Schütteln aus der App. `armed`: Zeit des angenommenen start, `held`: start während des Flugs, dessen end noch fehlt,
 * `pend`: start kurz nach der Landung, das nach der Nachlaufzeit gilt, je -1 ohne. `fly`: bis dahin fliegen die
 * eigenen Würfel (höchstens `SHAKE.lock` nach dem Wurf), `grace`: bis dahin läuft die Nachlaufzeit nach der Landung.
 */
export interface AppShakeState {
  armed: number;
  held: number;
  pend: number;
  fly: number;
  grace: number;
}

export const appShakeInit = (): AppShakeState => ({ armed: -1, held: -1, pend: -1, fly: 0, grace: 0 });

/**
 * Schütteln aus der App (W26): Was start oder end zur Zeit `t` tut, wenn `ok` (dieselben Sperren wie die Geste).
 * start klappert, end wirft, aber nur nach einem angenommenen start, auch wenn das Klappern inzwischen aufgehört hat.
 * Bis die eigenen Würfel gelandet sind, gehört alles zur Geste des Wurfs: Ein start in dieser Zeit wird samt seinem end
 * verworfen (`hold`). Ältere Apps schicken bei langem Schütteln mitten in der Geste end und dann wieder start, daraus
 * würde sonst ein zweiter Wurf. Ein start nach der Landung ist eine neue Geste. Kommt es in der Nachlaufzeit
 * `SHAKE.grace`, wartet es (`wait`) und gilt danach (`appShakeDue`), solange kein end kam. Geht es gerade nicht, hört
 * das Klappern auf und nichts bleibt hängen, der nächste erlaubte Wurf geht normal. Ändert `s`.
 */
export function appShakeStep(
  s: AppShakeState,
  phase: 'start' | 'end',
  ok: boolean,
  t: number,
): 'start' | 'throw' | 'stop' | 'hold' | 'wait' | null {
  if (s.held >= 0 && t - s.held <= SHAKE.arm) {
    if (phase === 'end') s.held = -1;
    return 'hold';
  }
  s.held = -1;
  if (t < s.fly) {
    if (phase === 'start') s.held = t;
    return 'hold';
  }
  if (t < s.grace) {
    if (phase === 'start') {
      s.pend = t;
      return 'wait';
    }
    s.pend = -1;
    return 'hold';
  }
  // Ein wartendes start, dessen Zeitgeber nicht kam, gilt mit dem Ende der Nachlaufzeit
  if (s.pend >= 0) {
    s.pend = -1;
    if (ok) s.armed = s.grace;
  }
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
  s.fly = t + SHAKE.lock;
  s.grace = 0;
  return 'throw';
}

/** Ende der Nachlaufzeit: Ein wartendes start ohne end gilt jetzt, der Becher klappert ab hier */
export function appShakeDue(s: AppShakeState, ok: boolean, t: number): 'start' | null {
  if (s.pend < 0 || t < s.grace) return null;
  s.pend = -1;
  if (!ok) return null;
  s.armed = t;
  return 'start';
}

/** Eigener Wurf auf irgendeinem Weg (Schütteln, Tipp, Wischen): Ein gemerktes start wirft nicht mehr, bis zur Landung gesperrt */
export function appShakeThrown(s: AppShakeState, t: number): void {
  s.armed = -1;
  s.pend = -1;
  s.fly = Math.max(s.fly, t + SHAKE.lock);
  s.grace = 0;
}

/** Die eigenen Würfel liegen (oder der Wurf ging nicht): Ab jetzt läuft die Nachlaufzeit, danach zählt eine neue Geste */
export function appShakeLanded(s: AppShakeState, t: number): void {
  s.fly = 0;
  s.grace = t + SHAKE.grace;
}
