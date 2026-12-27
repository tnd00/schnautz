/*
 * Rommé: viele Partien mit KIs und mit Unsinn. Nach jedem Schritt stimmen die 110 Karten, jede Figur auf dem Tisch ist
 * gültig (hier unabhängig nachgerechnet), und jede Partie endet. Läufe je Schalter mit festem Zufall.
 */
import { describe, expect, it } from 'vitest';
import { botRomme } from '../../src/bots/romme';
import type { BotLevel } from '../../src/bots/config';
import { rankOf, suitOf } from '../../src/game/cards';
import { isJoker, roLogic, roWhyNot } from '../../src/game/romme';
import type { RoAction, RoFig, RoRules } from '../../src/game/romme-typen';
import type { Card, Rng, State } from '../../src/game/types';
import { rngF } from './helpers';
import { act, alleKarten, dran, ro, sicht, tisch } from './romme-tisch';

const RANG = 'A 2 3 4 5 6 7 8 9 10 B D K'.split(' ');
/** Unabhängig vom Kern: Ist das eine Figur? */
function gueltig(f: RoFig, around: boolean): boolean {
  const echt = f.c.filter((c) => !isJoker(c));
  const joker = f.c.length - echt.length;
  if (f.c.length < 3 || joker * 2 >= f.c.length) return false;
  if (f.k === 'set') {
    const farben = new Set(echt.map(suitOf));
    return f.c.length <= 4 && farben.size === echt.length && new Set(echt.map(rankOf)).size === 1;
  }
  if (new Set(echt.map(suitOf)).size !== 1 || f.c.length > 13) return false;
  return f.c.every((c, i) => {
    if (isJoker(c)) return !(i > 0 && isJoker(f.c[i - 1]));
    const p = f.at! + i;
    return RANG[(p - 1) % 13] === rankOf(c) && (around || p <= 14);
  });
}
function pruef(st: State, around: boolean): void {
  const alle = alleKarten(st);
  if (alle.length !== 110 || new Set(alle).size !== 110) throw new Error(`Karten: ${alle.length}`);
  for (const f of ro(st).figs) if (!gueltig(f, around)) throw new Error(`Figur: ${JSON.stringify(f)}`);
  // Bricht jemand ab, zählt im laufenden Zug die Hand nach dem Ziehen, auch mitten im Auslegen und Tauschen
  const S = ro(st);
  const id = st.players[st.turn]?.id;
  if (S.base && -roLogic.pts(st, id) !== 1000 * S.sum[id] + S.base.hand.length)
    throw new Error(`Abbruch: ${roLogic.pts(st, id)} statt ${S.base.hand.length} Karten`);
}

interface Bilanz {
  zuege: number;
  aus: number;
  leer: number;
  tausch: number;
  klopf: number;
  hand: number;
  ms: number;
  sieger: string | null;
  punkte: number;
}
function partie(n: number, R: Partial<RoRules>, seed: number, lvl: (id: string) => BotLevel): Bilanz {
  const st = tisch(n, R, seed);
  const rng = rngF(seed + 1000);
  const b: Bilanz = { zuege: 0, aus: 0, leer: 0, tausch: 0, klopf: 0, hand: 0, ms: 0, sieger: null, punkte: 0 };
  let schritte = 0;
  while (st.phase !== 'over') {
    if (++schritte > 20000) throw new Error(`endet nicht (Seed ${seed})`);
    if (st.phase === 'end') {
      roLogic.nextRound(st, rng);
      continue;
    }
    if (R.klopfen)
      for (const p of st.players) {
        const a = p.id !== dran(st) && (botRomme(sicht(st, p.id), rng, lvl(p.id)) as RoAction | null);
        if (!a) continue;
        if (a.type !== 'roknock') throw new Error('zieht außer der Reihe');
        const why = act(st, p.id, a, rng);
        if (why) throw new Error(`Klopfen abgelehnt: ${why.e}`);
        b.klopf++;
      }
    const id = dran(st);
    const t = performance.now();
    const a = botRomme(sicht(st, id), rng, lvl(id)) as RoAction;
    b.ms = Math.max(b.ms, performance.now() - t);
    if (!a) throw new Error('KI hat keinen Zug');
    if (a.type === 'roback') throw new Error(`KI nimmt zurück (Seed ${seed})`);
    const why = act(st, id, a, rng);
    if (why) throw new Error(`KI abgelehnt: ${JSON.stringify([why, a])}`);
    pruef(st, !!R.around);
    if (a.type === 'roswap') b.tausch++;
    if (a.type === 'rodrop') {
      b.zuege++;
      const res = ro(st).res;
      if (res && st.phase !== 'play') {
        b[res.by ? 'aus' : 'leer']++;
        if (res.hand) b.hand++;
        b.punkte += Object.values(res.pts).reduce((x, y) => x + y, 0) / n;
      }
    }
  }
  b.sieger = st.winner;
  return b;
}

