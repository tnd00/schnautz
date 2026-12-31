/*
 * W78: Pasch als Szene der Tischsprache v1 (src/native/tisch/pasch.ts). Szenen aus echten Spielständen, verglichen mit
 * dem vollen Stand und mit dem Tisch, den das Web zeichnet. Mit TISCH_OUT=<ordner> schreibt der Test die Szenen als
 * Dateien, `python3 werkzeuge/pruefe.py <ordner>` aus dem Swift-Repo prüft sie.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, PaCard, PaRules, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { PA_SAY } from '../../src/content/texts/pasch-say';
import { type J, own } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { resetCup } from '../../src/ui/pasch/cup';
import { App, watch } from '../../src/ui/app';
import { PA_STICH_MS } from '../../src/ui/ceremony-plan';
import { onCue } from '../../src/ui/feedback';
import { paDropOf } from '../../src/ui/levels';
import { stichTimes } from '../../src/ui/pasch/logic';
import { STATUS } from '../../src/content/texts/status';
import { PA } from '../../src/ui/pasch/table';
import { setPref } from '../../src/ui/prefs';
import { rngF, paSkipOpen } from './helpers';
import { kennungen, kinoFunde, kinoOf, knoepfe, plaetze, texte } from './tisch-cabo-hilfe';
import {
  abweichungen,
  block,
  blockfelder,
  falsch,
  leer,
  RUHIG,
  verraten,
  vorschnell,
  wuerfel,
  wurfKommt,
  zone,
} from './tisch-pasch-hilfe';

const net = vi.hoisted(() => ({ doAct: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));

const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
const NAMES = ['Mia', 'Lena & Co', 'Kalle', 'Tom', 'Sophie', 'Ada', 'Ben', 'Hotte'];
const OUT = process.env.TISCH_OUT;

const posts: (string | J)[] = [];
beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', RUHIG);
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('innerHeight', 844);
  start({ post: (m) => void posts.push(m as string | J), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
  command({ t: 'tisch', an: true, v: 1 });
  // Das Stück lädt nach, die erste Szene kommt erst danach
  sit(spiel(2), 'h');
  flush();
  await vi.waitFor(() => expect(posts.length).toBeGreaterThan(0), 30_000);
}, 60_000);
afterAll(() => {
  command({ t: 'tisch', an: false });
  App.view = null;
  vi.unstubAllGlobals();
});
beforeEach(() => {
  leer();
  posts.length = 0;
  net.doAct.mockReset();
});

/** Pasch zu `n`, das Anwürfeln ist vorbei und h ist dran, außer mit `open` */
function spiel(n: number, pa: Partial<PaRules> = {}, open = false): State {
  const rng = rngF(3);
  const st = newState('h', NAMES[0]);
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: Math.max(4, n), pa } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], NAMES[i]);
  if (n > 2) st.players[n - 1].bot = true;
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  if (!open) paSkipOpen(st, rng);
  if (!open) st.turn = 0;
  return st;
}

const zug = (st: State, pid: string, a: Action): void => expect(act(st, pid, a, rngF(5))).toBeNull();
/** Wurf mit festen Augen */
function wurf(st: State, pid: string, dice: number[], keep?: number[]): void {
  zug(st, pid, { type: 'paroll', ...(keep ? { keep } : {}) });
  st.pa!.dice = dice;
}

function sit(st: State, me: string): View {
  leer();
  Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', zerHide: '', busy: false, code: 'TEST' });
  App.view = viewFor(st, me);
  // Wer frisch dazukommt, sieht kein Kino
  TISCH_STATE.prev = null;
  alt = new Set();
  return App.view;
}

const EMOJI = /[\u2600-\u27BF]|\p{Extended_Pictographic}|\uFE0F/u;
let nr = 0;
/** Kennungen der letzten Szene, das Kino darf sie noch nennen */
let alt = new Set<string>();
/** Szene samt aller Prüfungen, die für jede Lage gelten */
function pruefe(name: string, st: State): J {
  TISCH_STATE.sig = '';
  posts.length = 0;
  flush();
  const s = (JSON.parse(posts.find((x) => typeof x === 'string') as string) as { szene: J }).szene;
  expect(falsch(st, s), name).toEqual([]);
  expect(abweichungen(App.view!, s), name).toEqual([]);
  expect(kinoFunde(s, alt), name).toEqual([]);
  alt = kennungen(s);
  for (const x of texte({ ...s, ergebnis: { ...(s.ergebnis as J | undefined), spruch: null } })) {
    expect(x, name).not.toBe('');
    expect(x, name).not.toMatch(EMOJI);
    expect(x, name).not.toMatch(/undefined|NaN|<\w|&amp;/);
  }
  if (OUT) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `pasch-${name}.json`), JSON.stringify({ e: 'szene', szene: { ...s, seq: ++nr } }, null, 1));
  }
  return s;
}

const feld = (s: J, f: string) => blockfelder(s, App.me).find((x) => x.id === `zone:pa-${f}`)!;
const knopf = (s: J, id: string) => knoepfe(s).find((k) => k.id === id);

