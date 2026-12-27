/*
 * Fragen 89 und 106: Was an Tischen um Coins gemeldet wird, wenn jemand auflöst, ins Funkloch gerät oder der Tisch den
 * Gastgeber wechselt. Grundsatz: Zwei Meldungen zu einer Partie widersprechen sich nie, sonst zahlt der Server allen nur
 * den Einsatz zurück. Wer selbst ohne Netz war (src/net/outage.ts), wertet nicht (`ohne`).
 *
 * Mehrere echte Geräte (Gast, Gastgeber, Übergabe, Siegel und Brücke) spielen über einen nachgebauten Vermittlungsserver.
 * Funkloch heißt: Pakete verschwinden, keine Leitung meldet ein Ende. Wie lange das im echten Netz so bleibt, ist nicht
 * gemessen, die Zeiten im Modell stehen bei HALTE_MS und MERKT_MS.
 */
import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { flush, Leitung, PeerNachbau, uhren, type Msg } from './draht-hilfe';
import { playOut, rngF } from './helpers';
import type { Action, State } from '../../src/game/types';

/* ---------- Geräte: Jedes hat eigene Module, eigenen Speicher und eigene Uhren ---------- */

interface Geraet {
  name: string;
  id: string;
  mem: Map<string, string>;
  /** Hat Empfang */
  netz: boolean;
  /** App beendet: Uhren stehen, das System schließt die Leitung zum Server */
  tot: boolean;
  /** Ein Ablauf hält neue Ansichten zurück (SEQ.next), App.view bleibt stehen */
  haelt: boolean;
  /** Hält die Tab-Sperre des Gastgebers */
  sperre: boolean;
  peers: NetzPeer[];
  posted: Msg[];
  App: (typeof import('../../src/ui/app'))['App'];
  watch: (typeof import('../../src/ui/app'))['watch'];
  G: (typeof import('../../src/net/guest'))['G'];
  H: (typeof import('../../src/net/host'))['H'];
  send: (typeof import('../../src/core/api'))['send'];
  leave: (typeof import('../../src/ui/events'))['leaveTable'];
  commit: () => void;
  gast: (code: string) => void;
}
const ort = new AsyncLocalStorage<Geraet>();
const hier = (): Geraet => ort.getStore()!;

/**
 * Der Modulspeicher von Vitest hängt hier am Gerät statt an der Datei, sonst träfe ein nachgeladenes Stück (import() in
 * host.ts und guest.ts) das falsche Gerät.
 * shortcut: greift in Vitest hinein (`__vitest_worker__`), findet es das nicht mehr, scheitert der erste Test sofort.
 */
type Knoten = { promise?: unknown; exports?: unknown; evaluated?: boolean };
const LEER = {};
function jeGeraet(k: Knoten): void {
  const zellen = new WeakMap<object, Knoten>([
    [LEER, { promise: k.promise, exports: k.exports, evaluated: k.evaluated }],
  ]);
  const zelle = (): Knoten => {
    const d = ort.getStore() ?? LEER;
    if (!zellen.has(d)) zellen.set(d, { evaluated: false });
    return zellen.get(d)!;
  };
  for (const f of ['promise', 'exports', 'evaluated'] as const)
    Object.defineProperty(k, f, { get: () => zelle()[f], set: (v: never) => void (zelle()[f] = v) });
}
beforeAll(() => {
  const { idToModuleMap: alle } = (
    globalThis as unknown as { __vitest_worker__: { evaluatedModules: { idToModuleMap: Map<string, Knoten> } } }
  ).__vitest_worker__.evaluatedModules;
  const eigen = (id: string) => id.includes('/src/') && !id.startsWith('mock:');
  alle.forEach((k, id) => eigen(id) && jeGeraet(k));
  const set = alle.set.bind(alle);
  alle.set = (id, k) => (eigen(id) && jeGeraet(k), set(id, k));
});

vi.mock('../../src/net/peerlib', () => ({ loadPeer: async () => undefined, peerLib: () => ({ Peer: NetzPeer }) }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => hier().id.slice(-2).repeat(8), deviceId: () => 'd' }));
vi.mock('../../src/net/tablock', async (orig) => ({
  ...(await orig<object>()),
  browserLocks: () => null,
  browserBus: () => null,
  tryHostLock: async () => (hier().sperre = true),
  releaseHostLock: () => void (hier().sperre = false),
}));
vi.mock('../../src/ui/apply', () => ({
  applyView: (v: never) => {
    if (hier().haelt) return;
    hier().App.view = v;
    hier().watch.fn?.();
  },
}));
vi.mock('../../src/ui/screens', () => ({
  screenNow: 'game',
  setNet: (s: never) => void (hier().App.net = s),
  setWait: vi.fn(),
  showScreen: vi.fn(),
}));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/start', async (orig) => ({
  ...(await orig<object>()),
  renderResume: vi.fn(),
  showStartError: vi.fn(),
  endInvite: vi.fn(),
  initStart: vi.fn(),
}));
vi.mock('../../src/ui/effects', () => ({ hostNote: vi.fn(), effects: vi.fn() }));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $: () => ({ value: '', style: {}, classList: { add() {}, remove() {}, toggle() {} } }),
}));

/* ---------- Netz ---------- */

/** So lange hält der Vermittlungsserver den Code eines Geräts ohne Empfang (guest.ts nennt bis zu 100 s) */
const HALTE_MS = 90_000;
let halte = HALTE_MS;
/** So lange braucht der Vermittlungsserver für eine Antwort */
let antwort = 100;
/** So spät merkt ein Gerät nach dem Funkloch, dass der Server es vergessen hat (Takt von PeerJS) */
const MERKT_MS = 5000;
const CODE = 'ABCDE';
const TISCH = `schnautz-tisch-v1-${CODE}`;
const SERVER = new Map<string, NetzPeer>();
let nr = 0;

class NetzLeitung extends Leitung {
  dev = hier();
  gegen: NetzLeitung | null = null;
  /** Beide Seiten haben Empfang, sonst verschwindet, was hinausgeht */
  private drueben(fn: (g: NetzLeitung) => void): void {
    const g = this.gegen;
    if (!g || !this.dev.netz || !g.dev.netz) return;
    ort.run(g.dev, () => setTimeout(() => g.open && g.dev.netz && fn(g), 30));
  }
  override send(m: Msg): void {
    super.send(m);
    const x = this.sent.at(-1)!;
    this.drueben((g) => g.hoert(x));
  }
  override close(): void {
    const war = this.open;
    super.close();
    if (war) this.drueben((g) => g.close());
  }
}

