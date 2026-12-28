/*
 * Gier: ganze Partien nur mit KIs. Nach jedem Schritt stimmen die 94 Karten, jeder Zug der KI wird angenommen und jede
 * Partie endet. Mit GIER_ZAHLEN=<Partien> kommen dazu die Häufigkeiten und Dauern für server und a0 heraus, mit GIER_REIHUM=1 für die Sonderregel (Ausgabe
 * nur mit --silent=false).
 */
import { describe, expect, it } from 'vitest';
import type { BotLevel } from '../../src/bots/config';
import { botGier } from '../../src/bots/gier';
import { GI_BRAKE } from '../../src/game/gier-karten';
import { giLogic, giMust } from '../../src/game/gier';
import type { GiRules } from '../../src/game/gier-typen';
import type { State, View } from '../../src/game/types';
import './helpers';
import { dran, frisch, gi, log, pruef, wuerfel, zug } from './gier-tisch';

/** Alles liegt offen, die Ansicht ist also der Stand mit `me`. `viewFor` kopiert alles und wäre für so viele Partien zu langsam */
const sicht = (st: State, me: string): View => ({ ...st, me }) as unknown as View;

interface Bilanz {
  runden: number;
  frei: number;
  muss: number;
  wahl: number;
  karten: number;
  sieben: string[];
  nachschlag: string[];
  gerettet: number;
  raus: Record<string, number>;
  gemischt: number;
  gleich: number;
  sieger: string | null;
  bremse: boolean;
}

function partie(n: number, R: Partial<GiRules>, seed: number, lvl: (id: string) => BotLevel): Bilanz {
  const st = frisch(n, seed, R);
  const rng = wuerfel(seed * 7919 + 13);
  const b: Bilanz = {
    ...{ runden: 0, frei: 0, muss: 0, wahl: 0, karten: 0, sieben: [], nachschlag: [], gerettet: 0, raus: {} },
    ...{ gemischt: 0, gleich: 0, sieger: null, bremse: false },
  };
  let n0 = 0;
  // Der Verlauf ist begrenzt, deshalb nach jedem Schritt auswerten
  const lies = (): void => {
    for (const e of log(st, n0))
      if (e.k === 'gicard') b.karten++;
      else if (e.k === 'giall') b.sieben.push(e.p);
      else if (e.k === 'gisave') b.gerettet++;
      else if (e.k === 'gimix') b.gemischt++;
      else if (e.k === 'gibust') {
        b.raus[e.p] = (b.raus[e.p] ?? 0) + 1;
        if (e.by && e.by !== e.p) b.nachschlag.push(e.by);
      }
    n0 = st.n;
  };
  lies();
  for (let i = 0; st.phase !== 'over'; i++) {
    if (i > 5000) throw new Error(`endet nicht, Seed ${seed}`);
    if (st.phase === 'end') {
      if (Math.max(...Object.values(gi(st).sum)) >= (R.goal ?? 200)) b.gleich++;
      giLogic.nextRound(st, rng);
    } else {
      const id = dran(st);
      const a = botGier(sicht(st, id), rng, lvl(id));
      if (!a) throw new Error('KI zieht nicht');
      if (a.type === 'gipick') b.wahl++;
      else if (giMust(gi(st))) b.muss++;
      else b.frei++;
      const why = zug(st, id, a, rng);
      if (why) throw new Error(`KI-Zug abgelehnt: ${why.e}, Seed ${seed}`);
    }
    pruef(st);
    lies();
  }
  return { ...b, runden: gi(st).r, sieger: st.winner, bremse: gi(st).r >= GI_BRAKE };
}

