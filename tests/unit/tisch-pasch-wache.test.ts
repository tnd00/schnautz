/*
 * Wächter für die Pasch-Szene der App (src/native/tisch/pasch.ts): 300 Partien mit 2 bis 8 Leuten und allen
 * Hausregeln, vom Anwürfeln bis zum Stechen. Jede Eingabe läuft denselben Weg wie aus der App (command in
 * src/native/tisch/index.ts) durch die echte Bedienung bis zum fertigen Zug, den der Gastgeber annehmen muss. Wer dran
 * ist, hat immer eine Eingabe, und die Szene bietet genau die Felder an, die der Gastgeber annimmt. Kein Wurf steht
 * vor seiner Landung in Block, Zeile, Text oder Meldung, und im Stechen am Ende kommt jede Zeile zu ihrer Zeit. Mit
 * TISCH_OUT=<ordner> legt er jede fünfhundertste Szene für `python3 werkzeuge/pruefe.py <ordner>` ab.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { PA_FIELDS, PA_ROLLS, PA_SHORT } from '../../src/game/constants';
import { paScore } from '../../src/game/pasch';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, ActResult, PaField, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { resetCup } from '../../src/ui/pasch/cup';
import { App } from '../../src/ui/app';
import { PA_STICH_MS } from '../../src/ui/ceremony-plan';
import { paStich, stichTimes } from '../../src/ui/pasch/logic';
import { PA } from '../../src/ui/pasch/table';
import { endFindings, rngF } from './helpers';
import { kennungen, kinoFunde, kinoOf, type Knopf, knoepfe, plaetze } from './tisch-cabo-hilfe';
import {
  abweichungen,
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
// Töne gibt es hier keine, der Versuch bei jedem Tipp kostet nur Zeit
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/sound')>()),
  unlockAudio: () => undefined,
  sfx: () => () => undefined,
}));

// Meldungen zählen hier nur mit ihrem Zeitpunkt, zeigen kann sie ohne DOM niemand
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/feedback')>()),
  emit: (cue: unknown, m: { text?: string }) => void (cue && post.push({ e: 'meldung', text: m.text })),
}));
vi.mock('../../src/ui/animations', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/animations')>()),
  confetti: () => undefined,
}));

/** Was nur das Gerät weiß: Block offen, Ansage-Modus */
type Modus = { open: boolean; call: boolean };
type Input = {
  t: 'antippen' | 'knopf' | 'ablegen' | 'geste';
  id?: string;
  von?: string;
  nach?: string;
  art?: string;
  a?: number;
  v?: number;
};

const PARTIEN = Number(process.env.WACHE ?? 300);
const ZU: Modus = { open: false, call: false };
const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];

let post: (string | J)[] = [];
let sent: Action[] = [];

function sit(st: State, pid: string): void {
  Object.assign(App, { me: pid, role: pid === 'h' ? 'host' : 'guest', zerHide: '', view: viewFor(st, pid) });
}

function setze(m: Modus): void {
  leer();
  App.busy = false;
  Object.assign(PA, m);
}

const letzte = (): J | undefined => {
  const x = post.filter((m) => typeof m === 'string').at(-1);
  return x ? (JSON.parse(x) as { szene: J }).szene : undefined;
};

const OUT = process.env.TISCH_OUT;
let gebaut = 0;

/** Szene zur Ansicht in App.view, so wie das Gerät gerade steht */
function bild(): J {
  TISCH_STATE.sig = '';
  post = [];
  flush();
  const s = letzte()!;
  if (OUT && gebaut++ % 500 === 0) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(
      join(OUT, `pasch-wache-${gebaut}.json`),
      JSON.stringify({ e: 'szene', szene: { ...s, seq: gebaut } }),
    );
  }
  return s;
}

/** Dieselbe Szene ohne fliegende Würfel, danach stehen ihre Tabellen in TISCH_STATE */
function scene(m: Modus): J {
  setze(m);
  return bild();
}

