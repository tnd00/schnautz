/*
 * Rausschmiss: ganze Partien nur mit KIs. Nach jedem Schritt gilt, was immer gelten muss (`pruef`), jeder Zug der KI wird
 * angenommen, jede Partie endet. Die erlaubten Züge rechnet `regel` ein zweites Mal, geschrieben nach dem Plan und nicht
 * nach dem Kern. Mit RAUS_ZAHLEN=<Partien> kommen dazu Dauer, Wahl, Momente und Runden heraus, mit RAUS_LEUTE=4,8 nur für
 * diese Zahlen von Leuten (Ausgabe nur mit --silent=false).
 */
import { describe, expect, it, vi } from 'vitest';
import type { BotLevel } from '../../src/bots/config';
import { botRaus } from '../../src/bots/raus';
import { RA_BRAKE, raFeld, raMoves, raRules, raWhyNot } from '../../src/game/raus';
import type { RaRules } from '../../src/game/raus-typen';
import type { State, View } from '../../src/game/types';
import { wuerfel } from './gier-tisch';
import { darf, dran, frisch, log, pruef, ra, zug } from './raus-tisch';

// Der Abend kennt das Spiel erst mit dem Gerüst, dann fällt das hier weg
vi.mock('../../src/game/evening', async (orig) => ({ ...(await orig<object>()), countEvening: vi.fn() }));

const LEUTE = [2, 3, 4, 5, 6, 7, 8];
const ALLE: Partial<RaRules> = { zwang: true, haus: true, tor: true, sechs: true };
/** Alles liegt offen, die Ansicht ist also der Stand mit `me`. `viewFor` kopiert alles und wäre für so viele Partien zu langsam */
const sicht = (st: State, me: string): View => ({ ...st, me }) as unknown as View;

/** Regel 5 bis 8 und 10 noch einmal, als Liste der Figuren, die ziehen dürfen */
function regel(st: State, id: string, d: number): number[] {
  const S = ra(st);
  const R = raRules(st);
  const P = S.P[id];
  const fremd = new Set(S.ids.filter((x) => x !== id).flatMap((x) => S.P[x].map((y) => raFeld(S, x, y))));
  const alle = P.map((_, i) => i);
  const wartet = alle.filter((i) => P[i] === -1);
  const frei = alle.filter((i) => {
    const von = P[i];
    if (von === -1) return false;
    const nach = von + d;
    if (nach > S.W + P.length - 1 || P.includes(nach)) return false;
    if (!R.haus) return true;
    for (let x = Math.max(von + 1, S.W); x < nach; x++) if (P.includes(x)) return false;
    return true;
  });
  const amTor = P.indexOf(0);
  if (wartet.length) {
    if (d === 6 && amTor < 0) return wartet;
    if (frei.includes(amTor)) return [amTor];
  }
  const wirft = frei.filter((i) => P[i] + d < S.W && fremd.has(raFeld(S, id, P[i] + d)));
  return R.zwang && wirft.length ? wirft : frei;
}

interface Bilanz {
  sieger: string | null;
  start: string;
  runden: number;
  wuerfe: number;
  zuege: number;
  gezogen: number;
  wahl: number;
  raus: number;
  sek: number;
  tuer: Set<string>;
  rache: Set<string>;
  doppel: Set<string>;
}

/** Zeiten wie in sim.mjs: Wurf 2,5 s, Figur ziehen 1,2 s, echte Wahl 2 s, Wechsel 0,7 s */
function partie(n: number, R: Partial<RaRules>, seed: number, lvl: (id: string) => BotLevel, genau = true): Bilanz {
  const rng = wuerfel(seed);
  const st = frisch(n, rng, R);
  const S = ra(st);
  const b: Bilanz = {
    ...{ sieger: null, start: '', runden: 0, wuerfe: 0, zuege: 0, gezogen: 0, wahl: 0, raus: 0, sek: 0 },
    ...{ tuer: new Set<string>(), rache: new Set<string>(), doppel: new Set<string>() },
  };
  let n0 = st.n;
  for (let i = 0; st.phase === 'play'; i++) {
    if (i > 100_000) throw new Error(`endet nicht, Seed ${seed}`);
    const id = dran(st);
    const v = sicht(st, id);
    if (S.pick) {
      const soll = regel(st, id, S.d);
      if (genau) expect(darf(st), `Seed ${seed}, Schritt ${i}`).toEqual(soll);
      if (raMoves(S, raRules(st), id, S.d).length > 1) b.wahl++;
    }
    const a = botRaus(v, rng, lvl(id));
    if (!a) throw new Error('KI zieht nicht');
    if (raWhyNot(st, id, a)) throw new Error(`KI-Zug abgelehnt: ${raWhyNot(st, id, a)!.e}, Seed ${seed}`);
    const offen = !S.s;
    const vorher = S.P[id].slice();
    zug(st, id, a, rng);
    pruef(st);
    for (const e of log(st, n0))
      if (e.k === 'raopen' && e.first) b.start = e.first;
      else if (e.k === 'raroll' && offen) {
        b.wuerfe++;
        // Kein Zug, obwohl nach der Regel einer ginge, wäre ein Fehler. Danach ist vielleicht schon jemand anderes dran
        if (e.no && genau) expect([vorher, regel(st, id, e.x)]).toEqual([vorher, []]);
      } else if (e.k === 'ramove') {
        b.gezogen++;
        if (!e.to) continue;
        b.raus++;
        if (e.rest! <= 6) b.tuer.add(e.p);
        if (e.rache) b.rache.add(e.p);
        if (e.cnt === 2) b.doppel.add(e.p);
      } else if (e.k === 'rastop') b.runden = RA_BRAKE;
      else if (e.k === 'raend') b.sieger = e.p ?? null;
    n0 = st.n;
  }
  b.zuege = S.z + 1;
  b.runden ||= Math.ceil(b.zuege / n);
  b.sek = 0.7 * b.zuege + 2.5 * b.wuerfe + 1.2 * b.gezogen + 2 * b.wahl;
  return b;
}

