import { afterEach, describe, expect, it } from 'vitest';
import { canVibrate } from '../../src/ui/a11y/haptic';
import { NATIVE_IMPACT } from '../../src/native/haptics';

describe('Vibration', () => {
  afterEach(() => {
    delete (globalThis as { Capacitor?: unknown }).Capacitor;
  });

  it('gibt es im Browser am Rechner nicht', () => {
    expect(canVibrate()).toBe(false);
  });

  it('gibt es in der App, auch ohne navigator.vibrate (iPhone)', () => {
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    expect(canVibrate()).toBe(true);
  });

  it('ordnet die drei Stufen von leicht bis kräftig zu', () => {
    expect(NATIVE_IMPACT).toEqual({ small: 'LIGHT', mid: 'MEDIUM', big: 'HEAVY' });
  });
});
