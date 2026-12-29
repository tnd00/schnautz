/*
 * Angriffs-Durchsicht 2.31: Was ein umgebauter Gast dem echten Gastgeber (src/net/host.ts) in Spicker, Pasch und
 * außerhalb des Spiels schicken kann. Der Gast redet nur über seine Leitung (draht-hilfe.ts), Uhr und KI laufen echt.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flush, Leitung, speicher, uhren, type Msg } from './draht-hilfe';

vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
// Nichts geht an das Verzeichnis offener Tische
vi.mock('../../src/net/directory', () => ({ dirTick: vi.fn(), dirAllowed: () => false }));
// Eine erfundene neuere Version lässt den Gastgeber nachsehen, hier gibt es weder Netz noch Seite
vi.mock('../../src/ui/update', async (orig) => ({ ...(await orig<object>()), noteGuestVersion: vi.fn() }));
vi.mock('../../src/ui/feedback', () => ({
  showReject: vi.fn(),
  toast: vi.fn(),
  annLeft: () => 0,
  ANN: { busy: false },
}));

import { botDecide } from '../../src/bots/index';
import { APP_VERSION } from '../../src/content/version';
import { cbWhyNot } from '../../src/game/cabo';
import { act } from '../../src/game/actions';
import { setOpenGuard } from '../../src/game/open-guard';
import { newState } from '../../src/game/state';
import type { Card, GameKind, State, View } from '../../src/game/types';
import { VIEW_MAX_BYTES, viewFor } from '../../src/game/view';
import { stopAutoNext } from '../../src/net/autonext';
import { resetBots } from '../../src/net/bots';
import { resetClock } from '../../src/net/clock';
import { H, hostCommit, hostMsg, resetHostTimers } from '../../src/net/host';
import { newRateBook } from '../../src/net/rate';
import { sanitizeView } from '../../src/net/sanitize-view';
import { registerGuard } from '../../src/open/guard';
import { App } from '../../src/ui/app';
import { rngF } from './helpers';

const HOST = 'h-00000000000a';
const BEN = 'p-00000000000b';
const MIA = 'p-00000000000c';
const EVA = 'p-00000000000e';
const DH = { [BEN]: 'b'.repeat(16), [MIA]: 'c'.repeat(16) } as Record<string, string>;
let st: State;
const seat = (id: string) => st.players.find((p) => p.id === id)!;
const dran = () => st.players[st.turn]?.id;
const bytes = (x: unknown): number => new TextEncoder().encode(JSON.stringify(x)).byteLength;

function anruf(m: Msg): Leitung {
  const l = new Leitung();
  H.info.set(l as unknown as DataConnection, { seen: Date.now(), chat: 0, replaced: false });
  l.on('data', (x) => hostMsg(l as unknown as DataConnection, x));
  l.hoert({ t: 'hello', v: APP_VERSION, ...m });
  return l;
}
const kommt = (id: string, name: string, m: Msg = {}): Leitung =>
  anruf({ pid: id, key: `k-${id}`, name, ...(DH[id] ? { dh: DH[id] } : {}), ...m });
const zug = (l: Leitung, a: unknown): void => l.hoert({ t: 'act', a } as Msg);
const absagen = (l: Leitung) => [...l.von('reject'), ...l.von('err')].map((m) => m.e);

function tisch(open = false, saat = 4242): void {
  vi.spyOn(Math, 'random').mockImplementation(rngF(saat));
  st = newState(HOST, 'Lena');
  st.players[0].online = true;
  st.rules.open = open;
  st.rules.seats = 8;
  Object.assign(App, { role: 'host', me: HOST, code: 'ABCDE', holdUntil: 0 });
  Object.assign(H, { st, live: true, keys: {}, alias: {}, conns: new Map(), commitN: st.n, call: null, goAt: 0 });
  Object.assign(H, { memoUntil: 0, showUntil: 0, rate: newRateBook() });
}
async function partie(game: GameKind, cb: object = {}): Promise<void> {
  st.game = game;
  Object.assign(st.rules, { fill: false, turnSecs: 20 });
  Object.assign(st.rules.cb!, cb);
  expect(act(st, HOST, { type: 'start' })).toBeNull();
  hostCommit();
  await flush();
}
/** Alle spielen ehrlich, bis `id` am Zug ist */
function bisDran(id: string): void {
  const rng = rngF(5);
  for (let i = 0; i < 80 && (st.phase !== 'play' || dran() !== id); i++)
    for (const p of st.players) {
      const a = botDecide(viewFor(st, p.id, true), rng, 'normal');
      if (a && !act(st, p.id, a, rng)) break;
    }
  hostCommit();
  expect([st.phase, dran()]).toEqual(['play', id]);
}

