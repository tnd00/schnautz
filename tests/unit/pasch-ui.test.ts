import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic } from '../../src/game/pasch';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, PaRules, PaState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import {
  bankOrder,
  INK,
  INK_MS,
  inkOf,
  paCalling,
  paDone,
  paMax,
  paOpens,
  paPicks,
  paStich,
  stichTimes,
} from '../../src/ui/pasch/logic';
import { PA_FIELDS } from '../../src/game/constants';
import { PA, paSpecBase } from '../../src/ui/pasch/table';
import { rngF, paSkipOpen } from './helpers';

registerLogic('pasch', paLogic);

function table(n: number, short = false, force = false, more: Partial<PaRules> = {}, open = false): State {
  const rng = rngF(3);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: 4, fill: false, pa: { short, force, ...more } } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  if (!open) paSkipOpen(st, rng);
  return st;
}
const pa = (st: State) => st.pa as PaState;

describe('Pasch am Tisch: Vorschläge', () => {
  it('sind leer, bevor gewürfelt ist und wenn ich nicht dran bin', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    const other = st.players.find((p) => p.id !== me)!.id;
    expect(paPicks(st, me)).toEqual([]);
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    expect(paPicks(st, other)).toEqual([]);
  });

  it('nennen zuerst, was am wenigsten verschenkt, nicht einfach die meisten Punkte', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    expect(paPicks(st, me)).toEqual([
      { f: 'k3', pts: 23 },
      { f: 'chance', pts: 23 },
      { f: 'n6', pts: 18 },
    ]);
    pa(st).P[me].k3 = 23;
    // Einer mit 0 verschenkt im Schnitt weniger als Dreier mit 3
    expect(paPicks(st, me).map((p) => p.f)).toEqual(['chance', 'n6', 'n1']);
    // Vier Einser: lieber 4 bei Einer (über dem Schnitt) als 7 bei Viererpasch oder Chance
    pa(st).P[me] = {};
    pa(st).dice = [1, 1, 1, 1, 3];
    expect(paPicks(st, me)[0].f).toBe('n1');
  });

  it('lassen beim Joker nur das erzwungene obere Feld zu', () => {
    const st = table(2, false, true);
    const me = st.players[st.turn].id;
    pa(st).P[me].pasch = 50;
    pa(st).dice = [4, 4, 4, 4, 4];
    pa(st).roll = 1;
    expect(paPicks(st, me)).toEqual([{ f: 'n4', pts: 20 }]);
  });

  it('zählen in der kurzen Partie nur sieben Felder', () => {
    const st = table(2, true);
    const me = st.players[st.turn].id;
    pa(st).P[me].n1 = 3;
    expect(paDone(st, me)).toEqual({ done: 1, all: 7 });
  });
});

describe('Pasch am Tisch: Stechen', () => {
  it('liest nur die Stechrunden der laufenden Partie', () => {
    const log = [
      { n: 1, k: 'pastich', d: { a: [1, 1, 1, 1, 1] } },
      { n: 2, k: 'game', g: 2, game: 'pasch' },
      { n: 3, k: 'pastich', d: { a: [6, 6, 6, 6, 6], b: [6, 6, 6, 6, 6] } },
      { n: 4, k: 'pastich', d: { a: [1, 2, 3, 4, 5], b: [2, 2, 2, 2, 2] } },
      { n: 5, k: 'paend', p: 'a' },
    ] as LogEntry[];
    expect(paStich(log).map((e) => e.n)).toEqual([3, 4]);
  });

  it('verteilt die Zeilen in der Zeit, die die Zeremonie wartet', () => {
    expect(stichTimes(2, 1800)).toEqual([500, 1400]);
    expect(stichTimes(1, 1800)).toEqual([500]);
    const t = stichTimes(4, 3600);
    expect(t[0]).toBe(500);
    expect(t[3]).toBeLessThanOrEqual(3600 - 400);
  });
});

