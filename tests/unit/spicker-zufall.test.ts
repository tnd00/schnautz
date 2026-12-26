/*
 * Spicker (cabo) quer durch alle Hausregeln: Züge, Schnappen zu jeder Zeit samt Karenz, Gehen, Kommen, Übernehmen,
 * Uhr-Ablauf, Überspringen und Laden an zufälligen Stellen. Nach jedem Schritt gilt: jede Karte genau einmal da, Wissen
 * zeigt auf die Karte, die dort liegt, und nur auf selbst Gesehenes, niemand sieht Fremdes und wer dran ist, kommt weiter.
 */
import { strict as assert } from 'node:assert';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act, fallbackMove } from '../../src/game/actions';
import { CB_CLOCK, cbAuto, cbWhyNot } from '../../src/game/cabo';
import { cbVal } from '../../src/game/cards';
import { clockTurn, countTimeout, noteTimeout } from '../../src/game/clock';
import { quitPlayer } from '../../src/game/flow';
import { reclaimSeat, takeSeat } from '../../src/game/seats';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, CaboResult, Card, CbState, Rng, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

/** Mit ZUFALL=140 spielt der Test länger, so lief er am 25.12.2026 einmal ganz durch */
const PARTIEN = Number(process.env.ZUFALL ?? 28);
let zeit = 1_000_000;
beforeAll(() => void (CB_CLOCK.now = () => zeit));
afterAll(() => void (CB_CLOCK.now = null));

const pick = <T>(xs: readonly T[], rng: Rng): T => xs[Math.floor(rng() * xs.length)];

/** Was alle gesehen haben (`pub`) und was nur eine Person selbst gesehen hat, je Runde von vorn */
interface Gesehen {
  key: string;
  pub: Set<Card>;
  priv: Record<string, Set<Card>>;
  /** Zugnummer beim Ruf */
  ruf: number | null;
}

function tisch(g: number, rng: Rng): State {
  const n = 2 + (g % 7);
  const st = newState('h', 'Mia');
  assert.equal(act(st, 'h', { type: 'game', game: 'cabo' }, rng), null);
  const an = (): boolean => rng() < 0.5;
  const snap = rng() < 0.85;
  const cb = { snap, steal: snap && rng() < 0.7, king: an(), guard: an(), open: an(), minus: an(), kami: an() };
  // Zusatzregeln (2.33). Mit „Vier Runden“ gibt es keine Zielpunkte. Eigener Zufall, die alten Regeln fallen wie vorher
  const eigen = rngF(77_000 + g);
  const neu = { among: eigen() < 0.5, fifth: eigen() < 0.5, rounds: eigen() < 0.3 };
  const rules = { seats: Math.max(4, n), turnSecs: 20, cb: { ...cb, ...neu, target: an() ? 50 : 100 } };
  assert.equal(act(st, 'h', { type: 'rules', rules }, rng), null);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  st.players.forEach((p, i) => {
    if (i && rng() < 0.3) p.bot = true;
  });
  assert.equal(act(st, 'h', { type: 'start' }, rng), null);
  return st;
}

/** Schnappen, meist mit einer Karte, die passt (gut gemerkt), manchmal geraten. Auch mit einer eben überdeckten */
function schnapp(st: State, pid: string, rng: Rng): Action | null {
  const C = st.cb!;
  const top = rng() < 0.7 ? C.pile.at(-1) : (C.pile.at(-2) ?? C.pile.at(-1));
  const to = st.rules.cb.steal && rng() < 0.6 ? pick(Object.keys(C.P), rng) : pid;
  const row = C.P[to];
  if (!top || !row?.length) return null;
  const treffer = row.filter((s) => cbVal(s.c) === cbVal(top));
  if (!treffer.length && rng() < 0.9) return null;
  const id = pick(treffer.length ? treffer : row, rng).id;
  if (to === pid) return { type: 'cbsnap', id, top };
  const give = C.P[pid].length ? pick(C.P[pid], rng).id : undefined;
  return { type: 'cbsnap', id, top, to, give };
}

