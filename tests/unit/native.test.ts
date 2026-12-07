import { afterEach, describe, expect, it } from 'vitest';
import { inviteUrl, isApp, WEB_URL } from '../../src/ui/native';

describe('App oder Browser', () => {
  afterEach(() => {
    delete (globalThis as { Capacitor?: unknown }).Capacitor;
  });

  it('erkennt den Browser, wenn Capacitor fehlt', () => {
    expect(isApp()).toBe(false);
  });

  it('erkennt die App an Capacitor', () => {
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    expect(isApp()).toBe(true);
  });

  it('nimmt Capacitor im Browser nicht als App', () => {
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => false };
    expect(isApp()).toBe(false);
  });
});

describe('Einladungslink', () => {
  it('zeigt in der App auf die Webseite statt auf capacitor://', () => {
    expect(inviteUrl('AB12C', 'capacitor://localhost/index.html#X', true)).toBe(
      'https://tnd00.github.io/schnautz/#AB12C',
    );
    expect(WEB_URL).toBe('https://tnd00.github.io/schnautz/');
  });

  it('behält im Browser die eigene Adresse samt Parametern', () => {
    expect(inviteUrl('AB12C', 'https://tnd00.github.io/schnautz/?a=1#OLD', false)).toBe(
      'https://tnd00.github.io/schnautz/?a=1#AB12C',
    );
  });
});
