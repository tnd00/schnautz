/*
 * Durak auf den Bausteinen (Plan 2.8 Runde 4a): Modelle aus dkSpec für echte Spielstände, gezeichnet wie in
 * renderTable. Geprüft werden die Selektoren, die E2E, Flüge und events.ts lesen, dass mehrere zugleich dran sein
 * können (dkWaiting) und dass gesperrte Knöpfe aria-disabled mit dem Grund aus der Spiellogik tragen. Seit 4b auch
 * Eckaufkleber und KI-Zeichen, Trumpf mit Zeichen, feste Knopfplätze und Gründe an Karten beim Warten.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadTaunts } from '../../src/content/taunt-pots';
import { act } from '../../src/game/actions';
import { LOSER_MARK } from '../../src/game/games';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, DkState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { seatOrder } from '../../src/ui/helpers';
import { trumpOwner } from '../../src/ui/durak/kino';
import { dkBtnState, dkSheet } from '../../src/ui/render/durak';
import { meClass, meHTML } from '../../src/ui/table/me';
import { centerHTML } from '../../src/ui/table/pile';
import { seatHTML } from '../../src/ui/table/seat';
import { specOf } from '../../src/ui/table/spec';
import { parseHTML, qsa, rngF } from './helpers';

// Spruchtöpfe wie nach dem Vorladen im Leerlauf (src/ui/lazy.ts)
beforeAll(loadTaunts);

const NAMES = ['Tina', 'Lena', 'Tom', 'Uschi'];
const IDS = ['h', 'a', 'b', 'c'];

/** Durak zu `n` mit festen Händen: Trumpf Herz, h greift a an, jede Hand hat eine Sieben. */
function table(n = 3, transfer = false): { st: State; D: DkState } {
  const rng = rngF(3);
  const st = newState('h', NAMES[0]);
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: Math.max(4, n), dk: { transfer } } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], NAMES[i]);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  const D = st.dk!;
  D.trump = 'H6';
  const hands: Record<string, Card[]> = {
    h: ['C7', 'S8', 'DK'],
    a: ['C9', 'S7', 'D6'],
    b: ['D7', 'S10', 'CA'],
    c: ['H7', 'SB', 'C6'],
  };
  D.P = Object.fromEntries(IDS.slice(0, n).map((id) => [id, hands[id]]));
  Object.assign(D, { att: 'h', def: 'a', table: [], take: false, done: [], limit: 3, finished: [] });
  return { st, D };
}

/** Der Tisch so, wie renderTable ihn für `me` schreibt, mit Auswahl `idx` */
function draw(st: State, me: string, idx: number[] = []) {
  const v = viewFor(st, me);
  Object.assign(App, { me, view: v, role: me === 'h' ? 'host' : 'guest', ds: { idx, pair: null }, anim: {} });
  const spec = specOf('durak');
  const opps = seatOrder(v).flatMap((p) => spec.seat(v, p) ?? []);
  const center = spec.center(v);
  const m = spec.me(v);
  if (!center || !m) throw new Error('Durak liefert keine Mitte oder keinen eigenen Platz');
  const root = parseHTML(
    '<div class="table" id="table" data-game="durak">' +
      `<div class="opps" id="opps">${opps.map(seatHTML).join('')}</div>` +
      `<div class="center" id="center">${centerHTML(center)}</div>` +
      `<div class="seat"><div class="${meClass(m)}" id="me">${meHTML(m)}</div></div></div>`,
  );
  return { v, opps, m, sel: (s: string) => qsa(root, s) };
}

afterEach(() => {
  Object.assign(App, { me: '', view: null, role: null, ds: { idx: [], pair: null }, anim: {} });
});