beforeEach(() => {
  uhren();
  speicher();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.stubGlobal('fetch', () => {
    throw new Error('kein Netz im Test');
  });
});
afterEach(() => {
  setOpenGuard(null);
  H.st = null;
  H.live = false;
  App.role = null;
  resetClock();
  resetBots();
  resetHostTimers();
  stopAutoNext();
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Partie festfahren', () => {
  it('Spicker: Wird der Person mit der Ablagekarte die letzte eigene Karte weggeschnappt, geht es trotzdem weiter', async () => {
    tisch();
    const ben = kommt(BEN, 'Ben');
    const mia = kommt(MIA, 'Mia');
    await partie('cabo', { snap: true, steal: true });
    bisDran(BEN);
    const C = st.cb!;
    // Spät in der Runde: Ben und Mia haben je noch eine Karte, oben liegt eine Neun auf einer Fünf
    C.P[BEN] = [{ id: 901, c: 'H5' as Card }];
    C.P[MIA] = [{ id: 902, c: 'D5' as Card }];
    C.pile.push('S5' as Card, 'D9' as Card);
    const t = C.t;
    zug(ben, { type: 'cbdraw', from: 'pile' });
    zug(mia, { type: 'cbsnap', id: 902, top: 'S5' });
    zug(mia, { type: 'cbsnap', id: 901, top: 'D5', to: BEN });
    expect([absagen(ben), absagen(mia), C.P[BEN], C.P[MIA]]).toEqual([[], [], [], []]);
    expect(C.hold).toMatchObject({ by: BEN, from: 'pile' });
    for (let i = 0; i < 180 && C.t === t; i++) await vi.advanceTimersByTimeAsync(1000);
    expect(C.t, 'Zug nach drei Minuten immer noch nicht vorbei').toBeGreaterThan(t);
  });

  it('Spicker: Danach legt die Person die Ablagekarte selbst zurück, ohne Fähigkeit', async () => {
    tisch();
    const ben = kommt(BEN, 'Ben');
    kommt(MIA, 'Mia');
    await partie('cabo', { snap: true, steal: true });
    bisDran(BEN);
    const C = st.cb!;
    // Eine Neun aus der Ablage: Vom Stapel dürfte man damit eine fremde Karte ansehen
    C.pile.push('D9' as Card);
    zug(ben, { type: 'cbdraw', from: 'pile' });
    expect(cbWhyNot(viewFor(st, BEN), BEN, { type: 'cbdiscard' })).toMatchObject({ e: 'cb.mustSwap' });
    C.P[BEN] = [];
    expect(cbWhyNot(viewFor(st, BEN), BEN, { type: 'cbdiscard' })).toBeNull();
    const t = C.t;
    zug(ben, { type: 'cbdiscard' });
    expect([absagen(ben), C.hold, C.power, C.pile.at(-1)]).toEqual([[], null, null, 'D9']);
    expect(C.t).toBeGreaterThan(t);
  });

  it.each(['schnautz', 'cabo', 'pasch', 'maumau', 'gier', 'bunt'] as const)(
    '%s: Gehen und Wiederkommen mitten im eigenen Zug gibt keine neue volle Zeit',
    async (game) => {
      tisch();
      let ben = kommt(BEN, 'Ben');
      kommt(MIA, 'Mia');
      await partie(game);
      bisDran(BEN);
      const lage = () =>
        [st.phase, st.turn, st.round, st.last?.n, st.cb?.t, st.pa?.t, st.pa?.roll, st.mm?.t, st.gi?.t, st.bu?.t].join(
          '|',
        );
      const vorher = lage();
      // Neun Zeitlimits lang: kurz vor Ablauf gehen und auf einer neuen Leitung mit dem eigenen Schlüssel zurückkommen
      for (let i = 0; i < 12 && lage() === vorher; i++) {
        await vi.advanceTimersByTimeAsync(15_000);
        ben.hoert({ t: 'bye' });
        await vi.advanceTimersByTimeAsync(200);
        ben = kommt(BEN, 'Ben');
      }
      expect(lage(), 'Ben hält den Tisch seit drei Minuten an, das Zeitlimit ist 20 Sekunden').not.toBe(vorher);
    },
  );
});