/** Alles, was die Szene gerade anbietet. Winkel und Schwung dürfen auch über den Rand gehen */
function inputs(s: J, rng: () => number): Input[] {
  const out: Input[] = [];
  for (const w of wuerfel(s)) {
    if (w.tap?.ok) out.push({ t: 'antippen', id: w.id });
    w.ziehen?.ziele.forEach((z) => out.push({ t: 'ablegen', von: w.id, nach: z.id }));
  }
  if (zone(s, 'schale')?.gesten?.includes('wurf'))
    out.push({ t: 'geste', art: 'wurf', id: 'schale', a: rng() * 400 - 200, v: rng() * 120 - 10 });
  for (const f of blockfelder(s, App.me)) if (f.tap?.ok) out.push({ t: 'antippen', id: f.id });
  const blatt = ((s.ergebnis as J | undefined)?.leiste as { knoepfe: Knopf[] } | undefined)?.knoepfe ?? [];
  for (const k of [...knoepfe(s), ...blatt]) if (k.ok) out.push({ t: 'knopf', id: k.id });
  return out;
}

/** Führt eine Eingabe aus. Entweder geht ein Zug hinaus oder der Modus ändert sich, sonst steht hier der Fund */
function run(x: Input): { a?: Action; m?: Modus; fund?: string } {
  const before = JSON.stringify([PA.open, PA.call]);
  sent = [];
  post = [];
  // Hier vergeht zwischen zwei Würfen keine Zeit, die Sperre gegen Doppeltipps hielte sie auf
  resetCup();
  command({ ...x });
  const err = post.find((m) => typeof m !== 'string') as J | undefined;
  if (err) return { fund: `Fehler ${String(err.code)}` };
  if (sent.length > 1) return { fund: 'schickt zwei Züge' };
  if (sent.length) return { a: sent[0] };
  return JSON.stringify([PA.open, PA.call]) === before
    ? { fund: 'tut nichts' }
    : { m: { open: PA.open, call: PA.call } };
}

/** Nimmt der Gastgeber den Zug an? Auf einer Kopie ohne Verlauf */
const probe = (st: State, pid: string, a: Action, rng: () => number): ActResult =>
  act({ ...structuredClone({ ...st, log: [] }), log: [] } as State, pid, a, rng);

beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', RUHIG);
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('innerHeight', 844);
  net.doAct.mockImplementation((a: Action) => void sent.push(a));
  start({
    post: (m) => void post.push(m as string | J),
    mine: () => undefined,
    v: 1,
    chat: () => [],
    emote: () => undefined,
  });
  command({ t: 'tisch', an: true, v: 1 });
  Object.assign(App, { me: 'h', role: 'host', view: viewFor(partie(0).st, 'h'), code: 'WACHE' });
  flush();
  await vi.waitFor(() => expect(post.length).toBeGreaterThan(0), 30_000);
}, 60_000);
afterAll(() => {
  vi.useRealTimers();
  command({ t: 'tisch', an: false });
  Object.assign(App, { me: '', role: null, view: null, code: '', busy: false });
  leer();
  vi.unstubAllGlobals();
});

function partie(g: number): { st: State; rng: () => number; n: number } {
  const rng = rngF(9100 + g);
  const n = 2 + (g % 7);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  const bit = (k: number): boolean => ((g >> k) & 1) === 1;
  const pa = {
    ...{ short: g % 5 === 4, call: bit(0), order: bit(1), force: bit(2), more: !bit(3), hundred: bit(4) },
    ...{ served: bit(5), save: bit(6), low: g % 11 > 6 },
  };
  act(st, 'h', { type: 'rules', rules: { seats: 8, pa } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], `P${i}`);
  if (n > 2) st.players[n - 1].bot = true;
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return { st, rng, n };
}

/**
 * Blöcke bis auf ein bis drei Felder füllen, damit viele Partien enden statt einander zu gleichen. `patt`: alle gleich,
 * nur ein Feld offen, dann gehen fast alle ins Stechen.
 */
