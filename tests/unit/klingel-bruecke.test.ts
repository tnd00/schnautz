/*
 * Klingelstreich vom Finger in der App bis zum Urteil: Jede Nachricht geht als JSON durch `frame.send`, also durch
 * `asCommand`, und wird am Stand des echten Gastgebers geprüft. Bis 2.38 fehlten die vier Namen dort und in der App kam
 * kein Schlag an, weil die Tests `glocke.zeit` direkt riefen (bau, 28.12.2026).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flush, Leitung, peers, speicher, uhren, wait } from './draht-hilfe';

vi.mock('../../src/net/peerlib', async () => (await import('./draht-hilfe')).peerlib);
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/ui/apply', async () => {
  const { App } = await import('../../src/ui/app');
  const { glSync } = await import('../../src/ui/glocke/fx');
  return { applyView: vi.fn((v: View) => ((App.view = v), glSync(v))) };
});
vi.mock('../../src/ui/screens', () => ({
  setNet: vi.fn(),
  setWait: vi.fn(),
  showScreen: vi.fn(),
  screenNow: 'table',
}));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/sound', async (o) => ({ ...(await o<object>()), sfx: vi.fn(() => () => undefined) }));
// Den Toast über dem Web-Tisch sieht in der App niemand, er bräuchte eine echte Seite
vi.mock('../../src/ui/feedback', async (o) => ({ ...(await o<object>()), toast: vi.fn() }));
vi.mock('../../src/ui/dom', async (o) => ({ ...(await o<object>()), $: () => ({}) }));
vi.mock('../../src/ui/game-ui', async (o) => ({
  ...(await o<object>()),
  gameMissing: () => false,
  loadGame: async () => undefined,
}));

import '../../src/native/tisch/glocke';
import '../../src/native/tisch/index';
import '../../src/ui/glocke/index';
import { APP_VERSION } from '../../src/content/version';
import { glFive } from '../../src/game/glocke';
import { GL_FLIP_MS, GL_READ_MS, GL_WAIT_MS } from '../../src/game/glocke-zeit';
import type { LogEntry, View } from '../../src/game/types';
import { asCommand, frame, initBridge, TISCH_T } from '../../src/native/bridge';
import { BOTS } from '../../src/net/bots';
import { H, hostCommit, hostNew } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { sfx } from '../../src/ui/sound';
import { RUHIG } from './tisch-pasch-hilfe';

const BEN = 'p-00000000000b';
let ben: Leitung;
let posted: Record<string, unknown>[] = [];
const app = (x: object): void => frame.send(JSON.parse(JSON.stringify(x)));
const fehler = (): unknown[] => posted.filter((m) => m.e === 'error');
const urteil = (): LogEntry | undefined => H.st!.log.filter((e) => /^gl(win|tie|false)$/.test(e.k)).at(-1);

/** Ben dreht eine Karte um, danach liegt `ich` vor mir und `er` vor ihm. Endet, wenn sie zu sehen ist */
async function karte(ich: string, er: string): Promise<void> {
  const S = H.st!.gl!;
  const [h] = S.ids.filter((id) => id !== BEN);
  for (const id of S.ids) Object.assign(S.P[id], { n: 27, o: [] });
  S.P[h].o = [ich];
  S.P[BEN].o = [er];
  S.t++;
  if (glFive(S)) S.five = S.t;
  H.st!.log.push({ k: 'glcard', p: BEN, c: er, t: S.t, n: ++H.st!.n } as never);
  hostCommit();
  await wait(GL_FLIP_MS);
}
const bild = (): number => App.view!.gl!.t;