const SCHALTER = ['first40', 'klopfen', 'late', 'around', 'pure'] as const;

describe('Partien mit KIs', () => {
  it('jede Kombination der Schalter endet, zu zweit bis zu sechst', () => {
    const sum = { zuege: 0, aus: 0, leer: 0, tausch: 0, klopf: 0, hand: 0, ms: 0, punkte: 0, partien: 0 };
    const stufen: BotLevel[] = ['weak', 'normal', 'strong'];
    for (let m = 0; m < 1 << SCHALTER.length; m++) {
      const R: Partial<RoRules> = { rounds: m % 8 === 0 ? 3 : 1 };
      SCHALTER.forEach((s, i) => (R[s] = !!(m & (1 << i))));
      for (const n of [2, 4, 6]) {
        const b = partie(n, R, m * 10 + n, () => stufen[(m + n) % 3]);
        for (const k of ['zuege', 'aus', 'leer', 'tausch', 'klopf', 'hand', 'punkte'] as const) sum[k] += b[k];
        sum.ms = Math.max(sum.ms, b.ms);
        sum.partien++;
      }
    }
    console.log(JSON.stringify(sum));
    // Alles, was die Simulation prüfen soll, kam auch vor
    for (const k of ['aus', 'tausch', 'klopf'] as const) expect(sum[k], k).toBeGreaterThan(0);
  }, 120_000);

  it('die starke KI schlägt die schwache', () => {
    let stark = 0;
    let schwach = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { sieger } = partie(2, {}, seed, (id) => ((id === 'h') === !!(seed % 2) ? 'strong' : 'weak'));
      if (sieger === null) continue;
      if ((sieger === 'h') === !!(seed % 2)) stark++;
      else schwach++;
    }
    console.log(JSON.stringify({ stark, schwach }));
    expect(stark).toBeGreaterThan(schwach * 1.5);
  }, 120_000);
});

