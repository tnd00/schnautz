/*
 * Wächter für den Schocken-Tisch: ganze Partien mit 2 bis 8 Leuten und wechselnden Zusatzregeln, wie sie am Gerät
 * ankommen. Jede Eingabe der Szene (src/native/tisch/schocken.ts) führt zu genau einem Zug, den der Gastgeber annimmt,
 * wer dran ist, hat immer eine, und beim Lüften verrät die erste Szene weder Deckel noch Gewinner. Web-Tisch und Szene
 * lesen dieselbe Logik, deshalb reicht hier je Lage ein Vergleich der Würfel. Mit TISCH_OUT=<ordner> legt er Szenen für
 * `python3 werkzeuge/pruefe.py <ordner>` ab.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { SC_CAPS } from '../../src/game/constants';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { TischCmd } from '../../src/native/bridge';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE, verlauf } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import '../../src/ui/schocken/index';
import { scFlights, scShow } from '../../src/ui/schocken/fx';
import { cupName, SC, scReset, scSync, shown } from '../../src/ui/schocken/logic';
import { scSheet } from '../../src/ui/schocken/sheet';
import { scSpecBase } from '../../src/ui/schocken/table';
import { SEQ } from '../../src/ui/shithead/sequence';
import { resetCup } from '../../src/ui/pasch/cup';
import { rngF } from './helpers';
import { kennungen, kinoFunde, kinoOf, type Knopf, knoepfe, plaetze, texte, type Zone } from './tisch-cabo-hilfe';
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
vi.mock('../../src/ui/animations', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/animations')>()),
  confetti: () => undefined,
}));
const PARTIEN = Number(process.env.WACHE ?? 60);
const OUT = process.env.TISCH_OUT;
const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
type Wuerfel = { id: string; art: string; augen: number; sag: string; verdeckt?: boolean; tap?: { ok: boolean } };

let post: (string | J)[] = [];
let sent: Action[] = [];
let gebaut = 0;

/** Die letzte gesendete Szene */
const zuletzt = (): J | undefined => {
  const x = post.filter((m) => typeof m === 'string').at(-1) as string | undefined;
  return x ? (JSON.parse(x) as { szene: J }).szene : undefined;
};

function bild(name = '', da?: J): J {
  if (!da) {
    TISCH_STATE.sig = '';
    post = [];
    flush();
  }
  const s = (da ?? zuletzt())!;
  expect(s, `keine Szene ${name}`).toBeTruthy();
  if (OUT && (name || gebaut++ % 100 === 0)) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `schocken-${name || gebaut}.json`), JSON.stringify({ e: 'szene', szene: s }));
  }
  return s;
}

const mitte = (s: J, id: string): (Zone & J) | undefined =>
  ((s.mitte as J).zonen as (Zone & J)[]).find((z) => z.id === id);
const schale = (s: J): Wuerfel[] => (mitte(s, 'schale')?.teile ?? []) as unknown as Wuerfel[];
const vorPlatz = (s: J, pid: string): Wuerfel[] =>
  (plaetze(s).find((p) => p.id === pid)?.zonen[0]?.felder ?? []).flatMap((f) => f.teile as unknown as Wuerfel[]);

/** Alle Kennungen, doppelte fallen auf */
function doppelt(x: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const walk = (y: unknown): void => {
    if (Array.isArray(y)) return y.forEach(walk);
    if (!y || typeof y !== 'object') return;
    for (const [k, z] of Object.entries(y)) {
      if (k === 'kino' || k === 'chat' || k === 'ziehen') continue;
      if (k === 'id' && typeof z === 'string') {
        if (seen.has(z)) out.push(z);
        seen.add(z);
      } else walk(z);
    }
  };
  walk(x);
  return out;
}

function partie(g: number): { st: State; rng: () => number; n: number } {
  const rng = rngF(4300 + g);
  const n = 2 + (g % 7);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'schocken' }, rng);
  const bit = (k: number): boolean => ((g >> k) & 1) === 1;
  const sc = { jule: !bit(0), doof: bit(1), ones: bit(2), nine: bit(3), three: bit(4), hand: bit(5), halves: g % 3 };
  act(st, 'h', { type: 'rules', rules: { seats: 8, sc } } as unknown as Action, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return { st, rng, n };
}

