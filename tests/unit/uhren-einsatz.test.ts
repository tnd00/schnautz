/*
 * W100: Die Uhren von „Bereit oder raus“ (src/net/call.ts) am echten Gastgeber mit nachgebauten Verbindungen. Die Regeln
 * selbst prüft bereit-einsatz.test.ts, die Bestätigung des Verzeichnisses directory.test.ts.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dir = vi.hoisted(() => ({ sure: 'ok' as 'ok' | 'wait' | 'no', early: false, lost: false, ticks: 0 }));
/** Falscher PeerJS: Der Tischcode wird erst frei, wenn der Test es will */
const net = vi.hoisted(() => ({ open: null as (() => void) | null }));
vi.mock('../../src/net/peerlib', () => ({
  loadPeer: () => new Promise(() => undefined),
  peerLib: () => ({
    Peer: class {
      open = true;
      on(ev: string, fn: () => void) {
        if (ev === 'open') net.open = fn;
      }
      destroy() {}
    },
  }),
}));
vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/events', () => ({ leaveTable: vi.fn() }));
vi.mock('../../src/ui/feedback', () => ({
  showReject: vi.fn(),
  toast: vi.fn(),
  annLeft: () => 0,
  ANN: { busy: false },
}));
const said = vi.hoisted(() => new Set<string>());
vi.mock('../../src/net/beleg', () => ({ accSaid: (id: string) => said.has(id) }));
vi.mock('../../src/net/directory', () => ({
  dirTick: () => void dir.ticks++,
  dirNext: () => undefined,
  dirSure: () => dir.sure,
  dirEarly: () => dir.early,
  dirLost: () => dir.lost,
  // Ohne Server fragt niemand nach den Einsätzen, gegeben wird sofort (W124 prüfen einsatz-fehlt und einsatz-abend)
  dirAllowed: () => false,
  testMs: (ms: number) => ms,
}));

