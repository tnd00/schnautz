/*
 * Ein ganzer Abend um Coins am echten Gastgeber: Hinsetzen, Konto beweisen (beleg.ts), Uhren (call.ts), Verzeichnis
 * (directory.ts), Einsätze prüfen (unpaid.ts), Partie, Wertung, nächste Partie. Nachgebaut sind nur der Draht, die Apps
 * der Gäste und der Server, der so antwortet wie tisch_melden und tisch_belege und dabei nach Kräften stört.
 *
 * Was immer gelten muss: Wer gesetzt hat, spielt zu Ende. Wer nicht gesetzt hat, spielt nicht mit. Vor jeder Partie kennt
 * der Server alle Konten am Tisch. Alle Geräte melden dieselbe Wertung. Und es geht immer weiter.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flush, Leitung, peers, speicher, uhren, type Msg } from './draht-hilfe';

vi.mock('../../src/net/peerlib', async () => (await import('./draht-hilfe')).peerlib);
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/net/siegel', async (o) => ({ ...(await o<object>()), ownSeal: async () => 'f'.repeat(32) }));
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

import { botDecide } from '../../src/bots/index';
import { APP_VERSION } from '../../src/content/version';
import { act } from '../../src/game/actions';
import { setOpenGuard } from '../../src/game/open-guard';
import { lastResultOf } from '../../src/game/result';
import { between } from '../../src/game/seats';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { resetBots } from '../../src/net/bots';
import { H, hostCommit, hostNew, stopHostClocks } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { leaveDone, leaveTable } from '../../src/ui/events';
import { showReject } from '../../src/ui/feedback';
import { rngF } from './helpers';

const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;
const st = (): State => H.st!;

/** Server: Zeile des Tisches, Anmeldungen, Einsätze je Partie */
const S = {
  key: '',
  at: 0,
  konten: [] as string[],
  tisch: new Map<string, string>(),
  /** Je Partie: Konten beim ersten Einsatz, wer gesetzt hat, wer nicht mehr darf */
  partien: new Map<string, { fest: string[]; ab: number; ja: Set<string>; zu: Set<string> }>(),
  /** Anteil der Anfragen, die schiefgehen */
  stoert: 0,
  /** Bis dahin nimmt er den Tisch nicht an (zu viele hinter einer Adresse) */
  voll: 0,
};
const partie = (key: string) => {
  if (!S.partien.has(key)) S.partien.set(key, { fest: [], ab: 0, ja: new Set(), zu: new Set() });
  return S.partien.get(key)!;
};
function server(name: string, b: Msg): [number, unknown] {
  if (name !== 'tisch_melden' && name !== 'tisch_belege') return [200, null];
  const k = b.p_schluessel as string;
  if (Date.now() < S.voll && name === 'tisch_melden') return [403, { code: '42501' }];
  if (!S.key && name === 'tisch_belege') return [409, { code: 'PT409' }];
  if (S.key && k !== S.key) return [410, { code: 'PT410' }];
  if (name === 'tisch_melden') {
    S.key = k;
    // Zu schnell nach der letzten übernommenen: verworfen, trotzdem 200
    if (Date.now() - S.at < 5000) return [200, { gesperrt: [], verworfen: true }];
    Object.assign(S, { at: Date.now(), konten: b.p_konten ?? [] });
    return [200, { gesperrt: [] }];
  }
  const konten = b.p_konten as string[];
  if (b.p_belege) {
    const n = b.p_belege as string[];
    return [200, { belegt: konten.map((a, i) => S.tisch.get(a) === n[i]), gesetzt: null }];
  }
  const p = partie(`${b.p_since as number}|${b.p_n as number}`);
  // Vor der ersten Zahlung weiß er nichts, die letzte Frage nimmt er erst 40 Sekunden danach an
  if (!p.ja.size) return [200, { belegt: null, gesetzt: null }];
  if (b.p_endgueltig && Date.now() < p.ab + 40_000) return [409, { code: 'PT409' }];
  if (b.p_endgueltig) konten.forEach((a) => p.ja.has(a) || p.zu.add(a));
  return [200, { belegt: null, gesetzt: konten.map((a) => p.ja.has(a) || (p.fest.includes(a) ? false : null)) }];
}
/** Die App eines Kontos setzt. false: Der Server nimmt es nicht (mehr) an, dann bleiben die Coins da */
function setzt(acc: string, since: number, n: number): boolean {
  const p = partie(`${since}|${n}`);
  if (!p.fest.length) Object.assign(p, { fest: [...S.konten], ab: Date.now() });
  if (!p.fest.includes(acc) || p.zu.has(acc)) return false;
  p.ja.add(acc);
  return true;
}

