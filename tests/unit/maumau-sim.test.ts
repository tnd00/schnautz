/*
 * Mau-Mau: viele Partien mit KIs, mit Ersatzzügen und mit Unsinn. Nach jedem Schritt stimmen die Karten (S10), jede
 * Person am Zug hat etwas zu tun und jede Partie endet. Den Ablauf der Fristen spielt die Simulation selbst, hier läuft
 * keine Uhr. Fester Zufall, auch beim Geben.
 */
import { describe, expect, it, vi } from 'vitest';
import { botMaumau } from '../../src/bots/maumau';
import type { BotLevel } from '../../src/bots/config';
import { mmBrake, mmDeck, mmLogic, mmWhyNot } from '../../src/game/maumau';
import type { MmAction, MmRules } from '../../src/game/maumau-typen';
import type { Card, LogEntry, State, Suit } from '../../src/game/types';
import { rngF } from './helpers';
import { act, alleKarten, dran, mm, sicht, tisch } from './maumau-tisch';

// GERUEST: weg, sobald evening.ts Mau-Mau kennt
vi.mock('../../src/game/evening', async (o) => ({ ...(await o<object>()), countEvening: () => undefined }));

const SCHALTER = ['stack', 'jack', 'ace', 'nine', 'eight', 'noplay', 'noend'] as const;
const FARBEN: Suit[] = ['C', 'S', 'H', 'D'];

function pruef(st: State, n: number): void {
  const alle = alleKarten(st);
  if (alle.length !== mmDeck(n).length || new Set(alle).size !== alle.length) throw new Error(`Karten: ${alle.length}`);
  const S = mm(st);
  if (st.phase !== 'play') {
    if (S.late.length || S.pen || S.pick || S.skip || S.drew) throw new Error('Reste nach der Runde');
    return;
  }
  // Wartet der Tisch, dann auf jemanden, der etwas tun kann, und die Ansicht sagt dasselbe
  const id = dran(st);
  const zuege: MmAction[] = [
    { type: 'mmdraw' },
    { type: 'mmkeep' },
    { type: 'mmsit' },
    { type: 'mmwish', s: 'H' },
    ...S.P[id].map((card): MmAction => ({ type: 'mmplay', card })),
  ];
  const v = sicht(st, id);
  let geht = 0;
  for (const a of zuege) {
    const why = mmWhyNot(st, id, a);
    if (!why) geht++;
    if (JSON.stringify(mmWhyNot(v, id, a)) !== JSON.stringify(why)) throw new Error(`Ansicht anders: ${a.type}`);
  }
  if (!geht) throw new Error(`niemand kann: ${JSON.stringify(S)}`);
  if (S.late.some((x) => S.P[x].length !== 1 || S.mau.includes(x))) throw new Error('Frist ohne Grund');
}

/** Was in den Läufen vorkam. Null heißt: nicht geprüft */
const kam: Record<string, number> = {};
const merk = (st: State, ab: number): number => {
  const i = st.log.findLastIndex((x) => x.n <= ab);
  for (const e of st.log.slice(i + 1)) {
    const x = e as LogEntry & { how?: string; pen?: number };
    const k = e.k === 'mmstop' ? `mmstop ${x.how}` : (x.pen ?? 0) >= 6 ? 'kette ab 6' : e.k;
    kam[k] = (kam[k] ?? 0) + 1;
  }
  return st.n;
};

type Wahl = (st: State, id: string) => MmAction | 'auto';
function partie(n: number, R: Partial<MmRules>, seed: number, wahl: Wahl): State {
  const st = tisch(n, R, seed);
  const rng = rngF(seed + 1000);
  let ab = 0;
  for (let i = 0; st.phase !== 'over'; i++) {
    if (i > 20_000) throw new Error(`endet nicht (Seed ${seed})`);
    if (st.phase === 'end') {
      mmLogic.nextRound(st, rng);
      pruef(st, n);
      continue;
    }
    // Eine offene Frist läuft irgendwann ab, meist erst während jemand anderes überlegt
    const spaet = mm(st).late[0];
    if (spaet && rng() < 0.4) {
      const why = act(st, st.host, { type: 'mmlate', p: spaet }, rng);
      if (why) throw new Error(`Frist abgelehnt: ${why.e}`);
    } else {
      const id = dran(st);
      const a = wahl(st, id);
      const t = mm(st).t;
      const why = a === 'auto' ? mmLogic.auto(st, id, rng) : act(st, id, a, rng);
      if (why) throw new Error(`${JSON.stringify(a)} abgelehnt: ${why.e} (Seed ${seed})`);
      // Die Uhr läuft je `t` nur einmal ab, ein Ersatzzug muss den Zug also beenden
      if (a === 'auto' && st.phase === 'play' && mm(st).t <= t) throw new Error('auto lässt den Zug offen');
    }
    pruef(st, n);
    if (mm(st).n > mmBrake(n) * n) throw new Error('Notbremse greift nicht');
    ab = merk(st, ab);
  }
  return st;
}