describe('Andere aussperren', () => {
  it.each(['Lobby', 'Partie'])(
    'Offener Tisch: Abgeschriebene Gerätekennung sperrt nicht ihren Besitzer (%s)',
    async (wo) => {
      registerGuard();
      tisch(true);
      const mia = kommt(MIA, 'Mia');
      const eva = kommt(EVA, 'Eva', { dh: 'e'.repeat(16) });
      // Die Kennung steht in jeder Ansicht
      const dh = (eva.von('state').at(-1)!.s as View).players.find((p) => p.id === MIA)!.dh;
      expect(dh).toBe(DH[MIA]);
      eva.hoert({ t: 'bye' });
      expect(kommt(EVA, 'Eva', { dh }).von('welcome')).toHaveLength(1);
      expect(act(st, HOST, { type: 'kick', id: EVA })).toBeNull();
      hostCommit();
      if (wo === 'Partie') await partie('cabo');
      mia.close();
      const neu = kommt(MIA, 'Mia');
      expect(absagen(neu)).toEqual([]);
      expect(neu.von('welcome')).toMatchObject([{ pid: MIA }]);
    },
  );

  it('Der Schlüssel eines Rausgeworfenen sperrt keinen fremden Namen', async () => {
    tisch();
    kommt(EVA, 'Eva', { key: 'mia' });
    expect(act(st, HOST, { type: 'kick', id: EVA })).toBeNull();
    hostCommit();
    const mia = kommt(MIA, 'Mia');
    expect(absagen(mia)).toEqual([]);
    expect(mia.von('welcome')).toHaveLength(1);
  });
});

describe('Größe der Ansicht', () => {
  it('Spicker: Wer sich mit falschem Schnappen den ganzen Stapel holt, sprengt keine Ansicht', async () => {
    tisch();
    const ben = kommt(BEN, '本'.repeat(16));
    for (let i = 1; i < 7; i++) kommt(`p-00000000010${i}`, `${i}${'漢'.repeat(15)}`);
    await partie('cabo', { snap: true, steal: true });
    bisDran(HOST);
    const stapel = st.cb!.deck.length;
    let max = 0;
    for (let i = 0; i < 400 && st.phase === 'play'; i++) {
      const row = st.cb!.P[BEN];
      // Eine Karte, die nicht passt, zuerst eine noch verdeckte: Jede offene steht mit Wert in der Ansicht
      const falsch = row.filter((x) => x.c.slice(1) !== st.cb!.pile.at(-1)!.slice(1));
      zug(ben, { type: 'cbsnap', id: (falsch.find((x) => !x.up) ?? falsch[0]).id });
      await vi.advanceTimersByTimeAsync(60);
      for (const p of st.players) max = Math.max(max, bytes({ ...viewFor(st, p.id), log: [] }));
    }
    const l = ben.von('state').at(-1)!;
    expect(st.log.filter((e) => e.k === 'cbsnap').length).toBeGreaterThan(stapel / 2);
    expect(Math.max(...ben.von('state').map(bytes))).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
    // Es bleibt Platz für den Verlauf, sonst sähe niemand mehr, was passiert
    expect(max).toBeLessThan(10_000);
    expect((l.s as View).log.length).toBeGreaterThan(20);
  });
});