class NetzPeer extends PeerNachbau {
  dev = hier();
  private alle: NetzLeitung[] = [];
  private war = false;
  constructor(id?: unknown) {
    super(typeof id === 'string' ? id : `gast-${++nr}`);
    this.dev.peers.push(this);
    this.melden();
  }
  private melden(): void {
    setTimeout(() => {
      if (this.destroyed) return;
      if (!this.dev.netz) return this.melden();
      const da = SERVER.get(this.id);
      if (da && da !== this) {
        // Wie _abort in PeerJS: Wer schon einmal angemeldet war, bleibt mit seinen Leitungen bestehen
        this.fehler('unavailable-id');
        return this.war ? this.disconnect() : this.destroy();
      }
      SERVER.set(this.id, this);
      this.war = true;
      this.auf();
    }, 200);
  }
  vergessen(): void {
    if (SERVER.get(this.id) === this) SERVER.delete(this.id);
  }
  override connect(to: string): Leitung {
    const l = new NetzLeitung(false, to);
    this.wege.push(l);
    this.alle.push(l);
    setTimeout(() => {
      if (!this.dev.netz) return;
      const z = SERVER.get(to);
      if (!z) return void setTimeout(() => this.dev.netz && !this.destroyed && this.fehler('peer-unavailable'), 5000);
      // Hat der andere gerade keinen Empfang, hängt der Versuch
      if (!z.dev.netz) return;
      ort.run(z.dev, () => {
        const g = new NetzLeitung(false, this.id);
        [l.gegen, g.gegen] = [g, l];
        z.alle.push(g);
        z.emit('connection', g);
        setTimeout(() => {
          if (l.zu || g.zu || !l.dev.netz || !g.dev.netz) return;
          g.auf();
          ort.run(l.dev, () => l.auf());
        }, 300);
      });
    }, 100);
    return l;
  }
  override reconnect(): void {
    super.reconnect();
    if (!this.disconnected || this.destroyed) return;
    this.disconnected = false;
    this.melden();
  }
  override disconnect(): void {
    if (!this.disconnected) super.disconnect();
  }
  override destroy(): void {
    if (this.dev.netz) this.vergessen();
    super.destroy();
    this.alle.forEach((l) => l.close());
  }
}

/** Kein Empfang mehr. Nach HALTE_MS vergisst der Server das Gerät, das merkt es erst nach der Rückkehr */
function funkloch(d: Geraet): void {
  d.netz = false;
  const da = [...SERVER.values()].filter((p) => p.dev === d);
  const weg = setTimeout(() => da.forEach((p) => p.vergessen()), halte);
  zurueck.set(d, () => {
    clearTimeout(weg);
    d.netz = true;
    ort.run(d, () =>
      da
        .filter((p) => SERVER.get(p.id) !== p)
        .forEach((p) => setTimeout(() => !p.destroyed && !p.disconnected && p.weg(), MERKT_MS)),
    );
  });
}
const zurueck = new Map<Geraet, () => void>();
const empfang = (d: Geraet): void => zurueck.get(d)!();

/** App beendet: Beim Server ist der Code sofort frei, die Leitungen zu den anderen melden nichts */
function absturz(d: Geraet): void {
  Object.assign(d, { netz: false, tot: true });
  d.peers.forEach((p) => p.vergessen());
}

/* ---------- Ablauf ---------- */

/** crypto.subtle rechnet in echter Zeit, die falsche Uhr wartet darauf */
let rechnet = 0;
async function warte(ms: number, bis?: () => boolean): Promise<void> {
  for (let t = 0; t < ms && !bis?.(); t += 500) {
    await vi.advanceTimersByTimeAsync(500);
    do await flush(2);
    while (rechnet);
  }
}

const IDS = ['h-00000000000a', 'p-00000000000b', 'p-00000000000c'];
const konto = (i: number): string => `3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2${i}`;

async function geraet(name: string, i: number, mem = new Map<string, string>()): Promise<Geraet> {
  const d = {
    name,
    id: IDS[i],
    mem,
    netz: true,
    tot: false,
    haelt: false,
    sperre: false,
    peers: [],
    posted: [],
  } as unknown as Geraet;
  await ort.run(d, async () => {
    // Erst allein: Gleichzeitig geladen liefe show.ts, bevor host.ts sein `H` hat
    await import('../../src/net/host');
    const [app, guest, host, api, bots, events, bruecke] = await Promise.all([
      import('../../src/ui/app'),
      import('../../src/net/guest'),
      import('../../src/net/host'),
      import('../../src/core/api'),
      import('../../src/net/bots'),
      import('../../src/ui/events'),
      import('../../src/native/bridge'),
      // Nachgeladene Stücke jetzt schon, im Ablauf kommen sie dann ohne echte Wartezeit
      import('../../src/net/handover'),
      import('../../src/net/siegel'),
      import('../../src/net/proof'),
      import('../../src/net/call'),
      import('../../src/net/beleg'),
      import('../../src/net/directory'),
      import('../../src/content/texts/quick'),
      import('../../src/ui/open').then((m) => m.loadGuard()),
    ]);
    Object.assign(d, { App: app.App, watch: app.watch, G: guest.G, H: host.H, send: api.send });
    d.leave = events.leaveTable;
    d.commit = host.hostCommit;
    d.gast = (code) => guest.guestStart(code, name, d.id);
    d.App.coins = true;
    // KIs ziehen hier nur über zuEnde
    bots.BOTS.hold = true;
    bruecke.initBridge();
  });
  return d;
}
const bei = <T>(d: Geraet, fn: () => T): T => ort.run(d, fn);
const act = (d: Geraet, a: Action): void => bei(d, () => d.send({ t: 'act', a }));

/** Wem der Tischcode beim Server gehört */
const gastgeber = (): string => SERVER.get(TISCH)?.dev.name ?? 'niemand';

/** Tisch mit Einsatz über den echten Weg: beitreten, Konto, „Bereit“, die Uhr in call.ts startet */
async function tisch(...leute: string[]): Promise<Geraet[]> {
  const ds: Geraet[] = [];
  for (const [i, n] of leute.entries()) ds.push(await geraet(n, i));
  const [lena, ...gaeste] = ds;
  bei(lena, () => lena.send({ t: 'host', name: lena.name }));
  lena.id = lena.App.me;
  // Der Code ist sonst zufällig
  lena.App.code = CODE;
  lena.H.peer!.destroy();
  lena.H.peer = null;
  const { hostResume } = await bei(lena, () => import('../../src/net/host'));
  bei(lena, () => hostResume({ code: CODE, me: lena.id, name: lena.name, st: lena.H.st!, keys: {}, ts: Date.now() }));
  await warte(1000);
  Object.assign(lena.H.st!.rules, { open: true, stake: 400, fill: false, turnSecs: 0 });
  bei(lena, lena.commit);
  for (const g of gaeste) {
    bei(g, () => g.gast(CODE));
    await warte(3000);
  }
  for (const [i, d] of ds.entries()) act(d, { type: 'acc', id: konto(i) });
  await warte(1000);
  for (const d of ds) act(d, { type: 'ready' });
  await warte(3000);
  for (const d of ds) expect([d.App.me, d.App.view?.phase], d.name).toEqual([d.id, 'choose']);
  namen = Object.fromEntries(ds.map((d) => [d.id, d.name]));
  return ds;
}

