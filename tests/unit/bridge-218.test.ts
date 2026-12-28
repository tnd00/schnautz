/*
 * Brücke 2.18 (web-wuensche.md W26 bis W30): Schütteln aus der App, Chat, Abstimmen und Emotes in der Lobby, die
 * Ereignisse host und emote aus dem Verlauf und die aktiven Sonderregeln im Lobby-Block. Die JSON-Beispiele dazu liegen
 * in tests/fixtures/bridge und werden hier gegen das geprüft, was die Brücke wirklich schickt.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hostCommit = vi.hoisted(() => vi.fn());
const scr = vi.hoisted(() => ({ now: 'lobby' }));
const els = vi.hoisted(() => new Map<string, { value: string }>());

vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8) }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $: (sel: string) => {
    if (!els.has(sel)) els.set(sel, { value: '' });
    return els.get(sel);
  },
}));

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}

const DIR = new URL('../fixtures/bridge/', import.meta.url);
const load = (f: string): Record<string, unknown> => JSON.parse(readFileSync(new URL(f, DIR), 'utf8'));
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

type Bridge = typeof import('../../src/native/bridge');
type State = import('../../src/game/types').State;
let br: Bridge;
let posted: Record<string, unknown>[];
const errors = () => posted.filter((m) => m.e === 'error');
const events = (e: string) => posted.filter((m) => m.e === e);

beforeEach(async () => {
  els.clear();
  hostCommit.mockReset();
  scr.now = 'lobby';
  posted = [];
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  br = await import('../../src/native/bridge');
  // Die Titel der Sonderregeln kommen aus dem Stück der Lobby
  await (await import('../../src/ui/game-ui')).loadGame('lobby');
  vi.stubGlobal('document', { querySelectorAll: () => [] });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  br.initBridge();
  await flush();
  posted = [];
});

afterEach(async () => {
  const { App } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  const { CB_CLOCK } = await import('../../src/game/cabo');
  (await import('../../src/ui/blocked')).setMuted(() => false);
  CB_CLOCK.now = null;
  App.role = null;
  App.view = null;
  H.st = null;
  H.live = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Lobby wie im Beispiel nachricht-state-lobby.json aus Sicht des Gastgebers, hostCommit zeigt die Ansicht wie applyView */
async function table(): Promise<State> {
  const { App, watch } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  const { newState, mkPlayer } = await import('../../src/game/state');
  const { viewFor } = await import('../../src/game/view');
  const seats = (
    load('nachricht-state-lobby.json').state as { lobby: { seats: { id: string; name: string; bot: boolean }[] } }
  ).lobby.seats;
  const st = newState('h', 'Tina');
  st.game = 'shithead';
  Object.assign(st.rules, { fill: true, seats: 4 });
  st.players = seats.map((s) => mkPlayer(s.id, s.name, st.rules.lives, s.bot));
  // Gerätekennungen der Menschen wie in den Beispielen (W34: `dev` an Chat und Emotes)
  Object.assign(st.players[0], { dh: '12'.repeat(8) });
  Object.assign(st.players[1], { dh: 'ab'.repeat(8) });
  App.role = 'host';
  App.me = 'h';
  H.st = st;
  H.live = true;
  hostCommit.mockImplementation(() => {
    App.view = viewFor(st, 'h');
    watch.fn?.();
  });
  hostCommit();
  await flush();
  posted = [];
  return st;
}

/** Zug eines anderen Platzes direkt beim Gastgeber, danach die neue Ansicht */
async function other(st: State, pid: string, a: import('../../src/game/types').Action): Promise<void> {
  const { act } = await import('../../src/game/actions');
  expect(act(st, pid, a)).toBeNull();
  hostCommit();
  await flush();
}