describe('Ganze Partien', () => {
  it('mit 2 bis 8 Leuten, allen Zielen, mit und ohne Sonderkarten', () => {
    const alle: Bilanz[] = [];
    for (let seed = 1; seed <= 84; seed++)
      alle.push(
        partie(
          2 + (seed % 7),
          { goal: [100, 200, 300][seed % 3], plain: seed % 4 === 0, reihum: seed % 2 > 0 },
          seed,
          () => (['weak', 'normal', 'strong'] as const)[(seed % 5) % 3],
        ),
      );
    const summe = (f: (b: Bilanz) => number): number => alle.reduce((s, b) => s + f(b), 0);
    // Was nie vorkommt, hat der Lauf nicht geprüft
    for (const [was, zahl] of Object.entries({
      wahl: summe((b) => b.wahl),
      muss: summe((b) => b.muss),
      sieben: summe((b) => b.sieben.length),
      nachschlag: summe((b) => b.nachschlag.length),
      gerettet: summe((b) => b.gerettet),
      gemischt: summe((b) => b.gemischt),
    }))
      expect(zahl, was).toBeGreaterThan(0);
  });

  it.each([true, false])('wer besser schätzt, gewinnt öfter, reihum %s', (reihum) => {
    let gut = 0;
    let schlecht = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const stark = seed % 2 ? 'h' : 'p1';
      const b = partie(2, { goal: 100, reihum }, seed, (id) => (id === stark ? 'strong' : 'weak'));
      if (b.sieger === stark) gut++;
      else if (b.sieger) schlecht++;
    }
    expect(gut).toBeGreaterThan(schlecht * 1.15);
  });

  it.each([true, false])('jeder Platz gewinnt etwa gleich oft, reihum %s', (reihum) => {
    const siege: Record<string, number> = {};
    for (let seed = 1; seed <= 400; seed++) {
      const b = partie(4, { goal: 100, reihum }, seed, () => 'strong');
      if (b.sieger) siege[b.sieger] = (siege[b.sieger] ?? 0) + 1;
    }
    // Erwartet 100, Streuung knapp 9
    for (const id of ['h', 'p1', 'p2', 'p3']) expect(siege[id], id).toBeGreaterThan(70);
  });

  it('die KI entscheidet gleich, ob jemand Mensch oder KI ist', () => {
    let wahlen = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const st = frisch(4, seed);
      const rng = wuerfel(seed);
      for (let i = 0; st.phase === 'play' && i < 200; i++) {
        const id = dran(st);
        const v = sicht(st, id);
        const a = botGier(v, wuerfel(i), 'normal');
        const alleKI = { ...v, players: v.players.map((p) => ({ ...p, bot: !p.bot })) };
        expect(botGier(alleKI, wuerfel(i), 'normal')).toEqual(a);
        if (a!.type === 'gipick') wahlen++;
        zug(st, id, a!, rng);
      }
    }
    expect(wahlen).toBeGreaterThan(10);
  });
});

/**
 * Minuten je Partie mit Leuten. Annahmen aus docs/spiele/weiterziehen-recherche.md im Swift-Repo: 1,8 s je
 * Entscheidung (`f` ist der Teil, der nicht vorgewählt war), 2,5 s je Zielwahl. Dazu geschätzt: 0,6 s je Karte,
 * 0,25 s je Startkarte, 0,8 s Tipp je Pflichtkarte, 5 s zwischen den Runden
 */
const dauer = (b: Bilanz, n: number, f: number): number =>
  (b.frei * 1.8 * f + b.wahl * 2.5 + b.muss * 0.8 + (b.karten - b.runden * n) * 0.6 + b.runden * (n * 0.25 + 5)) / 60;

const ZAHLEN = Number(process.env.GIER_ZAHLEN ?? 0);
it.runIf(ZAHLEN > 0)('Zahlen für server und a0', { timeout: 230_000 }, () => {
  const zeilen: string[] = [];
  const reihum = process.env.GIER_REIHUM === '1';
  const pz = (x: number): string => `${(x * 100).toFixed(1)} %`;
  for (const goal of [100, 200, 300])
    for (const n of [2, 4, 6, 8]) {
      const L = Array.from({ length: ZAHLEN }, (_, i) => partie(n, { goal, reihum }, i + 1, () => 'normal'));
      const m = (f: (b: Bilanz) => number): number => L.reduce((s, b) => s + f(b), 0) / L.length;
      const ids = ['h', ...Array.from({ length: n - 1 }, (_, i) => `p${i + 1}`)];
      const proPlatz = (f: (b: Bilanz, id: string) => boolean): number =>
        m((b) => ids.filter((id) => f(b, id)).length / n);
      zeilen.push(
        [
          goal,
          n,
          m((b) => b.runden).toFixed(1),
          m((b) => b.frei).toFixed(1),
          m((b) => b.muss).toFixed(1),
          m((b) => b.wahl).toFixed(1),
          m((b) => b.karten).toFixed(1),
          pz(m((b) => +!!b.sieben.length)),
          pz(proPlatz((b, id) => b.sieben.includes(id))),
          pz(m((b) => +!!b.nachschlag.length)),
          pz(proPlatz((b, id) => b.nachschlag.includes(id))),
          pz(m((b) => +(b.runden >= 5))),
          pz(proPlatz((b, id) => b.runden >= 5 && !b.raus[id])),
          pz(proPlatz((b, id) => b.runden >= 5 && !b.raus[id] && b.sieger === id)),
          pz(m((b) => Object.values(b.raus).reduce((s, x) => s + x, 0) / (b.runden * n))),
          pz(m((b) => +b.bremse)),
          pz(m((b) => +!!b.gleich)),
          m((b) => b.gemischt).toFixed(2),
          ...[1, 0.3].map((f) => m((b) => dauer(b, n, f)).toFixed(1)),
        ].join(' | '),
      );
    }
  console.log(
    [
      `Partien je Zeile: ${ZAHLEN}`,
      'Ziel | Leute | Runden | freie Entscheidungen | Pflichtkarten | Zielwahlen | Karten | sieben je Partie | sieben je Person | nachschlag je Partie | nachschlag je Person | ab 5 Runden | ohne einmal raus je Person | sauber (dazu gewonnen) je Person | raus je Person und Runde | Notbremse | Gleichstand über dem Ziel | gemischt | Minuten ohne Vorwahl | Minuten mit',
      ...zeilen,
    ].join('\n'),
  );
});