/** Der Gastgeber spielt mit seinem Stand allein weiter, bis `ziel` stimmt (die KI zieht für alle, die fehlen) */
function spielt(d: Geraet, ziel: (st: State) => boolean): void {
  for (let seed = 1; seed < 500; seed++) {
    const probe = structuredClone(d.H.st!);
    playOut(probe, rngF(seed), ziel);
    if (!ziel(probe)) continue;
    playOut(d.H.st!, rngF(seed), ziel);
    return bei(d, d.commit);
  }
  throw new Error('kein Verlauf, der dazu passt');
}
/** Zu Ende, mit genau dieser Reihenfolge vom Ersten zum Letzten */
const zuEnde = (d: Geraet, ...plaetze: Geraet[]): void =>
  spielt(
    d,
    (st) => st.phase === 'over' && plaetze.every((p, i) => st.prev!.rk[i][0] === p.id && st.prev!.rk[i][1] === i + 1),
  );

/**
 * Was die App dieses Geräts als `result` bekam, Nummer der Partie und Plätze in Reihenfolge. „weg“ (`left`) zählt beim
 * Server als 0 (konto.rangliste), „Lena 2“ und „Lena 2 weg“ widersprechen sich dort also
 */
let namen: Record<string, string> = {};
function meldungen(d: Geraet): string[] {
  return d.posted
    .filter((m) => m.e === 'result')
    .map((m) => {
      const r = m.ranking as { id: string; place: number; left?: true; acc?: string }[];
      expect(r.every((x) => x.acc)).toBe(true);
      const plaetze = r.map((x) => `${namen[x.id]} ${x.place}${x.left ? ' weg' : ''}`).join(', ');
      return `${m.abort ? 'Abbruch' : 'Ende'} ${String(m.n)}: ${plaetze}`;
    });
}

/** Alles, was die App zu einer Partie erfährt, in Reihenfolge. `spaet` heißt: Sie zeigt den Tisch schon nicht mehr */
const alles = (d: Geraet): string[] =>
  d.posted
    .filter((m) => ['left', 'result', 'ohne'].includes(m.e as string))
    .map((m) => `${String(m.e)} ${String(m.n)}${m.abort ? ' Abbruch' : ''}${m.late ? ' spaet' : ''}`);

beforeEach(() => {
  uhren();
  halte = HALTE_MS;
  antwort = 100;
  SERVER.clear();
  zurueck.clear();
  namen = {};
  vi.stubEnv('VITE_NO_LIVE', '1');
  // Uhren gehören dem Gerät, das sie stellt, und stehen, wenn die App beendet ist
  for (const f of ['setTimeout', 'setInterval'] as const) {
    const echt = globalThis[f] as (fn: () => void, ms?: number) => unknown;
    vi.stubGlobal(f, (fn: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
      const d = ort.getStore();
      return echt(
        AsyncResource.bind(() => void (d?.tot || fn(...a))),
        ms,
      );
    });
  }
  const { subtle } = globalThis.crypto;
  const zaehlt = new Proxy(subtle, {
    get: (t, k) => {
      const f = t[k as 'digest'] as unknown as (...a: unknown[]) => Promise<unknown>;
      return (...a: unknown[]) => (rechnet++, f.apply(t, a).finally(() => rechnet--));
    },
  });
  // Kennungen und Karten aus festem Startwert
  const zufall = rngF(7);
  const getRandomValues = (a: Uint32Array) => {
    for (let i = 0; i < a.length; i++) a[i] = Math.floor(zufall() * 2 ** 32);
    return a;
  };
  vi.stubGlobal('crypto', { subtle: zaehlt, getRandomValues });
  for (const [k, vor] of [
    ['localStorage', 'l:'],
    ['sessionStorage', 's:'],
  ])
    vi.stubGlobal(k, {
      getItem: (x: string) => hier().mem.get(vor + x) ?? null,
      setItem: (x: string, v: string) => void hier().mem.set(vor + x, v),
      removeItem: (x: string) => void hier().mem.delete(vor + x),
    });
  // Frage an den Vermittlungsserver (outage.ts), ohne Empfang kommt nie etwas zurück
  vi.stubGlobal('fetch', (url: string, { signal }: { signal: AbortSignal }) => {
    const d = hier();
    return new Promise((ok, weg) => {
      // Den TURN-Zugang gibt es hier nicht
      if (url !== 'https://0.peerjs.com/peerjs/id') return;
      signal.addEventListener('abort', () => weg(new Error('abgebrochen')));
      if (d.netz) setTimeout(() => d.netz && ok({ ok: true }), antwort);
    });
  });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.stubGlobal('history', { replaceState: () => undefined });
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: Msg) => void hier().posted.push(m) } } });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

/** Sekunden ab jetzt, bis `d` den Tischcode hat */
async function hatCode(d: Geraet): Promise<number> {
  const ab = Date.now();
  await warte(300_000, () => gastgeber() === d.name);
  expect(gastgeber()).toBe(d.name);
  return (Date.now() - ab) / 1000;
}
/** Wo ein Gerät am Ende steht */
const wo = (d: Geraet): string =>
  `${d.App.role} ${d.App.net}, ${d.App.me === d.id ? 'eigener Platz' : 'anderer Platz'}, ${d.App.view?.phase}`;

const ABBRUCH = 'Abbruch 1: Ben 1, Lena 2 weg';
/** Für diese Partie kommt von dem Gerät kein Ergebnis mehr */
const OHNE = ['ohne 1'];

