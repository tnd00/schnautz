/*
 * Wo liegt der neue Stand für die App? version.json nennt ein Zip unter app/, dazu Sitzungsschlüssel und signierte
 * Prüfsumme für Capgo (W53, beides legt scripts/app-zip.mjs beim Deploy an). Capgo prüft damit Signatur und Inhalt
 * des Zips. Die Version deckt Capgos Signatur nicht, deshalb signiert der Deploy zusätzlich Build, Prüfsumme und
 * Sitzungsschlüssel zusammen (`sig`). So lässt sich kein altes, signiertes Bündel als neueres ausgeben.
 */
import { cmpVersion } from '../content/version';

/**
 * Öffentlicher Schlüssel (RSA-2048, SPKI) zum Prüfen von `sig`. Dasselbe Paar wie `publicKey` in der App
 * (PKCS#1), der private Schlüssel liegt nur im Secret CAPGO_PRIVATE_KEY des Deploys.
 */
export const BUNDLE_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEArs5mpkC3XK70/iootKzvPNFaSaa/5yDf8YiinZlos5kW19o7wHNTyKJwZ9QFgziILbMFNt5MKuNuV3v9ZrskCreVSWJn/Z0J8Gs+l5Qxy2vf2qUAqc6bXQvJjHHQu4/AjVenI8EYchqDfVQCLJJ0YlmwA0pDbZ6PtIWkN69/psX1t6pTo9T38WwoMmuoDsyeWWyRqTfjSEa5jMg/7F2B2F2jPlu+PAKT26x1woKfTaU/347G1+gwy55IwpF155S10tl46/UH7bnwNd7W/GcHIXAE5UatEvIOZU1IY78tfyYTQq49AuZatnS/AK1afH2WiS9XUjc2Tg1i8C/NfhHRGQIDAQAB';

export type AppBundle = { url: string; build: string; sessionKey: string; checksum: string; sig: string };

const B64 = '[A-Za-z0-9+/]+={0,2}';

/**
 * Zip-Adresse, Build, Sitzungsschlüssel, signierte Prüfsumme (RSA-2048, 256 Bytes hex) und `sig` aus version.json.
 * Nur unter `<base>app/` und ohne Sprünge nach oben. Unsignierte Bündel (lokal gebaut) und alles andere: null.
 */
export function appBundleUrl(meta: unknown, base: string): AppBundle | null {
  if (!meta || typeof meta !== 'object') return null;
  const { zip, build, session_key, checksum, sig } = meta as Record<string, unknown>;
  if (typeof zip !== 'string' || typeof build !== 'string' || !/^[\w.-]+$/.test(build)) return null;
  if (!/^app\/[\w.-]+\.zip$/.test(zip) || zip.includes('..')) return null;
  if (typeof checksum !== 'string' || !/^[0-9a-f]{512}$/.test(checksum)) return null;
  if (typeof session_key !== 'string' || !new RegExp(`^${B64}:${B64}$`).test(session_key)) return null;
  if (typeof sig !== 'string' || !new RegExp(`^${B64}$`).test(sig)) return null;
  return { url: base + zip, build, sessionKey: session_key, checksum, sig };
}

/** Was `sig` signiert. scripts/app-zip.mjs baut denselben Text, der Rundlauf-Test hält beide gleich. */
export const signedText = (b: Pick<AppBundle, 'build' | 'checksum' | 'sessionKey'>): string =>
  `${b.build}:${b.checksum}:${b.sessionKey}`;

const bytes = (b64: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Stimmt `sig` zu Build, Prüfsumme und Sitzungsschlüssel (RSASSA-PKCS1-v1_5, SHA-256)? Bei jedem Fehler falsch. */
export async function bundleSigned(b: AppBundle, spki = BUNDLE_KEY): Promise<boolean> {
  try {
    const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('spki', bytes(spki), alg, false, ['verify']);
    return await crypto.subtle.verify(alg.name, key, bytes(b.sig), new TextEncoder().encode(signedText(b)));
  } catch {
    return false;
  }
}

const BUILD_RE = /^(\d+(?:\.\d+)*)-([0-9a-z]+)$/;

/**
 * Ist `remote` ein neuerer Build als `local`? Builds heißen `<Version>-<Zeitstempel zur Basis 36>` (vite.config.ts).
 * Die App lädt nur nach vorn: Der eingebaute Stand weicht immer von der Webseite ab, ist aber oft der neuere.
 */
export function isNewerBuild(remote: string, local: string): boolean {
  const r = BUILD_RE.exec(remote);
  const l = BUILD_RE.exec(local);
  if (!r || !l) return false;
  const v = cmpVersion(r[1], l[1]);
  return v ? v > 0 : parseInt(r[2], 36) > parseInt(l[2], 36);
}
