/*
 * Leitungen beim echten Gastgeber (src/net/host.ts): Wer still verschwindet, abreißt, geht oder zurückkommt, verliert
 * dadurch weder Platz noch Karten, und kein Fehler im Netz macht den Tisch zu. PeerJS ist nachgebaut (draht-hilfe.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flush, Leitung, peers, speicher, uhren, wait, type Msg, type PeerNachbau } from './draht-hilfe';

vi.mock('../../src/net/peerlib', async () => (await import('./draht-hilfe')).peerlib);
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/net/tablock', async (orig) => ({
  ...(await orig<object>()),
  browserLocks: () => null,
  tryHostLock: async () => true,
  releaseHostLock: vi.fn(),
}));
vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/start', () => ({ renderResume: vi.fn(), showStartError: vi.fn(), endInvite: vi.fn() }));
vi.mock('../../src/ui/events', () => ({ leaveTable: vi.fn(), leaveDone: vi.fn() }));
vi.mock('../../src/ui/feedback', () => ({
  showReject: vi.fn(),
  toast: vi.fn(),
  annLeft: () => 0,
  ANN: { busy: false },
}));

import { loadTaunts } from '../../src/content/taunt-pots';
import { NET_TEXT } from '../../src/content/texts/ui-core';
import { APP_VERSION } from '../../src/content/version';
import { act } from '../../src/game/actions';
import { outSeat } from '../../src/game/seats';
import { pIdx } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { BOTS, resetBots } from '../../src/net/bots';
import { G, guestStop } from '../../src/net/guest';
import { H, hostCancel, hostClose, hostCommit, hostNew, hostResume, initHostTabs } from '../../src/net/host';
import { CLOCK } from '../../src/net/clock';
import { FAST } from '../../src/net/pace';
import type { SavedHost } from '../../src/net/protocol';
import { App } from '../../src/ui/app';
import { gameMissing, loadGame } from '../../src/ui/game-ui';
import { setNet, setWait } from '../../src/ui/screens';
import { showStartError } from '../../src/ui/start';

const BEN = 'p-00000000000b';
const MIA = 'p-00000000000a';
let kept: Map<string, string>;
const st = (): State => H.st!;
const seat = (id = BEN) => st().players.find((p) => p.id === id);
const ids = () => st().players.map((p) => p.id);
/** Der Peer mit dem Tischcode, zuletzt aufgebaut */
const tisch = (): PeerNachbau => peers.filter((p) => p.id).at(-1)!;
const saved = (): SavedHost | null => JSON.parse(kept.get('schnautz:host') ?? 'null') as SavedHost | null;

function anruf(): Leitung {
  const l = new Leitung();
  tisch().emit('connection', l);
  return l;
}
/** Ein Gast mit frischem Schlüssel meldet sich an */
async function kommt(name: string, pid: string, key = `k-${pid}`): Promise<Leitung> {
  const l = anruf();
  l.hoert({ t: 'hello', pid, key, name, v: APP_VERSION });
  await flush();
  return l;
}
const abgelehnt = (l: Leitung) => l.von('reject').map((m) => m.e);
/** Bleibt `ms` lang mit einem Ping alle 4 Sekunden da */
async function bleibt(ms: number, ...ls: Leitung[]): Promise<void> {
  for (let t = 0; t < ms; t += 4000) {
    ls.forEach((l) => l.hoert({ t: 'ping' }));
    await wait(4000);
  }
}
async function spielt(): Promise<void> {
  st().rules.turnSecs = 0;
  expect(act(st(), App.me, { type: 'game', game: 'schnautz' })).toBeNull();
  expect(act(st(), App.me, { type: 'start' })).toBeNull();
  hostCommit();
  await flush();
  expect(st().hands[BEN]).toHaveLength(3);
}

