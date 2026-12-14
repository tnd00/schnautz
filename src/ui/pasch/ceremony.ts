/*
 * Drehbuch der Pasch-Zeremonie (Plan Hub Stufe 3): eine Krönung wie bei Cabo, keine Schande. Das Stechen bei
 * Gleichstand vorn (Logeinträge `pastich`) steht vor `paend` und läuft deshalb vor der Enthüllung,
 * revealDelayOf rechnet es mit PA_STICH_MS ein (src/ui/ceremony-plan.ts). Ohne DOM, damit Node-Tests es nutzen.
 */
import type { Stage } from '../ceremony-plan';
import { PA_UI } from '../../content/texts/pasch-say';

const num = (x: unknown): number => {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
};

/** Vor der Krönung steht nur noch der letzte Eintrag im Block als kleiner Hinweis, dann zieht die Bühne an */
const PA_LEAD_MS = 1200;

export const paPlan: Stage = {
  kind: 'crown',
  endKind: 'paend',
  doneKind: null,
  mark: 'crown',
  what: PA_UI.winner,
  tone: 'gold',
  // Die goldene Palette ist unter Sticker Limette, und die gehört Cabo
  palette: 'party',
  // Eigene Krönung (ElevenLabs, Wahl des Users), Lautstärke wie jwin_sz
  sfx: 'jwin_pa',
  // Töpfe aus src/content/taunts/pasch.json, eingetragen von sheet.ts beim Laden des Stücks
  taunts: { self: 'paWinSelf', other: 'paWinOther', stays: 'paWinStays' },
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.pasch?.wins),
  leadMs: PA_LEAD_MS,
};