describe('Durak auf den Bausteinen', () => {
  it('Angriff: Selektoren für Taps, Flüge und Tests, Knopf gesperrt mit Grund', () => {
    const { st } = table();
    const { sel } = draw(st, 'h');
    const missing = [
      '#me [data-act=dkh][data-i]',
      '#me .dkhand .card.pick',
      '#me .shhand.dkhand.tb-hand[data-fit]',
      '#center .dkdeck .pcount',
      '#center .dktrump .card',
      '#center .dktable.empty .emptyslot',
      '#center .dktable .cnt',
      '#center .dkbito .cnt',
      '#me.shme.dkme.turn',
      '#me .mehead .nm',
      '#me .actions [data-act=dkgo][aria-disabled=true][aria-description]',
      '.opp.sh.dk.def[data-role=def]',
      '.opp .ometa .nm',
    ].filter((s) => !sel(s).length);
    expect(missing).toEqual([]);
    // Kein echtes disabled mehr. Kein Wert, die Kartenzahl steht im Fächer, und ohne Krone kein Eckaufkleber
    expect(sel('#me [disabled]')).toEqual([]);
    expect(sel('.opp .val, .opp .rmark, .opp .marks')).toEqual([]);
  });

  it('mehrere dürfen zugleich nachlegen, alle Kacheln und der eigene Platz stehen auf turn', () => {
    const { st } = table(4);
    // h greift mit der Sieben an, a schlägt: jetzt dürfen h, b und c nachlegen
    expect(act(st, 'h', { type: 'dkattack', idx: [0] })).toBeNull();
    expect(act(st, 'a', { type: 'dkdefend', a: 0, i: 0 })).toBeNull();
    const { opps, m, sel } = draw(st, 'h');
    expect(opps.filter((o) => o.st.includes('turn')).map((o) => o.id)).toEqual(['b', 'c']);
    expect(sel('.opp.turn .tag.turn .thinking')).toHaveLength(2);
    expect('out' in m ? [] : m.st).toEqual(['turn']);
    expect(sel('#me [data-act=dkgo]')).toHaveLength(1);
    expect(sel('#me [data-act=dkpass]:not([aria-disabled])')).toHaveLength(1);
  });

  it('die eigene Rolle steht als Etikett am eigenen Platz, in der Du-Form', () => {
    const { st } = table(3);
    // Text des Etiketts im Kopf des eigenen Platzes
    const tag = (me: string): string => {
      const { m } = draw(st, me);
      return /<span class="tag[^>]*>([^<]*)/.exec('out' in m ? '' : (m.head?.tags ?? ''))?.[1] ?? '';
    };
    expect(tag('h')).toBe('greifst an');
    expect(tag('a')).toBe('verteidigst');
    expect(act(st, 'h', { type: 'dkattack', idx: [0] })).toBeNull();
    expect(act(st, 'a', { type: 'dkdefend', a: 0, i: 0 })).toBeNull();
    expect(tag('h')).toBe('darfst nachlegen');
    expect(act(st, 'h', { type: 'dkpass' })).toBeNull();
    expect(tag('h')).toBe('gepasst ✓');
  });

  it('Knopfgründe kommen aus der Spiellogik, ohne Probezug', () => {
    const { st, D } = table(3, true);
    App.me = 'h';
    App.ds = { idx: [], pair: null };
    expect(dkBtnState(viewFor(st, 'h'), 'dkgo')).toMatchObject({ ok: false, why: { e: 'any.pickCard' } });
    App.ds = { idx: [0], pair: null };
    expect(dkBtnState(viewFor(st, 'h'), 'dkgo')).toEqual({ ok: true, why: null });
    // Angriff liegt offen: Passen geht erst, wenn alles geschlagen ist
    expect(act(st, 'h', { type: 'dkattack', idx: [0] })).toBeNull();
    App.ds = { idx: [], pair: null };
    expect(dkBtnState(viewFor(st, 'h'), 'dkpass')).toMatchObject({ ok: false, why: { e: 'dk.openCards' } });
    // Verteidigung: ohne Karte, mit einer, die nichts schlägt, mit einer, die schlägt
    App.me = 'a';
    expect(dkBtnState(viewFor(st, 'a'), 'dkbeat')).toMatchObject({ ok: false, why: { e: 'any.pickCard' } });
    App.ds = { idx: [2], pair: null };
    expect(dkBtnState(viewFor(st, 'a'), 'dkbeat')).toMatchObject({ ok: false, why: { e: 'dk.noTarget' } });
    App.ds = { idx: [0], pair: null };
    expect(dkBtnState(viewFor(st, 'a'), 'dkbeat')).toEqual({ ok: true, why: null });
    // Weiterschieben mit einer anderen Sieben geht, mit der Neun nicht
    App.ds = { idx: [1], pair: null };
    expect(dkBtnState(viewFor(st, 'a'), 'dktransfer').ok).toBe(true);
    App.ds = { idx: [0], pair: null };
    expect(dkBtnState(viewFor(st, 'a'), 'dktransfer')).toMatchObject({ ok: false, why: { e: 'dk.transferRank' } });
    // Gepasst: Passen und Nachlegen nennen beide das Passen
    expect(act(st, 'a', { type: 'dkdefend', a: 0, i: 0 })).toBeNull();
    expect(act(st, 'h', { type: 'dkpass' })).toBeNull();
    expect(D.done).toContain('h');
    App.me = 'h';
    App.ds = { idx: [], pair: null };
    expect(dkBtnState(viewFor(st, 'h'), 'dkpass')).toMatchObject({ ok: false, why: { e: 'dk.passed' } });
    expect(dkBtnState(viewFor(st, 'h'), 'dkgo')).toMatchObject({ ok: false, why: { e: 'dk.passed' } });
  });

  it('Krone und Durak-Zeichen vor dem Namen im Wechsel mit KI, bis zur Enthüllung verborgen', () => {
    const { st } = table(4);
    st.players.forEach((p) => p.id !== 'h' && (p.bot = true));
    st.players.find((p) => p.id === 'b')!.dkc = 2;
    st.reigns = { durak: { win: 'a', lose: 'b', game: 'durak' } };
    const { opps, sel } = draw(st, 'h');
    expect(sel('.opp[data-pid=a] .ometa .marks.two .reign, .opp[data-pid=b] .ometa .marks.two .reign')).toHaveLength(2);
    // Emoji, bis sign-pics geladen ist, danach das Bild (sign.ts). Beides zählt, sonst hängt der Test an der Ladezeit
    expect(opps.find((o) => o.id === 'a')?.marks).toMatch(/👑|crown\.webp/);
    expect(opps.find((o) => o.id === 'b')?.marks).toMatch(new RegExp(`${LOSER_MARK.durak}|clown\\.webp`));
    expect(sel('.opp .ometa .botb')).toHaveLength(3);
    expect(sel('.opp > .rmark')).toEqual([]);
    expect(sel('.opp[data-pid=b] .ometa .shc')).toHaveLength(1);
    expect(opps.find((o) => o.id === 'a')?.say).toBe('KI, trägt die Krone, 3 Handkarten, verteidigt');
    expect(opps.find((o) => o.id === 'b')?.say).toBe('KI, amtierender Durak, 3 Handkarten');
    // Verborgen wird nur am Partieende (hideShithead)
    st.phase = 'over';
    App.zerHide = 'b';
    try {
      const hid = draw(st, 'h');
      expect(hid.sel('.opp[data-pid=b] .reign')).toEqual([]);
      expect(hid.opps.find((o) => o.id === 'b')?.say).toBe('KI');
    } finally {
      App.zerHide = '';
    }
  });

  it('Trumpf ohne Stern, Karten beim Warten nennen ihren Grund ohne Grau', () => {
    const { st } = table(4);
    // c wartet: Der Tisch ist leer und h greift an, H7 ist Trumpf
    const { sel } = draw(st, 'c');
    expect(sel('#me .dkhand .card.trumpc')).toHaveLength(1);
    expect(sel('#me .dkhand .trm')).toEqual([]);
    expect(sel('#me [data-act=dkh][aria-disabled=true][aria-description]')).toHaveLength(3);
    expect(sel('#me .dkhand .card.dim, #me .dkhand .card.pick')).toEqual([]);
  });

  it('feste Knopfplätze: Aufnehmen links, Weiterschieben in der Mitte, Schlagen rechts, frei bleibt der Platz', () => {
    const { st } = table(3, true);
    expect(act(st, 'h', { type: 'dkattack', idx: [0] })).toBeNull();
    const acts = (r: ReturnType<typeof draw>) => r.sel('#me .actions > *').map((e) => e.attrs['data-act'] ?? null);
    const a = draw(st, 'a');
    expect(acts(a)).toEqual(['dktake', 'dktransfer', 'dkbeat']);
    expect(a.sel('#me .actions.slots')).toHaveLength(1);
    // a schlägt die Sieben, b legt seine Sieben nach: Weiterschieben geht nicht mehr, sein Platz bleibt frei
    expect(act(st, 'a', { type: 'dkdefend', a: 0, i: 0 })).toBeNull();
    expect(act(st, 'b', { type: 'dkattack', idx: [0] })).toBeNull();
    const b = draw(st, 'a');
    expect(acts(b)).toEqual(['dktake', null, 'dkbeat']);
    expect(b.sel('#me .actions .bslot[aria-hidden=true]')).toHaveLength(1);
    // Wer nachlegen darf, hat zwei Plätze
    expect(draw(st, 'h').sel('#me .actions.slots > .btn')).toHaveLength(2);
    expect(draw(st, 'h').sel('#me .actions .bslot')).toEqual([]);
  });

  it('Trumpf zeigen steht auf dem Platz des Weiterschiebens, bis eine Karte zum Legen gewählt ist', () => {
    const { st, D } = table(3, true);
    st.rules.dk.show = true;
    D.P.a = ['H7', 'S7', 'D6'];
    expect(act(st, 'h', { type: 'dkattack', idx: [0] })).toBeNull();
    const acts = (idx: number[]) =>
      draw(st, 'a', idx)
        .sel('#me .actions [data-act]')
        .map((b) => b.attrs['data-act']);
    expect(acts([])).toEqual(['dktake', 'dkshow', 'dkbeat']);
    expect(draw(st, 'a').sel('#me [data-act=dkshow]')[0]?.attrs['aria-label']).toBe(
      'Herz Sieben zeigen und an Tom schieben',
    );
    expect(acts([1])).toEqual(['dktake', 'dktransfer', 'dkbeat']);
    // Schon gezeigt: wieder der gesperrte Knopf zum Legen
    D.shown = 'H7';
    expect(acts([])).toEqual(['dktake', 'dktransfer', 'dkbeat']);
  });

  it('kleinster Trumpf: Der Stapel wird zum Knopf, nur bei dem, der ihn hat', () => {
    const { st, D } = table(3);
    st.rules.dk.six = true;
    D.trump = 'HK';
    D.deck = ['HK', 'S6'];
    D.P.b = ['H6', 'S10'];
    expect(draw(st, 'h').sel('#center .dkdeck[data-act]')).toHaveLength(0);
    const deck = draw(st, 'b').sel('#center .dkdeck.can[data-act=dksix][role=button]')[0];
    expect(deck?.attrs['aria-label']).toBe('Herz Sechs gegen Herz König tauschen');
    expect(act(st, 'b', { type: 'dksix' })).toBeNull();
    expect(draw(st, 'b').sel('#center .dkdeck[data-act]')).toHaveLength(0);
  });

  it('wer nicht mitspielt, behält die Breite von #me', () => {
    const { st } = table();
    addPlayer(st, 'z', 'Zoe');
    const { m, sel } = draw(st, 'z');
    expect(m).toMatchObject({ out: 'Du spielst diese Partie nicht mit.' });
    expect(sel('#me.shme.dkme .outmsg')).toHaveLength(1);
  });

  it('Richtungschip nennt Angreifer und Verteidiger und springt beim Schieben weiter, Schieben mit Ziel', () => {
    const { st } = table(3, true);
    const chip = (me: string): string => {
      draw(st, me);
      const body =
        specOf('durak')
          .center(viewFor(st, me))
          ?.stacks.find((x) => x.k === 'table')?.body ?? '';
      return /<span class="dkdir">(.*?)<\/span>/.exec(body)?.[1].replace(/<[^>]+>/g, '') ?? '';
    };
    expect(chip('h')).toBe('Du → Lena');
    expect(chip('a')).toBe('Tina → dich');
    expect(act(st, 'h', { type: 'dkattack', idx: [0] })).toBeNull();
    // a verteidigt: Knopf mit Ziel in eigener Farbe
    const a = draw(st, 'a');
    const push = a.sel('#me .actions [data-act=dktransfer]')[0];
    expect(push?.attrs.class).toContain('dkpush');
    const bar = 'out' in a.m ? '' : JSON.stringify(a.m.bar);
    expect(bar).toContain('Schieben an Tom');
    expect(bar).toContain('→ Tom');
    // a schiebt mit der Pik-Sieben an b weiter
    expect(act(st, 'a', { type: 'dktransfer', idx: [1] })).toBeNull();
    expect(chip('h')).toBe('Lena → Tom');
    expect(chip('b')).toBe('Lena → dich');
  });

  it('leerer Stapel zeigt das Trumpfzeichen statt „leer“', () => {
    const { st, D } = table(3);
    D.deck = [];
    const { sel } = draw(st, 'h');
    expect(sel('#center .dkdeck .emptyslot .suit.red')).toHaveLength(1);
    expect(sel('#center .dktrump')).toEqual([]);
  });

  it('ab dem zweiten Mal Durak der Wiederholungsspruch ohne Zählerzeile', () => {
    const { st } = table(3);
    st.phase = 'over';
    st.result = { reason: 'durak', ranking: ['h', 'a'], durak: 'b', names: {} };
    const lose = st.players.find((p) => p.id === 'b')!;
    lose.dkc = 1;
    App.me = 'h';
    const once = dkSheet(viewFor(st, 'h'));
    expect(once?.rows.find((r) => r.id === 'b')?.core).toContain('1× Durak');
    lose.dkc = 3;
    const again = dkSheet(viewFor(st, 'h'));
    expect(again?.taunt?.text).toMatch(/Tom/);
    expect(again?.taunt?.text).toMatch(/3/);
    expect(again?.rows.find((r) => r.id === 'b')?.core).not.toContain('Durak');
  });

  it('die letzte Karte vom Stapel, der offene Trumpf, geht an den Letzten in der Nachziehreihe', () => {
    const { st, D } = table(3);
    D.deck = ['H6'];
    const prev = viewFor(st, 'b');
    expect(act(st, 'h', { type: 'dkattack', idx: [0] })).toBeNull();
    expect(act(st, 'a', { type: 'dkdefend', a: 0, i: 0 })).toBeNull();
    expect(act(st, 'h', { type: 'dkpass' })).toBeNull();
    expect(act(st, 'b', { type: 'dkpass' })).toBeNull();
    const v = viewFor(st, 'b');
    expect(v.dk?.deck).toBe(0);
    App.me = 'b';
    // h greift an und zieht zuerst nach, der Stapel hatte nur noch den Trumpf
    expect(
      trumpOwner(
        prev,
        v,
        v.log.filter((e) => e.n > Math.max(...prev.log.map((x) => x.n))),
      ),
    ).toBe('h');
  });
});
