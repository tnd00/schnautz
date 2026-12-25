/* Namensfilter und Kurzsprüche für offene Tische (2.16) */
import { describe, expect, it } from 'vitest';
import { BOT_NAMES } from '../../src/content/names';
import { PHRASES, phraseOf, QUICK } from '../../src/content/texts/quick';
import { PHRASES as PHRASES_EN } from '../../src/content/texts/quick.en';
import { cosmIds } from '../../src/game/cosmetics';
import { chatOk, nameOk, nameWords, normalizeName } from '../../src/game/names-filter';
import blocked from '../../src/content/blocked-names.json' with { type: 'json' };
import beispiele from '../fixtures/namen-beispiele.json' with { type: 'json' };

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

  it('lässt im Chat harmlose Wörter durch, in denen ein Stamm steckt, als Namen nicht (W88)', () => {
    const fine = ['Schinken', 'Schinkenbrot', 'Anführer', 'Lokführern', 'Zugführer', 'Tabellenführer', 'Führerschein'];
    fine.push('Geschäftsführer', 'Verführer', 'Entführer', 'Reiseführer', 'Spielführerin', 'konkreten', 'indiskreten');
    fine.push('Ladebildschirm', 'etwat', 'Smartwatch', 'Physiotherapist', 'Schlamperei', 'verschlampen');
    for (const w of fine) {
      expect(chatOk(`Na, ${w}?`), w).toBe(true);
      // Namen prüft die Datenbank genauso (public.name_ok), dort gibt es keine Ausnahmen
      expect(nameOk(w), w).toBe(false);
    }
  });

  it('ein gesperrtes Wort bleibt im Chat gesperrt, auch neben und in einem erlaubten', () => {
    const bad = ['Führer', 'mein Führer', 'meinführer', 'Kreten', 'debil', 'twat', 'rapist', 'chink', 'Schlampe'];
    bad.push('Schinken, du Hurensohn', 'Hurensohn Schinken', 'Schinkenhurensohn', 'Huren-Schinken-Fotze');
    bad.push(
      'Hurenschinkensohn',
      'Anführer Hitler',
      'der Führer hat keinen Führerschein',
      'Nazianführer',
      'F i c k e r',
    );
    expect(bad.filter((t) => chatOk(t))).toEqual([]);
  });

  it('trifft alle Beispiele, an denen sich auch der Server prüft, als Name und im Chat', () => {
    expect(beispiele.gesperrt.filter((t) => nameOk(t) || chatOk(t))).toEqual([]);
    expect(beispiele.erlaubt.filter((t) => !nameOk(t) || !chatOk(t))).toEqual([]);
    expect(beispiele.unsichtbar.filter((t) => nameOk(t) || chatOk(t))).toEqual([]);
  });

  it('jeder Eintrag steht einmal und in Normalform in der Liste und sperrt sich selbst', () => {
    const all = [...blocked.stems, ...blocked.words];
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((x) => nameWords(x).join(' ') !== x)).toEqual([]);
    expect([...all, ...blocked.raw].filter((x) => nameOk(x))).toEqual([]);
  });

  it('das tschechische „hůře“ geht im Chat durch, auch zerlegt, „Hure“ daneben nicht', () => {
    for (const t of ['hraješ hůře než já', 'HŮŘE!', 'hůře'.normalize('NFD')]) expect(chatOk(t), t).toBe(true);
    for (const t of ['Hure', 'hůře, du Hure', 'hure']) expect(chatOk(t), t).toBe(false);
    // „kyš“ (husch) und „špic“ (Spitz) treffen englische Wörter der Liste, ohne Akzent bleiben sie gesperrt
    for (const t of ['kyš, jdi pryč', 'máme doma špice']) expect(chatOk(t), t).toBe(true);
    for (const t of ['kys', 'spic', 'raper']) expect(chatOk(t), t).toBe(false);
    // Den Namen prüft der Server genauso, dort gibt es keine Ausnahmen
    expect(nameOk('hůře')).toBe(false);
  });

  it('eine Zahl am Wort hebelt ganze Wörter nicht aus, auch nicht die, die als Buchstabe zählt', () => {
    const an = (w: string) => ['1', '7', '14', '18', '88', '1488'].flatMap((z) => [w + z, z + w]);
    expect(blocked.words.flatMap(an).filter((x) => nameOk(x) || chatOk(x))).toEqual([]);
    for (const n of ['Anna1', 'Tom47', '4Real', 'Nazim1', 'Ignazio7', 'Max2004']) expect(nameOk(n), n).toBe(true);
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