const ki =
  (lvl: (id: string) => BotLevel): Wahl =>
  (st, id) => {
    const a = botMaumau(sicht(st, id), undefined, lvl(id));
    if (!a) throw new Error('KI hat keinen Zug');
    // Dieselbe Ansicht, dieselbe Antwort: Sonst kippte der geplante Zug bei jeder Nachricht
    if (JSON.stringify(botMaumau(sicht(st, id), undefined, lvl(id))) !== JSON.stringify(a))
      throw new Error('KI schwankt');
    return a as MmAction;
  };
/** Irgendein erlaubter Zug */
const wild =
  (seed: number): Wahl =>
  (st, id) => {
    const r = rngF(seed + st.n * 7 + mm(st).t);
    const alle: MmAction[] = [
      { type: 'mmdraw' },
      { type: 'mmkeep' },
      { type: 'mmsit' },
      { type: 'mmmau' },
      ...FARBEN.map((s): MmAction => ({ type: 'mmwish', s })),
      ...mm(st).P[id].map((card): MmAction => ({ type: 'mmplay', card })),
    ].filter((a) => !mmWhyNot(st, id, a as MmAction)) as MmAction[];
    return alle[Math.floor(r() * alle.length)];
  };

const kombis = Array.from({ length: 1 << SCHALTER.length }, (_, b) =>
  Object.fromEntries(SCHALTER.map((k, i) => [k, !!(b & (1 << i))])),
) as Partial<MmRules>[];

describe('Simulation', () => {
  it('jede Schalterkombination zu 2 bis 8 endet, mit KIs und mit wilden Zügen', () => {
    kombis.forEach((R, i) => {
      for (const n of [2, 3 + (i % 6), 8]) {
        partie(
          n,
          { ...R, rounds: 1 + 2 * (i % 2) },
          i + 1,
          ki(() => (i % 3 ? 'normal' : 'weak')),
        );
        partie(n, R, i + 500, wild(i));
      }
    });
  });

  it('nur Ersatzzüge: Es wird nie gelegt und die Runde endet trotzdem', () => {
    for (let s = 1; s <= 40; s++) {
      const st = partie(2 + (s % 7), kombis[s * 3], s, () => 'auto');
      expect(st.log.some((e) => e.k === ('mmplay' as LogEntry['k']))).toBe(false);
    }
  });

  it('Ersatzzüge mitten in einer Partie mit KIs lassen nie einen Zug offen', () => {
    const k = ki(() => 'normal');
    kombis.forEach((R, i) => partie(2 + (i % 7), R, i + 900, (st, id) => ((st.n + i) % 4 ? k(st, id) : 'auto')));
  });

  it('die starke KI schlägt die schwache', () => {
    let stark = 0;
    let entschieden = 0;
    for (let s = 1; s <= 400; s++) {
      const st = partie(
        2,
        {},
        s,
        ki((id) => ((id === 'h') === !(s % 2) ? 'strong' : 'weak')),
      );
      if (!st.winner) continue;
      entschieden++;
      if ((st.winner === 'h') === !(s % 2)) stark++;
    }
    console.log(`stark gewinnt ${stark} von ${entschieden}`);
    expect(stark / entschieden).toBeGreaterThan(0.53);
  });

  it('die Ansicht hängt an nichts Verdecktem', () => {
    for (let s = 1; s <= 60; s++) {
      const st = tisch(2 + (s % 7), {}, s);
      const w = wild(s);
      for (let i = 0; i < 25 && st.phase === 'play'; i++) act(st, dran(st), w(st, dran(st)) as MmAction, rngF(i));
      if (st.phase !== 'play' || mm(st).drew) continue;
      const ich = st.players[s % st.players.length].id;
      const vorher = JSON.stringify(sicht(st, ich));
      // Alles Verdeckte im Kreis tauschen: fremde Hände und Stapel, jede Hand behält ihre Größe
      const S = mm(st);
      const zu: Card[] = [
        ...S.deck,
        ...Object.keys(S.P)
          .filter((p) => p !== ich)
          .flatMap((p) => S.P[p]),
      ];
      zu.push(zu.shift()!);
      S.deck = zu.splice(0, S.deck.length);
      for (const p of Object.keys(S.P)) if (p !== ich) S.P[p] = zu.splice(0, S.P[p].length);
      expect(JSON.stringify(sicht(st, ich))).toBe(vorher);
    }
  });

  it('alles, was selten ist, kam in diesen Läufen vor', () => {
    console.log(JSON.stringify(kam));
    for (const k of [
      'mmmix',
      'mmpass',
      'mmforgot',
      'mmmau',
      'mmsit',
      'mmwish',
      'mmstop brake',
      'mmstop stuck',
      'kette ab 6',
    ])
      expect(kam[k] ?? 0, `${k} kam nie vor`).toBeGreaterThan(0);
  });
});