import { act } from '../../src/game/actions';
import { lobbyFromView } from '../../src/game/flow';
import { setOpenGuard } from '../../src/game/open-guard';
import { seatGuest, successorOf, takeSeat } from '../../src/game/seats';
import { addBot, addLog, newState, removePlayer } from '../../src/game/state';
import type { Action, State, View } from '../../src/game/types';
import { autoStart } from '../../src/net/autostart';
import { CALL } from '../../src/net/call';
import { H, hostCommit, hostResume, REJOIN_MS } from '../../src/net/host';
import { sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { leaveTable } from '../../src/ui/events';
import { showReject } from '../../src/ui/feedback';

type Msg = { t: string; e?: string; s?: View };
const conn = () => {
  const sent: Msg[] = [];
  return { open: true, sent, send: (m: Msg) => void sent.push(m), close: () => undefined, on: () => undefined };
};
const ANNA = 'p-00000000000a';
const BEN = 'p-00000000000b';
const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;
let st: State;
let conns: Record<string, ReturnType<typeof conn>>;

const ids = () => st.players.map((p) => p.id);
const bereit = () => st.players.filter((p) => p.ready).map((p) => p.id);
const running = () => !['lobby', 'over'].includes(st.phase);
/** Letzte Ansicht dieses Gasts */
const seen = (id: string): View => conns[id].sent.filter((m) => m.t === 'state').at(-1)!.s!;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
async function go(id: string, a: Action): Promise<void> {
  expect(act(st, id, a)).toBeNull();
  hostCommit();
  await wait(0);
}
function sit(id: string, name: string): void {
  expect(seatGuest(st, id, name)).toEqual({ id });
  const i = st.players.length - 1;
  Object.assign(st.players[i], { online: true, acc: ACC(i), sl: String(i).repeat(32), since: 10 + i });
  conns[id] = conn();
  H.conns.set(id, conns[id] as unknown as DataConnection);
  H.keys[id] = 'k-' + id;
}
/** Partie vorbei, mit Zeremonie: Anna ist der Shithead */
async function over(): Promise<void> {
  st.phase = 'over';
  st.game = 'shithead';
  addLog(st, { k: 'shend', p: ANNA } as never);
  hostCommit();
  await wait(0);
}

beforeEach(async () => {
  vi.useFakeTimers();
  dir.sure = 'ok';
  dir.early = false;
  dir.lost = false;
  said.clear();
  dir.ticks = 0;
  conns = {};
  vi.mocked(leaveTable).mockClear();
  vi.mocked(showReject).mockClear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hostname: 'localhost' });
  setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null });
  st = newState('h', 'Host');
  expect(act(st, 'h', { type: 'rules', rules: { open: true, fill: false, stake: 400 } })).toBeNull();
  Object.assign(st.players[0], { acc: ACC(0), sl: 'f'.repeat(32), since: 1 });
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE' });
  Object.assign(H, { st, live: true, keys: {}, alias: {}, conns: new Map(), commitN: st.n, call: null, goAt: 0 });
  sit(ANNA, 'Anna');
  sit(BEN, 'Ben');
  st.game = 'schnautz';
  hostCommit();
  await wait(0);
});
afterEach(async () => {
  H.st = null;
  await wait(1000);
  H.live = false;
  setOpenGuard(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Alle bereit', () => {
  it('es geht sofort los, auch wenn der Gastgeber als Letzter tippt', async () => {
    await go(ANNA, { type: 'ready' });
    await go(BEN, { type: 'ready' });
    await go('h', { type: 'start' });
    await wait(0);
    expect(running()).toBe(true);
    expect(st.solo).toBeUndefined();
    expect(H.call).toBeNull();
    expect(seen(ANNA).call).toBeUndefined();
    expect(dir.ticks).toBeGreaterThan(0);
  });

  /** Alle Gäste weg, dafür eine KI */
  const alone = (): void => {
    for (const id of [ANNA, BEN]) H.conns.delete(id);
    st.players = st.players.filter((p) => p.id === 'h');
    expect(addBot(st)).toBeNull();
  };

  it('allein mit KI geht es per Knopf sofort los, auch ohne Verzeichnis, denn gesetzt wird nicht', async () => {
    alone();
    dir.sure = 'no';
    await go('h', { type: 'start' });
    await wait(0);
    expect(running()).toBe(true);
    expect(st.solo).toBe(st.evening!.starts);
    expect(st.players.map((p) => !!p.bot)).toEqual([false, true]);
    expect(H.call).toBeNull();
    expect(showReject).not.toHaveBeenCalled();
    expect(leaveTable).not.toHaveBeenCalled();
  });

  it('allein mit KI geht es nach dem Countdown von „Gleich spielen“ los', async () => {
    alone();
    autoStart(5000);
    await wait(4900);
    expect(st.phase).toBe('lobby');
    await wait(700);
    expect(running()).toBe(true);
    expect(showReject).not.toHaveBeenCalled();
  });

  it('allein mit KI geht es mit „Neue Partie“ weiter, ohne den Tipp läuft nichts gegen den Gastgeber', async () => {
    alone();
    await over();
    st.players.forEach((p) => (p.ready = !!p.bot));
    hostCommit();
    await wait(300_000);
    expect(st.phase).toBe('over');
    expect(leaveTable).not.toHaveBeenCalled();
    await go('h', { type: 'ready' });
    await wait(600);
    expect(running()).toBe(true);
  });

  it('ganz allein ohne KI beginnt nichts, er bleibt bereit und bekommt keine Meldung', async () => {
    alone();
    st.players.length = 1;
    await go('h', { type: 'start' });
    await wait(120_000);
    expect(st.phase).toBe('lobby');
    expect(bereit()).toEqual(['h']);
    expect(H.call).toBeNull();
    expect(showReject).not.toHaveBeenCalled();
    // Holt er sich KIs dazu, geht es nicht schon mit der ersten los
    await go('h', { type: 'addbot' });
    await wait(60_000);
    await go('h', { type: 'addbot' });
    await wait(60_000);
    expect([st.phase, st.players.length]).toEqual(['lobby', 3]);
    expect(bereit()).not.toContain('h');
    await go('h', { type: 'start' });
    await wait(0);
    expect(running()).toBe(true);
  });

  it('nimmt er sein „Bereit“ selbst zurück und holt dann eine KI, startet schon der erste Tipp', async () => {
    alone();
    st.players.length = 1;
    await go('h', { type: 'start' });
    await wait(1000);
    await go('h', { type: 'ready', off: true });
    await wait(1000);
    expect(bereit()).toEqual([]);
    await go('h', { type: 'addbot' });
    await go('h', { type: 'start' });
    await wait(0);
    expect(running()).toBe(true);
  });

  it('nach einer Partie allein geht es mit einem Gast wieder um Coins', async () => {
    alone();
    await go('h', { type: 'start' });
    await wait(0);
    const solo = st.evening!.starts;
    expect(st.solo).toBe(solo);
    await go('h', { type: 'tolobby' });
    sit('p-00000000000c', 'Cem');
    await go('p-00000000000c', { type: 'ready' });
    dir.sure = 'wait';
    await go('h', { type: 'start' });
    await wait(600);
    // Zu zweit zählt die Bestätigung wieder
    expect(st.phase).toBe('lobby');
    dir.sure = 'ok';
    await wait(600);
    expect(running()).toBe(true);
    expect(st.evening!.starts).toBeGreaterThan(solo);
    expect(st.solo).toBe(solo);
  });

  it('wartet auf die Bestätigung des Verzeichnisses', async () => {
    dir.sure = 'wait';
    for (const id of [ANNA, BEN, 'h']) await go(id, { type: 'ready' });
    await wait(5000);
    expect(st.phase).toBe('lobby');
    // Alle sehen, dass niemand mehr fehlt
    expect(seen(ANNA).call).toEqual({ ms: 0, wait: [] });
    dir.sure = 'ok';
    await wait(600);
    expect(running()).toBe(true);
    expect(seen(ANNA).call).toBeUndefined();
    expect(showReject).not.toHaveBeenCalled();
  });

  it.each(['no', 'wait'] as const)(
    'kommt keine (%s), erfährt der Gastgeber es und ist nicht mehr bereit',
    async (sure) => {
      dir.sure = sure;
      for (const id of [ANNA, BEN, 'h']) await go(id, { type: 'ready' });
      await wait(CALL.confirm + 600);
      expect(st.phase).toBe('lobby');
      expect(showReject).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ e: 'stake.dir' }), 'start');
      expect(bereit()).toEqual([ANNA, BEN]);
    },
  );
});

