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
import { paCallMiss, paLeadLine, paOpenFirst, paOpenTie, paRollHint } from '../../src/content/texts/pasch-say';
import {
  PA_CHASE,
  PA_LEAD_FROM,
  PA_PECH_GAP_MS,
  paLeadOf,
  paMoment,
  paPech,
  paPechJingle,
} from '../../src/ui/pasch/moments';
import { LAZY_SCREEN, taunt } from '../../src/ui/taunts';
import { rngF, paSkipOpen } from './helpers';

registerLogic('pasch', paLogic);

function table(): State {
  const rng = rngF(3);
  const st = newState('h', 'Hanna');
  addPlayer(st, 'a', 'Anna');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  paSkipOpen(st, rng);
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

describe('Pasch-Pech', () => {
  /** Ein Eintrag als Schub in einer echten Ansicht von h */
  function strike(p: string, n: number, more: LogEntry[] = []) {
    const st = table();
    const v = viewFor(st, 'h');
    const e = { k: 'pascore', p, f: 'large', pts: 0, n } as LogEntry;
    return paPech(e, 'h', v, [e, ...more]);
  }

  it('spottet bei mir immer, bei anderen jedes zweite Mal', () => {
    expect(strike('h', 11)).toBe('strike');
    expect(strike('a', 10)).toBe('strike');
    expect(strike('a', 11)).toBeNull();
  });

  it('bleibt still in Schüben mit mehreren Zügen, beim Partieende und beim Vorspulen', () => {
    const roll = { k: 'paroll', p: 'a', d: [1, 2, 3, 4, 6], r: 1, n: 9 } as LogEntry;
    expect(strike('h', 10, [roll])).toBeNull();
    expect(strike('h', 10, [{ k: 'paend', p: 'a', n: 11 } as LogEntry])).toBeNull();
    const st = table();
    st.log.push({ k: 'ffwd', p: 'h', n: (st.log.at(-1)?.n ?? 0) + 1 } as LogEntry);
    const e = { k: 'pascore', p: 'h', f: 'large', pts: 0, n: 99 } as LogEntry;
    expect(paPech(e, 'h', viewFor(st, 'h'), [e])).toBeNull();
  });

  it('spielt den Pech-Jingle höchstens einmal je Zug und je PA_PECH_GAP_MS', () => {
    const first = paPechJingle('1:4:a', 100000, { turn: '', at: 0 });
    expect(first).toEqual({ turn: '1:4:a', at: 100000 });
    expect(paPechJingle('1:4:a', 100000 + PA_PECH_GAP_MS, first!)).toBeNull();
    expect(paPechJingle('1:5:b', 100000 + PA_PECH_GAP_MS - 1, first!)).toBeNull();
    expect(paPechJingle('1:5:b', 100000 + PA_PECH_GAP_MS, first!)).toEqual({
      turn: '1:5:b',
      at: 100000 + PA_PECH_GAP_MS,
    });
  });
});

describe('Pasch-Sätze', () => {
  it('sagt Führung knapp, deutlich und gleichauf', () => {
    expect(paLeadLine('Lena', false, 180, 4, 'dir')).toBe('Knapp! Lena führt mit 180, nur 4 vor dir.');
    expect(paLeadLine('Du', true, 180, 23, 'Lena')).toBe('Du führst mit 180, 23 vor Lena.');
    expect(paLeadLine('Du und Lena', true, 180, 0, '')).toBe('Du und Lena liegt gleichauf vorn mit 180.');
    expect(paLeadLine('Lena und Bodo', false, 180, 0, '')).toBe('Lena und Bodo liegen gleichauf vorn mit 180.');
  });

  it('erklärt das Würfeln je Gerät, beim ersten Mal ausführlich', () => {
    expect(paRollHint('shake', true, null)).toBe('Wisch vom Becher zur Mitte oder schüttel das Handy.');
    expect(paRollHint('touch', false, null)).toBe('Wischen oder tippen');
    expect(paRollHint('mouse', false, 'stich')).toBe('Du stichst! Ziehen oder klicken');
  });

  it('sagt beim Anwürfeln und mit Von oben nach unten, was gilt', () => {
    expect(paRollHint('touch', true, 'open')).toBe('Du wirfst an! Wisch vom Becher zur Mitte oder tipp ihn an.');
    expect(paRollHint('mouse', true, null, 'Dreier')).toBe(
      'Zieh vom Becher zur Mitte oder klick ihn an. Dran ist das Feld Dreier.',
    );
    expect(paRollHint('touch', false, null, 'Dreier')).toBe('Wischen oder tippen, Feld Dreier');
  });

  it('sagt, wer anfängt, wer nochmal wirft und wer seine Ansage verfehlt', () => {
    expect(paOpenFirst(24)).toEqual({ text: 'fängt mit 24 an!', mine: 'fängst mit 24 an!' });
    expect(paOpenTie('Du und Lena', 21, true)).toBe('Gleichstand bei 21! Du und Lena werft nochmal.');
    expect(paOpenTie('Lena und Bodo', 21, false)).toBe('Gleichstand bei 21! Lena und Bodo werfen nochmal.');
    expect(paCallMiss('Full House').text).toBe('sagt Full House an und muss es streichen');
  });

  it('lässt ein Zeichen am Ende eines Spruchs nie allein umbrechen', () => {
    Object.assign(LAZY_SCREEN, { tWrap: ['Bonus einfach so 💪'], tMid: ['So 🙈 geht das'], tZwj: ['Na {name} 🤷‍♀️'] });
    expect(taunt('tWrap', null, 0)).toBe('Bonus einfach so\u00A0💪');
    expect(taunt('tMid', null, 0)).toBe('So 🙈 geht das');
    expect(taunt('tZwj', { name: 'Lena' }, 0)).toBe('Na Lena\u00A0🤷‍♀️');
  });
});
