import type { PeerOptions } from 'peerjs';
import { cut } from '../game/names-filter';
import { iceServers } from './ice';

/** Alle Tische teilen sich den öffentlichen PeerJS-Server, daher ein eigenes Präfix. */
export const PREFIX = 'schnautz-tisch-v1-';
/** Ohne leicht verwechselbare Zeichen wie 0/O und 1/I. */
export const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LEN = 5;

export function genCode(): string {
  const a = crypto.getRandomValues(new Uint32Array(CODE_LEN));
  return Array.from(a, (x) => ALPHA[x % ALPHA.length]).join('');
}

export function genId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

// Ein ganzer Einladungslink zählt ab dem #
export const cleanCode = (s: unknown): string =>
  String(s || '')
    .split('#')
    .pop()!
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LEN);

export const NAME_MAX = 16;

/**
 * In Namen erlaubt (User 28.12.2026): Buchstaben aller Schriften mit höchstens zwei Akzenten, Ziffern, Leerzeichen und „-“.
 * Zierschrift wird normale Schrift, lange Striche werden „-“, Hieroglyphen zählen als Symbole. Schritt für Schritt wie
 * `sauber` im Swift-Repo (tools/namensfilter.mjs), App und Server rechnen genauso, die Beispiele stehen in den Tests.
 * NFC am Ende, weil ein gestrichenes Zeichen zwischen Buchstabe und Akzent gestanden haben kann.
 */
export const nameChars = (s: string): string =>
  s
    .normalize('NFKC')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\p{DI}\u{13000}-\u{1467F}]/gu, '')
    .replace(/\s/g, ' ')
    .replace(/[^\p{L}\p{Mn}\p{Mc}\p{Nd} -]/gu, '')
    .normalize('NFC')
    .replace(/(^|[^\p{L}\p{M}])\p{M}+/gu, '$1')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1');

/** Name beim Gastgeber wie beim Gast (sanitize-view.ts), leer ohne Buchstaben und Ziffern */
export const cleanName = (s: unknown): string => {
  const n = cut(
    nameChars(String(s || ''))
      .replace(/ +/g, ' ')
      .trim(),
    NAME_MAX,
  );
  return /[\p{L}\p{Nd}]/u.test(n) ? n : '';
};

/** Nimmt eine Verbindung gar nicht erst an (PeerJS verwirft das Angebot) */
class OnlyJson {
  constructor() {
    throw new Error('Verbindung abgelehnt, nur JSON');
  }
}

/**
 * Das Format wählt bei PeerJS, wer sich verbindet, und jeder Peer nimmt Verbindungen an, auch ein Gast. Alles außer
 * JSON glaubt den Längen in der Nachricht und legt Speicher dafür an, bevor unser Code sie sieht. `ids.test.ts` prüft,
 * dass PeerJS kein weiteres Format kennt.
 */
const serializers = Object.fromEntries(
  ['raw', 'binary', 'binary-utf8', 'default'].map((k) => [k, OnlyJson as never]),
) as PeerOptions['serializers'];

/**
 * Verbindungsoptionen. Für lokale Tests lässt sich ein eigener PeerServer per URL einstellen:
 * `?peerhost=127.0.0.1&peerport=9000&noice=1`
 */
export function peerOptions(): PeerOptions {
  const q = new URLSearchParams(location.search);
  const o: PeerOptions = { debug: 0, serializers };
  const host = q.get('peerhost');
  if (host) {
    o.host = host;
    o.port = parseInt(q.get('peerport') || '9000', 10);
    o.path = q.get('peerpath') || '/';
    o.secure = q.get('peersecure') === '1';
  }
  // Eigener TURN-Zugang (src/net/ice.ts), Google-STUN bleibt vorn wie im PeerJS-Standard. config steht immer, sonst
  // nähme PeerJS seine eingebauten TURN-Server (turn.peerjs.com, W52), die es nicht mehr gibt
  o.config = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, ...(iceServers() ?? [])] };
  if (q.get('noice')) o.config = { iceServers: [] };
  return o;
}
