/*
 * Wächter für die Spicker-Szene der App (src/native/tisch/cabo.ts): 300 Partien mit 2 bis 8 Leuten und allen
 * Hausregeln. Jede Eingabe läuft denselben Weg wie aus der App (command in src/native/tisch/index.ts) durch die echte
 * Bedienung bis zum fertigen Zug, den der Gastgeber annehmen muss. Wer dran ist, kommt immer zu einem Zug, kein
 * angebotener Tipp tut still nichts, und keine Szene verrät eine Karte. App.cbShow bleibt hier leer, die Einblendung
 * steht aber in der Ansicht: Wer sie dort liest, fällt auf (das kurze Ansehen selbst prüft tisch-cabo.test.ts).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { cbWaiting } from '../../src/game/cabo';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import { cbCanSnap, cbRole } from '../../src/ui/render/cabo';
import { endFindings, rngF } from './helpers';
import {
  abweichungen,
  DOKUMENT,
  felder,
  kennungen,
  kinoFunde,
  kinoOf,
  type Knopf,
  knoepfe,
  lecks,
  plaetze,
  type Teil,
  type Zone,
} from './tisch-cabo-hilfe';

const net = vi.hoisted(() => ({ doAct: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
// Töne gibt es hier keine, der Versuch bei jedem Tipp kostet nur Zeit
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/sound')>()),
  unlockAudio: () => undefined,
  sfx: () => () => undefined,
}));

type Cs = typeof App.cs;
type Input = { t: 'antippen' | 'knopf' | 'ablegen'; id?: string; wahl?: string; von?: string; nach?: string };

const PARTIEN = Number(process.env.WACHE ?? 300);
const LEER = (): Cs => ({ ids: [], opp: null, snap: false });
const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];

let post: (string | J)[] = [];
let sent: Action[] = [];

/** Ansicht für `pid`, einmal je Lage: Sie zu bauen kostet am meisten und ein Tipp ändert sie nicht */
function sit(st: State, pid: string): void {
  Object.assign(App, { me: pid, role: pid === 'h' ? 'host' : 'guest', zerHide: '', view: viewFor(st, pid) });
}

/** Szene zur Ansicht in App.view mit der Auswahl `cs`, danach stehen ihre Tabellen in TISCH_STATE */
function scene(cs: Cs): J {
  App.busy = false;
  App.cs = structuredClone(cs);
  TISCH_STATE.sig = '';
  post = [];
  flush();
  return (JSON.parse(post.at(-1) as string) as { szene: J }).szene;
}

/** Alles, was die Szene gerade anbietet */
function inputs(s: J): Input[] {
  const out: Input[] = [];
  const tap = (x: { id: string; tap?: { ok: boolean } }): void =>
    void (x.tap?.ok && out.push({ t: 'antippen', id: x.id }));
  const teil = (t: Teil): void => t.ziehen?.ziele.forEach((z) => out.push({ t: 'ablegen', von: t.id, nach: z.id }));
  const zone = (z: Zone): void => {
    tap(z);
    z.teile?.forEach(teil);
    z.felder?.forEach((f) => {
      tap(f);
      f.teile.forEach(teil);
    });
  };
  plaetze(s).forEach((p) => p.zonen.forEach(zone));
  ((s.mitte as J).zonen as Zone[]).forEach(zone);
  const blatt = ((s.ergebnis as J | undefined)?.leiste as { knoepfe: Knopf[] } | undefined)?.knoepfe ?? [];
  for (const k of [...knoepfe(s), ...blatt])
    if (k.ok) out.push({ t: 'knopf', id: k.id, ...(k.auswahl ? { wahl: 'ja' } : {}) });
  return out;
}

/** Führt eine Eingabe aus. Entweder geht ein Zug hinaus oder die Auswahl ändert sich, sonst steht hier der Fund */
function run(x: Input): { a?: Action; cs?: Cs; fund?: string } {
  const before = JSON.stringify(App.cs);
  sent = [];
  post = [];
  command({ ...x });
  const err = post.find((m) => typeof m !== 'string') as J | undefined;
  if (err) return { fund: `Fehler ${String(err.code)}` };
  if (sent.length > 1) return { fund: 'schickt zwei Züge' };
  if (sent.length) return { a: sent[0] };
  return JSON.stringify(App.cs) === before ? { fund: 'tut nichts' } : { cs: structuredClone(App.cs) };
}