beforeEach(async () => {
  uhren();
  peers.length = 0;
  kept = speicher();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.mocked(showStartError).mockClear();
  vi.mocked(setNet).mockClear();
  BOTS.hold = true;
  hostNew('Lena');
  st().rules.fill = false;
  tisch().auf();
  await flush();
});
afterEach(async () => {
  guestStop();
  for (const x of [H, G]) {
    if (x.hb) clearInterval(x.hb);
    x.hb = null;
  }
  H.live = false;
  H.st = null;
  App.role = null;
  resetBots();
  BOTS.hold = false;
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Aufmachen ohne Vermittlungsserver (H3)', () => {
  const satz = () => vi.mocked(setWait).mock.calls.at(-1)?.[0];
  const netz = () => vi.mocked(setNet).mock.calls.at(-1)?.[0];

  it('nennt nach 8 s den Grund, auch über neue Versuche hinweg, und geht dann von selbst auf', async () => {
    hostNew('Lena');
    expect(satz()).toBe(NET_TEXT.build);
    await wait(7900);
    expect(satz()).toBe(NET_TEXT.build);
    await wait(200);
    expect(satz()).toBe(NET_TEXT.noServer);
    expect(netz()).toBe('reconnecting');
    // PeerJS gibt auf, der nächste Versuch beginnt: Der Satz bleibt stehen
    const alt = tisch();
    alt.destroyed = true;
    alt.emit('error', { type: 'network' });
    await wait(3100);
    expect(tisch()).not.toBe(alt);
    expect(satz()).toBe(NET_TEXT.noServer);
    expect(netz()).toBe('reconnecting');
    tisch().auf();
    await flush();
    expect(netz()).toBe('online');
    expect(H.live).toBe(true);
  });

  it('schweigt, wenn der Server antwortet, und beim nächsten Tisch', async () => {
    const n = vi.mocked(setWait).mock.calls.length;
    await wait(20_000);
    expect(vi.mocked(setWait).mock.calls).toHaveLength(n);
    hostNew('Lena');
    await wait(9000);
    expect(satz()).toBe(NET_TEXT.noServer);
    hostNew('Lena');
    expect(satz()).toBe(NET_TEXT.build);
  });
});

it('Die Uhr beginnt erst, wenn die Karten liegen (Frage 102)', async () => {
  await kommt('Ben', BEN);
  await spielt();
  st().rules.turnSecs = 20;
  // Mit 31 oder Feuer auf der Hand wäre die Runde sofort vorbei und niemand am Zug
  st().hands = { [App.me]: ['H7', 'C8', 'S9'], [BEN]: ['D7', 'H8', 'C9'] };
  st().middle = ['S7', 'D8', 'H9'];
  st().spare &&= ['S7', 'D8', 'H9'];
  if (st().phase === 'choose') expect(act(st(), st().players[st().turn].id, { type: 'keep' })).toBeNull();
  hostCommit();
  await wait(5000);
  expect(act(st(), st().players[st().turn].id, { type: 'swap', h: 0, m: 0 })).toBeNull();
  hostCommit();
  expect(CLOCK.until - Date.now()).toBe(20_000 + FAST.szMove);
  // Chat hält sie nicht an
  expect(act(st(), BEN, { type: 'chat', text: 'Na?' })).toBeNull();
  hostCommit();
  expect(CLOCK.until - Date.now()).toBe(20_000 + FAST.szMove);
});

