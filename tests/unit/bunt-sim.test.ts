/*
 * Bunt: viele Partien mit KIs, mit Ersatzzügen und mit Unsinn. Nach jedem Schritt stimmen die Karten und keine Ansicht
 * verrät eine fremde (H40), jede Person am Zug hat etwas zu tun und jede Partie endet. Den Ablauf der Fristen spielt die
 * Simulation selbst, hier läuft keine Uhr. Fester Zufall, auch beim Geben.
 */
import { describe, expect, it } from 'vitest';
import { botBunt } from '../../src/bots/bunt';
import type { BotLevel } from '../../src/bots/config';
import { buLogic, buMoves, buOpen, buRules, buWhyNot } from '../../src/game/bunt';
import { buCards } from '../../src/game/bunt-karten';
import type { BuAction, BuColor, BuRules } from '../../src/game/bunt-typen';
import type { Card, LogEntry, State } from '../../src/game/types';
import { rngF } from './helpers';
import { act, alleKarten, bu, direkt, dran, leicht, offen, tisch } from './bunt-tisch';

const SCHALTER = ['stack', 'swap', 'draw', 'wild', 'catch'] as const;
const FARBEN: BuColor[] = [1, 2, 3, 4];
const ALLE = [false, true].map((w) => buCards(w).sort().join());
const codes = (x: unknown): string[] => JSON.stringify(x).match(/\bu[1-4w][^"]*:\d/g) ?? [];

/** H40: Der Satz bleibt ganz, und während der Runde steht in keiner Ansicht und in keinem Eintrag eine fremde Karte */
function pruefKarten(st: State, ab: number): void {
  if (alleKarten(st).sort().join() !== ALLE[+st.rules.bu.wild]) throw new Error('Kartensatz kaputt');
  const S = bu(st);
  if (st.phase !== 'play') return;
  for (const p of st.players) {
    const frei = new Set([...S.P[p.id], ...offen(st)]);
    const fremd = codes(leicht(st, p.id).bu).find((c) => !frei.has(c));
    if (fremd) throw new Error(`${p.id} sieht ${fremd}`);
  }
  for (const e of st.log)
    if (e.n > ab && e.k !== 'budeal' && e.k !== 'buplay' && codes(e).length) throw new Error(`Verlauf: ${e.k}`);
}

const zuege = (st: State, id: string): BuAction[] => [
  { type: 'budraw' },
  { type: 'bukeep' },
  ...FARBEN.map((f): BuAction => ({ type: 'buwish', f })),
  ...st.players.map((p): BuAction => ({ type: 'buswap', p: p.id })),
  ...bu(st).P[id].map((card): BuAction => ({ type: 'buplay', card })),
];

function pruef(st: State, ab: number): void {
  pruefKarten(st, ab);
  const S = bu(st);
  if (st.phase !== 'play') {
    if (S.late.length || S.neu?.length || S.eins?.length || S.ruf.length || S.pen || S.pick || S.seat || S.drew)
      throw new Error('Reste nach der Runde');
    return;
  }
  if ([S.pick, S.seat, S.pen, S.drew].filter(Boolean).length > (S.pick && S.pen ? 2 : 1))
    throw new Error('zwei Lagen zugleich');
  // Wartet der Tisch, dann auf jemanden, der etwas tun kann, und die Ansicht sagt dasselbe
  const id = dran(st);
  const v = leicht(st, id);
  let geht = 0;
  for (const a of zuege(st, id)) {
    const why = buWhyNot(st, id, a);
    if (!why) geht++;
    if (JSON.stringify(buWhyNot(v, id, a)) !== JSON.stringify(why)) throw new Error(`Ansicht anders: ${a.type}`);
  }
  if (!geht) throw new Error(`niemand kann: ${JSON.stringify(S)}`);
  if (S.late.some((x) => S.P[x].length !== 1 || S.ruf.includes(x))) throw new Error('Frist ohne Grund');
  const offenBei = buOpen(S, buRules(st));
  if (offenBei.some((x) => S.P[x].length !== 1) || new Set(offenBei).size !== offenBei.length)
    throw new Error('Erwischen ohne Grund');
  // Sonst bliebe eine Frist stehen, die niemand mehr beendet
  if (S.late.some((x) => !offenBei.includes(x))) throw new Error('Frist ohne Uhr');
  // Für „Alles weg“ ruft man im eigenen Zug auch mit vielen Karten
  if (S.ruf.some((x) => S.P[x].length > 2 && x !== id)) throw new Error('Ruf mit zu vielen Karten');
}

/** Was in den Läufen vorkam. Null heißt: nicht geprüft */
const kam: Record<string, number> = {};
const merk = (st: State, ab: number): number => {
  for (let i = st.log.length - 1; i >= 0 && st.log[i].n > ab; i--) {
    const e = st.log[i];
    const x = e as LogEntry & { how?: string; pen?: number; auto?: true; last?: true };
    for (const k of [
      e.k === 'bustop' ? `bustop ${x.how}` : e.k,
      x.auto ? `${e.k} auto` : '',
      (x.pen ?? 0) >= 8 ? 'kette ab 8' : '',
      x.pen && x.last ? 'letzte zieht' : '',
    ])
      if (k) kam[k] = (kam[k] ?? 0) + 1;
  }
  return st.n;
};

type Wahl = (st: State, id: string) => BuAction | 'auto';
function partie(n: number, R: Partial<BuRules>, seed: number, wahl: Wahl, zug = act, stake = 0): State {
  const st = tisch(n, R, seed);
  if (stake) Object.assign(st.rules, { open: true, stake });
  const rng = rngF(seed + 1000);
  let ab = 0;
  for (let i = 0; st.phase !== 'over'; i++) {
    if (i > 20_000) throw new Error(`endet nicht (Seed ${seed})`);
    const vor = st.n;
    if (st.phase === 'end') {
      buLogic.nextRound(st, rng);
      pruef(st, vor);
      continue;
    }
    // Eine offene Frist läuft irgendwann ab, meist erst während jemand anderes überlegt
    const spaet = buOpen(bu(st), buRules(st))[0];
    // Mit „Erwischen“ tippt auch mal jemand, zu Recht oder nicht
    const eins = bu(st).eins?.[0];
    if (eins && rng() < 0.3) {
      const wer = st.players.find((p) => p.id !== eins)!.id;
      const why = zug(st, wer, { type: 'bucatch', p: eins }, rng);
      const zuRecht = bu(st).eins?.includes(eins) !== true;
      if (why ? why.e !== 'bu.called' || !bu(st).ruf.includes(eins) : !zuRecht) throw new Error('Erwischen falsch');
      kam[why ? 'zu Unrecht' : 'erwischt'] = (kam[why ? 'zu Unrecht' : 'erwischt'] ?? 0) + 1;
    } else if (spaet && rng() < 0.4) {
      const why = zug(st, st.host, { type: 'bulate', p: spaet }, rng);
      if (why) throw new Error(`Frist abgelehnt: ${why.e}`);
    } else {
      const id = dran(st);
      const a = wahl(st, id);
      const t = bu(st).t;
      const why = a === 'auto' ? buLogic.auto(st, id, rng) : zug(st, id, a, rng);
      if (why) throw new Error(`${JSON.stringify(a)} abgelehnt: ${why.e} (Seed ${seed})`);
      // Die Uhr läuft je `t` nur einmal ab, ein Ersatzzug muss den Zug also beenden
      if (a === 'auto' && st.phase === 'play' && bu(st).t <= t) throw new Error('auto lässt den Zug offen');
    }
    pruef(st, vor);
    if (bu(st).n > buMoves(n, st.rules.bu)) throw new Error('Notbremse greift nicht');
    ab = merk(st, ab);
  }
  return st;
}

const ki =
  (lvl: (id: string) => BotLevel): Wahl =>
  (st, id) => {
    const a = botBunt(leicht(st, id), undefined, lvl(id));
    if (!a) throw new Error('KI hat keinen Zug');
    // Dieselbe Ansicht, dieselbe Antwort: Sonst kippte der geplante Zug bei jeder Nachricht
    if (JSON.stringify(botBunt(leicht(st, id), undefined, lvl(id))) !== JSON.stringify(a))
      throw new Error('KI schwankt');
    return a as BuAction;
  };
/** Irgendein erlaubter Zug */
const wild =
  (seed: number): Wahl =>
  (st, id) => {
    const r = rngF(seed + st.n * 7 + bu(st).t);
    const alle = [...zuege(st, id), { type: 'buruf' } as BuAction].filter((a) => !buWhyNot(st, id, a));
    return alle[Math.floor(r() * alle.length)];
  };

const kombis = Array.from({ length: 1 << SCHALTER.length }, (_, b) =>
  Object.fromEntries(SCHALTER.map((k, i) => [k, !!(b & (1 << i))])),
) as Partial<BuRules>[];

describe('Simulation', () => {
  it('H40: Jede Schalterkombination zu 2 bis 8 endet, mit KIs und mit wilden Zügen, und nichts wird verraten', () => {
    kombis.forEach((R, i) => {
      for (let n = 2; n <= 8; n++) {
        const seed = 10 * i + n;
        partie(
          n,
          { ...R, rounds: n % 2 ? 1 : 3 },
          seed,
          ki(() => (n % 3 ? 'normal' : 'weak')),
          direkt,
        );
        partie(n, R, seed + 500, wild(seed), direkt);
      }
    });
  }, 60_000);

  it('nur Ersatzzüge: Es wird nie gelegt und die Runde endet trotzdem', () => {
    for (let s = 0; s < 24; s++) {
      const st = partie(2 + (s % 7), kombis[s % kombis.length], s, () => 'auto');
      expect(st.log.some((e) => e.k === 'buplay')).toBe(false);
    }
  }, 60_000);

  it('Ersatzzüge mitten in einer Partie mit KIs lassen nie einen Zug offen', () => {
    const k = ki(() => 'normal');
    for (let s = 0; s < 40; s++) {
      const w: Wahl = (st, id) => ((st.n + s) % 4 ? k(st, id) : 'auto');
      partie(2 + (s % 7), kombis[s % kombis.length], s + 900, w, direkt);
      // R20: Um Coins gibt es keine gezogene Karte zum Behalten
      const st = partie(
        2 + (s % 7),
        { stack: !(s % 2) },
        s + 950,
        (t, id) => {
          if (bu(t).drew) throw new Error('Behalten um Coins');
          return s % 3 ? w(t, id) : wild(s)(t, id);
        },
        direkt,
        100,
      );
      expect(st.phase).toBe('over');
    }
  }, 60_000);

  it('die starke KI schlägt die schwache', () => {
    let stark = 0;
    let entschieden = 0;
    for (let s = 1; s <= 400; s++) {
      const st = partie(
        2,
        {},
        s,
        ki((id) => ((id === 'h') === !(s % 2) ? 'strong' : 'weak')),
        direkt,
      );
      if (!st.winner) continue;
      entschieden++;
      if ((st.winner === 'h') === !(s % 2)) stark++;
    }
    console.log(`stark gewinnt ${stark} von ${entschieden}`);
    expect(stark / entschieden).toBeGreaterThan(0.53);
  }, 60_000);

  it('die Ansicht hängt an nichts Verdecktem', () => {
    let verglichen = 0;
    for (let s = 1; s <= 60; s++) {
      const st = tisch(2 + (s % 7), kombis[s % kombis.length], s);
      const w = wild(s);
      for (let i = 0; i < 25 && st.phase === 'play'; i++) direkt(st, dran(st), w(st, dran(st)) as BuAction, rngF(i));
      if (st.phase !== 'play' || bu(st).drew) continue;
      const ich = st.players[s % st.players.length].id;
      const sieht = (): string => JSON.stringify([leicht(st, ich).bu, leicht(st, ich).log]);
      const vorher = sieht();
      // Alles Verdeckte im Kreis tauschen: fremde Hände und Stapel, jede Hand behält ihre Größe
      const S = bu(st);
      const zu: Card[] = [
        ...S.deck,
        ...Object.keys(S.P)
          .filter((p) => p !== ich)
          .flatMap((p) => S.P[p]),
      ];
      zu.push(zu.shift()!);
      S.deck = zu.splice(0, S.deck.length);
      for (const p of Object.keys(S.P)) if (p !== ich) S.P[p] = zu.splice(0, S.P[p].length);
      expect(sieht()).toBe(vorher);
      verglichen++;
    }
    expect(verglichen).toBeGreaterThan(20);
  });

  it('alles, was selten ist, kam in diesen Läufen vor', () => {
    console.log(JSON.stringify(kam));
    for (const k of [
      ...['bumix', 'buforgot', 'buruf', 'busit', 'buwish', 'buwish auto', 'buswap', 'buswap auto', 'bugive'],
      ...['erwischt', 'zu Unrecht', 'bustop brake', 'kette ab 8', 'letzte zieht', 'buplay auto'],
    ])
      expect(kam[k] ?? 0, `${k} kam nie vor`).toBeGreaterThan(0);
  });
});
