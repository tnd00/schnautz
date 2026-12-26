/*
 * Was mich selbst betrifft, hört der Vorleser genau einmal: Übernahme als Gastgeber und eigenes Passen durch die KI
 * standen am Tisch nur auf dem Bildschirm, die eigene Nachricht in der Lobby las er dagegen vor. Dazu der Fokus im
 * Reaktionsfenster, wenn die Knöpfe nach mehreren Reaktionen gesperrt sind.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const panelFor = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), panelFor }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn(), sfxCalm: vi.fn() }));
vi.mock('../../src/ui/screens', async (orig) => ({ ...(await orig<object>()), updateTitle: vi.fn() }));

import { SEAT } from '../../src/content/texts/seat';
import { act } from '../../src/game/actions';
import { addLog, addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { meldungOf } from '../../src/native/tisch/meldung';
import { resetSay } from '../../src/ui/a11y/say';
import { App } from '../../src/ui/app';
import { chatBubble } from '../../src/ui/bubble';
import { effects } from '../../src/ui/effects';
import { onCue } from '../../src/ui/feedback';
import { renderEmotes } from '../../src/ui/render/emotes';
import { rngF } from './helpers';

let st: State;
/** Alles, was in #sr-say stand, der Reihe nach */
let gesagt: string[];
/** Fenster, die renderEmotes zeichnet */
let boxes: unknown[];
let active: unknown;

function ansicht(): void {
  const prev = App.view!;
  const v = viewFor(st, 'h');
  App.view = v;
  effects(prev, v);
  App.seenN = v.log.at(-1)!.n;
  vi.advanceTimersByTime(1000);
}

beforeEach(() => {
  vi.useFakeTimers();
  gesagt = [];
  boxes = [];
  active = null;
  const sr = { set textContent(t: string) { if (t) gesagt.push(t); } }; // prettier-ignore
  vi.stubGlobal('document', {
    hidden: false,
    body: { classList: { contains: () => false } },
    getElementById: (id: string) => (id === 'sr-say' ? sr : null),
    querySelector: () => null,
    querySelectorAll: (s: string) => (s.startsWith('#emotes') ? boxes : []),
    get activeElement() {
      return active;
    },
  });
  st = newState('h', 'Mia');
  addPlayer(st, 'a', 'Ben');
  for (const a of [{ type: 'game', game: 'durak' }, { type: 'start' }] as const)
    expect(act(st, 'h', a, rngF(1))).toBeNull();
  const v = viewFor(st, 'h');
  const n = v.log.at(-1)!.n;
  Object.assign(App, { me: 'h', role: 'host', view: v, seenN: n, fxQuietUntil: 0 });
  resetSay(n);
});
afterEach(() => {
  Object.assign(App, { me: '', role: null, view: null, seenN: 0, emoBlock: false });
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Eigenes am Tisch', () => {
  it('hat die KI nach Ablauf der Uhr nur für mich gepasst, sagt es der Vorleser einmal', () => {
    addLog(st, { k: 'timeout', p: 'h' });
    addLog(st, { k: 'dkpass', p: 'h' });
    ansicht();
    expect(gesagt).toEqual([SEAT.timeoutPassSelf]);
  });

  it('die App erfährt, ob es um meine Uhr geht, auch wenn die Meldung klein kommt', () => {
    const da: unknown[] = [];
    const weg = onCue((c, m) => {
      const { art, stufe, ich } = meldungOf(c, m);
      da.push([art, stufe, ich]);
    });
    addLog(st, { k: 'timeout', p: 'h' });
    addLog(st, { k: 'dkpass', p: 'h' });
    ansicht();
    addLog(st, { k: 'timeout', p: 'h' });
    ansicht();
    addLog(st, { k: 'timeout', p: 'a' });
    ansicht();
    // Beim dritten Mal heißt die Meldung „weg“ (countTimeout)
    addLog(st, { k: 'away', p: 'h' });
    ansicht();
    addLog(st, { k: 'away', p: 'a' });
    ansicht();
    weg();
    expect(da).toEqual([
      ['timeout', 'klein', true],
      ['timeout', 'gross', true],
      ['timeout', 'klein', undefined],
      ['away', 'gross', true],
      ['away', 'klein', undefined],
    ]);
  });

  it('übernehme ich mitten in der Partie den Tisch, sagt es der Vorleser einmal, bei anderen nicht', () => {
    addLog(st, { k: 'host', p: 'a', from: 'h', why: 'hand' });
    ansicht();
    expect(gesagt).toEqual([]);
    addLog(st, { k: 'host', p: 'h', from: 'a', why: 'hand' });
    ansicht();
    expect(gesagt).toEqual([SEAT.hostSelf]);
  });
});

describe('Nachrichten in der Lobby', () => {
  it('die eigene liest der Vorleser nicht vor, die der anderen schon', () => {
    const seat = { getClientRects: () => [1], classList: { contains: () => false } };
    // Nur die Ansage zählt: Beim Setzen der Blase ist der Platz weg
    for (const pid of ['h', 'a']) {
      panelFor.mockReturnValueOnce(seat).mockReturnValue(null);
      chatBubble(pid, 'Na warte');
      vi.advanceTimersByTime(1000);
    }
    expect(gesagt).toEqual(['Ben schreibt, Na warte.']);
  });
});

describe('Reaktionsfenster', () => {
  it('sind die Knöpfe gesperrt, bleibt der Fokus im Fenster und geht auf den Reiter', () => {
    class El {
      dataset: Record<string, string> = { act: 'emote', e: '😂' };
    }
    vi.stubGlobal('HTMLElement', El);
    vi.stubGlobal('MutationObserver', class { observe(): void {} }); // prettier-ignore
    vi.stubGlobal('CSS', { escape: (s: string) => s });
    active = new El();
    const fokus: string[] = [];
    const box = {
      id: 'emotes',
      dataset: {} as Record<string, string>,
      innerHTML: '',
      classList: { toggle: () => false },
      contains: () => true,
      querySelector(sel: string): { focus: () => number } | null {
        if (!sel.includes('data-act="emote"')) return { focus: () => fokus.push('Reiter') };
        const zu = / data-act="emote" data-e="😂"[^>]* disabled>/.test(this.innerHTML);
        if (zu && sel.endsWith(':enabled')) return null;
        // Ein gesperrter Knopf nimmt im Browser keinen Fokus an
        return { focus: () => fokus.push(zu ? 'nirgends' : 'Knopf') };
      },
    };
    boxes = [box];
    renderEmotes();
    App.emoBlock = true;
    renderEmotes();
    expect(fokus).toEqual(['Knopf', 'Reiter']);
  });
});