describe('Gäste fehlen', () => {
  it('nach 20 Sekunden sind sie raus, ohne Sperre, dann ist der Tisch 10 Sekunden offen und es geht los', async () => {
    await go(ANNA, { type: 'ready' });
    await go('h', { type: 'start' });
    expect(seen(ANNA).call).toEqual({ ms: CALL.guest, wait: [BEN] });
    await wait(CALL.guest - 600);
    expect(ids()).toContain(BEN);
    await wait(700);
    expect(ids()).toEqual(['h', ANNA]);
    expect(conns[BEN].sent.at(-1)).toMatchObject({ t: 'reject', e: 'seat.slow' });
    expect(st.ban ?? []).toEqual([]);
    expect(H.keys).toEqual({ [ANNA]: 'k-' + ANNA });
    expect(st.log.at(-1)).toMatchObject({ k: 'kick', to: BEN, out: 'Ben', slow: true });
    expect(seen(ANNA).call).toBeUndefined();
    expect(seen(ANNA).next).toBeGreaterThan(CALL.open - 1000);
    await wait(CALL.open - 600);
    expect(st.phase).toBe('lobby');
    await wait(1200);
    expect(running()).toBe(true);
    expect(H.goAt).toBe(0);
    // Ben darf wieder dazu, sobald die Partie vorbei ist
    st.phase = 'lobby';
    expect(seatGuest(st, 'p-0000000000ff', 'Ben')).toEqual({ id: 'p-0000000000ff' });
  });

  it('wer später kommt, hat seine eigenen 20 Sekunden, alle zusammen höchstens 60', async () => {
    await go(ANNA, { type: 'ready' });
    await go('h', { type: 'start' });
    await wait(15_000);
    sit('p-00000000000c', 'Cem');
    hostCommit();
    await wait(0);
    // Jeder sieht seine eigene Frist, wer bereit ist, die letzte
    expect(seen(BEN).call!.ms).toBe(5000);
    expect(seen('p-00000000000c').call!.ms).toBe(CALL.guest);
    expect(seen(ANNA).call).toEqual({ ms: CALL.guest, wait: [BEN, 'p-00000000000c'] });
    await wait(5600);
    expect(ids()).toEqual(['h', ANNA, 'p-00000000000c']);
    await wait(12_000);
    sit('p-00000000000d', 'Dora');
    hostCommit();
    await wait(13_000);
    sit('p-00000000000e', 'Edda');
    hostCommit();
    await wait(0);
    expect(seen('p-00000000000e').call!.ms).toBeLessThan(CALL.guests - 45_000 + 1);
    await wait(15_000);
    expect(ids()).toEqual(['h', ANNA]);
    // Die 60 Sekunden sind um: ohne weitere Pause los
    expect(running()).toBe(true);
  });

  it('neue Leute kommen herein, solange „Bereit“ noch zu schaffen ist, aus der Liste länger als per Code', async () => {
    await go(ANNA, { type: 'ready' });
    expect(H.lastIn).toBeNull();
    const t = Date.now();
    await go('h', { type: 'start' });
    expect(H.lastIn).toEqual([t + 45_000, t + 52_000]);
    // Auch nach dem ersten Rauswurf gilt das feste Ende weiter, die zehn Sekunden zum Nachrücken passen hinein
    await wait(CALL.guest + 600);
    expect(H.goAt).toBeGreaterThan(0);
    expect(H.lastIn).toEqual([t + 45_000, t + 52_000]);
    await wait(CALL.open + 1200);
    expect(running()).toBe(true);
    expect(H.lastIn).toBeNull();
  });

  it('wird jemand rechtzeitig bereit, geht es gleich los und niemand fliegt', async () => {
    await go(ANNA, { type: 'ready' });
    await go('h', { type: 'start' });
    await wait(10_000);
    await go(BEN, { type: 'ready' });
    await wait(0);
    expect(running()).toBe(true);
    expect(ids()).toEqual(['h', ANNA, BEN]);
  });

  it('fliegen alle, wartet der Gastgeber allein weiter, der Nächste bekommt wieder volle 20 Sekunden', async () => {
    await go('h', { type: 'start' });
    await wait(90_000);
    expect(ids()).toEqual(['h']);
    expect(st.phase).toBe('lobby');
    expect(H.goAt).toBe(0);
    sit('p-00000000000c', 'Cem');
    hostCommit();
    await wait(0);
    expect(seen('p-00000000000c').call).toEqual({ ms: CALL.guest, wait: ['p-00000000000c'] });
  });

  it('fliegen alle und eine KI sitzt da, ist der Tisch 10 Sekunden offen, dann geht es mit ihr los', async () => {
    expect(addBot(st)).toBeNull();
    await go('h', { type: 'start' });
    await wait(CALL.guest + 600);
    expect(st.players.map((p) => !!p.bot)).toEqual([false, true]);
    expect(H.goAt).toBeGreaterThan(Date.now() + CALL.open - 1200);
    await wait(CALL.open - 1200);
    expect(st.phase).toBe('lobby');
    // Kommt in der Zeit jemand, bekommt er seine vollen 20 Sekunden und es wird ohne ihn nichts gestartet
    sit('p-00000000000c', 'Cem');
    hostCommit();
    await wait(0);
    expect(seen('p-00000000000c').call).toMatchObject({ wait: ['p-00000000000c'] });
    await wait(5000);
    expect(st.phase).toBe('lobby');
    await go('p-00000000000c', { type: 'ready' });
    await wait(600);
    expect(running()).toBe(true);
  });

  it('fliegen alle und niemand kommt nach, geht es nach den 10 Sekunden mit der KI los', async () => {
    expect(addBot(st)).toBeNull();
    await go('h', { type: 'start' });
    await wait(CALL.guest + CALL.open + 1800);
    expect(running()).toBe(true);
    expect(st.players.map((p) => !!p.bot)).toEqual([false, true]);
  });

  it('nach der Partie erst nach der Zeremonie, dann über die Lobby, wer bereit ist, bleibt es', async () => {
    expect(addBot(st)).toBeNull();
    await over();
    st.players.forEach((p) => (p.ready = !!p.bot));
    await go(ANNA, { type: 'ready' });
    await go('h', { type: 'force' });
    expect(H.call).toBeNull();
    await wait(3000);
    expect(H.call).toBeNull();
    await wait(CALL.guest - 1000);
    expect(st.phase).toBe('over');
    expect(seen(ANNA).call?.wait).toEqual([BEN]);
    await wait(12_000);
    expect(st.phase).toBe('lobby');
    expect(ids().slice(0, 2)).toEqual(['h', ANNA]);
    // Die KI nicht, sonst erbte es, wer sich auf ihren Platz setzt
    expect(st.players[2].bot).toBe(true);
    expect(bereit()).toEqual(['h', ANNA]);
  });
});

