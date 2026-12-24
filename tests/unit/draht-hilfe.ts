/*
 * Nachgebautes PeerJS für Tests am echten Gastgeber und am echten Gast (src/net/host.ts, src/net/guest.ts): Leitungen und
 * Peers melden sich nur, wenn der Test es will, sonst verhalten sie sich wie die echten. close() meldet auch auf der
 * eigenen Seite „close“, aber nur, wenn die Leitung offen war.
 */
import { vi } from 'vitest';

export type Msg = Record<string, unknown>;
type Fn = (x?: unknown) => void;

class Melder {
  private fns = new Map<string, Set<Fn>>();
  on(ev: string, fn: Fn): void {
    if (!this.fns.has(ev)) this.fns.set(ev, new Set());
    this.fns.get(ev)!.add(fn);
  }
  off(ev: string, fn: Fn): void {
    this.fns.get(ev)?.delete(fn);
  }
  emit(ev: string, x?: unknown): void {
    [...(this.fns.get(ev) ?? [])].forEach((fn) => fn(x));
  }
}

/** Eine Leitung, von der Seite aus, die der Test prüft */
export class Leitung extends Melder {
  sent: Msg[] = [];
  /** Diese Seite hat sie geschlossen, auch wenn sie nie offen war */
  zu = false;
  constructor(
    public open = true,
    public to = '',
  ) {
    super();
  }
  send(m: Msg): void {
    // Wie über den Draht: Was danach am Stand geändert wird, ändert nichts mehr an der Nachricht
    this.sent.push(JSON.parse(JSON.stringify(m)) as Msg);
  }
  close(): void {
    this.zu = true;
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
  /** Die Verbindung kommt zustande */
  auf(): void {
    this.open = true;
    this.emit('open');
  }
  /** Nachricht von der anderen Seite */
  hoert(m: Msg): void {
    this.emit('data', JSON.parse(JSON.stringify(m)));
  }
  von(t: string): Msg[] {
    return this.sent.filter((m) => m.t === t);
  }
}

/** Alle Peers dieses Tests in der Reihenfolge ihres Aufbaus */
export const peers: PeerNachbau[] = [];

export class PeerNachbau extends Melder {
  open = false;
  disconnected = false;
  destroyed = false;
  reconnects = 0;
  /** Verbindungsversuche dieses Peers */
  wege: Leitung[] = [];
  /** Tischcode beim Gastgeber, leer beim Gast */
  id: string;
  constructor(id?: unknown) {
    super();
    this.id = typeof id === 'string' ? id : '';
    peers.push(this);
  }
  auf(): void {
    Object.assign(this, { open: true, disconnected: false });
    this.emit('open', this.id);
  }
  /** Der Vermittlungsserver ist weg */
  weg(): void {
    Object.assign(this, { open: false, disconnected: true });
    this.emit('disconnected');
  }
  fehler(type: string): void {
    this.emit('error', { type });
  }
  connect(to: string): Leitung {
    const l = new Leitung(false, to);
    this.wege.push(l);
    return l;
  }
  reconnect(): void {
    this.reconnects++;
  }
  disconnect(): void {
    this.weg();
  }
  destroy(): void {
    Object.assign(this, { open: false, destroyed: true });
  }
}

export const peerlib = { loadPeer: async () => undefined, peerLib: () => ({ Peer: PeerNachbau }) };

/** Nachgeladene Stücke kommen ohne Uhr an, die falschen Uhren stehen dabei */
export async function flush(n = 8): Promise<void> {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
}
export async function wait(ms: number, step = 1000): Promise<void> {
  await flush();
  for (let t = 0; t < ms; t += step) {
    await vi.advanceTimersByTimeAsync(Math.min(step, ms - t));
    await flush(2);
  }
}

/** Speicher des Browsers, `kept` zum Nachsehen */
export function speicher(): Map<string, string> {
  const kept = new Map<string, string>();
  for (const k of ['localStorage', 'sessionStorage'])
    vi.stubGlobal(k, {
      getItem: (x: string) => kept.get(x) ?? null,
      setItem: (x: string, v: string) => void kept.set(x, v),
      removeItem: (x: string) => void kept.delete(x),
    });
  return kept;
}

let start = 1_800_000_000_000;
/** Falsche Uhren, `setImmediate` bleibt echt (flush). Jeder Test beginnt später als der vorige */
export const uhren = (): unknown =>
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    now: (start += 100_000_000),
  });