/** Ein Zug der Person am Zug (oder Ansehen), der gehen muss */
function zug(st: State, pid: string, rng: Rng): Action {
  const C = st.cb!;
  const row = C.P[pid];
  if (st.phase === 'peek') {
    const ids = row.map((s) => s.id).sort(() => rng() - 0.5);
    return { type: 'cblook', ids: ids.slice(0, 2) };
  }
  const andere = st.players.filter((p) => p.id !== pid && C.P[p.id]?.length && !(st.rules.cb.guard && C.cabo === p.id));
  const eins = row.length ? pick(row, rng).id : -1;
  if (C.power) {
    const to = andere.length ? pick(andere, rng).id : '';
    const oid = to ? pick(C.P[to], rng).id : -1;
    if (rng() < 0.1) return { type: 'cbskip' };
    if (C.power.look)
      return rng() < 0.6 && !cbWhyNot(st, pid, { type: 'cbtrade' }) ? { type: 'cbtrade' } : { type: 'cbskip' };
    if (C.power.kind === 'peek' && row.length) return { type: 'cbpeek', id: eins };
    if (C.power.kind === 'spy' && to) return { type: 'cbspy', to, id: oid };
    const zwei = andere.filter((p) => p.id !== to);
    if (C.power.kind === 'swap' && st.rules.cb.among && to && zwei.length && rng() < 0.5) {
      const from = pick(zwei, rng).id;
      return { type: 'cbblind', from, id: pick(C.P[from], rng).id, to, oid };
    }
    if (C.power.kind === 'swap' && to && row.length) return { type: 'cbblind', id: eins, to, oid };
    if (C.power.kind === 'king' && to && row.length) return { type: 'cbking', id: eins, to, oid };
    return { type: 'cbskip' };
  }
  if (C.hold) {
    const gleiche = row.filter((s) => cbVal(s.c) === cbVal(row.find((x) => x.id === eins)!.c));
    if (gleiche.length > 1 && rng() < 0.7) return { type: 'cbswap', ids: gleiche.map((s) => s.id) };
    if (row.length > 1 && rng() < 0.05) return { type: 'cbswap', ids: row.slice(0, 2).map((s) => s.id) };
    if (row.length && (C.hold.from === 'pile' || rng() < 0.4)) return { type: 'cbswap', ids: [eins] };
    return { type: 'cbdiscard' };
  }
  if (!C.cabo && rng() < 0.04) return { type: 'cbcabo' };
  if (row.length && rng() < 0.3)
    return rng() < 0.5 ? { type: 'cbdraw', from: 'pile', into: [eins] } : { type: 'cbdraw', from: 'pile' };
  return { type: 'cbdraw', from: 'deck' };
}

/** Irgendetwas Unsinniges oder zu Spätes vom Netz */
function unsinn(st: State, rng: Rng): Action {
  const ids = [...Object.values(st.cb!.P).flatMap((r) => r.map((s) => s.id)), 999, -1];
  const wer = [...st.players.map((p) => p.id), 'x', '__proto__', undefined];
  const types = 'cblook cbsnap cbdraw cbcabo cbswap cbdiscard cbpeek cbspy cbblind cbking cbtrade'.split(' ');
  return {
    type: pick(types, rng),
    id: pick(ids, rng),
    oid: pick(ids, rng),
    ids: [pick(ids, rng), pick(ids, rng)],
    to: pick(wer, rng),
    give: pick([...ids, undefined], rng),
    from: pick(['deck', 'pile', ...wer], rng),
    top: pick([st.cb!.pile.at(-1), 'H2', undefined], rng),
  } as unknown as Action;
}

/** Uhr abgelaufen, wie autoMove in src/net/clock.ts */
function ablauf(st: State, pid: string, rng: Rng, nach: (n: number) => void): void {
  const peek = st.phase === 'peek';
  const from = st.n;
  const t0 = st.cb!.t;
  noteTimeout(st, pid);
  for (let i = 0; i < 12; i++) {
    const n = st.n;
    const a = botDecide(viewFor(st, pid, true), rng, 'normal');
    if (!a || act(st, pid, a, rng, true)) fallbackMove(st, pid, rng);
    nach(n);
    if (peek || st.phase !== 'play' || st.cb!.t !== t0) break;
  }
  countTimeout(st, pid, from, peek);
}

const lage = (st: State): string => `${st.games}|${st.round}`;

