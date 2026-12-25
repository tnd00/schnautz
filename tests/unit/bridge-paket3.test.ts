/*
 * Brücke, Paket 3 (2.20): Konto-Kennung (account, W37), Einsatz beim Aufmachen (host mit stake, W37), Ausrüstung
 * (cosmetics, W38). Das Beispiel nachricht-state-offen-einsatz.json entsteht hier (neu schreiben mit BRIDGE_FIXTURES=1).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State, View } from '../../src/game/types';

const scr = vi.hoisted(() => ({ now: 'lobby' }));
const startHost = vi.hoisted(() => vi.fn());
const setCosmLook = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/ui/events', async (orig) => ({ ...(await orig<object>()), startHost }));
vi.mock('../../src/ui/look', async (orig) => ({ ...(await orig<object>()), setCosmLook }));
// Nur rechnen, nicht zeichnen und senden (applyView braucht das DOM)
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit: vi.fn() }));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/ui/dom', async (orig) => ({ ...(await orig<object>()), $: () => ({ value: '', hidden: true }) }));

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
const ACC = '3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2c';

let br: typeof import('../../src/native/bridge');
let posted: Record<string, unknown>[];

beforeEach(async () => {
  scr.now = 'lobby';
  posted = [];
  startHost.mockClear();
  setCosmLook.mockClear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  br = await import('../../src/native/bridge');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});

afterEach(async () => {
  const { App } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  Object.assign(App, { role: null, view: null, code: '', me: '' });
  H.st = null;
  H.live = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Gastgeber Tina mit Gast Ben in der Lobby, die Ansicht wie nach hostCommit */
async function lobby(stake?: number): Promise<State> {
  const { App } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  const { newState, addPlayer } = await import('../../src/game/state');
  const { viewFor } = await import('../../src/game/view');
  const st = newState('h', 'Tina');
  if (stake) Object.assign(st.rules, { open: true, stake });
  addPlayer(st, 'g', 'Ben');
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE', net: 'online', view: viewFor(st, 'h') });
  H.st = st;
  return st;
}

describe('Befehle', () => {
  it('jedes neue Beispiel kommt unverändert durch asCommand', () => {
    for (const f of [
      'befehl-account.json',
      'befehl-cosmetics.json',
      'befehl-cosmetics-leer.json',
      'befehl-host-stake.json',
    ])
      expect(br.asCommand(load(f)), f).toEqual(load(f));
  });

  it('prüft die Form: account mit Text oder null, cosmetics mit Objekt und visible', () => {
    expect(br.asCommand({ t: 'account', id: null })).toEqual({ t: 'account', id: null });
    expect(br.asCommand({ t: 'account', id: 7 })).toBeNull();
    expect(br.asCommand({ t: 'cosmetics', equip: [], visible: true })).toBeNull();
    expect(br.asCommand({ t: 'cosmetics', equip: {} })).toBeNull();
    // Leer heißt bewusst Standard, das trägt der Befehl, damit nur Unbekanntes cosm.unknown meldet
    expect(br.asCommand({ t: 'cosmetics', equip: {}, visible: false })).toEqual({
      t: 'cosmetics',
      equip: {},
      visible: false,
      empty: true,
    });
    // Ein Einsatz, der keine Zahl ist, kommt durch und wird beim Ausführen abgelehnt (stake.invalid)
    expect(br.asCommand({ t: 'host', name: 'Tina', open: true, stake: '400' })).toMatchObject({ stake: '400' });
    // Falsche Felder fallen weg, Listen behalten nur Texte
    expect(
      br.asCommand({ t: 'cosmetics', equip: { design: 3, cards: 'x', emote: ['emote.😂', 4] }, visible: false }),
    ).toEqual({ t: 'cosmetics', equip: { emote: ['emote.😂'] }, visible: false });
  });
});

