/*
 * Angriffe auf offene Tische (Durchsicht 25.12.2026): Zeilen aus dem Verzeichnis kommen von Fremden, Antworten des Servers
 * kommen spät oder gar nicht. Nichts hier geht ins Netz, fetch ist nachgebaut.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seatGuest } from '../../src/game/seats';
import { newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { cleanName, NAME_BAD } from '../../src/net/ids';

vi.mock('../../src/net/host', () => ({ H: {}, hostCommit: vi.fn(), hostSend: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: vi.fn() }));
vi.mock('../../src/ui/native', () => ({ isApp: () => true, nativeVer: '' }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/ui/feedback', () => ({ toast: vi.fn() }));

const CODE = 'ABCDE';
const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};

let mem: Map<string, string>;
let dir: typeof import('../../src/net/directory');

/** tisch_melden, nur was für die Konten zählt: Keine 5 s nach der letzten verwirft er eine Meldung und sagt es dazu */
const S = { row: null as { konten: string[]; stake?: number; at: number } | null };
const stored = () => [S.row?.stake, ...[...(S.row?.konten ?? [])].sort()];
function melden(b: { p_konten?: string[]; p_stake?: number }): object {
  const verworfen = !!S.row && S.row.at >= Date.now() - 5000;
  if (!verworfen) S.row = { konten: b.p_konten ?? [], stake: b.p_stake, at: Date.now() };
  return { gesperrt: [], ...(verworfen && { verworfen }) };
}
/** So viele ms braucht die nächste Antwort, `lost` kommt nie an, eine Zahl als `status` ist eine Absage */
let next: () => { ms?: number; lost?: boolean; status?: number };
let onWay: { at: number; go: () => void }[];