describe('H1: Ein Gast ist kurz ohne Netz, die Partie endet, der Gastgeber geht', () => {
  it.each([
    ['Lena', 2, 16, 'Ende 1: Lena 1, Ben 2'],
    ['Ben', 16, 2, 'Ende 1: Ben 1, Lena 2'],
  ])(
    '%s gewinnt, der Gast übernimmt nach einer Minute ohne Wertung, das Ergebnis des Gastgebers zählt',
    async (sieger, bisGehen, bisNetz, ende) => {
      const [lena, ben] = await tisch('Lena', 'Ben');
      funkloch(ben);
      await warte(2000);
      zuEnde(lena, ...(sieger === 'Lena' ? [lena, ben] : [ben, lena]));
      // Vor 16 s hält der Gastgeber den Gast noch für da und will ihm den Tisch übergeben, das ändert nichts
      await warte(bisGehen * 1000);
      bei(lena, () => lena.leave());
      await warte(bisNetz * 1000);
      empfang(ben);
      // Er ist da schon 40 s wieder online
      expect(await hatCode(ben)).toBeGreaterThan(38);
      await warte(20_000);
      expect([meldungen(lena), alles(ben)]).toEqual([[ende], OHNE]);
      expect(wo(ben)).toBe('host online, eigener Platz, lobby');
    },
  );

  it('Zu dritt melden zwei das Ergebnis, der dritte nichts Falsches', async () => {
    const [lena, ben, mia] = await tisch('Lena', 'Ben', 'Mia');
    funkloch(ben);
    await warte(17_000);
    zuEnde(lena, mia, ben, lena);
    await warte(1000);
    bei(lena, () => lena.leave());
    await warte(8000);
    bei(mia, () => mia.leave());
    await warte(1000);
    empfang(ben);
    await hatCode(ben);
    await warte(5000);
    const ende = ['Ende 1: Mia 1, Ben 2, Lena 3'];
    expect([lena, mia, ben].map(meldungen)).toEqual([ende, ende, []]);
    expect(alles(ben)).toEqual(OHNE);
  });

  it('Stürzt der Gastgeber nach dem Ende ab, übernimmt, wer alles gesehen hat, nicht der Gast mit der Lücke', async () => {
    const [lena, ben, mia] = await tisch('Lena', 'Ben', 'Mia');
    funkloch(ben);
    await warte(8000);
    zuEnde(lena, mia, ben, lena);
    await warte(2000);
    absturz(lena);
    await warte(10_000);
    empfang(ben);
    await hatCode(mia);
    await warte(30_000);
    const ende = ['Ende 1: Mia 1, Ben 2, Lena 3'];
    expect([lena, mia, ben].map(meldungen)).toEqual([ende, ende, ende]);
    expect(wo(ben)).toBe('guest online, eigener Platz, lobby');
  });

  it('Ist der Gastgeber noch am Tisch, bekommt der Gast das Ergebnis und alle melden dasselbe', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(ben);
    await warte(18_000);
    zuEnde(lena, lena, ben);
    await warte(4000);
    empfang(ben);
    await warte(80_000);
    expect([meldungen(lena), meldungen(ben)]).toEqual([['Ende 1: Lena 1, Ben 2'], ['Ende 1: Lena 1, Ben 2']]);
  });

  it.each(['geht mitten in der Partie', 'stürzt ab'])(
    'Der Gastgeber %s, während der Gast ohne Netz ist: Der Gast wertet nicht, wer auflöst, meldet den Abbruch',
    async (wie) => {
      const [lena, ben] = await tisch('Lena', 'Ben');
      funkloch(ben);
      await warte(18_000);
      if (wie === 'stürzt ab') absturz(lena);
      else bei(lena, () => lena.leave());
      await warte(4000);
      empfang(ben);
      await hatCode(ben);
      await warte(20_000);
      expect([meldungen(lena), alles(ben)]).toEqual([wie === 'stürzt ab' ? [] : [ABBRUCH], OHNE]);
    },
  );
});

describe('H2: Der Gastgeber ist lange ohne Netz, ein Gast übernimmt', () => {
  it.each([
    [30, 60, 66],
    [90, 90, 110],
  ])(
    'Vergisst der Server den Code nach %i s, übernimmt der Gast nach %i bis %i s, nie vorher',
    async (sek, von, bis) => {
      halte = sek * 1000;
      const [lena, ben] = await tisch('Lena', 'Ben');
      funkloch(lena);
      const s = await hatCode(ben);
      expect([s > von, s < bis, s]).toEqual([true, true, s]);
    },
  );

  it.each([40, 70])('Nach %i s zurück hat er den Code noch, das Ergebnis zählt bei beiden', async (sek) => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(lena);
    await warte(20_000);
    zuEnde(lena, lena, ben);
    await warte(sek * 1000 - 20_000);
    empfang(lena);
    await warte(60_000);
    expect([meldungen(lena), meldungen(ben)]).toEqual([['Ende 1: Lena 1, Ben 2'], ['Ende 1: Lena 1, Ben 2']]);
    expect([wo(lena), wo(ben)]).toEqual(['host online, eigener Platz, over', 'guest online, eigener Platz, over']);
  });

  it.each([
    // Schon 2 s nach dem Abriss zu Ende: Der Gast gilt beim Gastgeber noch als da
    ['Lena', 2],
    ['Lena', 20],
    ['Ben', 20],
  ])(
    '%s gewinnt gegen die KI nach %i s: Das Ergebnis wartet, der Gastgeber meldet am Ende dasselbe wie der Gast',
    async (sieger, nach) => {
      const [lena, ben] = await tisch('Lena', 'Ben');
      funkloch(lena);
      await warte(nach * 1000);
      expect(lena.H.st!.players[1].online).toBe(nach < 16);
      zuEnde(lena, ...(sieger === 'Lena' ? [lena, ben] : [ben, lena]));
      await hatCode(ben);
      await warte(40_000);
      expect([alles(lena), meldungen(ben)]).toEqual([[], [ABBRUCH]]);
      empfang(lena);
      await warte(30_000);
      // Er findet den Code belegt, bekommt über das Siegel seinen eigenen Platz und liest dort den Abbruch
      expect([wo(lena), wo(ben)]).toEqual(['guest online, eigener Platz, lobby', 'host online, eigener Platz, lobby']);
      expect(ben.H.st!.players).toMatchObject([{ id: lena.id, online: true }, { id: ben.id }]);
      expect([meldungen(lena), meldungen(ben)]).toEqual([[ABBRUCH], [ABBRUCH]]);
      expect([alles(lena).length, alles(ben).length]).toEqual([1, 1]);
    },
  );

  it('Läuft seine Partie noch, liest er am eigenen Platz den Abbruch und meldet dasselbe wie der Gast', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(lena);
    await warte(20_000);
    const n = lena.H.st!.n;
    spielt(lena, (st) => st.n > n + 5 && st.phase === 'play');
    await warte(130_000);
    empfang(lena);
    await warte(30_000);
    expect([meldungen(lena), meldungen(ben)]).toEqual([[ABBRUCH], [ABBRUCH]]);
    expect(wo(lena)).toBe('guest online, eigener Platz, lobby');
  });

  it.each([
    // Sein Verlauf ist nicht weiter als der Abbruch, den bekommt jeder am Tisch als neu gemeldet (events in bridge.ts)
    ['ohne weiteren Zug', [ABBRUCH]],
    ['nach weiteren Zügen', []],
  ])('Passt das Siegel nicht, sitzt er auf einem neuen Platz und meldet %s: %j', async (wie, meldet) => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(lena);
    await warte(20_000);
    const n = lena.H.st!.n;
    if (meldet.length === 0) spielt(lena, (st) => st.n > n + 5 && st.phase === 'play');
    await hatCode(ben);
    ben.H.st!.players[0].sl = '0'.repeat(32);
    empfang(lena);
    await warte(40_000);
    expect(wo(lena), wie).toBe('guest online, anderer Platz, lobby');
    expect([meldungen(lena), meldungen(ben)]).toEqual([meldet, [ABBRUCH]]);
    // Der eigene Platz steht nicht in der Wertung, die Rangliste nach Konten stimmt trotzdem
    expect(lena.posted.filter((m) => m.e === 'result').every((m) => m.place === 0)).toBe(true);
  });

  it('Zu dritt melden beide Gäste denselben Abbruch, lange bevor der Gastgeber wieder Netz hat', async () => {
    const [lena, ben, mia] = await tisch('Lena', 'Ben', 'Mia');
    funkloch(lena);
    await warte(20_000);
    zuEnde(lena, lena, ben, mia);
    await hatCode(ben);
    await warte(15_000);
    const abbruch = ['Abbruch 1: Ben 1, Mia 1, Lena 3 weg'];
    // Beim Server ist die Partie damit fertig (konto.auswerten: mehr als die Hälfte, der Fehlende steht überall auf 0)
    expect([ben, mia].map(meldungen)).toEqual([abbruch, abbruch]);
    empfang(lena);
    await warte(30_000);
    expect([lena, ben, mia].map(meldungen)).toEqual([abbruch, abbruch, abbruch]);
    expect([lena, ben, mia].map(wo)).toEqual([
      'guest online, eigener Platz, lobby',
      'host online, eigener Platz, lobby',
      'guest online, eigener Platz, lobby',
    ]);
  });

  it('Hat der Gast übernommen und ist wieder gegangen, bleibt der Gastgeber mit seinem Ergebnis am Tisch', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(lena);
    await warte(20_000);
    zuEnde(lena, lena, ben);
    await hatCode(ben);
    bei(ben, () => ben.leave());
    await warte(10_000);
    empfang(lena);
    await warte(30_000);
    expect(wo(lena)).toBe('host online, eigener Platz, over');
    expect([meldungen(lena), meldungen(ben)]).toEqual([['Ende 1: Lena 1, Ben 2'], [ABBRUCH]]);
  });
});