describe('Dauerfeuer', () => {
  it('60 Nachrichten je Sekunde halten weder Uhr noch KI an, und die anderen bekommen höchstens 20 Ansichten je Sekunde', async () => {
    tisch();
    const ben = kommt(BEN, 'Ben');
    const mia = kommt(MIA, 'Mia');
    expect(act(st, HOST, { type: 'addbot' })).toBeNull();
    await partie('schnautz');
    const zuege = new Set<unknown>();
    const flut = [{ type: 'here' }, { type: 'vote', game: 'durak' }, { type: 'cosm', c: { avatar: 'x' } }, { type: 'heart', to: HOST }]; // prettier-ignore
    let meiste = 0;
    // Drei Leute mit 20 Sekunden: In 90 kämen auch ohne Flut manchmal nur fünf Stände zusammen
    for (let s = 0; s < 120; s++) {
      mia.sent.length = 0;
      for (let k = 0; k < 60; k++) {
        zug(ben, flut[k % flut.length]);
        if (k % 6 === 0) await vi.advanceTimersByTimeAsync(100);
      }
      meiste = Math.max(meiste, mia.von('state').length);
      zuege.add([st.phase, st.round, st.turn, st.last?.n].join('|'));
    }
    expect(zuege.size).toBeGreaterThan(5);
    // 20 aus der Bremse, dazu was Uhr und KI selbst auslösen
    expect(meiste).toBeLessThanOrEqual(26);
  });

  it('hält eine KI nicht auf, die als Geberin ihr erstes Blatt ansieht (ihre Wahl fällt mit Zufall)', async () => {
    let geber = 0;
    // Wie viele Saaten die KI zur Geberin machen, schwankt: weitersuchen, bis es genug sind
    for (let saat = 1000; geber < 6 && saat < 1200; saat++) {
      tisch(false, saat);
      const ben = kommt(BEN, 'Ben');
      expect(act(st, HOST, { type: 'addbot' })).toBeNull();
      await partie('schnautz');
      if (st.phase !== 'choose' || !seat(dran())?.bot) continue;
      geber++;
      for (let k = 0; k < 100 && st.phase === 'choose'; k++) {
        for (let i = 0; i < 6; i++) zug(ben, { type: 'heart', to: HOST });
        await vi.advanceTimersByTimeAsync(100);
      }
      expect(st.phase, `Saat ${saat}`).not.toBe('choose');
    }
    expect(geber).toBe(6);
  });
});