describe('Pasch am Tisch: Bank', () => {
  it('sortiert hohe Augen nach links, gleiche nach Index, und behält die echten Indizes', () => {
    expect(bankOrder([2, 6, 4, 6, 1], [0, 1, 2, 3, 4])).toEqual([1, 3, 2, 0, 4]);
    expect(bankOrder([2, 6, 4, 6, 1], [4, 0])).toEqual([0, 4]);
    expect(bankOrder([3, 3, 3, 3, 3], [3, 1])).toEqual([1, 3]);
  });

  const bankIdx = (html: string): number[] =>
    [...(html.split('class="pbank"')[1] ?? '').matchAll(/data-i="(\d)"/g)].map((m) => Number(m[1]));
  const trayIdx = (html: string): number[] =>
    [...(html.split('class="ptray"')[1]?.split('class="pbank"')[0] ?? '').matchAll(/data-i="(\d)"/g)].map((m) =>
      Number(m[1]),
    );
  const center = (st: State, me: string): string => {
    App.me = me;
    return paSpecBase.center(viewFor(st, me))!.stacks[0].body;
  };

  it('zeigt gehaltene nach Augen sortiert, ein Tipp nennt weiter den echten Würfel', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    Object.assign(pa(st), { dice: [2, 5, 6, 1, 5], held: [true, true, true, false, false], roll: 1 });
    const html = center(st, me);
    expect(bankIdx(html)).toEqual([2, 1, 0]);
    expect(html).toContain('data-act="padie" data-i="2" data-drag="bank"');
    expect(trayIdx(html)).toEqual([3, 4]);
  });

  it('nach dem dritten Wurf liegen alle in der Bank, erst wenn sie gelandet sind, ohne Ring', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    Object.assign(pa(st), { dice: [2, 5, 6, 1, 5], held: [false, true, false, false, false], roll: 3 });
    PA.land = true;
    expect(bankIdx(center(st, me))).toEqual([1]);
    PA.land = false;
    const html = center(st, me);
    expect(bankIdx(html)).toEqual([2, 1, 4, 0, 3]);
    expect(trayIdx(html)).toEqual([]);
    expect(html).not.toContain(' held');
    // Auch wer zusieht, sieht dieselbe Bank
    const other = st.players.find((p) => p.id !== me)!.id;
    expect(bankIdx(center(st, other))).toEqual([2, 1, 4, 0, 3]);
  });

  it('vor dem ersten Wurf liegen fünf Würfel ruhig da, beim Schütteln rutschen sie weg', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    expect((center(st, me).match(/class="pdie prest"/g) ?? []).length).toBe(5);
    pa(st).shk = true;
    expect((center(st, me).match(/class="pdie prest gone me"/g) ?? []).length).toBe(5);
  });
});

describe('Pasch am Tisch: Becher', () => {
  it('zeigt bei Leuten, die nicht dran sind, wer würfelt, nicht den fremden Wurfstand', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    const other = st.players.find((p) => p.id !== me)!;
    pa(st).roll = 1;
    App.me = other.id;
    const cup = paSpecBase.me(viewFor(st, other.id));
    const label = cup && 'bar' in cup ? (cup.bar?.btns[1].label ?? '') : '';
    expect(label).toContain(`<small class="pwho"><span>${st.players[st.turn].name}</span> würfelt</small>`);
    expect(label).not.toContain('Wurf 2 von 3');
    App.me = me;
    const mine = paSpecBase.me(viewFor(st, me));
    expect(mine && 'bar' in mine ? mine.bar?.btns[1].label : '').toContain('Wurf 2 von 3');
  });
});

