import { describe, expect, it, vi } from 'vitest';
import { loadSamples, sampleStatus } from '../../src/ui/samples';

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
});