describe('Befehle 2.18', () => {
  it('jedes Beispiel kommt unverändert durch asCommand', () => {
    for (const f of [
      'befehl-shake-start.json',
      'befehl-shake-end.json',
      'befehl-chat.json',
      'befehl-vote.json',
      'befehl-vote-zurueck.json',
      'befehl-emote.json',
      'befehl-emote-wurf.json',
      'befehl-act-host.json',
    ])
      expect(br.asCommand(load(f)), f).toEqual(load(f));
  });

  it('lässt kaputte Befehle liegen', () => {
    expect(br.asCommand({ t: 'shake' })).toBeNull();
    expect(br.asCommand({ t: 'shake', phase: 'wackeln' })).toBeNull();
    // W87: finger gilt nur beim Beginn und nur als true
    expect(br.asCommand({ t: 'shake', phase: 'start', finger: 1 })).toEqual({ t: 'shake', phase: 'start' });
    expect(br.asCommand({ t: 'shake', phase: 'end', finger: true })).toEqual({ t: 'shake', phase: 'end' });
    expect(br.asCommand({ t: 'chat', text: 5 })).toBeNull();
    expect(br.asCommand({ t: 'vote' })).toBeNull();
    expect(br.asCommand({ t: 'vote', game: 'skat' })).toBeNull();
    expect(br.asCommand({ t: 'emote' })).toBeNull();
    expect(br.asCommand({ t: 'emote', id: '😂', to: 3 })).toEqual({ t: 'emote', id: '😂' });
  });
});

describe('Lobby-Block mit Chat, Stimmen und Sonderregeln', () => {
  it('passt zum Beispiel nachricht-state-lobby.json', async () => {
    const { CB_CLOCK } = await import('../../src/game/cabo');
    const st = await table();
    // W100: Im Beispiel haben alle Leute ein Konto dabei
    (await import('../../src/net/host')).H.coins.add('g');
    const lobby = (load('nachricht-state-lobby.json').state as { lobby: import('../../src/native/bridge').BridgeLobby })
      .lobby;
    let t = lobby.chat[0].at;
    CB_CLOCK.now = () => t;
    await other(st, 'g', { type: 'chat', text: lobby.chat[0].text });
    t = lobby.chat[1].at;
    br.frame.send({ t: 'chat', text: lobby.chat[1].text });
    await other(st, 'g', { type: 'vote', game: 'durak' });
    br.frame.send({ t: 'act', a: { type: 'rules', rules: { turnSecs: 30 } } });
    await flush();
    expect(errors()).toEqual([]);
    // Den Abend des Beispiels füllt bridge-paket1.test.ts
    expect(br.bridgeState().lobby).toEqual({ ...lobby, countdown: 0, evening: expect.any(Object) });
  });

  it('Stimmen nennen die Leute in der Reihenfolge der Plätze, wer gegangen ist, zählt in Zahl und Liste nicht', async () => {
    const st = await table();
    await other(st, 'g', { type: 'vote', game: 'durak' });
    await other(st, 'h', { type: 'vote', game: 'durak' });
    const votes = () => br.bridgeState().lobby?.votes;
    expect(votes()).toEqual([{ game: 'durak', count: 2, ids: ['h', 'g'] }]);
    // Eine Stimme, zu der es keinen Platz mehr gibt, kommt nur aus einer fremden Ansicht
    st.votes!.weg = 'durak';
    hostCommit();
    expect(votes()).toEqual([{ game: 'durak', count: 2, ids: ['h', 'g'] }]);
    (await import('../../src/game/state')).removePlayer(st, 'g');
    hostCommit();
    expect(votes()).toEqual([{ game: 'durak', count: 1, ids: ['h'] }]);
  });

  it('Blockierte fehlen im Chat, eigene Stimme und Zurücknehmen', async () => {
    const { setMuted } = await import('../../src/ui/blocked');
    const st = await table();
    await other(st, 'g', { type: 'chat', text: 'Hallo' });
    br.frame.send(load('befehl-chat.json'));
    br.frame.send(load('befehl-vote.json'));
    await flush();
    expect(br.bridgeState().lobby).toMatchObject({
      myVote: 'durak',
      votes: [{ game: 'durak', count: 1, ids: [st.host] }],
    });
    expect(br.bridgeState().lobby?.chat.map((c) => [c.name, c.me])).toEqual([
      ['Ben', false],
      ['Tina', true],
    ]);
    setMuted((_, e) => e.p === 'g');
    expect(br.bridgeState().lobby?.chat.map((c) => c.name)).toEqual(['Tina']);
    br.frame.send(load('befehl-vote-zurueck.json'));
    await flush();
    expect(br.bridgeState().lobby).toMatchObject({ myVote: null, votes: [] });
  });

  it('trägt höchstens 30 Nachrichten, die neuesten', async () => {
    const st = await table();
    for (let i = 0; i < 35; i++) await other(st, 'g', { type: 'chat', text: `n${i}` });
    const chat = br.bridgeState().lobby!.chat;
    expect(chat).toHaveLength(30);
    expect(chat[0].text).toBe('n5');
  });

  it('eine neue Sonderregel ist eine Änderung für Swift', async () => {
    await table();
    br.frame.send({ t: 'act', a: { type: 'rules', rules: { turnSecs: 0 } } });
    await flush();
    const last = posted.filter((m) => m.e === 'state').at(-1)?.state as import('../../src/native/bridge').BridgeState;
    expect(last.lobby?.sonder).toEqual(['Ohne Zeitlimit']);
  });
});

