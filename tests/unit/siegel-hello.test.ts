/*
 * W101 am Draht: Das hello trägt das Siegel, nach einem Absturz dazu den Beweis, und der Gastgeber gibt an Tischen mit
 * Einsatz nur dagegen einen Platz her. Die Kryptografie selbst prüft tests/unit/siegel.test.ts.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));

import { APP_VERSION } from '../../src/content/version';
import { setOpenGuard } from '../../src/game/open-guard';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { G, sayHello } from '../../src/net/guest';
import { H, hostMsg } from '../../src/net/host';
import { ownSeal, sealProof } from '../../src/net/siegel';
import { App } from '../../src/ui/app';

type Msg = Record<string, unknown>;
const conn = () => {
  const sent: Msg[] = [];
  return { open: true, sent, send: (m: Msg) => void sent.push(m), close: () => undefined, on: () => undefined };
};
type Conn = ReturnType<typeof conn>;
const wire = (c: Conn): DataConnection => c as unknown as DataConnection;
const TOM = 'p-00000000000a';
/** Der Gastgeber von vor dem Absturz */
const OLD = 'h-00000000000c';
const ACC = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const seat = (id = TOM) => H.st!.players.find((p) => p.id === id);

/** Mia hat nach einem Absturz übernommen: kein Schlüssel bekannt, Tom noch weg */
function heir(stake?: number): State {
  const st = newState('h', 'Mia');
  addPlayer(st, TOM, 'Tom');
  Object.assign(st.rules, { open: true, fill: false, ...(stake ? { stake } : {}) });
  addPlayer(st, OLD, 'Ole');
  for (const id of [TOM, OLD]) Object.assign(seat0(st, id), { online: false, acc: ACC });
  return st;
}
const seat0 = (st: State, id = TOM) => st.players.find((p) => p.id === id)!;

/** Verbindung mit diesem Einmalwert, wie hostOpen ihn verschickt */
function dial(nonce = 'n-1'): Conn {
  const c = conn();
  H.info.set(wire(c), { seen: 0, chat: 0, replaced: false, nonce });
  return c;
}
const hello = (more: Msg): Msg => ({ t: 'hello', pid: TOM, key: 'k-neu', name: 'Tom', v: APP_VERSION, ac: 1, ...more });

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  vi.stubGlobal('location', { search: '' });
  for (const k of ['localStorage', 'sessionStorage'])
    vi.stubGlobal(k, {
      getItem: (x: string) => kept.get(k + x) ?? null,
      setItem: (x: string, v: string) => void kept.set(k + x, v),
      removeItem: (x: string) => void kept.delete(k + x),
    });
  setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null });
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE' });
  // Nicht live: hostCommit speichert und verschickt nichts
  Object.assign(H, { live: false, keys: {}, alias: {}, conns: new Map(), coins: new Set(), st: null });
});
afterEach(() => {
  setOpenGuard(null);
  H.st = null;
  vi.unstubAllGlobals();
});

