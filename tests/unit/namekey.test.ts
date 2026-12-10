import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { isBanned } from '../../src/game/seats';
import { addPlayer, nameKey, newState } from '../../src/game/state';

describe('W47: Namen mit ähnlichen Zeichen', () => {
  it('fasst Doppelgänger zusammen, echte Unterschiede bleiben', () => {
    expect(nameKey('Аnna')).toBe(nameKey('Anna')); // kyrillisches А
    expect(nameKey('An​na')).toBe(nameKey('Anna'));
    expect(nameKey('Ａｎｎａ')).toBe(nameKey('Anna')); // Vollbreite über NFKC
    expect(nameKey('TIM')).toBe(nameKey('Tim'));
    expect(nameKey('Elia')).not.toBe(nameKey('Ella'));
    expect(nameKey('Kai')).not.toBe(nameKey('Kal'));
    expect(nameKey('Anna 2')).not.toBe(nameKey('Anna'));
    expect(nameKey('李')).not.toBe(nameKey('王'));
    expect(nameKey('👨‍👩‍👧')).toBe(nameKey('👨👩👧'));
  });

  it('gibt dem Doppelgänger eine Zahl', () => {
    const st = newState('h', 'Anna');
    expect(addPlayer(st, 'g1', 'Аnna')).toBeNull();
    expect(addPlayer(st, 'g2', 'An​na')).toBeNull();
    const names = st.players.map((p) => p.name);
    expect(names.slice(1)).toEqual(['Аnna 2', 'An​na 3']);
  });

  it('hält nach dem Rauswurf auch den Doppelgänger draußen', () => {
    const st = newState('h', 'Host');
    addPlayer(st, 'g', 'Anna');
    expect(act(st, 'h', { type: 'kick', id: 'g' })).toBeNull();
    expect(isBanned(st, 'neu', 'Аnna')).toBe(true);
    expect(isBanned(st, 'neu', 'Anna​')).toBe(true);
    expect(isBanned(st, 'neu', 'Berta')).toBe(false);
  });
});