/** Wertung, die dieses Gerät meldet. Nur wer in der Partie saß, bekommt sie, und danach ändert sie sich nie */
function merke(wertung: Map<number, string>, v: View): void {
  const r = lastResultOf(v, App.code);
  if (!r) return;
  const neu = JSON.stringify(r.ranking);
  expect(wertung.get(r.n) ?? neu).toBe(neu);
  wertung.set(r.n, neu);
}

let rnd: () => number;
const sek = (a: number, b: number) => Date.now() + (a + rnd() * (b - a)) * 1000;

/** Ein Gast mit App: meldet sein Konto an, tippt „Bereit“, setzt, spielt, verliert mal das Netz */
class Gast {
  pid: string;
  key: string;
  acc: string;
  sl: string;
  l: Leitung | null = null;
  /** Nächster Anruf, wenn keine Leitung steht */
  ruftAn = 0;
  /** Wann er tippt, 0 ohne Vorhaben */
  tippt = 0;
  genannt = false;
  /** Partien, für die er schon entschieden hat */
  setztAb = new Map<number, number>();
  bezahlt = new Set<number>();
  gruende: unknown[] = [];
  /** Wertung je Partie, wie sie dieses Gerät melden würde */
  wertung = new Map<number, string>();
  /** `pech`: So oft kommt sein Einsatz gar nicht an */
  constructor(
    public name: string,
    i: number,
    public pech = 0,
  ) {
    this.pid = `p-00000000000${i}`;
    this.key = `k-${i}`;
    this.acc = ACC(i);
    this.sl = String(i).repeat(32);
  }
  get v(): View | null {
    return (this.l?.von('state').at(-1)?.s as View | undefined) ?? null;
  }
  anrufen(): void {
    const l = new Leitung();
    this.l = l;
    this.genannt = false;
    peers.at(-1)!.emit('connection', l);
    const n = l.von('nonce')[0].n as string;
    // Der Beweis zum Siegel (siegel-platz.test.ts) ist hier schon erbracht
    H.info.get(l as unknown as DataConnection)!.sl = this.sl;
    S.tisch.set(this.acc, n);
    l.hoert({ t: 'hello', pid: this.pid, key: this.key, name: this.name, v: APP_VERSION, sl: this.sl, ac: 1 });
    const w = l.von('welcome')[0];
    if (w) this.pid = w.pid as string;
  }
  schritt(): void {
    const l = this.l;
    if (!l?.open || l.von('reject').length || !l.von('welcome').length) {
      if (l?.von('reject').length) this.gruende.push(l.von('reject')[0].e);
      if (l) {
        this.l = null;
        this.ruftAn = sek(2, 12);
      } else if (Date.now() >= this.ruftAn) this.anrufen();
      return;
    }
    l.hoert({ t: 'ping' });
    const v = this.v!;
    const ich = v.players.find((p) => p.id === this.pid)!;
    const [since, , n] = v.eve! as [number, number, number];
    if (l.von('err').some((m) => m.e === 'stake.proof')) this.genannt = false;
    if (between(v)) {
      merke(this.wertung, v);
      if (!ich.acc) {
        if (!this.genannt) l.hoert({ t: 'act', a: { type: 'acc', id: this.acc } });
        this.genannt = true;
      } else if (!ich.ready) {
        this.tippt ||= sek(1, 8);
        if (Date.now() >= this.tippt) l.hoert({ t: 'act', a: { type: 'ready' } });
      }
      if (ich.ready) this.tippt = 0;
      return;
    }
    if (!this.setztAb.has(n)) this.setztAb.set(n, rnd() < this.pech ? Infinity : sek(0, 42));
    if (ich.acc && !this.bezahlt.has(n) && Date.now() >= this.setztAb.get(n)!) {
      expect(setzt(this.acc, since, n)).toBe(true);
      this.bezahlt.add(n);
    }
    // Nicht in den ersten Sekunden, sonst zahlt er offline nie: Das prüft einsatz-fehlt.test.ts
    if (this.bezahlt.has(n) && rnd() < 0.01) {
      l.close();
      this.ruftAn = sek(1, 40);
      return;
    }
    if (rnd() < 0.6) {
      const a = botDecide(v, rnd, 'normal');
      if (a) l.hoert({ t: 'act', a });
    }
  }
}

