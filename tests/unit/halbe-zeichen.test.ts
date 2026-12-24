/*
 * W98: Namen und Texte enden nie mit einem halben Emoji. Ein halbes Zeichen im Namen lehnt Postgres ab (keine
 * Meldung, kein offener Tisch, kein Spiel-Log) und Apps bis 0.10.1 verwerfen damit jede Nachricht vom Tisch.
 */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { CHAT_MAX, LOBBY_CHAT_MAX } from '../../src/game/constants';
import { asEvening } from '../../src/game/evening';
import { cut, initial } from '../../src/game/names-filter';
import { addPlayer, newState, uniqueName } from '../../src/game/state';
import { viewFor } from '../../src/game/view';
import { cleanName, NAME_MAX } from '../../src/net/ids';
import { cleanViewName, sanitizeView } from '../../src/net/sanitize-view';
import { rngF } from './helpers';

const HALB = /\p{Cs}/u;
/** Ein 😀 (zwei Einheiten) an jeder Stelle rund um die Grenze n, dahinter geht es weiter */
const umGrenze = (n: number): string[] => [-3, -2, -1, 0, 1].map((d) => `${'x'.repeat(n + d)}😀yz`);

describe('cut', () => {
  it('kürzt an jeder Stelle, ohne dass ein halbes Zeichen bleibt', () => {
    expect(umGrenze(16).map((s) => cut(s, 16))).toEqual([
      `${'x'.repeat(13)}😀y`,
      `${'x'.repeat(14)}😀`,
      'x'.repeat(15),
      'x'.repeat(16),
      'x'.repeat(16),
    ]);
  });

  it('entfernt halbe Zeichen überall im Text und lässt ganze stehen', () => {
    expect(cut('Mia\ud83d 2', 16)).toBe('Mia 2');
    expect(cut('\ude00Mia', 16)).toBe('Mia');
    expect(cut('\ud83d😀\ude00', 16)).toBe('😀');
    expect(cut('👨‍👩‍👧 Zoë 漢字', 16)).toBe('👨‍👩‍👧 Zoë 漢字');
  });

  it('nur halbe Zeichen heißt leer, auch mit Leerzeichen dazwischen', () => {
    expect(cut('\ud83d \ud83d', 16)).toBe('');
    expect(cleanName('\ud83d \ud83d')).toBe('');
  });
});

describe('jede Stelle, die kürzt', () => {
  it('Name beim Gastgeber und in der Ansicht, beide gleich', () => {
    for (const s of umGrenze(NAME_MAX)) {
      const n = cleanName(s);
      expect(n).not.toMatch(HALB);
      expect(n.length).toBeGreaterThanOrEqual(NAME_MAX - 1);
      // Der Gast darf einen Namen vom Gastgeber nicht noch einmal ändern
      expect(cleanViewName(n)).toBe(n);
      expect(cleanViewName(s)).toBe(n);
    }
  });

  it('W113: ein ä aus a und zwei Punkten zählt im Namen als ein Zeichen', () => {
    const n = 'Bärbel Müllermän';
    expect(n).toHaveLength(NAME_MAX);
    expect(cleanName(n.normalize('NFD'))).toBe(n);
  });

  it('doppelter Name', () => {
    for (const s of umGrenze(13)) {
      const name = cleanName(s);
      const st = newState('h', name);
      const zwei = uniqueName(st, name);
      expect(zwei).not.toMatch(HALB);
      expect(zwei).toMatch(/^x+(😀y?)? 2$/u);
      expect(zwei.length).toBeLessThanOrEqual(NAME_MAX);
    }
  });

  it('Chat in der Lobby, in der Partie und im Verlauf beim Gast', () => {
    const st = newState('h', 'Tina');
    addPlayer(st, 'a', 'Lena');
    const sagt = (text: string): string => {
      expect(act(st, 'a', { type: 'chat', text }, rngF(1))).toBeNull();
      return (st.log.at(-1) as { text: string }).text;
    };
    for (const s of umGrenze(LOBBY_CHAT_MAX)) expect(sagt(s)).not.toMatch(HALB);
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    for (const s of umGrenze(CHAT_MAX)) {
      const text = sagt(s);
      expect(text).not.toMatch(HALB);
      expect(text.length).toBeGreaterThanOrEqual(CHAT_MAX - 1);
      const v = structuredClone(viewFor(st, 'a'));
      (v.log.at(-1) as { text: string }).text = s;
      expect(sanitizeView(v)).toBe(true);
      expect(v.log.at(-1)).toMatchObject({ k: 'chat', text });
    }
  });

  it('ein Chat nur aus halben Zeichen kommt nicht an den Tisch', () => {
    const st = newState('h', 'Tina');
    const n = st.n;
    expect(act(st, 'h', { type: 'chat', text: '\ud83d \ude00' }, rngF(1))).toBeNull();
    expect(st.n).toBe(n);
  });

  it('Name in der Bilanz des Abends', () => {
    for (const name of umGrenze(40)) {
      const ev = asEvening({ since: 1, games: 1, rows: [{ id: 'a', name, g: {} }] });
      expect(ev?.rows[0].name).not.toMatch(HALB);
    }
  });
});

describe('Initiale im Kreis', () => {
  it('ist ein ganzes Zeichen', () => {
    expect(['mia', '😀 Mia', 'äpfel', ''].map(initial)).toEqual(['M', '😀', 'Ä', '']);
  });
});
