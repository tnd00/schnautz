/*
 * Brücke zur Swift-Hülle, native Lobby (Stufe 3, docs/plans/2026-12-09-lobby.md im Swift-Projekt): Lobby im Stand,
 * Züge der Lobby über act, Verlassen mit Rückfrage über ask, offen schalten mit Wächter und Ablehnungen als error.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hostCommit = vi.hoisted(() => vi.fn());
const leaveTable = vi.hoisted(() => vi.fn());
/** Der Bildschirm, den showScreen zuletzt gezeigt hätte */
const scr = vi.hoisted(() => ({ now: 'start' }));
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
// Die Bögen offener Tische brauchen DOM, hier geht es nur um den Knopf „Offener Tisch“
vi.mock('../../src/open/sheets', () => ({ openTables: vi.fn(), openReport: vi.fn(), openQuick: vi.fn() }));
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
type LobbyFixture = { seats: { id: string; name: string; bot: boolean }[]; countdown: number };
let br: Bridge;
let posted: Record<string, unknown>[];
const errors = () => posted.filter((m) => m.e === 'error');
const states = () =>
  posted.filter((m) => m.e === 'state').map((m) => m.state as import('../../src/native/bridge').BridgeState);

beforeEach(async () => {
  els.clear();
  hostCommit.mockReset();
  leaveTable.mockClear();
  scr.now = 'lobby';
  posted = [];
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  // Jedes Mal neu, sonst liest leaveAsk die App des ersten Tests (vi.mock bleibt über resetModules hinweg)
  vi.doMock('../../src/ui/events', async (orig) => ({ ...(await orig<object>()), startHost: vi.fn(), leaveTable }));
  br = await import('../../src/native/bridge');
  // Erst nach dem Laden: der Countdown der Web-Lobby schreibt in .nextcd (src/ui/nextround.ts)
  vi.stubGlobal('document', { querySelectorAll: () => [] });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  br.initBridge();
  await flush();
  posted = [];
});

