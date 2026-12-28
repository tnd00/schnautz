/*
 * Rausschmiss, nur zum Zählen (nie zusammenführen): Wie oft stehen die Plätze anders, wenn zuerst die Figuren im Ziel
 * zählen und erst danach die gelaufenen Felder? Beide Reihenfolgen werten dieselben Partien. PL_N Partien, PL_KI Stufe.
 */
import { describe, expect, it } from 'vitest';
import type { BotLevel } from '../../src/bots/config';
import { botRaus } from '../../src/bots/raus';
import { RA_BRAKE } from '../../src/game/constants';
import { raDaheim, raSchritte } from '../../src/game/raus';
import type { State, View } from '../../src/game/types';
import { wuerfel } from './gier-tisch';
import { dran, frisch, ra, zug } from './raus-tisch';

const N = Number(process.env.PL_N ?? 200);
const KI = (process.env.PL_KI ?? 'normal') as BotLevel;
interface Platz {
  id: string;
  ziel: number;
  felder: number;
}
type Zahl = (p: Platz) => number;
const heute: Zahl = (p) => p.felder * 10 + p.ziel;
const neu: Zahl = (p) => p.ziel * 10_000 + p.felder;
const platz = (T: Platz[], z: Zahl, p: Platz): number => 1 + T.filter((q) => z(q) > z(p)).length;
/** Wie `end` im Kern: ein Titel nur, wenn ihn genau eine Person hat und nicht alle gleich stehen */
const allein = (T: Platz[], z: Zahl, best: boolean): string | null => {
  const w = T.map(z);
  const x = best ? Math.max(...w) : Math.min(...w);
  const da = T.filter((p) => z(p) === x);
  return da.length === 1 ? da[0].id : null;
};
const schief = (T: Platz[]): boolean => T.some((a) => T.some((b) => a.ziel < b.ziel && heute(a) > heute(b)));

describe('Kontrollen mit bekanntem Ergebnis', () => {
  const T: Platz[] = [
    { id: 'a', ziel: 3, felder: 123 },
    { id: 'b', ziel: 0, felder: 70 },
    { id: 'c', ziel: 1, felder: 60 },
    { id: 'd', ziel: 2, felder: 50 },
  ];
  it('das Bild aus der App: 1 von 3 vor 2 von 3', () => {
    expect(schief(T)).toBe(true);
    expect([allein(T, heute, false), allein(T, neu, false)]).toEqual(['d', 'b']);
    expect(T.map((p) => platz(T, neu, p))).toEqual([1, 4, 3, 2]);
  });
  it('gleiche Reihenfolge, nichts schief', () => {
    expect(schief(T.map((p) => ({ ...p, felder: p.ziel * 40 })))).toBe(false);
  });
});

const FAELLE = [
  [2, 3],
  [3, 3],
  [4, 3],
  [6, 3],
  [8, 3],
  [4, 2],
  [4, 4],
] as const;

describe('Zählen', () => {
  it.each(FAELLE.flatMap(([n, figs]) => [false, true].map((zwang) => [n, figs, zwang] as const)))(
    'zu %i, %i Figuren, Zwang %s',
    (n, figs, zwang) => {
      const z = { schief: 0, letzter: 0, titel: 0, sieger: 0, bremse: 0, geaendert: 0, plaetze: 0 };
      const siege: Record<string, number> = {};
      const hinten: Record<string, number> = {};
      for (let i = 0; i < N; i++) {
        const rng = wuerfel(3e8 + 1e7 * n + 1e6 * figs + i);
        const st: State = frisch(n, rng, { figs, zwang });
        const S = ra(st);
        for (let k = 0; st.phase === 'play'; k++) {
          if (k > 100_000) throw new Error('endet nicht');
          const id = dran(st);
          const a = botRaus({ ...st, me: id } as unknown as View, rng, KI)!;
          const nein = zug(st, id, a, rng);
          if (nein) throw new Error(`KI-Zug abgelehnt: ${nein.e}`);
          if (st.phase === 'play' && st.log.length > 40) st.log.length = 0;
        }
        const T = S.ids.map((id) => ({ id, ziel: raDaheim(S, id), felder: raSchritte(S, id) }));
        const bremse = st.log.some((e) => (e.k as string) === 'rastop');
        expect(bremse).toBe(!T.some((p) => p.ziel === figs));
        // Was hier als heute gilt, muss genau das sein, was der Kern gewertet hat
        for (const p of T) expect(platz(T, heute, p)).toBe(st.players.find((q) => q.id === p.id)!.place);
        expect(allein(T, heute, true)).toBe(st.winner);
        const [alt, jetzt] = [allein(T, heute, false), allein(T, neu, false)];
        const anders = T.filter((p) => platz(T, heute, p) !== platz(T, neu, p)).length;
        z.schief += Number(schief(T));
        z.letzter += Number(alt !== null && jetzt !== null && alt !== jetzt);
        z.titel += Number((alt === null) !== (jetzt === null));
        z.sieger += Number(allein(T, heute, true) !== allein(T, neu, true));
        z.bremse += Number(bremse);
        z.geaendert += Number(anders > 0);
        z.plaetze += anders;
        if (st.winner) siege[st.winner] = (siege[st.winner] ?? 0) + 1;
        if (jetzt) hinten[jetzt] = (hinten[jetzt] ?? 0) + 1;
      }
      // Zu zweit hat der Sieger alle Figuren im Ziel und die meisten Felder, da kann ohne Notbremse nichts schief stehen
      if (n === 2) expect(z.schief).toBeLessThanOrEqual(z.bremse);
      expect(z.sieger).toBeLessThanOrEqual(z.bremse);
      const pc = (x: number): string => ((100 * x) / N).toFixed(1);
      const je = (o: Record<string, number>): string =>
        ra(frisch(n, wuerfel(1)))
          .ids.map((id) => pc(o[id] ?? 0))
          .join(' ');
      console.log(
        `ZEILE ${KI} | ${n} Leute | ${figs} Figuren | Zwang ${zwang ? 'an' : 'aus'} | N ${N} | schief ${pc(z.schief)} | anderer Letzter ${pc(z.letzter)} | Titel nur in einer ${pc(z.titel)} | anderer Sieger ${z.sieger} | Notbremse (${RA_BRAKE}) ${z.bremse} | Partien mit anderem Platz ${pc(z.geaendert)}, je Partie ${(z.plaetze / N).toFixed(2)} Leute | Siege je Platz, fair ${(100 / n).toFixed(1)}: ${je(siege)} | neu Letzter je Platz: ${je(hinten)}`,
      );
    },
  );
});