describe('account (W37)', () => {
  it('geht an den eigenen Platz und kommt in der eigenen Ansicht zurück, steht sie dort, geht nichts doppelt', async () => {
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const send = vi.spyOn(await import('../../src/core/api'), 'send');
    const st = await lobby(400);
    br.initBridge();
    br.frame.send({ t: 'account', id: ACC.toUpperCase() });
    await flush();
    expect(st.players[0].acc).toBe(ACC);
    App.view = viewFor(st, 'h');
    expect(App.view.players[0].acc).toBe(ACC);
    // Weitere Stände mit der Kennung in der eigenen Ansicht schicken nichts
    const n = send.mock.calls.length;
    for (let i = 0; i < 3; i++) {
      App.view = { ...App.view };
      (await import('../../src/ui/app')).watch.fn?.();
      await flush();
    }
    expect(send.mock.calls.length).toBe(n);
    // Nach jedem ready schickt die App erneut, dann geht es wieder raus. null meldet ab
    br.frame.send({ t: 'account', id: ACC });
    await flush();
    expect(st.players[0].acc).toBe(ACC);
    br.frame.send({ t: 'account', id: null });
    await flush();
    expect(st.players[0].acc).toBeUndefined();
  });

  it('wartet ohne Tisch und schickt beim Platz am nächsten Tisch', async () => {
    const { App } = await import('../../src/ui/app');
    br.initBridge();
    br.frame.send({ t: 'account', id: ACC });
    await flush();
    const st = await lobby(400);
    App.view = { ...App.view } as View;
    (await import('../../src/ui/app')).watch.fn?.();
    await flush();
    expect(st.players[0].acc).toBe(ACC);
  });

  it('ohne Einsatz bleibt das Konto auf dem Gerät', async () => {
    const send = vi.spyOn(await import('../../src/core/api'), 'send');
    const st = await lobby();
    br.initBridge();
    br.frame.send({ t: 'account', id: ACC });
    await flush();
    expect(send).not.toHaveBeenCalled();
    expect(st.players[0]).not.toHaveProperty('acc');
  });

  it('Gast: erst mit Verbindung, dann als Zug zum Gastgeber', async () => {
    // Den Beweis fürs Konto prüft bridge-beleg.test.ts, ein Testbau fragt nicht danach
    vi.stubEnv('VITE_NO_LIVE', '1');
    const { App } = await import('../../src/ui/app');
    const { newState, addPlayer } = await import('../../src/game/state');
    const { viewFor } = await import('../../src/game/view');
    const st = newState('h', 'Tina');
    Object.assign(st.rules, { open: true, stake: 400 });
    addPlayer(st, 'g', 'Ben');
    const send = vi.spyOn(await import('../../src/core/api'), 'send');
    Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE', net: 'connecting', view: viewFor(st, 'g') });
    br.initBridge();
    br.frame.send({ t: 'account', id: ACC });
    await flush();
    expect(send).not.toHaveBeenCalled();
    App.net = 'online';
    App.view = viewFor(st, 'g');
    (await import('../../src/ui/app')).watch.fn?.();
    await flush();
    expect(send).toHaveBeenCalledWith({ t: 'act', a: { type: 'acc', id: ACC } });
  });

  it('eine krumme Kennung kommt als error wie im Beispiel', () => {
    br.initBridge();
    br.frame.send({ t: 'account', id: 'nicht-uuid' });
    expect(posted.at(-1)).toEqual(load('nachricht-error-account.json'));
  });
});