describe('Beide zugleich ohne Netz, die Partie läuft noch', () => {
  /** Wer nach wie vielen Sekunden wieder Netz hat */
  async function zurueckNach(ben: number, lena: number, ende = false): Promise<Geraet[]> {
    const [l, b] = await tisch('Lena', 'Ben');
    funkloch(l);
    funkloch(b);
    await warte(20_000);
    if (ende) zuEnde(l, l, b);
    const [erster, zweiter] = ben <= lena ? [b, l] : [l, b];
    await warte(Math.min(ben, lena) * 1000 - 20_000);
    empfang(erster);
    await warte(Math.abs(ben - lena) * 1000);
    empfang(zweiter);
    await warte(40_000);
    return [l, b];
  }

  it.each([
    [70, 70],
    [100, 100],
    // Der Gast lässt dem Gastgeber nach seiner Rückkehr 20 s Vorrang und übernimmt nie ohne Netz
    [100, 105],
    [100, 115],
    [100, 70],
    [150, 150],
    [150, 145],
  ])('Gast nach %i s, Gastgeber nach %i s zurück: Die Partie geht weiter, niemand meldet', async (ben, lena) => {
    const [l, b] = await zurueckNach(ben, lena);
    expect([wo(l), wo(b)]).toEqual(['host online, eigener Platz, choose', 'guest online, eigener Platz, choose']);
    expect([meldungen(l), meldungen(b)]).toEqual([[], []]);
  });

  it.each([
    [70, 100],
    [100, 130],
  ])('Gast nach %i s, Gastgeber nach %i s zurück: Die Partie bricht ab, niemand wertet', async (ben, lena) => {
    const [l, b] = await zurueckNach(ben, lena);
    expect([wo(l), wo(b)]).toEqual(['guest online, eigener Platz, lobby', 'host online, eigener Platz, lobby']);
    expect([alles(l), alles(b)]).toEqual([OHNE, OHNE]);
  });

  it('Ohne Netz übernimmt niemand, auch nicht nach 120 s', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(lena);
    funkloch(ben);
    await warte(115_000);
    expect(ben.App.role).toBe('guest');
    await warte(10_000);
    expect([ben.App.role, ben.netz, alles(ben)]).toEqual(['guest', false, []]);
  });

  it.each([
    [100, 100, 'result 1'],
    [100, 115, 'result 1'],
    // Der Gast hat übernommen, niemand kann mehr werten, alle bekommen zurück
    [100, 130, 'ohne 1'],
  ])(
    'Der Gastgeber hat allein zu Ende gespielt, Gast nach %i s, er nach %i s zurück: Beide melden „%s“',
    async (ben, lena, beide) => {
      const [l, b] = await zurueckNach(ben, lena, true);
      expect([alles(l), alles(b)]).toEqual([[beide], [beide]]);
      if (beide !== 'ohne 1') expect(meldungen(l)).toEqual(meldungen(b));
    },
  );
});