describe('Pasch am Tisch: offener Block', () => {
  /** Offener Block von `me` als Markup, je Feld die Kachel */
  function block(st: State, me: string): { html: string; tile: (f: string) => string } {
    App.me = me;
    PA.open = true;
    const m = paSpecBase.me(viewFor(st, me));
    PA.open = false;
    if (!m || !('rows' in m)) throw new Error('kein Platz');
    const html = m.rows;
    return { html, tile: (f) => html.match(new RegExp(`<button[^>]*data-f="${f}"[\\s\\S]*?</button>`))?.[0] ?? '' };
  }

  it('kennt den Höchstwert je Feld, zusammen mit Bonus 375', () => {
    expect(paMax('n4')).toBe(20);
    expect(paMax('large')).toBe(40);
    expect(paMax('chance')).toBe(30);
    expect(PA_FIELDS.reduce((a, f) => a + paMax(f), 0) + 35).toBe(375);
  });

  it('zeigt vor dem ersten Wurf keine möglichen Punkte, nur Eingetragenes und Höchstwerte', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).P[me].n3 = 9;
    const { html, tile } = block(st, me);
    expect(tile('n3')).toContain('class="pf set"');
    expect(tile('n3')).toContain('<span class="phand">9</span><small>/15</small>');
    expect(tile('chance')).toContain('class="pf free"');
    expect(tile('chance')).toContain('<span>–</span><small>/30</small>');
    expect(tile('chance')).toMatch(/aria-disabled="true" aria-description="Erst würfeln\."/);
    expect(tile('chance')).toContain('data-fk="zone:pa-chance"');
    expect(html).not.toMatch(/pf (can|lock)|best/);
    // Bonus unter Oben, keine Summenzeile (die Summe steht in der Pille)
    expect(html).toContain('Bonus <small>9/63</small></span><b>–<small>/35</small></b>');
    expect(html).not.toContain('Summe');
  });

  it('füllt wählbare Felder mit den möglichen Punkten, ohne bestes Feld zu markieren', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    const { tile } = block(st, me);
    expect(tile('k3')).toContain('class="pf can"');
    expect(tile('k3')).toContain('<span>23</span><small>/30</small>');
    expect(tile('k3')).not.toContain('bestes Feld');
    expect(tile('k3')).not.toContain('aria-disabled');
    expect(tile('n1')).toContain('class="pf can zero"');
    expect(tile('chance')).toContain('class="pf can"');
  });

  it('wartet mit den Punkten, bis die Würfel liegen', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    PA.land = true;
    const flying = block(st, me).html;
    PA.land = false;
    expect(flying).toContain('class="pblock pawait"');
    expect(block(st, me).html).toContain('class="pblock"');
  });

  it('sperrt beim Joker mit Schloss und Grund, unten gilt der Festwert', () => {
    const st = table(2, false, true);
    const me = st.players[st.turn].id;
    Object.assign(pa(st).P[me], { pasch: 50, n4: 12 });
    pa(st).x[me] = 50;
    pa(st).dice = [4, 4, 4, 4, 4];
    pa(st).roll = 2;
    const { tile } = block(st, me);
    expect(tile('n6')).toContain('class="pf lock"');
    expect(tile('n6')).toContain('class="plk"');
    expect(tile('n6')).toMatch(/aria-disabled="true" aria-description="Solange unten/);
    expect(tile('large')).toContain('class="pf can"');
    expect(tile('large')).toContain('<span>40</span><small>/40</small>');
    // Weitere Pasche klein am Feld Pasch
    expect(tile('pasch')).toContain('Pasch <small>+50</small>');
    expect(tile('pasch')).toContain('weitere Pasche 50');
  });

  it('zeigt im fremden Zug keine Punkte aus dessen Wurf', () => {
    const st = table(2);
    const other = st.players.find((p) => p.id !== st.players[st.turn].id)!.id;
    pa(st).dice = [6, 6, 6, 6, 6];
    pa(st).roll = 1;
    const { html } = block(st, other);
    expect(html).not.toMatch(/pf (can|lock)|best/);
  });
});

/** Mein Platz als Modell, mit offenem oder zugeklapptem Block */
function meOf(st: State, me: string, open = false, call = false) {
  App.me = me;
  PA.open = open;
  PA.call = call;
  const m = paSpecBase.me(viewFor(st, me));
  PA.open = false;
  PA.call = false;
  if (!m || !('rows' in m)) throw new Error('kein Platz');
  return m;
}
const tileIn = (html: string, f: string): string =>
  html.match(new RegExp(`<button[^>]*data-f="${f}"[\\s\\S]*?</button>`))?.[0] ?? '';

