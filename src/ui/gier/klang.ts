/*
 * Klänge von Gier, ohne DOM: welche Datei zu welchem Moment und was zwischen zwei Ständen zu hören ist. Gespielt wird in
 * fx.ts, Meldungen klingen über say.ts. Web-Tisch und Tisch der App hören dasselbe, beides spielt der Web-Teil.
 */
import { giNums, giSeen } from '../../game/gier';
import { giKind } from '../../game/gier-karten';
import type { GiState } from '../../game/gier-typen';
import type { Stage } from '../ceremony-plan';
import type { SampleName } from '../samples';
import type { SoundName } from '../sound';

/** Alles, was nach der Wahl des Users zu tauschen ist. shortcut: bis dahin geliehen, meist von Rommé */
export const KLANG: {
  readonly [k in 'karte' | 'doppelt' | 'bonus' | 'heim' | 'drei' | 'schwein' | 'futsch' | 'alle']: SoundName;
} & {
  readonly sieg: Stage['sfx'];
  /** Rechtzeitig aufgehört, Rommé hat dafür nichts */
  readonly satt?: SoundName;
  /** Schleife und Lautstärke bei drei, vier, fünf und sechs Zahlen (`gain_ab_karte_3` aus spannung.json) */
  trommel?: { name: SampleName; gain: readonly number[] };
} = {
  karte: 'card',
  doppelt: 'card',
  bonus: 'layoff',
  heim: 'rojoker',
  drei: 'rojoker',
  schwein: 'rojoker',
  futsch: 'jfail_rm',
  alle: 'jout_rm',
  sieg: 'jwin_rm',
};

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
