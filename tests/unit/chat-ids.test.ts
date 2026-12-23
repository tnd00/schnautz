/*
 * Englisch am Tisch: Kurzsprüche reisen mit ihrem Namen (`ph`), KI-Sprüche mit Kennung (`line`). Jedes Gerät zeigt
 * sie in der Sprache seines Baus (chatText), der mitgeschickte Text gilt nur als Rückfall.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { cosmFix, cosmOf } from '../../src/game/cosmetics';
import { setOpenGuard } from '../../src/game/open-guard';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, State } from '../../src/game/types';
import { registerGuard } from '../../src/open/guard';
import { chatText } from '../../src/content/chat-text';
import { loadTaunts } from '../../src/content/taunt-pots';
import botlines from '../../src/content/botlines.json' with { type: 'json' };
import { sanitizeView } from '../../src/net/sanitize-view';
import { viewFor } from '../../src/game/view';
import { PHRASES } from '../../src/content/texts/quick';
import { LOBBY_CHAT_MAX } from '../../src/game/constants';

afterEach(() => setOpenGuard(null));

const lastChat = (st: State) => st.log.filter((e): e is Extract<LogEntry, { k: 'chat' }> => e.k === 'chat').at(-1);

function openTable(): State {
  registerGuard();
  const st = newState('h', 'Tahna');
  addPlayer(st, 'g', 'Lena');
  st.rules.open = true;
  return st;
}

describe('Kurzsprüche mit Namen', () => {
  it('gehen am offenen Tisch in jeder Sprache durch, wenn der Platz die Phrase hat', () => {
    const st = openTable();
    expect(act(st, 'g', { type: 'chat', text: 'Rematch?', phrase: 'revanche' })).toBeNull();
    // Den Text schreibt der Gastgeber selbst (Befund B1), der des Gastes fällt weg
    expect(lastChat(st)).toMatchObject({ text: PHRASES.revanche, ph: 'revanche' });
    // Katalog-Phrase ohne eigene Liste: abgelehnt, mit Liste erlaubt
    expect(act(st, 'g', { type: 'chat', text: 'No mercy!', phrase: 'keinegnade' })).toMatchObject({ e: 'open.chat' });
    cosmFix(Object.assign(st.players[1], { cosm: cosmOf({ phrase: ['phrase.keinegnade'] }, false) }));
    expect(act(st, 'g', { type: 'chat', text: 'No mercy!', phrase: 'keinegnade' })).toBeNull();
  });

  it('ein unbekannter Name zählt nicht, dann gilt der Text wie bisher', () => {
    const st = openTable();
    expect(act(st, 'g', { type: 'chat', text: 'du Depp', phrase: 'gibtsnicht' })).toMatchObject({ e: 'open.chat' });
    expect(act(st, 'g', { type: 'chat', text: 'Revanche?', phrase: '__proto__' })).toBeNull();
    expect(lastChat(st)).not.toHaveProperty('ph');
  });

  it('zeigt den Text dieses Baus, sobald die Phrasen geladen sind', async () => {
    const e = { text: 'Rematch?', ph: 'revanche' };
    chatText(e);
    const { PHRASES } = await import('../../src/content/texts/quick');
    expect(chatText(e)).toBe(PHRASES.revanche);
    expect(chatText({ text: 'Hallo', ph: 'gibtsnicht' })).toBe('Hallo');
  });
});

describe('Befunde web-sicherheit B1 und B2', () => {
  it('freier Text unter dem Namen einer Phrase kommt am offenen Tisch nie in den Verlauf', () => {
    const st = openTable();
    expect(act(st, 'g', { type: 'chat', text: 'ruf mich an 0176 1234', phrase: 'hallo' })).toBeNull();
    const e = lastChat(st)!;
    expect(e.ph).toBe('hallo');
    expect(e.text).toBe(PHRASES.hallo);
    // Gegenprobe: derselbe Text ohne Phrase lehnt der offene Tisch ab
    expect(act(st, 'g', { type: 'chat', text: 'ruf mich an 0176 1234' })).toMatchObject({ e: 'open.chat' });
  });

  it('in der Lobby ohne Wächter geht ein Phrasenname nicht am Wortfilter vorbei', () => {
    const st = newState('h', 'Tahna');
    addPlayer(st, 'g', 'Lena');
    expect(act(st, 'g', { type: 'chat', text: 'Arschloch', phrase: 'hallo' })).toMatchObject({ e: 'chat.word' });
    // Gegenprobe: ein sauberer Text mit Phrase geht durch
    expect(act(st, 'g', { type: 'chat', text: 'Hallo!', phrase: 'hallo' })).toBeNull();
    expect(lastChat(st)?.text.length).toBeLessThanOrEqual(LOBBY_CHAT_MAX);
  });

  it('am privaten Tisch trägt nur eine eigene Phrase ihren Namen (B2)', () => {
    const st = newState('h', 'Tahna');
    addPlayer(st, 'g', 'Lena');
    st.phase = 'play';
    expect(act(st, 'g', { type: 'chat', text: 'No mercy!', phrase: 'keinegnade' })).toBeNull();
    expect(lastChat(st)).not.toHaveProperty('ph');
    cosmFix(Object.assign(st.players[1], { cosm: cosmOf({ phrase: ['phrase.keinegnade'] }, false) }));
    expect(act(st, 'g', { type: 'chat', text: 'No mercy!', phrase: 'keinegnade' })).toBeNull();
    expect(lastChat(st)).toMatchObject({ ph: 'keinegnade' });
  });
});

describe('KI-Sprüche mit Kennung', () => {
  it('nur KIs tragen eine Kennung, Menschen nie', () => {
    const st = newState('h', 'Tahna');
    addPlayer(st, 'g', 'Lena');
    st.players[1].bot = true;
    act(st, 'g', { type: 'chat', text: 'Hi folks', bot: true, line: 'greet.0' });
    expect(lastChat(st)).toMatchObject({ line: 'greet.0', bot: true });
    act(st, 'h', { type: 'chat', text: 'Hallo', line: 'greet.0' });
    expect(lastChat(st)).not.toHaveProperty('line');
    act(st, 'g', { type: 'chat', text: 'x', bot: true, line: 'greet.0; alert(1)' });
    expect(lastChat(st)).not.toHaveProperty('line');
  });

  it('chatText nimmt den Spruch dieses Baus, ohne Topf den mitgeschickten Text', async () => {
    expect(chatText({ text: 'Hi folks', line: 'greet.0' })).toBe('Hi folks');
    await loadTaunts();
    expect(chatText({ text: 'Hi folks', line: 'greet.0' })).toBe(botlines.lines.greet[0]);
    expect(chatText({ text: 'Hi folks', line: 'gibtsnicht.0' })).toBe('Hi folks');
    expect(chatText({ text: 'Hi folks', line: 'greet.999' })).toBe('Hi folks');
  });

  it('der Gast verwirft krumme Kennungen, der Text bleibt', () => {
    const st = newState('h', 'Tahna');
    addPlayer(st, 'g', 'Lena');
    act(st, 'h', { type: 'chat', text: 'Hallo' });
    const v = viewFor(st, 'g');
    Object.assign(v.log.at(-1)!, { ph: 'Böse!', line: '../x' });
    expect(sanitizeView(v)).toBe(true);
    expect(v.log.at(-1)).toMatchObject({ k: 'chat', text: 'Hallo' });
    expect(v.log.at(-1)).not.toHaveProperty('ph');
    expect(v.log.at(-1)).not.toHaveProperty('line');
  });
});
