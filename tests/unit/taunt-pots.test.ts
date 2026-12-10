/*
 * Spruchtöpfe laden nach (src/content/taunt-pots.ts): Vorher fällt ein Spruch aus und der Zugriff stößt das Laden an,
 * nach dem Vorladen (ui/lazy.ts im Leerlauf) ist jeder Topf synchron da, für Meldungen wie für den Chat der KI.
 */
import { describe, expect, it } from 'vitest';
import { botLines } from '../../src/bots/lines';
import { TAUNTS, loadTaunts } from '../../src/content/taunt-pots';
import { TAUNT_BOT, TAUNT_SCREEN } from '../../src/content/taunts';
import { taunt } from '../../src/ui/taunts';

describe('Spruchtöpfe nachgeladen', () => {
  it('vorher leer und ohne Fehler, der erste Spruch stößt das Laden an, danach ist alles synchron da', async () => {
    expect(TAUNTS.screen).toEqual({});
    const cat = Object.keys(TAUNT_SCREEN)[0];
    expect(taunt(cat, { name: 'Tom' })).toBe('');
    await loadTaunts();
    for (const k of Object.keys(TAUNT_SCREEN)) expect(taunt(k, { name: 'Tom', n: 2, what: 'Durak' }), k).not.toBe('');
    for (const k of Object.keys(TAUNT_BOT)) expect(botLines(k), k).toEqual(TAUNT_BOT[k as keyof typeof TAUNT_BOT]);
  });

  it('Töpfe, die andere vorher eintragen (Kino von Schnautz), bleiben beim Laden stehen', async () => {
    TAUNTS.screen.kinoProbe = ['x'];
    await loadTaunts();
    expect(TAUNTS.screen.kinoProbe).toEqual(['x']);
  });
});
