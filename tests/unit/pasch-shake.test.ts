/*
 * Pasch, Schütteln aus der App (W26, src/ui/pasch/shake.ts): Was start und end bei welcher Lage tun (`appShake`) und
 * dass der Web-Teil in der App nie nach Bewegungsdaten fragt und nicht auf devicemotion hört.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appShake, askOnFirstTap, motionAvail, watchShake } from '../../src/ui/pasch/shake';

describe('Schütteln aus der App', () => {
  it('start klappert, end wirft nur nach einem start', () => {
    expect(appShake('start', true, false)).toBe('start');
    expect(appShake('start', true, true)).toBe('start');
    expect(appShake('end', true, true)).toBe('throw');
    expect(appShake('end', true, false)).toBeNull();
  });

  it('gesperrt (fremder Zug, Bogen offen, Wurf nicht erlaubt) tut nichts, ein laufendes Klappern hört auf', () => {
    expect(appShake('start', false, false)).toBeNull();
    expect(appShake('start', false, true)).toBeNull();
    expect(appShake('end', false, false)).toBeNull();
    expect(appShake('end', false, true)).toBe('stop');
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
