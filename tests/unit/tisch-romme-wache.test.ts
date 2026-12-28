/*
 * Wächter für den Rommé-Tisch der App: ganze Partien mit 2 bis 6 Leuten und wechselnden Regeln. Jede Eingabe der Szene
 * (src/native/tisch/romme.ts) führt zu genau einem Zug, den der Gastgeber annimmt, und jeder Zug der KI geht über die
 * Szene. Keine Szene nennt Karten, die man nicht sehen darf, und bis zur Enthüllung sieht sie gleich aus, egal wer der
 * Packesel ist. Mit TISCH_OUT=<ordner> legt er Szenen für den Prüfer ab.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { botRomme } from '../../src/bots/romme';
import { isJoker } from '../../src/game/romme';
import type { RoAction, RoRules } from '../../src/game/romme-typen';
import type { Card, LogEntry, State, View } from '../../src/game/types';
import type { TischCmd } from '../../src/native/bridge';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE, verlauf } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import { LS } from '../../src/ui/storage';
import { hideShithead } from '../../src/ui/ceremony';
import '../../src/ui/romme/index';
import { handOf, RO, roReset } from '../../src/ui/romme/logic';
import { roSays } from '../../src/ui/romme/say';
import { roDropOf, roDropsFor } from '../../src/game/drop/romme';
import { addPlayer } from '../../src/game/state';
import { dropCandidates, rngF } from './helpers';
import { act, dran, lage, ro, sicht, tisch, zieh } from './romme-tisch';
import { kennungen, kinoFunde, knoepfe, plaetze, texte } from './tisch-cabo-hilfe';
import { RUHIG } from './tisch-pasch-hilfe';

const net = vi.hoisted(() => ({ doAct: vi.fn(), emit: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/sound')>()),
  unlockAudio: () => undefined,
  sfx: () => () => undefined,
}));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/feedback')>()),
  emit: net.emit,
}));

const PARTIEN = Number(process.env.WACHE ?? 24);
const OUT = process.env.TISCH_OUT;
type Ziel = { id: string; text: string };
type Teil = J & { id: string; bild: string; sag: string; tap?: { ok: boolean }; ziehen?: { ziele: Ziel[] } };
type Figur = J & { id: string; platz: string; teile: Teil[]; tap?: { ok: boolean }; zurueck?: string };
type RoZone = J & { id: string; teile?: Teil[]; figuren?: Figur[]; tap?: { ok: boolean } };

let post: (string | J)[] = [];
let sent: RoAction[] = [];
let gebaut = 0;

function bild(name = ''): J {
  TISCH_STATE.sig = '';
  post = [];
  App.busy = false;
  flush();
  const x = post.filter((m) => typeof m === 'string').at(-1) as string;
  expect(x, `keine Szene ${name}`).toBeTruthy();
  const s = (JSON.parse(x) as { szene: J }).szene;
  if (OUT && (name || gebaut++ % 40 === 0)) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `romme-${name || gebaut}.json`), JSON.stringify({ e: 'szene', szene: s }));
  }
  return s;
}
const zone = (s: J, id: string): RoZone => ((s.mitte as J).zonen as RoZone[]).find((z) => z.id === id)!;
const figuren = (s: J): Figur[] => zone(s, 'figuren').figuren!;
const hand = (s: J, id: string): RoZone =>
  plaetze(s)
    .find((p) => p.id === id)!
    .zonen.find((z) => z.id === `${id}:hand`) as unknown as RoZone;
const zeige = (v: View, ich: string): void =>
  void Object.assign(App, { me: ich, role: ich === 'h' ? 'host' : 'guest', view: v, zerHide: '' });

type Input = { t: string; [k: string]: unknown };
/** Alles, was die Szene gerade als Zug anbietet. Karten wählen und Ordnen sind keine */
function inputs(s: J): Input[] {
  const out: Input[] = [];
  const zug = (x: { id: string; tap?: { ok: boolean } }): void =>
    void (x.tap?.ok && !x.id.startsWith('hand:') && out.push({ t: 'antippen', id: x.id }));
  const zieht = (t: Teil): void => t.ziehen?.ziele.forEach((z) => out.push({ t: 'ablegen', von: t.id, nach: z.id }));
  for (const z of (s.mitte as J).zonen as RoZone[]) {
    zug(z);
    for (const f of z.figuren ?? []) [f, ...f.teile].forEach(zug);
    for (const t of [...(z.teile ?? []), ...(z.figuren ?? []).flatMap((f) => f.teile)]) zieht(t);
  }
  hand(s, App.me).teile!.forEach(zieht);
  for (const k of knoepfe(s)) if (k.ok && k.id !== 'rosort') out.push({ t: 'knopf', id: k.id });
  return out;
}
/** Eingabe schicken, ohne die Tabelle der Szene zu verlieren */
function gib(x: Input): RoAction[] {
  const { hits, drops, gesten } = TISCH_STATE;
  sent = [];
  App.busy = false;
  command({ ...x } as TischCmd);
  Object.assign(TISCH_STATE, { hits, drops, gesten });
  return sent;
}

