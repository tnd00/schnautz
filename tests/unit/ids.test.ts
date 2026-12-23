import type { PeerOptions } from 'peerjs';
import { describe, expect, it, vi } from 'vitest';
import { cleanCode, peerOptions } from '../../src/net/ids';

describe('cleanCode', () => {
  it('nimmt Codes in jeder Schreibweise', () => {
    expect(cleanCode(' ab-c d e ')).toBe('ABCDE');
    expect(cleanCode('abcdefgh')).toBe('ABCDE');
    expect(cleanCode(null)).toBe('');
  });

  it('nimmt aus einem eingefügten Einladungslink den Teil nach dem #', () => {
    expect(cleanCode('https://tnd00.github.io/schnautz/#K7Q2M')).toBe('K7Q2M');
    expect(cleanCode('Komm an den Tisch: https://tnd00.github.io/schnautz/#k7q2m')).toBe('K7Q2M');
  });
});

describe('Verbindungen nur als JSON', () => {
  // Kennt PeerJS nach einem Update ein weiteres Format, wird das hier rot, dann gehört es in OnlyJson (ids.ts)
  it('jedes Format von PeerJS außer json lehnt das Angebot ab, beim Gastgeber wie beim Gast', async () => {
    vi.stubGlobal('location', { search: '' });
    const { Peer } = await import('peerjs');
    const formats = (o?: PeerOptions) =>
      (new Peer('x', o ?? {}) as unknown as { _serializers: Record<string, new () => unknown> })._serializers;
    const ours = formats(peerOptions());
    expect(Object.keys(ours).sort()).toEqual(Object.keys(formats()).sort());
    expect(ours.json).toBe(formats().json);
    for (const [k, C] of Object.entries(ours)) if (k !== 'json') expect(() => new C(), k).toThrow('nur JSON');
    vi.unstubAllGlobals();
  });
});
