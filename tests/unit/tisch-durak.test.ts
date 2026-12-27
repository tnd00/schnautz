/*
 * W78 und W79: Durak als Szene der Tischsprache v1 (src/native/tisch). Szenen aus echten Spielständen, Klartext ohne
 * HTML, Kennungen und die Tabelle, über die Tipps aus der App wieder zu Zügen werden. Mit TISCH_OUT=<ordner> schreibt
 * der Test die Szenen als Dateien, `python3 werkzeuge/pruefe.py <ordner>` aus dem Swift-Repo prüft sie.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, DkState, GameKind, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { DK_TABLE } from '../../src/content/texts/table-dk';
import { TISCH } from '../../src/content/texts/tisch';
import { App } from '../../src/ui/app';
import { BAR } from '../../src/ui/table/bar';
import { dropKey, KANN, plain, type J } from '../../src/native/tisch/base';
import { durak } from '../../src/native/tisch/durak';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { dkButton, dkGuarded, dkTapHand } from '../../src/ui/durak/input';
import { DK_NUDGE_MS, dkNudge } from '../../src/ui/durak/nudge';
import { rngF } from './helpers';

// Die Eingabe am Tisch zeichnet ins DOM, hier zählt nur, dass der Tipp bei ihr ankommt
vi.mock('../../src/ui/durak/input', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/durak/input')>()),
  dkTapHand: vi.fn(),
  dkTapTable: vi.fn(),
  dkButton: vi.fn(),
  send: vi.fn(),
}));

const NAMES = ['Mia', 'Lena', 'Kalle', 'Tom'];
const IDS = ['h', 'a', 'b', 'c'];

/** Durak zu `n`, feste Hände, Trumpf Karo, h greift a an (wie status-dk.test.ts) */
function table(n = 2, names = NAMES): { st: State; D: DkState } {
  const rng = rngF(3);
  const st = newState('h', names[0]);
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: Math.max(4, n), dk: { transfer: true } } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], names[i]);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  const D = st.dk!;
  D.trump = 'D6';
  // Zwölf Karten im Stapel, die unterste ist der Trumpf
  D.deck = ['C6', 'C10', 'S6', 'S8', 'SB', 'SD', 'H6', 'H7', 'HB', 'HD', 'D8', 'D6'];
  const hands: Record<string, Card[]> = {
    h: ['C9', 'S9', 'H8', 'DK', 'CB'],
    a: ['C8', 'H10', 'HK', 'SA', 'D7'],
    b: ['S7', 'C7', 'HA'],
    c: ['DB', 'CD', 'S10'],
  };
  D.P = Object.fromEntries(IDS.slice(0, n).map((id) => [id, hands[id]]));
  Object.assign(D, { att: 'h', def: 'a', table: [], take: false, done: [], limit: 4, finished: [], discard: 6 });
  return { st, D };
}

function sceneFor(st: State, me: string, role: 'host' | 'guest', sel: number[] = []): { v: View; s: J } {
  App.me = me;
  App.role = role;
  App.zerHide = '';
  App.ds = { idx: sel, pair: null };
  const v = viewFor(st, me);
  return { v, s: durak.build(v).szene };
}

const OUT = process.env.TISCH_OUT;
let seq = 0;
const EMOJI = /[\u2600-\u27BF]|\p{Extended_Pictographic}|\uFE0F/u;
/** Eigene Texte ohne Emoji (a0 a86655a, pruefe.py erlaubt sie inzwischen). Namen und Sprüche bleiben, wie sie sind */
function emojiIn(x: unknown, path = ''): string[] {
  if (typeof x === 'string') return EMOJI.test(x) ? [`${path}: ${x}`] : [];
  if (Array.isArray(x)) return x.flatMap((y, i) => emojiIn(y, `${path}[${i}]`));
  if (x && typeof x === 'object')
    return Object.entries(x).flatMap(([k, y]) => (k === 'name' || k === 'spruch' ? [] : emojiIn(y, `${path}.${k}`)));
  return [];
}