describe('Das Konto ist noch nicht beantwortet (2.30)', () => {
  const CEM = 'p-00000000000c';
  /** Cem kommt dazu, sein Konto steht noch nicht am Platz */
  async function cem(): Promise<void> {
    for (const id of [ANNA, BEN]) await go(id, { type: 'ready' });
    sit(CEM, 'Cem');
    delete st.players.at(-1)!.acc;
    await go('h', { type: 'start' });
  }

  it('Die Frist beginnt mit der Antwort, bis dahin zeigt niemand eine Uhr', async () => {
    await cem();
    expect([H.call, seen(ANNA).call]).toEqual([null, undefined]);
    // Neue Leute kommen trotzdem nur, solange „Bereit“ noch zu schaffen ist
    expect(H.lastIn).not.toBeNull();
    await wait(4000);
    expect(H.call).toBeNull();
    await go(CEM, { type: 'acc', id: ACC(7) });
    expect(seen(CEM).call).toEqual({ ms: CALL.guest, wait: [CEM] });
    await wait(CALL.guest - 600);
    expect(ids()).toContain(CEM);
    await wait(700);
    expect(ids()).not.toContain(CEM);
  });

  it('Auch ein Nein ist eine Antwort', async () => {
    await cem();
    await wait(4000);
    said.add(CEM);
    await wait(500);
    expect(seen(CEM).call!.ms).toBeGreaterThan(CALL.guest - 600);
    await wait(CALL.guest);
    expect(ids()).not.toContain(CEM);
  });

  it('Ohne Antwort beginnt sie nach 15 Sekunden, das Konto danach verlängert nichts', async () => {
    await cem();
    await wait(CALL.proof - 600);
    expect(H.call).toBeNull();
    await wait(1100);
    expect(H.call).toEqual({ [CEM]: expect.any(Number) as number });
    await wait(10_000);
    const due = H.call![CEM];
    await go(CEM, { type: 'acc', id: ACC(7) });
    expect(H.call![CEM]).toBe(due);
    await wait(CALL.guest - 10_000 + 600);
    expect(ids()).not.toContain(CEM);
  });

  it('Die 60 Sekunden für alle gelten weiter, auch wer kurz vor Schluss aus der Liste kommt', async () => {
    const t = Date.now();
    const at = (ms: number) => wait(t + ms - Date.now());
    await go(ANNA, { type: 'ready' });
    await go('h', { type: 'start' });
    // Immer fehlt noch jemand, sonst ginge es vorher los
    await at(19_000);
    sit(CEM, 'Cem');
    hostCommit();
    await at(38_000);
    sit('p-00000000000d', 'Dora');
    hostCommit();
    await at(CALL.guests - CALL.byList - 500);
    expect(ids()).toEqual(['h', ANNA, 'p-00000000000d']);
    sit('p-00000000000e', 'Edda');
    delete st.players.at(-1)!.acc;
    hostCommit();
    await at(CALL.guests - 600);
    expect(ids()).toContain('p-00000000000e');
    await at(CALL.guests + 600);
    expect(ids()).toEqual(['h', ANNA]);
  });
});

