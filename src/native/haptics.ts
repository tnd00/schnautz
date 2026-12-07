/* Echte Vibration in der App (iPhone und Android). Lädt nur in der App nach, nie im Browser. */
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import type { Level } from '../ui/levels';

/** Stufe einer Meldung zu Stoßstärke, von leicht bis kräftig */
export const NATIVE_IMPACT: Record<Level, ImpactStyle> = {
  small: ImpactStyle.Light,
  mid: ImpactStyle.Medium,
  big: ImpactStyle.Heavy,
};

export async function nativeBuzz(tier: Level): Promise<void> {
  await Haptics.impact({ style: NATIVE_IMPACT[tier] });
}