/** Gastgeberin: tippt, setzt und zieht wie alle anderen, nur ohne Draht */
const lena = { tippt: 0, setztAb: new Map<number, number>(), wertung: new Map<number, string>() };
function lenaSchritt(): void {
  const s = st();
  const me = s.players.find((p) => p.id === App.me)!;
  const v = viewFor(s, App.me);
  const [since, , n] = v.eve! as [number, number, number];
  if (between(s)) {
    merke(lena.wertung, v);
    if (me.ready || s.players.filter((p) => !p.bot).length < 2) return void (lena.tippt = 0);
    lena.tippt ||= sek(1, 8);
    if (Date.now() < lena.tippt) return;
    expect(act(s, App.me, { type: 'ready' })).toBeNull();
    return hostCommit();
  }
  if (!lena.setztAb.has(n)) lena.setztAb.set(n, sek(0, 42));
  if (Date.now() >= lena.setztAb.get(n)! && !partie(`${since}|${n}`).ja.has(ACC(1)))
    expect(setzt(ACC(1), since, n)).toBe(true);
  if (rnd() < 0.6) {
    const a = botDecide(v, rnd, 'normal');
    if (a && !act(s, App.me, a)) hostCommit();
  }
}

interface Abend {
  gaeste: Gast[];
  /** Je begonnener Partie: Plätze der Menschen mit Konto und was der Server da kannte */
  starts: Map<number, { konten: string[]; server: string[] }>;
  /** W124: Je Partie, wer beim Geben mitspielte, ohne gesetzt zu haben, und nach wie vielen Sekunden gegeben wurde */
  gegeben: Map<number, { ohne: string[]; sek: number }>;
  /** Hinweise zum Warten auf den Server in Bens Ansicht, in dieser Reihenfolge */
  gehalten: string[];
}
async function aufmachen(): Promise<void> {
  hostNew('Lena');
  peers.at(-1)!.auf();
  await flush();
  expect(act(st(), App.me, { type: 'rules', rules: { open: true, fill: false, stake: 400 } })).toBeNull();
  expect(act(st(), App.me, { type: 'game', game: 'schnautz' })).toBeNull();
  expect(act(st(), App.me, { type: 'acc', id: ACC(1) })).toBeNull();
  hostCommit();
  await flush();
}

