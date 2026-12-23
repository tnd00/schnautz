/* Namensfilter und Kurzsprüche für offene Tische (2.16) */
import { describe, expect, it } from 'vitest';
import { BOT_NAMES } from '../../src/content/names';
import { PHRASES, phraseOf, QUICK } from '../../src/content/texts/quick';
import { PHRASES as PHRASES_EN } from '../../src/content/texts/quick.en';
import { cosmIds } from '../../src/game/cosmetics';
import { nameOk, normalizeName } from '../../src/game/names-filter';

describe('nameOk', () => {
  it('sperrt Schimpfwörter auch verkleidet', () => {
    for (const n of ['Hurensohn', 'H u r e n s o h n', 'Hur3ns0hn', 'WICHSER']) expect(nameOk(n), n).toBe(false);
  });

  it('sperrt auch mit seltenen Akzenten und einzelnen Buchstaben', () => {
    for (const n of ['Hïtler', 'Nazî', 'Fôtze', 'Nıgger', 'f i c k e r', 'H3ilhitler'])
      expect(nameOk(n), n).toBe(false);
  });

  it('sperrt nicht über Wortgrenzen hinweg', () => {
    for (const n of ['Anna Zimmer', 'Jens Pastor', 'Hans Pasta', 'Steffi Ck']) expect(nameOk(n), n).toBe(true);
  });

  it('lässt normale Namen durch', () => {
    for (const n of ['Hassan', 'Tahna', 'Schnautz-König', 'Spielerin Nr 1 äöü']) expect(nameOk(n), n).toBe(true);
  });

  it('lässt häufige Vornamen aus Deutschland und Tschechien durch', () => {
    const names = ['Tahna', 'Anna', 'Hassan', 'Thure', 'Pavel', 'Tomáš', 'Kateřina', 'Jiří', 'Lukáš', 'Zuzana'];
    names.push('Ondřej', 'Natalie', 'Nadja', 'Patrick', 'Mustafa', 'Nasrin', 'Christian', 'Theresa', 'Nastassja');
    names.push('Maximilian', 'Václav', 'Bohumil', 'Charlotte', 'Cassandra', 'Dickens', 'Transporter', 'Shithead-König');
    expect(names.filter((n) => !nameOk(n))).toEqual([]);
  });

  it('lässt alle KI-Namen durch', () => {
    for (const n of BOT_NAMES) expect(nameOk(n), n).toBe(true);
  });

  it('nimmt zusätzliche Stämme', () => {
    expect(nameOk('Xyzzy', ['xyz'])).toBe(false);
  });

  it('Normalform', () => {
    expect(normalizeName('Schnautz-König ß 4$')).toBe('schnautzkonigssas');
    expect(normalizeName('Řeží Ůý')).toBe('reziuy');
  });
});

describe('Phrasen (W63)', () => {
  it('Texte zu jeder Kennung im Katalog, in seiner Reihenfolge, die alten Kurzsprüche unverändert', () => {
    expect(Object.keys(PHRASES).map((n) => `phrase.${n}`)).toEqual(cosmIds('phrase'));
    expect(QUICK).toEqual([
      'Hallo zusammen!',
      'Gut gespielt!',
      'Glück gehabt.',
      'Na warte…',
      'Das war knapp!',
      'Autsch.',
      'Respekt.',
      'Hä?',
      'Schneller bitte 😴',
      'Ich hab nichts gesehen.',
      'Revanche?',
      'Tschüss!',
    ]);
    expect(new Set(Object.values(PHRASES)).size).toBe(36);
    // Privat und ohne Wächter prüft der Gastgeber auch Kurzsprüche mit dem Filter (W88)
    for (const t of [...Object.values(PHRASES), ...Object.values(PHRASES_EN)]) expect(nameOk(t), t).toBe(true);
    for (const t of Object.values(PHRASES)) expect(phraseOf(t)).toBeDefined();
  });
});

describe('QUICK', () => {
  it('kurz, sauber und verschieden', () => {
    expect(QUICK).toHaveLength(12);
    for (const q of QUICK) {
      expect([...q].length, q).toBeLessThanOrEqual(28);
      expect(nameOk(q), q).toBe(true);
    }
    expect(new Set(QUICK).size).toBe(QUICK.length);
  });
});