describe('Ersatzzüge und Unsinn', () => {
  it('nur Ersatzzüge: jede Partie endet mit leerem Stapel', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const st = tisch(2 + (seed % 5), {}, seed);
      const rng = rngF(seed);
      for (let i = 0; st.phase === 'play'; i++) {
        if (i > 400) throw new Error('endet nicht');
        expect(roLogic.auto(st, dran(st), rng)).toBeNull();
        pruef(st, false);
      }
      expect(ro(st).res).toMatchObject({ by: null });
    }
  });

  it('zufällige Schritte: Kern und Ansicht sagen dasselbe, der Tisch bleibt heil', () => {
    const wahl = <T>(a: readonly T[], rng: Rng): T => a[Math.floor(rng() * a.length)];
    const gelungen: Record<string, number> = {};
    let mitten = 0;
    let geschuldet = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const R = { klopfen: true, around: seed % 2 === 0, pure: seed % 3 === 0 };
      const st = tisch(2 + (seed % 3), R, seed);
      const rng = rngF(seed);
      for (let i = 0; i < 400 && st.phase === 'play'; i++) {
        const id = rng() < 0.85 ? dran(st) : wahl(st.players, rng).id;
        const S = ro(st);
        // Die Uhr läuft irgendwo mitten im Zug ab: Der Ersatzzug findet immer ein Ende
        if (rng() < 0.03) {
          mitten += S.ops.length ? 1 : 0;
          if (S.owe > 0) geschuldet++;
          const t = S.t;
          expect(roLogic.auto(st, dran(st), rng)).toBeNull();
          expect(st.phase !== 'play' || ro(st).t === t + 1).toBe(true);
          pruef(st, R.around);
          continue;
        }
        // Oft ein guter Schritt der KI, sonst irgendetwas, auch mitten in ihren Zug hinein
        const hand = S.P[id];
        const f = wahl(S.figs, rng)?.id ?? 1;
        const viele = (n: number): Card[] => [...hand].sort(() => rng() - 0.5).slice(0, n);
        const a: RoAction =
          rng() < 0.5
            ? ((botRomme(sicht(st, id), rng) as RoAction | null) ?? { type: 'roback' })
            : wahl<RoAction>(
                [
                  { type: 'rodraw', from: 'pile' },
                  { type: 'rolay', cards: viele(3) },
                  { type: 'roadd', f, cards: viele(1), lo: true },
                  { type: 'roswap', f, card: wahl(hand, rng) },
                  { type: 'roback', f },
                  {
                    type: 'roback',
                    card: wahl(
                      S.figs.flatMap((x) => x.neu ?? []),
                      rng,
                    ),
                  },
                  { type: 'roknock', card: S.pile.at(-1) ?? 'C2' },
                  ...(rng() < 0.2 ? [{ type: 'rodrop' as const, card: wahl(hand, rng) }] : []),
                ],
                rng,
              );
        const why = roWhyNot(sicht(st, id), id, a);
        const vorher = why && JSON.stringify(st);
        const echt = act(st, id, a, rng);
        // Nur gleichzeitiges Klopfen sieht der Gastgeber anders
        if (a.type !== 'roknock') expect(echt).toEqual(why);
        if (echt) expect(JSON.stringify(st)).toBe(vorher);
        else gelungen[a.type] = (gelungen[a.type] ?? 0) + 1;
        pruef(st, R.around);
      }
    }
    console.log(JSON.stringify({ ...gelungen, mitten, geschuldet }));
    expect(mitten).toBeGreaterThan(0);
    expect(geschuldet).toBeGreaterThan(0);
    for (const k of ['rodraw', 'rolay', 'roadd', 'roswap', 'roback', 'rodrop', 'roknock'])
      expect(gelungen[k], k).toBeGreaterThan(0);
  }, 60_000);
});

describe('Ansicht', () => {
  it('verrät weder Hände noch Stapel, auch nicht nach Vertauschen alles Verdeckten', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const st = tisch(4, { klopfen: true }, seed);
      const rng = rngF(seed);
      for (let i = 0; i < 120 && st.phase === 'play'; i++) {
        act(st, dran(st), botRomme(sicht(st, dran(st)), rng) as RoAction, rng);
        if (st.phase !== 'play') break;
        const S = ro(st);
        for (const p of st.players) {
          const v = JSON.stringify(sicht(st, p.id));
          const w = structuredClone(st);
          const W = ro(w);
          // Alles, was dieser Platz nicht sehen darf, kommt durcheinander
          const andere = Object.keys(W.P).filter((id) => id !== p.id);
          const topf = [...W.deck, ...andere.flatMap((id) => W.P[id])].reverse();
          for (const id of andere) W.P[id] = topf.splice(0, W.P[id].length);
          W.deck = topf;
          expect(JSON.stringify(sicht(w, p.id))).toBe(v);
          expect(v).not.toContain('"base"');
          expect(v).not.toContain('"ops"');
        }
        // Eine vom Stapel gezogene Karte steht nirgends
        if (S.drew?.from === 'deck') expect(S.drew).not.toHaveProperty('c');
      }
    }
  });

  it('bleibt auch voll zu sechst klein', () => {
    let max = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const st = tisch(6, { klopfen: true, rounds: 5 }, seed);
      const rng = rngF(seed);
      for (let i = 0; i < 1500 && st.phase !== 'over'; i++) {
        if (st.phase === 'end') roLogic.nextRound(st, rng);
        act(st, dran(st), botRomme(sicht(st, dran(st)), rng) as RoAction, rng);
        if (i % 5 === 0 || st.phase !== 'play') max = Math.max(max, JSON.stringify(sicht(st, 'h').ro).length);
      }
    }
    console.log(`größtes ro in der Ansicht: ${max} Bytes`);
    // VIEW_MAX_BYTES sind 15 000, der Verlauf kürzt sich auf den Rest
    expect(max).toBeLessThan(4000);
  }, 60_000);
});