describe('Pasch am Tisch: Mit Ansage', () => {
  it('fragt nach dem ersten und zweiten Wurf nach einer Ansage, nicht davor, danach oder ohne Hausregel', () => {
    const st = table(2, false, false, { call: true });
    const me = st.players[st.turn].id;
    const other = st.players.find((p) => p.id !== me)!.id;
    expect(paCalling(st, me)).toBe(false);
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    expect(paCalling(st, me)).toBe(true);
    expect(paCalling(st, other)).toBe(false);
    pa(st).c = 'k3';
    expect(paCalling(st, me)).toBe(false);
    delete pa(st).c;
    pa(st).roll = 3;
    expect(paCalling(st, me)).toBe(false);
    expect(paCalling(table(2), table(2).players[0].id)).toBe(false);
  });

  it('sagt im Ansage-Modus an, sonst tragen Block und Vorschläge ein, der Becher wartet mit Grund', () => {
    const st = table(2, false, false, { call: true });
    const me = st.players[st.turn].id;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    const open = meOf(st, me, true, true);
    expect(open.rows).toContain('class="pblock pcalling"');
    expect(open.rows).toContain('📣 Feld ansagen');
    expect(open.rows).toContain('data-act="pacallmode"');
    expect(tileIn(open.rows, 'k3')).toContain('data-act="pacall"');
    expect(tileIn(open.rows, 'k3')).toContain('Dreierpasch ansagen, gerade 23 von 30');
    expect(open.rows).not.toContain('data-act="pafield"');
    // Ohne Ansage-Modus (Block normal offen oder zu) trägt ein Tipp gleich ein
    const plain = meOf(st, me, true);
    expect(plain.rows).not.toContain('pcalling');
    expect(tileIn(plain.rows, 'k3')).toContain('data-act="pafield"');
    const shut = meOf(st, me);
    expect(shut.rows).not.toContain('pcalling');
    expect(shut.rows).not.toContain('data-act="pacall"');
    expect(shut.rows.match(/data-act="pafield"/g)).toHaveLength(3);
    const [blk, cup] = shut.bar!.btns;
    expect(blk.label).toContain('Ansagen<small>Feld wählen</small>');
    expect(blk.cls).toContain('pacallb');
    expect(cup.ok).toBe(false);
    expect(cup.why).toEqual({ e: 'pa.callFirst' });
    expect(cup.label).toContain('<small>erst ansagen</small>');
  });

  it('zeigt nach der Ansage nur das angesagte Feld zum Eintragen, die übrigen ruhig mit Grund', () => {
    const st = table(2, false, false, { call: true });
    const me = st.players[st.turn].id;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    expect(act(st, me, { type: 'pacall', f: 'full' })).toBeNull();
    const open = meOf(st, me, true);
    expect(tileIn(open.rows, 'full')).toContain('class="pf can zero called"');
    expect(tileIn(open.rows, 'full')).toContain('data-act="pafield"');
    expect(tileIn(open.rows, 'full')).toContain('📣');
    expect(tileIn(open.rows, 'k3')).toContain('class="pf free"');
    expect(tileIn(open.rows, 'k3')).toContain('aria-description="Angesagt ist angesagt.');
    expect(open.rows).not.toMatch(/pf (can|lock)[^"]*best/);
    const shut = meOf(st, me);
    expect(shut.rows.match(/data-act="pafield"/g)).toHaveLength(1);
    expect(shut.rows).toContain('prw pick free can zero called');
    expect(shut.bar!.btns[1].ok).toBe(true);
  });

  it('zeigt das angesagte Feld an der Kachel der Person, im Karussell statt „6/13“', () => {
    const st = table(2, false, false, { call: true });
    const me = st.players[st.turn].id;
    const other = st.players.find((p) => p.id !== me)!;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    pa(st).c = 'large';
    App.me = other.id;
    const seat = paSpecBase.seat(viewFor(st, other.id), st.players[st.turn])!;
    expect(seat.body).toContain('<span class="palast call" aria-hidden="true">📣 Große Straße</span>');
    expect(seat.say).toContain('sagt Große Straße an');
  });

  it('lässt von oben nach unten nur das oberste freie Feld zu, die übrigen ruhig', () => {
    const st = table(2, false, false, { order: true });
    const me = st.players[st.turn].id;
    pa(st).P[me].n1 = 3;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    const open = meOf(st, me, true);
    expect(tileIn(open.rows, 'n2')).toContain('class="pf can"');
    expect(tileIn(open.rows, 'k3')).toContain('class="pf free"');
    expect(tileIn(open.rows, 'k3')).toContain('Von oben nach unten');
    expect(meOf(st, me).rows.match(/data-act="pafield"/g)).toHaveLength(1);
  });
});

describe('Pasch am Tisch: Anwürfeln', () => {
  it('Becher und Mitte sagen „Anwürfeln“ und „wirft an“, mit Namen und Summen', () => {
    const st = table(3, false, false, {}, true);
    const me = st.players[st.turn].id;
    const other = st.players.find((p) => p.id !== me)!.id;
    const mine = meOf(st, me);
    expect(mine.bar!.btns[1].label).toContain('Anwürfeln');
    expect(mine.bar!.btns[1].label).toContain('ein Wurf, alle fünf');
    const theirs = meOf(st, other);
    expect(theirs.bar!.btns[1].label).toContain('</span> wirft an</small>');
    expect(act(st, me, { type: 'paroll' })).toBeNull();
    App.me = me;
    const c = paSpecBase.center(viewFor(st, me))!;
    expect(c.cap).toBe('Anwürfeln, wer beginnt?');
    expect(c.stacks[0].cls).toContain('paopening');
    expect(c.stacks[0].body).toContain('aria-label="Anwürfeln"');
    expect(c.label).toMatch(/^Anwürfeln, wer beginnt\? Du \d+, P1 noch offen/);
  });

  it('zeigt nach dem Anwürfeln die Summen, wer beginnt, bis zum ersten Wurf', () => {
    const st = table(3, false, false, {}, true);
    paSkipOpen(st, rngF(5));
    const last = paOpens(st.log).at(-1)!;
    expect(last.first).toBeTruthy();
    App.me = 'h';
    const c = paSpecBase.center(viewFor(st, 'h'))!;
    const first = st.players.find((p) => p.id === last.first)!.name;
    expect(c.cap).toBe(last.first === 'h' ? 'Du beginnst' : `${first} beginnt`);
    expect(c.stacks[0].body).toContain(`class="pstich win" role="listitem" data-pid="${last.first}"`);
    expect(c.label).toContain(', beim Anwürfeln ');
    pa(st).roll = 1;
    pa(st).dice = [1, 2, 3, 4, 5];
    expect(paSpecBase.center(viewFor(st, 'h'))!.cap).toMatch(/^Runde 1 von 13/);
  });
});

describe('Pasch am Tisch: Stift', () => {
  it('schreibt das frische Feld mit der schon vergangenen Zeit hinein und vergisst es nach INK_MS', () => {
    INK.p = 'a';
    INK.f = 'full';
    INK.at = 1000;
    expect(inkOf('a', 'full', 1300)).toEqual({ cls: ' ink', style: ' style="--ink:-300ms"' });
    expect(inkOf('a', 'k3', 1300).cls).toBe('');
    expect(inkOf('b', 'full', 1300).cls).toBe('');
    expect(inkOf('a', 'full', 1000 + INK_MS).cls).toBe('');
    INK.at = -Infinity;
  });

  it('streicht eine Null im eigenen Block mit einem Stiftstrich, die Bonuszahl steht in Handschrift', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    Object.assign(pa(st).P[me], { pasch: 0, n6: 30, n5: 25, n4: 20 });
    const html = meOf(st, me, true).rows;
    expect(tileIn(html, 'pasch')).toContain('class="pf set struck"');
    expect(tileIn(html, 'pasch')).toContain('class="pstrike"');
    expect(tileIn(html, 'pasch')).toContain('Pasch, gestrichen');
    expect(tileIn(html, 'n6')).not.toContain('pstrike');
    expect(html).toContain('<b><span class="phand">35</span><small>/35</small></b>');
  });

  it('zeigt nach dem eigenen Eintragen bei zugeklapptem Block das Feld, in das sich die Zahl schreibt', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).P[me].chance = 21;
    Object.assign(INK, { p: me, f: 'chance', at: performance.now() });
    const html = meOf(st, me).rows;
    INK.at = -Infinity;
    expect(html).toMatch(
      /class="prw pick set ink" style="--ink:-?\d+ms"><span>Chance<\/span><b><span class="phand">21/,
    );
    expect(meOf(st, me).rows).not.toContain('ink');
  });
});

