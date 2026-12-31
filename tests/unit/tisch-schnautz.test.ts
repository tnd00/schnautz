/*
 * W78: Schnautz als Szene der Tischsprache v1 (src/native/tisch/schnautz.ts) in festen Lagen, dazu der Weg einer Eingabe
 * aus der App bis zum Zug und das Aufdecken am Rundenende mit dem echten Kino. Dass nie etwas vorab verraten wird und
 * jeder Tipp gilt, prüft tisch-schnautz-wache.test.ts über viele Partien. Mit TISCH_OUT=<ordner> schreibt der Test die
 * Szenen für `python3 werkzeuge/pruefe.py <ordner>`.
 */
import { SZ_KINO } from '../../src/content/texts/table-sz-kino';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { finishRound } from '../../src/game/schnautz';
import { SZ_SHOW, szShowPlan } from '../../src/game/schnautz-show';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, LogEntry, SchnautzReason, SchnautzResult, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rejectText } from '../../src/content/texts';
import { dragLabel } from '../../src/content/texts/drag';
import { STATUS } from '../../src/content/texts/status';
import { SZ_SHEET, SZ_STATUS } from '../../src/content/texts/status-schnautz';
import { TABLE } from '../../src/content/texts/table';
import { SZ_TABLE } from '../../src/content/texts/table-sz';
import { TISCH_SZ } from '../../src/content/texts/tisch-sz';
import { SZ_UI } from '../../src/content/texts/ui-sz-sh';
import { type J, type Kino, own } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { schnautz } from '../../src/native/tisch/schnautz';
import { App, watch } from '../../src/ui/app';
import { SZK } from '../../src/ui/render/schnautz';
import { rngF } from './helpers';

const doAct = vi.hoisted(() => vi.fn());
const emit = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/dispatch', () => ({ doAct }));
vi.mock('../../src/ui/render/index', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/index')>()),
  // Das DOM fehlt hier, gezeichnet wird nur so weit, wie das Tischstück davon erfährt (renderTable)
  render: () => watch.table?.(),
}));
vi.mock('../../src/ui/render/log', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/log')>()),
  renderLog: () => {},
}));
// Nach dem Wählen zeichnet selCard den Web-Tisch neu, hier gibt es keinen
vi.mock('../../src/ui/table/index', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/table/index')>()),
  renderTable: () => {},
}));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/feedback')>()),
  emit,
}));

const IDS = ['h', 'a', 'b', 'c'];
const NAMES = ['Mia', 'Lena', 'Kalle', 'Tom'];
const HANDS: Record<string, Card[]> = {
  h: ['HK', 'C7', 'S7'],
  a: ['S10', 'SB', 'S9'],
  b: ['D8', 'C9', 'DA'],
  c: ['CA', 'C8', 'D10'],
};

/** Schnautz zu viert, h gibt, a ist eine KI mit Krone. Ohne `choose` ist h am Zug, alle anderen waren schon dran */
function table(choose = false): State {
  const rng = rngF(3);
  const st = newState('h', NAMES[0]);
  act(st, 'h', { type: 'game', game: 'schnautz' }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: 4 } }, rng);
  for (let i = 1; i < 4; i++) addPlayer(st, IDS[i], NAMES[i]);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  st.dealer = 0;
  st.players[1].bot = true;
  st.reigns = { ...st.reigns, schnautz: { win: 'a', lose: null } } as State['reigns'];
  st.phase = choose ? 'choose' : 'play';
  st.turn = 0;
  st.turns = choose ? 0 : 4;
  st.result = null;
  st.hands = structuredClone(HANDS);
  st.middle = choose ? [] : ['H7', 'D9', 'S8'];
  return st;
}