describe('Lebenszeichen', () => {
  it('wer sich meldet, bleibt da, wer 16 Sekunden schweigt, gilt als weg, der Platz bleibt', async () => {
    const ben = await kommt('Ben', BEN);
    await bleibt(60_000, ben);
    expect(ben.von('pong')).toHaveLength(15);
    expect(seat()!.online).toBe(true);
    await wait(10_000);
    // 14 Sekunden seit dem letzten Ping
    expect([seat()!.online, ben.open]).toEqual([true, true]);
    await wait(8000);
    expect([seat()!.online, ben.open]).toEqual([false, false]);
    expect(ids()).toContain(BEN);
    expect(H.keys[BEN]).toBe(`k-${BEN}`);
  });

  it('in der Lobby wird der Platz erst nach 75 Sekunden frei, in der Partie nie', async () => {
    const ben = await kommt('Ben', BEN);
    ben.close();
    expect(seat()!.online).toBe(false);
    await wait(74_000);
    expect(ids()).toContain(BEN);
    await wait(8000);
    expect(ids()).toEqual([App.me]);

    const neu = await kommt('Ben', BEN);
    await spielt();
    const hand = [...st().hands[BEN]];
    neu.close();
    await wait(600_000, 5000);
    expect(ids()).toContain(BEN);
    expect(seat()!.bot).toBeFalsy();
    expect(st().hands[BEN]).toEqual(hand);
  });

  it('wer in der Lobby rechtzeitig zurück ist, behält den Platz auch nach den 75 Sekunden', async () => {
    (await kommt('Ben', BEN)).close();
    await wait(60_000);
    // Wie nach einem Gastgeberwechsel, solange er noch auf dem Weg ist
    seat()!.rejoin = Date.now() + 20_000;
    const neu = await kommt('Ben', BEN);
    expect(neu.von('welcome')).toMatchObject([{ pid: BEN }]);
    expect(seat()).not.toHaveProperty('rejoin');
    await bleibt(60_000, neu);
    expect(seat()!.online).toBe(true);
    // Die Frist zählt beim nächsten Abriss von vorn
    neu.close();
    await wait(60_000);
    expect(ids()).toContain(BEN);
  });

  it('galt jemand auf einer offenen Leitung als weg, holt ihn der nächste Ping zurück', async () => {
    const ben = await kommt('Ben', BEN);
    Object.assign(seat()!, { online: false, offSince: Date.now(), rejoin: Date.now() + 20_000 });
    ben.hoert({ t: 'ping' });
    expect(seat()).toMatchObject({ online: true });
    expect([seat()!.offSince, seat()!.rejoin]).toEqual([undefined, undefined]);
  });
});

it('bricht am Rundenende die letzte Person weg, auf die alle warten, geht es sofort weiter', async () => {
  const ben = await kommt('Ben', BEN);
  await kommt('Mia', MIA);
  await spielt();
  for (let i = 0; i < 20 && st().phase !== 'end'; i++) {
    const id = st().players[st().turn].id;
    if (st().phase === 'choose') act(st(), st().players[st().dealer].id, { type: 'keep' });
    else if (act(st(), id, { type: 'knock' })) act(st(), id, { type: 'pass' });
  }
  for (const id of [App.me, MIA]) expect(act(st(), id, { type: 'ready' })).toBeNull();
  const runde = st().round;
  expect(st().phase).toBe('end');
  ben.close();
  expect([st().phase === 'end', st().round]).toEqual([false, runde + 1]);
});

describe('Neue Leitung zum selben Platz', () => {
  it('die alte darf nichts mehr: kein Zug, kein Verlassen, und ihr Ende meldet niemanden ab', async () => {
    const alt = await kommt('Ben', BEN);
    await spielt();
    const hand = [...st().hands[BEN]];
    const neu = await kommt('Ben', BEN);
    expect(neu.von('welcome')).toMatchObject([{ pid: BEN }]);
    expect(alt.von('replaced')).toHaveLength(1);
    const n = st().n;
    alt.hoert({ t: 'act', a: { type: 'chat', text: 'von gestern' } });
    alt.hoert({ t: 'bye' });
    await wait(1000);
    expect(alt.open).toBe(false);
    alt.emit('close');
    alt.emit('error');
    expect(st().n).toBe(n);
    expect(seat()!.bot).toBeFalsy();
    expect(seat()!.online).toBe(true);
    expect(H.conns.get(BEN)).toBe(neu);
    expect(st().hands[BEN]).toEqual(hand);
    neu.hoert({ t: 'act', a: { type: 'chat', text: 'von heute' } });
    expect(
      st()
        .log.filter((e) => e.k === 'chat')
        .map((e) => e.k === 'chat' && e.text),
    ).toEqual(['von heute']);
  });

  it('ohne den Schlüssel übernimmt niemand den Platz, auch nicht, wenn die Person gerade weg ist', async () => {
    (await kommt('Ben', BEN)).close();
    const fremd = await kommt('Eva', BEN, 'k-geraten');
    expect(abgelehnt(fremd)).toEqual(['seat.taken']);
    expect(fremd.von('welcome')).toEqual([]);
    expect([seat()!.online, H.keys[BEN]]).toEqual([false, `k-${BEN}`]);
    await wait(1000);
    expect(fremd.open).toBe(false);
  });
});