/** Szene als Datei für pruefe.py, wie sie auf der Leitung käme (seq gesetzt). Prüft vorher die eigenen Texte */
function save(name: string, s: J): void {
  expect(emojiIn(s)).toEqual([]);
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ e: 'szene', szene: { ...s, seq: ++seq } }, null, 1));
}

const zone = (s: J, pid: string, id: string): J =>
  ((s.plaetze as J[]).find((p) => p.id === pid)!.zonen as J[]).find((z) => z.id === id)!;
const mitte = (s: J, id: string): J => ((s.mitte as J).zonen as J[]).find((z) => z.id === id)!;

afterEach(() => {
  App.me = '';
  App.role = null;
  App.zerHide = '';
  App.code = '';
  App.view = null;
  App.ds = { idx: [], pair: null };
});

describe('Szene Durak', () => {
  it('Vinyl dunkel geht als Vinyl in die Szene (seit 2.26.6 nur noch Alias)', () => {
    const { st } = table(2);
    for (const p of st.players) p.cosm = { ...(p.cosm ?? {}), karten: p.id === 'a' ? 'vinyl-dark' : 'holo' };
    const { s } = sceneFor(st, 'h', 'host');
    const karten = (id: string): unknown =>
      ((s.plaetze as J[]).find((p) => p.id === id)?.kosmetik as J | undefined)?.karten;
    expect(karten('a')).toBe('karten.vinyl');
    expect(karten('h')).toBe('karten.holo');
  });
  it('Angriff am Zug beim Gastgeber: eigene Hand zuerst, Karten mit Grund, Knopf Angreifen', () => {
    const { st } = table(2);
    const { s } = sceneFor(st, 'h', 'host', [1]);
    save('durak-angriff-host', s);
    expect(s.ich).toBe('h');
    expect((s.plaetze as J[]).map((p) => p.id)).toEqual(['h', 'a']);
    expect((s.mitte as J).trumpf).toBe('D');
    const hand = zone(s, 'h', 'h:hand');
    expect((hand.teile as J[]).map((t) => t.id)).toEqual(['hand:C9', 'hand:S9', 'hand:H8', 'hand:DK', 'hand:CB']);
    expect((hand.teile as J[])[1]).toMatchObject({
      wahl: true,
      tap: { ok: true },
      ziehen: { ziele: [{ id: 'table' }] },
    });
    const knoepfe = ((s.leiste as J).knoepfe as J[]).map((k) => k.id);
    expect(knoepfe).toEqual(['dkgo']);
    expect(s.status).toMatchObject({ ton: 'dran' });
    expect(s.richtung).toEqual({ von: 'h', an: 'a' });
  });

  it('W132: Der gezeigte Trumpf fliegt vom Platz zur Mitte, nur für Apps, die es ansagen', () => {
    const { st, D } = table(3);
    Object.assign(st.rules.dk, { transfer: true, show: true });
    D.P.a = ['C8', 'H10', 'D9'];
    D.table = [{ a: 'S9', by: 'h' }];
    D.P.h = ['C9', 'H8'];
    App.me = 'b';
    const prev = viewFor(st, 'b');
    expect(act(st, 'a', { type: 'dkshow' })).toBeNull();
    const v = viewFor(st, 'b');
    const fresh = v.log.filter((e) => !prev.log.some((o) => o.n === e.n));
    expect(durak.kino!(prev, v, fresh)).toBeUndefined();
    KANN.add('zeigen');
    try {
      expect(durak.kino!(prev, v, fresh)).toEqual({
        dauerMs: 900,
        schritte: [
          { art: 'bewegen', beiMs: 0, dauerMs: 900, teile: ['zeig:D9'], bild: ['D9'], von: 'a', nach: 'table' },
        ],
      });
      // Ohne gezeigten Trumpf und nach dem Schub bleibt es bei den Bewegungen der App
      expect(durak.kino!(v, v, [])).toBeUndefined();
      expect(JSON.stringify(durak.build(v).szene)).not.toContain('zeig:');
    } finally {
      KANN.clear();
    }
  });

  it('Zusatzregeln: Trumpf zeigen als Knopf, kleinster Trumpf als Tipp auf den Stapel', () => {
    const { st, D } = table(3);
    Object.assign(st.rules.dk, { transfer: true, show: true, six: true });
    D.P.a = ['D9', 'C10', 'S7'];
    D.table = [{ a: 'S9', by: 'h' }];
    const { s } = sceneFor(st, 'a', 'guest');
    save('durak-zeigen', s);
    expect(((s.leiste as J).knoepfe as J[]).map((k) => k.id)).toEqual(['dktake', 'dkshow', 'dkbeat']);
    expect(mitte(s, 'deck').tap).toBeUndefined();
    D.trump = 'DK';
    D.deck[0] = 'DK';
    D.P.b = ['D6', 'C7'];
    const { s: t } = sceneFor(st, 'b', 'guest');
    save('durak-trumpfsechs', t);
    expect(mitte(t, 'deck')).toMatchObject({ tap: { ok: true, leuchten: true }, text: 'Tauschen' });
    expect(mitte(t, 'deck').sag).toContain('Karo Sechs gegen Karo König tauschen');
  });

  it('Abwehr beim Gast: Paare als Felder, Ziele zum Schlagen, Trumpf am Stapel', () => {
    const { st, D } = table(2);
    D.table = [
      { a: 'H9', by: 'h' },
      { a: 'S9', by: 'h' },
    ];
    D.P.h = ['C9', 'H8', 'DK'];
    const { s } = sceneFor(st, 'a', 'guest', [1]);
    save('durak-abwehr-gast', s);
    const felder = mitte(s, 'table').felder as J[];
    expect(felder.map((f) => f.id)).toEqual(['pair:H9', 'pair:S9']);
    expect(felder[0]).toMatchObject({ tap: { ok: true, leuchten: true }, ziel: true });
    const h10 = (zone(s, 'a', 'a:hand').teile as J[]).find((t) => t.id === 'hand:H10')!;
    expect(h10).toMatchObject({ wahl: true, ziehen: { ziele: [{ id: 'pair:H9' }] } });
    const c8 = (zone(s, 'a', 'a:hand').teile as J[]).find((t) => t.id === 'hand:C8')!;
    expect(c8).toMatchObject({ blass: true, tap: { ok: false } });
    expect((c8.tap as J).grund).toBeTruthy();
    expect(mitte(s, 'deck')).toMatchObject({ anzahl: 12, unten: { bild: 'D6', trumpf: true } });
    expect(((s.leiste as J).knoepfe as J[]).map((k) => k.id)).toEqual(['dktake', 'dktransfer', 'dkbeat']);
  });

  it('W129: Schieben ist ein eigenes Ziel, nur mit einer Karte, die schieben darf', () => {
    const { st, D } = table(3);
    D.table = [{ a: 'H8', by: 'h' }];
    const { v, s } = sceneFor(st, 'a', 'guest');
    expect(s.hinweis).toEqual({ text: TISCH.defend });
    const mit = ((zone(s, 'a', 'a:hand').teile as J[]) ?? []).flatMap((t) =>
      ((t.ziehen as { ziele: { id: string; text?: string }[] } | undefined)?.ziele ?? [])
        .filter((z) => z.id === 'schieben')
        .map((z) => [t.id, z.text]),
    );
    expect(mit).toEqual([['hand:C8', 'Schieben → Kalle']]);
    expect(durak.build(v).drops.get(dropKey('hand:C8', 'schieben'))).toEqual({
      key: { g: 'durak', cards: ['C8'] },
      dst: { z: 'transfer' },
    });
    // Zwei gewählte gehen zusammen
    D.P.a = ['C8', 'S8', 'HK'];
    const z = zone(sceneFor(st, 'a', 'guest', [0, 1]).s, 'a', 'a:hand').teile as J[];
    expect(z[0].ziehen).toMatchObject({ mit: ['hand:S8'] });
  });

  it('Aufnehmen: der Verteidiger nimmt, der Angreifer darf nachlegen oder passen', () => {
    const { st, D } = table(3);
    D.table = [
      { a: 'H9', d: 'HK', by: 'h' },
      { a: 'S9', by: 'h' },
    ];
    D.take = true;
    D.P.a = ['C8', 'H10', 'SA', 'D7'];
    // b hat gepasst: Das Etikett trägt im Web ein Häkchen, in der Szene nicht
    D.done = ['b'];
    const { s } = sceneFor(st, 'h', 'host');
    const passed = (s.plaetze as J[]).find((p) => p.id === 'b')!.etikett as { text: string };
    expect(passed.text).toBe(DK_TABLE.tag.passed.replace(EMOJI, '').trim());
    expect(passed.text).not.toBe(DK_TABLE.tag.passed);
    save('durak-aufnehmen-host', s);
    expect(s.hinweis).toEqual({ text: TISCH.pileTake('Lena') });
    expect((s.plaetze as J[]).find((p) => p.id === 'a')!.etikett).toMatchObject({ art: 'nimmt' });
    expect(((s.leiste as J).knoepfe as J[]).map((k) => k.id)).toEqual(['dkgo', 'dkpass']);
    expect(s.richtung).toBeUndefined();
    const g = sceneFor(st, 'b', 'guest').s;
    save('durak-aufnehmen-gast', g);
    // Wer gepasst hat, auf den wartet niemand
    expect(g.hinweis).toBeUndefined();
    expect((g.plaetze as J[]).map((p) => p.id)).toEqual(['b', 'h', 'a']);
  });

  it('Partieende: Durak als Schlüssel mit Restkarten, Blatt mit Knöpfen, keine Leiste am Platz', () => {
    const { st, D } = table(4);
    st.phase = 'over';
    D.durak = 'b';
    D.P = { h: [], a: [], b: ['SK', 'D9'], c: [] };
    D.table = [];
    D.deck = [];
    D.finished = ['a', 'h', 'c'];
    for (const [id, place] of [
      ['a', 1],
      ['h', 2],
      ['c', 3],
    ] as const)
      st.players.find((p) => p.id === id)!.place = place;
    st.players.find((p) => p.id === 'b')!.bot = true;
    st.winner = 'a';
    st.result = { reason: 'durak', ranking: ['a', 'h', 'c'], durak: 'b', names: {} };
    const { s } = sceneFor(st, 'h', 'host');
    save('durak-ende-host', s);
    const e = s.ergebnis as J;
    expect(e.schluessel).toBe('b');
    expect((e.zeilen as J[]).find((z) => z.platz === 'b')).toMatchObject({ karten: ['SK', 'D9'], ton: 'schlecht' });
    expect(((e.leiste as J).knoepfe as J[]).map((k) => k.id)).toContain('lobbynow');
    expect(s.leiste).toBeUndefined();
    expect(zone(s, 'b', 'b:hand').teile).toHaveLength(2);
    save('durak-ende-gast', sceneFor(st, 'c', 'guest').s);
    // W129: Schulterklappen nennt der Platz des Durak, nur der und erst nach der Enthüllung
    const wer = (x: J): unknown[] => (x.plaetze as J[]).filter((p) => p.sechsen).map((p) => [p.id, p.sechsen]);
    expect(wer(s)).toEqual([]);
    st.log.push({ n: st.log.at(-1)!.n + 1, k: 'dkend', six: 2 } as State['log'][number]);
    expect(wer(sceneFor(st, 'h', 'host').s)).toEqual([['b', 2]]);
    App.zerHide = 'b';
    expect(wer(durak.build(viewFor(st, 'h')).szene)).toEqual([]);
  });

  it('Klartext: Namen bleiben wörtlich, kein HTML, nichts doppelt maskiert', () => {
    const { st } = table(2, ['Tom & <b>', 'Lena']);
    // Lena verteidigt gegen Tom: Status und Richtung nennen den Namen
    const { s } = sceneFor(st, 'a', 'guest');
    const text = JSON.stringify(s);
    expect((s.plaetze as J[]).find((p) => p.id === 'h')!.name).toBe('Tom & <b>');
    expect((s.status as J).text).toContain('Tom & <b>');
    expect(text).not.toContain('&amp;');
    expect(text).not.toContain('&lt;');
    expect(text).not.toMatch(/<(em|span|b class|small)\b/);
  });

  it('plain: Auszeichnung weg, Entities zurück', () => {
    expect(plain('<em>Du greifst</em> <b>Tom &amp; &lt;b&gt;</b> an.')).toBe('Du greifst Tom & <b> an.');
    expect(plain('A&nbsp;B &#39;C&#39; &quot;D&quot;')).toBe('A B \'C\' "D"');
    // Mehr schreibt esc nicht, alles andere steht so in einem Namen
    expect(plain('&#x2192;')).toBe('&#x2192;');
  });
});