/** Runde zu Ende: b hat am wenigsten und schwimmt danach, `over` macht daraus das Ende der Partie */
function finished(reason: SchnautzReason = 'knock', by = 'a', over = false): { st: State; before: State } {
  const st = table();
  if (reason === 'knock') st.knocker = by;
  if (reason === 'schnautz') st.hands[by] = ['SA', 'SK', 'S10'];
  st.hands.b = ['D7', 'C9', 'H8'];
  st.players[2].lives = over ? 0 : 1;
  if (over) st.round = 5;
  if (over) for (const i of [0, 3]) Object.assign(st.players[i], { out: true, lives: 0, outRound: 1 + i });
  if (over) for (const id of ['h', 'c']) delete st.hands[id];
  const before = structuredClone(st);
  finishRound(st, reason, by);
  expect(st.phase).toBe(over ? 'over' : 'end');
  return { st, before };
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
  const s = schnautz.build(App.view).szene;
  expect(emojiIn(s)).toEqual([]);
  if (OUT && name) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ e: 'szene', szene: { ...s, seq: 1 } }, null, 1));
  }
  return s;
}

/** Effekt des Rundenendes wie in applyView, damit das Kino seinen Fahrplan aufstellt */
function reveal(st: State, before: State, me: string): void {
  Object.assign(App, { me, role: 'guest', view: viewFor(st, me) });
  const e = st.log.find((x): x is Extract<LogEntry, { k: 'result' }> => x.k === 'result')!;
  SZK.result!({ v: viewFor(st, me), prev: viewFor(before, me), fresh: st.log.slice(-3), me, seqd: false }, e);
}

const platz = (s: J, id: string): J => (s.plaetze as J[]).find((p) => p.id === id)!;
const zonen = (s: J): J[] => [...(s.plaetze as J[]).flatMap((p) => p.zonen as J[]), ...((s.mitte as J).zonen as J[])];
const zone = (s: J, id: string): J => zonen(s).find((z) => z.id === id)!;
const teile = (z: J): J[] => [...((z.teile as J[]) ?? []), ...((z.felder as J[]) ?? []).flatMap((f) => f.teile as J[])];
const teil = (s: J, id: string): J =>
  zonen(s)
    .flatMap(teile)
    .find((t) => t.id === id)!;
const knoepfe = (s: J): J[] => ((s.leiste as J | undefined)?.knoepfe as J[]) ?? [];
const zeilen = (s: J): J[] => (s.ergebnis as { zeilen: J[] }).zeilen;
/** Kino einer gesendeten Nachricht in Kurzform, etwa „effekt b lebenWeg“ */
const schritte = (m: unknown): string[] =>
  ((JSON.parse(String(m)) as { szene: { kino?: Kino } }).szene.kino?.schritte ?? []).map((x) =>
    [x.art, x.teile ?? x.ziel ?? x.ort, x.text ?? x.vorlage ?? x.symbol].join(' ').trim(),
  );
const offen = (id: string): string => `umdrehen ${[0, 1, 2].map((i) => `${id}:hand:${i}`).join()}`;
const half = (n: number): string => String(n).replace('.', TABLE.dec);

function clean(): void {
  Object.assign(App, { me: '', role: null, zerHide: '', view: null, busy: false, throwing: false, code: '' });
  App.sel = { h: null, m: null };
  App.holdUntil = 0;
  doAct.mockReset();
}
beforeAll(async () => {
  // Vitest läuft ohne DOM, gefragt wird nur nach einem offenen Fenster und nach der Mitte fürs Heben
  const none = (): null => null;
  const noop = (): void => {};
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: none,
    addEventListener: noop,
    removeEventListener: noop,
    getElementById: none,
  });
  await import('../../src/ui/schnautz/kino');
});
afterAll(() => {
  vi.unstubAllGlobals();
});
beforeEach(clean);
afterEach(() => {
  clean();
  vi.useRealTimers();
});