describe('Leitungen ohne Platz', () => {
  it('schließen nach 30 Sekunden, wer sitzt, bleibt', async () => {
    const ben = await kommt('Ben', BEN);
    const stumm = anruf();
    expect(stumm.von('nonce')).toHaveLength(1);
    // Vor dem hello hört der Gastgeber auf nichts
    const n = st().n;
    stumm.hoert({ t: 'act', a: { type: 'chat', text: 'hallo?' } });
    stumm.hoert({ t: 'bye' });
    expect([st().n, ids()]).toEqual([n, [App.me, BEN]]);
    await bleibt(28_000, ben);
    expect(stumm.open).toBe(true);
    await bleibt(8000, ben);
    expect([stumm.open, ben.open]).toEqual([false, true]);
  });

  it('ein zweites hello auf derselben Leitung gibt keinen zweiten Platz', async () => {
    const ben = await kommt('Ben', BEN);
    ben.hoert({ t: 'hello', pid: MIA, key: 'k-mia', name: 'Mia', v: APP_VERSION });
    await flush();
    expect(ids()).toEqual([App.me, BEN]);
    ben.close();
    expect(seat()!.online).toBe(false);
  });
});

describe('Gehen und Rauswerfen', () => {
  it('wer mitten in der Partie geht, bekommt seine Karten mit dem Schlüssel von der KI zurück', async () => {
    const ben = await kommt('Ben', BEN);
    await spielt();
    const hand = [...st().hands[BEN]];
    ben.hoert({ t: 'bye' });
    await wait(1000);
    expect(seat()).toMatchObject({ bot: true, left: true });
    expect(ben.open).toBe(false);
    const neu = await kommt('Ben', BEN);
    expect(neu.von('welcome')).toMatchObject([{ pid: BEN }]);
    expect(neu.von('knock')).toEqual([]);
    expect(seat()!.bot).toBeFalsy();
    expect(st().hands[BEN]).toEqual(hand);
  });

  it('rausgeworfen: mit Grund, und weder derselbe Schlüssel noch derselbe Name kommt wieder herein', async () => {
    const ben = await kommt('Ben', BEN);
    expect(act(st(), App.me, { type: 'kick', id: BEN })).toBeNull();
    hostCommit();
    expect(abgelehnt(ben)).toEqual(['seat.kicked']);
    await wait(1000);
    expect(ben.open).toBe(false);
    expect(ids()).toEqual([App.me]);
    expect(abgelehnt(await kommt('Karl', MIA, `k-${BEN}`))).toEqual(['seat.kicked']);
    expect(abgelehnt(await kommt('BEN', MIA))).toEqual(['seat.kicked']);
    expect((await kommt('Mia', MIA)).von('welcome')).toHaveLength(1);
  });

  it('nur zu langsam gewesen: mit anderem Grund und ohne Sperre', async () => {
    const ben = await kommt('Ben', BEN);
    outSeat(st(), App.me, pIdx(st(), BEN), true);
    hostCommit();
    expect(abgelehnt(ben)).toEqual(['seat.slow']);
    expect(st().ban ?? []).toEqual([]);
    expect((await kommt('Ben', BEN)).von('welcome')).toMatchObject([{ pid: BEN }]);
  });

  it('macht der Gastgeber zu, erfahren es alle, und „Fortsetzen“ verschwindet', async () => {
    const ben = await kommt('Ben', BEN);
    expect(saved()?.code).toBe(App.code);
    const p = tisch();
    hostClose();
    expect(ben.von('closed')).toHaveLength(1);
    expect(saved()).toBeNull();
    await wait(1000);
    expect(p.destroyed).toBe(true);
  });
});

