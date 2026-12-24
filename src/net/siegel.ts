/*
 * W101: Siegel je Platz. Stürzt der Gastgeber ab, kennt der Nachfolger keine Platzschlüssel, und Platz-ID und Name
 * stehen in jeder Ansicht. An Tischen mit Einsatz holt einen Platz deshalb nur das Gerät zurück, das ihn hatte: Es hält
 * ein Schlüsselpaar (ECDSA P-256), das Siegel ist der Hash des öffentlichen Teils und steht am Platz (`Player.sl`).
 * Bewiesen wird es mit einer Unterschrift über den Einmalwert der Verbindung. Wer sich als Nachfolger ausgibt, kann mit
 * ihr beim echten nichts anfangen, dort gilt ein anderer Einmalwert.
 * shortcut: Sie bindet den Empfänger nicht. Verliert der echte Nachfolger kurz den Signalserver, könnte jemand seinen
 * Code nehmen und den Einmalwert live weiterreichen. Erst nötig, wenn ein Tischcode ohne Gastgeber leicht zu haben ist.
 * Lädt nach (guest.ts, host.ts), nie statisch ins Einstiegsstück importieren.
 */
import { isApp } from '../ui/native';
import { LS } from '../ui/storage';

const CURVE = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };
/** Öffentlicher Teil als `x.y` aus dem JWK, je 32 Bytes in base64url */
const PK_RE = /^[\w-]{43}\.[\w-]{43}$/;
/** Geheimer Teil, 32 Bytes in base64url */
const D_RE = /^[\w-]{43}$/;
/** Unterschrift, 64 Bytes in base64url */
const SG_RE = /^[\w-]{86}$/;

interface Own {
  key: CryptoKey;
  pk: string;
  sl: string;
}
/** Einmal je Seite, damit Siegel und Unterschrift auch ohne Speicher (privates Fenster) zusammenpassen */
let own: Promise<Own | null> | null = null;

const text = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s);
const claim = (nonce: string, code: string, pid: string): Uint8Array<ArrayBuffer> =>
  text(`schnautz-platz:${code}:${pid}:${nonce}`);
const b64 = (b: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
const unb64 = (s: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function sealOf(pk: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', text(pk));
  return Array.from(new Uint8Array(d).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function fromJwk(j: JsonWebKey | null): Promise<Own | null> {
  const pk = `${j?.x}.${j?.y}`;
  if (!j || !PK_RE.test(pk) || !D_RE.test(String(j.d))) return null;
  try {
    const key = await crypto.subtle.importKey('jwk', j, CURVE, false, ['sign']);
    return { key, pk, sl: await sealOf(pk) };
  } catch (e) {
    // Kaputt gespeichert: ein neues Paar. Hakt nur das Gerät, bleibt das alte stehen, daran hängt der Platz (2.30)
    if ((e as Error)?.name === 'DataError') return null;
    throw e;
  }
}

async function load(): Promise<Own | null> {
  if (!globalThis.crypto?.subtle) return null;
  const old = await fromJwk(LS.get<JsonWebKey | null>('siegel', null));
  if (old) return old;
  const pair = await crypto.subtle.generateKey(CURVE, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  // Ein zweiter Tab war schneller: sein Paar gilt
  const other = await fromJwk(LS.get<JsonWebKey | null>('siegel', null));
  if (other) return other;
  LS.set('siegel', jwk);
  return fromJwk(jwk);
}
/** Nur in der App: Im Browser gibt es keine Tische mit Einsatz, dort entsteht und reist auch kein Schlüssel */
const mine = (): Promise<Own | null> =>
  (own ??= !isApp()
    ? Promise.resolve(null)
    : load()
        .catch(() => null)
        // Gescheitert: Der nächste Versuch lädt neu, sonst wäre der Platz um Coins bis zum Neuladen der Seite zu
        .then((o) => (o || (own = null), o)));

/** Siegel dieses Geräts, leer im Browser und ohne crypto.subtle */
export const ownSeal = async (): Promise<string> => (await mine())?.sl ?? '';

/** Beweis für den Platz `pid` am Tisch `code` gegenüber dem, der `nonce` geschickt hat */
export async function sealProof(nonce: string, code: string, pid: string): Promise<{ pk: string; sg: string } | null> {
  const o = await mine();
  return o && { pk: o.pk, sg: b64(await crypto.subtle.sign(SIGN, o.key, claim(nonce, code, pid))) };
}

/** Siegel zu einem gültigen Beweis, sonst leer. `pk` und `sg` kommen ungeprüft vom Draht */
export async function provenSeal(pk: unknown, sg: unknown, nonce: string, code: string, pid: string): Promise<string> {
  if (typeof pk !== 'string' || !PK_RE.test(pk) || typeof sg !== 'string' || !SG_RE.test(sg) || !nonce) return '';
  try {
    const [x, y] = pk.split('.');
    const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y }, CURVE, false, ['verify']);
    return (await crypto.subtle.verify(SIGN, key, unb64(sg), claim(nonce, code, pid))) ? await sealOf(pk) : '';
  } catch {
    return '';
  }
}
