import { describe, expect, it, vi } from 'vitest';
import { loadSamples, sampleStatus, startSample } from '../../src/ui/samples';

describe('Aufnahmen laden', () => {
  it('holt beim nächsten Versuch nach, was beim ersten Mal nicht ankam', async () => {
    let fail = true;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        fail && String(url).includes('card') ? Promise.reject(new Error('WLAN')) : Promise.resolve(new Response('x')),
      ),
    );
    const ac = { decodeAudioData: () => Promise.resolve({ duration: 0.2 }) } as unknown as AudioContext;
    loadSamples(ac);
    // Alle bis auf die Karte sind da, und der Fehlschlag gibt den nächsten Versuch frei
    // Großzügig warten: Unter Last braucht schon das Nachladen von samples-urls länger als die üblichen 1 s
    const slow = { timeout: 30_000 };
    await vi.waitFor(
      () => expect(sampleStatus()).toMatchObject({ started: false, loaded: sampleStatus().total - 1 }),
      slow,
    );
    expect(sampleStatus().total).toBeGreaterThan(20);
    fail = false;
    loadSamples(ac);
    await vi.waitFor(() => expect(sampleStatus().loaded).toBe(sampleStatus().total), slow);
    vi.unstubAllGlobals();
  });

  it('ohne Tempo streuen nur die häufigen Klänge, mit Tempo keiner', () => {
    const src = { playbackRate: { value: 0 }, connect: vi.fn(), start: vi.fn() };
    const ac = {
      currentTime: 0,
      createBufferSource: () => src,
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
    } as unknown as AudioContext;
    const tempo = (name: 'card' | 'knock', rate?: number): number => {
      expect(startSample(ac, name, {} as AudioNode, 1, 0, false, rate)).not.toBeNull();
      return src.playbackRate.value;
    };
    const zufall = vi.spyOn(Math, 'random').mockReturnValue(0.75);
    expect(tempo('card')).toBeCloseTo(1.02);
    expect(tempo('card', 1)).toBe(1);
    expect(tempo('card', 2)).toBe(2);
    expect(tempo('knock')).toBe(1);
    zufall.mockRestore();
  });
});