describe('Der Vermittlungsserver hakt', () => {
  it('ein Fehler einer einzelnen Leitung lässt den Tisch in Ruhe', async () => {
    const ben = await kommt('Ben', BEN);
    const p = tisch();
    for (const t of ['webrtc', 'peer-unavailable']) p.fehler(t);
    await bleibt(12_000, ben);
    expect([peers.length, p.destroyed, seat()!.online]).toEqual([1, false, true]);
    expect(vi.mocked(setNet).mock.calls).not.toContainEqual(['reconnecting']);
  });

  it('getrennt: meldet sich so lange neu an, bis es klappt, auch beim zweiten Mal, niemand verliert den Platz', async () => {
    const ben = await kommt('Ben', BEN);
    const p = tisch();
    for (let mal = 1; mal <= 2; mal++) {
      p.reconnects = 0;
      p.weg();
      // PeerJS meldet dazu meist auch noch einen Fehler, trotzdem läuft nur ein Versuch zugleich
      p.fehler('network');
      await bleibt(40_000, ben);
      expect(p.reconnects).toBeGreaterThanOrEqual(9);
      expect(p.reconnects).toBeLessThanOrEqual(11);
      p.auf();
      await bleibt(8000, ben);
      const n = p.reconnects;
      await bleibt(20_000, ben);
      expect(p.reconnects).toBe(n);
      expect(vi.mocked(setNet).mock.lastCall).toEqual(['online']);
    }
    expect([seat()!.online, ben.open, peers.length]).toEqual([true, true, 1]);
  });

  it('ganz zerstört: derselbe Tisch geht unter demselben Code neu auf', async () => {
    const code = App.code;
    await kommt('Ben', BEN);
    tisch().destroyed = true;
    tisch().fehler('server-error');
    await wait(4000);
    expect(peers).toHaveLength(2);
    expect(tisch().id).toBe(peers[0].id);
    tisch().auf();
    await flush();
    expect(App.code).toBe(code);
    expect((await kommt('Ben', BEN)).von('welcome')).toMatchObject([{ pid: BEN }]);
  });
});

