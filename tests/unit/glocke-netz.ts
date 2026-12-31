/*
 * Ein ganzer Tisch für die Glocke mit nachgebautem Netz: Jedes Gerät hat eigene Laufzeiten, verliert Pakete, sieht die
 * Karten zu seiner Zeit und misst selbst. Der Gastgeber führt die Rennen wie im Vertrag (src/game/glocke-zeit.ts).
 */
import { type BotLevel } from '../../src/bots/config';
import { botGlFlip, botGlHit } from '../../src/bots/glocke';
import { GL_ALL, glCheck, glFalse, glFive, glFlip, glIn, glJudge, glStart } from '../../src/game/glocke';
import type { GlClaim, GlLog, GlRules, GlState } from '../../src/game/glocke-typen';
import {
  GL_FLIP_MS,
  GL_GRACE_MS,
  GL_STILL_MS,
  GL_TIE_MS,
  GL_WAIT_MS,
  type GlRace,
  type GlSeen,
  glClaim,
  glDeadline,
  glHit,
  glHot,
  glRace,
  glStill,
  glVerdict,
} from '../../src/game/glocke-zeit';
import type { Rng } from '../../src/game/types';

export function wuerfel(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Die 56 Karten stimmen immer: keine doppelt, keine verloren, niemand unter null */
export function pruef(S: GlState): void {
  const offen = [...S.pot, ...Object.values(S.P).flatMap((P) => P.o)];
  const zu = Object.values(S.P).reduce((s, P) => s + P.n, 0);
  if (new Set(offen).size !== offen.length) throw new Error('Karte doppelt');
  if (offen.length + zu !== GL_ALL.length) throw new Error(`${offen.length + zu} Karten`);
  if (Object.values(S.P).some((P) => P.n < 0 || (P.out && P.n))) throw new Error('falsche Zahl verdeckter Karten');
  if (!S.over && S.P[S.turn].out) throw new Error('Ausgeschiedene Person ist dran');
  if (!S.over && !!S.five !== glFive(S)) throw new Error('five stimmt nicht mit den Karten überein');
}

/** Was glClaim bekommt: jedes Bild einmal, mit dem Moment, in dem es zum ersten Mal zu sehen war */
const einmal = (seen: GlSeen[]): GlSeen[] => seen.filter((x, i) => x.bild !== seen[i - 1]?.bild);

interface Geraet {
  id: string;
  weg: number;
  lvl: BotLevel;
  seen: GlSeen[];
  /** Geplanter Schlag und das Bild, für das er gedacht ist */
  plan: number | null;
  /** Der Kanal ist geordnet: Ankunft der letzten Nachricht je Richtung */
  hin: number;
  her: number;
  meldet: boolean;
}

export interface Netz {
  /** Einfacher Weg von bis, der Gastgeber hat 0 */
  weg: [number, number];
  verlust: number;
}

export interface Bilanz {
  S: GlState;
  log: GlLog[];
  dauer: number;
  /** Urteile, die nicht die schnellste gemessene Hand trafen */
  falsch: number;
  /** Urteile, bei denen jemand zu lange stumm blieb, und wie viele davon falsch waren */
  frist: number;
  fristFalsch: number;
  urteile: number;
  /** Siege, deren Schlag später ankam als ein langsamerer */
  ueberholt: number;
  /** Urteile über eine Fünf, die beim Urteil schon zugedeckt war */
  zugedeckt: number;
  /** Strafen, obwohl am Gerät gerade noch eine Fünf zu sehen war */
  unrecht: number;
  /** Vom ersten Schlag am Finger bis zum Urteil */
  warten: number[];
}

export function partie(n: number, R: GlRules, seed: number, netz: Netz, lvl: (i: number) => BotLevel): Bilanz {
  const rng = wuerfel(seed);
  const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const S = glStart(ids, ids[Math.floor(rng() * n)]);
  const G = new Map<string, Geraet>(
    ids.map((id, i) => {
      const weg = i ? netz.weg[0] + (netz.weg[1] - netz.weg[0]) * rng() : 0;
      return [id, { id, weg, lvl: lvl(i), seen: [], plan: null, hin: 0, her: 0, meldet: false }];
    }),
  );
  const b: Bilanz = {
    S,
    log: [],
    dauer: 0,
    falsch: 0,
    frist: 0,
    fristFalsch: 0,
    urteile: 0,
    ueberholt: 0,
    zugedeckt: 0,
    unrecht: 0,
    warten: [],
  };
  let races: GlRace[] = [];
  // Alles, was je Rennen wirklich gehauen wurde, auch was erst nach dem Urteil ankommt
  const wahr = new Map<number, Record<string, number>>();
  const erst = new Map<number, number>();
  const Q: { t: number; k: number; f: () => void }[] = [];
  let now = 0;
  let k = 0;
  const um = (t: number, f: () => void): void => void Q.push({ t: Math.max(t, now), k: k++, f });
  const reise = (g: Geraet): number => {
    if (!g.weg) return 0;
    let d = g.weg * (1 - 0.4 * Math.log(1 - rng()));
    while (rng() < netz.verlust) d += 220;
    return d;
  };
  const zumGast = (g: Geraet, f: () => void): void => um((g.hin = Math.max(g.hin, now + reise(g))), f);
  const zumWirt = (g: Geraet, f: () => void): void => um((g.her = Math.max(g.her, now + reise(g))), f);
  const schreib = (l: GlLog[]): void => {
    b.log.push(...l);
    pruef(S);
  };

  let hebt = false;
  const dreh = (): void => {
    if (S.over) return;
    // Erst das Urteil, dann die nächste Karte
    if (glHot(races)) return void (hebt = true);
    const l = glFlip(S, S.turn, rng);
    if (typeof l === 'string') throw new Error(l);
    // Sonst läge ein leeres Bild da, auf dem ein Schlag etwas kostet
    if (!l.some((e) => e.k === 'glcard')) throw new Error('Umgedreht, aber keine Karte liegt da');
    schreib(l);
    const at = now + GL_FLIP_MS;
    if (S.five === S.t) races.push(glRace(S.t, at, glIn(S)));
    for (const r of races) if (r.bild !== S.five) r.end ??= at;
    zeig(at);
    um(at + botGlFlip(rng), dreh);
  };

  /** Alle Geräte bekommen den Stand und zeigen ihn zur vereinbarten Zeit */
  const zeig = (at: number): void => {
    // Eine Fünf heißt wie ihr erstes Bild (glSeen in src/net/glocke.ts)
    const bild = S.five ?? S.t;
    const five = !!S.five;
    const P = structuredClone(S.P);
    for (const g of G.values())
      zumGast(g, () =>
        um(at, () => {
          g.seen = [...g.seen.slice(-30), { bild, five, at: now }];
          if (P[g.id].out) return;
          const war = g.seen.at(-2)?.five;
          // Die Fünf ist weg: Wer den Finger nicht schon in Bewegung hat, lässt es
          if (!five && g.plan !== null && g.plan > now + GL_GRACE_MS) g.plan = null;
          if (g.plan === null && !(five && war && rng() < 0.5)) {
            const ms = botGlHit({ P }, g.lvl, rng);
            if (ms !== null) {
              const plan = (g.plan = now + ms);
              um(plan, () => g.plan === plan && hau(g));
            }
          }
          if (five && !g.meldet) {
            g.meldet = true;
            um(now + GL_STILL_MS, () => melde(g));
          }
        }),
      );
  };

  const melde = (g: Geraet): void => {
    const c = glClaim(einmal(g.seen), now);
    if (!c || !g.meldet) return;
    g.meldet = g.seen.at(-1)!.five || !!g.seen.find((x) => x.bild === c.bild)?.five;
    zumWirt(g, () => glStill(races, g.id, c));
    if (g.meldet) um(now + GL_STILL_MS, () => melde(g));
  };

  const hau = (g: Geraet): void => {
    const c = glClaim(einmal(g.seen), now);
    g.plan = null;
    if (!c) return;
    const sieht = g.seen.at(-1)!;
    const vor = g.seen.at(-2);
    const five = sieht.five || (now - sieht.at < GL_GRACE_MS && !!vor?.five);
    if (g.seen.find((x) => x.bild === c.bild)?.five) {
      g.meldet = false;
      wahr.set(c.bild, { ...wahr.get(c.bild), [g.id]: c.ms });
      erst.set(c.bild, Math.min(erst.get(c.bild) ?? Infinity, now));
    }
    // Ein neues Bild in den ersten 250 ms zählt noch nicht: Wer da haut, meint das davor
    const neu = sieht.five && now - sieht.at < GL_GRACE_MS && !vor?.five;
    zumWirt(g, () => schlag(g, c, five && !neu));
  };

  const schlag = (g: Geraet, c: GlClaim, sahFuenf: boolean): void => {
    const was = glCheck(S, g.id, c);
    if (was === 'five') glHit(races, g.id, c, now);
    if (was === 'false') {
      if (sahFuenf) b.unrecht++;
      schreib(glFalse(S, R, g.id));
      if (S.ab === S.t) races = [];
    }
    const d = glDeadline(races);
    if (d !== null) um(d, () => undefined);
  };

  const urteil = (): void => {
    const v = S.over ? null : glVerdict(races, now);
    if (!v) return;
    const r = races.find((x) => x.since !== undefined)!;
    const echt = wahr.get(r.bild)!;
    const best = Math.min(...Object.values(echt));
    b.urteile++;
    if ('win' in v && Object.keys(r.hit)[0] !== v.win) b.ueberholt++;
    if (r.bild === S.was) b.zugedeckt++;
    const irrt = 'win' in v ? echt[v.win] > best : v.ms > best + GL_TIE_MS;
    if (now >= r.since! + GL_WAIT_MS) {
      b.frist++;
      if (irrt) b.fristFalsch++;
    } else if (irrt) b.falsch++;
    b.warten.push(now - erst.get(r.bild)!);
    schreib(glJudge(S, R, v));
    races = [];
    hebt = false;
    zeig(now);
  };

  dreh();
  while (Q.length && !S.over) {
    Q.sort((x, y) => x.t - y.t || x.k - y.k);
    const e = Q.shift()!;
    now = e.t;
    const heiss = hebt;
    e.f();
    urteil();
    if (heiss && !hebt) um(now + 1200, dreh);
    if (now > 3.6e6) throw new Error(`endet nicht, Seed ${seed}`);
  }
  b.dauer = now;
  return b;
}