/** So lange darf ein nachgeladenes Stück unter voller Last brauchen */
const LADEN = { timeout: 30_000 };
describe('Szene Schnautz', () => {
  it('eigener Zug: beide Reihen antippbar, Auswahl mit Vorschau, Ziele mit Handwert, Knöpfe', () => {
    const st = table();
    App.sel = { h: 1, m: 0 };
    const s = sceneFor(st, 'h', 'schnautz-zug');
    expect(teile(zone(s, 'h:hand')).map((t) => [t.id, t.bild])).toEqual([
      ['hand:0', 'HK'],
      ['hand:1', 'C7'],
      ['hand:2', 'S7'],
    ]);
    expect(teile(zone(s, 'middle')).map((t) => t.id)).toEqual(['mid:0', 'mid:1', 'mid:2']);
    expect(teil(s, 'hand:1')).toMatchObject({ wahl: true, ziel: true, tap: { ok: true, leuchten: true } });
    expect(teil(s, 'mid:0')).toMatchObject({ wahl: true, ziel: true, tap: { ok: true, leuchten: true } });
    expect(teil(s, 'hand:0').wahl).toBeUndefined();
    const label = (v: number): string => dragLabel({ k: 'sz.swap', a: { v } }, { card: String, name: () => undefined });
    expect((teil(s, 'hand:1').ziehen as J).ziele).toEqual([
      { id: 'mid:0', text: label(17) },
      { id: 'mid:1', text: label(10) },
      { id: 'mid:2', text: label(15) },
    ]);
    expect(zone(s, 'h:hand').wert).toEqual({
      art: 'handwert',
      zahl: 10,
      text: '10',
      farbe: 'H',
      vorschau: { zahl: 17, text: '17', farbe: 'H' },
    });
    expect(knoepfe(s).map((k) => [k.id, k.ok])).toEqual([
      ['swapAll', true],
      ['swap', true],
      ['knock', true],
      ['pass', true],
    ]);
    expect(knoepfe(s)[0]).toMatchObject({ text: own(SZ_UI.swapAll('9')), sag: TISCH_SZ.all('9') });
    expect(knoepfe(s)[2]).toMatchObject({ symbol: 'klopfen', art: 'ruf' });
    expect(platz(s, 'h')).toMatchObject({
      etikett: { text: SZ_TABLE.me.deal, art: 'rolle' },
      wert: { art: 'leben', zahl: 3, max: 3, text: SZ_TABLE.lives({ out: false, lives: 3 }) },
      zustaende: ['dran'],
    });
    expect(platz(s, 'a')).toMatchObject({ zeichen: ['krone'], ki: true });
    expect(zone(s, 'a:hand')).toMatchObject({ teile: [], anzahl: 3, sag: TISCH_SZ.closed(3) });
    expect(s).toMatchObject({ fokus: 'h', status: { ton: 'dran' }, mitte: { titel: SZ_TABLE.cap(1, false) } });
  });

  it('halbe Werte: 30,5 heiß, als Kommazahl und im Text der Sprache', () => {
    const st = table();
    st.hands.h = ['H9', 'C9', 'S9'];
    expect(zone(sceneFor(st, 'h'), 'h:hand').wert).toEqual({
      art: 'handwert',
      zahl: 30.5,
      text: half(30.5),
      heiss: true,
    });
  });

  it('nicht dran: Karten nennen ihren Grund, kein Ziel, keine Knöpfe', () => {
    const st = table();
    st.passes = 2;
    const s = sceneFor(st, 'b', 'schnautz-wartet');
    const grund = rejectText({ e: 'any.notYourTurn', a: { p: 'h' } }, { me: 'b', name: () => 'Mia' });
    for (const id of ['hand:0', 'mid:2']) expect(teil(s, id).tap).toEqual({ ok: false, grund });
    expect(teil(s, 'hand:0').ziel).toBeUndefined();
    expect(knoepfe(s)).toEqual([]);
    expect(zone(s, 'middle').text).toBe(SZ_TABLE.passed(2, 4));
    expect(platz(s, 'h')).toMatchObject({ etikett: { denkt: true, art: 'dran' } });
  });

  it('Klopfen geht erst später: Grund am Knopf und im Status', () => {
    const st = table();
    st.rules.knockFirst = false;
    st.turns = 1;
    const s = sceneFor(st, 'h', 'schnautz-frueh');
    const knock = knoepfe(s).find((k) => k.id === 'knock')!;
    expect(knock.ok).toBe(false);
    expect(knock.grund).toBe(rejectText({ e: 'sz.knockEarly' }, { me: 'h', name: () => undefined }));
    expect(s.hinweis).toBeUndefined();
    expect((s.status as { unter: string }).unter).toMatch(/Mitte an\. Klopfen geht, wenn alle dran waren\.$/);
    expect(knoepfe(s).find((k) => k.id === 'swap')).toMatchObject({ ok: false });
  });

  it('W128: Hinweis beim Geben und im letzten Zug', () => {
    expect(sceneFor(table(true), 'h').hinweis).toEqual({ text: TISCH_SZ.choose });
    expect(sceneFor(table(true), 'b').hinweis).toBeUndefined();
    const st = table();
    expect(sceneFor(st, 'h').hinweis).toBeUndefined();
    Object.assign(st, { knocker: 'b', afterKnock: 2 });
    expect(sceneFor(st, 'h').hinweis).toEqual({ text: `${NAMES[2]} hat geklopft, das ist dein letzter Zug.` });
    expect(sceneFor(st, 'c').hinweis).toBeUndefined();
  });

  it('geklopft: Etikett mit Zeichen und Rest am Klopfer, auch am eigenen Platz', () => {
    const st = table();
    Object.assign(st, { knocker: 'a', afterKnock: 2 });
    const etikett = { text: own(SZ_TABLE.tag.knock(2)), art: 'klopft', symbol: 'klopfen' };
    expect(platz(sceneFor(st, 'h', 'schnautz-geklopft'), 'a').etikett).toEqual(etikett);
    expect(platz(sceneFor(st, 'a'), 'a').etikett).toEqual(etikett);
  });

  it('Geber wählt: Mitte verdeckt, behalten oder nehmen, alle anderen warten', () => {
    const st = table(true);
    const s = sceneFor(st, 'h', 'schnautz-geber');
    expect(teile(zone(s, 'middle')).map((t) => [t.id, t.bild, t.tap])).toEqual([
      ['mid:0', null, undefined],
      ['mid:1', null, undefined],
      ['mid:2', null, undefined],
    ]);
    expect(zone(s, 'middle').sag).toBe(TISCH_SZ.spare);
    expect(knoepfe(s).map((k) => k.id)).toEqual(['take', 'keep']);
    expect(teil(s, 'hand:0').tap).toMatchObject({ ok: false });
    const g = sceneFor(st, 'b', 'schnautz-geber-gast');
    expect(knoepfe(g)).toEqual([]);
    expect(platz(g, 'h').etikett).toMatchObject({ text: SZ_TABLE.tag.deal, denkt: true });
  });

  it('raus: Hinweis am eigenen Platz, keine Hand, Zustand bei allen', () => {
    const st = table();
    Object.assign(st.players[2], { out: true, lives: 0, outRound: 1 });
    delete st.hands.b;
    const s = sceneFor(st, 'b', 'schnautz-raus');
    expect(platz(s, 'b')).toMatchObject({
      hinweis: SZ_STATUS.out,
      zonen: [],
      zustaende: ['raus'],
      wert: { zahl: 0, text: SZ_TABLE.lives({ out: true, lives: 0 }) },
    });
    expect(platz(sceneFor(st, 'h'), 'b').zustaende).toEqual(['raus']);
  });

  it('Rundenende: reihum offen, erst 💔, dann schwimmt b, Blatt nach der Show', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { st, before } = finished();
    const plan = szShowPlan(st.result as SchnautzResult, false);
    reveal(st, before, 'h');
    const at = (t: number): void => void vi.setSystemTime(1_000_000 + t);
    const zu = (s: J): string[] => ['a', 'b', 'c'].filter((id) => !teile(zone(s, `${id}:hand`)).length);
    let s = sceneFor(st, 'h', 'schnautz-show-start');
    expect(zu(s)).toEqual(['a', 'b', 'c']);
    expect(zone(s, 'b:hand')).toMatchObject({ anzahl: 3, sag: TISCH_SZ.closed(3) });
    // Kurz für schmale Plätze: verdeckt die Karten, aufgedeckt der Wert, am eigenen Platz nichts
    expect(['h', 'a', 'b'].map((id) => platz(s, id).kurz)).toEqual([undefined, TISCH_SZ.closed(3), TISCH_SZ.closed(3)]);
    expect(platz(s, 'a').etikett).toMatchObject({ text: SZ_SHEET.knockedShort, art: 'klopft', symbol: 'klopfen' });
    expect(s).toMatchObject({ status: { text: STATUS.reveal } });
    expect(s.ergebnis).toBeUndefined();
    // Reihum ab dem Klopfer
    expect(plan.seats.map((x) => x.id)).toEqual(['a', 'b', 'c', 'h']);
    at(plan.seats[1].at);
    s = sceneFor(st, 'h', 'schnautz-show-reihum');
    expect(zu(s)).toEqual(['c']);
    expect(s.fokus).toBe('b');
    expect(zone(s, 'b:hand')).toMatchObject({ sag: TISCH_SZ.open('9'), wert: { zahl: 9 } });
    expect(platz(s, 'b')).toMatchObject({ wert: { zahl: 1 }, zustaende: ['dran'], kurz: SZ_SHEET.handVal('9') });
    expect(platz(s, 'b').etikett).toBeUndefined();
    at(plan.blinkAt!);
    s = sceneFor(st, 'h', 'schnautz-show-herz');
    expect(platz(s, 'b')).toMatchObject({
      etikett: { text: own(SZ_TABLE.plaque.life(1).text), art: 'verlierer', symbol: 'herzbruch' },
      wert: { zahl: 1 },
      zustaende: ['getroffen'],
    });
    expect(platz(s, 'a')).toMatchObject({ etikett: { symbol: 'medaille' }, zustaende: ['vorn'] });
    at(plan.flyAt!);
    s = sceneFor(st, 'h');
    expect(platz(s, 'b')).toMatchObject({
      etikett: { text: own(SZ_TABLE.plaque.swim.text), symbol: 'boje' },
      wert: { zahl: 0, symbol: 'boje' },
    });
    expect(platz(s, 'b').sag).toBe(SZ_TABLE.plaque.swim.say);
    expect(s.ergebnis).toBeUndefined();
    // Wie am Web-Tisch 250 ms nach der Show (App.holdUntil)
    at(plan.ms);
    expect(sceneFor(st, 'h').ergebnis).toBeUndefined();
    at(plan.ms + 250);
    s = sceneFor(st, 'h', 'schnautz-ende');
    expect(s).toMatchObject({ status: { text: STATUS.roundOver }, ergebnis: { symbol: 'karten', weiter: 'runde' } });
    expect((s.ergebnis as J).schluessel).toBe('b');
    expect(zeilen(s).map((z) => [z.platz, z.symbol, z.ton])).toEqual([
      ['a', 'medaille', 'gut'],
      ['c', undefined, undefined],
      ['h', undefined, undefined],
      ['b', 'boje', 'schlecht'],
    ]);
    // Leben stehen als Wort da, am Web-Tisch sind es Punkte
    const drei = SZ_TABLE.lives({ out: false, lives: 3 });
    expect(zeilen(s)[2]).toMatchObject({ kern: drei, kurz: drei, wert: '10', karten: HANDS.h });
    expect(zeilen(s)[0].kern).toBe(`${SZ_SHEET.knocked(false)} · ${SZ_SHEET.best}`);
    // Aus Sicht der Person, die es erwischt hat, trägt das Blatt ihr Zeichen
    expect((sceneFor(st, 'b', 'schnautz-ende-gast').ergebnis as J).symbol).toBe('boje');
  });

  it('31: das Heben zuerst, die anderen zugleich danach', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { st, before } = finished('schnautz', 'c');
    reveal(st, before, 'h');
    vi.setSystemTime(1_000_000 + SZ_SHOW.lead);
    const s = sceneFor(st, 'h', 'schnautz-31');
    expect(teile(zone(s, 'c:hand')).map((t) => t.bild)).toEqual(['SA', 'SK', 'S10']);
    expect(zone(s, 'c:hand').wert).toMatchObject({ zahl: 31, heiss: true });
    expect(teile(zone(s, 'a:hand'))).toEqual([]);
  });

  it('Partieende: raus nach der Show, Zeichen, Krone und Blatt erst mit der Enthüllung, Bilanz als Satz', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { st, before } = finished('knock', 'a', true);
    expect(st.winner).toBe('a');
    // So lange hält das Web den Sieger zurück (hideShithead bis sceneEnd)
    App.zerHide = 'a';
    const plan = szShowPlan(st.result as SchnautzResult, false);
    reveal(st, before, 'h');
    let s = sceneFor(st, 'h', 'schnautz-letzte-show');
    // Lädt die Zeremonie nicht, ist zerHide leer. Dann hält die Show allein den Sieger zurück
    App.zerHide = '';
    expect(platz(sceneFor(st, 'h'), 'a')).not.toHaveProperty('zeichen');
    expect(platz(sceneFor(st, 'h'), 'a').zustaende).not.toContain('vorn');
    App.zerHide = 'a';
    expect(platz(s, 'a').zeichen).toBeUndefined();
    expect(String(platz(s, 'a').sag)).not.toContain(TABLE.crown);
    expect(platz(s, 'b')).toMatchObject({ wert: { zahl: 0, symbol: 'boje' }, zustaende: [] });
    expect(s.ergebnis).toBeUndefined();
    vi.setSystemTime(1_000_000 + plan.ms);
    s = sceneFor(st, 'h', 'schnautz-vor-der-krone');
    expect(platz(s, 'a')).toMatchObject({ etikett: { art: 'klopft' }, zustaende: [] });
    expect(platz(s, 'a').zeichen).toBeUndefined();
    expect(platz(s, 'b')).toMatchObject({
      wert: { text: SZ_TABLE.lives({ out: true, lives: 0 }) },
      zustaende: ['raus'],
    });
    expect(platz(s, 'b').etikett).toBeUndefined();
    expect(s.ergebnis).toBeUndefined();
    App.zerHide = '';
    s = sceneFor(st, 'h', 'schnautz-partieende');
    expect(platz(s, 'a')).toMatchObject({ zeichen: ['krone'], zustaende: ['vorn'] });
    expect(platz(s, 'b')).toMatchObject({ etikett: { symbol: 'blasen' }, zustaende: ['raus', 'getroffen'] });
    expect(s.ergebnis).toMatchObject({ symbol: 'pokal', schluessel: 'a', weiter: 'partie' });
    expect(zeilen(s).map((z) => [z.platz, z.rang, z.symbol])).toEqual([
      ['a', 1, 'krone'],
      ['b', 2, 'blasen'],
      ['c', 3, undefined],
      ['h', 4, undefined],
    ]);
    expect(zeilen(s)[1]).toMatchObject({
      kern: `${SZ_SHEET.outIn(5)} · ${SZ_SHEET.tallySay(0, 0, 0)}`,
      kurz: SZ_SHEET.outIn(5),
    });
    expect((s.ergebnis as J).urteil).toBe(own(SZ_SHEET.lastDownNote('Kalle', 1, false, 5)));
    expect(knoepfe(s.ergebnis as J).map((k) => k.id)).toContain('lobbynow');
  });

  it('Mitte: `neu` an dem, was der letzte Tausch hingelegt hat, auch ohne „Ruhig“ und für alle, bis zum nächsten Zug', () => {
    const neu = (st: State, me: string, name = ''): boolean[] =>
      teile(zone(sceneFor(st, me, name), 'middle')).map((t) => t.neu === true);
    const st = table();
    const zug = (a: Parameters<typeof act>[2]) => expect(act(st, st.players[st.turn].id, a, rngF(1))).toBeNull();
    expect(neu(st, 'h')).toEqual([false, false, false]);
    zug({ type: 'swap', h: 1, m: 2 });
    for (const me of IDS) expect(neu(st, me, `sz-neu-eine-${me}`), me).toEqual([false, false, true]);
    zug({ type: 'swapAll' });
    for (const me of IDS) expect(neu(st, me, `sz-neu-alle-${me}`), me).toEqual([true, true, true]);
    zug({ type: 'pass' });
    expect(neu(st, 'h')).toEqual([false, false, false]);
    // Fehlt das Feld, steht es auch nicht als false da
    expect(teil(sceneFor(st, 'h'), 'mid:0')).not.toHaveProperty('neu');
  });

  it('Kino: Tauschen fliegt bei allen, das zweite Blatt nur bei dem offen, der es nimmt', () => {
    const go = (st: State, me: string, a: Parameters<typeof act>[2]) => {
      const prev = viewFor(st, me);
      const n = st.n;
      const after = structuredClone(st);
      expect(act(after, 'h', a, rngF(1))).toBeNull();
      const v = viewFor(after, me);
      Object.assign(App, { me, view: v });
      return schnautz.kino!(
        prev,
        v,
        v.log.filter((e) => e.n > n),
      )?.schritte;
    };
    const swap = { type: 'swap', h: 1, m: 0 } as const;
    expect(go(table(), 'h', swap)).toMatchObject([
      { art: 'bewegen', teile: ['mid:0'], bild: ['C7'], von: 'h:hand', nach: 'mitte:0' },
      { art: 'bewegen', teile: ['hand:1'], bild: ['H7'], von: 'mitte:0', nach: 'h:hand' },
    ]);
    expect(go(table(), 'b', swap)?.[1]).toMatchObject({ teile: ['h:hand:1'], bild: ['H7'] });
    expect(go(table(), 'b', { type: 'swapAll' })).toMatchObject([
      { teile: ['mid:0', 'mid:1', 'mid:2'], bild: HANDS.h, von: 'h:hand', nach: 'middle' },
      { teile: ['h:hand:0', 'h:hand:1', 'h:hand:2'], bild: ['H7', 'D9', 'S8'] },
    ]);
    expect(go(table(), 'b', { type: 'pass' })).toBeUndefined();
    const st = table(true);
    st.spare = ['CB', 'CD', 'CK'];
    expect(go(st, 'h', { type: 'take' })?.[1]).toMatchObject({ bild: ['CB', 'CD', 'CK'] });
    const fremd = go(st, 'b', { type: 'take' });
    expect(fremd?.[0]).toMatchObject({ bild: HANDS.h, nach: 'middle' });
    expect(fremd?.[1].bild).toBeUndefined();
  });

  it('Aufdecken läuft von selbst: jeder Schritt einmal, auch wenn die App erst mittendrin zuschaltet', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const post = vi.fn();
    start({ post, mine: () => {}, v: 1, chat: () => [], emote: vi.fn() });
    const { st, before } = finished();
    const plan = szShowPlan(st.result as SchnautzResult, false);
    const an = async (): Promise<void> => {
      command({ t: 'tisch', an: true, v: 1 });
      // Ein Zeitgeber aus einem früheren Fall läuft nie ab, deshalb der erste Aufruf von Hand. Das Stück lädt nach
      await vi.waitFor(() => {
        flush();
        expect(post).toHaveBeenCalled();
      }, LADEN);
    };
    const run = async (from: number): Promise<string[]> => {
      post.mockClear();
      Object.assign(App, { me: 'h', role: 'guest', code: `SZ${from}`, view: viewFor(before, 'h') });
      if (!from) await an();
      reveal(st, before, 'h');
      watch.table?.();
      await vi.advanceTimersByTimeAsync(from);
      if (from) await an();
      await vi.advanceTimersByTimeAsync(plan.ms + 400);
      const texts = post.mock.calls.map(([m]) => m as unknown).filter((m) => typeof m === 'string');
      expect(String(texts.at(-1))).toContain('"ergebnis"');
      command({ t: 'tisch', an: false });
      return texts.flatMap(schritte);
    };
    const ende = [
      offen('c'),
      'markieren c:hand 19',
      'markieren h:hand 10',
      'markieren b herzbruch',
      'effekt b lebenWeg',
    ];
    expect(await run(0)).toEqual([offen('a'), 'markieren a:hand 29', offen('b'), 'markieren b:hand 9', ...ende]);
    // Was beim Zuschalten schon offen liegt, dreht sich nicht noch einmal um
    expect(await run(plan.seats[1].at + 50)).toEqual(ende);
  });

  it.each([
    ['knock', true],
    ['schnautz', false],
    ['feuer', false],
  ] as const)('„Aufdecken …“ liegt nie auf dem Stempel für 31 und Feuer: %s', (reason, steht) => {
    vi.useFakeTimers({ now: 3_000_000 });
    const { st, before } = finished(reason);
    emit.mockClear();
    reveal(st, before, 'h');
    vi.advanceTimersByTime(szShowPlan(st.result as SchnautzResult, false).ms + 400);
    const gesagt = JSON.stringify(emit.mock.calls);
    // Das Banner kommt in jedem Fall
    expect(gesagt).toContain(SZ_KINO.title[reason]);
    expect(gesagt.includes(SZ_KINO.show)).toBe(steht);
  });

  it('Vorspulen: kein Blatt zwischen den Runden, wie am Web-Tisch', () => {
    const { st } = finished();
    expect(sceneFor(st, 'h').ergebnis).toBeDefined();
    st.log.push({ k: 'ffwd', n: ++st.n } as LogEntry);
    expect(sceneFor(st, 'h').ergebnis).toBeUndefined();
    // Am Partieende steht es trotzdem da
    const ende = finished('knock', 'a', true).st;
    ende.log.push({ k: 'ffwd', n: ++ende.n } as LogEntry);
    expect(sceneFor(ende, 'h').ergebnis).toBeDefined();
  });

  it('aus der App: Tipp wählt, Knopf und Ziehen schicken den Zug, daneben lässt los oder überspringt', async () => {
    const post = vi.fn();
    const errs = (): string[] =>
      post.mock.calls.flatMap(([m]) => ((m as J).e === 'error' ? [(m as { code: string }).code] : []));
    start({ post, mine: () => {}, v: 1, chat: () => [], emote: vi.fn() });
    const st = table();
    Object.assign(App, { me: 'h', role: 'host', code: 'SZTEST', view: viewFor(st, 'h') });
    command({ t: 'tisch', an: true, v: 1 });
    // Die Szene lädt als eigenes Stück nach
    await vi.waitFor(() => {
      flush();
      expect(String(post.mock.lastCall?.[0])).toMatch(/^\{"e":"szene"/);
    }, LADEN);
    try {
      command({ t: 'knopf', id: 'swap' });
      expect(errs()).toEqual(['any.pickCard']);
      command({ t: 'antippen', id: 'hand:1' });
      command({ t: 'antippen', id: 'mid:0' });
      expect(App.sel).toEqual({ h: 1, m: 0 });
      expect(doAct).not.toHaveBeenCalled();
      flush();
      command({ t: 'knopf', id: 'swap' });
      expect(doAct).toHaveBeenLastCalledWith({ type: 'swap', h: 1, m: 0 });
      command({ t: 'daneben' });
      expect(App.sel).toEqual({ h: null, m: null });
      command({ t: 'ablegen', von: 'mid:2', nach: 'hand:0' });
      expect(doAct).toHaveBeenLastCalledWith({ type: 'swap', h: 0, m: 2 });
      for (const id of ['swapAll', 'knock', 'pass']) {
        command({ t: 'knopf', id });
        expect(doAct).toHaveBeenLastCalledWith({ type: id });
      }
      // Die Karte ist inzwischen weg: Grund statt falscher Wahl
      st.hands.h = ['HK', 'C10', 'S7'];
      App.view = viewFor(st, 'h');
      command({ t: 'antippen', id: 'hand:1' });
      expect(errs()).toEqual(['any.pickCard', 'any.cardGone']);
      // Am Rundenende überspringt ein Tipp daneben die Show, das Blatt kommt ohne Kino
      vi.useFakeTimers({ now: 1_000_000 });
      const e = finished();
      reveal(e.st, e.before, 'h');
      expect(SZK.left!()).toBeGreaterThan(0);
      command({ t: 'daneben' });
      expect(SZK.left!()).toBe(0);
      expect(sceneFor(e.st, 'h').ergebnis).toBeDefined();
      // In der letzten Runde kürzt das auch die Wartezeit bis zur Krone (sceneEnd)
      const o = finished('knock', 'a', true);
      reveal(o.st, o.before, 'h');
      command({ t: 'daneben' });
      expect(SZK.left!()).toBe(0);
    } finally {
      command({ t: 'tisch', an: false });
      TISCH_STATE.code = '';
    }
  });
});
