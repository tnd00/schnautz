/*
 * Pasch, Schütteln (src/ui/pasch/shake.ts): Was start und end aus der App bei welcher Lage tun (`appShakeStep`), dass
 * eine Geste höchstens einen Wurf ergibt (App und devicemotion im Browser, über `watchShake` mit der Sperre während
 * des Flugs) und dass der Web-Teil in der App nie nach Bewegungsdaten fragt und nicht auf devicemotion hört.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appShakeInit,
  appShakeStep,
  appShakeThrown,
  askOnFirstTap,
  motionAvail,
  SHAKE,
  watchShake,
} from '../../src/ui/pasch/shake';

/** Bis die Antwort des Gastgebers da ist, darf nach einem Wurf nicht geworfen werden (PEND, App.busy) */
const BUSY_MS = 300;

/** App-Ereignisse mit Zeit, `no` sind Zeiträume, in denen werfen nicht geht. Gibt alle Ergebnisse zurück. */
function app(evs: ['start' | 'end', number][], no: [number, number][] = []): string[] {
  const s = appShakeInit();
  let busyTill = -1;
  return evs.map(([ph, t]) => {
    const ok = t >= busyTill && !no.some(([a, b]) => t >= a && t < b);
    const r = appShakeStep(s, ph, ok, t) ?? '-';
    if (r === 'throw') busyTill = t + BUSY_MS;
    return r;
  });
}
const throws = (r: string[]): number => r.filter((x) => x === 'throw').length;

describe('Schütteln aus der App', () => {
  it('start klappert, end wirft nur nach einem start', () => {
    expect(
      app([
        ['start', 0],
        ['end', 800],
      ]),
    ).toEqual(['start', 'throw']);
    expect(app([['end', 0]])).toEqual(['-']);
  });

  it('ältere App: end mitten im langen Schütteln, dann start und end noch einmal, ist ein Wurf', () => {
    // a0: end nach 0,35 s unter 1,1 g, ohne Pause danach
    const r = app([
      ['start', 0],
      ['end', 1350],
      ['start', 1800],
      ['end', 3000],
      ['start', 3400],
      ['end', 4200],
    ]);
    expect(throws(r)).toBe(1);
    // Was zur selben Geste gehört, klappert nicht neu
    expect(r.slice(2)).toEqual(['hold', 'hold', 'hold', 'hold']);
  });

  it('auch mit langen Abständen in der Geste bleibt es ein Wurf', () => {
    // Das verworfene start hält die Sperre zu, bis sein end kommt, auch wenn dazwischen mehr als SHAKE.lock liegt
    const r = app([
      ['start', 0],
      ['end', 1350],
      ['start', 1500],
      ['end', 5000],
      ['start', 5100],
      ['end', 6500],
    ]);
    expect(r).toEqual(['start', 'throw', 'hold', 'hold', 'hold', 'hold']);
  });

  it('fehlt das end eines verworfenen start, geht es nach SHAKE.arm wieder', () => {
    const r = app([
      ['start', 0],
      ['end', 800],
      ['start', 1000],
      ['start', 1000 + SHAKE.arm + 1],
      ['end', 1000 + SHAKE.arm + 700],
    ]);
    expect(r).toEqual(['start', 'throw', 'hold', 'start', 'throw']);
  });

  it('Wurf per Tipp, während die App schon klappert: das end wirft nicht noch einmal', () => {
    const s = appShakeInit();
    expect(appShakeStep(s, 'start', true, 0)).toBe('start');
    appShakeThrown(s, 500);
    expect(appShakeStep(s, 'end', true, 900)).toBe('hold');
    // Auch ein spätes end nach der Sperre gehört zu keinem offenen start mehr
    expect(appShakeStep(s, 'end', true, 900 + SHAKE.lock + 100)).toBeNull();
    expect(appShakeStep(s, 'start', true, 900 + SHAKE.lock + 200)).toBe('start');
  });

  it('nach echter Ruhe geht der nächste Wurf normal', () => {
    const r = app([
      ['start', 0],
      ['end', 800],
      ['start', 800 + SHAKE.lock + 200],
      ['end', 800 + SHAKE.lock + 900],
    ]);
    expect(r).toEqual(['start', 'throw', 'start', 'throw']);
  });

  it('langes Schütteln wirft trotzdem, auch wenn das Klappern nach 6 s aufgehört hat', () => {
    expect(
      app([
        ['start', 0],
        ['end', 9000],
      ]),
    ).toEqual(['start', 'throw']);
  });

  it('gesperrt (fremder Zug, Bogen offen, Uhr abgelaufen): Klappern hört auf, nichts bleibt hängen', () => {
    // Uhr läuft mitten im Schütteln ab: end verfällt, es hängt kein Wurf nach
    expect(
      app(
        [
          ['start', 0],
          ['end', 900],
          ['end', 3000],
        ],
        [[500, 1000]],
      ),
    ).toEqual(['start', 'stop', '-']);
    // Ein start, das nicht klappern durfte, macht später kein end zum Wurf
    expect(
      app(
        [
          ['start', 0],
          ['end', 900],
        ],
        [[0, 100]],
      ),
    ).toEqual(['-', '-']);
    // Der nächste erlaubte Wurf geht normal
    expect(
      app(
        [
          ['start', 0],
          ['end', 900],
          ['start', 1200],
          ['end', 1900],
        ],
        [[500, 1000]],
      ),
    ).toEqual(['start', 'stop', 'start', 'throw']);
  });

  it('ein start gilt nicht ewig', () => {
    expect(
      app([
        ['start', 0],
        ['end', SHAKE.arm + 1],
      ]),
    ).toEqual(['start', '-']);
  });
});

