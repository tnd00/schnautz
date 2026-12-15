/*
 * Pasch, Schütteln (src/ui/pasch/shake.ts): Was start und end aus der App bei welcher Lage tun (`appShakeStep`), dass
 * eine Geste höchstens einen Wurf ergibt (App und devicemotion im Browser, über `watchShake` mit der Sperre während
 * des Flugs) und dass der Web-Teil in der App nie nach Bewegungsdaten fragt und nicht auf devicemotion hört.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appShakeDue,
  appShakeInit,
  appShakeLanded,
  appShakeStep,
  appShakeThrown,
  askOnFirstTap,
  motionAvail,
  SHAKE,
  shakeLanded,
  watchShake,
} from '../../src/ui/pasch/shake';

/** Bis die Antwort des Gastgebers da ist, darf nach einem Wurf nicht geworfen werden (PEND, App.busy) */
const BUSY_MS = 300;
/** So lange nach dem Wurf liegen die eigenen Würfel (Antwort und kurzer Flug) */
const LAND_MS = 900;

/**
 * App-Ereignisse mit Zeit wie in paShake: Nach jedem Wurf liegen die Würfel LAND_MS später (appShakeLanded), ein
 * wartendes start gilt am Ende der Nachlaufzeit (appShakeDue, steht dann als 'due:…' in der Liste). `no` sind
 * Zeiträume, in denen werfen nicht geht. `tap` ist ein Wurf per Tipp.
 */