describe('Gastgeber fehlt', () => {
  it('solange niemand bereit ist, läuft nichts', async () => {
    await wait(300_000);
    expect(leaveTable).not.toHaveBeenCalled();
    expect(H.call).toBeNull();
    expect(ids()).toHaveLength(3);
  });

  it('in der Lobby 60 Sekunden, jeder Tipp und jeder neue Gast stellt sie zurück', async () => {
    await go(ANNA, { type: 'ready' });
    expect(seen(ANNA).call).toEqual({ ms: CALL.lobby, wait: ['h'] });
    await wait(50_000);
    await go('h', { type: 'rules', rules: { turnSecs: 30 } });
    expect(seen(ANNA).call!.ms).toBe(CALL.lobby);
    await wait(50_000);
    sit('p-00000000000c', 'Cem');
    hostCommit();
    await wait(0);
    expect(seen(ANNA).call!.ms).toBe(CALL.lobby);
    // Was andere tun, stellt nichts zurück
    await wait(30_000);
    await go(BEN, { type: 'ready' });
    expect(seen(ANNA).call!.ms).toBeLessThanOrEqual(30_000);
    expect(leaveTable).not.toHaveBeenCalled();
    await wait(30_600);
    expect(leaveTable).toHaveBeenCalledExactlyOnceWith('slow');
    expect(ids()).toHaveLength(4);
  });

  it('Kommen und Gehen verlängert sie höchstens auf 3 Minuten seit dem letzten Tipp des Gastgebers', async () => {
    await go(ANNA, { type: 'ready' });
    const neu = async (n: number) => {
      await wait(40_000);
      if (n % 2) sit('p-00000000000c', 'Cem');
      else st.players.pop();
      hostCommit();
      await wait(0);
    };
    await neu(1);
    // Ein eigener Tipp stellt auch die drei Minuten zurück
    await go('h', { type: 'rules', rules: { turnSecs: 30 } });
    for (const n of [2, 3, 4]) {
      await neu(n);
      expect(seen(ANNA).call!.ms, String(n)).toBe(CALL.lobby);
    }
    await neu(5);
    expect(seen(ANNA).call!.ms).toBe(20_000);
    expect(leaveTable).not.toHaveBeenCalled();
    await wait(20_600);
    expect(leaveTable).toHaveBeenCalledExactlyOnceWith('slow');
  });

  it('Setzt sich jemand auf einen KI-Platz, war das kein Tipp des Gastgebers, eine neue KI schon', async () => {
    // Offen sitzen höchstens 6: Gastgeber, Anna, drei KIs für die Übernahmen und am Ende eine neue
    removePlayer(st, BEN);
    await go('h', { type: 'rules', rules: { seats: 6 } });
    for (let i = 0; i < 3; i++) expect(addBot(st)).toBeNull();
    await go(ANNA, { type: 'ready' });
    const ki = () => st.players.find((p) => p.bot)!.id;
    for (const ms of [CALL.lobby, CALL.lobby, 30_000]) {
      await wait(50_000);
      takeSeat(st, ki(), 'Neu');
      hostCommit();
      await wait(0);
      expect(seen(ANNA).call!.ms).toBe(ms);
    }
    expect(addBot(st)).toBeNull();
    hostCommit();
    await wait(0);
    expect(seen(ANNA).call!.ms).toBe(CALL.lobby);
    expect(leaveTable).not.toHaveBeenCalled();
  });

  it('nach der Partie 30 Sekunden ab Ende der Zeremonie, dann übernimmt aus der Lobby der erste Bereite', async () => {
    await over();
    st.players.forEach((p) => (p.ready = false));
    await go(BEN, { type: 'ready' });
    const quiet = 12_000;
    await wait(quiet);
    expect(seen(BEN).call!.wait).toEqual(['h']);
    expect(seen(BEN).call!.ms).toBeLessThanOrEqual(CALL.over);
    expect(leaveTable).not.toHaveBeenCalled();
    await wait(CALL.over);
    expect(leaveTable).toHaveBeenCalledExactlyOnceWith('slow');
    expect(st.phase).toBe('lobby');
    expect(bereit()).toEqual([BEN]);
    expect(successorOf(st)).toBe(BEN);
  });

  it('wird er bereit, läuft die Uhr der Gäste weiter wie nach seinem Tipp', async () => {
    await go(ANNA, { type: 'ready' });
    await wait(40_000);
    await go('h', { type: 'ready' });
    expect(seen(BEN).call).toEqual({ ms: CALL.guest, wait: [BEN] });
  });
});

