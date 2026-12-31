/*
 * W78: Shithead als Szene der Tischsprache v1 (src/native/tisch/shithead.ts) in festen Lagen, dazu der Weg einer Eingabe
 * aus der App bis zum Zug. Dass nichts vorab verraten wird und jeder Tipp gilt, prüft tisch-shithead-wache.test.ts über
 * viele Partien. Mit TISCH_OUT=<ordner> schreibt der Test die Szenen für `python3 werkzeuge/pruefe.py <ordner>`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { SH_WIN_MS } from '../../src/game/constants';
import type { RejectArgs, RejectCode } from '../../src/game/reject';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, ShState, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { dragLabel } from '../../src/content/texts/drag';
import { TABLE } from '../../src/content/texts/table';
import { rejectText } from '../../src/content/texts';
import { SH_SHEET, STATUS } from '../../src/content/texts/status';
import { SH_TABLE } from '../../src/content/texts/table-sh';
import { TISCH_SH } from '../../src/content/texts/tisch-sh';
import { SH_UI } from '../../src/content/texts/ui-sz-sh';
import { type J, own } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { shithead } from '../../src/native/tisch/shithead';
import { App } from '../../src/ui/app';
import { cardName } from '../../src/ui/cards';
import { SEQ } from '../../src/ui/shithead/sequence';
import { syncWin, resetWin } from '../../src/ui/shithead/window';
import { endFindings, rngF } from './helpers';

const doAct = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/dispatch', () => ({ doAct }));
vi.mock('../../src/ui/render/shithead', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/shithead')>()),
  renderSh: () => {},
}));

vi.mock('../../src/ui/render/index', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/index')>()),
  render: () => {},
}));

const IDS = ['h', 'a', 'b', 'c', 'd', 'e'];
const NAMES = ['Mia', 'Lena', 'Kalle', 'Tom', 'Uschi', 'Ben'];

/** Shithead zu `n` mitten in der Partie, h am Zug, feste Karten */
function table(n = 3, phase: 'swap' | 'play' = 'play', names = NAMES): { st: State; S: ShState } {
  const rng = rngF(5);
  const st = newState('h', names[0]);
  act(st, 'h', { type: 'game', game: 'shithead' }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: 6, sh: { ...st.rules.sh, four: true } } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], names[i]);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  const S = st.sh!;
  const P: Record<string, [Card[], Card[], Card[]]> = {
    h: [
      ['H9', 'S9', 'CK', 'D5'],
      ['DB', 'HA', 'S2'],
      ['C6', 'D7', 'S3'],
    ],
    a: [
      ['C9', 'D9', 'H4'],
      ['SK', 'H10', 'DA'],
      ['CB', 'C3', 'H6'],
    ],
    b: [['S5', 'S6'], [], []],
  };
  for (const [id, [hand, up, down]] of Object.entries(P)) if (S.P[id]) S.P[id] = { hand, up, down };
  if (phase === 'play') {
    for (const p of st.players) p.ready = true;
    st.phase = 'play';
    st.turn = 0;
    S.pile = ['C5', 'D8'];
    S.win = null;
  }
  return { st, S };
}

const OUT = process.env.TISCH_OUT;
const EMOJI = /[\u2600-\u27BF]|\p{Extended_Pictographic}|\uFE0F/u;
function emojiIn(x: unknown, path = ''): string[] {
  if (typeof x === 'string') return EMOJI.test(x) ? [`${path}: ${x}`] : [];
  if (Array.isArray(x)) return x.flatMap((y, i) => emojiIn(y, `${path}[${i}]`));
  if (x && typeof x === 'object')
    return Object.entries(x).flatMap(([k, y]) => (k === 'name' || k === 'spruch' ? [] : emojiIn(y, `${path}.${k}`)));
  return [];
}

function sceneFor(st: State, me: string, name = ''): J {
  App.me = me;
  App.role = me === 'h' ? 'host' : 'guest';
  App.view = viewFor(st, me);
  const s = shithead.build(App.view).szene;
  expect(emojiIn(s)).toEqual([]);
  if (OUT && name) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ e: 'szene', szene: { ...s, seq: 1 } }, null, 1));
  }
  return s;
}