describe('Szene Pasch je Lage', () => {
  it('Anwürfeln: Würfe je Person, der Becher steht bei der, die wirft, danach bei der, die beginnt', () => {
    const st = spiel(3, {}, true);
    const [x, y] = st.pa!.s!.ids;
    sit(st, x);
    const s = pruefe('anwuerfeln', st);
    expect(zone(s, 'schale')).toMatchObject({ wurf: { nr: 0, max: 1 }, gesten: ['schuetteln', 'wurf'] });
    expect(wuerfel(s).every((w) => w.augen === 0 && !w.tap && !w.lage)).toBe(true);
    expect(zone(s, 'middle')!.felder!.map((f) => [f.platz, f.text, f.marke])).toEqual(
      st.pa!.s!.ids.map((id) => [id, 'noch offen', id === x ? 'becher' : undefined]),
    );
    zug(st, x, { type: 'paroll' });
    sit(st, x);
    const w = pruefe('anwuerfeln-wartet', st);
    expect(zone(w, 'middle')!.felder![0].teile).toHaveLength(5);
    expect(zone(w, 'middle')!.felder!.find((f) => f.marke)!.platz).toBe(y);
    expect(zone(w, 'schale')!.gesten).toBeUndefined();
    paSkipOpen(st, rngF(5));
    const first = st.players[st.turn].id;
    sit(st, first);
    const b = pruefe('anwuerfeln-entschieden', st);
    expect((b.mitte as J).titel).toBe('Du beginnst');
    expect(zone(b, 'middle')!.felder!.find((f) => f.marke)).toMatchObject({ platz: first, marke: 'becher' });
  });

  it('Vor dem Wurf: Würfel im Becher, Block zeigt frei mit Grund, der Status nennt den Weg zum Bonus', () => {
    const st = spiel(3);
    st.pa!.t = 3;
    st.pa!.P.h = { n1: 3, k3: 0 };
    sit(st, 'h');
    const s = pruefe('vor-dem-wurf', st);
    expect(s.hinweis).toBeUndefined();
    expect(s.status).toMatchObject({ unter: 'Wirf die Würfel. Du hast oben 3 von 63 für 35 Bonus' });
    expect(knoepfe(s)).toMatchObject([
      { id: 'pablock', text: 'Block', unter: '11 frei', an: false },
      { id: 'paroll', text: 'Würfeln', unter: 'Wurf 1 von 3', symbol: 'becher', zaehler: { zahl: 0, max: 3 } },
    ]);
    expect(feld(s, 'n1')).toMatchObject({ zustand: 'eingetragen', zahl: 3, max: 5 });
    expect(feld(s, 'k3')).toMatchObject({ zustand: 'gestrichen', zahl: 0 });
    expect(feld(s, 'n2')).toMatchObject({ zustand: 'frei', tap: { ok: false } });
    expect(feld(s, 'n2').tap!.grund).toBeTruthy();
  });

  it('Beim Zug von anderen steht nur mein Weg zum Bonus da, nicht ihre Würfe', () => {
    const st = spiel(3);
    st.turn = 1;
    st.players[1].online = true;
    wurf(st, st.players[1].id, [6, 6, 6, 2, 3]);
    sit(st, 'h');
    expect(pruefe('fremder-wurf', st).status).toMatchObject({ unter: 'Du hast oben 0 von 63 für 35 Bonus' });
    // Mehr als sechs Würfe zeichnet die App nicht als Punkte
    st.rules.pa!.save = true;
    st.pa!.sv = { [st.players[1].id]: 4 };
    sit(st, 'h');
    expect((pruefe('fremder-wurf-gespart', st).status as J).unter).toMatch(/hat 1 von 7 Würfen\.$/);
    st.rules.pa!.save = false;
    // Ist die Person weg, geht das vor
    st.players[1].online = false;
    sit(st, 'h');
    expect((pruefe('fremder-wurf-weg', st).status as J).unter).toMatch(/hat 1 von 3 Würfen\. Du hast oben/);
  });

  it('Nach dem Wurf: halten per Tipp und Ziehen, Vorschläge und Punkte, Wurf per Knopf und Wischen', () => {
    const st = spiel(3);
    wurf(st, 'h', [6, 6, 6, 2, 3]);
    sit(st, 'h');
    const s = pruefe('erster-wurf', st);
    expect(blockfelder(s, 'h').flatMap((f) => (f.vorschlag ? [[f.name, f.moeglich]] : []))).toEqual([
      ['Sechser', 18],
      ['Dreierpasch', 23],
      ['Chance', 23],
    ]);
    for (const w of wuerfel(s)) {
      expect(w.ziehen!.ziele.map((z) => z.id)).toEqual(['hold']);
      for (const k of ['x', 'y'] as const) {
        expect(w.lage![k]).toBeGreaterThan(0);
        expect(w.lage![k]).toBeLessThan(1);
      }
    }
    command({ t: 'antippen', id: 'mid:pa0' });
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'pahold', i: 0 });
    // Der Tipp steht sofort da, noch vor der Antwort des Gastgebers
    expect(wuerfel(pruefe('gehalten-sofort', st))[0]).toMatchObject({ gehalten: true, sag: 'Würfel 6, gehalten' });
    command({ t: 'ablegen', von: 'mid:pa1', nach: 'hold' });
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'pahold', i: 1 });
    zug(st, 'h', { type: 'pahold', i: 0 });
    zug(st, 'h', { type: 'pahold', i: 1 });
    sit(st, 'h');
    const g = pruefe('gehalten', st);
    expect(wuerfel(g).map((w) => !!w.gehalten)).toEqual([true, true, false, false, false]);
    expect(wuerfel(g)[0].lage).toBeUndefined();
    expect(wuerfel(g)[0].ziehen!.ziele.map((z) => z.id)).toEqual(['table']);
    command({ t: 'knopf', id: 'paroll' });
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'paroll', keep: [0, 1], fl: { a: 0, v: 50 } });
    // Der zweite Tipp eines Doppeltipps fällt still weg, auch wenn die Antwort schon da ist
    const n = net.doAct.mock.calls.length;
    App.busy = false;
    command({ t: 'knopf', id: 'paroll' });
    expect(net.doAct).toHaveBeenCalledTimes(n);
    sit(st, 'h');
    pruefe('gehalten', st);
    // Hier vergeht zwischen zwei Würfen keine Zeit, die Sperre gegen Doppeltipps hielte sie auf
    resetCup();
    command({ t: 'geste', art: 'wurf', id: 'schale', a: -200, v: 180 });
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'paroll', keep: [0, 1], fl: { a: -180, v: 100 } });
  });

  it('Block offen: Felder tragen ein, der Knopf klappt ihn zu', () => {
    const st = spiel(2);
    wurf(st, 'h', [2, 3, 4, 5, 6]);
    sit(st, 'h');
    pruefe('zu', st);
    command({ t: 'knopf', id: 'pablock' });
    const s = pruefe('block-offen', st);
    expect(block(s, 'h')).toMatchObject({ offen: true, sag: 'Dein Block' });
    expect(knopf(s, 'pablock')).toMatchObject({ text: 'Block zu', an: true });
    expect(s.hinweis).toBeUndefined();
    expect(feld(s, 'large')).toMatchObject({ zustand: 'kann', moeglich: 40, tap: { ok: true, leuchten: true } });
    command({ t: 'antippen', id: 'zone:pa-large' });
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'pascore', f: 'large' });
    App.busy = false;
    command({ t: 'knopf', id: 'pablock' });
    expect(PA.open).toBe(false);
  });

  it('W125: Schütteln steht erst nach dem Halten wieder in der Schale, bei einem Pasch geht gar kein Wurf', () => {
    const st = spiel(2);
    wurf(st, 'h', [6, 6, 6, 2, 1]);
    sit(st, 'h');
    expect(zone(pruefe('wurf-bleibt', st), 'schale')).toMatchObject({ gesten: ['wurf'] });
    PA.grip = true;
    expect(zone(pruefe('wurf-frei', st), 'schale')).toMatchObject({ gesten: ['schuetteln', 'wurf'] });
    wurf(st, 'h', [6, 6, 6, 6, 6], [0, 1, 2]);
    sit(st, 'h');
    PA.land = true;
    expect(knopf(pruefe('pasch-fliegt', st), 'paroll')).toMatchObject({ ok: true, unter: 'Wurf 3 von 3' });
    PA.land = false;
    const s = pruefe('pasch-liegt', st);
    expect(zone(s, 'schale')!.gesten).toBeUndefined();
    expect(knopf(s, 'paroll')).toMatchObject({ ok: false, unter: 'Feld eintragen' });
    posts.length = 0;
    command({ t: 'knopf', id: 'paroll' });
    expect(posts).toMatchObject([
      { e: 'error', code: 'pa.five', text: 'Besser wird es nicht. Trag deinen Pasch ein.' },
    ]);
    expect(net.doAct).not.toHaveBeenCalled();
  });

  it('Dritter Wurf: nichts mehr zu halten, der Becher nennt den Grund', () => {
    const st = spiel(2);
    wurf(st, 'h', [1, 1, 2, 3, 5]);
    wurf(st, 'h', [1, 1, 2, 4, 5], [0, 1]);
    wurf(st, 'h', [1, 1, 1, 4, 5], [0, 1]);
    sit(st, 'h');
    const s = pruefe('dritter-wurf', st);
    expect(wuerfel(s).every((w) => w.tap && !w.tap.ok && !!w.tap.grund && !w.ziehen)).toBe(true);
    // Alle räumen sich in die Bank, sobald der letzte Wurf liegt (W129), als gehalten liest sie aber niemand vor
    expect(wuerfel(s).every((w) => w.gehalten && !w.lage && !w.sag.includes('gehalten'))).toBe(true);
    PA.land = true;
    expect(wuerfel(pruefe('dritter-wurf-fliegt', st)).map((w) => !!w.lage)).toEqual([false, false, true, true, true]);
    PA.land = false;
    expect(knopf(s, 'paroll')).toMatchObject({ ok: false, unter: 'Feld eintragen' });
    posts.length = 0;
    command({ t: 'knopf', id: 'paroll' });
    expect(posts).toMatchObject([{ e: 'error', code: 'pa.noRolls' }]);
    expect(net.doAct).not.toHaveBeenCalled();
  });

  it('Würfe aufsparen: Becher und Hinweis zählen das Guthaben mit, über zehn Würfe bleibt jeder Wurf eine neue Zahl', () => {
    const st = spiel(2, { save: true });
    st.pa!.sv = { h: 9 };
    sit(st, 'h');
    const s = pruefe('gespart', st);
    expect(s.hinweis).toEqual({ text: '9 Würfe gespart · Bonus 0/63' });
    expect(knopf(s, 'paroll')).toMatchObject({ unter: 'Wurf 1 von 12', zaehler: { zahl: 0, max: 10 } });
    const nrn: unknown[] = [];
    for (let i = 1; i <= 12; i++) {
      wurf(st, 'h', [1, 2, 3, 4, 6]);
      sit(st, 'h');
      const w = pruefe(`gespart-wurf${i}`, st);
      nrn.push((zone(w, 'schale') as unknown as { wurf: J }).wurf.nr);
      expect(knopf(w, 'paroll')!.ok === false, `Wurf ${i}`).toBe(i === 12);
      expect(wuerfel(w).every((x) => x.tap!.ok === i < 12)).toBe(true);
    }
    expect(nrn).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 9, 10]);
    expect(knopf(pruefe('gespart-leer', st), 'paroll')).toMatchObject({ unter: 'Feld eintragen' });
  });

  it('Serviert: das Feld nennt im ersten Wurf 5 mehr und einen höheren Höchstwert, danach nicht mehr', () => {
    const st = spiel(2, { served: true });
    wurf(st, 'h', [2, 2, 3, 3, 3]);
    sit(st, 'h');
    expect(feld(pruefe('serviert', st), 'full')).toMatchObject({ moeglich: 30, max: 30, vorschlag: true });
    wurf(st, 'h', [2, 2, 3, 3, 3], [0, 1, 2, 3]);
    sit(st, 'h');
    expect(feld(pruefe('serviert-spaeter', st), 'full')).toMatchObject({ moeglich: 25, max: 30 });
  });

  it('Wenigste Punkte: Vorschläge sind die kleinsten, der Status warnt vor dem Bonus', () => {
    const st = spiel(2, { low: true });
    sit(st, 'h');
    expect(pruefe('wenig-vorher', st).status).toMatchObject({
      unter: 'Wirf die Würfel. Du hast oben 0, ab 63 droht der Bonus',
    });
    wurf(st, 'h', [6, 6, 6, 5, 5]);
    sit(st, 'h');
    const v = blockfelder(pruefe('wenig', st), 'h').filter((f) => f.vorschlag);
    expect(v.map((f) => f.moeglich)).toEqual([0, 0, 0]);
  });

  it('Mit Ansage: der Knopf öffnet den Ansage-Modus, „Lieber eintragen“ führt zurück', () => {
    const st = spiel(3, { call: true });
    wurf(st, 'h', [4, 4, 4, 2, 2]);
    sit(st, 'h');
    const s = pruefe('ansage', st);
    expect(knopf(s, 'pablock')).toMatchObject({ text: 'Ansagen', unter: 'Feld wählen' });
    expect(knopf(s, 'paroll')).toMatchObject({ ok: false, unter: 'erst ansagen' });
    expect(s.hinweis).toBeTruthy();
    command({ t: 'knopf', id: 'pablock' });
    const m = pruefe('ansage-modus', st);
    expect(block(m, 'h')).toMatchObject({ titel: 'Feld ansagen', offen: true });
    expect(blockfelder(m, 'h').some((f) => f.vorschlag)).toBe(false);
    command({ t: 'knopf', id: 'pacallmode' });
    const e = pruefe('ansage-eintragen', st);
    expect(block(e, 'h')).not.toHaveProperty('titel');
    expect(knopf(e, 'pacallmode')).toBeUndefined();
    PA.call = true;
    pruefe('ansage-modus', st);
    command({ t: 'antippen', id: 'zone:pa-full' });
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'pacall', f: 'full' });
    zug(st, 'h', { type: 'pacall', f: 'full' });
    sit(st, 'h');
    const c = pruefe('angesagt', st);
    expect(feld(c, 'full')).toMatchObject({ angesagt: true, zustand: 'kann' });
    expect(feld(c, 'k3').tap!.ok).toBe(false);
    expect(c.hinweis).toEqual({ text: 'Angesagt ist Full House.' });
    sit(st, 'a');
    const g = pruefe('angesagt-gast', st);
    expect(blockfelder(g, 'h').find((f) => f.angesagt)!.name).toBe('Full House');
    expect(plaetze(g).find((p) => p.id === 'h')).toMatchObject({
      etikett: { text: 'sagt Full House an', art: 'dran' },
      kurz: '0/13',
    });
    expect(g.hinweis).toEqual({ text: STATUS.soon });
  });

  it('Weiterer Pasch mit Pflicht: nur das obere Feld geht, die anderen sind gesperrt, der Zusatz steht am Feld', () => {
    const st = spiel(2, { force: true, more: true });
    st.pa!.P.h = { pasch: 50 };
    st.pa!.x.h = 100;
    wurf(st, 'h', [4, 4, 4, 4, 4]);
    sit(st, 'h');
    PA.open = true;
    const s = pruefe('joker', st);
    expect(feld(s, 'n4')).toMatchObject({ zustand: 'kann', moeglich: 20 });
    expect(feld(s, 'k3')).toMatchObject({ zustand: 'gesperrt', tap: { ok: false } });
    expect(feld(s, 'pasch')).toMatchObject({ zustand: 'eingetragen', extra: '+100' });
  });

  it('Acht Leute: fremde Blöcke auf Wunsch und ohne Tipp, wer später kam, sieht zu', () => {
    const st = spiel(8);
    wurf(st, 'h', [1, 2, 3, 4, 6]);
    for (const p of st.players) {
      sit(st, p.id);
      const s = pruefe(`acht-${p.id}`, st);
      for (const q of st.players.filter((x) => x.id !== p.id)) {
        expect(block(s, q.id)).toMatchObject({ offen: false, sichtbar: 'aufWunsch' });
        expect(blockfelder(s, q.id).some((f) => f.tap || f.moeglich !== undefined)).toBe(false);
      }
    }
    const z = spiel(2);
    z.players.push({ ...z.players[1], id: 'z', name: 'Zoe' });
    sit(z, 'h');
    expect(plaetze(pruefe('spaeter', z)).find((p) => p.id === 'z')).toMatchObject({
      zonen: [],
      zustaende: ['zuschauer'],
    });
    sit(z, 'z');
    const s = pruefe('zuschauen', z);
    expect(plaetze(s)[0]).toMatchObject({ id: 'z', hinweis: 'Du spielst diese Partie nicht mit.' });
    expect(knoepfe(s).filter((k) => !k.ausserReihe)).toEqual([]);
  });
});