type Input = { t: string; [k: string]: unknown };
function inputs(s: J, rng: () => number): Input[] {
  const out: Input[] = [];
  for (const w of schale(s) as (Wuerfel & { ziehen?: { ziele: { id: string }[] } })[]) {
    if (w.tap?.ok) out.push({ t: 'antippen', id: w.id });
    w.ziehen?.ziele.forEach((z) => out.push({ t: 'ablegen', von: w.id, nach: z.id }));
  }
  if ((mitte(s, 'schale')?.gesten as string[] | undefined)?.includes('wurf'))
    out.push({ t: 'geste', art: 'wurf', id: 'schale', a: rng() * 400 - 200, v: rng() * 120 - 10 });
  for (const k of knoepfe(s) as Knopf[]) if (k.ok) out.push({ t: 'knopf', id: k.id });
  return out;
}

beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', RUHIG);
  vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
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
  Object.assign(SEQ, { busy: false });
  scReset();
  vi.unstubAllGlobals();
});

describe('Schocken am nativen Tisch', () => {
  it(`${PARTIEN} Partien: Jede Eingabe gilt, nichts verrät das Lüften`, () => {
    vi.useFakeTimers();
    const funde = new Map<string, string>();
    const note = (k: string, detail: unknown): void =>
      void (funde.has(k) || funde.set(k, JSON.stringify(detail).slice(0, 600)));
    const zahl: Record<string, number> = {};
    const zaehle = (k: string): void => void (zahl[k] = (zahl[k] ?? 0) + 1);

    const allgemein = (s: J, alt: ReadonlySet<string>, wo: string): void => {
      for (const f of kinoFunde(s, alt)) note(`${wo}: ${f}`, s.kino);
      for (const d of doppelt(s)) note(`${wo}: Kennung doppelt ${d}`, '');
      if ((s.kino as { dauerMs: number } | undefined)?.dauerMs ?? 0) zaehle(`kino ${kinoOf(s)[0].art}`);
      for (const w of plaetze(s).flatMap((p) => vorPlatz(s, p.id)))
        if (!!w.verdeckt !== !w.augen) note(`${wo}: verdeckt passt nicht zu den Augen`, w);
      for (const t of texte(s)) if (/undefined|NaN|<|&[a-z]+;/.test(t)) note(`${wo}: Text ${t}`, '');
    };

    /**
     * Unterm Becher: Kein Text nennt Augen oder Namen eines Wurfs, den noch niemand sieht. Die App prüft Texte nicht, sie
     * zeigt und liest sie vor. Namen, die an einem offenen Becher ohnehin stehen, zählen nicht
     */
    const verraet = (s: J, geheim: readonly string[], offen: readonly string[], wo: string): void => {
      const alle = [...texte({ ...s, kino: 0 }), ...texte(net.emit.mock.calls)];
      zaehle('geheim');
      for (const g of geheim)
        if (!offen.includes(g)) for (const t of alle) if (t.includes(g)) note(`${wo} nennt ${g}: ${t}`, geheim);
    };
    const augen = (d: readonly number[]): string => [...d].sort((a, b) => b - a).join('-');

    /** Kennungen der Szene davor, aus der Kinos auch Teile nennen dürfen */
    let vorher: ReadonlySet<string> = new Set();
    /** Die neue Ansicht kommt an wie in applyView, mit Ablauf fürs Lüften */
    const kommt = (prev: View, v: View, n: number): void => {
      App.view = v;
      App.busy = false;
      const seen = Math.max(0, ...prev.log.map((e) => e.n));
      App.seenN = seen;
      net.emit.mockClear();
      const fresh = v.log.filter((e) => e.n > seen);
      scSync(prev, v);
      const sh = scShow(prev, v, fresh);
      const alt = vorher;
      if (!sh) {
        scFlights(prev, v, fresh);
        TISCH_STATE.prev = prev;
        TISCH_STATE.logN = seen;
        const s = bild();
        allgemein(s, alt, 'Wurf');
        vorher = kennungen(s);
        const w = fresh.find((e) => e.k === 'scthrow');
        if (
          w?.k === 'scthrow' &&
          SC.land &&
          schale(s).some((x) => /\d/.test(x.sag) && !w.h?.includes(Number(x.id.at(-1))))
        )
          note('Der Vorleser nennt fliegende Würfel', schale(s));
        vi.runAllTimers();
        for (const p of plaetze(s))
          if (
            v.sc?.cups[p.id]?.d.includes(0) &&
            texte(p).some((t) => /[1-6]-[1-6]-[1-6]|Schock|General|Straße|Jule/.test(t))
          )
            note('Der Platz nennt einen verdeckten Wurf', p);
        for (const e of fresh)
          if (
            e.k === 'scthrow' &&
            e.u &&
            verlauf().zeilen.some((z) => z.id === e.n && /\d/.test(z.text.replace(/P\d/g, '')))
          )
            note('Der Verlauf nennt einen verdeckten Wurf', e);
        if (SC.land) note('Der Wurf landet nicht', fresh);
        return;
      }
      zaehle('gelüftet');
      SEQ.busy = true;
      TISCH_STATE.prev = prev;
      TISCH_STATE.logN = seen;
      const eins = bild(zahl['gelüftet'] === 1 ? 'lueften-1' : '');
      allgemein(eins, vorher, 'Lüften 1');
      const L = SC.show!.L;
      const von = prev.sc!;
      for (const p of plaetze(eins)) {
        if ((p.wert as { zahl: number }).zahl !== von.P[p.id]) note('Lüften 1 verrät Deckel', p);
        if (p.zustaende.some((z) => ['vorn', 'getroffen', 'dran'].includes(z))) note('Lüften 1 verrät Zustand', p);
        if ((p.etikett as { text: string } | undefined)?.text === 'Schock aus') note('Lüften 1 nennt den Wurf', p);
      }
      // Wer als Letztes stehen ließ, dessen Würfel lagen bis eben offen in der Schale
      const offen = SC.show!.last ? null : prev.players[prev.turn].id;
      const war = (id: string): boolean => id === offen || (!!von.cups[id] && !von.cups[id].d.includes(0));
      const wurf = (id: string): string[] => [cupName(v, L.w[id]), augen(L.w[id].d)];
      const leute = Object.keys(L.w);
      const geheim = leute.filter((id) => !war(id)).flatMap(wurf);
      verraet(eins, geheim, leute.filter(war).flatMap(wurf), 'Lüften 1');
      // Ältere Zeilen nennen offene Würfe, die zufällig gleich sein können. Neue gibt es erst nach dem Lüften
      for (const z of verlauf().zeilen) if (z.id > seen) note('Der Verlauf ist dem Lüften voraus', z);
      if (eins.ergebnis) note('Lüften 1 zeigt das Blatt', '');
      if (scSheet(v)) note('Lüften 1 zeigt das Blatt im Web', '');
      const web = scSpecBase.held!(v)!;
      if (web.turn >= 0 || web.clock || scSpecBase.actor(v)) note('Lüften 1 verrät, wer als Nächstes beginnt', '');
      if (!eins.sperre) note('Lüften 1 ohne Sperre', '');
      if ((eins.mitte as J).zonen && mitte(eins, 'deckel')?.anzahl !== von.pot) note('Lüften 1 verrät die Mitte', L);
      if (inputs(eins, () => 0.5).length)
        note(
          'Beim Lüften geht noch etwas',
          inputs(eins, () => 0.5),
        );
      const hoch = kinoOf(eins).filter((x) => x.hoch === true);
      const zu = Object.values(von.cups).filter((c) => c.d.some((d) => !d)).length + (SC.show!.last ? 1 : 0);
      if (hoch.length !== zu) note('Zahl der Becher', { hoch: hoch.length, zu });
      if (
        kinoOf(eins).filter((x) => x.art === 'markieren').length !==
        n - (Object.keys(von.P).length - von.order.length)
      )
        note('Nicht jeder Wurf wird genannt', { L, order: von.order });
      const up = SC.show!.at.up;
      if ((eins.kino as { dauerMs: number }).dauerMs >= up) note('Kino 1 läuft in Szene 2', up);
      sh.start();
      vi.advanceTimersByTime(up - 10);
      if (net.emit.mock.calls.length) note('Eine Meldung kommt vor den Deckeln', net.emit.mock.calls);
      // Die zweite Szene schickt der Tisch selbst, ihr Kino gibt es nur einmal
      post = [];
      vi.advanceTimersByTime(11);
      const zwei = bild(zahl['gelüftet'] === 1 ? 'lueften-2' : '', zuletzt());
      allgemein(zwei, kennungen(eins), 'Lüften 2');
      const summe = plaetze(zwei).reduce((x, p) => x + (p.wert as { zahl: number }).zahl, 0);
      if (summe + mitte(zwei, 'deckel')!.anzahl! !== SC_CAPS) note('Deckel gehen verloren', { summe, L });
      const st = (id: string): string[] => plaetze(zwei).find((p) => p.id === id)!.zustaende;
      if (!st(L.lo).includes('getroffen') || !st(L.hi).includes('vorn')) note('Vorn und hinten fehlen', L);
      if (!kinoOf(zwei).some((x) => x.art === 'deckel')) note('Kein Deckel wandert', { L, kino: zwei.kino });
      if (kinoOf(zwei).some((x) => x.vorlage === 'konfetti')) zaehle('konfetti');
      vi.advanceTimersByTime(SC.show!.at.ms);
      sh.end();
      SEQ.busy = false;
      vi.runAllTimers();
      if (SC.show || shown(v) !== v) note('Nach dem Lüften bleibt etwas stehen', '');
    };

    for (let g = 0; g < PARTIEN; g++) {
      const { st, rng, n } = partie(g);
      const ich = IDS[g % n];
      let prev: View | null = null;
      let guard = 0;
      const zeigt = (alt: View | null): void => {
        if (!alt) return;
        Object.assign(App, { me: ich, role: ich === 'h' ? 'host' : 'guest', zerHide: '' });
        kommt(alt, structuredClone(viewFor(st, ich)), st.players.length);
      };
      scReset();
      while (st.phase !== 'over' && guard++ < 3000) {
        if (st.log.length > 60) st.log = st.log.slice(-30);
        if (st.phase === 'end') {
          // Das letzte Lüften einer Hälfte, bei Schock aus mit Konfetti
          zeigt(prev);
          for (const p of st.players) act(st, p.id, { type: 'ready' }, rng);
          prev = null;
          continue;
        }
        const pid = st.players[st.turn]?.id;
        expect(pid, `Partie ${g} wartet auf niemanden`).toBeTruthy();
        Object.assign(App, { me: ich, role: ich === 'h' ? 'host' : 'guest', zerHide: '' });
        const v = structuredClone(viewFor(st, ich));
        if (prev) kommt(prev, v, st.players.length);
        else {
          App.view = v;
          scSync(null, v);
        }
        prev = v;
        // Wer dran ist, spielt über seine eigene Szene
        App.me = pid;
        App.role = pid === 'h' ? 'host' : 'guest';
        App.view = viewFor(st, pid);
        scReset();
        const s = bild();
        const xs = inputs(s, rng);
        const lage = `wurf${st.sc!.roll}${st.sc!.must ? '-gedreht' : ''}`;
        if (!xs.length) note(`ohne Eingabe ${lage}`, st.sc);
        if (!plaetze(s)[0].zustaende.includes('dran')) note(`nicht dran ${lage}`, plaetze(s)[0]);
        const zuege: Action[] = [];
        for (const x of xs) {
          const { hits, drops, gesten } = TISCH_STATE;
          sent = [];
          post = [];
          App.busy = false;
          // Hier vergeht zwischen zwei Würfen keine Zeit, die Sperre gegen Doppeltipps hielte sie auf
          resetCup();
          command({ ...x } as TischCmd);
          SC.pend.clear();
          Object.assign(TISCH_STATE, { hits, drops, gesten });
          if (sent.length !== 1) {
            note(`${String(x.t)} ${String(x.id ?? x.von)} ${lage} schickt ${sent.length}`, post);
            continue;
          }
          const no = act({ ...structuredClone({ ...st, log: [] }), log: [] } as State, pid, sent[0], rng);
          if (no) note(`${sent[0].type} ${lage} abgelehnt`, { no, a: sent[0], sc: st.sc });
          zaehle(sent[0].type);
          zuege.push(sent[0]);
        }
        const bot = g % 2 ? null : botDecide(viewFor(st, pid), rng, 'normal');
        const ziel = zuege.filter((a) => a.type !== 'schold');
        const a = bot ?? (ziel.length ? ziel : zuege)[Math.floor(rng() * (ziel.length || zuege.length))];
        const no = act(st, pid, a, rng);
        if (no) note('Zug abgelehnt', { no, a });
        if (no) break;
        scReset();
        // Der Zuschauer behält seinen Stand, damit der nächste Schub ein echter Übergang ist
        if (prev) scSync(null, prev);
      }
      expect(guard, `Partie ${g} endet nicht`).toBeLessThan(3000);
      if (st.phase === 'over') {
        zeigt(prev);
        App.me = ich;
        App.view = viewFor(st, ich);
        const s = bild(g === 0 ? 'ende' : '');
        if (!s.ergebnis) note('Am Ende fehlt das Blatt', '');
        for (const z of (s.ergebnis as { zeilen: J[] } | undefined)?.zeilen ?? [])
          if (!z.kern) note('Zeile ohne Kern', z);
      }
    }
    expect([...funde].map(([k, d]) => `${k} | ${d}`)).toEqual([]);
    // Ohne diese Lagen hätte der Test nichts geprüft
    for (const k of [
      'gelüftet',
      'scthrow',
      'scstand',
      'schold',
      'scturn',
      'kino wuerfeln',
      'kino becher',
      'konfetti',
      'geheim',
    ])
      expect(zahl[k] ?? 0, k).toBeGreaterThan(0);
  }, 240_000);

  it('Solange kein Becher hoch ist, nennt kein Platz seinen Wurf, Krone, Zylinder und Zähler stehen wie davor', () => {
    vi.useFakeTimers();
    const funde = new Set<string>();
    const zahl = { verdeckt: 0, ende: 0, zeichen: 0 };
    /** Was die App an einem Platz zeigt und vorliest */
    const sagt = (p: J): string[] => [p.sag, p.kurz, (p.etikett as J | undefined)?.text].map(String);
    for (let g = 0; g < PARTIEN; g++) {
      const { st, rng, n } = partie(g);
      const ids = IDS.slice(0, n);
      let k = g;
      for (let i = 0; i < 3000 && st.phase !== 'over'; i++) {
        if (st.phase === 'end') {
          for (const p of st.players) act(st, p.id, { type: 'ready' }, rng);
          continue;
        }
        if (st.log.length > 60) st.log = st.log.slice(-30);
        const vor = structuredClone(st);
        const am = st.players[st.turn].id;
        expect(act(st, am, botDecide(viewFor(st, am), rng, 'normal')!, rng)).toBeNull();
        const fresh = st.log.filter((e) => e.n > vor.n);
        if (!fresh.some((e) => e.k === 'sclift')) continue;
        const verliert = fresh.find((e) => e.k === 'scend')?.p;
        // Am Partieende sehen alle zu, einmal trägt die Person die Krone und einmal den Zylinder
        for (const ich of verliert ? ids : [ids[k++ % n]])
          for (const traegt of verliert ? (['win', 'lose'] as const) : [null]) {
            const prev = structuredClone(viewFor(vor, ich));
            const v = structuredClone(viewFor(st, ich));
            if (verliert && traegt) {
              const andere = ids.find((id) => id !== verliert)!;
              prev.reigns = { schocken: { game: 'schocken', win: andere, lose: andere, [traegt]: verliert } };
            }
            scReset();
            Object.assign(App, {
              me: ich,
              role: ich === 'h' ? 'host' : 'guest',
              view: prev,
              seenN: vor.n,
              zerHide: '',
            });
            scSync(null, prev);
            const davor = plaetze(bild());
            // Wie applyView: hideShithead merkt sich den Verlierer, bevor die erste Szene hinausgeht
            Object.assign(App, { view: v, zerHide: verliert ?? '' });
            scSync(prev, v);
            expect(scShow(prev, v, fresh)).toBeTruthy();
            SEQ.busy = true;
            Object.assign(TISCH_STATE, { prev, logN: vor.n });
            const eins = plaetze(bild());
            const L = SC.show!.L;
            // Wer eben ohne Verdeckte stehen blieb, dessen Würfel lagen schon offen in der Schale
            const lag = SC.show!.last ? '' : am;
            for (const p of eins) {
              const alt = davor.find((x) => x.id === p.id)!;
              const cup = vor.sc!.cups[p.id];
              if (L.w[p.id] && p.id !== lag && !(cup && cup.d.every(Boolean))) {
                zahl.verdeckt++;
                const w = L.w[p.id];
                const geheim = [cupName(v, w), [...w.d].sort((a, b) => b - a).join('-')];
                for (const t of [...sagt(alt), ...sagt(p)])
                  if (geheim.some((x) => t.includes(x)))
                    funde.add(`${p.id === ich ? 'eigener' : 'fremder'} Platz: ${t}`);
              }
              for (const f of ['zeichen', 'marken'])
                if (JSON.stringify(p[f]) !== JSON.stringify(alt[f]))
                  funde.add(`${f} ${p.id === verliert ? 'beim Verlierer' : ''}: ${JSON.stringify([alt[f], p[f]])}`);
              if (p.id === verliert && p.zeichen) zahl.zeichen++;
            }
            if (verliert) zahl.ende++;
            SEQ.busy = false;
            App.zerHide = '';
          }
      }
      expect(st.phase).toBe('over');
    }
    scReset();
    expect([...funde].slice(0, 12)).toEqual([]);
    for (const [was, x] of Object.entries(zahl)) expect(x, was).toBeGreaterThan(PARTIEN);
  }, 240_000);

  it('Sprüche, Emotes, Klänge und Würfe der KI warten das Lüften ab', () => {
    const src = readFileSync('src/net/bots.ts', 'utf8');
    const faelle = [...src.matchAll(/case 'sc(?:lift|half|end)':([^]*?)\n {8}break;/g)].map((m) => m[1]);
    expect(faelle.length).toBeGreaterThanOrEqual(5);
    for (const z of faelle.flatMap((f) => f.split('\n')).filter((x) => /\b(?:say|emo)\(/.test(x)))
      expect(z).toContain('endWait');
    // Klang und Wurf rechnen die Wartezeit selbst ein
    for (const f of ['snd', 'toss'])
      expect(src.split(`const ${f} = `)[1].split('\n  };')[0], f).toContain('+ endWait +');
  });

  it('Der Web-Tisch zeigt dieselben Augen wie die Szene', () => {
    const { st, rng } = partie(3);
    for (let i = 0; i < 40 && st.phase === 'play'; i++) {
      const pid = st.players[st.turn].id;
      Object.assign(App, { me: 'h', role: 'host', view: viewFor(st, 'h') });
      scReset();
      const v = App.view!;
      const s = bild();
      for (const p of v.players) {
        const augen = vorPlatz(s, p.id).map((w) => w.augen);
        const html = p.id === 'h' ? '' : (scSpecBase.seat(v, p)?.body ?? '');
        if (!html || !augen.length) continue;
        const web = [...html.matchAll(/<span class="pdie[^"]*"[^>]*>(.*?)<\/span>/g)].map(
          (m) => (m[1].match(/<i /g) ?? []).length,
        );
        expect([...web].sort(), `${p.id} in Zug ${i}`).toEqual([...augen].sort());
      }
      expect(act(st, pid, botDecide(viewFor(st, pid), rng, 'normal')!, rng)).toBeNull();
    }
  });
});
