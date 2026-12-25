/*
 * W51: Anklopfen am echten Gastgeber (src/net/knock.ts, hostHello in host.ts). Eine Anfrage endet immer, blockiert
 * danach nie die nächste, und ein Ja gibt keinen Platz her, der inzwischen jemandem gehört. Wann überhaupt geklopft wird,
 * prüft knock.test.ts.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flush, Leitung, peers, speicher, uhren, wait } from './draht-hilfe';

vi.mock('../../src/net/peerlib', async () => (await import('./draht-hilfe')).peerlib);
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/start', () => ({ renderResume: vi.fn(), showStartError: vi.fn(), endInvite: vi.fn() }));
vi.mock('../../src/ui/sound', async (o) => ({ ...(await o<object>()), sfx: vi.fn() }));
vi.mock('../../src/ui/feedback', () => ({
  showReject: vi.fn(),
  toast: vi.fn(),
  annLeft: () => 0,
  ANN: { busy: false },
}));

import { APP_VERSION } from '../../src/content/version';
import { act } from '../../src/game/actions';
import { KNOCK_MS } from '../../src/game/constants';
import { toLobby } from '../../src/game/flow';
import type { State } from '../../src/game/types';
import { BOTS, resetBots } from '../../src/net/bots';
import { H, hostClose, hostCommit, hostNew } from '../../src/net/host';
import { knockAnswer, knockDrop, knockOpen } from '../../src/net/knock';
import { App, watch } from '../../src/ui/app';

const BEN = 'p-00000000000b';
const EVA = 'p-00000000000e';
const st = (): State => H.st!;
const seat = (id: string) => st().players.find((p) => p.id === id)!;
const grund = (l: Leitung) => l.von('reject').map((m) => m.e);
let ende: string[];

/** Die Leitung steht, `ms` später kommt das hello (das Siegel lädt bis zu 8 Sekunden) */
async function klopft(name: string, pid: string, ms = 0): Promise<Leitung> {
  const l = new Leitung();
  peers.at(-1)!.emit('connection', l);
  await wait(ms);
  l.hoert({ t: 'hello', pid, key: `k-${pid}`, name, v: APP_VERSION });
  await flush();
  return l;
}
/** Eva klopft, der Gastgeber antwortet nach `ms` */
async function eva(ok?: boolean, ms = 1000): Promise<Leitung> {
  const l = await klopft('Eva', EVA);
  expect(l.von('knock')).toHaveLength(1);
  // Wie jeder Gast meldet sie sich alle 4 Sekunden
  for (let t = 0; t < ms; t += 4000) {
    l.hoert({ t: 'ping' });
    await wait(Math.min(4000, ms - t));
  }
  if (ok !== undefined) expect(knockAnswer(knockOpen()!.id, ok)).toBe(true);
  await flush();
  return l;
}