describe('Nach einem Absturz', () => {
  /** Anna übernimmt aus ihrer letzten Ansicht, alle anderen suchen den Tisch noch */
  async function crash(): Promise<void> {
    const v = JSON.parse(JSON.stringify(seen(ANNA))) as View;
    expect(sanitizeView(v)).toBe(true);
    const now = Date.now();
    st = lobbyFromView(v, ANNA, now, now + REJOIN_MS);
    App.me = ANNA;
    Object.assign(H, { st, conns: new Map(), commitN: st.n, call: null });
    hostCommit();
    await wait(0);
  }
  /** Wie hostHello bei einer Rückkehr */
  async function back(id: string): Promise<void> {
    const p = st.players.find((x) => x.id === id)!;
    p.online = true;
    delete p.rejoin;
    H.conns.set(id, conns[id] as unknown as DataConnection);
    hostCommit();
    await wait(0);
  }

  it('hat, wer bereit war und spät zurückfindet, ab dann seine Frist, das Konto kommt nach und es geht los', async () => {
    await go(ANNA, { type: 'ready' });
    await go(BEN, { type: 'ready' });
    await crash();
    expect(bereit()).toEqual([ANNA, BEN]);
    expect(Object.keys(H.call!)).toEqual(['h', BEN]);
    await wait(19_000);
    await back(BEN);
    // Sein Konto fehlt noch, bis dahin läuft für ihn nichts (2.30), nur für den alten Gastgeber
    expect(H.call).toEqual({ h: expect.any(Number) as number });
    await wait(3000);
    // Der alte Gastgeber kam nicht zurück
    expect(ids()).toEqual([ANNA, BEN]);
    await go(BEN, { type: 'acc', id: ACC(2) });
    expect(bereit()).toEqual([ANNA, BEN]);
    await wait(CALL.open);
    expect(running()).toBe(true);
  });

  it('Solange der Server den Nachfolger nicht annimmt, fliegt niemand, der wieder da ist', async () => {
    await go(ANNA, { type: 'ready' });
    await go(BEN, { type: 'ready' });
    dir.early = true;
    await crash();
    await wait(5000);
    await back(BEN);
    // Wer nicht zurückkommt, räumt seinen Platz wie sonst auch
    await wait(REJOIN_MS);
    expect(ids()).toEqual([ANNA, BEN]);
    // Kein Countdown und kein festes Ende, solange nichts beginnen kann
    expect([H.goAt, H.lastIn]).toEqual([0, null]);
    await wait(50_000);
    expect([ids(), bereit(), H.call]).toEqual([[ANNA, BEN], [ANNA, BEN], null]);
    dir.early = false;
    // Ab jetzt zählt die Frist: Der Beweis hat 15 Sekunden, danach Ben seine 20
    await wait(CALL.proof - 1000);
    expect(H.call).toBeNull();
    await go(BEN, { type: 'acc', id: ACC(2) });
    expect(running()).toBe(true);
    expect(showReject).not.toHaveBeenCalled();
  });

  it('Wer nach der Wartezeit erst noch „Bereit“ tippen muss, hat dafür volle 20 Sekunden', async () => {
    await go(ANNA, { type: 'ready' });
    dir.early = true;
    await crash();
    await back(BEN);
    await wait(75_000);
    dir.early = false;
    await wait(1000);
    await go(BEN, { type: 'acc', id: ACC(2) });
    expect(seen(BEN).call).toEqual({ ms: CALL.guest, wait: [BEN] });
    expect(H.lastIn![0]).toBeGreaterThan(Date.now() + 40_000);
    await wait(CALL.guest - 600);
    expect(ids()).toContain(BEN);
  });

  it('Wer nicht zurückkommt, räumt den Platz auch, wenn der Herzschlag die Suchfrist zuerst löscht', async () => {
    await go(ANNA, { type: 'ready' });
    await go(BEN, { type: 'ready' });
    dir.early = true;
    await crash();
    await back(BEN);
    await wait(REJOIN_MS - 600);
    // Wie hostHeartbeat in host.ts
    delete st.players.find((p) => p.id === 'h')!.rejoin;
    await wait(1200);
    expect(ids()).toEqual([ANNA, BEN]);
  });

  it('Nach der Übernahme wartet auch auf den neuen Gastgeber noch niemand', async () => {
    await go(BEN, { type: 'ready' });
    dir.early = true;
    await crash();
    await back(BEN);
    await go(BEN, { type: 'acc', id: ACC(2) });
    await wait(70_000);
    expect(leaveTable).not.toHaveBeenCalled();
    dir.early = false;
    await wait(1000);
    expect(seen(BEN).call?.wait).toContain(ANNA);
  });

  it('wer gar nicht zurückkommt, ist nach der Suchfrist raus, nicht erst 20 Sekunden später', async () => {
    await go(ANNA, { type: 'ready' });
    await crash();
    await wait(REJOIN_MS - 600);
    expect(ids()).toHaveLength(3);
    await wait(1200);
    expect(ids()).toEqual([ANNA]);
  });
});