/** Was die Szene am Partieende vor der Enthüllung schon verrät, `punkte` ist der Stand vor der letzten Runde */
function verraten(s: J, punkte: Readonly<Record<string, number>>): string[] {
  const out: string[] = [];
  if (s.ergebnis) out.push('steht das Blatt da');
  for (const p of plaetze(s)) {
    const wert = (p.wert as { zahl: number }).zahl;
    if (wert !== punkte[p.id]) out.push('stehen neue Punkte da');
    if (p.zeichen) out.push('trägt jemand ein Zeichen');
    if (p.etikett) out.push('trägt jemand ein Etikett');
    const zu = p.zustaende.filter((z) => !['offline', 'weg', 'zuschauer'].includes(z));
    if (zu.length) out.push(`steht ein Platz auf ${zu.join()}`);
    if (p.marken) out.push('trägt jemand eine Marke');
    if (/König|Krone|Platz \d/.test(p.sag)) out.push(`sagt ein Platz „${p.sag}“`);
  }
  if (/König|gewinnt|gewonnen/.test(JSON.stringify([s.status, (s.mitte as J).titel])))
    out.push('nennt der Status den König');
  return out;
}

beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', DOKUMENT);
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
  command({ t: 'tisch', an: false });
  Object.assign(App, { me: '', role: null, view: null, code: '', busy: false, cs: LEER() });
  vi.unstubAllGlobals();
});

function partie(g: number): { st: State; rng: () => number; n: number } {
  const rng = rngF(7300 + g);
  const n = 2 + (g % 7);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'cabo' }, rng);
  const bit = (k: number): boolean => ((g >> k) & 1) === 1;
  const alt = { snap: !bit(0), steal: bit(1), king: !bit(2), guard: bit(3), open: !bit(4), minus: bit(5) };
  // Zusatzregeln (2.33) in eigenem Takt, damit sie auf jede Zahl von Leuten und jede alte Regel treffen
  const cb = { ...alt, among: g % 5 < 3, fifth: g % 11 < 6, rounds: g % 13 < 4 };
  act(st, 'h', { type: 'rules', rules: { seats: 8, cb } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], `P${i}`);
  // Ein KI-Platz liest mit: Ihre Ansicht trägt Wissen, das in keine Szene darf
  if (n > 2) st.players[n - 1].bot = true;
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  // Kurze Partien, drei von vier schon kurz vor dem Ziel: viele Enden statt langer Runden, die sich gleichen
  st.rules.cb!.target = 15;
  if (g % 4) for (const p of st.players) p.cbp = Math.floor(rng() * 14);
  // Mit „Vier Runden“ zählt nur die Runde, dann kommen Runde 3 und 4
  if (cb.rounds) st.round = 3;
  return { st, rng, n };
}

