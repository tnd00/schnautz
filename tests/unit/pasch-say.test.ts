/*
 * Pasch: Lage-Momente (paMoment in src/ui/pasch/moments.ts) aus echt gespielten Zügen, dazu die Sätze dazu
 * (src/content/texts/pasch-say.ts). Je Moment ein Fall, dazu was still bleibt.
 */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { PA_FIELDS } from '../../src/game/constants';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic } from '../../src/game/pasch';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, PaField, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { paLeadLine, paRollHint } from '../../src/content/texts/pasch-say';
import { PA_CHASE, PA_LEAD_FROM, paLeadOf, paMoment } from '../../src/ui/pasch/moments';
import { rngF } from './helpers';

registerLogic('pasch', paLogic);

function table(): State {
  const rng = rngF(3);
  const st = newState('h', 'Hanna');
  addPlayer(st, 'a', 'Anna');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return st;
}

const cur = (st: State): string => st.players[st.turn].id;

/** Die Person am Zug trägt `f` mit diesen Würfeln ein, Ansicht vorher und nachher samt neuem Schub */
function score(st: State, f: PaField, dice: number[]) {
  const prev = viewFor(st, 'h');
  const n = st.log.at(-1)?.n ?? 0;
  st.pa!.roll = 1;
  st.pa!.dice = dice;
  expect(act(st, cur(st), { type: 'pascore', f })).toBeNull();
  const v: View = viewFor(st, 'h');
  const fresh = v.log.filter((e) => e.n > n);
  const e = fresh.find((x) => x.k === 'pascore') as Extract<LogEntry, { k: 'pascore' }>;
  return paMoment(prev, v, e, fresh);
}

/** Füllt alle Felder bis auf `keep` mit 0, die Runde passend */
function fill(st: State, keep: number): void {
  const P = st.pa!;
  for (const id of Object.keys(P.P)) for (const f of PA_FIELDS.slice(keep)) P.P[id][f] = 0;
  P.t = (PA_FIELDS.length - keep) * 2;
  P.r = 1 + Math.floor(P.t / 2);
}

describe('Pasch-Momente', () => {
  it('sagt die letzte Runde an, wenn die letzte Runde beginnt', () => {
    const st = table();
    fill(st, 2);
    // Aus dem Gleichstand allein vorn: zählt als Führung
    expect(score(st, 'n1', [1, 1, 2, 3, 4])?.k).toBe('lead');
    const m = score(st, 'n1', [1, 2, 2, 3, 4]);
    expect(m?.k).toBe('last');
    expect(m?.k === 'last' && m.lead).toEqual({ ids: ['h'], pts: 2, gap: 1, next: 'a' });
  });

  it('beginnt das Stechen, wenn nach dem letzten Feld vorn Gleichstand herrscht', () => {
    const st = table();
    fill(st, 1);
    score(st, 'n1', [1, 1, 2, 3, 4]);
    const m = score(st, 'n1', [1, 1, 2, 3, 4]);
    expect(m).toEqual({ k: 'stich', ids: ['h', 'a'], pts: 2 });
  });

  it('meldet einen Führungswechsel erst ab Runde PA_LEAD_FROM, Aufholjagd ab PA_CHASE Rückstand', () => {
    const st = table();
    fill(st, 6);
    expect(st.pa!.r).toBeGreaterThanOrEqual(PA_LEAD_FROM);
    st.pa!.P.h.chance = PA_CHASE;
    // h liegt vorn, a zieht mit Sechsern vorbei
    expect(score(st, 'n1', [1, 2, 3, 4, 6])).toBeNull();
    const m = score(st, 'n6', [6, 6, 6, 6, 6]);
    expect(m).toEqual({ k: 'lead', p: 'a', pts: 30, chase: true });
  });

  it('bleibt in den ersten Runden still', () => {
    const st = table();
    expect(score(st, 'n6', [6, 6, 6, 1, 2])).toBeNull();
    expect(score(st, 'n6', [6, 6, 6, 6, 2])).toBeNull();
  });

  it('kennt Halbzeit und wer vorn liegt', () => {
    const st = table();
    const half = Math.ceil(PA_FIELDS.length / 2) + 1;
    fill(st, PA_FIELDS.length - (half - 2));
    st.pa!.P.h.chance = 0;
    st.pa!.P.a.chance = 0;
    score(st, 'n1', [1, 2, 3, 4, 6]);
    const m = score(st, 'n1', [2, 2, 3, 4, 6]);
    expect(m?.k).toBe('half');
    expect(paLeadOf(viewFor(st, 'h'))).toEqual({ ids: ['h'], pts: 1, gap: 1, next: 'a' });
  });
});

describe('Pasch-Sätze', () => {
  it('sagt Führung knapp, deutlich und gleichauf', () => {
    expect(paLeadLine('Lena', false, 180, 4, 'dir')).toBe('Knapp! Lena führt mit 180, nur 4 vor dir.');
    expect(paLeadLine('Du', true, 180, 23, 'Lena')).toBe('Du führst mit 180, 23 vor Lena.');
    expect(paLeadLine('Du und Lena', false, 180, 0, '')).toBe('Du und Lena liegen gleichauf vorn mit 180.');
  });

  it('erklärt das Würfeln je Gerät, beim ersten Mal ausführlich', () => {
    expect(paRollHint('shake', true, false)).toBe('Wisch vom Becher zur Mitte oder schüttel das Handy.');
    expect(paRollHint('touch', false, false)).toBe('Wischen oder tippen');
    expect(paRollHint('mouse', false, true)).toBe('Du stichst! Ziehen oder klicken');
  });
});