async function step(st: State, ms = 1000): Promise<void> {
  vi.setSystemTime(Date.now() + ms);
  dir.dirTick(st, CODE);
  await flush();
  const due = onWay.filter((x) => x.at <= Date.now());
  onWay = onWay.filter((x) => x.at > Date.now());
  due.forEach((x) => x.go());
  if (due.length) await flush();
}
const run = async (st: State, s: number): Promise<void> => {
  for (let i = 0; i < s; i++) await step(st);
};
/** Tisch um Coins mit zwei Gästen, die Konten stehen am Platz */
function table(): State {
  const st = newState('h', 'Host');
  Object.assign(st.rules, { open: true, stake: 400 });
  seatGuest(st, 'b', 'Bea');
  seatGuest(st, 'c', 'Cem');
  st.players.forEach((p, i) => Object.assign(p, { acc: ACC(i), dh: `${i}`.repeat(16) }));
  return st;
}
const sure = (st: State) => dir.dirSure(st, CODE, Date.now());

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: 1_798_000_000_000 });
  mem = new Map();
  S.row = null;
  onWay = [];
  next = () => ({});
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
  });
  vi.stubGlobal('location', { hostname: 'localhost' });
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    const { ms = 0, lost, status } = next();
    let out: object = { code: 'x' };
    if (url.endsWith('tisch_schliessen')) {
      if (S.row) S.row.at = Math.min(S.row.at, Date.now() - 91_000);
    } else if (!status) out = melden(JSON.parse(init.body) as object);
    if (ms) await new Promise<void>((go) => onWay.push({ at: Date.now() + ms, go }));
    if (lost) throw new Error('weg');
    return new Response(JSON.stringify(out), { status: status ?? 200 });
  });
  vi.resetModules();
  dir = await import('../../src/net/directory');
  const guard = { chat: () => true, phrase: () => undefined, names: () => true, hello: () => null };
  (await import('../../src/game/open-guard')).setOpenGuard(guard);
  (await import('../../src/ui/app')).App.me = 'h';
  const { H } = await import('../../src/net/host');
  const peer = { open: true, on: vi.fn(), disconnect: vi.fn() };
  Object.assign(H, { dirOn: false, conns: new Map(), info: new WeakMap(), keys: {}, peer });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Antworten, die spät kommen', () => {
  it('Eine späte Antwort bestätigt keine Konten, die eine neuere Meldung beim Server schon ersetzt hat', async () => {
    const st = table();
    await run(st, 10);
    expect(sure(st)).toBe('ok');
    // Die Regelmeldung mit allen drei Konten kommt an, ihre Antwort hängt
    next = () => ({ ms: 10_000 });
    while (!onWay.length) await step(st);
    next = () => ({});
    // Cem fällt vom Platz, der Server bekommt zwei Konten und bestätigt sie sofort
    delete st.players[2].acc;
    await run(st, 8);
    expect(sure(st)).toBe('ok');
    expect(S.row!.konten).toHaveLength(2);
    // Er ist wieder da, das weiß der Server noch nicht
    st.players[2].acc = ACC(2);
    expect(sure(st)).toBe('wait');
    while (onWay.length) await step(st);
    expect(S.row!.konten).toHaveLength(2);
    // Begänne die Partie jetzt, schriebe die erste Zahlung zwei Konten fest und Cem spielte ohne Coins mit
    expect(sure(st)).toBe('wait');
    await run(st, 10);
    expect([sure(st), S.row!.konten.length]).toEqual(['ok', 3]);
  });

  it('Zufall: Heißt es „bestätigt“, stehen genau diese Konten und dieser Einsatz beim Server', async () => {
    let seed = 7;
    const rnd = (n: number): number => (seed = (seed * 48_271) % 2_147_483_647) % n;
    let ok = 0;
    for (let game = 0; game < 6; game++) {
      const st = table();
      S.row = null;
      onWay = [];
      next = () => ({
        ms: [0, 0, 300, 4000, 9000, 16_000][rnd(6)],
        lost: !rnd(8),
        status: rnd(8) ? undefined : [503, 429, 400][rnd(3)],
      });
      for (let i = 0; i < 400; i++) {
        const p = st.players[1 + rnd(2)];
        if (!rnd(6)) {
          if (p.acc && rnd(2)) delete p.acc;
          else p.acc = ACC(rnd(3) ? st.players.indexOf(p) : 7);
        }
        // Zu und gleich wieder auf
        if (!rnd(60)) {
          st.rules.open = false;
          await step(st);
          st.rules.open = true;
        }
        await step(st);
        if (sure(st) !== 'ok') continue;
        ok++;
        const want = [st.rules.stake, ...dir.kontenOf(st, 8).sort()];
        expect(stored(), `Partie ${game}, Schritt ${i}`).toEqual(want);
      }
    }
    expect(ok).toBeGreaterThan(100);
  });
});

