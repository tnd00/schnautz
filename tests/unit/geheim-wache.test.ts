/*
 * Wächter für das, was der Gastgeber verschickt (viewFor in src/game/view.ts): Keine Ansicht verrät etwas, das ihr Platz
 * nicht wissen darf, auch wenn der Tisch es nie zeichnet. Pasch fehlt, dort liegt alles offen.
 * 1. Tausch: Sind alle Karten vertauscht, die dem Platz verborgen sind, bleibt seine Ansicht Zeichen für Zeichen gleich,
 *    ebenso, wer die Uhr hat.
 * 2. Zug: Derselbe Zug in beiden Welten sieht für ihn bis auf die Kartenwerte gleich aus (Zähler, Fenster, wer dran
 *    ist), außer der Zug deckt Karten auf (OPENS). Um die Werte kümmern sich 1 und 3.
 * 3. Verlauf und `last`: Jede Karte darin liegt für ihn auch auf dem Tisch, außer der Eintrag deckt sie auf (SHOWN).
 */
import { expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { clockTurn } from '../../src/game/clock';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, GameKind, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
const CARD = /^[SHDC](?:\d+|[ABDK])(?::2)?$/;
/** Züge, die eine verdeckte Karte offen auf den Tisch legen, das Ergebnis darf also davon abhängen */
const OPENS = 'shplay shthrow shbomb shblind shtry shready dkattack dkdefend dktransfer cbdiscard cbswap cbsnap'.split(
  ' ',
);
/** Einträge, die eine Karte zeigen, die im selben Zug schon wieder weg sein kann (verbrannt, geschlagen, daneben) */
const SHOWN = 'shstart shplay shthrow shbomb shblindfail dkattack dkdefend dktransfer cbsnap'.split(' ');

function cards(x: unknown, out: Card[] = []): Card[] {
  if (typeof x === 'string') {
    if (CARD.test(x)) out.push(x as Card);
  } else if (x && typeof x === 'object') Object.values(x).forEach((y) => cards(y, out));
  return out;
}

/** Vertauscht alle Karten, die `pid` jetzt nicht kennen darf */
function shuffleHidden(st: State, pid: string, rng: () => number): void {
  const at: { c: Card; set: (c: Card) => void }[] = [];
  const pile = (a: Card[] | null | undefined, from = 0): void =>
    a?.forEach((c, i) => i >= from && at.push({ c, set: (x) => (a[i] = x) }));
  const others = (P: Record<string, Card[]>): void => Object.entries(P).forEach(([id, h]) => id !== pid && pile(h));
  if (st.game === 'schnautz') {
    [st.deck, st.discard, st.spare].forEach((a) => pile(a));
    others(st.hands);
  } else if (st.sh) {
    pile(st.sh.deck);
    Object.values(st.sh.P).forEach((p) => pile(p.down));
    others(Object.fromEntries(Object.entries(st.sh.P).map(([id, p]) => [id, p.hand])));
  } else if (st.dk) {
    // Die erste Karte ist der offene Trumpf
    pile(st.dk.deck, 1);
    others(st.dk.P);
  } else if (st.cb) {
    const C = st.cb;
    const known = (C.reveal[pid]?.items ?? []).map((x) => x.slot);
    pile(C.deck);
    Object.values(C.P)
      .flat()
      .forEach((s) => !s.up && !known.includes(s.id) && at.push({ c: s.c, set: (x) => (s.c = x) }));
    const h = C.hold;
    if (h && h.by !== pid && h.from === 'deck') at.push({ c: h.c, set: (x) => (h.c = x) });
  }
  const pool = at.map((x) => x.c);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  at.forEach((x, i) => x.set(pool[i]));
}

/** Was sich für `pid` zwischen zwei Welten unterscheidet, mit `mask` ohne die Werte der Karten */
function differs(a: State, b: State, pid: string, mask = false): string[] {
  const text = (v: unknown): string =>
    JSON.stringify(v, (_, y: unknown) => (mask && typeof y === 'string' && CARD.test(y) ? '*' : y));
  const [x, y] = [viewFor(a, pid), viewFor(b, pid)] as unknown as Record<string, unknown>[];
  const out = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => text(x[k]) !== text(y[k]));
  return JSON.stringify(clockTurn(a)) === JSON.stringify(clockTurn(b)) ? out : [...out, 'Uhr'];
}