describe('Der Tisch hängt am Server (2.30)', () => {
  it('nach 3 Sekunden ohne Wort vom Server steht es in jeder Ansicht, nach 90 anders, danach ist es weg', async () => {
    dir.early = true;
    hostCommit();
    await wait(2000);
    expect(seen(ANNA)).not.toHaveProperty('hold');
    await wait(1600);
    expect([seen(ANNA).hold, seen(BEN).hold, seen(ANNA).call]).toEqual(['wait', 'wait', undefined]);
    await wait(80_000);
    expect(seen(ANNA).hold).toBe('wait');
    await wait(8000);
    expect(seen(ANNA).hold).toBe('long');
    dir.early = false;
    await wait(600);
    expect(seen(ANNA)).not.toHaveProperty('hold');
    expect(ids()).toHaveLength(3);
  });

  it('allein am Tisch wartet niemand', async () => {
    dir.early = true;
    for (const id of [ANNA, BEN]) expect(act(st, 'h', { type: 'kick', id })).toBeNull();
    hostCommit();
    await wait(20_000);
    expect(H.hold).toBeNull();
  });

  it('lehnt er den Tisch ab, gehen alle Gäste sofort mit dem wahren Grund, auch wer bereit war, ohne Sperre', async () => {
    await go(ANNA, { type: 'ready' });
    dir.lost = true;
    await wait(600);
    expect(ids()).toEqual(['h']);
    for (const id of [ANNA, BEN]) expect(conns[id].sent.at(-1)).toMatchObject({ t: 'reject', e: 'stake.table' });
    expect([st.ban ?? [], H.call]).toEqual([[], null]);
    // In der App verdeckt die Lobby den Toast des Verzeichnisses, deshalb hört es der Gastgeber als Absage
    expect(vi.mocked(showReject).mock.calls).toEqual([[{ e: 'stake.dir' }, 'start']]);
    // Der Gastgeber bleibt sitzen, auch er war nicht zu langsam
    await go('h', { type: 'ready' });
    await wait(120_000);
    expect(leaveTable).not.toHaveBeenCalled();
  });

  it.each([
    ['war er schon bereit', true],
    ['war er es noch nicht', false],
  ])('mit KIs am Tisch spielt der Gastgeber danach allein weiter, sobald er tippt, %s', async (_, vorher) => {
    expect(addBot(st)).toBeNull();
    if (vorher) await go('h', { type: 'start' });
    dir.lost = true;
    await wait(60_000);
    expect(st.players.map((p) => !!p.bot)).toEqual([false, true]);
    expect([st.phase, bereit().includes('h')]).toEqual(['lobby', false]);
    vi.mocked(showReject).mockClear();
    await go('h', { type: 'start' });
    await wait(0);
    expect(running()).toBe(true);
    expect(st.solo).toBe(st.evening!.starts);
    expect(showReject).not.toHaveBeenCalled();
  });

  it('nach der Partie erst, wenn die Zeremonie durch ist', async () => {
    dir.lost = true;
    await over();
    await wait(3000);
    expect([st.phase, ids().length]).toEqual(['over', 3]);
    await wait(30_000);
    expect([st.phase, ids()]).toEqual(['lobby', ['h']]);
    expect(conns[BEN].sent.at(-1)).toMatchObject({ t: 'reject', e: 'stake.table' });
  });
});