describe('cosmetics (W38)', () => {
  it('setzt den eigenen Look und die Ausrüstung am Platz', async () => {
    const st = await lobby();
    br.initBridge();
    const c = load('befehl-cosmetics.json') as { equip: { design: string; karten: string } };
    br.frame.send(c);
    await flush();
    expect(setCosmLook).toHaveBeenCalledWith(c.equip.design, c.equip.karten);
    expect(st.players[0].cosm).toMatchObject({ design: 'legacy', karten: 'classic', vis: true });
  });

  it('nimmt Designs und Rücken aus Stufe 3 an (2.22)', async () => {
    const st = await lobby();
    br.initBridge();
    br.frame.send({ t: 'cosmetics', equip: { design: 'design.gold', karten: 'karten.holo' }, visible: true });
    await flush();
    expect(posted.filter((m) => m.e === 'error')).toEqual([]);
    expect(setCosmLook).toHaveBeenCalledWith('design.gold', 'karten.holo');
    expect(st.players[0].cosm).toMatchObject({ design: 'gold', karten: 'holo', vis: true });
  });

  it('ganz Unbekanntes kommt als error wie im Beispiel und lässt Platz und Look, wie sie sind', async () => {
    const st = await lobby();
    st.players[0].cosm = { design: 'legacy' };
    br.initBridge();
    for (const equip of [{ design: 'design.gibtsnicht' }, { cards: 'karten.classic', dice: 'wuerfel.gold' }]) {
      br.frame.send({ t: 'cosmetics', equip, visible: false });
      expect(posted.at(-1)).toEqual(load('nachricht-error-cosmetics.json'));
      await flush();
      expect(st.players[0].cosm).toEqual({ design: 'legacy' });
    }
    expect(setCosmLook).not.toHaveBeenCalled();
  });

  it('leer heißt bewusst Standard: räumt den Platz ohne error', async () => {
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const st = await lobby();
    st.players[0].cosm = { design: 'legacy' };
    App.view = viewFor(st, 'h');
    br.initBridge();
    br.frame.send({ t: 'cosmetics', equip: {}, visible: false });
    await flush();
    expect(posted.some((m) => m.e === 'error')).toBe(false);
    expect(st.players[0].cosm).toBeUndefined();
  });
});

describe('host mit stake (W37)', () => {
  it('legt den Einsatz in dieselbe Aktion wie open, danach steht er im Stand', async () => {
    const { App } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const { viewFor } = await import('../../src/game/view');
    vi.spyOn(await import('../../src/ui/open'), 'loadGuard').mockResolvedValue(true);
    const st = await lobby();
    // Den Namensfilter des offenen Tisches gibt es im Test nicht, er gilt als geladen
    (await import('../../src/game/open-guard')).setOpenGuard({
      chat: () => true,
      phrase: () => undefined,
      names: () => true,
      hello: () => null,
    });
    br.initBridge();
    br.frame.send(load('befehl-host-stake.json'));
    await flush();
    expect(startHost).toHaveBeenCalled();
    // Wie hostNew: Der neue Tisch hat einen eigenen Code
    (await import('../../src/ui/app')).App.code = 'NEU22';
    H.live = true;
    (await import('../../src/ui/app')).watch.fn?.();
    await flush();
    expect(st.rules).toMatchObject({ open: true, fixed: true, stake: 400 });
    App.view = viewFor(st, 'h');
    expect(br.bridgeState().stake).toBe(400);
  });

  it('setzt beim neuen Tisch die Ausrüstung samt vis vor open an den eigenen Platz (W62)', async () => {
    const { H } = await import('../../src/net/host');
    vi.spyOn(await import('../../src/ui/open'), 'loadGuard').mockResolvedValue(true);
    // Der Wächter sieht beim Offenschalten nach, ob der Platz schon vis hat
    let visAtOpen: unknown = 'nie gefragt';
    (await import('../../src/game/open-guard')).setOpenGuard({
      chat: () => true,
      phrase: () => undefined,
      names: (s) => ((visAtOpen = s.players[0].cosm?.vis), true),
      hello: () => null,
    });
    br.initBridge();
    // Die Ausrüstung kommt wie in der App vor dem Tisch, an dem noch kein Platz steht
    br.frame.send({ t: 'cosmetics', equip: {}, visible: true });
    await flush();
    const st = await lobby();
    br.frame.send(load('befehl-host-stake.json'));
    await flush();
    // Wie hostNew: Der neue Tisch hat einen eigenen Code
    (await import('../../src/ui/app')).App.code = 'NEU22';
    H.live = true;
    (await import('../../src/ui/app')).watch.fn?.();
    await flush();
    expect(visAtOpen).toBe(true);
    expect(st.rules.open).toBe(true);
  });

  it('ohne open oder mit krummem Einsatz kommt error wie im Beispiel und kein Tisch', () => {
    br.initBridge();
    for (const c of [
      { t: 'host', name: 'Tina', stake: 400 },
      { t: 'host', name: 'Tina', open: true, stake: 300 },
      { t: 'host', name: 'Tina', open: true, stake: '400' },
      { t: 'host', name: 'Tina', open: true, stake: true },
    ]) {
      br.frame.send(c);
      expect(posted.at(-1)).toEqual(load('nachricht-error-stake.json'));
    }
    expect(startHost).not.toHaveBeenCalled();
  });

  it('Stand an einem offenen Tisch mit Einsatz wie im Beispiel', async () => {
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const st = await lobby();
    st.game = 'shithead';
    Object.assign(st.rules, { open: true, fixed: true, stake: 400 });
    App.view = viewFor(st, 'h');
    const s = br.bridgeState();
    expect(s).toMatchObject({ open: true, fixedGame: true, stake: 400 });
    const msg = { e: 'state', state: { ...s, name: '', version: 'x' } };
    const FILE = new URL('nachricht-state-offen-einsatz.json', DIR);
    if (process.env.BRIDGE_FIXTURES) writeFileSync(FILE, `${JSON.stringify(msg, null, 2)}\n`);
    const want = JSON.parse(readFileSync(FILE, 'utf8')) as typeof msg;
    expect(want.state.stake).toBe(400);
    expect(Object.keys(want.state).sort()).toEqual(Object.keys(msg.state).sort());
  });
});

