/*
 * Schnautz-Ergebnisblatt (szSheet) am Rundenende: Wer geklopft und nichts verloren hat, behält auch in der Kurzform
 * seine Leben. Ohne DOM.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { finishRound } from '../../src/game/schnautz';
import { addPlayer, newState } from '../../src/game/state';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { szSheet } from '../../src/ui/render/schnautz';
import { rngF } from './helpers';

const strip = (s: string): string => s.replace(/<[^>]+>/g, '');

afterEach(() => {
  App.me = '';
});

describe('Schnautz-Blatt: Klopfer in der Kurzform', () => {
  it('ohne Verlust und ohne beste Hand stehen hinter „geklopft“ die Leben', () => {
    const rng = rngF(3);
    const st = newState('h', 'H');
    addPlayer(st, 'a', 'Anna');
    addPlayer(st, 'b', 'Bert');
    act(st, 'h', { type: 'game', game: 'schnautz' }, rng);
    act(st, 'h', { type: 'start' }, rng);
    expect(act(st, st.players[st.dealer].id, { type: 'keep' })).toBeNull();
    st.middle = ['S7', 'H8', 'D9'];
    st.phase = 'play';
    st.players.forEach((p) => (p.lives = 3));
    // h hat die beste Hand, a klopft mit der mittleren, b verliert
    st.hands = { h: ['HA', 'HK', 'HD'], a: ['SA', 'D10', 'C8'], b: ['H7', 'D8', 'C9'] };
    st.knocker = 'a';
    finishRound(st, 'knock', 'a');
    App.me = 'h';
    const a = szSheet(viewFor(st, 'h'))!.rows.find((r) => r.id === 'a')!;
    expect(strip(a.core)).toContain('hat geklopft');
    expect(a.short).toContain('class="coaster"');
    expect(strip(a.short ?? '')).toBe('geklopft · 3');
  });
});
