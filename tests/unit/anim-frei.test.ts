/*
 * WebKit gibt eine Skript-Animation und ihr Element erst nach cancel() frei (24.12.2026, Probe anim3.mjs außerhalb des Repos).
 * freeAnimations beendet deshalb jede nach ihrem Ende, aber erst nach onfinish, und lässt stehen, was mit fill stehen soll.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { freeAnimations } from '../../src/ui/animations';

let ablauf: string[];
let verdeckt: boolean;
class Lauf extends EventTarget {
  onfinish?: () => void;
  commitStyles(): void {
    ablauf.push('commit');
    if (verdeckt) throw new Error('InvalidStateError');
  }
  cancel(): void {
    ablauf.push('cancel');
  }
  ende(): void {
    this.dispatchEvent(new Event('finish'));
    this.onfinish?.();
  }
}
const starten = (o?: number | KeyframeAnimationOptions): { el: { isConnected: boolean }; a: Lauf } => {
  const el = new Element();
  Object.assign(el, { isConnected: true });
  return { el: el as unknown as { isConnected: boolean }, a: el.animate([], o) as unknown as Lauf };
};

beforeEach(() => {
  vi.useFakeTimers();
  ablauf = [];
  verdeckt = false;
  vi.stubGlobal(
    'Element',
    class {
      animate(): Lauf {
        return new Lauf();
      }
    },
  );
  freeAnimations();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('ohne fill endet sie nach dem Ende von selbst, davor nicht', () => {
  for (const o of [200, { duration: 200 }, { duration: 200, fill: 'backwards' as const }]) {
    ablauf = [];
    const { a } = starten(o);
    vi.runAllTimers();
    expect(ablauf).toEqual([]);
    a.ende();
    vi.runAllTimers();
    expect(ablauf).toEqual(['cancel']);
  }
});

it('mit fill bleibt das Endbild stehen, geht das Element in onfinish weg, wird nur beendet', () => {
  const steht = starten({ duration: 200, fill: 'forwards' });
  steht.a.ende();
  vi.runAllTimers();
  expect(ablauf).toEqual(['commit', 'cancel']);

  ablauf = [];
  const fliegt = starten({ duration: 200, fill: 'both' });
  fliegt.a.onfinish = () => {
    ablauf.push('weg');
    fliegt.el.isConnected = false;
  };
  fliegt.a.ende();
  vi.runAllTimers();
  expect(ablauf).toEqual(['weg', 'cancel']);
});

it('auch ein ausgeblendetes Element gibt seine Animation frei', () => {
  verdeckt = true;
  starten({ duration: 200, fill: 'forwards' }).a.ende();
  vi.runAllTimers();
  expect(ablauf).toEqual(['commit', 'cancel']);
});

it('kann der Browser keine Animationen, bleibt es dabei', () => {
  vi.stubGlobal('Element', class {});
  freeAnimations();
  expect('animate' in Element.prototype).toBe(false);
});