describe('result mit acc (W37)', () => {
  it('ranking trägt die Konto-Kennung der Plätze, wie im Beispiel', async () => {
    const { resultOf } = await import('../../src/game/result');
    const { mkPlayer } = await import('../../src/game/state');
    const want = load('nachricht-result-acc.json') as { ranking: { id: string; acc?: string }[] };
    const base = load('nachricht-result.json') as { ranking: { id: string; place: number; left?: boolean }[] };
    const players = base.ranking.map((r) => ({
      ...mkPlayer(r.id, r.id, 3, r.id.startsWith('b-')),
      place: r.place,
      ...(r.left ? { left: true, gone: true } : {}),
      ...(want.ranking.find((w) => w.id === r.id)?.acc ? { acc: want.ranking.find((w) => w.id === r.id)!.acc } : {}),
    }));
    const v = {
      game: 'shithead',
      phase: 'over',
      me: 'h',
      players,
      log: [{ k: 'shend', n: 3 }],
      eve: [1765289000000, 3],
      sh: {
        P: Object.fromEntries(players.map((p) => [p.id, {}])),
        bombs: { h: 1, g: 2 },
        finished: ['g', 'h', 'b-00000000002a'],
        shithead: 'b-00000000002b',
      },
    } as unknown as View;
    expect({ e: 'result', ...resultOf(v, 'ABCDE') }).toEqual(want);
  });
});