function fuelle(st: State, rng: () => number, patt: boolean): void {
  const r = st.rules.pa!;
  const alle = [...(r.short ? PA_SHORT : PA_FIELDS)];
  const frei = patt ? 1 : 1 + Math.floor(rng() * 3);
  const letztes: PaField = r.short || r.order ? alle.at(-1)! : 'pasch';
  const zufall = (): Partial<Record<PaField, number>> => {
    const offen = patt ? [letztes] : r.order ? alle.slice(-frei) : [...alle].sort(() => rng() - 0.5).slice(0, frei);
    const wurf = (): number[] => Array.from({ length: 5 }, () => 1 + Math.floor(rng() * 6));
    const card = Object.fromEntries(
      alle.filter((f) => !offen.includes(f)).map((f) => [f, paScore(wurf(), f, {}, r)]),
    ) as Partial<Record<PaField, number>>;
    // Ein eingetragener Pasch macht jeden weiteren zum Joker
    if (card.pasch !== undefined && rng() < 0.7) card.pasch = r.served ? 55 : 50;
    return card;
  };
  const eine = zufall();
  for (const p of st.players) st.pa!.P[p.id] = patt ? { ...eine } : zufall();
  // Mit „Würfe aufsparen“ auch über die zehn Würfe hinaus, die die Tischsprache zählen kann
  if (r.save) st.pa!.sv = Object.fromEntries(st.players.map((p) => [p.id, Math.floor(rng() * 12)]));
  st.pa!.t = (alle.length - frei) * st.players.length;
  st.pa!.r = alle.length - frei + 1;
}