describe('Kennungstabelle', () => {
  let codes = 0;
  const post = vi.fn();
  const mine = vi.fn();
  let st: State;

  beforeEach(() => {
    // locked() fragt nach einem offenen Fenster, Vitest läuft ohne DOM
    vi.stubGlobal('document', { querySelector: () => null });
    Object.assign(BAR, { sig: '', prev: '', at: 0 });
    App.busy = false;
    post.mockReset();
    mine.mockReset();
    ({ st } = table(2));
    App.me = 'h';
    App.role = 'host';
    // Eigener Tischcode je Test, damit seq bei 1 beginnt
    App.code = `AB${++codes}`;
    App.ds = { idx: [], pair: null };
    App.view = viewFor(st, 'h');
    start({ post, mine, v: 1, chat: () => [], emote: vi.fn() });
    command({ t: 'tisch', an: true, v: 1 });
    flush();
  });
  afterEach(() => {
    command({ t: 'tisch', an: false });
    App.busy = false;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const scenes = (): J[] =>
    post.mock.calls
      .map((c) => c[0])
      .filter((m): m is string => typeof m === 'string')
      .map((m) => (JSON.parse(m) as { szene: J }).szene);

  it('sperre: Szene geht sofort mit sperre hinaus, ihr Ende bringt eine Szene ohne', () => {
    vi.useFakeTimers();
    App.busy = true;
    flush();
    expect(scenes().at(-1)?.sperre).toBe(true);
    expect(scenes()).toHaveLength(2);
    App.busy = false;
    vi.advanceTimersByTime(200);
    expect(scenes()).toHaveLength(3);
    expect(scenes().at(-1)?.sperre).toBeUndefined();
    // Ohne Sperre fragt niemand mehr nach
    vi.advanceTimersByTime(1000);
    expect(scenes()).toHaveLength(3);
  });

  it('Knopfschutz nur für den Finger: die App tippt sofort nach dem Wechsel der Leiste (a0, offen.md 12)', () => {
    // Die Knopfzeile hat gerade gewechselt
    Object.assign(BAR, { sig: 'dkgo', prev: '', at: Date.now() });
    expect(dkGuarded('dkgo', false)).toBe(true);
    expect(dkGuarded('dkgo', true)).toBe(false);
    // Keine sperre in der Szene, der Tipp geht beim ersten Mal durch
    App.ds = { idx: [0], pair: null };
    App.view = viewFor(st, 'h');
    flush();
    expect(scenes().at(-1)?.sperre).toBeUndefined();
    command({ t: 'knopf', id: 'dkgo' });
    expect(post.mock.calls.filter((c) => typeof c[0] === 'object')).toEqual([]);
    expect(mine).toHaveBeenCalledWith('tisch', 'dkattack');
    expect(dkButton).toHaveBeenCalledWith('dkgo', true);
    command({ t: 'antippen', id: 'hand:C9' });
    expect(dkTapHand).toHaveBeenCalledWith(0);
  });

  it('W104: Die Erinnerung ans Passen bringt von selbst eine Szene mit puls am Knopf, danach ist er weg', () => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { querySelector: () => null, querySelectorAll: () => [] });
    Object.assign(st.dk!, { table: [{ by: 'h', a: 'S7', d: 'SK' }], P: { ...st.dk!.P, h: ['C9', 'H8'] } });
    App.view = viewFor(st, 'h');
    flush();
    const puls = (): unknown => ((scenes().at(-1)?.leiste as J).knoepfe as J[]).find((k) => k.id === 'dkpass')?.puls;
    expect(puls()).toBeUndefined();
    const n = scenes().length;
    dkNudge(true, () => true);
    vi.advanceTimersByTime(DK_NUDGE_MS + 50);
    expect(scenes().length).toBe(n + 1);
    expect(puls()).toBe(true);
    dkNudge(false, () => false);
    flush();
    expect(puls()).toBeUndefined();
  });

  it('tisch an schickt eine Szene als Text, gleicher Stand nicht noch einmal', () => {
    expect(post).toHaveBeenCalledTimes(1);
    const msg = JSON.parse(post.mock.calls[0][0] as string) as { e: string; szene: J };
    expect(msg.e).toBe('szene');
    expect(msg.szene.seq).toBe(1);
    flush();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('unbekannte Kennung fällt still weg, auch __proto__ und zu lange', () => {
    for (const id of ['hand:XX', '__proto__', 'constructor', 'x'.repeat(65), '']) command({ t: 'antippen', id });
    command({ t: 'knopf', id: 'dkpass' });
    command({ t: 'antippen' });
    expect(post).toHaveBeenCalledTimes(1);
    expect(mine).not.toHaveBeenCalled();
  });

  it('Kennung aus einer alten Szene gilt nicht mehr', () => {
    expect(TISCH_STATE.hits.has('hand:C9')).toBe(true);
    // Die Karte ist gespielt: neue Szene ohne sie
    st.dk!.P.h = ['S9', 'H8', 'DK', 'CB'];
    App.view = viewFor(st, 'h');
    flush();
    expect(TISCH_STATE.hits.has('hand:C9')).toBe(false);
    command({ t: 'antippen', id: 'hand:C9' });
    expect(post).toHaveBeenCalledTimes(2);
    expect(mine).not.toHaveBeenCalled();
  });

  it('ablegen: nur Paare aus der Tabelle, keine erfundenen Ziele', () => {
    expect(TISCH_STATE.drops.has(dropKey('hand:C9', 'table'))).toBe(true);
    command({ t: 'ablegen', von: 'hand:C9', nach: 'pair:H9' });
    command({ t: 'ablegen', von: 'hand:XX', nach: 'table' });
    command({ t: 'ablegen', von: 'hand:C9' });
    expect(post).toHaveBeenCalledTimes(1);
    expect(mine).not.toHaveBeenCalled();
  });

  it('auch eine Karte, die nirgends hindarf, bekommt ihren Grund', () => {
    const D = st.dk!;
    Object.assign(D, { att: 'a', def: 'h', table: [{ a: 'HK', by: 'a' }], done: [] });
    D.P.h = ['C9', 'H8'];
    App.view = viewFor(st, 'h');
    flush();
    expect([...TISCH_STATE.drops.keys()].filter((k) => k.startsWith('hand:C9'))).toEqual([]);
    post.mockReset();
    command({ t: 'ablegen', von: 'hand:C9', nach: 'pair:HK' });
    expect(post.mock.calls.map((c) => c[0])).toEqual([
      { e: 'error', op: 'tisch', code: expect.stringMatching(/^dk\./), text: 'Die Karte schlägt das nicht.' },
    ]);
    expect(mine).not.toHaveBeenCalled();
  });

  it('Q15: Auf dem falschen Angriff nennt die Antwort den Grund der Regel, gespielt wird nie', () => {
    const D = st.dk!;
    Object.assign(D, {
      att: 'a',
      def: 'h',
      table: [
        { a: 'C8', by: 'a' },
        { a: 'HK', by: 'a' },
      ],
      done: [],
    });
    D.P.h = ['C9', 'H8'];
    App.view = viewFor(st, 'h');
    flush();
    expect(TISCH_STATE.drops.has(dropKey('hand:C9', 'pair:C8'))).toBe(true);
    post.mockReset();
    command({ t: 'ablegen', von: 'hand:C9', nach: 'pair:HK' });
    expect(post.mock.calls.map((c) => c[0])).toEqual([
      { e: 'error', op: 'tisch', code: expect.stringMatching(/^dk\./), text: 'Die Karte schlägt das nicht.' },
    ]);
    // Ein Ort ohne Regel und eine Karte, die es nicht gibt, bleiben still
    post.mockReset();
    command({ t: 'ablegen', von: 'hand:C9', nach: 'counter' });
    command({ t: 'ablegen', von: 'hand:XX', nach: 'pair:HK' });
    expect(post).not.toHaveBeenCalled();
    expect(mine).not.toHaveBeenCalled();
  });

  it('anderes Spiel: an:false mit grund spiel einmal je Partie, in der Lobby nichts', () => {
    // Ein Spiel, das diese Fassung noch nicht als Szene kennt
    App.view = { ...viewFor(st, 'h'), game: 'neu' as GameKind };
    flush();
    flush();
    expect(post).toHaveBeenLastCalledWith({ e: 'tisch', an: false, grund: 'spiel' });
    expect(post).toHaveBeenCalledTimes(2);
    App.view = { ...viewFor(st, 'h'), phase: 'lobby' } as View;
    flush();
    expect(post).toHaveBeenCalledTimes(2);
    // Nächste Partie am selben Tisch: wieder einmal
    App.view = { ...viewFor(st, 'h'), game: 'neu' as GameKind };
    flush();
    expect(post).toHaveBeenCalledTimes(3);
    // Danach Durak: sofort eine volle Szene, ohne neues tisch an
    App.view = viewFor(st, 'h');
    flush();
    expect(post).toHaveBeenCalledTimes(4);
    expect(String(post.mock.calls[3][0])).toMatch(/^\{"e":"szene"/);
  });

  it('Sperren wie beim Finger: gesperrte Eingabe kommt als Fehler zurück, nie still', () => {
    const errs = (): { code: string }[] =>
      post.mock.calls
        .map((c) => c[0])
        .filter((m): m is { e: string; code: string } => typeof m === 'object' && m.e === 'error');
    try {
      // Antwort auf den letzten Zug steht aus
      App.busy = true;
      command({ t: 'antippen', id: 'hand:C9' });
      command({ t: 'ablegen', von: 'hand:C9', nach: 'table' });
      App.busy = false;
      expect(errs().map((e) => e.code)).toEqual(['tisch.busy', 'tisch.busy']);
      // Ablegen mit einer Karte, die es nicht mehr gibt: Fehler statt nichts
      st.dk!.P.h = ['S9', 'H8', 'DK', 'CB'];
      App.view = viewFor(st, 'h');
      command({ t: 'ablegen', von: 'hand:C9', nach: 'table' });
      expect(errs()).toHaveLength(3);
      expect(mine).not.toHaveBeenCalled();
    } finally {
      App.busy = false;
    }
  });

  it('falsche Version: an:false mit grund fehler, keine Szene', () => {
    command({ t: 'tisch', an: false });
    post.mockReset();
    command({ t: 'tisch', an: true, v: 2 });
    expect(post).toHaveBeenCalledWith({ e: 'tisch', an: false, grund: 'fehler' });
  });
});