const grund = (e: RejectCode, a?: RejectArgs): string =>
  rejectText(a ? { e, a } : { e }, { me: '', name: (id) => NAMES[IDS.indexOf(id)] });
/** Etikett am Ziel wie beim Ziehen im Web */
const legen = (n: number): string => dragLabel({ k: 'sh.play', a: { n } }, { card: String, name: () => undefined });
const platz = (s: J, id: string): J => (s.plaetze as J[]).find((p) => p.id === id)!;
const zone = (s: J, id: string): J =>
  [...(s.plaetze as J[]).flatMap((p) => p.zonen as J[]), ...((s.mitte as J).zonen as J[])].find((z) => z.id === id)!;
const teil = (s: J, id: string): J =>
  [...(s.plaetze as J[]).flatMap((p) => p.zonen as J[]), ...((s.mitte as J).zonen as J[])]
    .flatMap((z) => [...((z.teile as J[]) ?? []), ...((z.felder as J[]) ?? []).flatMap((f) => f.teile as J[])])
    .find((t) => t.id === id)!;
const knoepfe = (s: J): J[] => ((s.leiste as J | undefined)?.knoepfe as J[]) ?? [];

function clean(): void {
  Object.assign(App, { me: '', role: null, zerHide: '', view: null, busy: false, throwing: false, code: '' });
  App.ss = { src: null, idx: [] };
  App.sw = { h: null, u: null };
  Object.assign(SEQ, { ov: null, prev: null, busy: false });
  resetWin();
  doAct.mockReset();
}
beforeEach(() => {
  clean();
  // Vitest läuft ohne DOM, gefragt wird nur nach einem offenen Fenster und nach Karten am Web-Tisch
  vi.stubGlobal('document', { hidden: false, querySelector: () => null });
});
afterEach(() => {
  clean();
  vi.unstubAllGlobals();
});