afterEach(async () => {
  const { App } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  (await import('../../src/net/autostart')).stopAutoStart();
  App.role = null;
  App.view = null;
  H.st = null;
  H.live = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/**
 * Tisch in der Lobby wie im Beispiel nachricht-state-lobby.json, aus Sicht von `me`. hostCommit zeigt die neue
 * Ansicht wie applyView, samt Restzeit des Countdowns (nextFor, syncNext).
 */
async function table(
  me = 'h',
  seats = (load('nachricht-state-lobby.json').state as { lobby: LobbyFixture }).lobby.seats,
) {
  const { App, watch } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  const { newState, mkPlayer } = await import('../../src/game/state');
  const { viewFor } = await import('../../src/game/view');
  const { nextFor } = await import('../../src/net/autonext');
  const { syncNext } = await import('../../src/ui/nextround');
  const st = newState('h', 'Tina');
  st.game = 'shithead';
  Object.assign(st.rules, { fill: true, seats: 4 });
  st.players = seats.map((s) => mkPlayer(s.id, s.name, st.rules.lives, s.bot));
  App.role = me === 'h' ? 'host' : 'guest';
  App.me = me;
  H.st = st;
  H.live = true;
  hostCommit.mockImplementation(() => {
    const v = viewFor(st, me);
    nextFor(v);
    syncNext(v);
    App.view = v;
    watch.fn?.();
  });
  hostCommit();
  await flush();
  posted = [];
  return st;
}

describe('Lobby im Stand', () => {
  it('passt zum Beispiel: vier Plätze, zwei davon KI, Countdown läuft', async () => {
    const { autoStart } = await import('../../src/net/autostart');
    await table();
    // W100: Im Beispiel haben alle Leute ein Konto dabei
    (await import('../../src/net/host')).H.coins.add('g');
    autoStart(7000);
    await flush();
    const msg = load('nachricht-state-lobby.json');
    const want = msg.state as Record<string, unknown>;
    const live = br.bridgeState();
    expect(Object.keys(want).sort()).toEqual(Object.keys(live).sort());
    // Chat, Stimmen, Sonderregeln und Gerätekennungen des Beispiels füllt bridge-218.test.ts, den Abend bridge-paket1.test.ts
    const wl = want.lobby as { seats: { dh: string }[] };
    expect(live.lobby).toEqual({
      ...wl,
      seats: wl.seats.map((x) => ({ ...x, dh: '' })),
      chat: [],
      votes: [],
      myVote: null,
      sonder: [],
      evening: expect.any(Object),
    });
    expect(states().at(-1)?.lobby?.countdown).toBe(7);
  });

  it('fehlt außerhalb der Lobby', async () => {
    await table();
    scr.now = 'game';
    expect(br.bridgeState()).not.toHaveProperty('lobby');
    (await import('../../src/ui/app')).App.view = null;
    scr.now = 'lobby';
    expect(br.bridgeState()).not.toHaveProperty('lobby');
  });

  it('Gäste sehen dieselben Plätze, starten darf nur der Gastgeber', async () => {
    await table('g');
    const l = br.bridgeState().lobby;
    expect(l?.seats.find((s) => s.me)?.id).toBe('g');
    expect(l?.seats.find((s) => s.host)?.id).toBe('h');
    expect(l).toMatchObject({ canStart: false, startWhy: 'any.hostOnly', countdown: 0 });
  });

  it('allein ohne Auffüllen geht der Start nicht, wie beim Startknopf', async () => {
    const st = await table('h', [{ id: 'h', name: 'Tina', bot: false }]);
    expect(br.bridgeState().lobby).toMatchObject({ canStart: true, fill: true, limit: 4, min: 2, max: 8 });
    br.frame.send({ t: 'act', a: { type: 'rules', rules: { fill: false } } });
    await flush();
    expect(st.rules.fill).toBe(false);
    expect(br.bridgeState().lobby).toMatchObject({ canStart: false, startWhy: 'seat.tooFew', fill: false });
  });

  it('die Signatur sieht jede Änderung der Lobby, Swift bekommt sie sofort', async () => {
    const { autoStart } = await import('../../src/net/autostart');
    await table();
    const s = br.bridgeState();
    const l = s.lobby!;
    const sig = br.bridgeSig(s);
    for (const lobby of [
      { ...l, countdown: 6 },
      { ...l, fill: false },
      { ...l, seats: l.seats.map((p, i) => (i === 1 ? { ...p, online: false } : p)) },
    ])
      expect(br.bridgeSig({ ...s, lobby })).not.toBe(sig);
    autoStart(9000);
    await flush();
    expect(states().at(-1)?.lobby?.countdown).toBe(9);
  });
});

describe('Züge der Lobby über act', () => {
  it('KI dazu, KI weg, Plätze, Rauswerfen', async () => {
    const st = await table('h', [
      { id: 'h', name: 'Tina', bot: false },
      { id: 'g', name: 'Ben', bot: false },
    ]);
    br.frame.send(load('befehl-act-addbot.json'));
    await flush();
    expect(st.players.filter((p) => p.bot)).toHaveLength(1);
    expect(states().at(-1)?.lobby?.seats).toHaveLength(3);
    const bot = st.players.find((p) => p.bot)!.id;
    br.frame.send({ t: 'act', a: { type: 'rmbot', id: bot } });
    br.frame.send({ t: 'act', a: { type: 'rules', rules: { seats: 6 } } });
    await flush();
    expect(st.players).toHaveLength(2);
    expect(states().at(-1)?.lobby).toMatchObject({ limit: 6 });
    br.frame.send({ t: 'act', a: { type: 'kick', id: 'g' } });
    await flush();
    expect(st.players.map((p) => p.id)).toEqual(['h']);
    expect(errors()).toEqual([]);
  });

  it('bereit in der Lobby schadet nicht, Start beginnt die Partie und die Lobby fällt weg', async () => {
    const st = await table();
    br.frame.send({ t: 'act', a: { type: 'ready' } });
    br.frame.send({ t: 'act', a: { type: 'start' } });
    await flush();
    expect(st.phase).not.toBe('lobby');
    scr.now = 'game';
    (await import('../../src/ui/app')).watch.fn?.();
    await flush();
    expect(states().at(-1)).not.toHaveProperty('lobby');
    expect(errors()).toEqual([]);
  });

  it('eine Ablehnung kommt als error zum act', async () => {
    await table('h', [{ id: 'h', name: 'Tina', bot: false }]);
    br.frame.send({ t: 'act', a: { type: 'kick', id: 'nope' } });
    await vi.waitFor(() => expect(errors()).toHaveLength(1));
    expect(errors()[0]).toMatchObject({ op: 'act', code: 'any.noSuchSeat' });
  });
});

describe('Verlassen (leave)', () => {
  it('fragt als Gastgeber wie das Menü und nennt den Nachfolger, ja geht', async () => {
    await table();
    br.frame.send(load('befehl-leave.json'));
    expect(posted).toEqual([load('nachricht-ask-leave.json')]);
    expect(leaveTable).not.toHaveBeenCalled();
    br.frame.send({ t: 'answer', yes: true });
    expect(leaveTable).toHaveBeenCalledTimes(1);
  });

  it('als Gast in der laufenden Partie nennt die Frage die KI, nein bleibt am Tisch', async () => {
    const st = await table('g');
    st.phase = 'play';
    hostCommit();
    await flush();
    posted = [];
    br.frame.send({ t: 'leave' });
    expect(posted).toEqual([
      {
        e: 'ask',
        op: 'leave',
        text: 'Tisch verlassen? Die KI spielt für dich weiter, später kannst du an deinen Platz zurück.',
        yes: 'Verlassen',
        no: 'Abbrechen',
      },
    ]);
    br.frame.send({ t: 'answer', yes: false });
    expect(leaveTable).not.toHaveBeenCalled();
  });

  /**
   * Was die Frage sagt. `eigen`: Mein Einsatz steckt in dieser Partie, sonst schaue ich um Coins nur zu. Die Spielshow
   * liest `leaveAsk` nicht, dort gilt dasselbe
   */
  const frage = async (wer: 'g' | 'h' | 'allein', phase: 'over' | 'end' | 'play', stake: number, eigen: boolean) => {
    const st = await table(wer === 'g' ? 'g' : 'h');
    if (wer === 'allein') for (const p of st.players) if (p.id !== 'h') p.bot = true;
    st.phase = phase;
    st.rules.stake = stake;
    hostCommit();
    await flush();
    (await import('../../src/ui/app')).watch.own = () => eigen;
    posted = [];
    br.frame.send({ t: 'leave' });
    return posted.at(-1)?.text as string;
  };
  const LAGEN = [
    [0, false],
    [100, false],
    [100, true],
  ] as const;

  it.each((['g', 'h'] as const).flatMap((wer) => LAGEN.map(([stake, eigen]) => [wer, stake, eigen] as const)))(
    'nach der Partie ist weder die KI noch ein Einsatz im Spiel: %s, Einsatz %i, eigener %s',
    async (wer, stake, eigen) => {
      const text = await frage(wer, 'over', stake, eigen);
      expect(text).toMatch(/^Tisch (wirklich )?(verlassen|auflösen)\?/);
      expect(text).not.toMatch(/KI|Einsatz|Coins/);
      // Dieselbe Lage mitten in der Partie: Der eigene Einsatz kommt wirklich an
      if (eigen) expect(await frage(wer, 'play', stake, eigen)).toContain('100 Coins');
    },
  );

  it.each(LAGEN)(
    'allein mit KI geht der Gastgeber nach der Partie ohne Frage: Einsatz %i, eigener %s',
    async (stake, eigen) => {
      expect(await frage('allein', 'over', stake, eigen)).toBeUndefined();
      expect(leaveTable).toHaveBeenCalledTimes(1);
      expect(posted).toEqual([]);
      // Zwischen zwei Runden und mitten in der Partie fragt es weiter
      for (const phase of ['end', 'play'] as const)
        expect(await frage('allein', phase, stake, eigen)).toContain('auflösen?');
      expect(leaveTable).toHaveBeenCalledTimes(1);
    },
  );

  it('allein mit KI in der Spielshow bleibt die Frage zwischen zwei Spielen', async () => {
    await frage('allein', 'play', 0, false);
    const { App } = await import('../../src/ui/app');
    App.view = { ...App.view!, phase: 'over', eve: [0, 1, 1, 1] };
    posted = [];
    br.frame.send({ t: 'leave' });
    expect(posted.at(-1)).toMatchObject({ op: 'leave' });
    expect(leaveTable).not.toHaveBeenCalled();
  });

  it.each(['g', 'h'] as const)(
    'mitten in der Partie und zwischen zwei Runden nennt sie die KI weiter: %s',
    async (wer) => {
      for (const phase of ['play', 'end'] as const)
        expect(await frage(wer, phase, 0, false)).toContain('KI spielt für dich weiter');
    },
  );

  it('als Gast in der Lobby fragt es kurz, ohne Tisch gar nicht', async () => {
    await table('g');
    br.frame.send({ t: 'leave' });
    expect(posted.at(-1)).toMatchObject({ text: 'Tisch wirklich verlassen?', yes: 'Verlassen' });
    (await import('../../src/ui/app')).App.role = null;
    posted = [];
    br.frame.send({ t: 'leave' });
    expect(posted).toEqual([]);
  });
});

describe('Offen schalten (open)', () => {
  it('meldet erst den Wächter an und schaltet dann offen', async () => {
    const st = await table('h', [{ id: 'h', name: 'Tina', bot: false }]);
    br.frame.send(load('befehl-open.json'));
    await vi.waitFor(() => expect(st.rules.open).toBe(true));
    expect(errors()).toEqual([]);
    // Schon offen: nichts zu tun
    br.frame.send({ t: 'open', on: true });
    await flush();
    expect(st.rules.open).toBe(true);
    br.frame.send({ t: 'open', on: false });
    await vi.waitFor(() => expect(st.rules.open).toBe(false));
  });

  it('mit `stake` geht die Party um Coins auf, ein krummer Einsatz öffnet nichts', async () => {
    const st = await table('h', [{ id: 'h', name: 'Tina', bot: false }]);
    for (const c of [
      { t: 'open', on: true, stake: 150 },
      { t: 'open', on: true, stake: '100' },
      { t: 'open', on: false, stake: 100 },
    ]) {
      posted = [];
      br.frame.send(br.asCommand(c)!);
      expect(errors()).toEqual([{ ...load('nachricht-error-stake.json'), op: 'open' }]);
    }
    await flush();
    expect(st.rules.open).toBe(false);
    br.frame.send(br.asCommand({ t: 'open', on: true, stake: 100 })!);
    await vi.waitFor(() => expect(st.rules.open).toBe(true));
    expect(st.rules.stake).toBe(100);
  });

  it('Namen, die nicht passen, kommen als error mit open.names', async () => {
    // Der echte Wächter (src/open/guard.ts) mit dem Namensfilter für offene Tische
    const st = await table('h', [
      { id: 'h', name: 'Tina', bot: false },
      { id: 'b-00000000002a', name: 'H1tler', bot: true },
    ]);
    br.frame.send({ t: 'open', on: true });
    await vi.waitFor(() => expect(errors()).toHaveLength(1));
    expect(errors()[0]).toEqual(load('nachricht-error-open.json'));
    expect(st.rules.open).toBe(false);
  });

  it('zumachen, nachdem ein Fremder kam, kommt als error mit open.locked (W66)', async () => {
    const st = await table();
    st.rules.open = true;
    // W70: gesperrt ist, solange ein Fremder aus der Liste als Mensch sitzt
    st.players.find((p) => p.id === 'g')!.stranger = true;
    hostCommit();
    await flush();
    br.frame.send({ t: 'open', on: false });
    await vi.waitFor(() => expect(errors()).toHaveLength(1));
    expect(errors()[0]).toMatchObject({ e: 'error', op: 'open', code: 'open.locked' });
    expect(st.rules.open).toBe(true);
  });

  it('lässt kaputte Befehle liegen', () => {
    expect(br.asCommand({ t: 'open' })).toBeNull();
    expect(br.asCommand({ t: 'open', on: 'ja' })).toBeNull();
    expect(br.asCommand({ t: 'leave', extra: 1 })).toEqual({ t: 'leave' });
  });
});