/** Karten, die `ich` gerade nicht sehen darf */
function geheim(st: State, ich: string): Set<Card> {
  const S = ro(st);
  const fremd = st.phase === 'play' ? Object.entries(S.P).flatMap(([id, h]) => (id === ich ? [] : h)) : [];
  return new Set([...S.deck, ...fremd, ...S.pile.slice(0, -sicht(st, ich).ro!.pile.length)]);
}

/** Zug der KI über die Szene: Karten antippen, dann Knopf, Figur oder Stapel */
function spiele(a: RoAction): Input[] {
  const waehle = (cards: Card[]): void => cards.forEach((c) => void gib({ t: 'antippen', id: `hand:${c}` }));
  switch (a.type) {
    case 'rodraw':
      return [{ t: 'antippen', id: a.from }];
    case 'rolay':
      waehle(a.cards);
      return [{ t: 'knopf', id: 'rolay' }];
    case 'rodrop':
      if (handOf(App.view!).length > 1) waehle([a.card]);
      return [{ t: 'knopf', id: 'rodrop' }];
    case 'roadd':
      waehle(a.cards);
      return [{ t: 'antippen', id: `fig:${a.f}` }];
    case 'roswap': {
      const f = App.view!.ro!.figs.find((x) => x.id === a.f)!;
      return f.c.filter(isJoker).map((j) => ({ t: 'ablegen', von: `hand:${a.card}`, nach: `fig:${j}` }));
    }
    case 'roknock':
      return [{ t: 'knopf', id: 'roknock' }];
    default:
      throw new Error(a.type);
  }
}

beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', RUHIG);
  vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
  // Rommé bietet noch keine Version an (`since`), wie im Dev-Menü „Spiele im Bau zeigen“
  const echt = LS.get.bind(LS);
  vi.spyOn(LS, 'get').mockImplementation(((k: string, d: unknown) =>
    k === 'allgames' ? true : echt(k, d as never)) as never);
  net.doAct.mockImplementation((a: RoAction) => void sent.push(a));
  start({
    post: (m) => void post.push(m as string | J),
    mine: () => undefined,
    v: 1,
    chat: () => [],
    emote: () => undefined,
  });
  command({ t: 'tisch', an: true, v: 1 });
  App.code = 'WACHE';
  zeige(sicht(tisch(2), 'h'), 'h');
  flush();
  await vi.waitFor(() => expect(post.length).toBeGreaterThan(0), 30_000);
}, 60_000);
beforeEach(() => {
  roReset();
  net.emit.mockClear();
});
afterAll(() => {
  command({ t: 'tisch', an: false });
  Object.assign(App, { me: '', role: null, view: null, code: '', busy: false, zerHide: '' });
  roReset();
  vi.unstubAllGlobals();
});