describe('Der Tischcode ist belegt', () => {
  it('ein ganz neuer Tisch nimmt einen anderen Code', async () => {
    hostNew('Lena');
    const code = App.code;
    tisch().fehler('unavailable-id');
    expect(App.code).not.toBe(code);
    expect(tisch().id.endsWith(App.code)).toBe(true);
    tisch().auf();
    await flush();
    expect(H.live).toBe(true);
  });

  /** Lena lädt mitten in der Partie neu, der Code gehört noch jemandem */
  async function neuGeladen(): Promise<SavedHost> {
    await kommt('Ben', BEN);
    await spielt();
    const s = structuredClone(saved()!);
    H.live = false;
    peers.length = 0;
    hostResume(structuredClone(s));
    return s;
  }
  /** Peer von probeHost: Er hat selbst keinen Code und ruft den Tisch an */
  const probe = () => peers.filter((p) => !p.id).at(-1)!;

  it('hält ihn nur die eigene alte Verbindung: weiter mit demselben Code, bis dahin bleibt der gespeicherte Stand', async () => {
    const s = await neuGeladen();
    const vorher = kept.get('schnautz:host');
    for (let i = 0; i < 10; i++) {
      tisch().fehler('unavailable-id');
      await wait(3000);
      expect([App.role, App.code]).toEqual(['host', s.code]);
      // Vor dem Öffnen speichert, sendet und spielt dieser Tab nichts
      expect([H.live, kept.get('schnautz:host')]).toEqual([false, vorher]);
    }
    expect(new Set(peers.filter((p) => p.id).map((p) => p.id)).size).toBe(1);
    tisch().auf();
    await flush();
    expect(H.live).toBe(true);
    const ben = await kommt('Ben', BEN);
    expect(ben.von('welcome')).toMatchObject([{ pid: BEN }]);
    expect(st().hands[BEN]).toEqual(s.st.hands[BEN]);
    expect(showStartError).not.toHaveBeenCalled();
  });

  it('antwortet dort ein Nachfolger: weiter als Gast auf dem eigenen Platz, nie zwei Gastgeber', async () => {
    const s = await neuGeladen();
    tisch().fehler('unavailable-id');
    await wait(500);
    probe().auf();
    probe().wege[0].hoert({ t: 'nonce', n: 'n-000000000001' });
    await flush();
    expect([App.role, App.code, App.me]).toEqual(['guest', s.code, s.me]);
    expect([H.st, H.live, saved()]).toEqual([null, false, null]);
    const an = peers.filter((p) => p.id).length;
    await wait(20_000);
    expect(peers.filter((p) => p.id)).toHaveLength(an);
  });

  it('bekommt er den Code, während er noch nachfragt, bleibt er Gastgeber', async () => {
    await neuGeladen();
    tisch().fehler('unavailable-id');
    await wait(3000);
    probe().auf();
    tisch().auf();
    await flush();
    probe().wege[0].hoert({ t: 'nonce', n: 'n-000000000001' });
    await wait(1000);
    expect([App.role, H.live, saved()?.code]).toEqual(['host', true, App.code]);
  });

  it('nach zwei Minuten gibt er auf und sagt warum, der Stand bleibt zum Fortsetzen', async () => {
    const s = await neuGeladen();
    for (let i = 0; i < 41 && App.role; i++) {
      tisch().fehler('unavailable-id');
      await wait(3000);
    }
    expect(App.role).toBeNull();
    expect(showStartError).toHaveBeenCalledTimes(1);
    expect(saved()?.code).toBe(s.code);
    const an = peers.length;
    await wait(20_000);
    expect(peers).toHaveLength(an);
  });
});

describe('Ein anderer Tab schreibt den Tisch', () => {
  type Store = (e: { key: string; newValue: string | null }) => void;
  /** Der andere Tab hat `m` gespeichert */
  async function anderer(m: Msg): Promise<void> {
    let hoert: Store = () => undefined;
    vi.stubGlobal('addEventListener', (ev: string, fn: Store) => ev === 'storage' && (hoert = fn));
    initHostTabs();
    kept.set('schnautz:host', JSON.stringify(m));
    hoert({ key: 'schnautz:host', newValue: JSON.stringify(m) });
    await wait(1000);
  }

  it('denselben: Dieser hört auf, ohne ihn zu überschreiben oder die Gäste wegzuschicken', async () => {
    const ben = await kommt('Ben', BEN);
    const m = { ...saved()!, tab: 't-anderer', ts: Date.now() + 1 };
    await anderer(m);
    expect([App.role, H.st, H.live]).toEqual([null, null, false]);
    expect(saved()).toEqual(m);
    expect(ben.von('closed')).toEqual([]);
    expect(tisch().destroyed).toBe(true);
  });

  it('einen anderen: Dieser Tisch ist für alle zu', async () => {
    const ben = await kommt('Ben', BEN);
    const m = { ...saved()!, code: 'ZZZZZ', tab: 't-anderer' };
    await anderer(m);
    expect(ben.von('closed')).toHaveLength(1);
    expect(saved()?.code).toBe('ZZZZZ');
  });

  it('das eigene Speichern und Fremdes im Speicher ändern nichts', async () => {
    await kommt('Ben', BEN);
    await anderer(saved() as unknown as Msg);
    expect([App.role, H.live]).toEqual(['host', true]);
    await anderer({ code: App.code });
    expect([App.role, H.live]).toEqual(['host', true]);
  });
});