describe('Zu dritt: Der Gastgeber stürzt ab, Ben ist der erste Nachfolger, Mia war immer da', () => {
  /** Ben verliert `vor` s vor dem Absturz das Netz und hat es `nach` s danach wieder (0: war nie weg) */
  async function ab(vor: number, nach: number): Promise<Geraet[]> {
    const ds = await tisch('Lena', 'Ben', 'Mia');
    if (vor) funkloch(ds[1]);
    await warte(vor * 1000);
    absturz(ds[0]);
    if (vor) setTimeout(() => empfang(ds[1]), nach * 1000);
    return ds;
  }

  it.each([
    [0, 0, 'Ben', 60, 66],
    // Eine kurze Lücke zählt nicht
    [2, 4, 'Ben', 56, 64],
    // War er länger weg, wertet Mia, die alles gesehen hat
    [10, 10, 'Mia', 90, 100],
    [30, 10, 'Mia', 60, 66],
    [10, 60, 'Mia', 90, 100],
    // Hatte Lena ihn schon als weg gemeldet, ist Mia in ihrer Ansicht die Erste, sonst wartet sie 30 s länger und fragt nach
    [30, 80, 'Mia', 60, 66],
    [10, 120, 'Mia', 90, 100],
  ])(
    'Ben %i s vorher weg und %i s danach zurück: %s übernimmt nach %i bis %i s, alle melden dasselbe',
    async (vor, nach, wer, von, bis) => {
      const [lena, ben, mia] = await ab(vor, nach);
      const s = await hatCode(wer === 'Ben' ? ben : mia);
      expect([s > von, s < bis, s]).toEqual([true, true, s]);
      await warte(80_000);
      const abbruch = ['Abbruch 1: Ben 1, Mia 1, Lena 3 weg'];
      expect([lena, ben, mia].map(meldungen)).toEqual([[], abbruch, abbruch]);
      expect(gastgeber()).toBe(wer);
      expect(wo(wer === 'Ben' ? mia : ben)).toBe('guest online, eigener Platz, lobby');
    },
  );

  it.each([
    [10, 'Mia', 'Abbruch 1: Mia 1, Ben 2, Lena 3 weg'],
    [120, 'Mia', 'Abbruch 1: Mia 1, Ben 2, Lena 3 weg'],
  ])(
    'Ben verliert ein Leben, während er weg ist, und kommt nach %i s zurück: %s wertet, gemeldet wird „%s“',
    async (nach, wer, abbruch) => {
      const [lena, ben, mia] = await tisch('Lena', 'Ben', 'Mia');
      funkloch(ben);
      await warte(20_000);
      const leben = (st: State, d: Geraet) => st.players.find((p) => p.id === d.id)!.lives;
      spielt(lena, (st) => st.phase === 'end' && leben(st, ben) < leben(st, mia));
      await warte(1000);
      absturz(lena);
      await warte(nach * 1000);
      empfang(ben);
      await warte(100_000);
      expect(gastgeber()).toBe(wer);
      expect([ben, mia].map(meldungen)).toEqual([[abbruch], [abbruch]]);
    },
  );

  it.each([
    // Lücken vorbei, bevor Lena abstürzt: Sie zählen nicht mehr
    ['beide längst zurück', [-50, -30], [-45, -25], 'Ben', 60, 66],
    // Ab hier waren beide selbst weg: Niemand wertet, wer übernimmt, wartet erst, ob es jemand mit Netz tut
    ['beide gleich lang weg', [-10, 10], [-10, 10], 'Ben', 130, 142],
    // Ben galt schon als weg, für Mia gibt es deshalb niemanden vor ihr
    ['Ben viel länger weg', [-40, 10], [-10, 10], 'Mia', 50, 60],
    ['Ben bleibt weg', [-10, 120], [-10, 10], 'Mia', 160, 176],
    ['beide lange weg', [-10, 150], [-10, 150], 'Ben', 270, 285],
  ] as [string, number[], number[], string, number, number][])(
    'Beide Gäste hatten eine Lücke (%s, Ben %j, Mia %j): %s übernimmt %i bis %i s nach dem Absturz',
    async (_, lochBen, lochMia, wer, von, bis) => {
      const ds = await tisch('Lena', 'Ben', 'Mia');
      const [lena, ben, mia] = ds;
      const knall = 60;
      for (const [d, [a, b]] of [
        [ben, lochBen],
        [mia, lochMia],
      ] as [Geraet, number[]][]) {
        setTimeout(() => funkloch(d), (knall + a) * 1000);
        setTimeout(() => empfang(d), (knall + b) * 1000);
      }
      await warte(knall * 1000);
      absturz(lena);
      const ab = Date.now();
      await warte(300_000, () => gastgeber() !== 'niemand');
      const s = (Date.now() - ab) / 1000;
      const neu = gastgeber();
      expect([wer || neu, s > von, s < bis, s]).toEqual([neu, true, true, s]);
      await warte(120_000);
      // Genau einer hat den Tisch, und beide melden dasselbe
      if (lochBen[1] < 0)
        expect(ds.map(meldungen)).toEqual([[], ...Array(2).fill(['Abbruch 1: Ben 1, Mia 1, Lena 3 weg'])]);
      else expect(ds.map(alles)).toEqual([[], OHNE, OHNE]);
      expect([wo(ben), wo(mia)].sort()).toEqual([
        'guest online, eigener Platz, lobby',
        'host online, eigener Platz, lobby',
      ]);
      expect(gastgeber()).toBe(neu);
    },
  );

  it('Sind Lena und Ben zugleich ohne Netz, übernimmt Mia, alle drei melden denselben Abbruch', async () => {
    const ds = await tisch('Lena', 'Ben', 'Mia');
    funkloch(ds[0]);
    funkloch(ds[1]);
    expect(await hatCode(ds[2])).toBeGreaterThan(95);
    empfang(ds[0]);
    empfang(ds[1]);
    await warte(40_000);
    expect(ds.map(meldungen)).toEqual(ds.map(() => ['Abbruch 1: Ben 1, Mia 1, Lena 3 weg']));
    expect(gastgeber()).toBe('Mia');
  });
});

describe('Frage 89: Wer um Coins auflöst, hat abgebrochen, und je Partie geht genau eine Meldung hinaus', () => {
  /** Ein abwesender Gast ist verbunden, übernimmt aber nicht */
  const abwesend = (lena: Geraet, ...ids: Geraet[]): void => {
    lena.H.st!.players.forEach((p) => ids.some((d) => d.id === p.id) && (p.away = true));
    bei(lena, lena.commit);
  };

  it.each([false, true])(
    'Der verbundene Gast bekommt den Abbruch vor dem Ende des Tisches, auch hinter einem Ablauf (%s)',
    async (haelt) => {
      const [lena, ben] = await tisch('Lena', 'Ben');
      abwesend(lena, ben);
      await warte(1000);
      ben.haelt = lena.haelt = haelt;
      bei(lena, () => lena.leave());
      await warte(1000);
      expect([meldungen(lena), meldungen(ben)]).toEqual([[ABBRUCH], [ABBRUCH]]);
      expect([alles(lena), alles(ben)]).toEqual([['result 1 Abbruch'], ['result 1 Abbruch']]);
      expect([lena.App.view, ben.App.view]).toEqual([null, null]);
      await warte(120_000);
      expect([alles(lena).length, alles(ben).length]).toEqual([1, 1]);
    },
  );

  it.each(['Lena', 'Ben'])(
    'Ein Ablauf hält das Partieende noch zurück, %s geht: Das Ergebnis zählt, kein Gehen',
    async (wer) => {
      const [lena, ben] = await tisch('Lena', 'Ben');
      lena.haelt = ben.haelt = true;
      zuEnde(lena, ben, lena);
      await warte(1000);
      expect([lena.App.view?.phase, ben.App.view?.phase]).toEqual(['choose', 'choose']);
      const geht = wer === 'Lena' ? lena : ben;
      bei(geht, () => geht.leave());
      await warte(1000);
      // Beim Gastgeber wartet es noch auf ein Zeichen von außen, da ist er schon in der Halle
      expect([meldungen(geht), alles(geht)]).toEqual([
        ['Ende 1: Ben 1, Lena 2'],
        [wer === 'Lena' ? 'result 1 spaet' : 'result 1'],
      ]);
    },
  );

  it('Der Tisch geht zu, während beim Gast noch der Schluss läuft: Das Ergebnis geht trotzdem hinaus', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    ben.haelt = true;
    zuEnde(lena, ben, lena);
    abwesend(lena, ben);
    bei(lena, () => lena.leave());
    await warte(1000);
    expect(alles(ben)).toEqual(['result 1']);
  });

  it('Übernimmt jemand, ist es ein Gehen, gemeldet erst mit der Übernahme', async () => {
    const [lena, ben, mia] = await tisch('Lena', 'Ben', 'Mia');
    bei(lena, () => lena.leave());
    expect(alles(lena)).toEqual([]);
    await warte(20_000);
    expect(alles(lena)).toEqual(['left 1']);
    expect([gastgeber(), alles(ben), alles(mia)]).toEqual(['Ben', [], []]);
  });

  it('Niemand nimmt die Übergabe an: Nach 10 s ist es doch ein Auflösen, mit dem Stand vom Gehen', async () => {
    const [lena, ben, mia] = await tisch('Lena', 'Ben', 'Mia');
    abwesend(lena, mia);
    await warte(1000);
    funkloch(ben);
    await warte(2000);
    expect(lena.H.st!.players[1].online).toBe(true);
    bei(lena, () => lena.leave());
    await warte(9000);
    expect(alles(lena)).toEqual([]);
    await warte(3000);
    expect(alles(lena)).toEqual(['result 1 Abbruch spaet']);
    // Mia war verbunden und meldet dieselbe Wertung
    const abbruch = ['Abbruch 1: Ben 1, Mia 1, Lena 3 weg'];
    expect([meldungen(lena), meldungen(mia)]).toEqual([abbruch, abbruch]);
  });

  it('Endet die App, bevor feststeht, ob jemand übernimmt, meldet der nächste Start das Gehen', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(ben);
    await warte(2000);
    bei(lena, () => lena.leave());
    await warte(3000);
    absturz(lena);
    expect(alles(lena)).toEqual([]);
    const { mem } = lena;
    for (const n of [1, 0]) {
      const neu = await geraet('Lena', 0, mem);
      await warte(1000);
      expect(alles(neu)).toEqual(Array(n).fill('left 1'));
    }
  });

  it('Lehnt der Server das Setzen ab, geht niemand von selbst: keine Meldung', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    abwesend(lena, ben);
    bei(lena, () => lena.leave(undefined, false));
    await warte(1000);
    expect([alles(lena), alles(ben)]).toEqual([[], []]);
  });

  it('Vor dem Geben bekommen alle zurück: Jeder steht als gegangen auf Platz 1', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    abwesend(lena, ben);
    await warte(1000);
    // Ohne Server gäbe der nächste hostCommit sofort
    lena.H.st!.phase = 'pot';
    bei(lena, () => lena.leave());
    await warte(1000);
    const alle = ['Abbruch 1: Lena 1 weg, Ben 1 weg'];
    expect([meldungen(lena), meldungen(ben)]).toEqual([alle, alle]);
  });
});

