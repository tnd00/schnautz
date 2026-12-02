import { describe, expect, it } from 'vitest';
import { cleanCode } from '../../src/net/ids';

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