/** Nach jeder Aktion fortschreiben, wer was gesehen hat. `n`: Verlauf davor */
function merken(st: State, G: Gesehen, n: number): void {
  const C = st.cb!;
  if (G.key !== lage(st)) Object.assign(G, { key: lage(st), pub: new Set(), priv: {}, ruf: null });
  C.pile.forEach((c) => G.pub.add(c));
  const karte = (id: number): Card | undefined =>
    Object.values(C.P)
      .flat()
      .find((s) => s.id === id)?.c;
  Object.values(C.P)
    .flat()
    .forEach((s) => s.up && G.pub.add(s.c));
  if (C.hold) (C.hold.from === 'pile' ? G.pub : (G.priv[C.hold.by] ??= new Set())).add(C.hold.c);
  for (const e of st.log) {
    if (e.n <= n) continue;
    if (e.k === 'cbsnap') G.pub.add(e.c);
    if (e.k === 'cbcabo') G.ruf = C.t - 1;
    if (e.k === 'cbdraw' && e.c) G.pub.add(e.c);
    // Was jemand mit einer Aktion ansieht, prüft der Test an den Plätzen, die im Verlauf stehen
    const ids =
      e.k === 'cblook' ? e.ids : e.k === 'cbpeek' || e.k === 'cbspy' ? [e.id] : e.k === 'cbking' ? [e.id, e.oid] : [];
    ids?.forEach((id) => {
      const c = karte(id as number);
      if (c) (G.priv[e.p!] ??= new Set()).add(c);
    });
  }
}

function pruefe(st: State, G: Gesehen): void {
  const C = st.cb as CbState;
  const slots = Object.entries(C.P).flatMap(([owner, r]) => r.map((s) => ({ ...s, owner })));
  const all = [...C.deck, ...C.pile, ...slots.map((s) => s.c), ...(C.hold ? [C.hold.c] : [])];
  assert.equal(all.length, 52 * C.decks, 'Kartenzahl');
  assert.equal(new Set(all).size, all.length, 'doppelte Karte');
  assert.equal(new Set(slots.map((s) => s.id)).size, slots.length, 'doppelte Platz-ID');
  for (const [pid, know] of Object.entries(C.know))
    for (const [id, k] of Object.entries(know)) {
      const s = slots.find((x) => x.id === Number(id));
      assert.ok(s, `${pid} weiß etwas über einen Platz, den es nicht gibt`);
      assert.equal(k.c, s.c, `${pid} merkt sich eine falsche Karte`);
      assert.ok(G.pub.has(k.c) || G.priv[pid]?.has(k.c), `${pid} weiß etwas, das dort niemand gesehen hat`);
    }
  if (st.phase !== 'play' && st.phase !== 'peek') return;
  // Fremdes bleibt geheim: Jede verdeckte Karte in der Ansicht hat diese Person selbst gesehen
  const zu = [...C.deck, ...slots.filter((s) => !s.up).map((s) => s.c), ...(C.hold ? [C.hold.c] : [])];
  const seit = st.log.filter((e) => e.k === 'cbdeal').at(-1)?.n ?? 0;
  for (const p of st.players) {
    const v = viewFor(st, p.id);
    if (!p.bot) assert.equal(v.cb!.know, undefined, 'Mensch bekommt Wissen');
    const text = JSON.stringify({
      ...v,
      last: (v.last?.n ?? 0) < seit ? null : v.last,
      log: v.log.filter((e) => e.n >= seit),
    });
    for (const c of zu)
      if (text.includes(`"${c}"`)) assert.ok(G.pub.has(c) || G.priv[p.id]?.has(c), `${p.id} sieht ${c}`);
  }
  if (st.phase !== 'play') return;
  // Wer dran ist, kommt weiter: mit dem Ersatzzug und mit der KI
  const id = st.players[st.turn]?.id;
  assert.ok(id && C.P[id], 'niemand dran');
  assert.ok(C.deck.length || C.hold || C.power, 'Stapel leer und die Runde läuft noch');
  for (const wer of ['ersatz', 'ki'] as const) {
    const k = structuredClone(st);
    const rng = rngF(st.n);
    for (let i = 0; i < 6 && k.phase === 'play' && k.cb!.t === C.t; i++) {
      if (wer === 'ersatz') cbAuto(k, id, rng);
      else {
        const a = botDecide(viewFor(k, id, true), rng, 'normal');
        assert.ok(a, 'KI weiß nichts zu tun');
        assert.equal(act(k, id, a, rng), null, `KI-Zug ${a.type} abgelehnt`);
      }
    }
    assert.ok(k.phase !== 'play' || k.cb!.t !== C.t, `${wer}: ${id} hängt fest`);
  }
}