/** Spielt, bis `n` Partien vorbei sind. So lange (`voll`) lehnt der Server den Tisch zuerst ab */
async function abend(seed: number, n: number, stoert: number, pech: number, voll = 0): Promise<Abend> {
  S.voll = Date.now() + voll;
  rnd = rngF(seed);
  await aufmachen();
  vi.spyOn(Math, 'random').mockImplementation(rngF(seed + 77));
  S.stoert = stoert;
  const gaeste = [new Gast('Ben', 2, pech), new Gast('Mia', 3)];
  const starts: Abend['starts'] = new Map();
  const gegeben: Abend['gegeben'] = new Map();
  let topf = 0;
  const gehalten: string[] = [];
  let phase = st().phase;
  let zuletzt = Date.now();
  let fertig = 0;
  while (fertig < n) {
    lenaSchritt();
    gaeste.forEach((g) => g.schritt());
    const hinweis = gaeste[0].v?.hold;
    if (hinweis && gehalten.at(-1) !== hinweis) gehalten.push(hinweis);
    const vorher = st().evening!.starts ?? 0;
    // Der Start selbst kommt aus der Uhr: gleich danach nachsehen, was der Server weiß
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(250);
      await flush(2);
      const k = st().evening!.starts ?? 0;
      if (k !== vorher && !starts.has(k))
        starts.set(k, {
          konten: st().players.flatMap((p) => (p.bot ? [] : [p.acc ?? 'fehlt'])),
          server: [...S.konten],
        });
      const v = viewFor(st(), gaeste[0].pid);
      if (st().phase === 'pot') {
        topf ||= Date.now();
        // Niemand hat etwas auf der Hand, auch der Gastgeber nicht
        expect([st().hands, st().deck, v.hands]).toEqual([{}, [], {}]);
      } else if (topf) {
        const { ja } = partie(`${st().evening!.since}|${k}`);
        const ohne = st().players.flatMap((p) => (p.bot || ja.has(p.acc!) ? [] : [p.name]));
        gegeben.set(k, { ohne, sek: (Date.now() - topf) / 1000 });
        topf = 0;
      }
    }
    if (st().phase !== phase) [phase, zuletzt] = [st().phase, Date.now()];
    if (st().phase === 'over') fertig = st().games;
    if (Date.now() - zuletzt > 1_800_000)
      throw new Error(
        `Startwert ${seed}: seit 30 Minuten ${phase}, ${JSON.stringify([H.call, H.hold, st().players, st().log.slice(-5)])}`,
      );
  }
  // Die letzte Wertung kommt noch bei allen an
  for (let i = 0; i < 3; i++) {
    lenaSchritt();
    gaeste.forEach((g) => g.schritt());
  }
  return { gaeste, starts, gegeben, gehalten };
}