describe('Speicher in WebKit (24.12.2026)', () => {
  const css = (readdirSync('src/styles', { recursive: true }) as string[])
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(join('src/styles', f), 'utf8'))
    .join('\n');

  it('Lage und Drehung eines Würfels vererben sich nicht an seine Augen, und nur er selbst liest sie', () => {
    const st = table(2);
    expect(act(st, st.players[st.turn].id, { type: 'paroll' }, rngF(5))).toBeNull();
    const html = (paSpecBase.center(viewFor(st, 'h')) as unknown as { stage?: string }) ?? {};
    const vars = new Set(JSON.stringify(html).match(/--[a-z]+(?=:)/g));
    expect([...vars].sort()).toEqual(['--pdr', '--pdx', '--pdy']);
    for (const v of vars) {
      expect(css).toMatch(new RegExp(`@property ${v} \\{\\s*syntax: '\\*';\\s*inherits: false;\\s*\\}`));
      // Ein Kind bekäme ohne Vererbung nur den Ersatzwert
      expect(css.split(`var(${v}`)).toHaveLength(2);
    }
    const rule = /& \.ptray \.pdie \{([^}]*)\}/.exec(css)![1];
    for (const v of vars) expect(rule).toContain(`var(${v}, 0`);
  });

  it('Der Stil gelegter Würfel gilt nach dem Schreiben als veränderlich, dann merkt WebKit ihn sich nicht (25.12.2026)', () => {
    const gesetzt: string[][] = [];
    const die = { style: { getPropertyValue: () => '12deg', setProperty: (...a: string[]) => gesetzt.push(a) } };
    const suche = vi.fn(() => [die, die]);
    paSpecBase.wrote?.({ querySelectorAll: suche } as unknown as HTMLElement);
    expect(suche).toHaveBeenCalledWith('.ptray .pdie[style]');
    expect(gesetzt).toEqual([
      ['--pdr', '12deg'],
      ['--pdr', '12deg'],
    ]);
    // Vor allem anderen, was Maße liest
    expect(readFileSync('src/ui/table/index.ts', 'utf8')).toMatch(/centerHTML\(m\) : '';\n\s*spec\.wrote\?\.\(el\);/);
    // Die Größe für den Geist steht an der Wurfzone, am einzelnen Würfel nur in der Bank (dort ohne style-Attribut)
    expect(css.match(/[^\n]*\.pdie\[data-drag\] \{\n\s*--cw/g)).toEqual([
      expect.stringContaining('.pbank .pdie[data-drag]'),
    ]);
    expect(/& \.ptray \{([^}]*)\}/.exec(css)![1]).toContain('--cw: var(--s);');
  });

  it('Die Größe fliegender Würfel steht an der Ebene, nie am einzelnen Würfel', () => {
    const src = readFileSync('src/ui/pasch/throw.ts', 'utf8');
    expect(src.match(/setProperty\('--s'/g)).toHaveLength(1);
    expect(src).toMatch(/const \{ style \} = layer\(\);\n.*style\.setProperty\('--s', s\)/);
  });
});