it('Lädt der Gastgeber in der Lobby neu und jemand kommt nie zurück, wird der Platz nach der Frist frei', async () => {
  await kommt('Ben', BEN);
  const mia = await kommt('Mia', MIA);
  await bleibt(4000, mia);
  const s = structuredClone(saved()!);
  H.live = false;
  hostResume(s);
  tisch().auf();
  await flush();
  const zurueck = await kommt('Ben', BEN);
  await bleibt(180_000, zurueck);
  expect(ids()).toEqual([App.me, BEN]);
});

it('Fortsetzen, abbrechen und noch einmal fortsetzen baut den Tisch nur einmal auf, auch wenn das Spiel noch lädt', async () => {
  const s = structuredClone(saved()!);
  s.st.game = 'romme';
  expect(gameMissing('romme')).toBe(true);
  H.live = false;
  const vorher = peers.length;
  hostResume(structuredClone(s));
  hostCancel();
  hostResume(structuredClone(s));
  expect(peers).toHaveLength(vorher);
  await loadGame('romme').catch(() => undefined);
  await flush();
  expect(peers).toHaveLength(vorher + 1);
});

it('Ein gespeicherter Tisch von früher verliert beim Fortsetzen die Emojis in den Namen', async () => {
  await kommt('Ben 🎉', BEN);
  await kommt('Mia', MIA);
  expect(st().players.map((p) => p.name)).toEqual(['Lena', 'Ben', 'Mia']);
  const s = structuredClone(saved()!);
  s.st.players.forEach((p, i) => (p.name = ['Lena 👑', '🎉', '👑 Lena'][i]));
  H.live = false;
  hostResume(s);
  expect(st().players.map((p) => p.name)).toEqual(['Lena', 'Gast', 'Lena 2']);
});

it.each([
  ['schnautz', true],
  ['raus', false],
] as const)('Eine KI redet beim Hinsetzen nur in Kartenspielen vom Mischen: %s', async (game, karten) => {
  await loadTaunts();
  if (game === 'raus') await loadGame(game);
  expect(act(st(), App.me, { type: 'game', game })).toBeNull();
  act(st(), App.me, { type: 'rules', rules: { seats: 8 } });
  vi.spyOn(Math, 'random').mockReturnValue(0.1);
  for (let i = 0; i < 6; i++) {
    expect(act(st(), App.me, { type: 'addbot' })).toBeNull();
    hostCommit();
    await wait(12_000);
  }
  const sagt = st().log.flatMap((e) => (e.k === 'chat' && e.line ? [e.line.split('.')[0]] : []));
  expect(sagt.length).toBeGreaterThan(3);
  expect(sagt.includes('greetCards')).toBe(karten);
  expect(sagt).toContain('greet');
});

it('Wirft das Zeichnen beim Gastgeber einmal, zieht die KI trotzdem weiter', async () => {
  const { applyView } = await import('../../src/ui/apply');
  st().rules.turnSecs = 0;
  for (const a of [
    { type: 'game', game: 'schnautz' },
    { type: 'addbot' },
    { type: 'addbot' },
    { type: 'start' },
  ] as const)
    expect(act(st(), App.me, a)).toBeNull();
  // Mit 31 oder Feuer auf der Hand wäre die Runde vorbei, bevor eine KI dran ist
  const blaetter = [
    ['H7', 'C8', 'S9'],
    ['D7', 'H8', 'C9'],
    ['C7', 'S8', 'D9'],
  ];
  st().players.forEach((p, i) => (st().hands[p.id] = blaetter[i]));
  st().spare &&= ['S7', 'D8', 'H9'];
  BOTS.hold = false;
  // Bis eine KI dran ist
  for (let i = 0; i < 60; i++) {
    const am = st().phase === 'choose' ? st().dealer : st().turn;
    if (st().players[am].bot) break;
    act(st(), App.me, { type: st().phase === 'choose' ? 'keep' : 'pass' });
  }
  vi.mocked(applyView).mockImplementationOnce(() => {
    throw new Error('Zeichenfehler');
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const n = st().n;
  hostCommit();
  await wait(30_000);
  expect(st().n).toBeGreaterThan(n);
});
