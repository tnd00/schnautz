/*
 * Landung der Wurfdinge (src/ui/toss-land.ts) nach der Vorlage wahl-5.html: jedes Ding hat Art, Dauer und Bild, Kleckse
 * ihr Aufschlagbild, Körper nur Klecks und Aufsetzen. Zeiten aus der Vorlage, k skaliert nur Größen und Wege.
 */
import { describe, expect, it, vi } from 'vitest';
import { TOSS_ALL } from '../../src/game/constants';
import { ART, bodyOf, LAND_MS, roll } from '../../src/ui/toss-land';

describe('Landung der Wurfdinge', () => {
  it('jedes Wurfding hat eine Art und eine Dauer, Krone, Pokal und Eselsmütze setzen auf, zwölf sind Kleckse', () => {
    for (const it of TOSS_ALL) {
      expect(ART[it], it).toBeTruthy();
      expect(LAND_MS[it], it).toBeGreaterThanOrEqual(1500);
      // Melone und Sternschnuppe (AW3 Runde 3) liegen so lange wie ihr Landeklang
      expect(LAND_MS[it], it).toBeLessThanOrEqual(4200);
    }
    expect(TOSS_ALL.filter((it) => ART[it] === 'klecks').sort()).toEqual(
      [
        'egg',
        'poo',
        'schneeball',
        'tomato',
        'torte',
        'wasserbombe',
        'melone',
        'sternschnuppe',
        'kuerbis',
        'bombe',
        'becher',
        'wolle',
        'koffer',
      ].sort(),
    );
    expect(ART.crown).toBe('aufsetzen');
    expect(ART.pokal).toBe('aufsetzen');
    expect(ART.eselsmuetze).toBe('aufsetzen');
  });

  it('Kleckse liegen mit Aufschlagbild und Zeiten der Vorlage im Ziel, Krone 2,8 s schräg darüber', () => {
    const dur: Record<string, number> = {
      tomato: 2600,
      egg: 3200,
      poo: 3000,
      wasserbombe: 1800,
      torte: 3400,
      schneeball: 2000,
      // AW3 Runde 3, ohne Vorlage in wahl-5.html, Werte mit a0 abgestimmt (15.12.2026)
      melone: 3600,
      sternschnuppe: 4200,
      kuerbis: 2600,
      bombe: 3400,
      becher: 3200,
      wolle: 3000,
      koffer: 3000,
    };
    for (const [it, ms] of Object.entries(dur)) {
      const b = bodyOf(it as never, 1, false)!;
      expect(b.src, it).toMatch(/aufschlag\//);
      expect(b.dur, it).toBe(ms);
      expect(b.w, it).toBe(92);
      expect(b.blob, it).toBe(true);
      expect(LAND_MS[it as never]).toBe(ms);
    }
    const c = bodyOf('crown', 1, false)!;
    expect(c).toMatchObject({ w: 56, dy: -56, dur: 2800, blob: false });
    expect(c.src).toMatch(/wurf\/crown/);
    for (const it of ['heart', 'bunny', 'gummihuhn', 'konfetti'] as const) expect(bodyOf(it, 1, false), it).toBeNull();
  });

  it('k macht Größen und Wege kleiner, nicht die Zeiten, weniger Bewegung blendet nur', () => {
    const a = bodyOf('torte', 1, false)!;
    const b = bodyOf('torte', 0.5, false)!;
    expect(b.w).toBe(a.w / 2);
    expect(b.dur).toBe(a.dur);
    expect(JSON.stringify(b.frames)).toContain('calc(-50% + 14px)');
    expect(JSON.stringify(a.frames)).toContain('calc(-50% + 28px)');
    const q = bodyOf('crown', 1, true)!;
    expect(q.frames.every((f) => !('transform' in f))).toBe(true);
  });

  it('Das Wollknäuel rollt geradeaus: Der Faden reicht bis zum Start, nur das Bild dreht sich, höchstens dreimal', () => {
    const fn = vi.fn((_f: Keyframe[], _o: KeyframeAnimationOptions) => ({}) as Animation);
    const el = (): HTMLElement => {
      const kinder: HTMLElement[] = [];
      const x = { style: { cssText: '' }, kinder, animate: fn, append: (k: HTMLElement) => kinder.push(k) };
      return Object.assign(x, { replaceChildren: () => (kinder.length = 0) }) as unknown as HTMLElement;
    };
    vi.stubGlobal('document', { createElement: el });
    for (const [dx, dy, grad] of [
      [30, 40, 132.5],
      [-30, 40, -132.5],
      [600, 800, 1080],
    ]) {
      fn.mockClear();
      const k = el();
      roll(k, dx, dy, false, 650);
      const [faden, , bild] = (k as unknown as { kinder: HTMLElement[] }).kinder;
      expect(faden.style.cssText).toContain(`width:${Math.hypot(dx, dy)}px`);
      // Vom Ziel zurück zum Start
      expect(faden.style.cssText).toContain(`rotate:${Math.atan2(-dy, -dx)}rad`);
      expect((bild as HTMLImageElement).src).toMatch(/rolle\/wolle/);
      const drehung = fn.mock.calls.map(([f]) => f[1].rotate).filter(Boolean);
      expect(drehung).toEqual([`${grad}deg`]);
      const weg = fn.mock.calls.at(-1)![0];
      expect(weg.map((f) => f.transform)).toEqual(['translate(0, 0)', `translate(${dx}px, ${dy}px)`]);
      for (const [, o] of fn.mock.calls)
        expect(o).toMatchObject({ duration: 650, easing: 'cubic-bezier(.25,.1,.7,.9)' });
    }
    vi.unstubAllGlobals();
  });
});