describe('Szene Spicker: Wer dran ist, hat immer einen Zug, und jeder angebotene Zug gilt', () => {
  it(`${PARTIEN} Partien mit 2 bis 8 Leuten und allen Hausregeln`, () => {
    const funde = new Map<string, string>();
    const note = (k: string, detail: string): void => void (funde.has(k) || funde.set(k, detail));
    const rollen: Record<string, number> = {};
    const zuege: Record<string, number> = {};
    const kinos: Record<string, number> = {};
    let lagen = 0;
    let genau = 0;
    let fuenf = 0;

    /** Alle Eingaben einer Lage, nach einer Auswahl bis zu zwei weitere Tipps tief */
    const alles = (st: State, pid: string, cs: Cs, rng: () => number, lage: string, tief = 0): void => {
      const xs = inputs(scene(cs));
      // Jede Eingabe trifft dieselbe Szene, sie muss dafür nicht neu gebaut werden
      const { hits, drops } = TISCH_STATE;
      // Tiefer reicht eine Stichprobe, sonst wächst die Zahl der Wege mit jeder Karte
      for (const x of tief ? xs.sort(() => rng() - 0.5).slice(0, 5) : xs) {
        App.busy = false;
        App.cs = structuredClone(cs);
        Object.assign(TISCH_STATE, { hits, drops });
        const r = run(x);
        const wer = `${x.t} ${(x.id ?? `${x.von} nach ${x.nach}`).replace(/:[\w-]+/g, '')} ${lage}`;
        if (r.fund) note(`${wer}: ${r.fund}`, JSON.stringify({ pid, x, cs, cb: st.cb }));
        if (r.a) {
          // Ohne Verlauf kopiert es sich schneller, für die Annahme zählt er nicht
          const no = act({ ...structuredClone({ ...st, log: [] }), log: [] } as State, pid, r.a, rng);
          let art = `${r.a.type}${'from' in r.a ? `-${String(r.a.from)}` : ''}${'into' in r.a ? '-into' : ''}${'to' in r.a && r.a.type === 'cbsnap' ? '-fremd' : ''}`;
          if (r.a.type === 'cbblind' && r.a.from) art = 'cbblind-fremd';
          zuege[art] = (zuege[art] ?? 0) + 1;
          if (no) note(`${wer}: abgelehnt ${JSON.stringify(no)}`, JSON.stringify({ pid, a: r.a, cb: st.cb }));
        }
        if (r.cs && tief < 2) alles(st, pid, r.cs, rng, lage, tief + 1);
      }
    };

    /** Zufällig tippen, bis ein Zug hinausgeht */
    const tippe = (st: State, pid: string, rng: () => number): Action | null => {
      let cs = LEER();
      sit(st, pid);
      for (let i = 0; i < 40; i++) {
        const alle = inputs(scene(cs)).filter((x) => x.id !== 'cbcabo' || rng() < 0.5);
        // Unter vielen Karten findet der Zufall den einen Knopf sonst nicht („Auslassen“)
        const btns = alle.filter((x) => x.t === 'knopf' && x.id !== 'cbsnapmode');
        const xs = i > 10 && btns.length ? btns : alle;
        if (!xs.length) return null;
        const r = run(xs[Math.floor(rng() * xs.length)]);
        if (r.a) return r.a;
        if (r.cs) cs = r.cs;
      }
      return null;
    };

    for (let g = 0; g < PARTIEN; g++) {
      const { st, rng, n } = partie(g);
      const zufall = g % 2 === 1;
      let guard = 0;
      let vorher: Record<string, number> = {};
      while (st.phase !== 'over' && guard++ < 4000) {
        if (st.phase === 'peek' && st.log.some((e) => e.k === 'cbdeal' && e.r === st.round && e.five)) fuenf++;
        // Der Verlauf macht nur jede Ansicht teurer, und mit kurzem Stapel enden mehr Runden ohne Ruf
        if (st.log.length > 60) st.log = st.log.slice(-30);
        if (st.phase === 'peek' && g % 3) st.cb!.deck.splice(0, st.cb!.deck.length - 6 - 3 * n);
        // Wer alle Karten losgeworden ist, zieht nur noch vom Stapel oder ruft. Von allein kommt das selten vor
        if (st.phase === 'play' && !st.cb!.t && g % 12 === 5) st.cb!.P.a.length = 0;
        const warten = st.phase === 'end' ? st.players.filter((p) => !p.ready).map((p) => p.id) : cbWaiting(st);
        const pid = warten[0];
        expect(pid, `Partie ${g} wartet auf niemanden in ${st.phase}`).toBeTruthy();
        // Abwechselnd wer dran ist und wer nur zusieht (schnappen, warten, zusehen)
        const other = rng() < 0.25 ? st.players[Math.floor(rng() * n)].id : pid;
        for (const id of new Set([pid, other])) {
          const dran = id === pid;
          sit(st, id);
          const s = scene(LEER());
          const v = App.view!;
          const rolle = `${st.phase}-${cbRole(v)}${cbCanSnap(v) ? '-schnapp' : ''}${st.cb!.P[id].length ? '' : '-leer'}`;
          rollen[rolle] = (rollen[rolle] ?? 0) + 1;
          lagen++;
          const tief = rollen[rolle] <= 12 || rng() < 0.005;
          for (const l of lecks(st, id, s, undefined, undefined, tief || rng() < 0.1))
            note(`Leck ${rolle}: ${l.replace(/[\w-]+:\d+/g, '#')}`, `Partie ${g}, ${id}`);
          if (dran && !inputs(s).length) note(`ohne Eingabe ${rolle}`, JSON.stringify({ id, cb: st.cb }));
          if (dran && st.phase !== 'end' && !plaetze(s)[0].zustaende.includes('dran')) note(`nicht dran ${rolle}`, id);
          if (felder(s, id).length !== st.cb!.P[id].length) note(`Reihe fehlt ${rolle}`, id);
          // Jede Rolle anfangs ganz genau, danach als Stichprobe
          if (!tief) continue;
          genau++;
          for (const d of abweichungen(v, s))
            note(`Web anders ${rolle}: ${d.replace(/:\d+/g, '')}`, `Partie ${g}, ${id}`);
          alles(st, id, LEER(), rng, rolle);
        }
        const a =
          st.phase === 'end'
            ? tippe(st, pid, rng)
            : zufall
              ? tippe(st, pid, rng)
              : botDecide(viewFor(st, pid, true), rng, 'normal');
        if (!a) note(`kein Zug nach 40 Tipps ${st.phase}`, JSON.stringify({ pid, cb: st.cb }));
        // Denselben Zug sieht jemand am Tisch als Übergang von Szene zu Szene
        const wer = rng() < 0.2 ? st.players[Math.floor(rng() * n)].id : '';
        if (wer) sit(st, wer);
        const alt = wer ? kennungen(scene(LEER())) : new Set<string>();
        vorher = Object.fromEntries(st.players.map((p) => [p.id, p.cbp ?? 0]));
        const r = act(st, pid, a ?? botDecide(viewFor(st, pid, true), rng, 'normal')!, rng);
        if (r) note(`Zug abgelehnt ${JSON.stringify(a)}`, JSON.stringify(r));
        if (r) break;
        if (wer) {
          sit(st, wer);
          const s = scene(LEER());
          for (const k of kinoOf(s)) kinos[k.art] = (kinos[k.art] ?? 0) + 1;
          for (const f of [...kinoFunde(s, alt), ...lecks(st, wer, s)])
            note(`Kino nach ${a?.type}: ${f.replace(/:\d+/g, '')}`, `Partie ${g}, ${wer}, ${JSON.stringify(s.kino)}`);
        }
      }
      if (st.phase !== 'over') {
        note(`nicht zu Ende gespielt, ${guard} Schritte`, `Partie ${g}, Runde ${st.round}, ${st.phase}`);
        continue;
      }
      const alle = st.players.map((p) => p.id);
      for (const p of st.players) {
        sit(st, p.id);
        if (st.winner) {
          // Bis zur Enthüllung steht der alte Stand da, und niemand ist König (Fund E1)
          App.zerHide = st.winner;
          const zu = scene(LEER());
          for (const f of [...verraten(zu, vorher), ...endFindings(zu, st.winner, true, alle)])
            note(`vor der Enthüllung ${f}`, `Partie ${g}, ${p.id}`);
          App.zerHide = '';
        }
        const s = scene(LEER());
        for (const f of endFindings(s, st.winner, false)) note(`nach der Enthüllung ${f}`, `Partie ${g}, ${p.id}`);
        lagen++;
        if (!s.ergebnis) note('Partieende ohne Blatt', `Partie ${g}`);
        for (const l of lecks(st, p.id, s)) note(`Leck over: ${l}`, `Partie ${g}`);
        if (!inputs(s).some((x) => x.id === 'ready' || x.id === 'rematch')) note('Partieende ohne Weiter', p.id);
      }
    }
    console.log('tisch-cabo-wache', JSON.stringify({ lagen, genau, fuenf, rollen, zuege, kinos, funde: funde.size }));
    for (const [k, v] of [...funde].slice(0, 12)) console.log(`FUND ${k}\n  ${v.slice(0, 700)}`);
    expect([...funde.keys()]).toEqual([]);
    // Der Wächter zählt nur, wenn jede Rolle und jede Art von Zug wirklich vorkam
    const da = Object.keys(rollen).join(' ');
    expect(Object.keys(kinos).sort()).toEqual(['bewegen', 'markieren']);
    for (const r of [
      'look',
      'looked',
      'draw',
      'hold',
      'ownpeek',
      'spy',
      'blind',
      'king',
      'kingdo',
      'wait',
      'wait-schnapp',
      'none',
    ])
      expect(da, r).toMatch(new RegExp(`-${r}(?= |$|-)`));
    expect(da).toMatch(/draw(-schnapp)?-leer/);
    expect(fuenf, 'Ansehen mit fünf Karten').toBeGreaterThan(0);
    for (const a of [
      ...[
        'cblook',
        'cbdraw-deck',
        'cbdraw-pile',
        'cbdraw-pile-into',
        'cbcabo',
        'cbswap',
        'cbdiscard',
        'cbpeek',
        'cbspy',
      ],
      ...['cbblind', 'cbblind-fremd', 'cbking', 'cbtrade', 'cbskip', 'cbsnap', 'cbsnap-fremd', 'ready'],
    ])
      expect(zuege[a] ?? 0, a).toBeGreaterThan(0);
  });
});