describe('Krumme Nachrichten', () => {
  it('kein hello wirft den Gastgeber um, und jede Ansicht kommt bei den anderen unverändert durch', async () => {
    tisch();
    const mia = kommt(MIA, 'Mia');
    const rng = rngF(99);
    const any = <T>(a: readonly T[]): T => a[Math.floor(rng() * a.length)];
    // prettier-ignore
    const junk: unknown[] = [
      undefined, null, 0, -1, 1e99, true, '', 'x', '__proto__', 'constructor', 'toString', [], {}, [null], [[1]],
      { length: 9 }, 'x'.repeat(5000), HOST, BEN, MIA, `k-${MIA}x`, '99.0.0', '0.0.1',
    ];
    // prettier-ignore
    const names = [
      '😂'.repeat(20), 'a\ud83d', '\ude00\ud83d', '\u200b', '\u202eMia', '<img src=x>', 'Mia', 'mia', 'МIА',
      'a\u0308'.repeat(20), '\u0000\u0007', 'İ'.repeat(16), '👨‍👩‍👧‍👦'.repeat(3), ' \ufeff ', '"\\\'&', '1'.repeat(16), 'Mia 2',
    ];
    const fehler = new Set<string>();
    let gesetzt = 0;
    for (let i = 0; i < 600; i++) {
      const m: Msg = { t: any(['hello', 'hello', 'hello', 'hello', 'act', 'ping', 'bye', 'handover-ok', 'quatsch']) };
      m.pid = rng() < 0.6 ? `p-${String(i).padStart(12, '0')}` : any(junk);
      m.key = rng() < 0.7 ? `k-${i}` : any(junk);
      m.name = rng() < 0.8 ? any(names) : any(junk);
      m.v = rng() < 0.9 ? APP_VERSION : any(junk);
      for (const f of ['kh', 'dh', 'ot', 'sl', 'pk', 'sg', 'ac', 'a']) if (rng() < 0.12) m[f] = any(junk);
      const was = JSON.stringify(m).slice(0, 160);
      const l = new Leitung();
      H.info.set(l as unknown as DataConnection, { seen: Date.now(), chat: 0, replaced: false });
      const sag = (x: unknown): void => hostMsg(l as unknown as DataConnection, JSON.parse(JSON.stringify(x)));
      const miaJetzt = () => JSON.stringify([seat(MIA)?.name, seat(MIA)?.online, H.keys[MIA], st.host]);
      const n = miaJetzt();
      mia.sent.length = 0;
      try {
        sag(m);
        if (rng() < 0.5) sag({ t: 'act', a: any(junk) });
        if (i % 20 === 0) await flush(2);
        hostCommit();
        gesetzt += l.von('welcome').length;
        sag({ t: 'bye' });
      } catch (e) {
        fehler.add(`wirft ${(e as Error).message}: ${was}`);
      }
      if (miaJetzt() !== n) fehler.add(`Mia verändert: ${was}`);
      for (const s of mia.von('state')) {
        const v = s.s as View;
        const sent = JSON.stringify(v);
        if (!sanitizeView(v)) fehler.add(`Ansicht verworfen: ${was}`);
        else if (JSON.stringify(v) !== sent) fehler.add(`Ansicht bereinigt: ${was}`);
      }
    }
    await flush();
    expect([...fehler].slice(0, 8)).toEqual([]);
    // Der Test zählt nur, wenn viele auch einen Platz bekamen
    expect(gesetzt).toBeGreaterThan(100);
    expect(mia.open).toBe(true);
  });
});

describe('Wissen über verdeckte Karten', () => {
  it('Spicker: Wer nach dem Ansehen geht und unter anderem Namen denselben Platz nimmt, sieht nicht alle vier Karten', async () => {
    registerGuard();
    tisch(true);
    const ben = kommt(BEN, 'Ben');
    kommt(MIA, 'Mia');
    await partie('cabo');
    expect(st.phase).toBe('peek');
    const [a, b, c, d] = st.cb!.P[BEN].map((s) => s.id);
    zug(ben, { type: 'cblook', ids: [a, b] });
    ben.hoert({ t: 'bye' });
    const eva = kommt(BEN, 'Eva', { key: 'k-neu' });
    expect(eva.von('welcome')).toMatchObject([{ pid: BEN }]);
    zug(eva, { type: 'cblook', ids: [c, d] });
    const gesehen = [ben, eva]
      .flatMap((l) => l.von('state'))
      .flatMap((m) => (m.s as View).cb?.reveal?.items.map((x) => x.slot) ?? []);
    // Ohne diese Zeile zählte ein Test, in dem niemand etwas sieht
    expect(gesehen).toContain(a);
    expect(new Set(gesehen).size).toBeLessThanOrEqual(2);
  });
});
