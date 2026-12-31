/*
 * Kartennamen für den Vorleser (Plan 2.8 Abschnitt 9.1): Jeder Name kommt aus dem Katalog, Karten aus dem zweiten Deck
 * heißen wie aus dem ersten, fremde verdeckte Karten tragen nie einen Wert.
 */
import { describe, expect, it } from 'vitest';
import type { Card, Rank, Suit } from '../../src/game/types';
import { RANK_NAME, SUIT_NAME, TABLE } from '../../src/content/texts/table';
import { CORNER as CORNER_EN } from '../../src/content/texts/table.en';
import { cardHTML, cardName } from '../../src/ui/cards';
import { parseHTML, qsa } from './helpers';

const SUITS = Object.keys(SUIT_NAME) as Suit[];
const RANKS = Object.keys(RANK_NAME) as Rank[];
const ALL: Card[] = SUITS.flatMap((s) => RANKS.flatMap((r) => [`${s}${r}`, `${s}${r}:2`]));

const card = (html: string) => {
  const els = qsa(parseHTML(html), '.card');
  expect(els).toHaveLength(1);
  return els[0].attrs;
};

describe('Kartennamen', () => {
  it('kommen aus dem Katalog, in alter und neuer Form gleich', () => {
    for (const c of ALL) {
      const r = c.replace(':2', '').slice(1) as Rank;
      const want = `${SUIT_NAME[c[0] as Suit]} ${r}${/\d/.test(r) ? '' : `, ${RANK_NAME[r]}`}`;
      expect(cardName(c)).toBe(want);
      expect(card(cardHTML(c))['aria-label']).toBe(want);
      expect(card(cardHTML(c, { key: `hand:${c}` }))['aria-label']).toBe(want);
    }
  });

  it('nennen den Wert so, wie er in der Ecke steht, und tragen ihn dort nur einmal als Text (WCAG 2.5.3)', () => {
    expect(cardName('D4')).toBe('Karo 4');
    expect(cardName('H10:2')).toBe('Herz 10');
    // Auf Deutsch B und D (User, 31.12.2026), auf Englisch J und Q
    expect(CORNER_EN).toEqual({ B: 'J', D: 'Q' });
    expect(cardName('CB')).toBe('Kreuz B, Bube');
    expect(cardName('HD')).toBe('Herz D, Dame');
    expect(cardName('SA')).toBe('Pik A, Ass');
    for (const [c, t] of [
      ['D4', '4'],
      ['CB', 'B'],
      ['HD:2', 'D'],
      ['SA', 'A'],
    ] as [Card, string][]) {
      // Sichtbarer Text ohne Farbzeichen: nur der Wert oben links, Kopie unten und Bild kommen aus data-t
      const text = cardHTML(c, { key: 'k' })
        .replace(/<[^>]*>/g, ' ')
        .replace(/[♠♥♦♣]/g, ' ')
        .trim();
      expect(text).toBe(t);
      // Kopie unten und Bild tragen denselben Wert
      for (const [, x] of cardHTML(c, { key: 'k' }).matchAll(/data-t="([^"]*)"/g)) expect(x).toBe(t);
    }
  });

  it('zweites Deck heißt wie das erste, nur der Schlüssel bleibt eindeutig', () => {
    const a = card(cardHTML('HA', { key: 'hand:HA', act: 'shh' }));
    const b = card(cardHTML('HA:2', { key: 'hand:HA:2', act: 'shh' }));
    expect(b['aria-label']).toBe(a['aria-label']);
    expect(b['data-r']).toBe('A');
    expect(a['data-fk']).not.toBe(b['data-fk']);
  });

  it('hängt Trumpf und Punkte an offene Karten', () => {
    expect(card(cardHTML('H10', { key: 'k', trump: true }))['aria-label']).toBe(`Herz 10${TABLE.trump}`);
    expect(card(cardHTML('SD', { key: 'k', value: 12 }))['aria-label']).toBe('Pik D, Dame, 12 Punkte');
    expect(card(cardHTML('CA', { key: 'k', value: 1 }))['aria-label']).toBe('Kreuz A, Ass, 1 Punkt');
  });

  it('fremde verdeckte Karten tragen nie einen Wert', () => {
    // Auch wenn ein Modell aus Versehen Punkte mitgibt, steht am Rücken nichts davon
    const plain = card(cardHTML(null, { key: 'cb:p2:3', value: 7 }));
    expect(plain['aria-hidden']).toBe('true');
    expect(plain['aria-label']).toBeUndefined();
    expect(plain['data-r']).toBeUndefined();
    const named = card(cardHTML(null, { key: 'cb:p2:3', value: 7, backName: 'Lenas 3. Karte, verdeckt' }));
    expect(named['aria-label']).toBe('Lenas 3. Karte, verdeckt');
    expect(named.role).toBe('img');
    const words = [...Object.values(SUIT_NAME), ...Object.values(RANK_NAME), 'Punkt'];
    for (const w of words) expect(named['aria-label']).not.toContain(w);
    // Ungültige Werte werden zum Rücken
    expect(card(cardHTML('HX' as Card, { key: 'k' })).class).toContain('back');
  });

  it('antippbarer Rücken heißt wenigstens verdeckte Karte', () => {
    const a = card(cardHTML(null, { key: 'down:0', act: 'shd', i: 0 }));
    expect(a['aria-label']).toBe(TABLE.back);
    expect(a.role).toBe('button');
  });
});

describe('Farbe am Element (Englisch am Tisch)', () => {
  it('jede Karte trägt data-s, in alter und neuer Form, die Vinyl-Masken lesen nur das', async () => {
    const { suitOf } = await import('../../src/game/cards');
    for (const c of ALL) {
      expect(card(cardHTML(c))['data-s']).toBe(suitOf(c));
      expect(card(cardHTML(c, { key: '' }))['data-s']).toBe(suitOf(c));
    }
    // Gegenprobe: Rückseiten verraten keine Farbe
    expect(card(cardHTML(null, { key: '' }))).not.toHaveProperty('data-s');
    // Die Weiche darf nie am Vorlesetext hängen, der ist je Sprache anders
    const fs = await import('node:fs');
    const css = fs.readFileSync(new URL('../../src/styles/table/cards-vinyl.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/aria-label\^=/);
  });
});