describe('Zeilen aus dem Verzeichnis', () => {
  const good = { code: CODE, spiel: 'durak', frei: 2, plaetze: 4, laeuft: false, gastgeber: 'Mia', kennung: 'k' };
  const rows = (body: string) => vi.stubGlobal('fetch', async () => new Response(body));

  it('krumme Zeilen fallen weg, die Liste wirft nie', async () => {
    const bad = [
      null,
      1,
      'x',
      [],
      {},
      { ...good, code: 5 },
      { ...good, spiel: '__proto__' },
      { ...good, spiel: ['durak'] },
      { ...good, laeuft: 'false' },
      { ...good, gastgeber: { toString: 'x' } },
      { ...good, kennung: null },
      { ...good, stake: '3200' },
      { ...good, regeln: [1] },
      { ...good, regeln: 'seats=8' },
    ];
    rows(JSON.stringify([...bad, good]));
    expect(await dir.listTables()).toEqual([good]);
    for (const body of ['', 'null', '{}', '"x"', '<html>', '[[[[']) {
      rows(body);
      expect(await dir.listTables(), body).toEqual([]);
    }
  });

  it('der Bogen zeigt Code und Name nur maskiert, auch bei Unendlich und überlangen Werten', async () => {
    const xss = '"><img src=x onerror=alert(1)>';
    rows(
      `[${[
        JSON.stringify({ ...good, code: xss, kennung: xss }),
        JSON.stringify({ ...good, gastgeber: xss }),
        JSON.stringify({ ...good, gastgeber: `'${xss}`.repeat(2000) }),
        JSON.stringify(good).replace('"frei":2', '"frei":1e999'),
      ].join()}]`,
    );
    // Vor dem Ersatz für document laden, dialog.ts richtet sich sonst gleich darin ein
    const { openTables } = await import('../../src/open/tables');
    const list = { dataset: {} as Record<string, string>, innerHTML: '', querySelector: () => null };
    const paper = { addEventListener: vi.fn() };
    const box = { innerHTML: '' };
    vi.stubGlobal('document', {
      querySelector: (s: string) => (s === '#modal' ? box : s.endsWith('.olist') ? list : paper),
    });
    vi.spyOn(globalThis, 'setInterval').mockReturnValue(0 as never);
    openTables();
    await vi.waitFor(() => expect(list.dataset.ok).toBe('1'));
    expect(list.innerHTML).not.toContain('<img');
    expect(list.innerHTML.match(/class="rrow orow" data-code="/g)).toHaveLength(4);
    expect(list.innerHTML).toContain('data-code="&quot;&gt;&lt;img');
  });

  it('Richtungszeichen drehen keinen Namen am Namensfilter vorbei', async () => {
    // Der Server sieht „hcolhcsra“ und lässt es durch, auf dem Schirm steht es richtig herum
    rows(JSON.stringify([{ ...good, gastgeber: '\u202ehcolhcsrA' }]));
    const [r] = await dir.listTables();
    expect(r.gastgeber).not.toMatch(new RegExp(NAME_BAD.source));
  });
});

describe('Wächter am offenen Tisch', () => {
  it('Unsichtbare Zeichen im Namen hebeln den Namensfilter nicht aus', async () => {
    const { registerGuard } = await import('../../src/open/guard');
    const { openGuard } = await import('../../src/game/open-guard');
    registerGuard();
    const st = newState('h', 'Host');
    // Breitenloses Leerzeichen, weiches Trennzeichen, Wortverbinder, Variantenwähler, Hangul-Füller, unsichtbare Marke:
    // Zu lesen ist jedes Mal dasselbe
    const through = ['', '\u200b', '\u00ad', '\u2060', '\ufe0f', '\u3164', '\u{e0041}'].filter(
      (x) => openGuard()!.hello(st, cleanName(`Arsch${x}loch`), 'cd'.repeat(8))?.e !== 'open.name',
    );
    expect(through.map((x) => x.charCodeAt(0).toString(16))).toEqual([]);
    expect(openGuard()!.hello(st, cleanName('Anna Zimmer'), 'cd'.repeat(8))).toBeNull();
    // Emojis brauchen den Variantenwähler, solche Namen bleiben erlaubt
    expect(openGuard()!.hello(st, cleanName('Anna ❤️'), 'cd'.repeat(8))).toBeNull();
  });
});

describe('Schlüssel aus dem Speicher', () => {
  it('Kaputte Einträge geben keinen Schlüssel und werfen nicht', async () => {
    const { chainOf, heirsOf } = await import('../../src/net/dirkeys');
    const k = 'a1'.repeat(12);
    for (const x of [
      5,
      'x',
      [],
      {},
      null,
      { code: CODE },
      { code: CODE, seats: 5 },
      { code: CODE, seats: [null, 1] },
    ]) {
      mem.set('schnautz:dirheirs', JSON.stringify(x));
      mem.set(`schnautz:dirkey:${CODE}`, JSON.stringify(x));
      expect([chainOf(CODE), heirsOf(CODE)], JSON.stringify(x)).toEqual([[], {}]);
    }
    mem.set(
      'schnautz:dirheirs',
      `{"code":"${CODE}","seats":{"__proto__":{"k":"${k}","of":1},"b":{"k":"${k}","of":"k-b","ok":1}}}`,
    );
    expect(heirsOf(CODE)).toEqual({ b: { k, of: 'k-b' } });
    mem.set(`schnautz:dirkey:${CODE}`, JSON.stringify([k.toUpperCase(), k, null, k, k, k]));
    expect(chainOf(CODE)).toEqual([k, k, k]);
  });
});