describe('Szene Pasch: Kino', () => {
  /** Was `me` als Übergang sieht, während `tun` läuft */
  function sicht(st: State, me: string, name: string, tun: () => void): Record<string, unknown>[] {
    sit(st, me);
    pruefe(`kino-${name}-vorher`, st);
    tun();
    App.view = viewFor(st, me);
    return kinoOf(pruefe(`kino-${name}`, st));
  }

  it('Wurf: nur die geworfenen Würfel fliegen, mit Richtung und Schwung, davor wackelt der fremde Becher', () => {
    const st = spiel(2);
    wurf(st, 'h', [6, 6, 1, 2, 3]);
    expect(sicht(st, 'a', 'schuetteln', () => zug(st, 'h', { type: 'pashake' }))).toEqual([
      { art: 'schuetteln', beiMs: 0, dauerMs: 1000, zone: 'schale', platz: 'h' },
    ]);
    const k = sicht(st, 'a', 'wurf', () => zug(st, 'h', { type: 'paroll', keep: [0, 1], fl: { a: -30, v: 80 } }));
    expect(k).toEqual([
      {
        ...{ art: 'wuerfeln', beiMs: 0, dauerMs: 720, zone: 'schale', platz: 'h' },
        ...{ augen: st.pa!.dice.slice(2), teile: ['mid:pa2', 'mid:pa3', 'mid:pa4'], a: -30, v: 80 },
      },
    ]);
    // Mein eigenes Schütteln spürt die Hand schon
    expect(sicht(st, 'h', 'schuetteln-selbst', () => zug(st, 'h', { type: 'pashake' }))).toEqual([]);
  });

  it('Ganzer Zug in einem Schub: nichts fliegt, der Wurf ist schon eingetragen', () => {
    const st = spiel(2);
    const k = sicht(st, 'a', 'zug', () => {
      zug(st, 'h', { type: 'paroll' });
      zug(st, 'h', { type: 'pascore', f: 'chance' });
    });
    expect(k).toEqual([]);
  });

  it('Letzter Anwurf: Die Würfel landen in der Reihe, die Schale ist da schon wieder leer', () => {
    const st = spiel(2, {}, true);
    const [x, y] = st.pa!.s!.ids;
    expect(act(st, x, { type: 'paroll' }, () => 0.9)).toBeNull();
    const k = sicht(st, x, 'anwurf', () => expect(act(st, y, { type: 'paroll' }, () => 0.1)).toBeNull());
    // Wer mehr geworfen hat, steht oben
    const teile = [0, 1, 2, 3, 4].map((i) => `middle:1:${i}`);
    expect(k).toMatchObject([{ art: 'wuerfeln', zone: 'middle', platz: y, augen: [1, 1, 1, 1, 1], teile }]);
  });
});