describe('Rommé am nativen Tisch', () => {
  it('die gerade genommene Karte zurück auf die Ablage geworfen: Der Tisch sagt, warum nicht', () => {
    const st = lage({ h: 'H4 S9 C2', p1: 'D3 D8', pile: 'HK' });
    expect(act(st, 'h', { type: 'rodraw', from: 'pile' })).toBeNull();
    zeige(sicht(st, 'h'), 'h');
    flush();
    expect([...TISCH_STATE.drops.keys()].filter((k) => k.startsWith('hand:HK'))).toEqual([]);
    post.length = 0;
    expect(gib({ t: 'ablegen', von: 'hand:HK', nach: 'pile' })).toEqual([]);
    expect(post.filter((m) => typeof m !== 'string' && m.e === 'error')).toMatchObject([
      { op: 'tisch', code: 'ro.sameCard', text: 'Die hast du gerade erst genommen. Leg eine andere ab.' },
    ]);
  });

  it(`${PARTIEN} Partien: Jede Eingabe gilt, jeder Zug geht, keine Szene nennt Geheimes`, () => {
    const funde = new Map<string, string>();
    const note = (k: string, d: unknown): void => void (funde.has(k) || funde.set(k, JSON.stringify(d).slice(0, 500)));
    const zahl: Record<string, number> = {};
    const zaehle = (k: string): void => void (zahl[k] = (zahl[k] ?? 0) + 1);

    const allgemein = (st: State, s: J, ich: string, alt?: Set<string>): void => {
      const ids: string[] = [];
      const sammle = (x: unknown): void => {
        if (Array.isArray(x)) return x.forEach(sammle);
        if (!x || typeof x !== 'object') return;
        for (const [k, y] of Object.entries(x))
          if (k === 'id' && typeof y === 'string') ids.push(y);
          else if (!['kino', 'chat', 'ziehen'].includes(k)) sammle(y);
      };
      sammle(s);
      if (new Set(ids).size < ids.length)
        note(
          'Kennung doppelt',
          ids.filter((x, i) => ids.indexOf(x) !== i),
        );
      const zu = geheim(st, ich);
      for (const id of ids)
        if (zu.has(id.replace(/^(?:hand|fig|pile|[a-z0-9]+:hand):/, ''))) note('nennt Geheimes', id);
      for (const t of texte(s)) if (/undefined|NaN|null|<|&[a-z]+;/.test(t)) note(`Text ${t}`, '');
      // Das Bild verbietet nur Spicker (kurz angesehene Karten), hier lag die Karte offen auf der Ablage
      if (alt) for (const f of kinoFunde(s, alt)) if (f !== 'bewegen nennt ein Bild') note(f, s.kino);
      if (s.kino) zaehle('kino');
      for (const f of figuren(s))
        if (f.platz !== ro(st).figs.find((x) => `fig:${x.id}` === f.id)?.by) note('Figur ohne ihre Person', f);
      if (
        figuren(s)
          .map((f) => f.id)
          .join() !==
        ro(st)
          .figs.map((x) => `fig:${x.id}`)
          .join()
      )
        note('Reihenfolge', '');
      if (st.phase === 'play') {
        const bar = knoepfe(s);
        if (
          bar
            .slice(0, 4)
            .map((k) => k.id)
            .join() !== 'rosort,roback,rolay,rodrop'
        )
          note('Knöpfe', bar);
        for (const k of bar) if (!k.ok && !k.grund) note(`${k.id} ohne Grund`, k);
        if (bar[4] && (bar[4].id !== 'roknock' || !bar[4].ausserReihe)) note('fünfter Knopf', bar[4]);
      }
    };

    for (let g = 0; g < PARTIEN; g++) {
      const n = 2 + (g % 5);
      const bit = (k: number): boolean => ((g >> k) & 1) === 1;
      const R: Partial<RoRules> = {
        klopfen: bit(0),
        late: bit(1),
        pure: bit(2),
        around: bit(3),
        rounds: g % 4 ? 1 : 3,
      };
      const st = tisch(n, R, 700 + g);
      const rng = rngF(g + 50);
      const ids = st.players.map((p) => p.id);
      const ich = ids[g % n];
      let prev: { v: View; kenn: Set<string>; n: number } | null = null;
      for (let i = 0; st.phase !== 'over' && i < 4000; i++) {
        if (st.log.length > 60) st.log = st.log.slice(-30);
        if (st.phase === 'end') {
          for (const p of st.players) act(st, p.id, { type: 'ready' } as unknown as RoAction, rng);
          prev = null;
          continue;
        }
        // Zuerst wer klopfen will, dann wer dran ist
        const klopf = (R.klopfen ? ids : [])
          .filter((id) => id !== dran(st))
          .map((id) => ({ pid: id, a: botRomme(sicht(st, id), rng, 'normal') as RoAction | null }))
          .find((x) => x.a);
        const { pid, a } = klopf ?? {
          pid: dran(st),
          a: botRomme(sicht(st, dran(st)), rng, 'normal') as RoAction | null,
        };
        if (!a) {
          note('KI ohne Zug', pid);
          break;
        }
        roReset();
        zeige(structuredClone(sicht(st, pid)), pid);
        let s = bild();
        allgemein(st, s, pid);
        const probe = (): void => {
          for (const x of inputs(s)) {
            const out = gib(x);
            if (out.length !== 1) {
              note(`${x.t} ${String(x.id ?? x.nach).replace(/\d+/g, '#')} schickt ${out.length}`, {
                x,
                post: post.at(-1),
              });
              continue;
            }
            const no = act(structuredClone({ ...st, log: [] }), pid, out[0], rng);
            if (no) note(`${out[0].type} abgelehnt`, { no, a: out[0], x });
            zaehle(out[0].type);
          }
        };
        if (i % 3 === 0) probe();
        // Den Zug der KI über die Szene spielen, mit den Karten, die sie wählt
        const [x] = spiele(a);
        s = bild();
        if (i % 3 === 0) probe();
        if (i % 5 === 0)
          for (const c of handOf(App.view!)) {
            const src = { g: 'romme', from: 'hand', cards: RO.sel.includes(c) ? [...RO.sel] : [c] } as const;
            const ziele = JSON.stringify(
              roDropsFor(App.view!, pid, src)
                .map((d) => JSON.stringify(d))
                .sort(),
            );
            const geht = JSON.stringify(
              dropCandidates(App.view!)
                .filter((d) => roDropOf(App.view!, pid, src, d).ok)
                .map((d) => JSON.stringify(d))
                .sort(),
            );
            // dropCandidates kennt nur die Figuren bis 9
            if (ro(st).fid < 10 && ziele !== geht) note('Ziele und dropOf sind uneins', { src, ziele, geht });
          }
        let out = gib(x);
        // Ein Satz kann zwei Joker haben, der Tausch trifft den ersten, der passt
        if (!out.length && a.type === 'roswap') out = spiele(a).flatMap((y) => gib(y));
        const da = out[0] as (RoAction & { cards?: Card[]; card?: Card }) | undefined;
        const will = a as RoAction & { cards?: Card[]; card?: Card };
        if (
          da?.type !== a.type ||
          [...(da.cards ?? [da.card])].sort().join() !== [...(will.cards ?? [will.card])].sort().join()
        )
          note(`KI-Zug ${a.type} geht nicht über die Szene`, { a, x, out, post: post.at(-1) });
        const vor = st.log.at(-1)?.n ?? 0;
        const no = act(st, pid, a, rng);
        if (no) {
          note('KI abgelehnt', { no, a });
          break;
        }
        // Und jemand sieht zu
        roReset();
        const v = structuredClone(sicht(st, ich));
        const fresh = st.log.filter((e) => e.n > vor);
        zeige(v, ich);
        if (v.phase === 'over') hideShithead(v, fresh);
        if (prev) Object.assign(TISCH_STATE, { prev: prev.v, logN: prev.n });
        const z = bild();
        allgemein(st, z, ich, prev?.kenn);
        prev = { v, kenn: kennungen(z), n: v.log.at(-1)?.n ?? 0 };
      }
      if (st.phase !== 'over') {
        note(`Partie ${g} endet nicht`, { phase: st.phase, dran: dran(st), knock: ro(st).knock });
        continue;
      }
      App.zerHide = '';
      const s = bild(g === 0 ? 'ende' : '');
      const blatt = s.ergebnis as { zeilen: J[]; symbol: string } | undefined;
      if (blatt?.zeilen.length !== n) note('Blatt unvollständig', blatt);
      if (texte(s).some((t) => t.includes('Gleich steht fest'))) note('nach der Enthüllung noch verborgen', s.status);
    }
    expect([...funde].map(([k, d]) => `${k} | ${d}`)).toEqual([]);
    for (const k of ['rodraw', 'rolay', 'roadd', 'roswap', 'roback', 'rodrop', 'roknock', 'kino'])
      expect(zahl[k] ?? 0, k).toBeGreaterThan(0);
  }, 240_000);

  it('Bis zur Enthüllung sieht der Tisch gleich aus, egal wer der Packesel ist und wer gewinnt', () => {
    let ende = 0;
    for (let g = 0; g < 12; g++) {
      const n = 3 + (g % 4);
      const st = tisch(n, { rounds: g % 2 ? 1 : 3 }, 900 + g);
      const rng = rngF(g);
      let vor = 0;
      let prev = structuredClone(st);
      while (st.phase !== 'over') {
        if (st.phase === 'end') {
          for (const p of st.players) act(st, p.id, { type: 'ready' } as unknown as RoAction, rng);
          continue;
        }
        if (st.log.length > 60) st.log = st.log.slice(-30);
        vor = st.log.at(-1)!.n;
        prev = structuredClone(st);
        expect(act(st, dran(st), botRomme(sicht(st, dran(st)), rng, 'normal') as RoAction, rng)).toBeNull();
      }
      if (!st.log.some((e) => e.k === 'roend' && e.p && e.w)) continue;
      ende++;
      const ids = st.players.map((p) => p.id);
      const next = (id: string): string => ids[(ids.indexOf(id) + 1) % n];
      const rot = <T>(m: Record<string, T>): Record<string, T> =>
        Object.fromEntries(ids.map((id) => [id, m[next(id)]]));
      const wer = (id: string): string => ids[(ids.indexOf(id) + n - 1) % n];
      /** Dieselbe Partie, nur dass alle das Ergebnis der nächsten Person haben */
      const anders = (v: View): View => {
        const w = structuredClone(v);
        w.ro!.sum = rot(w.ro!.sum);
        w.ro!.res!.pts = rot(w.ro!.res!.pts);
        if (w.ro!.bollen) w.ro!.bollen = rot(w.ro!.bollen);
        const platz = Object.fromEntries(v.players.map((p) => [p.id, p.place]));
        const alt = Object.fromEntries(prev.players.map((p) => [p.id, p.stats?.romme?.lost ?? 0]));
        const lose = wer((v.log.find((e) => e.k === 'roend') as LogEntry & { p: string }).p);
        for (const p of w.players) {
          p.place = platz[next(p.id)];
          p.stats = { ...p.stats, romme: { ...p.stats!.romme!, lost: alt[p.id] + (p.id === lose ? 1 : 0) } };
        }
        if (w.winner) w.winner = wer(w.winner);
        w.reigns = { romme: { game: 'romme', win: w.winner ?? undefined, lose } } as View['reigns'];
        w.log = w.log.map((e) =>
          e.k === 'roend'
            ? ({ ...e, p: lose, ...(e.w ? { w: wer(e.w) } : {}) } as LogEntry)
            : e.k === 'roscore' && e.n > vor
              ? { ...e, pts: rot(e.pts), sum: rot(e.sum) }
              : e,
        );
        return w;
      };
      for (const ich of ids) {
        const szene = (v: View): [J, unknown, unknown] => {
          const fresh = v.log.filter((e) => e.n > vor);
          roReset();
          zeige(structuredClone(sicht(prev, ich)), ich);
          hideShithead(v, fresh);
          App.view = v;
          expect(App.zerHide).toBeTruthy();
          net.emit.mockClear();
          for (const e of fresh) roSays({ v, prev: sicht(prev, ich), fresh, me: ich } as never, e);
          const s = bild(ich === 'h' && !g ? 'verborgen' : '');
          // Meldungen dürfen sagen, wer ausgemacht hat, das liegt offen auf dem Tisch
          return [{ ...s, seq: 0 }, verlauf(), net.emit.mock.calls];
        };
        const v = structuredClone(sicht(st, ich));
        const [s, zeilen, sagt] = szene(v);
        expect(szene(anders(v))).toEqual([s, zeilen, sagt]);
        expect(s.ergebnis).toBeUndefined();
        for (const p of plaetze(s)) {
          expect(p.zeichen, `${p.id} trägt schon ein Zeichen`).toBeUndefined();
          if (p.id !== ich) expect((hand(s, p.id).teile ?? []).length, 'fremde Karten offen').toBe(0);
        }
        // Gegenprobe: Danach ist es zu sehen, und zwar verschieden
        const offen = (w: View): J => {
          zeige(w, ich);
          return { ...bild(), seq: 0 };
        };
        expect(offen(v)).not.toEqual(offen(anders(v)));
      }
    }
    expect(ende).toBeGreaterThan(5);
  }, 120_000);

  it('Hand: Neues kommt ans Ende, Zurückgenommenes an seinen Platz, der Knopf nennt die andere Ordnung', () => {
    const st = lage({ h: 'H5 C9 H4 S9 H6 D9 X1 CK' });
    zeige(sicht(st, 'h'), 'h');
    const karten = (): string[] => hand(bild(), 'h').teile!.map((t) => t.id.slice(5));
    expect(karten()).toEqual(['C9', 'CK', 'S9', 'H4', 'H5', 'H6', 'D9', 'X1']);
    zieh(st, 'H2');
    App.view = sicht(st, 'h');
    const mit = karten();
    expect(mit.at(-1)).toBe('H2');
    expect(act(st, 'h', { type: 'rolay', cards: ['H4', 'H5', 'H6'] })).toBeNull();
    App.view = sicht(st, 'h');
    expect(karten()).toEqual(mit.filter((c) => !['H4', 'H5', 'H6'].includes(c)));
    expect(act(st, 'h', { type: 'roback' })).toBeNull();
    App.view = sicht(st, 'h');
    expect(karten()).toEqual(mit);
    expect(knoepfe(bild())[0]).toMatchObject({ text: 'Nach Sätzen', ok: true });
    gib({ t: 'knopf', id: 'rosort' });
    expect(sent).toEqual([]);
    expect(karten().slice(-5)).toEqual(['C9', 'S9', 'D9', 'CK', 'X1']);
    expect(knoepfe(bild())[0].text).toBe('Nach Reihen');
  });

  it('Wer nicht mitspielt, sieht den Tisch ohne Hand und Knöpfe, für Abwesende spielt der Gastgeber', () => {
    const st = lage({ h: 'H5 C9', p1: 'S2 S3', p2: 'S4 S5' });
    // Mitten in der Partie setzt sich niemand dazu, die Szene muss einen Platz ohne Karten trotzdem aushalten
    st.phase = 'lobby';
    expect(addPlayer(st, 'z', 'Zoe')).toBeNull();
    st.phase = 'play';
    zeige(sicht(st, 'z'), 'z');
    let s = bild('zuschauen');
    expect(plaetze(s)[0]).toMatchObject({ id: 'z', zustaende: ['zuschauer'], zonen: [] });
    expect(plaetze(s)[0].hinweis).toBe('Du spielst diese Partie nicht mit.');
    expect(knoepfe(s)).toEqual([]);
    expect(zone(s, 'deck').tap ?? zone(s, 'pile').tap).toBeUndefined();
    st.turn = 1;
    st.players[1].online = false;
    zeige(sicht(st, 'h'), 'h');
    s = bild('offline');
    expect(knoepfe(s).at(-1)).toMatchObject({ id: 'skip', text: 'Für P1 spielen', ausserReihe: true });
  });

  /** Muster für die App (docs/tischsprache/beispiele), mit TISCH_OUT stehen sie als romme-muster-*.json da */
  it('Muster: leer, erstes Auslegen, Anlegen mit Joker, sechs Leute, Klopfen, Ende', () => {
    const muster = (name: string, st: State, ich = 'h', alt?: View): J => {
      zeige(structuredClone(sicht(st, ich)), ich);
      if (alt) Object.assign(TISCH_STATE, { prev: alt, logN: alt.log.at(-1)?.n ?? 0 });
      return bild(`muster-${name}`);
    };
    const HAND = 'C4 C10 S6 S9 H4 H5 H6 HK D3 D9 CK SK DK';
    const zwei = { p1: 'C2 C3 C5 S2 S3 D7 D8', p2: 'S4 S8 D4 HB' };
    const leer = lage({ h: HAND, ...zwei });
    zieh(leer, 'X2');
    expect(figuren(muster('leer', leer))).toEqual([]);
    expect(act(leer, 'h', { type: 'rolay', cards: ['H4', 'H5', 'H6'] })).toBeNull();
    expect(zone(muster('erstes-auslegen', leer), 'figuren').wert).toMatchObject({ zahl: 15, max: 30 });

    const figs = [
      { by: 'p1', k: 'run' as const, c: ['S5', 'X1', 'S7'], at: 5 },
      { by: 'p2', k: 'set' as const, c: ['S9:2', 'H9', 'X3'] },
    ];
    const an = lage({ h: HAND, ...zwei, figs, open: ['h', 'p1', 'p2'] });
    zieh(an, 'X2');
    expect(act(an, 'h', { type: 'rolay', cards: ['CK', 'SK', 'DK'] })).toBeNull();
    zeige(sicht(an, 'h'), 'h');
    bild();
    gib({ t: 'antippen', id: 'hand:S6' });
    const s = bild('muster-anlegen');
    expect(gib({ t: 'antippen', id: 'fig:X1' })).toEqual([{ type: 'roswap', f: 1, card: 'S6' }]);
    expect(figuren(s).map((f) => f.platz)).toEqual(['p1', 'p2', 'h']);
    // Im Satz die erste Farbe, die noch fehlt
    expect(figuren(s)[1].teile.at(-1)).toMatchObject({ id: 'fig:X3', fuer: 'C9', sag: 'Joker als Kreuz 9' });

    roReset();
    const klopf = lage({ h: HAND, ...zwei, figs, open: ['h', 'p1', 'p2'] }, { klopfen: true });
    klopf.turn = 1;
    expect(knoepfe(muster('klopfen', klopf)).at(-1)).toMatchObject({ id: 'roknock', ausserReihe: true });
    expect(act(klopf, 'h', { type: 'roknock', card: 'D2' })).toBeNull();
    const alt = structuredClone(sicht(klopf, 'h'));
    expect(act(klopf, 'p1', { type: 'rodraw', from: 'deck' })).toBeNull();
    expect(muster('klopfen-bekommt', klopf, 'h', alt).kino).toBeTruthy();

    // Sechs Leute mit vielen Figuren, danach dieselbe Partie bis zum Ende
    roReset();
    const st = tisch(6, { rounds: 1 }, 4);
    const rng = rngF(4);
    let voll = 0;
    let dabei = st;
    while (st.phase === 'play') {
      if (st.log.length > 60) st.log = st.log.slice(-30);
      if (ro(st).drew && dran(st) === 'h' && ro(st).figs.length > voll) {
        voll = ro(st).figs.length;
        dabei = structuredClone(st);
      }
      expect(act(st, dran(st), botRomme(sicht(st, dran(st)), rng, 'normal') as RoAction, rng)).toBeNull();
    }
    expect(figuren(muster('sechs', dabei)).length).toBeGreaterThan(8);
    expect(muster('ende', st).ergebnis).toBeTruthy();
  });

  it('Muster: Eselsbollen in der dritten Runde und am Ende einer Runde', () => {
    const runde = lage({ h: 'S9', p1: 'HK HD', p2: 'C5', open: ['h'] }, { rounds: 5 });
    Object.assign(ro(runde), { r: 3, sum: { h: 12, p1: 64, p2: 31 }, bollen: { h: 1, p1: 1 } });
    runde.players[1].stats = { romme: { lost: 2 } } as never;
    const zeig = (name: string): J => {
      zeige(structuredClone(sicht(runde, 'h')), 'h');
      return bild(`muster-${name}`);
    };
    const marken = (s: J): unknown[] =>
      plaetze(s).map((p) =>
        (p as unknown as { marken?: { symbol: string; zahl: number }[] }).marken?.map((m) => [m.symbol, m.zahl]),
      );
    zieh(runde, 'D3');
    expect(marken(zeig('bollen'))).toEqual([
      [['bollen', 1]],
      [
        ['bollen', 1],
        ['esel', 2],
      ],
      undefined,
    ]);
    ro(runde).P.h = ['S9'];
    expect(act(runde, 'h', { type: 'rodrop', card: 'S9' })).toBeNull();
    const s = zeig('rundenende');
    expect(marken(s)).toEqual([
      [['bollen', 1]],
      [
        ['bollen', 2],
        ['esel', 2],
      ],
      undefined,
    ]);
    expect(s.ergebnis).toMatchObject({ weiter: 'runde' });
  });

  it('Doppelt auf die Ablage getippt nimmt nur, die vorher gewählte Karte bleibt auf der Hand', () => {
    const st = lage({ h: 'H5 C9 D4', pile: 'D2' });
    zeige(sicht(st, 'h'), 'h');
    bild();
    gib({ t: 'antippen', id: 'hand:H5' });
    bild();
    expect(gib({ t: 'antippen', id: 'pile' })).toEqual([{ type: 'rodraw', from: 'pile' }]);
    expect(act(st, 'h', { type: 'rodraw', from: 'pile' })).toBeNull();
    App.view = sicht(st, 'h');
    bild();
    expect(gib({ t: 'antippen', id: 'pile' })).toEqual([]);
  });

  it('Tipp auf eine Figur legt mit Auswahl an und nimmt ohne zurück, ein Joker bekommt genau seine Karte', () => {
    const st = lage({
      h: 'S9 S6 HD HK HA C5',
      figs: [{ by: 'p1', k: 'run', c: ['S5', 'X1', 'S7', 'S8'], at: 5 }],
      open: ['h', 'p1'],
    });
    zieh(st, 'D3');
    zeige(sicht(st, 'h'), 'h');
    let s = bild();
    expect(figuren(s)[0].tap, 'ohne Auswahl nichts zu tippen').toBeUndefined();
    const ziele = hand(s, 'h').teile!.find((t) => t.id === 'hand:S6')!.ziehen!.ziele;
    expect(ziele).toContainEqual({ id: 'fig:X1', text: 'Joker tauschen' });
    gib({ t: 'antippen', id: 'hand:S9' });
    s = bild('anlegen');
    expect(figuren(s)[0]).toMatchObject({ platz: 'p1', form: 'reihe', tap: { ok: true } });
    expect(figuren(s)[0].teile[1]).toMatchObject({ bild: 'X', sag: 'Joker als Pik 6', fuer: 'S6', ziel: true });
    expect(hand(s, 'h').teile!.every((t) => t.fuer === undefined)).toBe(true);
    expect(gib({ t: 'antippen', id: 'fig:1' })).toEqual([{ type: 'roadd', f: 1, cards: ['S9'] }]);
    expect(act(st, 'h', sent[0])).toBeNull();
    App.view = sicht(st, 'h');
    s = bild('angelegt');
    expect(RO.sel).toEqual([]);
    expect(figuren(s)[0]).toMatchObject({ zurueck: 'Zurücknehmen', tap: { ok: true } });
    expect(figuren(s)[0].teile.at(-1)).toMatchObject({ id: 'fig:S9', vorlaeufig: true });
    expect(gib({ t: 'antippen', id: 'fig:1' })).toEqual([{ type: 'roback', f: 1 }]);
    expect(gib({ t: 'ablegen', von: 'fig:S9', nach: 'h:hand' })).toEqual([{ type: 'roback', card: 'S9' }]);
    // Mitten auf die Reihe geworfen zählt das Ende, an dem es passt
    expect(gib({ t: 'ablegen', von: 'hand:S6', nach: 'fig:X1' })).toEqual([{ type: 'roswap', f: 1, card: 'S6' }]);
  });
});