describe('Szene Pasch: Wer dran ist, hat immer einen Zug, und jeder angebotene Zug gilt', () => {
  it(`${PARTIEN} Partien mit 2 bis 8 Leuten und allen Hausregeln`, () => {
    const funde = new Map<string, string>();
    const note = (k: string, detail: string): void => void (funde.has(k) || funde.set(k, detail));
    const rollen: Record<string, number> = {};
    const zuege: Record<string, number> = {};
    const kinos: Record<string, number> = {};
    const zustaende = new Set<string>();
    let landungen = 0;
    let zeilen = 0;
    let rufe = 0;
    // Flug und Stechen laufen mit gestellter Uhr
    vi.useFakeTimers();
    let lagen = 0;
    let genau = 0;

    /** Alle Eingaben einer Lage, nach „Block“ und „Ansagen“ auch die dahinter */
    const alles = (st: State, pid: string, m: Modus, rng: () => number, lage: string, tief = 0): void => {
      const s = scene(m);
      const v = App.view!;
      for (const d of abweichungen(v, s)) note(`Web anders ${lage}: ${d}`, `${pid}, ${JSON.stringify(m)}`);
      for (const f of blockfelder(s, pid)) zustaende.add(f.zustand);
      const dran = st.phase === 'play' && st.players[st.turn]?.id === pid;
      if (dran && !st.pa!.s) {
        // Genau die Felder, die der Gastgeber annimmt, nicht mehr und nicht weniger
        const type = m.call && m.open && st.rules.pa!.call ? 'pacall' : 'pascore';
        for (const f of blockfelder(s, pid)) {
          const a = { type, f: f.id.replace('zone:pa-', '') } as Action;
          if (!!f.tap?.ok !== !probe(st, pid, a, rng))
            note(`${lage} ${type}: Feld falsch angeboten`, JSON.stringify(f));
        }
      }
      const { hits, drops, gesten } = TISCH_STATE;
      for (const x of inputs(s, rng)) {
        setze(m);
        Object.assign(TISCH_STATE, { hits, drops, gesten });
        const r = run(x);
        const wer = `${x.t} ${x.id ?? `${x.von} nach ${x.nach}`} ${lage}`;
        if (r.fund) note(`${wer}: ${r.fund}`, JSON.stringify({ pid, x, m, pa: st.pa }));
        if (r.a) {
          const no = probe(st, pid, r.a, rng);
          const halten = r.a.type === 'pahold' && (st.pa!.held[r.a.i] ? '-frei' : '-halten');
          const art = `${r.a.type}${halten || ''}${x.t === 'ablegen' || x.t === 'geste' ? `-${x.t}` : ''}`;
          zuege[art] = (zuege[art] ?? 0) + 1;
          // Der Zug trifft genau den Würfel oder das Feld, das angetippt oder gezogen wurde
          const ziel = 'f' in r.a ? `zone:pa-${r.a.f}` : r.a.type === 'pahold' ? `mid:pa${r.a.i}` : null;
          if (ziel && ziel !== (x.id ?? x.von)) note(`${wer}: trifft ${ziel}`, JSON.stringify(r.a));
          if (no) note(`${wer}: abgelehnt ${JSON.stringify(no)}`, JSON.stringify({ pid, a: r.a, pa: st.pa }));
        }
        if (r.m && tief < 2)
          alles(st, pid, r.m, rng, `${lage}${r.m.call ? '-ansage' : r.m.open ? '-offen' : ''}`, tief + 1);
      }
    };

    /** Zufällig tippen, bis ein Zug hinausgeht. Würfeln kommt öfter dran, sonst trägt fast jeder nach einem Wurf ein */
    const tippe = (st: State, pid: string, rng: () => number): Action | null => {
      let m = ZU;
      sit(st, pid);
      for (let i = 0; i < 40; i++) {
        const xs = inputs(scene(m), rng);
        if (!xs.length) return null;
        const wurf = xs.filter((x) => x.t === 'geste' || x.id === 'paroll');
        const aus = wurf.length && rng() < 0.55 ? wurf : xs;
        const r = run(aus[Math.floor(rng() * aus.length)]);
        if (r.a) return r.a;
        if (r.m) m = r.m;
      }
      return null;
    };

    for (let g = 0; g < PARTIEN; g++) {
      const { st, rng, n } = partie(g);
      const patt = g % 6 === 1;
      let voll = g % 25 !== 0;
      let guard = 0;
      while (st.phase !== 'over' && guard++ < 4000) {
        if (st.log.length > 60) st.log = st.log.slice(-30);
        const P = st.pa!;
        if (voll && !P.s) {
          fuelle(st, rng, patt);
          voll = false;
        }
        // Fünf gleiche fallen von allein kaum, ohne sie gäbe es keinen Joker und kein gesperrtes Feld
        if (P.roll > 0 && !P.s && g % 6 !== 1 && rng() < (st.rules.pa!.force ? 0.3 : 0.1))
          P.dice = P.dice.map(() => P.dice[0]);
        const pid = st.players[st.turn]?.id;
        expect(pid, `Partie ${g} wartet auf niemanden`).toBeTruthy();
        const other = rng() < 0.25 ? st.players[Math.floor(rng() * n)].id : pid;
        for (const id of new Set([pid, other])) {
          const dran = id === pid;
          sit(st, id);
          const s = scene(ZU);
          const rolle = `${P.s ? (P.s.k ?? 'stich') : `wurf${P.roll}`}${P.c ? '-angesagt' : ''}${dran ? '' : '-wartet'}`;
          rollen[rolle] = (rollen[rolle] ?? 0) + 1;
          lagen++;
          for (const f of falsch(st, s)) note(`Punkte ${rolle}: ${f}`, `Partie ${g}, ${id}`);
          const kann = inputs(s, rng).filter((x) => x.id !== 'pablock');
          if (dran && !kann.length) note(`ohne Eingabe ${rolle}`, JSON.stringify({ id, pa: P }));
          if (dran && !plaetze(s)[0].zustaende.includes('dran')) note(`nicht dran ${rolle}`, id);
          if (!dran && kann.length) note(`Zug für Wartende ${rolle}`, JSON.stringify(kann));
          if (rollen[rolle] > 25 && rng() >= 0.02) continue;
          genau++;
          alles(st, id, ZU, rng, rolle);
        }
        const a = g % 2 ? tippe(st, pid, rng) : botDecide(viewFor(st, pid), rng, 'normal');
        if (!a) note('kein Zug nach 40 Tipps', JSON.stringify({ pid, pa: P }));
        // Denselben Zug sieht jemand am Tisch als Übergang von Szene zu Szene
        const wer = rng() < 0.3 ? st.players[Math.floor(rng() * n)].id : '';
        if (wer) sit(st, wer);
        const prev = App.view!;
        const alt = wer ? kennungen(scene(ZU)) : new Set<string>();
        const r = act(st, pid, a ?? botDecide(viewFor(st, pid), rng, 'normal')!, rng);
        if (r) note(`Zug abgelehnt ${JSON.stringify(a)}`, JSON.stringify(r));
        if (r) break;
        // Der letzte Stechwurf kommt erst mit seiner Zeile, das prüft das Partieende unten
        if (wer) sit(st, wer);
        const v = App.view!;
        const wurf = a?.type === 'paroll';
        if (wer && !(wurf && v.phase === 'over')) {
          post = [];
          const fresh = wurf ? wurfKommt(prev) : [];
          if (post.length) note('Meldung vor dem Wurf', `Partie ${g}, ${JSON.stringify(post)}`);
          if (!wurf) leer();
          const s = bild();
          if (wurf) {
            for (const f of vorschnell(v, s)) note(`Wurf fliegt noch: ${f}`, `Partie ${g}, ${wer}`);
            post = [];
            const ms = (s.kino as { dauerMs: number } | undefined)?.dauerMs ?? 0;
            vi.advanceTimersByTime(ms - 1);
            if (post.length || !PA.land) note('Wurf landet vor dem Ende des Kinos', `Partie ${g}, ${wer}`);
            // Ein Bild Luft für die zweite Szene
            vi.advanceTimersByTime(20);
            if (PA.land) note('Wurf landet nie', `Partie ${g}, ${wer}`);
            const da = letzte();
            const meins = v.phase === 'play' && !v.pa!.s && v.pa!.roll > 0 && st.players[st.turn].id === wer;
            if (
              meins &&
              !blockfelder(da ?? { mitte: {}, plaetze: [] }, wer).some((f) => f.moeglich !== undefined && f.tap?.ok)
            )
              note('nach der Landung fehlen die Punkte', `Partie ${g}, ${wer}`);
            if (da?.kino) note('zweite Szene mit Kino', `Partie ${g}, ${wer}`);
            if (da) landungen++;
            // Beim Anwürfeln und Stechen sagt jeder Wurf seine Summe an
            const ruf = post.filter((m) => typeof m !== 'string').length;
            if (fresh.some((e) => e.k === 'paroll' && (e.s || e.o)) && !ruf) note('Wurf ohne Meldung', `Partie ${g}`);
            rufe += ruf;
            vi.clearAllTimers();
          }
          for (const k of kinoOf(s)) kinos[k.art] = (kinos[k.art] ?? 0) + 1;
          if (wurf && !kinoOf(s).length) note('Wurf ohne Kino', `Partie ${g}`);
          for (const f of kinoFunde(s, alt))
            note(`Kino nach ${a?.type}: ${f}`, `Partie ${g}, ${JSON.stringify(s.kino)}`);
        }
      }
      if (st.phase !== 'over') {
        note(`nicht zu Ende gespielt, ${guard} Schritte`, `Partie ${g}`);
        continue;
      }
      const ende = paStich(st.log).length ? 'over-stich' : 'over';
      const stich = paStich(st.log).at(-1);
      const alle = st.players.map((p) => p.id);
      const n2 = stich ? Object.keys(stich.d).length : 0;
      for (const p of st.players) {
        sit(st, p.id);
        App.zerHide = st.winner!;
        // Neuer Tisch je Person, jede sieht das Stechen von vorn
        App.code = `W${g}${p.id}`;
        const sieh = (da: number, summen = da): J => {
          const x = scene(ZU);
          for (const f of [...verraten(x, n2, da, summen), ...endFindings(x, st.winner, true, alle)])
            note(`vor der Enthüllung ${f}`, `Partie ${g}, ${p.id}, ${da}`);
          return x;
        };
        let alt = kennungen(sieh(0));
        const ab = n2 ? stichTimes(n2, PA_STICH_MS) : [];
        const t0 = Date.now();
        ab.forEach((t, i) => {
          vi.setSystemTime(t0 + t - 1);
          if (kinoOf(sieh(i)).length) note('Kino vor dem letzten Stechwurf', `Partie ${g}`);
          vi.setSystemTime(t0 + t);
          const letzter = i === n2 - 1;
          const x = sieh(i + 1, letzter ? i : i + 1);
          zeilen++;
          const k = kinoOf(x);
          if (k.map((y) => y.art).join() !== (letzter ? 'wuerfeln' : ''))
            note('Stechwurf ohne Kino', `Partie ${g}, ${i}`);
          for (const f of kinoFunde(x, alt)) note(`Kino im Stechen: ${f}`, `Partie ${g}, ${JSON.stringify(x.kino)}`);
          alt = kennungen(x);
          if (!letzter) return;
          kinos.wuerfeln = (kinos.wuerfeln ?? 0) + 1;
          const ms = (x.kino as { dauerMs: number } | undefined)?.dauerMs ?? 0;
          vi.setSystemTime(t0 + t + ms - 1);
          sieh(i + 1, i);
          vi.setSystemTime(t0 + t + ms);
          if (kinoOf(sieh(i + 1)).length) note('letzter Stechwurf fliegt zweimal', `Partie ${g}`);
        });
        App.zerHide = '';
        const s = scene(ZU);
        for (const f of endFindings(s, st.winner, false)) note(`nach der Enthüllung ${f}`, `Partie ${g}, ${p.id}`);
        lagen++;
        rollen[ende] = (rollen[ende] ?? 0) + 1;
        for (const f of [...falsch(st, s), ...abweichungen(App.view!, s)])
          note(`${ende}: ${f}`, `Partie ${g}, ${p.id}`);
        if ((s.ergebnis as J | undefined)?.schluessel !== st.winner) note(`${ende} ohne Blatt`, `Partie ${g}`);
        if (!inputs(s, rng).some((x) => x.id === 'ready' || x.id === 'rematch')) note(`${ende} ohne Weiter`, p.id);
      }
    }
    if (process.env.WACHE_LOG || funde.size)
      console.log(
        'tisch-pasch-wache',
        JSON.stringify({ lagen, genau, rollen, zuege, kinos, landungen, zeilen, rufe, funde: funde.size }),
      );
    for (const [k, d] of [...funde].slice(0, 12)) console.log(`FUND ${k}\n  ${d.slice(0, 700)}`);
    expect([...funde.keys()]).toEqual([]);
    // Der Wächter zählt nur, wenn jede Lage und jede Art von Zug wirklich vorkam
    expect(Object.keys(rollen)).toEqual(
      expect.arrayContaining([
        ...['open', 'open-wartet', 'stich', 'stich-wartet', 'over', 'over-stich'],
        ...Array.from({ length: PA_ROLLS + 1 }, (_, i) => [`wurf${i}`, `wurf${i}-wartet`]).flat(),
        ...['wurf1-angesagt', 'wurf2-angesagt', 'wurf3-angesagt', 'wurf1-angesagt-wartet', 'wurf11', 'wurf11-wartet'],
      ]),
    );
    expect(Object.keys(zuege).sort()).toEqual([
      ...['pacall', 'pahold-frei', 'pahold-frei-ablegen', 'pahold-halten', 'pahold-halten-ablegen'],
      ...['paroll', 'paroll-geste', 'pascore'],
    ]);
    expect([...zustaende].sort()).toEqual(['eingetragen', 'frei', 'gesperrt', 'gestrichen', 'kann']);
    expect(landungen).toBeGreaterThan(0);
    expect(zeilen).toBeGreaterThan(0);
    expect(rufe).toBeGreaterThan(0);
  });
});