/** Rundenende noch einmal von Hand gerechnet */
function wertung(st: State, G: Gesehen, vorher: Record<string, number>, resets: string[]): void {
  const r = st.result as CaboResult;
  const C = st.cb!;
  const wert = (c: Card): number => (cbVal(c) === 0 && st.rules.cb.minus ? -1 : cbVal(c));
  const sum = (id: string): number => C.P[id].reduce((s, x) => s + wert(x.c), 0);
  const kami = (id: string): boolean =>
    !!st.rules.cb.kami &&
    C.P[id]
      .map((s) => cbVal(s.c))
      .sort((a, b) => a - b)
      .join() === '12,12,13,13';
  const ids = Object.keys(C.P);
  const wenig = Math.min(...ids.map(sum));
  for (const id of ids) {
    const soll = ids.some(kami)
      ? kami(id)
        ? 0
        : 50
      : id !== C.cabo
        ? sum(id)
        : sum(id) === wenig
          ? Math.min(0, sum(id))
          : sum(id) + 10;
    assert.equal(r.scores[id], soll, 'Punkte der Runde');
    const roh = vorher[id] + soll;
    assert.equal(
      st.players.find((p) => p.id === id)!.cbp,
      roh === 100 && !resets.includes(id) && !st.rules.cb.rounds ? 50 : roh,
      'Gesamtstand',
    );
  }
  const schluss = st.rules.cb.rounds ? st.round >= 4 : st.players.some((p) => (p.cbp ?? 0) > st.rules.cb.target);
  assert.equal(st.phase, schluss ? 'over' : 'end', 'Partieende');
  const fuenf = st.rules.cb.fifth && !schluss && r.caller && r.ok === false ? r.caller : undefined;
  assert.equal(C.five, fuenf, 'Merker für fünf Karten');
  // Nach dem Ruf sind alle anderen genau einmal dran, außer der Stapel ist vorher leer
  if (C.cabo && C.deck.length) assert.equal(C.t - G.ruf!, st.players.length, 'Züge nach dem Ruf');
  if (!C.cabo) assert.equal(C.deck.length, 0, 'Runde endet ohne Ruf und mit Stapel');
}