beforeEach(async () => {
  uhren();
  peers.length = 0;
  speicher();
  Object.assign(S, { key: '', at: 0, konten: [], tisch: new Map(), partien: new Map(), stoert: 0, voll: 0 });
  Object.assign(lena, { tippt: 0, setztAb: new Map(), wertung: new Map() });
  for (const f of [showReject, leaveTable, leaveDone]) vi.mocked(f).mockClear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    const [status, body] = server(url.split('/').at(-1)!, JSON.parse(init.body) as Msg);
    const ok = () => new Response(JSON.stringify(body), { status });
    if (rnd() >= S.stoert) return ok();
    const wie = rnd();
    // Übernommen, aber die Antwort geht verloren
    if (wie < 0.3) throw new TypeError('Load failed');
    if (wie < 0.6) return new Response('Service Unavailable', { status: 503 });
    if (wie < 0.7) return new Response('<html>', { status: 200 });
    // Der Server weiß es bei einzelnen Konten nicht
    const o = body as { belegt?: unknown[] | null; gesetzt?: unknown[] | null } | null;
    if (wie < 0.85 && o && (o.belegt || o.gesetzt))
      return new Response(JSON.stringify({ belegt: o.belegt?.map(() => null), gesetzt: o.gesetzt?.map(() => null) }));
    await new Promise((r) => setTimeout(r, rnd() * 12_000));
    return ok();
  });
  setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null });
});
afterEach(async () => {
  if (H.hb) clearInterval(H.hb);
  H.hb = null;
  H.st = null;
  await vi.advanceTimersByTimeAsync(120_000);
  await flush();
  H.live = false;
  App.role = null;
  stopHostClocks();
  resetBots();
  setOpenGuard(null);
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Was in jedem Abend gelten muss */
function pruefe({ gaeste, starts, gegeben }: Abend, stoert: number): void {
  // W124: Jede Partie kam über den Topf, und ohne Störung sieht niemand Karten, der nicht gesetzt hat
  expect([...gegeben.keys()]).toEqual([...starts.keys()]);
  for (const [n, g] of gegeben) {
    if (!stoert) expect([n, g.ohne]).toEqual([n, []]);
    expect(g.sek).toBeLessThan(110);
  }
  for (const [n, s] of starts) {
    // Beim ersten Einsatz schreibt der Server die Konten fest, wer fehlt, könnte nicht setzen
    if (s.konten.length > 1) expect([n, s.server]).toEqual([n, expect.arrayContaining(s.konten)]);
    expect(s.konten).not.toContain('fehlt');
  }
  const alle = [...gaeste, { name: 'Lena', acc: ACC(1), wertung: lena.wertung }];
  for (const [n] of starts) {
    const w = alle.flatMap((g) => (g.wertung.has(n) ? [g.wertung.get(n)!] : []));
    // Alle Geräte melden dieselbe Rangliste, sonst zahlt der Server nichts aus
    expect(new Set(w).size, `Partie ${n}: ${w.join(' ')}`).toBeLessThanOrEqual(1);
  }
  for (const g of gaeste) {
    for (const n of g.bezahlt) {
      const w = lena.wertung.get(n);
      if (!w) continue;
      // Wer gesetzt hat, steht mit seinem Konto in der Wertung und gilt nicht als gegangen
      const r = (JSON.parse(w) as { acc?: string; left?: true }[]).find((x) => x.acc === g.acc);
      expect([g.name, n, r?.left]).toEqual([g.name, n, undefined]);
      expect(r).toBeDefined();
    }
    const nie = [...g.setztAb].filter(([, t]) => t === Infinity).length;
    // Der einzige Grund mitten in der Partie ist der fehlende Einsatz
    expect(g.gruende.filter((e) => e === 'stake.unpaid').length > 0).toBe(nie > 0);
    if (!stoert)
      expect(g.gruende.filter((e) => !['stake.unpaid', 'seat.fullPlaying', 'stake.soon'].includes(String(e)))).toEqual(
        [],
      );
  }
  expect(vi.mocked(leaveTable).mock.calls).toEqual([]);
  expect(vi.mocked(leaveDone).mock.calls).toEqual([]);
}

it('Alle setzen: drei Partien nacheinander, niemand fliegt, alle melden dieselbe Wertung', async () => {
  const a = await abend(1, 3, 0, 0);
  expect(a.starts.size).toBeGreaterThanOrEqual(3);
  pruefe(a, 0);
  expect(a.gaeste.flatMap((g) => g.gruende)).toEqual([]);
  expect(vi.mocked(showReject).mock.calls).toEqual([]);
});

it.each([2, 3, 4])(
  'Bens Einsatz kommt manchmal nicht an: Er setzt aus und ist danach wieder dabei (%i)',
  async (seed) => {
    const a = await abend(seed, 4, 0, 0.5);
    pruefe(a, 0);
    // Mia hat immer gesetzt, sie spielt jede Partie zu Ende
    expect(a.gaeste[1].gruende).toEqual([]);
  },
);

it.each([11, 12, 13, 14, 15, 16])(
  'Der Server stört bei jeder vierten Anfrage: Niemand verliert deshalb einen bezahlten Platz (%i)',
  async (seed) => {
    pruefe(await abend(seed, 3, 0.25, 0.3), 0.25);
  },
);

it('Der Server nimmt den Tisch erst nach drei Minuten an: Alle bleiben sitzen, sehen den Grund und spielen dann', async () => {
  const a = await abend(5, 1, 0, 0, 180_000);
  pruefe(a, 0);
  expect(a.gaeste.flatMap((g) => g.gruende)).toEqual([]);
  expect(vi.mocked(showReject).mock.calls).toEqual([]);
  expect(a.gehalten).toEqual(['wait', 'long']);
});
