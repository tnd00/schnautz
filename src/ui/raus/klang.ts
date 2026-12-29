/*
 * Klänge von Rausschmiss, ohne DOM: welche Datei zu welchem Moment. Wann etwas klingt, steht in say.ts. Web-Tisch und
 * Tisch der App hören dasselbe, beides spielt der Web-Teil.
 */
import type { RaLog } from '../../game/raus-typen';
import type { Stage } from '../ceremony-plan';
import type { SoundName } from '../sound';

/** Wahl des Users vom 29.12.2026, Pegel in samples-urls.ts. Becher und Würfel sind die von Pasch */
export const KLANG: {
  readonly [k in 'becher' | 'wuerfel' | 'schritt' | 'raus' | 'tuer' | 'heim']: SoundName;
} & {
  readonly sieg: Stage['sfx'];
  /** Letzter Platz, nur bei der Person selbst */
  readonly stuben: SoundName;
  /** Lautstärke eines Schritts, er kommt bis zu sechsmal hintereinander */
  readonly leise: number;
} = {
  becher: 'dicecup',
  wuerfel: 'dice',
  schritt: 'ra_schritt',
  raus: 'ra_raus',
  tuer: 'ra_tuer',
  heim: 'ra_heim',
  sieg: 'jwin_ra',
  stuben: 'jfail_ra',
  leise: 0.7,
};

/** Klang, mit dem ein Zug ankommt, statt des letzten Schritts. Ohne Besonderes klingt nur der Schritt */
export const raAnkunft = (e: Extract<RaLog, { k: 'ramove' }>): SoundName | undefined =>
  e.to ? KLANG.raus : e.home ? KLANG.heim : e.v < 0 ? KLANG.tuer : undefined;

/** Tür zu, nach 0,32 s der Plumpser in den Sessel: Bis dahin ist er gut zu hören */
const PLUMPS_MS = 850;
let bis = 0;
/** Die letzte Figur kommt heim. Der Sieg wartet auf den Plumpser (raPlan.rest), höchstens gut eine halbe Sekunde */
export const raHeim = (): void => void (bis = Date.now() + PLUMPS_MS);
export const raRest = (): number => bis - Date.now();