describe('hello des Gasts', () => {
  const say = async (set: Partial<typeof G>): Promise<{ c: Conn; go: () => void }> => {
    const c = conn();
    Object.assign(App, { role: 'guest', me: TOM, name: 'Tom', key: 'k-neu', code: 'ABCDE' });
    let go = (): void => undefined;
    const dhP = new Promise<void>((r) => (go = r));
    Object.assign(G, { conn: c, ever: false, adopt: false, ot: false, nonce: '', helloTo: null, dhP }, set);
    return { c, go };
  };

  it('wartet auf das Siegel, auch wenn die Gerätekennung schon da ist', async () => {
    const { c, go } = await say({ dh: 'ab'.repeat(8), sl: '' });
    sayHello();
    expect(c.sent).toEqual([]);
    G.sl = 'c'.repeat(32);
    go();
    await vi.waitFor(() => expect(c.sent).toHaveLength(1));
    expect(c.sent[0]).toMatchObject({ t: 'hello', dh: 'ab'.repeat(8), sl: 'c'.repeat(32) });
    expect(c.sent[0]).not.toHaveProperty('sg');
    // W100: Nur mit Konto (Befehl account der App) steht `ac` dabei
    expect(c.sent[0]).not.toHaveProperty('ac');
    // 2.30: Dann wartet es auf den Einmalwert und trägt den Beweis zum Siegel
    App.coins = true;
    G.nonce = 'n-1';
    sayHello();
    App.coins = false;
    await vi.waitFor(() => expect(c.sent).toHaveLength(2));
    expect(c.sent[1]).toMatchObject({ t: 'hello', ac: 1, key: 'k-neu', sg: expect.any(String) as string });
  });

  it('wartet nur einmal, ohne Siegel geht es trotzdem hinaus', async () => {
    const { c, go } = await say({ dh: 'ab'.repeat(8), sl: '' });
    sayHello();
    go();
    await vi.waitFor(() => expect(c.sent).toHaveLength(1));
    expect(c.sent[0]).not.toHaveProperty('sl');
  });

  it('reißt die Verbindung beim Laden ab, wartet auch die nächste, die alte meldet sich nicht mehr', async () => {
    const { c, go } = await say({ dh: 'ab'.repeat(8), sl: '' });
    sayHello();
    const c2 = conn();
    G.conn = c2 as unknown as typeof G.conn;
    sayHello();
    await new Promise((r) => setTimeout(r, 20));
    expect(c2.sent).toEqual([]);
    G.sl = 'c'.repeat(32);
    go();
    await vi.waitFor(() => expect(c2.sent).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(c2.sent).toEqual([expect.objectContaining({ t: 'hello', sl: 'c'.repeat(32) })]);
    expect(c.sent).toEqual([]);
  });

  it('legt für den alten Platz nach einem Absturz den Beweis bei, passend zum Einmalwert', async () => {
    const { c } = await say({ dh: 'ab'.repeat(8), sl: await ownSeal(), adopt: true, nonce: 'n-7' });
    sayHello();
    await vi.waitFor(() => expect(c.sent).toHaveLength(1));
    expect(c.sent[0]).toMatchObject({ key: 'k-neu', sl: G.sl });
    const p = c.sent[0] as { pk: string; sg: string };
    const { provenSeal } = await import('../../src/net/siegel');
    expect(await provenSeal(p.pk, p.sg, 'n-7', 'ABCDE', TOM)).toBe(G.sl);
  });
});

describe('Gastgeber an einem Tisch mit Einsatz', () => {
  it('weist ein hello ohne Siegel ab, ein krummes ebenso', () => {
    H.st = heir(400);
    for (const sl of [undefined, 'kaputt', 7]) {
      const c = dial();
      hostMsg(wire(c), hello({ pid: 'p-0000000000ff', name: 'Neu', sl }));
      expect(c.sent.map((m) => m.e)).toEqual(['open.device']);
    }
    // Aus dem Browser: weder Siegel noch Konto, der Grund ist die App
    const web = dial();
    hostMsg(wire(web), hello({ pid: 'p-0000000000ff', name: 'Neu', ac: undefined }));
    expect(web.sent.map((m) => m.e)).toEqual(['stake.app']);
    expect(H.st.players).toHaveLength(3);
  });

  it('W100: ohne Konto kommt niemand neu dazu, wer schon einen Platz hat, bleibt', () => {
    H.st = heir(400);
    const sl = 'd'.repeat(32);
    const web = dial();
    hostMsg(wire(web), hello({ pid: 'p-0000000000ff', name: 'Web', sl, ac: undefined }));
    expect(web.sent.map((m) => m.e)).toEqual(['stake.app']);
    expect(H.st.players).toHaveLength(3);
    // Nach dem Neuladen meldet sich der Gast, bevor die App ihr Konto genannt hat
    H.keys[TOM] = 'k-neu';
    const back = dial('n-2');
    hostMsg(wire(back), hello({ sl, ac: undefined }));
    expect(back.sent[0]).toMatchObject({ t: 'welcome', pid: TOM });
  });

  it('W100: kurz vor dem Ende der Uhr kommt niemand Neues mehr herein, aus der Liste etwas länger', () => {
    const now = Date.now();
    const try1 = (lastIn: typeof H.lastIn, more: Msg = {}) => {
      H.st = heir(400);
      H.lastIn = lastIn;
      const c = dial();
      hostMsg(wire(c), hello({ pid: 'p-0000000000ff', name: 'Neu', sl: 'd'.repeat(32), ...more }));
      H.lastIn = null;
      return c.sent.map((m) => m.e ?? m.t);
    };
    const late: [number, number] = [now - 1000, now + 60_000];
    expect(try1(null)).toEqual(['welcome']);
    expect(try1([now + 60_000, now + 60_000])).toEqual(['welcome']);
    expect(try1(late)).toEqual(['stake.soon']);
    expect(try1(late, { ot: 1 })).toEqual(['welcome']);
    expect(try1([now - 9000, now - 1000], { ot: 1 })).toEqual(['stake.soon']);
    // Wer schon einen Platz hat, kommt immer zurück
    H.keys[TOM] = 'k-neu';
    expect(try1([0, 0], { pid: TOM, name: 'Tom' })).toEqual(['welcome']);
  });

  it('W100: ohne Einsatz merkt sich der Gastgeber, wer ein Konto dabei hat', () => {
    H.st = heir();
    const say = (n: number, more: Msg) =>
      hostMsg(wire(dial(`n-${n}`)), hello({ pid: `p-00000000000${n}`, key: `k-${n}`, name: `Gast ${n}`, ...more }));
    say(1, {});
    say(2, { ac: undefined });
    expect([...H.coins]).toEqual(['p-000000000001']);
  });

  it('W100: nimmt „Bereit“ auch vom Gast an und zurück', () => {
    H.st = heir(400);
    const c = dial();
    hostMsg(wire(c), hello({ pid: 'p-0000000000ff', name: 'Neu', sl: 'd'.repeat(32) }));
    const say = (a: Msg) => hostMsg(wire(c), { t: 'act', a });
    say({ type: 'ready' });
    expect(c.sent.at(-1)).toMatchObject({ t: 'err', e: 'stake.noAcc', act: 'ready' });
    // Das Konto kommt erst mit dem Beweis an den Platz (tests/unit/beleg.test.ts)
    seat('p-0000000000ff')!.acc = ACC.replace('0a1b', 'ffff');
    say({ type: 'ready' });
    expect(seat('p-0000000000ff')?.ready).toBe(true);
    say({ type: 'ready', off: true });
    expect(seat('p-0000000000ff')?.ready).toBe(false);
  });

  it('merkt sich das Siegel am neuen Platz', () => {
    H.st = heir(400);
    const c = dial();
    hostMsg(wire(c), hello({ pid: 'p-0000000000ff', name: 'Neu', sl: 'd'.repeat(32) }));
    expect(c.sent.map((m) => m.t)).toEqual(['welcome']);
    expect(seat('p-0000000000ff')?.sl).toBe('d'.repeat(32));
  });

  it.each([
    [TOM, 'Tom'],
    [OLD, 'Ole'],
  ])(
    'gibt %s nur gegen den Beweis zurück, Platz-ID, Name und abgeschriebenes Siegel reichen nicht',
    async (pid, name) => {
      const st = (H.st = heir(400));
      const sl = await ownSeal();
      seat0(st, pid).sl = sl;
      const thief = dial();
      hostMsg(wire(thief), hello({ pid, name, sl }));
      expect(thief.sent.map((m) => m.e)).toEqual(['seat.taken']);
      // Beweis von einer anderen Verbindung weitergereicht
      const relay = dial('n-2');
      hostMsg(wire(relay), hello({ pid, name, sl, ...(await sealProof('n-1', 'ABCDE', pid)) }));
      await vi.waitFor(() => expect(relay.sent.map((m) => m.e)).toEqual(['seat.taken']));
      expect(seat(pid)).toMatchObject({ online: false, sl, acc: ACC });
      const owner = dial('n-3');
      hostMsg(wire(owner), hello({ pid, name, sl, ...(await sealProof('n-3', 'ABCDE', pid)) }));
      await vi.waitFor(() => expect(owner.sent[0]).toMatchObject({ t: 'welcome', pid }));
      expect(seat(pid)).toMatchObject({ online: true, sl, acc: ACC });
      expect(H.keys[pid]).toBe('k-neu');
    },
  );

  it('ohne Einsatz bleibt es bei Platz und Name', () => {
    H.st = heir();
    const c = dial();
    hostMsg(wire(c), hello({}));
    expect(c.sent[0]).toMatchObject({ t: 'welcome', pid: TOM });
  });
});