describe('Nachschicken gegen die eigene Ansicht (Abnahme W37, W38)', () => {
  /** Zeit der Brücke vorstellen, die Sperre zählt mit Date.now */
  let now = 1_000_000;
  beforeEach(() => {
    now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });
  async function tick(): Promise<void> {
    (await import('../../src/ui/app')).watch.fn?.();
    await flush();
  }

  it('fehlt die Kennung in der Ansicht (Absturz, Übernahme, verlorene Nachricht), geht sie mit Sperre nach', async () => {
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const st = await lobby(400);
    br.initBridge();
    br.frame.send({ t: 'account', id: ACC });
    await flush();
    expect(st.players[0].acc).toBe(ACC);
    // Verloren: die Ansicht zeigt sie nicht. Erst nach der Sperre ein neuer Versuch
    delete st.players[0].acc;
    App.view = viewFor(st, 'h');
    await tick();
    expect(st.players[0].acc).toBeUndefined();
    now += 3001;
    await tick();
    expect(st.players[0].acc).toBe(ACC);
    // Höchstens drei Versuche in derselben Lage
    delete st.players[0].acc;
    now += 3001;
    await tick();
    expect(st.players[0].acc).toBe(ACC);
    delete st.players[0].acc;
    now += 3001;
    await tick();
    expect(st.players[0].acc).toBeUndefined();
    // Neuer Gastgeber (Absturz, lobbyFromView kennt fremde Konten nicht): neue Lage, sofort
    st.host = 'g';
    App.view = viewFor(st, 'h');
    await tick();
    expect(st.players[0].acc).toBe(ACC);
  });

  it('nach einem Absturz baut der Nachfolger aus seiner Ansicht: die Brücke des Gasts schickt Konto und Ausrüstung', async () => {
    vi.stubEnv('VITE_NO_LIVE', '1');
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const { lobbyFromView } = await import('../../src/game/flow');
    const st = await lobby(400);
    const send = vi.spyOn(await import('../../src/core/api'), 'send');
    // Ben ist Gast mit App, Konto und Ausrüstung stehen beim alten Gastgeber
    Object.assign(App, { role: 'guest', me: 'g', net: 'online' });
    st.players[1].acc = ACC;
    st.players[1].cosm = { karten: 'classic', emote: '01', vis: true };
    App.view = viewFor(st, 'g');
    br.initBridge();
    br.frame.send({ t: 'account', id: ACC });
    br.frame.send({
      t: 'cosmetics',
      equip: { karten: 'karten.classic', emote: ['emote.😂', 'emote.🫵'] },
      visible: true,
    });
    await flush();
    expect(send).not.toHaveBeenCalled();
    // Tina stürzt ab, Ben wird Gastgeber und baut aus Tinas letzter Ansicht: dort fehlen Bens Konto und Listen
    const st2 = lobbyFromView(viewFor(st, 'h'), 'h');
    expect(st2.players[1].acc).toBeUndefined();
    st2.host = 'h';
    App.view = viewFor(st2, 'g');
    await tick();
    expect(send).toHaveBeenCalledWith({ t: 'act', a: { type: 'acc', id: ACC } });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ a: expect.objectContaining({ type: 'cosm', vis: true }) }),
    );
  });

  it('eine Ablehnung (acc.locked) beendet die Versuche in dieser Lage, die nächste Lage versucht es einmal', async () => {
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const { watch } = await import('../../src/ui/app');
    const send = vi.spyOn(await import('../../src/core/api'), 'send').mockImplementation(() => undefined);
    const st = await lobby();
    st.phase = 'play';
    Object.assign(st.rules, { open: true, stake: 400 });
    App.view = viewFor(st, 'h');
    br.initBridge();
    br.frame.send({ t: 'account', id: ACC });
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
    watch.rej?.('acc.locked', 'acc', 'Das Konto am Platz steht bis zum Ende der Partie fest.');
    expect(posted.at(-1)).toMatchObject({ e: 'error', op: 'account', code: 'acc.locked' });
    for (let i = 0; i < 3; i++) {
      now += 3001;
      App.view = { ...App.view };
      await tick();
    }
    expect(send).toHaveBeenCalledTimes(1);
    // Partieende: neue Lage, ein neuer Versuch
    st.phase = 'over';
    App.view = viewFor(st, 'h');
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('Avatar (W58)', () => {
  it('kommt aus equip.avatar an den eigenen Platz und zurück in lobby.seats und party.seats, Fremde auch ohne vis (W59)', async () => {
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const st = await lobby();
    br.initBridge();
    br.frame.send(load('befehl-cosmetics.json'));
    await flush();
    expect(posted.filter((m) => m.e === 'error')).toEqual([]);
    // Variantenzeichen bleibt, wie es kam (🌶️, nicht 🌶)
    expect(st.players[0].cosm?.avatar).toBe('🌶️');
    st.players[1].cosm = { avatar: '🦊' };
    App.view = viewFor(st, 'h');
    // W59: Bens Avatar sehen alle, auch ohne vis
    expect(br.bridgeState().lobby?.seats.map((x) => x.avatar)).toEqual(['avatar.🌶️', 'avatar.🦊']);
    st.players[1].cosm = { avatar: '🦊', vis: true };
    App.view = viewFor(st, 'h');
    const s = br.bridgeState();
    expect(s.lobby?.seats.map((x) => x.avatar)).toEqual(['avatar.🌶️', 'avatar.🦊']);
    const msg = { e: 'state', state: { ...s, name: '', version: 'x' } };
    const FILE = new URL('nachricht-state-lobby-avatar.json', DIR);
    if (process.env.BRIDGE_FIXTURES) writeFileSync(FILE, `${JSON.stringify(msg, null, 2)}\n`);
    const want = JSON.parse(readFileSync(FILE, 'utf8')) as typeof msg;
    expect(want.state.lobby?.seats.map((x) => x.avatar)).toEqual(['avatar.🌶️', 'avatar.🦊']);
    // Während der Partie im Block party wie in der Lobby
    toGame(st);
    scr.now = 'game';
    App.view = viewFor(st, 'h');
    expect(br.bridgeState().party?.seats.map((x) => x.avatar)).toEqual(['avatar.🌶️', 'avatar.🦊']);
  });
});

describe('Leere Listen (W75)', () => {
  it('bleiben leer: am Platz als leere Liste, die eigenen Menüs zeigen nichts, ohne cosm.unknown', async () => {
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const { myMenu } = await import('../../src/ui/toss');
    const { EMOTES, EMOTES_ALL, SOUNDS, SOUNDS_ALL, TOSS_ALL, TOSS_ITEMS } = await import('../../src/game/constants');
    const st = await lobby();
    br.initBridge();
    br.frame.send(load('befehl-cosmetics-leer.json'));
    await flush();
    expect(posted.filter((m) => m.e === 'error')).toEqual([]);
    expect(st.players[0].cosm).toEqual({ avatar: '🦊', wurf: '', emote: '', klang: '', phrase: '' });
    App.view = viewFor(st, 'h');
    expect(myMenu('wurf', TOSS_ITEMS, TOSS_ALL)).toEqual([]);
    expect(myMenu('emote', EMOTES, EMOTES_ALL)).toEqual([]);
    expect(myMenu('klang', SOUNDS, SOUNDS_ALL)).toEqual([]);
    // Nur eine Liste leer: die anderen Arten fehlen und heißen Standard
    br.frame.send({ t: 'cosmetics', equip: { wurf: [] }, visible: false });
    await flush();
    expect(posted.filter((m) => m.e === 'error')).toEqual([]);
    expect(st.players[0].cosm).toEqual({ wurf: '' });
    App.view = viewFor(st, 'h');
    expect(myMenu('wurf', TOSS_ITEMS, TOSS_ALL)).toEqual([]);
    expect(myMenu('emote', EMOTES, EMOTES_ALL)).toEqual(EMOTES);
  });

  it('volle Listen aus der App: höchstens 12 Reaktionen, 8 Würfe, 8 Klänge (plaetze-app), in Katalogreihenfolge', async () => {
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const { myMenu, MENU_MAX } = await import('../../src/ui/toss');
    const { EMOTES, EMOTES_ALL, SOUNDS, SOUNDS_ALL, TOSS_ALL, TOSS_ITEMS } = await import('../../src/game/constants');
    expect(MENU_MAX).toEqual({ emote: 12, wurf: 8, klang: 8, phrase: 12 });
    const st = await lobby();
    // Ganzer Katalog je Art als Stellen in Basis 36 (emote 21, wurf und klang je 12 Teile)
    const all = (n: number): string => [...Array(n).keys()].map((i) => i.toString(36)).join('');
    st.players[0].cosm = { emote: all(21), wurf: all(12), klang: all(12) };
    App.view = viewFor(st, 'h');
    expect(myMenu('emote', EMOTES, EMOTES_ALL)).toEqual(EMOTES_ALL.slice(0, 12));
    expect(myMenu('wurf', TOSS_ITEMS, TOSS_ALL)).toEqual(TOSS_ALL.slice(0, 8));
    expect(myMenu('klang', SOUNDS, SOUNDS_ALL)).toEqual(SOUNDS_ALL.slice(0, 8));
    // Der Standard bleibt, wie er war (Webseite): 10 Reaktionen, 6 Würfe, 6 Klänge
    expect([EMOTES.length, TOSS_ITEMS.length, SOUNDS.length]).toEqual([10, 6, 6]);
  });
});

describe('Premium-Abzeichen (W69)', () => {
  it('kommt aus cosmetics.badge an den eigenen Platz, alle sehen es ohne vis, zurück in lobby.seats und party.seats', async () => {
    const { App } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const st = await lobby();
    br.initBridge();
    br.frame.send(load('befehl-cosmetics-badge.json'));
    await flush();
    expect(posted.filter((m) => m.e === 'error')).toEqual([]);
    expect(st.players[0].cosm).toMatchObject({ badge: true, vis: true, avatar: '🦊' });
    // Ben ohne Premium sichtbar: Abzeichen ohne vis zählt (nur true)
    st.players[1].cosm = { badge: true };
    App.view = viewFor(st, 'g');
    expect(App.view.players.map((p) => p.cosm?.badge)).toEqual([true, true]);
    App.view = viewFor(st, 'h');
    const s = br.bridgeState();
    expect(s.lobby?.seats.map((x) => x.badge)).toEqual([true, true]);
    const msg = { e: 'state', state: { ...s, name: '', version: 'x' } };
    const FILE = new URL('nachricht-state-lobby-badge.json', DIR);
    if (process.env.BRIDGE_FIXTURES) writeFileSync(FILE, `${JSON.stringify(msg, null, 2)}\n`);
    const want = JSON.parse(readFileSync(FILE, 'utf8')) as typeof msg;
    expect(want.state.lobby?.seats.map((x) => x.badge)).toEqual([true, true]);
    toGame(st);
    scr.now = 'game';
    App.view = viewFor(st, 'h');
    expect(br.bridgeState().party?.seats.map((x) => x.badge)).toEqual([true, true]);
    // badge false oder fehlend nimmt das Abzeichen wieder weg, die übrige Ausrüstung bleibt
    br.frame.send({ ...load('befehl-cosmetics-badge.json'), badge: false });
    await flush();
    expect(st.players[0].cosm?.badge).toBeUndefined();
    expect(st.players[0].cosm?.avatar).toBe('🦊');
    // Nur Unbekanntes plus Abzeichen meldet weiter cosm.unknown (Premium schickt das Abzeichen immer mit)
    br.frame.send({ t: 'cosmetics', equip: { karten: 'cards.gold' }, visible: true, badge: true });
    await flush();
    expect(posted.at(-1)).toMatchObject({ e: 'error', op: 'cosmetics', code: 'cosm.unknown' });
  });
});

/** Nur für die Ansicht: Der Tisch steht in einer laufenden Partie (Tauschrunde) */
function toGame(st: State): void {
  st.game = 'shithead';
  st.phase = 'swap';
}