describe('Frage 106: Woran ein Gerät merkt, dass es selbst ohne Netz war', () => {
  /** Der Gastgeber stürzt nach `vor` s ab, das Netz des Gasts ist von `von` bis `bis` s nach dem Absturz weg */
  async function absturzMitLuecke(von: number, bis: number): Promise<Geraet> {
    const [lena, ben] = await tisch('Lena', 'Ben');
    const vorher = Math.max(0, -von);
    if (von < 0) funkloch(ben);
    await warte(vorher * 1000);
    absturz(lena);
    if (von >= 0) setTimeout(() => funkloch(ben), von * 1000);
    if (bis) setTimeout(() => empfang(ben), bis * 1000);
    await hatCode(ben);
    await warte(5000);
    return ben;
  }

  it.each([
    // Er war die ganze Zeit da, auch wenn der Vermittlungsserver für jede Antwort 5 s braucht
    [900, 0, 100, 'result 1 Abbruch'],
    [900, 0, 5000, 'result 1 Abbruch'],
    // Die Grenze: 16 s ohne ein Zeichen, davor und danach fehlt bis zu ein Takt, das zählt mit
    [-2, 4, 100, 'result 1 Abbruch'],
    [-4, 18, 100, 'ohne 1'],
    // Steht fest, dass es am Gastgeber liegt, zählt erst eine Lücke ab 60 s
    [25, 45, 100, 'result 1 Abbruch'],
    [25, 100, 100, 'ohne 1'],
  ])('Netz weg von %i bis %i s nach dem Absturz, Antworten nach %i ms: %s', async (von, bis, dauer, meldet) => {
    antwort = dauer;
    expect(alles(await absturzMitLuecke(von, bis))).toEqual([meldet]);
  });

  it('Verstummt ein Gast kurz vor Schluss, geht das Ergebnis sofort hinaus und der Tischcode bleibt vergeben', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(ben);
    await warte(30_000);
    const peer = lena.H.peer;
    const trennt = vi.spyOn(peer!, 'disconnect');
    zuEnde(lena, lena, ben);
    await warte(500);
    expect(alles(lena)).toEqual(['result 1']);
    await warte(60_000);
    expect([trennt.mock.calls.length, lena.H.peer === peer, gastgeber()]).toEqual([0, true, 'Lena']);
  });

  it('War der Gastgeber über 40 s weg, meldet er sich neu an und meldet erst dann', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(ben);
    funkloch(lena);
    await warte(20_000);
    zuEnde(lena, lena, ben);
    await warte(30_000);
    const trennt = vi.spyOn(lena.H.peer!, 'disconnect');
    expect(alles(lena)).toEqual([]);
    empfang(lena);
    await warte(10_000);
    expect([trennt.mock.calls.length, alles(lena)]).toEqual([1, ['result 1']]);
  });

  it('Geht er, bevor er wieder Netz hat, wertet er nicht: Der Gast hat vielleicht übernommen', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(lena);
    await warte(20_000);
    zuEnde(lena, lena, ben);
    await warte(10_000);
    bei(lena, () => lena.leave());
    await warte(1000);
    expect(alles(lena)).toEqual(OHNE);
    await hatCode(ben);
    await warte(10_000);
    expect(meldungen(ben)).toEqual([ABBRUCH]);
  });

  it('Kommt der Gastgeber nach einem Neustart spät zurück, bekommt die App einmal Bescheid und nie ein Ergebnis', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(ben);
    await warte(5000);
    absturz(lena);
    await warte(120_000);
    const neu = await geraet('Lena', 0, lena.mem);
    const { hostResume } = await bei(neu, () => import('../../src/net/host'));
    bei(neu, () => hostResume(JSON.parse(lena.mem.get('l:schnautz:host')!)));
    await warte(20_000);
    expect([wo(neu), alles(neu)]).toEqual(['host online, anderer Platz, lobby', OHNE]);
  });
});

