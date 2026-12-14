/*
 * W14 (web-wuensche.md): Ein offener Tisch, der von einer Spiel-Seite der App kam (`rules.fixed`), bleibt bei seinem
 * Spiel. Die Party (ohne `fixed`) und private Tische wechseln frei.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { setOpenGuard } from '../../src/game/open-guard';
import { newState, sanitizeRules } from '../../src/game/state';
import { rejectText } from '../../src/content/texts';
import { codeOf } from './helpers';

const guard = { chat: () => true, phrase: () => undefined, names: () => true, hello: () => null };

afterEach(() => setOpenGuard(null));

function table(fixed: boolean, open = true) {
  const st = newState('h', 'Host');
  setOpenGuard(guard);
  expect(act(st, 'h', { type: 'game', game: 'durak' })).toBeNull();
  expect(act(st, 'h', { type: 'rules', rules: { open, fixed } })).toBeNull();
  return st;
}

describe('Offener Tisch bleibt beim Spiel (W14)', () => {
  it('lehnt den Wechsel mit open.game ab und nennt das Spiel', () => {
    const st = table(true);
    const e = act(st, 'h', { type: 'game', game: 'cabo' });
    expect(codeOf(e)).toBe('open.game');
    expect(st.game).toBe('durak');
    expect(rejectText(e!, { me: 'h', name: () => 'Host' })).toBe('Dieser offene Tisch bleibt bei Durak.');
  });

  it('dasselbe Spiel noch einmal zu wählen geht', () => {
    expect(act(table(true), 'h', { type: 'game', game: 'durak' })).toBeNull();
  });

  it('W66: auch die Party bleibt offen bei ihrem Spiel, abstimmen geht dann nicht', () => {
    const st = table(false);
    expect(codeOf(act(st, 'h', { type: 'game', game: 'cabo' }))).toBe('open.game');
    expect(st.game).toBe('durak');
    expect(codeOf(act(st, 'h', { type: 'vote', game: 'cabo' }))).toBe('vote.fixed');
  });

  it('privat geschaltet wechselt auch ein Tisch von der Spiel-Seite frei', () => {
    const st = table(true, false);
    expect(act(st, 'h', { type: 'game', game: 'cabo' })).toBeNull();
  });

  it('fixed kommt nur, wenn es im Payload steht', () => {
    expect(sanitizeRules({ fixed: 1 }).fixed).toBe(true);
    expect(sanitizeRules({ lives: 3 }, sanitizeRules({ fixed: true })).fixed).toBe(true);
    expect(sanitizeRules({}).fixed).toBeFalsy();
  });
});