describe('Das Gerät des Gastgebers stand still (gesperrt, Anruf)', () => {
  it('niemand fliegt beim Aufwachen, die Uhren fangen neu an und gelten dann wieder', async () => {
    await go(ANNA, { type: 'ready' });
    await go('h', { type: 'ready' });
    await wait(18_000);
    // Kein Zeitgeber läuft, nur die Zeit vergeht
    vi.setSystemTime(Date.now() + 50_000);
    await wait(1000);
    expect(ids()).toEqual(['h', ANNA, BEN]);
    expect(H.call![BEN] - Date.now()).toBeGreaterThan(CALL.guest - 1500);
    await wait(CALL.guest);
    expect(ids()).toEqual(['h', ANNA]);
  });

  it('Bens „Bereit“ von unterwegs zählt noch, es geht mit allen los', async () => {
    await go(ANNA, { type: 'ready' });
    await go('h', { type: 'ready' });
    vi.setSystemTime(Date.now() + 25_000);
    await wait(500);
    await go(BEN, { type: 'ready' });
    await wait(500);
    expect(running()).toBe(true);
    expect(ids()).toHaveLength(3);
  });

  it('auch die Suchfrist nach dem Neuladen rückt mit, danach gilt der Rest', async () => {
    st.players.forEach((p) => (p.ready = true));
    hostResume({ code: 'ABCDE', me: 'h', name: 'Host', st, keys: H.keys, ts: Date.now() });
    net.open!();
    await wait(15_000);
    vi.setSystemTime(Date.now() + 30_000);
    await wait(REJOIN_MS - 16_000);
    expect(bereit()).toEqual(['h', ANNA, BEN]);
    await wait(2000);
    expect(ids()).toEqual(['h']);
    clearInterval(H.hb!);
    H.hb = null;
  });

  it('sperrt der Gastgeber immer wieder, enden die Uhren trotzdem, ohne laufende Uhr zählt es nicht', async () => {
    const nap = async () => {
      vi.setSystemTime(Date.now() + 6000);
      await wait(15_000);
    };
    // Noch niemand ist bereit
    for (let i = 0; i < 5; i++) await nap();
    await go(ANNA, { type: 'ready' });
    await go('h', { type: 'ready' });
    await wait(10_000);
    for (let i = 0; i < 2; i++) await nap();
    expect(ids()).toEqual(['h', ANNA, BEN]);
    await nap();
    expect(ids()).toEqual(['h', ANNA]);
  });

  it('fehlt er selbst, übernimmt deshalb irgendwann der erste Bereite', async () => {
    await go(ANNA, { type: 'ready' });
    for (let i = 0; i < 6; i++) {
      vi.setSystemTime(Date.now() + 6000);
      await wait(15_000);
    }
    expect(leaveTable).toHaveBeenCalledWith('slow');
  });

  it('auch das Warten auf die Bestätigung des Verzeichnisses nimmt ein Ende', async () => {
    dir.sure = 'wait';
    for (const id of [ANNA, BEN, 'h']) await go(id, { type: 'ready' });
    for (let i = 0; i < 6; i++) {
      vi.setSystemTime(Date.now() + 6000);
      await wait(15_000);
    }
    expect(showReject).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ e: 'stake.dir' }), 'start');
  });

  it('ein kurzer Aussetzer stellt nichts zurück', async () => {
    await go(ANNA, { type: 'ready' });
    await go('h', { type: 'ready' });
    await wait(17_000);
    vi.setSystemTime(Date.now() + 4000);
    await wait(500);
    expect(ids()).toEqual(['h', ANNA]);
  });
});

describe('Nach dem Neuladen', () => {
  it.each([
    ['lobby', false, 100],
    ['play', false, 400],
    ['over', false, 400],
    ['lobby', true, 400],
  ] as const)('Klingelstreich um 400 aus 2.40, %s, Übergabe %s: danach geht es um %i', (phase, keep, stake) => {
    st.players.forEach((p) => (p.ready = true));
    Object.assign(st, { game: 'glocke', phase });
    hostResume({ code: 'ABCDE', me: 'h', name: 'Host', st, keys: H.keys, ts: Date.now() }, keep);
    // Das Stück des Spiels lädt noch, danach soll hier kein Tisch mehr aufgehen
    App.code = '';
    expect(st.rules.stake).toBe(stake);
    // Bereit war man für den alten Einsatz
    expect(bereit()).toHaveLength(stake === 100 ? 0 : 3);
  });

  it.each(['lobby', 'over'] as const)(
    'zählt die Suchfrist erst, wenn der Tischcode wieder frei ist (%s)',
    async (phase) => {
      st.players.forEach((p) => (p.ready = true));
      st.phase = phase;
      hostResume({ code: 'ABCDE', me: 'h', name: 'Host', st, keys: H.keys, ts: Date.now() });
      await wait(REJOIN_MS + 40_000);
      expect(H.live).toBe(false);
      net.open!();
      await wait(REJOIN_MS - 1000);
      // Bis hierher hat niemand den Platz oder „Bereit“ verloren
      expect(bereit()).toEqual(['h', ANNA, BEN]);
      await wait(2000);
      expect(ids()).toEqual(['h']);
      clearInterval(H.hb!);
      H.hb = null;
    },
  );
});

it('ohne Einsatz läuft keine dieser Uhren', async () => {
  delete st.rules.stake;
  await go(ANNA, { type: 'ready' });
  await wait(120_000);
  expect(H.call).toBeNull();
  expect(leaveTable).not.toHaveBeenCalled();
  expect(ids()).toHaveLength(3);
});