function app(evs: ['start' | 'end' | 'tap', number][], no: [number, number][] = []): string[] {
  const s = appShakeInit();
  const out: string[] = [];
  let busyTill = -1;
  let land = -1;
  const ok = (t: number) => t >= busyTill && !no.some(([a, b]) => t >= a && t < b);
  const thrown = (t: number): void => {
    busyTill = t + BUSY_MS;
    land = t + LAND_MS;
  };
  for (const [ph, t] of evs) {
    if (land >= 0 && t >= land) {
      appShakeLanded(s, land);
      land = -1;
    }
    if (s.pend >= 0 && t >= s.grace) out.push(`due:${appShakeDue(s, ok(s.grace), s.grace) ?? '-'}`);
    if (ph === 'tap') {
      appShakeThrown(s, t);
      thrown(t);
      out.push('tap');
      continue;
    }
    const r = appShakeStep(s, ph, ok(t), t) ?? '-';
    if (r === 'throw') {
      appShakeThrown(s, t);
      thrown(t);
    }
    out.push(r);
  }
  return out;
}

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

  it('(a) nach der Landung ist ein start eine neue Geste', () => {
    // Wurf bei 1000, Landung bei 1900, start 0,5 s danach, end nach 2 s
    expect(
      app([
        ['start', 0],
        ['end', 1000],
        ['start', 2400],
        ['end', 4400],
      ]),
    ).toEqual(['start', 'throw', 'start', 'throw']);
  });

  it('(b) ältere App: end mitten in der Geste, start noch vor der Landung, dann end: ein Wurf', () => {
    const r = app([
      ['start', 0],
      ['end', 1000],
      ['start', 1300],
      ['end', 3000],
    ]);
    expect(r).toEqual(['start', 'throw', 'hold', 'hold']);
  });

  it('(c) start 0,1 s nach der Landung wartet die Nachlaufzeit ab und klappert dann', () => {
    // Landung bei 1900, start bei 2000, Nachlaufzeit bis 1900 + SHAKE.grace, end bei 3000
    const r = app([
      ['start', 0],
      ['end', 1000],
      ['start', 2000],
      ['end', 3000],
    ]);
    expect(r).toEqual(['start', 'throw', 'wait', 'due:start', 'throw']);
  });

  it('kommt in der Nachlaufzeit auch das end, verfällt die kurze Geste', () => {
    expect(
      app([
        ['start', 0],
        ['end', 1000],
        ['start', 1950],
        ['end', 2000],
        ['start', 2500],
        ['end', 3200],
      ]),
    ).toEqual(['start', 'throw', 'wait', 'hold', 'start', 'throw']);
  });

  it('ein start im Flug hält bis zu seinem end, auch über die Landung hinaus', () => {
    const r = app([
      ['start', 0],
      ['end', 1000],
      ['start', 1500],
      ['end', 5000],
      ['start', 5100],
      ['end', 6000],
    ]);
    expect(r).toEqual(['start', 'throw', 'hold', 'hold', 'start', 'throw']);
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

  it('kommt die Landung nie (Brücke, Ablehnung ohne Rückmeldung), endet die Sperre nach SHAKE.lock', () => {
    const s = appShakeInit();
    expect(appShakeStep(s, 'start', true, 0)).toBe('start');
    expect(appShakeStep(s, 'end', true, 500)).toBe('throw');
    expect(appShakeStep(s, 'start', true, 500 + SHAKE.lock - 1)).toBe('hold');
    expect(appShakeStep(s, 'end', true, 500 + SHAKE.lock + 1)).toBe('hold');
    expect(appShakeStep(s, 'start', true, 500 + SHAKE.lock + 100)).toBe('start');
  });

  it('Wurf per Tipp, während die App schon klappert: das end wirft nicht noch einmal', () => {
    const r = app([
      ['start', 0],
      ['tap', 500],
      ['end', 900],
      ['end', 3000],
      ['start', 3200],
      ['end', 4000],
    ]);
    expect(r).toEqual(['start', 'tap', 'hold', '-', 'start', 'throw']);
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
    expect(
      app(
        [
          ['start', 0],
          ['end', 900],
        ],
        [[0, 100]],
      ),
    ).toEqual(['-', '-']);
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
    // Ein wartendes start, das bei Ablauf der Nachlaufzeit nicht werfen darf, klappert nicht
    expect(
      app(
        [
          ['start', 0],
          ['end', 1000],
          ['start', 2000],
          ['end', 3000],
        ],
        [[2100, 2300]],
      ),
    ).toEqual(['start', 'throw', 'wait', 'due:-', '-']);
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

/**
 * devicemotion im Browser über watchShake: ok ist nach jedem Wurf `busy` ms falsch, die Würfel liegen `land` ms nach
 * dem Wurf (shakeLanded, -1 heißt nie). Gibt die Zahl der Würfe.
 */
function motion(samples: [number, number][], { busy = BUSY_MS, land = LAND_MS } = {}): number {
  let handler: ((e: unknown) => void) | undefined;
  vi.stubGlobal('window', {
    DeviceMotionEvent: function DeviceMotionEvent() {},
    addEventListener: (k: string, f: (e: unknown) => void) => k === 'devicemotion' && (handler = f),
  });
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  let busyTill = -1;
  let landAt = -1;
  let n = 0;
  watchShake(
    () => now >= busyTill,
    (e) => {
      if (e.ev !== 'throw') return;
      n++;
      busyTill = now + busy;
      if (land >= 0) landAt = now + land;
    },
  );
  for (const [m, t] of samples) {
    now = t;
    if (landAt >= 0 && t >= landAt) {
      shakeLanded(landAt);
      landAt = -1;
    }
    handler?.({ acceleration: { x: m, y: 0, z: 0 } });
  }
  return n;
}

describe('Schütteln im Browser', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('weiterschütteln, solange die Würfel noch fliegen, wirft nicht nach', () => {
    // Wurf um 1350, Landung 900 ms später
    expect(motion([...shake(0, 1000), ...calm(1000, 1400), ...shake(1400, 2100), ...calm(2100, 4000)])).toBe(1);
  });

  it('auch wenn die Antwort lange dauert (Gast mit langsamem Netz)', () => {
    expect(
      motion([...shake(0, 1000), ...calm(1000, 1400), ...shake(1400, 3200), ...calm(3200, 5000)], {
        busy: 2000,
        land: 2500,
      }),
    ).toBe(1);
  });

  it('nach der Landung zählt neues Schütteln als neue Geste', () => {
    expect(motion([...shake(0, 1000), ...calm(1000, 1400), ...shake(1400, 4000), ...calm(4000, 6000)])).toBe(2);
  });

  it('nach echter Ruhe geht der nächste Wurf normal', () => {
    expect(motion([...shake(0, 1000), ...calm(1000, 3500), ...shake(3500, 4500), ...calm(4500, 6000)])).toBe(2);
  });

  it('kommt die Landung nie, endet die Sperre nach SHAKE.lock', () => {
    const late = 1400 + SHAKE.lock;
    const r = [...shake(0, 1000), ...calm(1000, 1400), ...shake(2000, 3000), ...calm(3000, late)];
    expect(motion([...r, ...shake(late, late + 1000), ...calm(late + 1000, late + 2500)], { land: -1 })).toBe(2);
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
