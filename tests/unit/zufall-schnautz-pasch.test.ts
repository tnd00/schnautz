/*
 * Schnautz und Pasch im Zufall mit allem, was am Tisch dazwischenkommt: Leute gehen, kommen zurück, übernehmen Plätze,
 * brechen weg, lassen die Uhr ablaufen, geben den Gastgeber weiter, laden neu, brechen ab und spielen weiter. Mehrere
 * Partien je Tisch, 2 bis 8 Leute, alle Hausregeln. Nach jedem Schritt rechnet der Test selbst nach (Werte, Leben, Punkte,
 * Plätze, wer dran ist) und nimmt dafür nichts aus src/game/schnautz.ts oder src/game/pasch.ts.
 */
import { strict as assert } from 'node:assert';
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act, fallbackMove } from '../../src/game/actions';
import { clockTurn, countTimeout, noteTimeout } from '../../src/game/clock';
import { paDropsFor } from '../../src/game/drop/pasch';
import { szDropsFor } from '../../src/game/drop/schnautz';
import { quitPlayer } from '../../src/game/flow';
import { szResult } from '../../src/game/games';
import { paWhyNot } from '../../src/game/pasch';
import { szWhyNot, type SzMove } from '../../src/game/schnautz';
import { handHost, seatGuest } from '../../src/game/seats';
import { addPlayer, migrate, newState } from '../../src/game/state';
import type { Action, GameKind, LogEntry, PaField, Player, Rng, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { rngF } from './helpers';

/** Mehr Tische für eine lange Suche: JAGD=10 */
const MAL = Number(process.env.JAGD ?? 1);
const zahl: Record<string, number> = {};
/** Lage getroffen. Mit Bedingung zählt nur, was wahr ist, auch `undefined` heißt nein */
const tick = (k: string, ...wahr: unknown[]): void => {
  if (wahr.every(Boolean)) zahl[k] = (zahl[k] ?? 0) + 1;
};
/** „Grün“ zählt nur, wenn die Lagen auch vorkamen */
const kamVor = (...lagen: string[]): void => expect(lagen.filter((k) => !zahl[k])).toEqual([]);
/** Stand vor dem Zug, ohne den Verlauf (das meiste am Kopieren, `n` reicht) */
const copy = (st: State): State => structuredClone({ ...st, log: [] });
const dran = (st: State): Player => st.players[st.phase === 'choose' ? st.dealer : st.turn];
/** Einträge seit `n`. Der Verlauf ist gekappt, deshalb nach jedem Schritt lesen */
const neu = (st: State, n: number): LogEntry[] => st.log.filter((e) => e.n > n);

class Tisch {
  st: State;
  /** Wie viele schon kamen, für neue Platz-IDs */
  k = 0;
  constructor(
    game: GameKind,
    readonly g: number,
    /** Karten und Würfel */
    readonly rng: Rng,
    /** Wer was tut */
    readonly pick: Rng,
    rules: object,
  ) {
    this.st = newState('h-00000000000a', 'Host');
    const n = 2 + (g % 7);
    this.tut(this.st.host, { type: 'game', game });
    this.tut(this.st.host, { type: 'rules', rules: { ...rules, seats: n, fill: g % 2 === 0 } } as Action);
    const leute = g % 2 ? n : 1 + this.zug(n);
    for (let i = 1; i < leute; i++) assert.equal(addPlayer(this.st, this.id(), `Gast ${i}`), null);
    this.tut(this.st.host, { type: 'start' });
    assert.equal(this.st.players.length, n);
  }
  zug = (n: number): number => Math.floor(this.pick() * n);
  einer = <T>(a: readonly T[]): T => a[this.zug(a.length)];
  id = (): string => `p-${String(++this.k).padStart(12, '0')}`;
  tut(pid: string, a: Action): void {
    const r = act(this.st, pid, a, this.rng);
    assert.equal(r, null, `${JSON.stringify(a)} von ${pid}: ${JSON.stringify(r)}`);
  }

  /** Was am Tisch neben dem Zug passieren kann. Karten und Punkte ändert es nie, außer die Uhr zieht */
  unruhe(): void {
    const st = this.st;
    const w = this.pick();
    const gast = this.einer(st.players);
    const amZug = st.phase === 'play' || st.phase === 'choose' ? dran(st) : null;
    if (w < 0.25) {
      // Gern genau die Person, auf die alle warten
      const p = amZug && this.pick() < 0.5 ? amZug : gast;
      if (p.id === st.host || p.bot) return;
      tick('geht');
      tick(`geht am Zug (${st.phase})`, p === amZug);
      tick(`geht im ${st.pa?.s?.k === 'open' ? 'Anwürfeln' : 'Stechen'}`, st.pa?.s);
      quitPlayer(st, p.id, this.rng);
    } else if (w < 0.55) {
      const weg = st.players.filter((p) => p.bot && p.left);
      const alt = weg.length && this.pick() < 0.5 ? this.einer(weg) : null;
      const frei = st.players.some((p) => p.bot);
      const r = seatGuest(st, this.id(), alt?.name ?? `Neu ${this.k}`);
      assert.equal('id' in r, frei || st.players.some((p) => !p.bot && !p.online && p.name === alt?.name));
      if ('id' in r) {
        tick(alt ? 'kommt zurück' : 'übernimmt');
        assert.ok(!st.players.find((p) => p.id === r.id)?.bot);
        tick('übernimmt am Zug', amZug?.id === r.id);
        tick('übernimmt oder kommt zurück beim Stechen', st.pa?.s && !st.pa.s.k && st.pa.s.ids.includes(r.id));
      }
    } else if (w < 0.7) {
      if (gast.id !== st.host && !gast.bot) gast.online = !gast.online;
    } else if (w < 0.8) {
      const p = st.players.find((x) => x.id !== st.host && !x.bot && x.online);
      if (!p) return;
      assert.equal(handHost(st, st.host, p.id), null);
      tick('Gastgeber weitergegeben');
    } else if (w < 0.9) {
      // Neu geladen: derselbe Stand, auch durch die Prüfung bei der Übergabe
      const vorher = JSON.stringify(st);
      this.st = JSON.parse(vorher) as State;
      migrate(this.st);
      assert.equal(JSON.stringify(this.st), vorher, 'Neuladen ändert den Stand');
      assert.ok(sanitizeState(this.st), 'Übergabe verwirft den Stand');
      assert.equal(JSON.stringify(this.st), vorher, 'Übergabe ändert den Stand');
      for (const p of this.st.players) {
        const v = JSON.parse(JSON.stringify(viewFor(this.st, p.id)));
        const s = JSON.stringify(v);
        assert.ok(sanitizeView(v), 'Gast verwirft die Ansicht');
        assert.equal(JSON.stringify(v), s, 'Gast bereinigt die Ansicht');
      }
    } else if (w < 0.92) {
      this.tut(st.host, { type: 'restart' });
      tick('mitten in der Partie neu gestartet');
    } else this.uhr();
  }

  /** Die Uhr läuft ab, wie in src/net/clock.ts, manchmal lehnt der Tisch den Zug der KI ab und der Ersatzzug kommt */
  uhr(): void {
    const st = this.st;
    const [id] = clockTurn(st).ids;
    if (!id) return;
    assert.equal(id, dran(st).id);
    const from = st.n;
    const ganz = st.pa?.t;
    const key = clockTurn(st).key;
    noteTimeout(st, id);
    for (let i = 0; i < 12; i++) {
      const a = this.pick() < 0.7 ? botDecide(viewFor(st, id, true), this.pick, 'normal') : null;
      if (!a || act(st, id, a, this.rng, true)) fallbackMove(st, id, this.rng);
      if (ganz === undefined || st.phase !== 'play' || st.pa?.t !== ganz || dran(st).id !== id) break;
    }
    countTimeout(st, id, from, false);
    assert.notEqual(clockTurn(st).key, key, 'nach dem Ablauf liefe dieselbe Uhr weiter');
    tick('Uhr abgelaufen');
    tick('weg nach drei Abläufen', st.players.find((p) => p.id === id)?.away);
  }

  /** Rundenende und Partieende: bereit, Revanche, der Gastgeber wartet nicht. false heißt, der Tisch ist fertig */
  weiter(partien: number): boolean {
    const st = this.st;
    if (st.phase === 'over' && st.games >= partien) return false;
    const [phase, games, round] = [st.phase, st.games, st.round];
    const los = (): boolean => st.phase !== phase || st.games !== games || st.round !== round;
    if (phase === 'over' && this.pick() < 0.5 && st.rematch?.can.length) {
      const id = this.einer(st.rematch.can);
      this.tut(id, { type: 'rematch', bot: true });
      tick('Revanche');
    }
    if (this.pick() < 0.3) this.unruhe();
    if (this.st !== st) return this.weiter(partien);
    for (const p of st.players) if (!los() && this.pick() < 0.9) this.tut(p.id, { type: 'ready' });
    if (!los()) this.tut(st.host, { type: 'force' });
    assert.ok(los(), `nach ${phase} geht es nicht weiter`);
    return true;
  }
}

/** Plätze, Zähler und Abend passen zum eigenen Ergebnis `platz` */
function ende(st: State, vorher: State, platz: Map<string, number>): void {
  const erste = [...platz].filter(([, x]) => x === 1);
  assert.equal(erste.length, 1, 'genau ein Sieger');
  const [sieger] = erste[0];
  assert.equal(st.winner, sieger);
  assert.equal(st.reigns?.[st.game]?.win, sieger);
  assert.deepEqual(new Map(st.prev?.rk.map(([id, p]) => [id, p])), platz, 'Wertung');
  assert.deepEqual(
    st.prev?.rk.map(([, p]) => p),
    [...platz.values()].sort((a, b) => a - b),
  );
  for (const p of st.players) {
    const alt = vorher.players.find((x) => x.id === p.id);
    assert.ok(alt);
    const eins = p.id === sieger ? 1 : 0;
    assert.equal(p.wins, alt.wins + eins);
    assert.equal(p.stats?.[st.game]?.games, (alt.stats?.[st.game]?.games ?? 0) + 1);
    assert.equal(p.stats?.[st.game]?.wins, (alt.stats?.[st.game]?.wins ?? 0) + eins);
  }
  assert.equal(st.rematch?.game, st.games);
  assert.ok(!st.rematch.can.includes(sieger), 'der Sieger darf nicht fordern');
  tick('Duell gewertet', st.rematchDuel?.res);
}

/* Schnautz */

const WERT: Record<string, number> = { 7: 7, 8: 8, 9: 9, 10: 10, B: 10, D: 10, K: 10, A: 11 };
function wert(h: readonly string[], feuer: boolean): number {
  if (new Set(h.map((c) => c.slice(1))).size === 1) return feuer && h[0].slice(1) === 'A' ? 33 : 30.5;
  return Math.max(...[...'CSHD'].map((f) => h.filter((c) => c[0] === f).reduce((a, c) => a + WERT[c.slice(1)], 0)));
}

/** Eigene Buchführung einer Runde */
interface Runde {
  leben: Map<string, number>;
  raus: Map<string, number>;
  klopfer: string | null;
  /** Wer nach dem Klopfen schon dran war */
  danach: string[];
  schieben: number;
}

function szPruefe(st: State): void {
  const dabei = st.players.filter((p) => !p.out);
  const karten = [...st.deck, ...st.discard, ...st.middle, ...(st.spare ?? []), ...Object.values(st.hands).flat()];
  assert.equal(karten.length, 32);
  assert.equal(new Set(karten).size, 32, 'Karte doppelt');
  if (st.phase === 'over') assert.equal(dabei.length, 1);
  else assert.ok(dabei.length > 1, 'es spielt nur noch einer');
  st.players.forEach((p) => assert.ok(p.lives >= 0 && p.lives <= st.rules.lives && (!p.out || p.lives === 0)));
  if (st.phase !== 'choose' && st.phase !== 'play') return;
  assert.deepEqual(new Set(Object.keys(st.hands)), new Set(dabei.map((p) => p.id)), 'Blatt ohne Platz im Spiel');
  Object.values(st.hands).forEach((h) => assert.equal(h.length, 3));
  assert.equal(st.middle.length, st.phase === 'play' ? 3 : 0);
  assert.equal(st.spare?.length ?? 0, st.phase === 'choose' ? 3 : 0);
  const p = dran(st);
  assert.ok(p && !p.out, 'niemand ist dran');
  if (st.phase === 'play')
    dabei.forEach((x) => assert.ok(wert(st.hands[x.id], st.rules.feuer) < 31, '31 oder Feuer liegt unbemerkt'));
}

const SZ_ZUEGE: SzMove[] = ['keep', 'take', 'swap', 'swapAll', 'pass', 'knock'];

/** Was die Oberfläche anbietet (szWhyNot auf der Ansicht), nimmt der Gastgeber an und umgekehrt */
function szAngebot(st: State): void {
  for (const p of st.players) {
    const v = viewFor(copy(st), p.id);
    assert.equal(szDropsFor(v, p.id, { g: 'schnautz', from: 'hand', i: 0 }).length > 0, !szWhyNot(v, p.id, 'swap'));
    for (const m of SZ_ZUEGE) {
      const w = copy(st);
      const r = act(w, p.id, (m === 'swap' ? { type: m, h: 0, m: 0 } : { type: m }) as Action, () => 0.5);
      assert.deepEqual(szWhyNot(v, p.id, m), r, `${m} von ${p.id}`);
    }
  }
}

function szSchritt(t: Tisch, R: Runde, schieber: boolean): void {
  const st = t.st;
  const vorher = copy(st);
  const p = dran(st);
  const w = t.pick();
  let a: Action;
  // Nur wo fast alle schieben, ist der Stapel je leer
  if (st.phase === 'choose') a = { type: t.pick() < 0.5 ? 'keep' : 'take' };
  else if (schieber && w < 0.97) a = { type: 'pass' };
  else if (w < 0.3) a = botDecide(viewFor(st, p.id), t.pick, 'normal')!;
  else if (w < 0.55) a = { type: 'swap', h: t.zug(3), m: t.zug(3) };
  else if (w < 0.62) a = { type: 'swapAll' };
  else a = { type: w < 0.92 || szWhyNot(st, p.id, 'knock') ? 'pass' : 'knock' };
  if (a.type === 'pass' && st.rules.noPass) a = { type: 'swap', h: t.zug(3), m: t.zug(3) };
  // An manchen Tischen tippt außer dem Gastgeber niemand
  const still = t.g % 4 === 1 && p.id !== st.host;
  if ((still || t.pick() < 0.03) && clockTurn(st).ids.length) t.uhr();
  else if (!p.online && t.pick() < 0.5) {
    t.tut(st.host, { type: 'skip' });
    tick('Gastgeber zieht für jemanden, der weg ist');
  } else t.tut(p.id, a);
  szNach(st, vorher, p.id, R);
}

/** Nach einem Zug von `pid`: Klopfen, Schieben, Rundenende und wer jetzt dran ist */
function szNach(st: State, vorher: State, pid: string, R: Runde): void {
  const e = neu(st, vorher.n);
  const zug = e.find((x) => ['swap', 'swapAll', 'pass', 'knock', 'keep', 'take'].includes(x.k));
  assert.equal(zug?.p, pid);
  const dabei = vorher.players.filter((p) => !p.out);
  const naechster = (i: number): number => {
    const n = st.players.length;
    for (let k = 1; k <= n; k++) if (!vorher.players[(i + k) % n].out) return (i + k) % n;
    return -1;
  };
  if (zug.k === 'knock') R.klopfer = pid;
  else if (R.klopfer) R.danach.push(pid);
  if (zug.k === 'pass' && !R.klopfer) R.schieben++;
  else if (zug.k !== 'pass') R.schieben = 0;
  const erneuert = R.schieben === dabei.length;
  assert.equal(
    e.some((x) => x.k === 'renew'),
    erneuert,
    'neue Mitte genau, wenn alle geschoben haben',
  );
  if (erneuert) {
    R.schieben = 0;
    tick('neue Mitte');
    tick('neue Mitte aus der Ablage', vorher.deck.length < 3);
  }
  const res = szResult(st.result);
  if (!res) {
    assert.equal(st.turn, naechster(zug.k === 'keep' || zug.k === 'take' ? vorher.dealer : vorher.turn));
    assert.ok(!R.klopfer || R.danach.length < dabei.length - 1, 'nach dem Klopfen noch ein Zug zu viel');
    return;
  }
  szRunde(st, vorher, R);
}

function szRunde(st: State, vorher: State, R: Runde): void {
  const res = szResult(st.result);
  assert.ok(res);
  const dabei = vorher.players.filter((p) => !p.out).map((p) => p.id);
  const w = new Map(dabei.map((id) => [id, wert(res.hands[id], st.rules.feuer)]));
  const hoch = Math.max(...w.values());
  const tief = Math.min(...w.values());
  const grund = hoch === 33 ? 'feuer' : hoch === 31 ? 'schnautz' : 'knock';
  assert.equal(res.reason, grund);
  if (grund === 'knock') {
    const rest = dabei.filter((id) => id !== R.klopfer);
    assert.deepEqual([...R.danach].sort(), rest.sort(), 'nach dem Klopfen hat jeder genau einen Zug');
    assert.equal(res.by, R.klopfer);
  } else assert.equal(w.get(res.by!), hoch);
  // „Unter 21 zahlt mit“: alle bis 20 und die Schlechtesten darüber, nie das beste Blatt
  const drueber = Math.min(...[...w.values()].filter((x) => x > 20));
  const zahlt = (x: number): boolean => x !== hoch && (x === tief || (st.rules.low21 && (x <= 20 || x === drueber)));
  const verliert = (id: string): boolean => (grund === 'feuer' ? w.get(id) !== 33 : zahlt(w.get(id)!));
  tick('verschiedene Werte zahlen', grund !== 'feuer', new Set(res.losers.map((id) => w.get(id))).size > 1);
  // „Nur einer schwimmt“: Wer schon schwimmt oder untergegangen ist, war vor dieser Runde bei null
  const besetzt = st.rules.oneSwim && (R.raus.size > 0 || [...R.leben.values()].includes(0));
  let raus = 0;
  for (const p of st.players) {
    const alt = R.leben.get(p.id);
    if (alt === undefined || !dabei.includes(p.id)) {
      assert.ok(p.out);
      continue;
    }
    const kostet = !verliert(p.id) ? 0 : grund !== 'feuer' && st.rules.knockDouble && p.id === R.klopfer ? 2 : 1;
    tick('Klopfer verliert doppelt', kostet === 2);
    // Null Leben heißt schwimmen, eins weniger heißt raus
    const sofort = !!besetzt && alt > 0 && alt - kostet <= 0;
    tick('mit dem letzten Leben sofort raus', sofort);
    const jetzt = sofort ? -1 : alt - kostet;
    assert.equal(p.out, jetzt < 0, `${p.id}: ${alt} minus ${kostet}`);
    assert.equal(p.lives, Math.max(0, jetzt));
    assert.equal(res.losers.includes(p.id), kostet > 0);
    if (jetzt < 0) {
      raus++;
      R.raus.set(p.id, st.round);
    }
  }
  tick(`Ende durch ${grund}`);
  tick('beim Austeilen', vorher.phase !== 'play');
  tick('niemand verliert', !res.losers.length);
  tick('mehrere zugleich raus', raus > 1);
  tick('alle bis auf einen zugleich raus', raus > 1 && st.phase === 'over' && raus === dabei.length - 1);
  const leben = st.players.filter((p) => !p.out);
  assert.equal(st.phase, leben.length === 1 ? 'over' : 'end');
  if (st.phase !== 'over') return;
  const runde = (id: string): number => R.raus.get(id) ?? Infinity;
  const ids = st.players.map((p) => p.id);
  ende(st, vorher, new Map(ids.map((id) => [id, 1 + ids.filter((x) => runde(x) > runde(id)).length])));
  assert.deepEqual(
    [...(st.rematch?.can ?? [])].sort(),
    ids.filter((id) => runde(id) === st.round).sort(),
    'fordern darf, wer zuletzt rausflog',
  );
}

function szNeueRunde(st: State): Runde {
  const R: Runde = {
    leben: new Map(st.players.filter((p) => !p.out).map((p) => [p.id, p.lives])),
    raus: new Map(st.players.filter((p) => p.out).map((p) => [p.id, p.outRound!])),
    klopfer: null,
    danach: [],
    schieben: 0,
  };
  return R;
}

describe('Schnautz im Zufall', () => {
  it('jede Karte genau einmal, Leben und Sieger stimmen, niemand hängt', () => {
    // Die zweite Hälfte spielt mit den Zusatzregeln
    for (let g = 0; g < 140 * MAL; g++) {
      const bit = (i: number): boolean => !!((g >> i) & 1);
      const zusatz = g >= 70 * MAL;
      const t = new Tisch('schnautz', g, rngF(g + 1), rngF(50_000 + g), {
        lives: 1 + (g % 3),
        feuer: bit(0),
        dealerChoice: bit(1),
        knockFirst: bit(2),
        knockDouble: bit(3),
        oneSwim: zusatz && g % 3 > 0,
        low21: zusatz && g % 5 > 1,
        noPass: zusatz && bit(4),
        turnSecs: g % 5 ? 20 : 0,
      });
      let runde = '';
      let R!: Runde;
      let vor = copy(t.st);
      try {
        for (let schritt = 0; ; schritt++) {
          assert.ok(schritt < 3000, 'die Partie endet nicht');
          const st = t.st;
          const key = `${st.games}|${st.round}`;
          if (key !== runde) {
            runde = key;
            // Beim Austeilen schon vorbei: Die Leben davor stehen im Stand vor dieser Runde
            const neuePartie = st.round === 1;
            R = szNeueRunde(vor);
            if (neuePartie) {
              R.leben = new Map(st.players.map((p) => [p.id, st.rules.lives]));
              R.raus.clear();
            }
            if (st.result) {
              const alt = copy(vor);
              alt.players = st.players.map((p) => ({
                ...(vor.players.find((x) => x.id === p.id) ?? p),
                ...(neuePartie ? { out: false } : {}),
              }));
              if (st.phase === 'over' && neuePartie) tick('Partie schon beim Austeilen vorbei');
              alt.phase = 'end';
              szRunde(st, alt, R);
            }
          }
          szPruefe(st);
          vor = copy(st);
          if (st.phase === 'end' || st.phase === 'over') {
            if (!t.weiter(2)) break;
            // Wer zwischen den Runden kam oder ging, ändert an den Leben nichts
            continue;
          }
          if (t.pick() < 0.03) szAngebot(st);
          if (t.pick() < 0.06) {
            const p = dran(st);
            t.unruhe();
            if (
              t.st.n !== vor.n &&
              neu(t.st, vor.n).some((e) => ['swap', 'swapAll', 'pass', 'knock', 'keep', 'take'].includes(e.k))
            )
              szNach(t.st, vor, p.id, R);
            continue;
          }
          szSchritt(t, R, g % 5 === 4);
        }
      } catch (e) {
        throw new Error(`Tisch ${g}, Partie ${runde}: ${(e as Error).message}`, { cause: e });
      }
    }
    if (process.env.JAGD_OUT) writeFileSync(process.env.JAGD_OUT, JSON.stringify(zahl, null, 1));
    kamVor(
      'neue Mitte aus der Ablage',
      'beim Austeilen',
      'niemand verliert',
      'Klopfer verliert doppelt',
      'mehrere zugleich raus',
      'alle bis auf einen zugleich raus',
      'Ende durch feuer',
      'geht am Zug (choose)',
      'geht am Zug (play)',
      'übernimmt am Zug',
      'weg nach drei Abläufen',
      'Gastgeber zieht für jemanden, der weg ist',
      'Duell gewertet',
      'verschiedene Werte zahlen',
      'mit dem letzten Leben sofort raus',
    );
  });
});

/* Pasch */

const OBEN: PaField[] = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'];
const UNTEN: PaField[] = ['k3', 'k4', 'full', 'small', 'large', 'pasch', 'chance'];
const augen = (d: readonly number[]): number => d.reduce((a, b) => a + b, 0);

/** Punkte nach den Regeltexten, `joker`: ein weiterer Pasch */
function punkte(d: readonly number[], f: PaField, joker: boolean): number {
  const c = [1, 2, 3, 4, 5, 6].map((n) => d.filter((x) => x === n).length);
  const folge = (n: number): boolean =>
    [1, 2, 3, 4, 5, 6].some((a) => Array.from({ length: n }, (_, i) => a + i).every((x) => d.includes(x)));
  const k = OBEN.indexOf(f) + 1;
  if (k) return c[k - 1] * k;
  if (f === 'k3') return c.some((n) => n >= 3) ? augen(d) : 0;
  if (f === 'k4') return c.some((n) => n >= 4) ? augen(d) : 0;
  if (f === 'full') return joker || (c.includes(3) && c.includes(2)) ? 25 : 0;
  if (f === 'small') return joker || folge(4) ? 30 : 0;
  if (f === 'large') return joker || folge(5) ? 40 : 0;
  if (f === 'pasch') return c.includes(5) ? 50 : 0;
  return augen(d);
}

/** Eigener Block je Platz mit allem, was dort je eingetragen wurde */
interface Block {
  felder: Map<PaField, number>;
  extra: number;
}
const summe = (b: Block): number => {
  const oben = OBEN.reduce((a, f) => a + (b.felder.get(f) ?? 0), 0);
  return [...b.felder.values()].reduce((a, x) => a + x, 0) + (oben >= 63 ? 35 : 0) + b.extra;
};

function paPruefe(st: State, B: Map<string, Block>, felder: PaField[]): void {
  const P = st.pa;
  assert.ok(P);
  assert.deepEqual(Object.keys(P.P).sort(), st.players.map((p) => p.id).sort());
  for (const [id, b] of B) {
    assert.deepEqual(new Map(Object.entries(P.P[id])), b.felder, `Block von ${id}`);
    assert.equal(P.x[id] ?? 0, b.extra);
  }
  assert.ok(P.roll >= 0 && P.roll <= 3);
  const zuege = [...B.values()].map((b) => b.felder.size);
  assert.ok(Math.max(...zuege) - Math.min(...zuege) <= 1, 'jemand war öfter dran');
  if (st.phase === 'over') {
    assert.ok(zuege.every((n) => n === felder.length));
    return;
  }
  assert.equal(st.phase, 'play');
  const id = dran(st).id;
  const alle: Action[] = [
    { type: 'paroll' },
    { type: 'paroll', keep: [] },
    ...felder.flatMap((f): Action[] => [
      { type: 'pascore', f },
      { type: 'pacall', f },
    ]),
  ];
  const geht = alle.filter((a) => !paWhyNot(st, id, a));
  assert.ok(geht.length, `${id} hat keinen Zug`);
  // Nach dem dritten Wurf bleibt immer mindestens ein Feld
  if (P.roll === 3) assert.ok(geht.every((a) => a.type === 'pascore'));
  if (P.s) assert.ok(P.s.ids.includes(id) && !P.s.d[id], 'sticht zweimal');
}

/** Anwürfeln und Stechen nachgerechnet, Würfe in der Reihenfolge, wie sie fielen */
interface Stich {
  dabei: string[];
  wuerfe: Map<string, number>;
  /** Wer in welcher Runde ausschied, zuletzt ausgeschieden zuletzt */
  raus: string[][];
}

const TUN = ['paroll', 'pacall', 'pascore', 'pahold'];

describe('Pasch im Zufall', () => {
  it('Summen, Felder, Würfe, Stechen und Plätze stimmen, niemand hängt', () => {
    for (let g = 0; g < 42 * MAL; g++) {
      const bit = (i: number): boolean => !!((g >> i) & 1);
      const pa = { force: bit(0), call: bit(1), order: bit(2), hundred: bit(3), more: g % 5 !== 0, short: g % 6 === 5 };
      // Gezinkte Würfel: Joker, Bonus und Gleichstand vorn kommen sonst fast nie vor
      const echt = rngF(g + 1);
      const art = g % 4;
      let zuletzt = 0.1 + (g % 6) / 6;
      // Erst nach dem Start gezinkt: Aus demselben Zufall kommen auch die Platz-IDs der KIs
      let gezinkt = false;
      const rng: Rng = () => {
        const x = echt();
        if (!gezinkt) return x;
        if (art === 1 && x < 0.985) return zuletzt;
        if (art === 2 && x < 0.8) return zuletzt;
        // Augen fürs erste freie obere Feld, so kommt der Bonus
        const oben = art === 3 && x < 0.65 && erstes(t.st);
        if (oben) return (Number(oben[1]) - 0.5) / 6;
        zuletzt = echt();
        return zuletzt;
      };
      const t = new Tisch('pasch', g, rng, rngF(70_000 + g), { pa, turnSecs: g % 5 ? 30 : 0 });
      gezinkt = true;
      const felder = pa.short ? [...OBEN, 'chance' as PaField] : [...OBEN, ...UNTEN];
      let partie = 0;
      let B = new Map<string, Block>();
      let S: Stich | null = null;
      try {
        for (let schritt = 0; ; schritt++) {
          assert.ok(schritt < 4000, 'die Partie endet nicht');
          const st = t.st;
          if (st.games !== partie) {
            partie = st.games;
            B = new Map(st.players.map((p) => [p.id, { felder: new Map(), extra: 0 }]));
            S = { dabei: st.players.map((p) => p.id), wuerfe: new Map(), raus: [] };
            assert.equal(st.pa?.s?.k, 'open');
          }
          paPruefe(st, B, felder);
          if (st.phase === 'over') {
            if (!t.weiter(2)) break;
            continue;
          }
          const vor = copy(st);
          const id = dran(st).id;
          if (t.pick() < (st.pa?.s ? 0.3 : 0.05)) t.unruhe();
          else if (!dran(st).online && t.pick() < 0.5) t.tut(st.host, { type: 'skip' });
          else paZug(t, id, felder, art);
          // Neuladen ersetzt den Stand
          S = paNach(t.st, vor, id, B, S, felder);
        }
      } catch (e) {
        throw new Error(`Tisch ${g}, Partie ${partie}: ${(e as Error).message}`, { cause: e });
      }
    }
    if (process.env.JAGD_OUT) writeFileSync(process.env.JAGD_OUT, JSON.stringify(zahl, null, 1));
    kamVor(
      'Anwürfeln zu dritt oder mehr gleich',
      'geht im Anwürfeln',
      'Joker',
      'Joker streicht oben',
      'Bonus',
      'Stechen zu dritt oder mehr',
      'Stechen zu dritt oder mehr gleich',
      'Stechen über mehrere Runden',
      'geht im Stechen',
      'übernimmt oder kommt zurück beim Stechen',
    );
  });
});

/** Erstes freies oberes Feld der Person am Zug */
const erstes = (st: State): PaField | undefined => OBEN.find((f) => st.pa?.P[dran(st)?.id]?.[f] === undefined);

function paZug(t: Tisch, id: string, felder: PaField[], art: number): void {
  const st = t.st;
  const P = st.pa!;
  if (P.s || P.roll === 0) {
    if (t.pick() < 0.1) t.tut(id, { type: 'pashake' });
    t.tut(id, { type: 'paroll' });
    return;
  }
  const v = viewFor(copy(st), id);
  const geht = (a: Action): boolean => !paWhyNot(v, id, a);
  // Alle gleich gut: Der Ersatzzug nimmt immer das beste Feld, so liegen gern viele gleichauf
  if (art === 1) return fallbackMove(st, id, t.rng);
  const oben = art === 3 && erstes(st);
  if (oben && P.dice.filter((n) => n === Number(oben[1])).length > 2 && geht({ type: 'pascore', f: oben }))
    return t.tut(id, { type: 'pascore', f: oben });
  const w = t.pick();
  if (w < 0.03) {
    const a = botDecide(v, t.pick, 'normal');
    assert.ok(a);
    t.tut(id, a);
    return;
  }
  if (w < 0.2) {
    const i = t.zug(5);
    assert.equal(
      paDropsFor(v, id, { g: 'pasch', from: P.held[i] ? 'hold' : 'tray', i } as never).length,
      P.roll < 3 ? 1 : 0,
    );
    if (P.roll < 3) t.tut(id, { type: 'pahold', i });
    return;
  }
  const ansagen = felder.filter((f) => geht({ type: 'pacall', f }));
  if (ansagen.length && w < 0.6) return t.tut(id, { type: 'pacall', f: t.einer(ansagen) });
  const keep = [0, 1, 2, 3, 4].filter(() => t.pick() < 0.5);
  if (w < 0.75 && geht({ type: 'paroll', keep })) return t.tut(id, { type: 'paroll', keep });
  if (w < 0.8 && geht({ type: 'paroll' })) return t.tut(id, { type: 'paroll' });
  const frei = felder.filter((f) => geht({ type: 'pascore', f }));
  assert.ok(frei.length, 'kein Feld zum Eintragen');
  t.tut(id, { type: 'pascore', f: t.einer(frei) });
}

function paNach(
  st: State,
  vor: State,
  id: string,
  B: Map<string, Block>,
  S: Stich | null,
  felder: PaField[],
): Stich | null {
  const R = st.rules.pa;
  let d = [...vor.pa!.dice];
  let held = [...vor.pa!.held];
  let wurf = vor.pa!.roll;
  let ansage = vor.pa!.c;
  const e = neu(st, vor.n);
  for (const x of e) {
    if (TUN.includes(x.k)) assert.equal(x.p, id, 'fremder Zug');
    if (x.k === 'paroll' && (x.o || x.s)) {
      const runde = S;
      assert.ok(runde);
      assert.ok(runde.dabei.includes(id) && !runde.wuerfe.has(id));
      assert.ok(x.d.length === 5 && x.d.every((n) => n >= 1 && n <= 6));
      runde.wuerfe.set(id, augen(x.d));
      if (runde.wuerfe.size < runde.dabei.length) continue;
      const hoch = Math.max(...runde.wuerfe.values());
      const vorn = runde.dabei.filter((p) => runde.wuerfe.get(p) === hoch);
      tick(x.o ? 'Anwürfeln zu dritt oder mehr gleich' : 'Stechen zu dritt oder mehr gleich', vorn.length > 2);
      runde.raus.push(runde.dabei.filter((p) => !vorn.includes(p)));
      S = { dabei: vorn, wuerfe: new Map(), raus: runde.raus };
      if (x.o && vorn.length === 1) {
        assert.equal(dran(st).id, vorn[0], 'die höchste Summe beginnt');
        S = null;
      }
    } else if (x.k === 'paroll') {
      wurf++;
      assert.ok(wurf <= 3, 'vierter Wurf');
      assert.equal(x.r, wurf);
      assert.ok(!R.call || wurf === 1 || ansage, 'ohne Ansage weitergewürfelt');
      held = d.map((_, i) => !!x.h?.includes(i));
      x.d.forEach((n, i) => assert.ok(n >= 1 && n <= 6 && (!held[i] || n === d[i]), 'gehaltener Würfel gerollt'));
      d = [...x.d];
    } else if (x.k === 'pacall') {
      assert.ok(R.call && !ansage && wurf > 0);
      ansage = x.f;
    } else if (x.k === 'pascore') {
      const b = B.get(id);
      assert.ok(b && wurf > 0);
      assert.ok(!b.felder.has(x.f), 'Feld zweimal');
      assert.ok(!ansage || ansage === x.f, 'nicht das angesagte Feld');
      if (R.order) assert.equal(x.f, felder[b.felder.size]);
      const pasch = d.every((n) => n === d[0]);
      const joker = pasch && R.more && !R.short && b.felder.get('pasch') === 50;
      const passt = OBEN[d[0] - 1];
      if (joker && R.force && !ansage) {
        if (!b.felder.has(passt)) assert.equal(x.f, passt, 'Joker-Pflicht');
        else assert.ok(UNTEN.includes(x.f) || UNTEN.every((f) => b.felder.has(f)), 'Joker-Pflicht unten');
        tick('Joker streicht oben', OBEN.includes(x.f) && x.f !== passt);
      }
      tick('Joker', joker);
      assert.equal(x.pts, punkte(d, x.f, joker), `${x.f} mit ${d.join('')}`);
      b.felder.set(x.f, x.pts);
      if (joker) b.extra += R.hundred ? 100 : 50;
      assert.equal(x.x ?? 0, joker ? (R.hundred ? 100 : 50) : 0);
      [d, wurf, ansage] = [[0, 0, 0, 0, 0], 0, undefined];
      held = d.map(() => false);
      if (![...B.values()].every((y) => y.felder.size === felder.length)) {
        assert.equal(st.turn, (vor.turn + 1) % st.players.length, 'nicht reihum');
        continue;
      }
      const hoch = Math.max(...[...B.values()].map(summe));
      const vorn = st.players.map((p) => p.id).filter((p) => summe(B.get(p)!) === hoch);
      tick('Stechen', vorn.length > 1);
      tick('Stechen zu dritt oder mehr', vorn.length > 2);
      const oben = [...B.values()].map((y) => OBEN.reduce((a, f) => a + y.felder.get(f)!, 0));
      tick('Bonus', Math.max(...oben) >= 63);
      S = { dabei: vorn, wuerfe: new Map(), raus: [] };
    }
  }
  if (st.phase === 'over' && vor.phase === 'play') {
    assert.ok(S?.dabei.length === 1);
    const stich = [...S.raus, S.dabei];
    const rang = (p: string): number => stich.findIndex((x) => x.includes(p));
    const vor2 = (a: string, b: string): boolean => {
      const [x, y] = [summe(B.get(a)!), summe(B.get(b)!)];
      return x !== y ? x > y : rang(a) > rang(b);
    };
    const ids = [...B.keys()];
    const platz = new Map(ids.map((p) => [p, 1 + ids.filter((x) => vor2(x, p)).length]));
    ende(st, vor, platz);
    st.players.forEach((p) => assert.equal(p.place, platz.get(p.id)));
    const tief = Math.min(...ids.map((p) => summe(B.get(p)!)));
    assert.deepEqual(
      [...(st.rematch?.can ?? [])].sort(),
      ids.filter((p) => summe(B.get(p)!) === tief && p !== st.winner).sort(),
    );
    tick('Stechen über mehrere Runden', S.raus.length > 1);
  }
  return S;
}