describe('Frage 106: Fälle aus der Durchsicht vom 27.12.', () => {
  it.each([true, false])(
    'Der Gast hat übernommen, der Gastgeber geht ohne Netz am Schluss (noch im Ablauf: %s): kein Ergebnis gegen den Abbruch',
    async (haelt) => {
      const [lena, ben] = await tisch('Lena', 'Ben');
      funkloch(lena);
      await hatCode(ben);
      await warte(5000);
      lena.haelt = haelt;
      zuEnde(lena, lena, ben);
      if (!haelt) await warte(3000);
      bei(lena, () => lena.leave());
      await warte(15_000);
      expect([alles(lena), meldungen(ben)]).toEqual([OHNE, [ABBRUCH]]);
    },
  );

  it('Er geht mit Netz sofort nach dem Schluss: Sein Ergebnis kommt trotzdem an', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    await warte(60_000);
    zuEnde(lena, lena, ben);
    bei(lena, () => lena.leave());
    await warte(2000);
    expect(meldungen(lena)).toEqual(['Ende 1: Lena 1, Ben 2']);
  });

  it('„Zur Lobby“, während das Ergebnis wartet: Es geht mit dem ersten Zeichen hinaus, der Sieg bleibt', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(ben);
    await warte(18_000);
    funkloch(lena);
    await warte(10_000);
    zuEnde(lena, lena, ben);
    await warte(3000);
    act(lena, { type: 'tolobby' });
    await warte(5000);
    expect(alles(lena)).toEqual([]);
    empfang(lena);
    await warte(10_000);
    expect(meldungen(lena)).toEqual(['Ende 1: Lena 1, Ben 2']);
  });

  it('Räumt die Lobby den stummen Gast ab, bleibt trotzdem offen, ob er übernommen hat', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(lena);
    await warte(20_000);
    zuEnde(lena, lena, ben);
    await warte(3000);
    act(lena, { type: 'tolobby' });
    await hatCode(ben);
    // Länger als jede Frist für stumme Plätze
    await warte(200_000);
    expect(lena.H.st?.players.map((p) => p.id)).toEqual([lena.id]);
    expect([alles(lena), meldungen(ben)]).toEqual([[], [ABBRUCH]]);
    bei(lena, () => lena.leave());
    await warte(15_000);
    expect(alles(lena)).toEqual(OHNE);
  });

  it.each([20, 90])('%i s Lobby zwischen zwei Partien sind keine Lücke, der Tischcode bleibt vergeben', async (sek) => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    await warte(10_000);
    zuEnde(lena, lena, ben);
    await warte(6000);
    act(lena, { type: 'tolobby' });
    await warte(sek * 1000);
    const trennt = vi.spyOn(lena.H.peer!, 'disconnect');
    act(ben, { type: 'ready' });
    await warte(500);
    funkloch(ben);
    await warte(9000);
    act(lena, { type: 'ready' });
    await warte(6000);
    expect([lena.H.st!.evening!.starts, trennt.mock.calls.length, gastgeber()]).toEqual([2, 0, 'Lena']);
  });

  it.each([
    [2, 0],
    [3, 0],
    // Ben verliert gleich danach das Netz: Er übernimmt später, spielt die Partie aber nicht mit seinem Stand weiter
    [2, 15],
    [3, 15],
  ])('Zu %i, die Bestätigung der Übergabe geht verloren (Ben %i s weg): Niemand widerspricht', async (n, weg) => {
    const [lena, ben, mia] = await tisch(...['Lena', 'Ben', 'Mia'].slice(0, n));
    if (mia) {
      lena.H.st!.players[2].away = true;
      bei(lena, lena.commit);
      await warte(1000);
    }
    const c = ben.G.conn as unknown as { send: (m: Msg) => void };
    const echt = c.send.bind(c);
    c.send = (m) => void (m.t === 'handover-ok' || echt(m));
    bei(lena, () => lena.leave());
    for (let i = 0; i < 100 && !ben.G.heir; i++) {
      await vi.advanceTimersByTimeAsync(5);
      await flush(2);
    }
    expect(ben.G.heir).toBeTruthy();
    if (weg) funkloch(ben);
    await warte(15_000);
    if (weg) {
      empfang(ben);
      await hatCode(ben);
      await warte(5000);
      expect(wo(ben)).toBe('host online, eigener Platz, lobby');
    }
    const abbruch = [mia ? 'Abbruch 1: Ben 1, Mia 1, Lena 3 weg' : ABBRUCH];
    for (const d of mia ? [lena, mia] : [lena]) expect(meldungen(d), d.name).toEqual(abbruch);
    if (weg) expect(alles(ben)).toEqual(OHNE);
    else expect(meldungen(ben)).toEqual(abbruch);
  });

  it('Ben verwirft den ganzen Stand, weil er selbst ohne Netz ist: Die Tab-Sperre ist gleich wieder frei', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    const c = ben.G.conn as unknown as { send: (m: Msg) => void };
    const echt = c.send.bind(c);
    c.send = (m) => void (m.t === 'handover-ok' || echt(m));
    bei(lena, () => lena.leave());
    for (let i = 0; i < 100 && !ben.G.heir; i++) {
      await vi.advanceTimersByTimeAsync(5);
      await flush(2);
    }
    expect([!!ben.G.heir, ben.sperre]).toEqual([true, true]);
    funkloch(ben);
    await warte(20_000);
    const { hostLost } = await ort.run(ben, () => import('../../src/net/handover'));
    await ort.run(ben, () => hostLost(20_000, false, 10_000));
    expect([ben.App.role, ben.G.heir, ben.sperre]).toEqual(['guest', null, false]);
  });

  it('Der neue Gastgeber geht, bevor der alte als Gast angekommen ist: Der meldet `ohne` statt gar nichts', async () => {
    const [lena, ben] = await tisch('Lena', 'Ben');
    funkloch(lena);
    await warte(20_000);
    zuEnde(lena, lena, ben);
    await hatCode(ben);
    await warte(5000);
    empfang(lena);
    await warte(300_000, () => lena.App.role === 'guest');
    bei(ben, () => ben.leave());
    await warte(300_000);
    if (lena.App.role) bei(lena, () => lena.leave());
    await warte(3000);
    expect([alles(lena), meldungen(ben)]).toEqual([OHNE, [ABBRUCH]]);
  });

  it.each([true, false])(
    'Ohne Netz gleich die nächste Partie mit KIs (um Coins: %s): Das alte Ergebnis geht nicht gegen den Abbruch hinaus',
    async (einsatz) => {
      const [lena, ben] = await tisch('Lena', 'Ben');
      funkloch(lena);
      await warte(20_000);
      zuEnde(lena, lena, ben);
      await warte(3000);
      act(lena, { type: 'tolobby' });
      await hatCode(ben);
      await warte(100_000);
      const { rules } = lena.H.st!;
      rules.open = false;
      delete rules.locked;
      const { act: tu } = await import('../../src/game/actions');
      if (!einsatz) rules.stake = 0;
      for (const type of ['addbot', 'start'] as const)
        expect(bei(lena, () => tu(lena.H.st!, lena.id, { type }))).toBeNull();
      bei(lena, lena.commit);
      await warte(15_000);
      expect(lena.H.st!.evening!.starts).toBe(2);
      expect([alles(lena), meldungen(ben)]).toEqual([OHNE, [ABBRUCH]]);
    },
  );
});
