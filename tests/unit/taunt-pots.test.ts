/*
 * Spruchtöpfe laden nach (src/content/taunt-pots.ts): Vorher fällt ein Spruch aus und der Zugriff stößt das Laden an,
 * nach dem Vorladen (ui/lazy.ts im Leerlauf) ist jeder Topf synchron da, für Meldungen wie für den Chat der KI.
 */
import { describe, expect, it } from 'vitest';
import { botLines } from '../../src/bots/lines';
import { TAUNTS, loadTaunts } from '../../src/content/taunt-pots';
import { TAUNT_BOT, TAUNT_SCREEN } from '../../src/content/taunts';
import { addPlayer, newState } from '../../src/game/state';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { shSheet } from '../../src/ui/render/shithead';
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

  it('Shithead: Am Ergebnis steht kein Spruch, nach dem die Partie noch läuft', async () => {
    await loadTaunts();
    const st = newState('h', 'Mia');
    addPlayer(st, 'a', 'Anna');
    addPlayer(st, 'b', 'Ben');
    Object.assign(st, { game: 'shithead', phase: 'over', winner: 'h' });
    st.result = { reason: 'shithead', ranking: ['h', 'b'], shithead: 'a', names: {} };
    App.me = 'h';
    for (let games = 1; games < 60; games++) {
      st.games = games;
      expect(TAUNT_SCREEN.shWinEnd).toContain(shSheet(viewFor(st, 'h'))!.taunt!.text.replace('\u00A0', ' '));
    }
  });

  it('Töpfe, die andere vorher eintragen (Kino von Schnautz), bleiben beim Laden stehen', async () => {
    TAUNTS.screen.kinoProbe = ['x'];
    await loadTaunts();
    expect(TAUNTS.screen.kinoProbe).toEqual(['x']);
  });
});