describe('Szene Pasch: Landung', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    setPref('calm', 'auto');
  });

  /** Zustand je freiem Feld, dazu ob etwas leuchtet, vorgeschlagen oder antippbar ist */
  const offen = (s: J): unknown[] =>
    blockfelder(s, App.me)
      .filter((f) => f.zahl === undefined)
      .map((f) => [f.id, f.zustand, f.moeglich, f.vorschlag, f.tap]);
  /** Szenen und Meldungen, die das Web in `ms` von selbst schickt */
  function warte(ms: number): { szenen: J[]; meldungen: string[] } {
    posts.length = 0;
    vi.advanceTimersByTime(ms);
    return {
      szenen: posts.flatMap((x) => (typeof x === 'string' ? [(JSON.parse(x) as { szene: J }).szene] : [])),
      meldungen: posts.flatMap((x) => (typeof x === 'string' || x.e !== 'meldung' ? [] : [String(x.text)])),
    };
  }
  /** `me` sieht den Wurf aus `tun`: die Szene mit dem Kino, danach läuft die Uhr */
  function sieht(st: State, me: string, tun: () => void): J {
    const prev = sit(st, me);
    pruefe('landung-vorher', st);
    tun();
    App.view = viewFor(st, me);
    posts.length = 0;
    wurfKommt(prev);
    if (PA.land) expect(posts).toEqual([]);
    return pruefe('landung-flug', st);
  }
  /** `pid` wirft `d` */
  const flug = (st: State, me: string, pid: string, d: number[], a: Partial<Action> = {}): J =>
    sieht(st, me, () => {
      zug(st, pid, { type: 'paroll', ...a } as Action);
      st.pa!.dice = d;
      Object.assign(st.log.filter((x) => x.k === 'paroll').at(-1)!, { d });
    });

  it('Mein Wurf: Der Block steht da wie davor, die Punkte kommen als zweite Szene nach dem Kino', () => {
    const st = spiel(2);
    sit(st, 'h');
    const leerer = offen(pruefe('landung-leer', st));
    const s = flug(st, 'h', 'h', [6, 6, 6, 2, 2]);
    expect(s.kino).toMatchObject({ dauerMs: 740 });
    expect(offen(s)).toEqual(leerer);
    expect(vorschnell(App.view!, s)).toEqual([]);
    // Ein Tipp aufs Feld trägt noch nichts ein, die Szene nennt ja auch noch keine Punkte
    command({ t: 'antippen', id: 'zone:pa-full' });
    expect(net.doAct).not.toHaveBeenCalled();
    expect(posts.at(-1)).toMatchObject({ e: 'error', op: 'tisch', code: 'pa.noRoll' });
    expect(warte(739).szenen).toEqual([]);
    const { szenen } = warte(20);
    expect(szenen).toHaveLength(1);
    expect(szenen[0].kino).toBeUndefined();
    expect(blockfelder(szenen[0], 'h').find((f) => f.id === 'zone:pa-full')).toMatchObject({
      zustand: 'kann',
      moeglich: 25,
      vorschlag: true,
      tap: { ok: true, leuchten: true },
    });
  });

  it('Zweiter Wurf mit gehaltenen: kürzerer Flug, keine alten Punkte, die Ansage bleibt stehen', () => {
    const st = spiel(2, { call: true });
    wurf(st, 'h', [6, 6, 1, 2, 3]);
    zug(st, 'h', { type: 'pacall', f: 'n6' });
    const s = flug(st, 'h', 'h', [6, 6, 6, 2, 3], { keep: [0, 1], fl: { a: 0, v: 80 } } as Partial<Action>);
    expect(s.kino).toMatchObject({ dauerMs: 720 });
    expect(vorschnell(App.view!, s)).toEqual([]);
    expect(
      blockfelder(s, 'h')
        .filter((f) => f.angesagt)
        .map((f) => f.id),
    ).toEqual(['zone:pa-n6']);
    expect(warte(719).szenen).toEqual([]);
    expect(blockfelder(warte(20).szenen[0], 'h').find((f) => f.id === 'zone:pa-n6')).toMatchObject({ moeglich: 18 });
  });

  it('W129: Ein Pasch bringt mit der Landung Konfetti über der Schale, nicht bei „Wenigste Punkte“', () => {
    for (const low of [false, true]) {
      const st = spiel(2, { low });
      const s = flug(st, 'a', 'h', [4, 4, 4, 4, 4]);
      expect(JSON.stringify(s)).not.toContain('konfetti');
      const spaeter = warte(2000).szenen;
      const effekte = spaeter.flatMap((x) => (x.kino as { schritte: J[] } | undefined)?.schritte ?? []);
      expect(effekte).toEqual(
        low ? [] : [{ art: 'effekt', beiMs: 0, dauerMs: 1800, vorlage: 'konfetti', ort: 'schale' }],
      );
    }
  });

  it('Q4: Fällt ein Würfel vom Tisch, sagt es nur, wer es zeigt', () => {
    const st = spiel(2);
    const faellt = (n: number): boolean =>
      paDropOf({ k: 'paroll', n, d: [1, 2, 3, 5, 6] } as State['log'][number], st.rules.pa) !== null;
    const n = Array.from({ length: 2000 }, (_, i) => st.n + 1 + i).find(faellt)!;
    st.n = n - 1;
    const { scene } = watch;
    flug(st, 'a', 'h', [1, 2, 3, 5, 6]);
    expect(st.log.at(-1)).toMatchObject({ k: 'paroll', n });
    expect(warte(2000).meldungen).toEqual([]);
    // Gegenprobe: Ohne den Tisch der App kommt der Spruch bei genau diesem Wurf
    const gesagt: string[] = [];
    const off = onCue((_c, m) => gesagt.push(own(m.text ?? '')));
    watch.scene = undefined;
    wurfKommt({ ...App.view!, log: App.view!.log.filter((e) => e.n < n) });
    vi.advanceTimersByTime(2000);
    watch.scene = scene;
    off();
    expect(gesagt).toEqual([PA_SAY.drop.text]);
  });

  it('Q4: Kann die App ihn zeigen, fällt er im Kino, der Wurf dauert länger und der Spruch kommt beim Fallen', () => {
    const st = spiel(2);
    const d = [1, 2, 3, 5, 6];
    const weg = (n: number): number | null => paDropOf({ k: 'paroll', n, d } as State['log'][number], st.rules.pa);
    const n = Array.from({ length: 2000 }, (_, i) => st.n + 1 + i).find((x) => weg(x) !== null)!;
    st.n = n - 1;
    command({ t: 'tisch', an: true, v: 1, kann: ['vomTisch'] });
    const s = flug(st, 'a', 'h', d);
    const [schritt] = (s.kino as { schritte: J[] }).schritte;
    const { flugMs } = schritt as { flugMs: number };
    expect(schritt).toMatchObject({ art: 'wuerfeln', vomTisch: `mid:pa${weg(n)}` });
    // Flug über den Rand, 520 ms Fallen, 120 ms Pause und ein neuer Flug
    const ganz = (s.kino as { dauerMs: number }).dauerMs;
    expect(ganz).toBeGreaterThan(flugMs + 900);
    expect(warte(flugMs - 1).meldungen).toEqual([]);
    expect(warte(100).meldungen).toEqual([`Mia ${PA_SAY.drop.text}`]);
    expect(PA.land).toBe(true);
    warte(ganz - flugMs);
    expect(PA.land).toBe(false);
    command({ t: 'tisch', an: true, v: 1 });
  });

  it('Meldung: kommt mit der Landung, auch bei gehaltenen Würfeln', () => {
    const st = spiel(2);
    wurf(st, 'h', [2, 3, 4, 5, 5]);
    const s = flug(st, 'a', 'h', [2, 3, 4, 5, 6], { keep: [0, 1, 2, 3] } as Partial<Action>);
    expect(s.kino).toMatchObject({ dauerMs: 580 });
    expect(warte(579).meldungen).toEqual([]);
    expect(warte(1).meldungen).toEqual([expect.stringContaining('große Straße')]);
  });

  it('Anwurf: Summe und Becher warten in Zeile, Status und Vorlesesatz auf die Landung', () => {
    const st = spiel(3, {}, true);
    const [x, y, z] = st.pa!.s!.ids;
    const becher = (s: J): unknown[] =>
      zone(s, 'middle')!
        .felder!.filter((f) => f.marke === 'becher')
        .map((f) => f.platz);
    // Zuletzt wirft z, es beginnt x mit der höchsten Summe
    for (const [pid, r, danach] of [
      [x, 0.9, y],
      [y, 0.1, z],
      [z, 0.5, x],
    ] as [string, number, string][]) {
      const s = sieht(st, x, () => expect(act(st, pid, { type: 'paroll' }, () => r)).toBeNull());
      expect(vorschnell(App.view!, s), pid).toEqual([]);
      expect(becher(s), pid).toEqual([pid]);
      const { szenen } = warte(760);
      expect(szenen, pid).toHaveLength(1);
      expect(vorschnell(App.view!, szenen[0]).length, pid).toBeGreaterThan(0);
      expect(becher(szenen[0]), pid).toEqual([danach]);
      vi.clearAllTimers();
    }
    expect(st.pa!.s).toBeUndefined();
  });

  it('Mit „Ruhig“ wartet nichts', () => {
    setPref('calm', 'on');
    const st = spiel(2);
    const s = flug(st, 'h', 'h', [6, 6, 6, 2, 2]);
    expect(blockfelder(s, 'h').find((f) => f.id === 'zone:pa-full')).toMatchObject({ moeglich: 25 });
  });

  it('Der nächste Wurf ist schon unterwegs: Gelandet ist erst der letzte', () => {
    const st = spiel(2);
    flug(st, 'h', 'h', [6, 6, 1, 2, 3]);
    warte(500);
    const prev = App.view!;
    zug(st, 'h', { type: 'paroll', keep: [0, 1] });
    App.view = viewFor(st, 'h');
    wurfKommt(prev);
    warte(300);
    expect(PA.land).toBe(true);
    warte(400);
    expect(PA.land).toBe(false);
  });
});