describe('Ablehnungen als error', () => {
  it('chat mit Schimpfwort, vote am festen Tisch, host an jemanden offline', async () => {
    const st = await table();
    br.frame.send({ t: 'chat', text: 'du H1tler' });
    await vi.waitFor(() => expect(errors()).toHaveLength(1));
    expect(errors()[0]).toEqual(load('nachricht-error-chat.json'));
    Object.assign(st.rules, { open: true, fixed: true });
    hostCommit();
    br.frame.send(load('befehl-vote.json'));
    await vi.waitFor(() => expect(errors()).toHaveLength(2));
    expect(errors()[1]).toEqual(load('nachricht-error-vote.json'));
    st.players[1].online = false;
    hostCommit();
    br.frame.send(load('befehl-act-host.json'));
    await vi.waitFor(() => expect(errors()).toHaveLength(3));
    expect(errors()[2]).toEqual(load('nachricht-error-host.json'));
  });
});

describe('Ereignisse aus dem Verlauf', () => {
  it('host beim Weitergeben, mit dem Namen des neuen Gastgebers', async () => {
    const st = await table();
    br.frame.send(load('befehl-act-host.json'));
    await flush();
    expect(st.host).toBe('g');
    expect(events('host')).toEqual([load('nachricht-host.json')]);
  });

  it('emote und Wurf in der Lobby, am Tisch nicht, Blockierte nicht', async () => {
    const { setMuted } = await import('../../src/ui/blocked');
    const st = await table();
    await other(st, 'g', { type: 'emote', e: '😂' });
    await other(st, 'g', { type: 'toss', item: 'tomato', to: 'h' });
    expect(events('emote')).toEqual([load('nachricht-emote.json'), load('nachricht-emote-wurf.json')]);
    setMuted((_, e) => e.p === 'g');
    await other(st, 'g', { type: 'emote', e: '🔥' });
    setMuted(() => false);
    scr.now = 'game';
    await other(st, 'g', { type: 'emote', e: '🔥' });
    expect(events('emote')).toHaveLength(2);
  });

  it('die eigenen Befehle emote gehen als Emote und als Wurf durch act', async () => {
    const st = await table();
    br.frame.send(load('befehl-emote.json'));
    br.frame.send(load('befehl-emote-wurf.json'));
    await flush();
    expect(st.log.filter((e) => e.k === 'emote' || e.k === 'toss').map((e) => [e.k, e.p])).toEqual([
      ['emote', 'h'],
      ['toss', 'h'],
    ]);
    expect(events('emote').at(-1)).toEqual({ e: 'emote', from: 'h', to: 'g', id: 'tomato', dev: '12'.repeat(8) });
  });

  it('W81: Zu schnelle Würfe und Reaktionen schluckt schon die Brücke und nennt die Restzeit', async () => {
    const { resetBurst } = await import('../../src/ui/burst');
    resetBurst();
    const st = await table();
    // Der Gastgeber zählt Würfe aus den Fällen davor sonst mit
    const { H } = await import('../../src/net/host');
    H.rate = (await import('../../src/net/rate')).newRateBook();
    const before = errors().length;
    const thrown = (): number => st.log.filter((e) => e.k === 'toss').length;
    const was = thrown();
    for (let i = 0; i < 4; i++) br.frame.send({ t: 'emote', id: 'tomato', to: 'g' });
    await flush();
    expect(thrown() - was).toBe(3);
    const [e, ...more] = errors().slice(before) as { ms: number }[];
    expect(more).toEqual([]);
    expect(e).toMatchObject({ e: 'error', op: 'emote', code: 'toss.cool' });
    expect(e.ms).toBeGreaterThan(0);
    expect(e.ms).toBeLessThanOrEqual(5000);
    // Reaktionen haben ihre eigene Drossel
    for (let i = 0; i < 4; i++) br.frame.send({ t: 'emote', id: '😂' });
    await flush();
    expect(errors().at(-1)).toMatchObject({ op: 'emote', code: 'emote.cool' });
    resetBurst();
  });

  it('W103: Emote, Wurf, Klang und Chat aus der App zählen für den Zug-Ton als Tipp, anderes nicht', async () => {
    const { turnToneNow } = await import('../../src/ui/sound');
    const { setPref } = await import('../../src/ui/prefs');
    setPref('turnTone', 'away');
    await table();
    const now = vi.spyOn(Date, 'now');
    let t = 2_000_000_000_000;
    now.mockImplementation(() => t);
    for (const [x, seen] of [
      [{ t: 'emote', id: '😂' }, true],
      [{ t: 'emote', id: 'tomato', to: 'g' }, true],
      [{ t: 'act', a: { type: 'sound', s: 'gong' } }, true],
      [{ t: 'chat', text: 'Hallo' }, true],
      [{ t: 'act', a: { type: 'ready' } }, false],
      [{ t: 'duck', on: true }, false],
    ] as const) {
      t += 60_000;
      expect(turnToneNow()).toBe(true);
      br.frame.send(x);
      expect(turnToneNow(), JSON.stringify(x)).toBe(!seen);
    }
    now.mockRestore();
  });

  it('nach neuer Ansicht ohne Tisch wird nichts nachgespielt', async () => {
    const { App, watch } = await import('../../src/ui/app');
    const st = await table();
    const v = App.view;
    App.view = null;
    watch.fn?.();
    await flush();
    const { act } = await import('../../src/game/actions');
    act(st, 'g', { type: 'emote', e: '😂' });
    App.view = v && (await import('../../src/game/view')).viewFor(st, 'h');
    watch.fn?.();
    await flush();
    expect(events('emote')).toEqual([]);
  });
});