beforeEach(async () => {
  uhren();
  peers.length = 0;
  posted = [];
  speicher();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { ...RUHIG, hidden: false });
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(Date.now())));
  vi.stubGlobal('schnautzNative', { tisch: [1] });
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  initBridge();
  BOTS.hold = true;
  hostNew('Lena');
  App.code = 'KLING';
  Object.assign(H.st!.rules, { fill: false, turnSecs: 0 });
  peers.at(-1)!.auf();
  await flush();
  ben = new Leitung();
  peers.at(-1)!.emit('connection', ben);
  await wait(0);
  ben.hoert({ t: 'hello', pid: BEN, key: 'k-ben', name: 'Ben', v: APP_VERSION });
  await flush();
  app({ t: 'act', a: { type: 'game', game: 'glocke' } });
  await flush();
  app({ t: 'act', a: { type: 'start' } });
  await flush();
  expect(H.st!.phase).toBe('play');
  // Ohne `klingel` in der Liste zeigt die App dieses Spiel als Web-Tisch
  app({ t: 'tisch', an: true, v: 1, kann: ['klingel'] });
  for (let i = 0; i < 20 && !posted.some((m) => typeof m === 'string'); i++) await wait(50);
  expect(posted.some((m) => typeof m === 'string')).toBe(true);
  posted = [];
});
afterEach(async () => {
  app({ t: 'tisch', an: false });
  await flush();
  if (H.hb) clearInterval(H.hb);
  Object.assign(H, { hb: null, live: false, st: null });
  Object.assign(App, { role: null, view: null });
  BOTS.hold = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('jeder Name der Tischsprache kommt durch die Prüfung der Brücke', () => {
  for (const t of TISCH_T) expect(asCommand(JSON.parse(`{"t":"${t}"}`)), t).toEqual({ t: 'tisch', x: { t } });
  expect(asCommand({ t: 'klingelt' })).toBeNull();
});

describe('App am nativen Tisch', () => {
  it('`gesehen` und `klingeln`: Der Schlag klingt sofort und gewinnt mit der Zeit, die die App gemessen hat', async () => {
    await karte('a21', 'a31');
    app({ t: 'gesehen', bild: bild(), um: Date.now() });
    await wait(900);
    vi.mocked(sfx).mockClear();
    app({ t: 'klingeln', um: Date.now() });
    expect(vi.mocked(sfx).mock.calls.map((c) => c[0])).toContain('gl_klingel');
    // Bens Gerät schweigt, danach steht das Urteil
    await wait(GL_WAIT_MS + 50);
    expect(urteil()).toMatchObject({ k: 'glwin', p: App.me, ms: 900 });
    expect(fehler()).toEqual([]);
  });

  it('eine Fünf, die über weitere Karten liegen bleibt, zählt ab ihrem ersten Bild', async () => {
    await karte('a21', 'a31');
    const erstes = bild();
    app({ t: 'gesehen', bild: erstes, um: Date.now() });
    await wait(600);
    // Ben dreht weiter, die Fünf liegt immer noch: zwei neue Bilder, die die App unter eigener Nummer meldet
    for (const c of ['a32', 'a33']) {
      const S = H.st!.gl!;
      S.P[BEN].o.push(c);
      S.P[BEN].n--;
      S.t++;
      H.st!.log.push({ k: 'glcard', p: BEN, c, t: S.t, n: ++H.st!.n } as never);
      hostCommit();
      await wait(GL_FLIP_MS);
      expect(bild()).toBeGreaterThan(erstes);
      app({ t: 'gesehen', bild: bild(), um: Date.now() });
    }
    await wait(100);
    app({ t: 'klingeln', um: Date.now() });
    await wait(GL_WAIT_MS + 50);
    expect(urteil()).toMatchObject({ k: 'glwin', p: App.me, ms: 700 + 2 * GL_FLIP_MS });
    expect(fehler()).toEqual([]);
  });

  it('`still`: Das eigene Gerät hält das Urteil über einen schnelleren Schlag nicht auf', async () => {
    await karte('a21', 'a31');
    app({ t: 'gesehen', bild: bild(), um: Date.now() });
    await wait(700);
    ben.hoert({ t: 'gl', b: bild(), ms: 640 });
    expect(urteil()).toBeUndefined();
    app({ t: 'still', um: Date.now() });
    expect(urteil()).toMatchObject({ k: 'glwin', p: BEN, ms: 640 });
    // Zu spät: Die App bekommt den Grund mit fertigem Satz
    await wait(100);
    app({ t: 'klingeln', um: Date.now() });
    await vi.waitFor(() => expect(fehler()).toHaveLength(1));
    expect(fehler()[0]).toEqual({
      ...{ e: 'error', op: 'tisch', code: 'gl.late' },
      text: expect.stringMatching(/^Ben war 0,16\ss schneller\. Zu spät!$/),
    });
  });

  it('`gelesen`: Wem die Karte vorgelesen wird, dessen Zeit beginnt am Satzende', async () => {
    await karte('a21', 'a31');
    app({ t: 'gesehen', bild: bild(), um: Date.now(), vorgelesen: true });
    await wait(1200);
    app({ t: 'gelesen', bild: bild(), um: Date.now() });
    await wait(1300);
    app({ t: 'klingeln', um: Date.now() });
    await wait(GL_WAIT_MS + 50);
    expect(urteil()).toMatchObject({ k: 'glwin', p: App.me });
    expect((urteil() as { ms: number }).ms).toBe(Math.max(GL_READ_MS, 1300));
  });

  it('falsch geklingelt kostet Karten, ohne offene Karte sagt es „zu früh“, jeder Schlag bekommt eine Antwort', async () => {
    app({ t: 'gesehen', bild: bild(), um: Date.now() });
    await wait(300);
    app({ t: 'klingeln', um: Date.now() });
    await vi.waitFor(() => expect(fehler()).toHaveLength(1));
    expect(fehler()[0]).toMatchObject({ op: 'tisch', code: 'gl.none' });
    await karte('a11', 'b21');
    app({ t: 'gesehen', bild: bild(), um: Date.now() });
    await wait(500);
    app({ t: 'klingeln', um: Date.now() });
    expect(urteil()).toMatchObject({ k: 'glfalse', p: App.me, who: [BEN] });
    app({ t: 'klingeln', um: Date.now() });
    await vi.waitFor(() => expect(fehler()).toHaveLength(2));
    expect(fehler()[1]).toMatchObject({ op: 'tisch', code: 'gl.again' });
  });

  it('krumme Werte ändern nichts', async () => {
    await karte('a11', 'b21');
    const vor = JSON.stringify(H.st);
    for (const x of [
      { t: 'klingeln' },
      { t: 'klingeln', um: 'jetzt' },
      { t: 'klingeln', um: -5 },
      { t: 'gesehen', bild: 1.5, um: 1 },
      { t: 'gesehen', bild: 'x', um: 1 },
      { t: 'gelesen', bild: 999, um: 1 },
      { t: 'still', um: null },
    ])
      app(x);
    await flush();
    expect(JSON.stringify(H.st)).toBe(vor);
  });
});