describe('Szene Pasch: Stechen und Ende', () => {
  const VOLL: PaCard = { n1: 1, n2: 4, n3: 9, n4: 8, n5: 15, n6: 12, k3: 20, k4: 0, full: 25, small: 30, large: 0 };

  /** Alle gleichauf bis auf die letzten zwei Einträge, dann sticht h gegen a */
  function stechen(): State {
    const st = spiel(3);
    for (const id of ['h', 'a']) st.pa!.P[id] = { ...VOLL, pasch: 0, chance: 20 };
    st.pa!.P.b = { ...VOLL, pasch: 0 };
    st.pa!.t = 38;
    st.turn = 2;
    wurf(st, 'b', [1, 1, 1, 1, 2]);
    zug(st, 'b', { type: 'pascore', f: 'chance' });
    expect(st.pa!.s).toMatchObject({ ids: ['h', 'a'] });
    return st;
  }

  it('Stechen: ein Wurf je Person, danach Krone am entscheidenden Wurf, aber erst mit der Enthüllung', () => {
    const st = stechen();
    sit(st, 'h');
    const s = pruefe('stechen', st);
    expect(zone(s, 'schale')).toMatchObject({ wurf: { nr: 0, max: 1 }, gesten: ['schuetteln', 'wurf'] });
    expect(knopf(s, 'paroll')).toMatchObject({ text: 'Stechen', ok: true });
    expect(knopf(s, 'paroll')).not.toHaveProperty('zaehler');
    // Erst gleichauf, dann entschieden: zwei Runden, dieselbe Person steht zweimal da
    const wirf = (pid: string, rng: () => number): void => expect(act(st, pid, { type: 'paroll' }, rng)).toBeNull();
    wirf('h', () => 0.5);
    sit(st, 'a');
    pruefe('stechen-gast', st);
    wirf('a', () => 0.5);
    wirf('h', () => 0.9);
    sit(st, 'b');
    pruefe('kino-stechen-vorher', st);
    wirf('a', () => 0);
    expect(st).toMatchObject({ phase: 'over', winner: 'h' });
    App.view = viewFor(st, 'b');
    App.zerHide = 'h';
    // Die erste Runde kennen alle schon, die zweite kommt wie am Web-Tisch Zeile für Zeile
    const zeilen = (x: J): (string | undefined)[] => zone(x, 'middle')!.felder!.map((f) => f.text);
    vi.useFakeTimers();
    const t0 = Date.now();
    const um = (ms: number, name: string): J => (vi.setSystemTime(t0 + ms), pruefe(`stechen-${name}`, st));
    const [eins, zwei] = stichTimes(2, PA_STICH_MS);
    const start0 = um(0, 'verborgen');
    expect(zeilen(start0)).toEqual(['20', '20', 'noch offen', 'noch offen']);
    expect(verraten(start0, 2, 0)).toEqual([]);
    expect(kinoOf(start0)).toEqual([]);
    expect(verraten(um(eins - 1, 'vor-eins'), 2, 0)).toEqual([]);
    expect(verraten(um(eins, 'eins'), 2, 1)).toEqual([]);
    expect(verraten(um(zwei - 1, 'vor-zwei'), 2, 1)).toEqual([]);
    // Der Wurf, der entscheidet, fliegt in die vierte Zeile, seine Summe steht erst nach der Landung da
    const flug = um(zwei, 'flug');
    const teile = [0, 1, 2, 3, 4].map((i) => `middle:3:${i}`);
    expect(kinoOf(flug)).toMatchObject([
      { art: 'wuerfeln', zone: 'middle', platz: 'a', augen: [1, 1, 1, 1, 1], teile, dauerMs: 740 },
    ]);
    expect(verraten(flug, 2, 2, 1)).toEqual([]);
    expect(verraten(um(zwei + 739, 'vor-landung'), 2, 2, 1)).toEqual([]);
    const da = um(zwei + 740, 'gelandet');
    expect(zeilen(da)).toEqual(['20', '20', '30', '5']);
    expect(verraten(da, 2, 2)).toEqual([]);
    expect(kinoOf(da)).toEqual([]);
    vi.useRealTimers();
    for (const id of ['h', 'a']) {
      sit(st, id);
      App.zerHide = 'h';
      App.code = `ENDE-${id}`;
      expect(verraten(pruefe(`ende-verborgen-${id}`, st), 2)).toEqual([]);
      App.zerHide = '';
      const e = pruefe(`ende-${id}`, st);
      expect(zone(e, 'middle')!.felder!.map((f) => [f.platz, f.text, f.marke])).toEqual([
        ['h', '20', undefined],
        ['a', '20', undefined],
        ['h', '30', 'krone'],
        ['a', '5', undefined],
      ]);
      expect(e.ergebnis).toMatchObject({ schluessel: 'h', symbol: 'krone', weiter: 'partie' });
      expect((e.ergebnis as J).urteil).toBeTruthy();
      expect(plaetze(e).find((p) => p.id === 'h')).toMatchObject({ zeichen: ['krone'] });
    }
  });
});
