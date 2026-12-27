/*
 * Frage 106: War dieses Gerät in einer Partie um Coins selbst ohne Netz? Der Zustand der Leitungen sagt das nicht, im
 * Funkloch gelten sie oft minutenlang weiter als offen. Deshalb zählt nur, was von außen ankommt: eine Nachricht vom
 * anderen Gerät oder eine Antwort vom Vermittlungsserver, gemessen mit Date.now() beim Empfang. So zählt auch ein
 * gesperrtes Handy als weg. Teil von handover.ts (nachgeladen), nie statisch ins Einstiegsstück (einstieg.test.ts).
 */
import { App } from '../ui/app';
import { dlog } from '../ui/devlog';
import { G } from './guest';
import { H } from './host';
import { peerOptions } from './ids';

/**
 * Länger ohne Zeichen heißt selbst weg, dieselbe Frist, nach der beide Seiten die Leitung aufgeben. Gefragt wird im Takt
 * von 4 s, ein Funkloch ab rund 10 s kann also schon zählen. Das ist die ungefährliche Seite: keine Wertung statt einer falschen
 */
const AWAY_MS = 16_000;
/** Steht fest, dass es am Gastgeber liegt, zählt eine eigene Lücke erst ab hier: Beim Warten schaut man in andere Apps */
const SURE_AWAY_MS = 60_000;
/** Ab so einer Lücke muss der Gastgeber beweisen, dass der Tisch noch ihm gehört. Übernehmen kann jemand ab 60 s */
const RIVAL_MS = 40_000;
/** So lange hat der Gastgeber Vorrang, wenn beide ohne Netz waren und der Gast zuerst zurück ist */
const FIRST_MS = 20_000;
/** Wer sich so lange nicht meldet, fehlt vielleicht (zwei Takte) */
const SILENT_MS = 8000;
const ASK_MS = 10_000;

/** `key`: wofür gemessen wird, ein neuer Schlüssel fängt neu an. `gap`: längste Lücke, `back`: Ende der letzten langen */
const N = { key: null as unknown, seen: 0, gap: 0, back: 0, sure: false, proof: false };

function track(key: unknown, seen: number): void {
  if (N.key !== key) Object.assign(N, { key, seen, gap: 0, back: 0, sure: false, proof: false });
}

/** Ein Zeichen von außen */
function sign(at: number): void {
  const gap = at - N.seen;
  if (gap <= 0) return;
  if (gap > AWAY_MS) N.back = at;
  N.gap = Math.max(N.gap, gap);
  N.seen = at;
}

/** Kurze Frage an den Vermittlungsserver. Jede Antwort zählt, es geht nur darum, ob etwas ankommt */
async function ask(): Promise<void> {
  const { key } = N;
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ASK_MS);
  try {
    const { host, port, path = '/', secure } = peerOptions();
    const at = host ? `http${secure ? 's' : ''}://${host}:${port}${path}` : 'https://0.peerjs.com/';
    await fetch(`${at}peerjs/id`, { cache: 'no-store', signal: c.signal });
    if (N.key === key) sign(Date.now());
  } catch {
    /* Keine Antwort, die Lücke wächst weiter */
  } finally {
    clearTimeout(t);
  }
}

/* ---------- Gast ---------- */

/** Jeder Takt, in dem der Gastgeber stumm ist (guestHeartbeat). Meldet er sich wieder, beginnt die Messung neu */
export function guestPulse(): void {
  const pong = G.lastPong;
  track(pong, pong);
  void ask().then(() => {
    if (N.key === pong && N.seen - pong >= AWAY_MS && N.gap <= AWAY_MS) N.sure = true;
  });
}

/** Darf dieser Gast jetzt übernehmen? `off`: Gerade kommt nichts an, oder der Gastgeber hat noch Vorrang */
export function guestNet(now = Date.now()): { off: boolean; away: boolean; since: number } {
  track(G.lastPong, G.lastPong);
  const away = N.gap > (N.sure ? SURE_AWAY_MS : AWAY_MS);
  const since = now - N.back;
  return { off: now - N.seen > AWAY_MS || (away && since < FIRST_MS), away, since };
}

/* ---------- Gastgeber ---------- */

/** Letztes Zeichen je Mensch am Tisch, der noch mitspielt, 0 ohne Leitung */
const guests = (): number[] =>
  (H.st?.players ?? [])
    .filter((p) => !p.bot && p.id !== App.me)
    .map((p) => {
      const c = H.conns.get(p.id);
      return (c?.open && H.info.get(c)?.seen) || 0;
    });

/** Neue Zeichen auswerten. true, solange sich alle melden, dann hat auch niemand den Tisch übernommen */
function look(): boolean {
  const at = guests();
  const last = Math.max(0, ...at);
  track(H.st, last || Date.now());
  if (last) sign(last);
  const all = at.every((t) => Date.now() - t < SILENT_MS);
  // Der Vermittlungsserver hat den Tischcode bestätigt, oder alle haben über ihn hergefunden
  if (all || (N.proof && H.peer?.open)) Object.assign(N, { gap: 0, proof: false });
  if (N.gap >= RIVAL_MS && !N.proof) {
    dlog('net', `Selbst ${Math.round(N.gap / 1000)} s ohne Netz, gehört der Tisch noch hierher?`);
    N.proof = true;
    // Die Leitung gilt vielleicht nur noch hier als offen. Hat jemand anderes den Code, meldet hostOpen „belegt“
    const p = H.peer;
    if (p?.open) {
      p.disconnect();
      p.reconnect();
    }
  }
  return all;
}

/** Jeder Takt des Gastgebers in einer Partie um Coins und nach ihrem Ende */
export function hostPulse(): void {
  if (!look()) void ask();
}

/**
 * Zählt das Ergebnis dieses Gastgebers? `yes`, sobald nach dem Ende etwas von außen ankam und seine Lücke zu kurz für
 * eine Übernahme war oder der Tisch nachweislich noch ihm gehört. `guest`: Jemand anderes hat ihn, dessen Wertung gilt.
 * `no`: Er geht, ohne dass es sich klären ließ.
 */
export async function resultSure(): Promise<'yes' | 'guest' | 'no'> {
  const { st } = H;
  if (!guests().length) return 'yes';
  const from = Date.now();
  look();
  void ask();
  while (st && H.st === st && App.role === 'host') {
    look();
    if (N.seen >= from && !N.proof) return 'yes';
    await new Promise((r) => setTimeout(r, 250));
  }
  if (App.role === 'guest') return 'guest';
  return N.proof || Date.now() - N.seen > SILENT_MS ? 'no' : 'yes';
}