it(`${PARTIEN} Partien mit allen Hausregeln, Gehen, Kommen, Schnappen und Uhr`, () => {
  const stat = {
    zuege: 0,
    schnapp: 0,
    daneben: 0,
    karenz: 0,
    fremd: 0,
    ohne: 0,
    geht: 0,
    kommt: 0,
    neu: 0,
    uhr: 0,
    leer: 0,
    unsinn: 0,
    laden: 0,
    fremdtausch: 0,
    fuenf: 0,
    viererschluss: 0,
  };
  for (let g = 0; g < PARTIEN; g++) {
    const rng = rngF(31_000 + g);
    let st = tisch(g, rng);
    const G: Gesehen = { key: '', pub: new Set(), priv: {}, ruf: null };
    merken(st, G, 0);
    let schritte = 0;
    let gast = 0;
    const spur: string[] = [];
    try {
      while (st.phase !== 'over') {
        assert.ok(schritte++ < 6000, 'Partie endet nicht');
        zeit += rng() < 0.7 ? Math.floor(rng() * 700) : 3000;
        if (st.phase === 'end') {
          const five = st.cb!.five;
          st.players.forEach((p) => act(st, p.id, { type: 'ready' }, rng));
          if (st.phase === 'end') act(st, st.host, { type: 'force' }, rng);
          for (const [id, row] of Object.entries(st.cb!.P)) assert.equal(row.length, id === five ? 5 : 4, 'Austeilen');
          if (five) stat.fuenf++;
          merken(st, G, st.n);
          continue;
        }
        const n = st.n;
        const vorher = Object.fromEntries(st.players.map((p) => [p.id, p.cbp ?? 0]));
        const resets = [...st.cb!.resets];
        const w = rng();
        const wer = pick(st.players, rng);
        if (w < 0.02 && !wer.bot && wer.id !== st.host) {
          spur.push(`${wer.id} geht`);
          quitPlayer(st, wer.id, rng);
          stat.geht++;
        } else if (w < 0.06 && wer.bot) {
          if (wer.left && rng() < 0.5) {
            spur.push(`${wer.id} zurück`);
            reclaimSeat(st, wer.id);
            stat.kommt++;
          } else {
            spur.push(`${wer.id} übernommen`);
            takeSeat(st, wer.id, `Neu${++gast}`);
            G.priv[wer.id] = new Set();
            stat.neu++;
          }
        } else if (w < 0.09) {
          const ids = clockTurn(st).ids;
          if (ids.length) {
            const id = pick(ids, rng);
            spur.push(`Uhr ${id}`);
            ablauf(st, id, rng, (vor) => merken(st, G, vor));
            stat.uhr++;
          }
        } else if (w < 0.11) {
          spur.push('laden');
          st = JSON.parse(JSON.stringify(st)) as State;
          stat.laden++;
        } else if (w < 0.17) {
          const a = unsinn(st, rng);
          const alt = JSON.stringify(st);
          const code = cbWhyNot(viewFor(st, wer.id), wer.id, a)?.e;
          const err = act(st, wer.id, a, rng);
          spur.push(`${wer.id} ${JSON.stringify(a)}`);
          if (err) {
            assert.equal(JSON.stringify(st), alt, 'abgelehnt und doch etwas geändert');
            assert.equal(code, err.e, 'Grund am Tisch und beim Gastgeber verschieden');
            stat.unsinn++;
          } else if (code) assert.equal(code, 'cb.snapLate', 'Tisch sperrt, was geht');
        } else {
          let a = st.phase === 'play' && st.rules.cb.snap && rng() < 0.4 ? schnapp(st, wer.id, rng) : null;
          let id = wer.id;
          if (!a) {
            const dran = st.phase === 'peek' ? st.players.filter((p) => !p.ready) : [st.players[st.turn]];
            id = pick(dran, rng).id;
            const ki = st.players.find((p) => p.id === id)!.bot && rng() < 0.7;
            a = (ki ? botDecide(viewFor(st, id), rng, 'normal') : null) ?? zug(st, id, rng);
          }
          const pile = st.cb!.pile.length;
          const spaet = a.type === 'cbsnap' && a.top !== undefined && a.top !== st.cb!.pile.at(-1);
          const code = cbWhyNot(viewFor(st, id), id, a)?.e;
          const err = act(st, id, a, rng);
          spur.push(`${id} ${JSON.stringify(a)} ${err?.e ?? ''}`);
          if (a.type !== 'cbsnap') assert.equal(err, null, `${a.type} abgelehnt`);
          if (!spaet || code !== 'cb.snapLate') assert.equal(code, err?.e, 'Tisch und Gastgeber uneins');
          if (!err) {
            stat.zuege++;
            if (a.type === 'cbblind' && a.from) stat.fremdtausch++;
            const e = st.log.filter((x) => x.k === 'cbsnap' && x.n > n).at(-1);
            if (e?.k === 'cbsnap') {
              if (e.ok) assert.ok(st.cb!.pile.length > pile);
              stat[e.ok ? 'schnapp' : 'daneben']++;
              if (spaet) stat.karenz++;
              if (e.to) stat.fremd++;
            }
          }
        }
        merken(st, G, n);
        if (Object.values(st.cb!.P).some((r) => !r.length)) stat.ohne++;
        pruefe(st, G);
        if (st.phase === 'end' || st.phase === 'over') {
          if (!st.cb!.deck.length) stat.leer++;
          wertung(st, G, vorher, resets);
          if (st.phase === 'over' && st.rules.cb.rounds) stat.viererschluss++;
        }
      }
    } catch (e) {
      const cb = JSON.stringify({ regeln: st.rules.cb, hold: st.cb?.hold, power: st.cb?.power, P: st.cb?.P });
      throw new Error(`Partie ${g}: ${(e as Error).message}\n${spur.slice(-14).join('\n')}\n${cb}`, { cause: e });
    }
  }
  console.log('Spicker-Zufall', stat);
  // Die Lagen, um die es geht, kamen wirklich vor
  for (const [k, x] of Object.entries(stat)) expect(x, k).toBeGreaterThan(2);
}, 180_000);
