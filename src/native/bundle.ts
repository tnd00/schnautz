/*
 * Wo liegt der neue Stand für die App? version.json nennt ein Zip unter app/ und seine SHA-256-Summe (beides legt
 * scripts/app-zip.mjs beim Deploy an). Ohne passende Summe lädt Capgo nichts, so kommt nur ein echter Stand in die App.
 */

/** Zip-Adresse, Build und Prüfsumme aus version.json, nur unter `<base>app/` und ohne Sprünge nach oben. Sonst null. */
export function appBundleUrl(meta: unknown, base: string): { url: string; build: string; sum: string } | null {
  if (!meta || typeof meta !== 'object') return null;
  const { zip, build, sum } = meta as { zip?: unknown; build?: unknown; sum?: unknown };
  if (typeof zip !== 'string' || typeof build !== 'string' || !build) return null;
  if (typeof sum !== 'string' || !/^[0-9a-f]{64}$/.test(sum)) return null;
  if (!/^app\/[\w.-]+\.zip$/.test(zip) || zip.includes('..')) return null;
  return { url: base + zip, build, sum };
}
