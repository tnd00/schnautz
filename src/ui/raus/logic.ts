/*
 * Rausschmiss: was Web-Tisch und Szene gemeinsam über das Brett wissen. Ohne DOM. Gedreht wird hier: `ring:0` ist immer
 * mein Tor. Schaut jemand nur zu, ist es das Tor der ersten Person.
 */
import { raGedreht, raOrt, raZug } from '../../game/drop/raus';
import { raMoves, raOf, raRules, raTries } from '../../game/raus';
import type { RaMove, RaState } from '../../game/raus-typen';
import type { LogEntry, View } from '../../game/types';
import { raShowMs } from '../../game/clock';
import { RA_BRAKE, RA_SHOW } from '../../game/constants';
import { App } from '../app';
import { turnId } from '../helpers';

/** Zeichen auf den Figuren, der Reihe nach je Person, damit niemand nur an der Farbe hängt */
export const RA_ZEICHEN = ['stern', 'herz', 'blitz', 'mond', 'tropfen', 'dreieck', 'quadrat', 'plus'] as const;
export const zeichenOf = (S: RaState, id: string): (typeof RA_ZEICHEN)[number] => RA_ZEICHEN[S.ids.indexOf(id)];

export { RA_MAX_MS } from '../../game/constants';

export const ringOf = (S: RaState): number => S.ids.length * S.L;
/** Feld im Ring, von meinem Tor aus gezählt */
export const gedreht = (S: RaState, feld: number): number => raGedreht(S, App.me, feld);
/** Wo Figur `i` von `id` steht, wenn sie `x` Schritte hat */
export const ortOf = (S: RaState, id: string, i: number, x: number): string => raOrt(S, App.me, id, i, x);
/** Feld für Feld bis zum Ziel. Eine wartende Figur kommt in einem Schritt aufs Tor */
export const wegOf = (S: RaState, id: string, m: Pick<RaMove, 'i' | 'v' | 'z'>): string[] =>
  m.v < 0 ? [ortOf(S, id, m.i, m.z)] : Array.from({ length: m.z - m.v }, (_, k) => ortOf(S, id, m.i, m.v + k + 1));

export const figId = (id: string, i: number): string => `${id}:f${i}`;

/** Der Letzte dieser Partie. Im Verlauf können auch die Enden früherer Partien stehen */
export function stubenhocker(v: View): string | undefined {
  const e = v.log.filter((x) => x.k === 'raend').at(-1);
  return e?.k === 'raend' ? e.last : undefined;
}

/** So viele Züge kommen noch, bis gezählt wird. 0, solange jede Person noch mehr als zweimal drankommt */
export function raLeft(v: View): number {
  const S = raOf(v);
  const left = S && v.phase === 'play' ? RA_BRAKE * S.ids.length - S.z : 0;
  return left > 0 && left <= 2 * S!.ids.length ? left : 0;
}

/** Ich habe gewürfelt und muss jetzt ziehen */
export const waehlt = (v: View): boolean => v.phase === 'play' && !!raOf(v)?.pick && turnId(v) === App.me;
/** Meine Züge mit diesem Wurf, sonst leer */
export function zuege(v: View): RaMove[] {
  const S = raOf(v);
  return S && waehlt(v) ? raMoves(S, raRules(v), App.me, S.d) : [];
}
export const zugOf = (v: View, i: number): RaMove | null => (waehlt(v) ? raZug(v, App.me, i) : null);

/** Wievielter Wurf von wie vielen, für den Becher. Beim Anwürfeln zählt niemand */
export function wuerfe(v: View): { nr: number; max: number } {
  const S = raOf(v);
  const id = turnId(v);
  if (!S || S.s || v.phase !== 'play' || !id || !S.P[id]) return { nr: 0, max: 1 };
  const max = Math.max(S.left, raTries(S, raRules(v), id));
  return { nr: Math.min(max, max - S.left + (S.pick ? 1 : 0)), max };
}

/** Wo der Würfel liegen bleibt, aus der Nummer des Wurfs, damit alle dasselbe sehen. Anteile der Schale und Grad */
export function lageOf(S: RaState): { x: number; y: number; r: number } {
  const h = Math.imul(S.t + 7, 2654435761) >>> 0;
  return { x: 0.35 + ((h & 255) / 255) * 0.3, y: 0.35 + (((h >>> 8) & 255) / 255) * 0.3, r: ((h >>> 16) % 80) - 40 };
}

/** Ein Halt auf dem Weg einer Figur: `t` ms nach Beginn steht sie auf `ort`. `flug`: Dorthin fliegt sie im Bogen */
export interface Halt {
  t: number;
  ort: string;
  flug?: true;
}
export interface Ablauf {
  ms: number;
  /** Je Figur (figId), nur die, die sich bewegen */
  wege: Map<string, Halt[]>;
  wuerfe: { t: number; x: number }[];
}
/** Was zwischen zwei Ansichten zu sehen ist, mit denselben Zeiten wie beim Gastgeber, in Meldungen und Kino (RA_SHOW) */
export function ablauf(prev: RaState, fresh: readonly LogEntry[]): Ablauf {
  const wege: Ablauf['wege'] = new Map();
  const wuerfe: Ablauf['wuerfe'] = [];
  let ms = 0;
  const halt = (id: string, i: number, h: Halt): void => {
    const f = figId(id, i);
    wege.set(f, [...(wege.get(f) ?? []), h]);
  };
  for (const e of fresh) {
    if (e.k === 'raroll') wuerfe.push({ t: ms, x: e.x });
    if (e.k === 'ramove') {
      halt(e.p, e.i, { t: ms, ort: ortOf(prev, e.p, e.i, e.v) });
      const weg = wegOf(prev, e.p, e);
      weg.forEach((ort, k) => halt(e.p, e.i, { t: ms + (k + 1) * RA_SHOW.step, ort }));
      if (e.to) {
        const an = ms + weg.length * RA_SHOW.step;
        halt(e.to, e.j!, { t: an, ort: weg.at(-1)! });
        halt(e.to, e.j!, { t: an + RA_SHOW.kick, ort: ortOf(prev, e.to, e.j!, e.tor ?? -1), flug: true });
      }
    }
    ms += raShowMs([e]);
  }
  return { ms, wege, wuerfe };
}

/** Nur auf diesem Gerät: was gerade läuft. Bis `bis` zeigt der Tisch den Wurf und mögliche Züge noch nicht */
export const RF = {
  bis: 0,
  /** Figuren in der Luft, die echten bleiben so lange unsichtbar (figId) */
  luft: new Set<string>(),
  /** Augen, die der Würfel zeigt, solange er noch nicht liegt */
  augen: 0,
  /** Wer würfelt oder zieht und wo alle vorher standen: Bis zum Ende verrät niemand den Ausgang */
  wer: null as string | null,
  vor: {} as RaState['P'],
  plan: null as Ablauf | null,
};
export const laeuft = (): boolean => RF.bis > Date.now();
/** Was der Tisch zeigt, solange etwas läuft: Dran bleibt, wer gewürfelt hat, und keine Uhr */
export const gezeigt = (v: View): View =>
  laeuft() ? { ...v, turn: v.players.findIndex((p) => p.id === RF.wer), clock: null } : v;
/** Schritte einer Figur, solange etwas läuft noch die von vorher */
export const steht = (S: RaState, id: string, i: number): number =>
  (laeuft() ? RF.vor[id]?.[i] : undefined) ?? S.P[id][i];
