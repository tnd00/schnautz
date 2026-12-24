/*
 * 2.30: Schlüssel des Tisches im Verzeichnis (supabase tisch_nachfolger.sql). Der erste der Kette gilt, jeder weitere
 * löst ihn mit einer Meldung ab (`p_neu`). Erst die Antwort des Servers rückt die Kette weiter, geht sie verloren,
 * kommt derselbe Wechsel noch einmal. So überlebt sie auch ein Neuladen oder eine Übergabe mitten im Wechsel. Nur aus
 * nachgeladenen Stücken importieren (directory.ts, handover.ts).
 */
import { LS } from '../ui/storage';

/** Der gültige, der vielleicht schon gemeldete und einer danach. Vom Draht zählt nichts darüber */
const CHAIN_MAX = 3;

export const isKey = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{24}$/.test(x);

export const newKey = (): string =>
  [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Kette aus Speicher oder Übergabe, ungeprüft. Bis 2.29 stand dort ein einzelner Schlüssel */
export const asChain = (x: unknown): string[] => (Array.isArray(x) ? x : [x]).filter(isKey).slice(0, CHAIN_MAX);

const at = (code: string): string => 'dirkey:' + code;

export const chainOf = (code: string): string[] => asChain(LS.get<unknown>(at(code), ''));

export const setChain = (code: string, keys: readonly string[]): void =>
  keys.length ? LS.set(at(code), keys) : LS.del(at(code));

/** Schlüssel eines Gasts, mit dem er nach einem Absturz übernehmen darf (`p_nachfolger`) */
export interface Heir {
  k: string;
  /** Platzschlüssel (H.keys), zu dem er gehört: Wechselt der Platz den Besitzer, gilt er nicht mehr */
  of: string;
  /** Der Server kennt ihn sicher, erst dann bekommt ihn der Gast */
  ok?: true;
}

/**
 * Je Platz, gespeichert: Sie gelten beim Server weiter, wenn der Gastgeber neu lädt oder alle Verbindungen abreißen. Ein
 * fester Ort für alle Tische, ein Gerät ist immer nur an einem Gastgeber, und so bleibt von alten nichts liegen
 */
export function heirsOf(code: string): Record<string, Heir> {
  const x = LS.get<{ code?: unknown; seats?: unknown } | null>('dirheirs', null);
  if (x?.code !== code || !x.seats || typeof x.seats !== 'object') return {};
  return Object.fromEntries(
    Object.entries(x.seats as Record<string, Partial<Heir> | null>).flatMap(([pid, h]) =>
      isKey(h?.k) && typeof h.of === 'string'
        ? [[pid, { k: h.k, of: h.of, ...(h.ok === true ? { ok: true } : {}) }]]
        : [],
    ),
  );
}

export function setHeirs(code: string, heirs: Readonly<Record<string, Heir>>): void {
  if (Object.keys(heirs).length) LS.set('dirheirs', { code, seats: heirs });
  // Eine späte Bestätigung der Übergabe darf die eines neuen Tisches nicht löschen
  else if (LS.get<{ code?: unknown } | null>('dirheirs', null)?.code === code) LS.del('dirheirs');
}

/** Der Tisch gehört jetzt jemand anderem */
export function dropKeys(code: string): void {
  setChain(code, []);
  setHeirs(code, {});
}

/** Den Schlüssel kennt jetzt noch jemand (Übernahme, gescheiterte Übergabe): Die nächste Meldung löst ihn ab */
export const renewKey = (code: string, keys: readonly string[] = chainOf(code)): void =>
  setChain(code, keys.length ? [...keys.slice(0, CHAIN_MAX - 1), newKey()] : []);