describe('Szene Shithead', () => {
  it('Tauschrunde: beide Reihen antippbar und gegenseitig Ziele, Anleitung, Bereit', () => {
    const { st } = table(3, 'swap');
    App.sw.h = 2;
    const s = sceneFor(st, 'h', 'shithead-tausch-host');
    const felder = zone(s, 'h:auslage').felder as J[];
    expect(felder.map((f) => (f.teile as J[]).map((t) => t.id))).toEqual([
      ['down:0', 'up:DB'],
      ['down:1', 'up:HA'],
      ['down:2', 'up:S2'],
    ]);
    expect(teil(s, 'down:0')).toMatchObject({ bild: null });
    expect(teil(s, 'down:0').tap).toBeUndefined();
    expect(teil(s, 'hand:CK')).toMatchObject({ wahl: true, ziel: true, tap: { ok: true } });
    const ziele = (teil(s, 'hand:H9').ziehen as { ziele: J[] }).ziele;
    expect(ziele.map((z) => z.id)).toEqual(['up:DB', 'up:HA', 'up:S2']);
    expect(ziele[0].text).toBe(
      dragLabel({ k: 'sh.swap', a: { on: 'DB' } }, { card: (c) => cardName(c as Card), name: () => undefined }),
    );
    expect((teil(s, 'up:DB').ziehen as { ziele: J[] }).ziele).toHaveLength(4);
    expect(s.hinweis).toEqual({ titel: SH_UI.swapTitle, text: SH_UI.swapTip(['2', '3', '10']) });
    // Stark ist nur, was an diesem Tisch gilt
    Object.assign(st.rules.sh!, { two: false, ten: false });
    expect((sceneFor(st, 'h').hinweis as J).text).toBe(
      'Tippe eine Hand- und eine Tischkarte an. Auf den Tisch gehören 3 und hohe Karten.',
    );
    Object.assign(st.rules.sh!, { two: true, ten: true });
    expect(knoepfe(s).map((k) => k.id)).toEqual(['shready']);
    // Alle sind gefragt, bis sie bereit sind. Am eigenen Platz sagt es der Rahmen ohne Etikett
    for (const id of ['h', 'a', 'b']) expect(platz(s, id).zustaende).toContain('dran');
    expect(platz(s, 'h').etikett).toBeUndefined();
    expect(platz(s, 'a').etikett).toMatchObject({ art: 'dran', denkt: true });
    // Schon bereit: Karten nennen nur noch ihren Grund, der Gastgeber darf starten
    st.players[0].ready = true;
    st.players[1].ready = true;
    const r = sceneFor(st, 'h', 'shithead-tausch-bereit');
    for (const id of ['hand:H9', 'up:DB']) {
      expect(teil(r, id).tap).toEqual({ ok: false, grund: grund('any.ready') });
      expect(teil(r, id).ziel).toBeUndefined();
    }
    expect(['h', 'a', 'b'].map((id) => (platz(r, id).zustaende as string[]).includes('dran'))).toEqual([
      false,
      false,
      true,
    ]);
    expect(r.hinweis).toEqual({ titel: SH_UI.readyBang, text: SH_UI.waitFor('Kalle') });
    expect(knoepfe(r).map((k) => k.id)).toEqual(['force']);
    expect(platz(r, 'a').etikett).toMatchObject({ art: 'fertig' });
    sceneFor(st, 'b', 'shithead-tausch-gast');
  });

  it('eigener Zug: graue Karten mit Grund, Auswahl, Alle wählen, Ziehen nimmt gleiche mit', () => {
    const { st } = table();
    App.ss = { src: 'hand', idx: [0] };
    const s = sceneFor(st, 'h', 'shithead-zug');
    expect(teil(s, 'hand:H9')).toMatchObject({ wahl: true, tap: { ok: true, leuchten: true } });
    expect(teil(s, 'hand:D5')).toMatchObject({ blass: true, tap: { ok: false } });
    expect((teil(s, 'hand:D5').tap as J).grund).toBeTruthy();
    // Die offenen Tischkarten sind erst nach der Hand dran, unter ihnen schweigen die verdeckten
    expect(teil(s, 'up:DB').tap).toEqual({ ok: false, grund: grund('sh.handFirst') });
    expect(teil(s, 'up:DB').blass).toBeUndefined();
    expect(teil(s, 'down:0').tap).toBeUndefined();
    expect(platz(s, 'h')).toMatchObject({ zustaende: ['dran'] });
    expect(platz(s, 'h').etikett).toBeUndefined();
    expect(knoepfe(s).map((k) => [k.id, k.ok])).toEqual([
      ['shpickup', true],
      ['shselall', true],
      ['shplay', true],
    ]);
    expect(knoepfe(s)[1]).toMatchObject({ text: SH_UI.selAll(2), kurz: SH_UI.selAllShort(2) });
    expect(zone(s, 'pile')).toMatchObject({ anzahl: 2, ziel: true, text: SH_UI.pile.min('8') });
    // Gewählt ist nur eine Neun, also fliegt nur sie. Die andere nähme beide mit
    expect((teil(s, 'hand:H9').ziehen as J).ziele).toEqual([{ id: 'pile', text: legen(1) }]);
    expect((teil(s, 'hand:S9').ziehen as J).ziele).toEqual([{ id: 'pile', text: legen(2) }]);
    // W129: Wer mitgeht, hängt mit am Finger
    expect((teil(s, 'hand:H9').ziehen as J).mit).toBeUndefined();
    expect((teil(s, 'hand:S9').ziehen as J).mit).toEqual(['hand:H9']);
    // Ohne Tischkarten steht am Platz nur die Hand
    expect((platz(s, 'b').zonen as J[]).map((z) => z.id)).toEqual(['b:hand']);
    expect(platz(s, 'b')).toMatchObject({ kurz: TABLE.cards(2) });
    expect(platz(s, 'b').wert).toBeUndefined();
    expect(zone(s, 'a:hand')).toMatchObject({ teile: [], anzahl: 3 });
  });

  it('W128: Hinweis nur, wenn am Zug etwas besonders ist, sonst keiner', () => {
    const { st, S } = table();
    const hinweis = (me = 'h'): unknown => sceneFor(st, me).hinweis;
    expect(hinweis()).toBeUndefined();
    S.pile = ['SA'];
    S.P.h.hand = ['D5'];
    expect(hinweis()).toEqual({ text: TISCH_SH.noFit });
    // Q10: Wer als Nächstes dran ist, erfährt es
    expect(hinweis('a')).toEqual({ text: STATUS.soon });
    S.pile = ['C5'];
    S.P.h.hand = [];
    expect(hinweis()).toEqual({ text: TISCH_SH.upNow });
    S.P.h.up = [];
    expect(hinweis()).toEqual({ text: TISCH_SH.blind });
    // Fertig: erst der Aufruf zum Tippen, nach dem Tipp die Zeile dazu
    S.P.h.down = [];
    S.finished = ['h'];
    st.players[0].place = 1;
    st.turn = 1;
    expect(hinweis()).toEqual({ text: 'Fertig auf Platz 1! Tipp jetzt, wer Shithead wird.' });
    expect(act(st, 'h', { type: 'shbet', on: 'b' })).toBeNull();
    expect((hinweis() as { text: string }).text).toContain('Kalle');
    // Offline geht vor, beim Gast wie beim Gastgeber, der dafür den Knopf hat
    st.players[1].online = false;
    for (const me of ['h', 'b']) expect(hinweis(me)).toEqual({ text: 'Lena ist offline. Gleich spielt die KI.' });
    expect(knoepfe(sceneFor(st, 'h')).find((k) => k.id === 'skip')).toMatchObject({
      text: 'Nicht warten',
      kurz: 'Los',
    });
  });

  it('die letzte verdeckte Karte fliegt noch: Der Aufruf zum Antippen ist schon weg, sonst bleibt er', () => {
    const { st, S } = table();
    Object.assign(S.P.h, { hand: [], up: [], down: ['C9', 'C8'] });
    S.pile = ['C5'];
    const alt = { ...SEQ };
    Object.assign(SEQ, { busy: true, prev: viewFor(st, 'h'), ov: { pile: ['C5'], burned: 0, myHand: null } });
    st.turn = 1;
    S.P.h.down = ['C8'];
    expect(sceneFor(st, 'h').hinweis).toEqual({ text: TISCH_SH.blind });
    S.P.h.down = [];
    expect(sceneFor(st, 'h').hinweis).toBeUndefined();
    Object.assign(SEQ, alt);
  });

  it('nicht dran: jede eigene Karte nennt ihren Grund, ohne grau zu werden', () => {
    const { st, S } = table();
    S.P.a.up = ['SK'];
    const s = sceneFor(st, 'a', 'shithead-wartet');
    const tap = { ok: false, grund: grund('any.notYourTurn', { p: 'h' }) };
    for (const id of ['hand:C9', 'up:SK', 'down:1']) {
      expect(teil(s, id)).toMatchObject({ tap });
      expect(teil(s, id).blass).toBeUndefined();
      expect(teil(s, id).ziehen).toBeUndefined();
    }
    expect(teil(s, 'down:0').tap).toBeUndefined();
    // Der Tipp sagt es auch, statt still zu wählen. Beim Sperren gilt das für die Reihe, die nicht dran ist
    const fail = vi.fn();
    shithead.build(App.view!).hits.get('up:SK')!(App.view!, { fail, mine: vi.fn() });
    expect(fail.mock.calls[0][1]).toMatchObject({ e: 'any.notYourTurn' });
    S.pile = [];
    S.win = { id: 1, r: '4', by: [], lock: true } as unknown as ShState['win'];
    sceneFor(st, 'h');
    const b = shithead.build(App.view!);
    b.hits.get('up:DB')!(App.view!, { fail, mine: vi.fn() });
    expect(fail.mock.calls[1][1]).toMatchObject({ e: 'sh.winLock' });
    expect(App.ss.idx).toEqual([]);
  });

  it('4er-Fenster: Ring am Stapel, vorauswählen ja, legen nein, 4er außer der Reihe auch für andere', () => {
    const { st, S } = table();
    S.pile = [];
    S.win = { id: 1, r: '4', by: ['b'], lock: true } as unknown as ShState['win'];
    App.me = 'h';
    syncWin(viewFor(st, 'h'));
    const s = sceneFor(st, 'h', 'shithead-4er-zug');
    const uhr = zone(s, 'pile').uhr as { restMs: number; vollMs: number };
    expect(uhr.vollMs).toBe(SH_WIN_MS);
    expect(uhr.restMs).toBeGreaterThan(0);
    expect(uhr.restMs).toBeLessThanOrEqual(SH_WIN_MS);
    expect(teil(s, 'hand:H9').tap).toEqual({ ok: true });
    expect(teil(s, 'hand:H9').ziehen).toBeUndefined();
    expect(knoepfe(s).every((k) => !k.ok && k.grund)).toBe(true);
    expect(platz(s, 'b').etikett).toMatchObject({ art: 'rein' });
    const a = sceneFor(st, 'a', 'shithead-4er-fremd');
    expect(knoepfe(a)).toEqual([
      { id: 'shthrow', text: SH_UI.throwIn(1, false), art: 'los', ok: true, puls: true, ausserReihe: true, rein: true },
    ]);
    expect(zone(a, 'pile')).toMatchObject({ text: SH_TABLE.throwIn, warn: true });
  });

  it('blind: verdeckte Karten sind dran, zwei Decks haben eigene Kennungen', () => {
    const { st, S } = table(6);
    S.P.h = { hand: [], up: [], down: ['C6', 'D7:2' as Card] };
    S.P.a.up = ['H9', 'H9:2' as Card, 'DA'];
    const s = sceneFor(st, 'h', 'shithead-blind');
    expect(teil(s, 'down:1')).toMatchObject({ bild: null, tap: { ok: true }, ziehen: { ziele: [{ id: 'pile' }] } });
    expect(zone(s, 'h:hand')).toBeUndefined();
    expect(knoepfe(s)).toEqual([]);
    expect(teil(s, 'a:up:H9')).toMatchObject({ bild: 'H9' });
    expect(teil(s, 'a:up:H9:2')).toMatchObject({ bild: 'H9' });
  });

  it('Partieende: bis zur Enthüllung nichts vom Shithead, danach Blatt und offene Restkarten', () => {
    const { st, S } = table();
    st.phase = 'over';
    S.shithead = 'a';
    S.finished = ['b', 'h'];
    S.P.h = { hand: [], up: [], down: [] };
    S.P.b = { hand: [], up: [], down: [] };
    for (const [id, place] of [
      ['b', 1],
      ['h', 2],
    ] as const)
      st.players.find((p) => p.id === id)!.place = place;
    st.result = { reason: 'shithead', ranking: ['b', 'h'], shithead: 'a', names: {} } as unknown as State['result'];
    st.winner = 'b';
    st.reigns = { ...st.reigns, shithead: { win: 'b', lose: 'a' } } as State['reigns'];
    st.players.find((p) => p.id === 'a')!.shc = 2;
    App.zerHide = 'a';
    const zu = sceneFor(st, 'h');
    // h wurde mit dem letzten Zug fertig: Mit seinem Platz stünde a als Shithead fest. b war schon vorher fertig
    expect(platz(zu, 'h')).toMatchObject({ zustaende: [] });
    expect(platz(zu, 'h').etikett).toBeUndefined();
    expect(platz(zu, 'h').sag).not.toContain(TABLE.tag.place(2));
    expect(platz(zu, 'b')).toMatchObject({ zustaende: ['fertig', 'raus'], etikett: { text: TABLE.tag.place(1) } });
    expect(endFindings(zu, 'b', true, ['h'])).toEqual([]);
    // Gegenprobe: Ein Etikett mit Tipps fällt auf, am Ende tippt niemand mehr
    for (const hidden of [true, false]) {
      const s = structuredClone(zu);
      platz(s, 'a').etikett = { text: '1', art: 'tipp' };
      expect(endFindings(s, 'b', hidden, ['h'])).toContain('Tipps an a nach dem Ende');
    }
    expect(zu.ergebnis).toBeUndefined();
    expect(platz(zu, 'a').kurz).toBeUndefined();
    expect(zone(zu, 'a:hand')).toBeUndefined();
    expect(teil(zu, 'a:down:0').bild).toBeNull();
    App.zerHide = '';
    const auf = sceneFor(st, 'h', 'shithead-ende-host');
    expect(auf.ergebnis).toMatchObject({ schluessel: 'a', symbol: 'pokal' });
    expect(((auf.ergebnis as J).zeilen as J[])[2]).toMatchObject({ platz: 'a', symbol: 'haufen', ton: 'schlecht' });
    expect((zone(auf, 'a:hand').teile as J[]).map((t) => t.bild)).toEqual(['C9', 'D9', 'H4']);
    expect(platz(auf, 'a').zustaende).toContain('getroffen');
    expect(auf.leiste).toBeUndefined();
    expect(platz(auf, 'h')).toMatchObject({ zustaende: ['fertig'], etikett: { text: TABLE.tag.place(2) } });
    expect(platz(auf, 'b')).toMatchObject({ zustaende: ['fertig', 'vorn'], zeichen: ['krone'] });
    expect(endFindings(auf, 'b', false)).toEqual([]);
    // Im Web steht der Haufen vor der Zahl, die Szene schreibt es aus
    expect(((auf.ergebnis as J).zeilen as J[])[2].kurz).toBe(SH_SHEET.count(2));
    sceneFor(st, 'a', 'shithead-ende-gast');
    // Wer weg ist, kommt auch am Ende zurück
    st.players[0].away = true;
    expect(knoepfe(sceneFor(st, 'h', 'shithead-ende-weg')).map((k) => k.id)).toEqual(['here']);
  });

  it('9 dreht die Richtung: „als Nächstes“ steht an dem Platz, zu dem es gerade geht', () => {
    const { st, S } = table();
    const wer = (): (string | undefined)[] => {
      const s = sceneFor(st, 'h');
      return IDS.slice(0, 3).filter((id) => (platz(s, id).etikett as J | undefined)?.text === TABLE.meTile.next);
    };
    expect(wer()).toEqual([]);
    st.rules.sh.nine = true;
    expect(wer()).toEqual(['a']);
    S.rev = true;
    expect(wer()).toEqual(['b']);
    // Auch am eigenen Platz, zu zweit gibt es keine Richtung
    st.turn = 1;
    expect(wer()).toEqual(['h']);
    S.finished = ['b'];
    expect(wer()).toEqual([]);
  });

  it('Vom Stapel probieren: Nachziehstapel und Knopf, er leuchtet nur ohne passende Handkarte', () => {
    const { st, S } = table();
    expect(zone(sceneFor(st, 'h'), 'deck').tap).toBeUndefined();
    st.rules.sh.luck = true;
    S.P.h.hand = ['H9', 'D5', 'CK'];
    let s = sceneFor(st, 'h');
    expect(zone(s, 'deck').tap).toEqual({ ok: true });
    expect(knoepfe(s).map((k) => [k.id, k.ok])).toEqual([
      ['shpickup', true],
      ['shtry', true],
      ['shplay', false],
    ]);
    S.P.h.hand = ['D5', 'H5', 'C6'];
    s = sceneFor(st, 'h', 'shithead-probieren');
    expect(zone(s, 'deck')).toMatchObject({ tap: { ok: true, leuchten: true }, sag: SH_UI.deckTry(S.deck.length) });
    // Die anderen sehen dort keinen Zug, nur den Grund
    expect(zone(sceneFor(st, 'a'), 'deck').tap).toEqual({ ok: false, grund: grund('any.notYourTurn', { p: 'h' }) });
    // Mit leerem Nachziehstapel und beim blinden Spielen gibt es nichts zu probieren
    S.deck = [];
    s = sceneFor(st, 'h');
    expect([zone(s, 'deck').tap, knoepfe(s).some((k) => k.id === 'shtry')]).toEqual([undefined, false]);
  });

  it('Klartext: Namen bleiben wörtlich, kein HTML', () => {
    const { st } = table(3, 'swap', ['Mia', 'Tom & <b>', 'Kalle']);
    st.players[0].ready = true;
    st.players[2].ready = true;
    const text = JSON.stringify(sceneFor(st, 'h'));
    expect(text).toContain(SH_UI.waitFor('Tom & <b>'));
    expect(text).not.toMatch(/&(amp|lt|gt);|<(span|em|i|div)\b/);
  });
});