describe('Schütteln (shake)', () => {
  it('geht an den Haken des Spiels, sonst kommt shake.none', async () => {
    const { registerUI } = await import('../../src/ui/game-ui');
    const st = await table();
    br.frame.send(load('befehl-shake-start.json'));
    expect(errors()).toEqual([load('nachricht-error-shake.json')]);
    st.game = 'pasch';
    hostCommit();
    const shake = vi.fn((phase: string) => phase === 'start');
    registerUI('pasch', { shake } as never);
    br.frame.send(load('befehl-shake-start.json'));
    br.frame.send(load('befehl-shake-end.json'));
    expect(shake.mock.calls).toEqual([
      ['start', undefined],
      ['end', undefined],
    ]);
    expect(errors()).toEqual([load('nachricht-error-shake.json'), load('nachricht-error-shake.json')]);
    // W87: Rühren mit dem Finger, stop ohne Klappern ist kein Fehler, auch wenn das Spiel es nicht kennt
    br.frame.send(load('befehl-shake-finger.json'));
    expect(shake).toHaveBeenLastCalledWith('start', true);
    br.frame.send(load('befehl-shake-stop.json'));
    expect(shake).toHaveBeenLastCalledWith('stop', undefined);
    expect(errors()).toHaveLength(2);
    // W125: Der Wurf bleibt liegen, der Haken sagt den Satz dazu
    registerUI('pasch', { shake: () => 'Bleibt liegen.' } as never);
    br.frame.send(load('befehl-shake-start.json'));
    expect(errors().at(-1)).toEqual({ e: 'error', op: 'shake', code: 'shake.lock', text: 'Bleibt liegen.' });
  });
});
