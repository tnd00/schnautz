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

/** Steuer-, Richtungs- und Spitzklammerzeichen fallen aus Namen, beim Gastgeber wie beim Gast (W55, sanitize-view.ts) */
// eslint-disable-next-line no-control-regex
export const NAME_BAD = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069<>]/g;
export const NAME_MAX = 16;

export const cleanName = (s: unknown): string =>
  cut(
    // W113: Ein ä aus a und zwei Punkten zählt sonst doppelt, und am Ende fehlt ein Buchstabe
    String(s || '')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .replace(NAME_BAD, '')
      .trim(),
    NAME_MAX,
  );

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