let tisch = 0;
beforeEach(async () => {
  uhren();
  peers.length = 0;
  speicher();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  BOTS.hold = true;
  hostNew('Lena');
  App.code = `TISCH${++tisch}`;
  st().rules.fill = false;
  peers.at(-1)!.auf();
  await flush();
  await klopft('Ben', BEN);
  st().rules.turnSecs = 0;
  for (const a of [{ type: 'game', game: 'schnautz' }, { type: 'addbot' }, { type: 'start' }] as const)
    expect(act(st(), App.me, a)).toBeNull();
  hostCommit();
  await flush();
  // Die Leiste am Tisch zeichnet knock.ts selbst
  const el = { setAttribute: () => undefined, appendChild: () => undefined, remove: () => undefined };
  vi.stubGlobal('document', { createElement: () => ({ ...el }), querySelector: () => null, body: el });
  ende = [];
  watch.knockEnd = (_, why) => void ende.push(why);
});
afterEach(async () => {
  knockDrop();
  delete watch.knockEnd;
  if (H.hb) clearInterval(H.hb);
  H.hb = null;
  H.live = false;
  H.st = null;
  App.role = null;
  resetBots();
  BOTS.hold = false;
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const ki = () => st().players.find((p) => p.bot);

it('Ja: Die Person übernimmt den KI-Platz samt Karten, die Leitung bleibt', async () => {
  const platz = ki()!.id;
  const hand = [...st().hands[platz]];
  const l = await eva(true, 29_000);
  expect(l.von('welcome')).toMatchObject([{ pid: platz }]);
  expect(seat(platz)).toMatchObject({ name: 'Eva', online: true });
  expect(st().hands[platz]).toEqual(hand);
  expect([ende, H.knock, knockOpen()]).toEqual([['yes'], false, null]);
  await wait(4000);
  expect(l.open).toBe(true);
});

it('Solange geklopft wird, bleibt die Leitung auch nach 30 Sekunden ohne Platz offen, Pings bekommen Antwort', async () => {
  const l = await klopft('Eva', EVA, 8000);
  l.hoert({ t: 'ping' });
  expect(l.von('pong')).toHaveLength(1);
  // Noch sitzt sie nicht: Züge zählen nicht, ein zweites hello klopft nicht noch einmal
  const n = st().n;
  l.hoert({ t: 'act', a: { type: 'chat', text: 'na los' } });
  l.hoert({ t: 'hello', pid: EVA, key: `k-${EVA}`, name: 'Eva', v: APP_VERSION });
  await flush();
  expect([st().n, l.von('knock').length, l.von('reject').length]).toEqual([n, 1, 0]);
  await wait(KNOCK_MS - 2000);
  expect(l.open).toBe(true);
  expect(knockAnswer(knockOpen()!.id, true)).toBe(true);
  await flush();
  expect(l.von('welcome')).toHaveLength(1);
});

it('Nein und keine Antwort: abgewiesen mit Grund, danach darf wieder jemand klopfen', async () => {
  const nein = await eva(false);
  expect(grund(nein)).toEqual(['seat.knockNo']);
  const spaet = await eva(undefined, KNOCK_MS + 1000);
  expect(grund(spaet)).toEqual(['seat.knockLate']);
  await wait(1000);
  expect([nein.open, spaet.open, H.knock]).toEqual([false, false, false]);
  expect(ende).toEqual(['no', 'late']);
  expect((await eva(true)).von('welcome')).toHaveLength(1);
});

it('Zwei zugleich: Die zweite Person erfährt es, die erste Anfrage läuft weiter', async () => {
  const l = await eva();
  expect(grund(await klopft('Tom', 'p-00000000000f'))).toEqual(['seat.knockBusy']);
  expect(knockAnswer(knockOpen()!.id, true)).toBe(true);
  await flush();
  expect(l.von('welcome')).toHaveLength(1);
});

it('Reißt die Leitung beim Klopfen ab, ist die Anfrage weg und zählt nicht als Nein', async () => {
  for (let i = 0; i < 4; i++) {
    const l = await eva();
    const id = knockOpen()!.id;
    l.close();
    await flush();
    expect([H.knock, knockOpen(), knockAnswer(id, true)]).toEqual([false, null, false]);
  }
  expect(ende).toEqual(Array(4).fill('gone'));
  expect(ki()).toBeDefined();
  expect((await eva(true)).von('welcome')).toHaveLength(1);
});

it('Drei Nein in kurzer Zeit: fünf Minuten Ruhe, danach geht es wieder', async () => {
  for (let i = 0; i < 3; i++) await eva(false);
  const zu = await klopft('Eva', EVA);
  expect([zu.von('knock'), grund(zu)]).toEqual([[], ['seat.knockNo']]);
  await wait(5 * 60_000, 5000);
  expect((await eva(true)).von('welcome')).toHaveLength(1);
});

it('Ein Ja kommt zu spät, wenn niemand mehr einen Platz abgibt: Ben holt seinen, Eva geht leer aus', async () => {
  // Nur Bens Platz spielt die KI, er ist gerade gegangen
  st().players = st().players.filter((p) => !p.bot);
  H.conns.get(BEN)!.emit('data', { t: 'bye' } as never);
  await wait(1000);
  expect(seat(BEN).bot).toBe(true);
  const l = await eva();
  const ben = await klopft('Ben', BEN);
  expect(ben.von('welcome')).toMatchObject([{ pid: BEN }]);
  expect(knockAnswer(knockOpen()!.id, true)).toBe(true);
  await flush();
  expect(l.von('welcome')).toEqual([]);
  expect(grund(l)).toEqual(['seat.fullPlaying']);
  expect(seat(BEN)).toMatchObject({ name: 'Ben', online: true });
  expect(H.conns.get(BEN)).toBe(ben);
});

it('Ist die Partie beim Ja schon vorbei, bekommt sie einen freien Platz in der Lobby', async () => {
  const l = await eva();
  toLobby(st(), true);
  st().players = st().players.filter((p) => !p.bot);
  hostCommit();
  expect(knockAnswer(knockOpen()!.id, true)).toBe(true);
  await flush();
  expect(l.von('welcome')).toMatchObject([{ pid: EVA }]);
  expect(seat(EVA).online).toBe(true);
});

it('Ist der Gastgeber gerade weg, wartet niemand 30 Sekunden auf ihn', async () => {
  seat(App.me).away = true;
  const l = await klopft('Eva', EVA);
  expect([l.von('knock'), grund(l), H.knock]).toEqual([[], ['seat.knockLate'], false]);
});

it('Macht der Tisch zu, endet die Anfrage, und nichts davon bleibt am nächsten hängen', async () => {
  await eva();
  hostClose();
  await flush();
  expect([ende, H.knock, knockOpen()]).toEqual([['gone'], false, null]);
  await wait(KNOCK_MS + 5000);
  expect(ende).toEqual(['gone']);
});