const normal = (): BotLevel => 'normal';

describe('ganze Partien', () => {
  it.each(LEUTE)('zu %i, jede Zusatzregel einzeln und alle zusammen', (n) => {
    const arten: Partial<RaRules>[] = [
      {},
      ...(['zwang', 'haus', 'tor', 'sechs'] as const).map((k) => ({ [k]: true })),
      ...[2, 3, 4].map((figs) => ({ ...ALLE, figs })),
      { figs: 4 },
    ];
    arten.forEach((R, i) => {
      for (let s = 0; s < 3; s++) {
        const b = partie(n, R, 1000 * n + 10 * i + s, normal);
        expect(b.sieger, JSON.stringify(R)).not.toBeNull();
      }
    });
  });

  it('derselbe Zufall gibt dieselbe Partie', () => expect(partie(4, {}, 7, normal)).toEqual(partie(4, {}, 7, normal)));
});

const N = Number(process.env.RAUS_ZAHLEN ?? 0);
const NUR = (process.env.RAUS_LEUTE ?? LEUTE.join()).split(',').map(Number);
const pc = (x: number): string => `${(100 * x).toFixed(1)} %`;

describe.runIf(N > 0)('Zahlen', () => {
  // Am Tisch spielt normal, strong steht für Leute, die aufpassen
  const ki = (): BotLevel => (process.env.RAUS_KI === 'normal' ? 'normal' : 'strong');
  const ARTEN: readonly [string, Partial<RaRules>][] = [
    ['Vorgabe', {}],
    ['zwang (um Coins)', { zwang: true }],
    ['4 Figuren', { figs: 4 }],
    ['4 Figuren, alle Regeln', { ...ALLE, figs: 4 }],
    ['4 Figuren, alle außer tor', { ...ALLE, tor: false, figs: 4 }],
  ];
  it.each(NUR.flatMap((n) => ARTEN.map(([name, R]) => [n, name, R] as const)))(
    'zu %i, %s',
    (n, name, R) => {
      const g = Array.from({ length: N }, (_, s) => partie(n, R, 1e6 * n + s, ki, false));
      const m = (f: (b: Bilanz) => number): number => g.reduce((a, b) => a + f(b), 0) / N;
      const runden = g.map((b) => b.runden).sort((a, b) => a - b);
      const je = (k: 'tuer' | 'rache' | 'doppel'): string => pc(m((b) => b[k].size / n));
      const ids = ['h', ...Array.from({ length: n - 1 }, (_, i) => `p${i + 1}`)];
      console.log(
        [
          `${n} | ${name} | ${(m((b) => b.sek) / 60).toFixed(1)} min`,
          `Wahl bei ${pc(m((b) => b.wahl / b.gezogen))}, Rauswürfe je Person ${(m((b) => b.raus) / n).toFixed(1)}`,
          `Momente: Tür ${je('tuer')}, Rache ${je('rache')}, doppelt ${je('doppel')}`,
          `Runden: Mitte ${runden[N >> 1]}, 99 von 100 ${runden[Math.floor(N * 0.99)]}, höchstens ${runden[N - 1]}, Bremse ${g.filter((b) => b.runden >= RA_BRAKE).length}`,
          // Bekannt ist hier das Ergebnis: Jeder Platz gewinnt gleich oft
          `Siege je Platz (fair ${pc(1 / n)}): ${ids.map((id) => pc(g.filter((b) => b.sieger === id).length / N)).join(', ')}`,
          `wer beginnt, gewinnt ${pc(m((b) => Number(b.sieger === b.start)))}`,
        ].join('\n    '),
      );
    },
    240_000,
  );
});
