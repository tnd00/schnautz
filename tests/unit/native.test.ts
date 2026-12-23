import { afterEach, describe, expect, it } from 'vitest';
import { isNewerBuild } from '../../src/native/bundle';
import { inviteUrl, isApp, privacyUrl, WEB_URL } from '../../src/ui/native';
import { gamesFor } from '../../src/ui/app-games';
import { GAMES } from '../../src/game/games';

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

describe('Neuerer Stand', () => {
  it('nimmt eine höhere Version als neuer', () => {
    expect(isNewerBuild('2.15.1-a', '2.15.0-zz')).toBe(true);
    expect(isNewerBuild('2.14.0-zz', '2.15.0-a')).toBe(false);
  });

  it('vergleicht bei gleicher Version den Zeitstempel im Build', () => {
    expect(isNewerBuild('2.15.0-mxclr9ug', '2.15.0-mxclkaxi')).toBe(true);
    expect(isNewerBuild('2.15.0-mxclkaxi', '2.15.0-mxclr9ug')).toBe(false);
    expect(isNewerBuild('2.15.0-mxclkaxi', '2.15.0-mxclkaxi')).toBe(false);
  });

  it('lässt kaputte Angaben nie als neuer durch', () => {
    expect(isNewerBuild('quatsch', '2.15.0-a')).toBe(false);
    expect(isNewerBuild('2.15.0-a', '')).toBe(false);
    expect(isNewerBuild('', '2.15.0-a')).toBe(false);
  });
});

describe('Datenschutz-Link', () => {
  it('zeigt in der App auf die Webseite, weil capacitor:// außerhalb nichts öffnet', () => {
    expect(privacyUrl(true)).toBe('https://tnd00.github.io/schnautz/datenschutz.html');
    expect(privacyUrl(false)).toBe('./datenschutz.html');
  });
});

describe('Spiele in der App', () => {
  it('bietet nur Spiele an, die es schon in der installierten App-Version gab', () => {
    expect(gamesFor('2.4.0')).toEqual(['schnautz', 'shithead', 'durak']);
    expect(gamesFor('2.5.0')).toEqual(['schnautz', 'shithead', 'durak', 'cabo']);
  });

  it('bietet alles an, wenn die Version unbekannt ist', () => {
    expect(gamesFor('')).toEqual(GAMES);
  });
});