/** Kräftiges Schütteln von t0 bis t1 (alle 50 ms ein Ausschlag von 20, dazwischen 2) */
const shake = (t0: number, t1: number): [number, number][] =>
  Array.from({ length: Math.floor((t1 - t0) / 50) }, (_, i) => [i % 2 ? 2 : 20, t0 + i * 50]);
/** Handy liegt ruhig von t0 bis t1 */
const calm = (t0: number, t1: number): [number, number][] =>
  Array.from({ length: Math.floor((t1 - t0) / 50) }, (_, i) => [1, t0 + i * 50]);

/** devicemotion im Browser über watchShake, ok ist nach jedem Wurf `busy` ms lang falsch. Gibt die Zahl der Würfe. */
function motion(samples: [number, number][], busy = BUSY_MS): number {
  let handler: ((e: unknown) => void) | undefined;
  vi.stubGlobal('window', {
    DeviceMotionEvent: function DeviceMotionEvent() {},
    addEventListener: (k: string, f: (e: unknown) => void) => k === 'devicemotion' && (handler = f),
  });
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  let busyTill = -1;
  let n = 0;
  watchShake(
    () => now >= busyTill,
    (e) => {
      if (e.ev !== 'throw') return;
      n++;
      busyTill = now + busy;
    },
  );
  for (const [m, t] of samples) {
    now = t;
    handler?.({ acceleration: { x: m, y: 0, z: 0 } });
  }
  return n;
}

describe('Schütteln im Browser', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('langes Schütteln mit kurzem Absetzen ist ein Wurf', () => {
    expect(motion([...shake(0, 1000), ...calm(1000, 1400), ...shake(1400, 4000), ...calm(4000, 6000)])).toBe(1);
  });

  it('weiterschütteln, während die Würfel noch fliegen, wirft nicht nach', () => {
    expect(
      motion([...shake(0, 1000), ...calm(1000, 1400), ...shake(1400, 1700), ...shake(1700, 3500), ...calm(3500, 5000)]),
    ).toBe(1);
  });

  it('auch wenn die Antwort länger dauert als die Sperre (Gast mit langsamem Netz)', () => {
    expect(motion([...shake(0, 1000), ...calm(1000, 1400), ...shake(1400, 5000), ...calm(5000, 7000)], 2000)).toBe(1);
  });

  it('nach echter Ruhe geht der nächste Wurf normal', () => {
    expect(motion([...shake(0, 1000), ...calm(1000, 3500), ...shake(3500, 4500), ...calm(4500, 6000)])).toBe(2);
  });
});

/** Ein Handy im Browser: Touch, sicherer Kontext, DeviceMotionEvent da. `app` setzt Capacitor wie in der App. */
function stubPhone(app: boolean) {
  const add = vi.fn();
  vi.stubGlobal('window', {
    DeviceMotionEvent: function DeviceMotionEvent() {},
    isSecureContext: true,
    matchMedia: () => ({ matches: true }),
    addEventListener: add,
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal('Capacitor', app ? { isNativePlatform: () => true } : undefined);
  return add;
}

describe('Bewegungsdaten', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('im Browser am Handy: verfügbar, früh fragen und devicemotion hören', () => {
    const add = stubPhone(false);
    expect(motionAvail()).toBe(true);
    askOnFirstTap(
      () => true,
      () => undefined,
    );
    watchShake(
      () => true,
      () => undefined,
    );
    expect(add.mock.calls.map((c) => c[0])).toEqual(['touchend', 'click', 'devicemotion']);
  });

  it('in der App: nie fragen, nie auf devicemotion hören', () => {
    const add = stubPhone(true);
    expect(motionAvail()).toBe(false);
    askOnFirstTap(
      () => true,
      () => undefined,
    );
    watchShake(
      () => true,
      () => undefined,
    );
    expect(add).not.toHaveBeenCalled();
  });
});