const onTable = (v: View): Card[] => cards({ ...v, log: 0, last: 0 });

function table(game: GameKind, g: number, rng: () => number): State {
  const bit = (i: number): boolean => !!((g >> i) & 1);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game }, rng);
  const rules = {
    seats: 8,
    sh: { four: bit(0), cut: bit(1), nine: bit(1), luck: !bit(2) },
    dk: { transfer: bit(0) },
    cb: { snap: !bit(0), steal: !bit(1), king: bit(0), guard: bit(1), open: !bit(2), minus: bit(1) },
  };
  act(st, 'h', { type: 'rules', rules } as Action, rng);
  for (let i = 1; i < 2 + (g % (game === 'durak' ? 5 : 7)); i++) addPlayer(st, IDS[i], `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return st;
}

it.each(['schnautz', 'shithead', 'durak', 'cabo'] as const)('%s: keine Ansicht verrät Verdecktes', (game) => {
  const found = new Set<string>();
  let [still, moved, shown] = [0, 0, 0];
  for (let g = 0; g < (game === 'schnautz' ? 70 : 14); g++) {
    const rng = rngF(1000 + g * 7);
    const pick = rngF(5 + g);
    const any = <T>(a: T[]): T => a[Math.floor(pick() * a.length)];
    const st = table(game, g, rng);
    for (let step = 0; step < 250 && st.phase !== 'end' && st.phase !== 'over'; step++) {
      const ids = st.players.map((p) => p.id);
      const pid = any(ids);
      const other = structuredClone(st);
      shuffleHidden(other, pid, pick);
      still++;
      differs(st, other, pid).forEach((k) => found.add(`${st.phase}: ${k}`));

      const before = viewFor(st, pid);
      const first = any(ids.map((_, i) => i));
      let a: Action | null = null;
      for (let i = 0; i < ids.length && !a; i++) {
        const by = ids[(first + i) % ids.length];
        const want = botDecide(viewFor(st, by, true), rng, 'normal');
        if (!want || act(st, by, want, rngF(step)) !== null) continue;
        a = want;
        if (OPENS.includes(a.type) || act(other, by, a, rngF(step)) !== null) continue;
        if ([st, other].some((w) => w.phase === 'end' || w.phase === 'over')) continue;
        moved++;
        differs(st, other, pid, true).forEach((k) => found.add(`nach ${want.type}: ${k}`));
      }
      // Das 4er-Fenster gibt am echten Tisch die Oberfläche des Gastgebers frei, sobald die Animation durch ist
      const win = st.sh?.win;
      if (!a && win?.lock) act(st, 'h', { type: 'shunlock', id: win.id }, rng);
      else expect(a, `${game} ${g} hängt in Schritt ${step}`).not.toBeNull();
      if ((st.phase as State['phase']) === 'end' || (st.phase as State['phase']) === 'over') break;

      const now = viewFor(st, pid);
      const open = [...onTable(before), ...onTable(now)];
      const n0 = before.log.at(-1)?.n ?? 0;
      const news = now.log.filter((e) => e.n > n0 && !SHOWN.includes(e.k)) as { k: string }[];
      if (now.last && now.last.n !== before.last?.n && !SHOWN.includes(now.last.k)) news.push(now.last);
      for (const e of news)
        for (const c of cards(e)) {
          shown++;
          if (!open.includes(c)) found.add(`Eintrag ${e.k}`);
        }
      st.log = st.log.slice(-20);
    }
  }
  expect([...found]).toEqual([]);
  // Ohne diese Zahlen könnte der Test grün sein, weil er nichts geprüft hat
  expect(still).toBeGreaterThan(300);
  expect(moved).toBeGreaterThan(game === 'durak' || game === 'shithead' ? 20 : 300);
  if (game === 'schnautz' || game === 'cabo') expect(shown).toBeGreaterThan(300);
});
