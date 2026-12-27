/*
 * Klänge von Gier, ohne DOM: welche Datei zu welchem Moment und was zwischen zwei Ständen zu hören ist. Gespielt wird in
 * fx.ts, Meldungen klingen über say.ts. Web-Tisch und Tisch der App hören dasselbe, beides spielt der Web-Teil.
 */
import { giNums, giSeen } from '../../game/gier';
import { giKind } from '../../game/gier-karten';
import type { GiState } from '../../game/gier-typen';
import type { Stage } from '../ceremony-plan';
import type { SoundName } from '../sound';

/** Wahl des Users vom 27.12.2026, Pegel in samples-urls.ts */
export const KLANG: {
  readonly [k in 'karte' | 'doppelt' | 'bonus' | 'heim' | 'drei' | 'schwein' | 'futsch' | 'alle']: SoundName;
} & {
  readonly sieg: Stage['sfx'];
  /** Rechtzeitig aufgehört */
  readonly satt: SoundName;
  /** Lautstärke der Trommel bei drei, vier, fünf und sechs Zahlen */
  readonly trommel: readonly number[];
} = {
  karte: 'gi_karte',
  doppelt: 'card',
  bonus: 'gi_bonus',
  heim: 'gi_heim',
  drei: 'gi_drei',
  schwein: 'gi_schwein',
  futsch: 'jfail_gi',
  alle: 'jout_gi',
  sieg: 'jwin_gi',
  satt: 'gi_satt',
  trommel: [0.068, 0.092, 0.125, 0.17],
};

/** So lange sind die beiden Jingles am Ende einer Runde zu hören, in ms (gemessen bis -45 dB) */
const HOERBAR = { futsch: 3500, alle: 2300 } as const;
let bis = 0;
/** Jingle vom Ende einer Runde. Ist damit die Partie vorbei, wartet der Sieg auf ihn (giPlan.rest) */
export function giEnde(k: keyof typeof HOERBAR): SoundName {
  bis = Date.now() + HOERBAR[k];
  return KLANG[k];
}
export const giRest = (): number => bis - Date.now();

/** Die erste bis siebte Zahl einer Reihe in Halbtönen, C-Moll wie die Tischmusik */
const STEPS = [0, 2, 3, 5, 7, 10, 12];
/** Das Schwein rettet: derselbe Klang, so viele Halbtöne höher */
const SAVED = 4;
const up = (semi: number): number => 2 ** (semi / 12);

export interface Tone {
  s: SoundName;
  /** Festes Abspieltempo, ohne Angabe gilt das übliche */
  rate?: number;
}

/**
 * Was von `a` nach `b` neu zu hören ist. Nur Zahlen heben die Stufe, gezählt in der Reihe, in der sie landen. Gleiche
 * Töne klingen einmal, beim Austeilen also einer statt acht
 */
export function giTones(a: GiState | undefined, b: GiState): Tone[] {
  const had = new Set(a ? giSeen(a) : []);
  const neu = (c: string | undefined): c is string => !!c && !had.has(c);
  const out: Tone[] = [];
  for (const [id, P] of Object.entries(b.P)) {
    giNums(P).forEach((c, i) => neu(c) && out.push({ s: KLANG.karte, rate: up(STEPS[i]) }));
    if (P.c.some((c) => neu(c) && giKind(c).art === 'bonus')) out.push({ s: KLANG.bonus });
    if (neu(P.bad)) out.push({ s: KLANG.doppelt, rate: 1 });
    const Q = a?.P[id];
    if (Q?.pig && Q.bad && !P.pig) out.push({ s: KLANG.schwein, rate: up(SAVED) });
  }
  for (const c of giSeen(b)) {
    const { tut } = giKind(c);
    if (tut && neu(c)) out.push({ s: KLANG[tut] });
  }
  return out.filter((t, i) => out.findIndex((x) => x.s === t.s && x.rate === t.rate) === i);
}