/** So lange darf ein nachgeladenes Stück unter voller Last brauchen */
const LADEN = { timeout: 30_000 };
describe('Eingaben aus der App', () => {
  let codes = 0;
  const post = vi.fn();
  const mine = vi.fn();
  const errs = (): string[] =>
    post.mock.calls
      .map((c) => c[0] as { e?: string; code: string })
      .filter((m) => m.e === 'error')
      .map((m) => m.code);

  async function open(st: State, me: string): Promise<View> {
    post.mockReset();
    mine.mockReset();
    App.me = me;
    App.role = 'host';
    App.code = `SH${++codes}`;
    const v = (App.view = viewFor(st, me));
    start({ post, mine, v: 1, chat: () => [], emote: vi.fn() });
    command({ t: 'tisch', an: true, v: 1 });
    // Das Stück des Spiels lädt beim ersten Mal nach
    await vi.waitFor(() => {
      flush();
      expect(TISCH_STATE.hits.size).toBeGreaterThan(0);
    }, LADEN);
    return v;
  }
  afterEach(() => command({ t: 'tisch', an: false }));

  it('wählen und ausspielen: ein Tipp wählt, der Knopf legt', async () => {
    await open(table().st, 'h');
    command({ t: 'antippen', id: 'hand:H9' });
    command({ t: 'antippen', id: 'hand:S9' });
    expect(App.ss).toEqual({ src: 'hand', idx: [0, 1] });
    expect(doAct).not.toHaveBeenCalled();
    flush();
    command({ t: 'knopf', id: 'shplay' });
    expect(doAct).toHaveBeenCalledWith({ type: 'shplay', from: 'hand', idx: [0, 1] });
    expect(mine).toHaveBeenLastCalledWith('tisch', 'shplay');
    expect(App.busy).toBe(true);
    // Bis zur Antwort geht nichts zweites hinaus
    command({ t: 'antippen', id: 'hand:H9' });
    expect(errs()).toEqual(['tisch.busy']);
  });

  it('probieren: Tipp auf den Nachziehstapel und Knopf schicken denselben Zug, danach fliegt die Karte von dort', async () => {
    for (const cmd of [{ t: 'antippen', id: 'deck' } as const, { t: 'knopf', id: 'shtry' } as const]) {
      clean();
      const { st, S } = table();
      st.rules.sh.luck = true;
      S.deck = ['HK', 'S4', ...S.deck.filter((c) => c !== 'HK' && c !== 'S4')];
      const prev = await open(st, 'h');
      command(cmd);
      expect(doAct.mock.calls).toEqual([[{ type: 'shtry' }]]);
      expect(errs()).toEqual([]);
      const n = st.n;
      expect(act(st, 'h', { type: 'shtry' })).toBeNull();
      App.view = viewFor(st, 'h');
      Object.assign(SEQ, { busy: true, prev, ov: { pile: ['C5', 'D8', 'HK'], burned: 0, myHand: null } });
      const kino = shithead.kino!(
        prev,
        App.view,
        st.log.filter((e) => e.n > n),
      );
      expect(kino?.schritte).toMatchObject([{ art: 'bewegen', teile: ['pile:HK'], von: 'deck', nach: 'pile' }]);
    }
  });

  it('eine Karte, die nicht mehr da ist, und ein Tipp daneben', async () => {
    const { st, S } = table();
    await open(st, 'h');
    command({ t: 'antippen', id: 'hand:H9' });
    command({ t: 'daneben' });
    expect(App.ss.idx).toEqual([]);
    S.P.h.hand = ['S9'];
    App.view = viewFor(st, 'h');
    command({ t: 'antippen', id: 'hand:H9' });
    expect(errs()).toEqual(['any.cardGone']);
    expect(doAct).not.toHaveBeenCalled();
  });

  it('während eines Ablaufs geht die Bombe durch, eine normale Karte nicht', async () => {
    const { st, S } = table();
    S.pile = ['C5', 'C9', 'D9'];
    const prev = viewFor(st, 'h');
    await open(st, 'h');
    // Der Tisch zeigt noch den Stand davor, die zweite Neun fliegt gerade
    Object.assign(SEQ, { busy: true, prev, ov: { pile: ['C5', 'C9'], burned: 0, myHand: null } });
    flush();
    const s = shithead.build(App.view!).szene;
    expect(knoepfe(s).filter((k) => k.ausserReihe)).toMatchObject([
      { id: 'shbomb', text: own(SH_UI.bombIn('2× 9')), symbol: 'bombe', ok: true, rein: true },
    ]);
    // Wie am Web-Tisch in der Mitte: Rechts bleibt Ausspielen, ein zweiter schneller Tipp dort wirft nichts rein
    expect(knoepfe(s).map((k) => k.id)).toEqual(['shpickup', 'shbomb', 'shplay']);
    expect(teil(s, 'hand:H9').tap).toBeUndefined();
    command({ t: 'ablegen', von: 'hand:H9', nach: 'pile' });
    command({ t: 'knopf', id: 'shpickup' });
    expect(doAct).not.toHaveBeenCalled();
    expect(errs()).toEqual(['tisch.busy']);
    command({ t: 'knopf', id: 'shbomb' });
    expect(doAct).toHaveBeenCalledTimes(1);
    expect(doAct).toHaveBeenCalledWith({ type: 'shbomb' });
    // Ein Doppeltipp schickt nichts zweites, nennt aber einen Grund
    command({ t: 'knopf', id: 'shbomb' });
    expect(doAct).toHaveBeenCalledTimes(1);
    expect(errs()).toEqual(['tisch.busy', 'sh.bombLate']);
  });

  it('eine verbrannte Tischkarte kommt am Platz der anderen nicht noch einmal zurück', async () => {
    const { st, S } = table();
    S.P.a.up = ['HX', 'C6'];
    S.pile = ['C5'];
    const prev = viewFor(st, 'h');
    S.P.a.up = ['C6'];
    S.pile = [];
    await open(st, 'h');
    const up = (): boolean => JSON.stringify(platz(shithead.build(App.view!).szene, 'a')).includes('a:up:HX');
    const ov = { pile: ['C5'], burned: 0, myHand: null } as NonNullable<typeof SEQ.ov>;
    Object.assign(SEQ, { busy: true, prev, ov });
    expect(up()).toBe(true);
    ov.pile = ['C5', 'HX'];
    expect(up()).toBe(false);
    // 700 ms nach dem Verbrennen ist der Stapel leer, der Ablauf läuft noch (src/ui/shithead/sequence.ts)
    ov.pile = [];
    expect(up()).toBe(false);
    // Der nächste Ablauf beginnt mit eigenem Stapel
    SEQ.ov = { ...ov };
    expect(up()).toBe(true);
  });

  it('4er: ein Doppeltipp schickt nur einen Wurf und nennt danach den Grund', async () => {
    const { st, S } = table();
    S.pile = [];
    S.win = { id: 1, r: '4', by: ['b'], lock: true } as unknown as ShState['win'];
    App.me = 'a';
    syncWin(viewFor(st, 'a'));
    await open(st, 'a');
    command({ t: 'knopf', id: 'shthrow' });
    command({ t: 'knopf', id: 'shthrow' });
    expect(doAct).toHaveBeenCalledTimes(1);
    expect(doAct).toHaveBeenCalledWith({ type: 'shthrow' });
    expect(errs()).toEqual(['sh.bombLate']);
  });
});
