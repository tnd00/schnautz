/*
 * Klänge von Rausschmiss, ohne DOM: welche Datei zu welchem Moment. Wann etwas klingt, steht in say.ts. Web-Tisch und
 * Tisch der App hören dasselbe, beides spielt der Web-Teil.
 */
import type { RaLog } from '../../game/raus-typen';
import type { Stage } from '../ceremony-plan';
import type { SoundName } from '../sound';

/** shortcut: geliehen, bis der User eigene gewählt hat, dann nur hier tauschen. Becher und Würfel bleiben von Pasch */
export const KLANG: {
  readonly [k in 'becher' | 'wuerfel' | 'schritt' | 'raus' | 'tuer' | 'heim']: SoundName;
} & {
  readonly sieg: Stage['sfx'];
  /** Lautstärke eines Schritts, er kommt bis zu sechsmal hintereinander */
  readonly leise: number;
} = {
  becher: 'dicecup',
  wuerfel: 'dice',
  schritt: 'diceplace',
  raus: 'cupslam',
  tuer: 'lidslide',
  heim: 'sit',
  sieg: 'jwin_rm',
  leise: 0.7,
};

/** Klang, mit dem ein Zug ankommt, statt des letzten Schritts. Ohne Besonderes klingt nur der Schritt */
export const raAnkunft = (e: Extract<RaLog, { k: 'ramove' }>): SoundName | undefined =>
  e.to ? KLANG.raus : e.home ? KLANG.heim : e.v < 0 ? KLANG.tuer : undefined;
