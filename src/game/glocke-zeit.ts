/*
 * Glocke: Wer hat zuerst gehauen? Ohne DOM, Netz und eigene Uhr, alle Zeiten kommen von außen.
 *
 * AM GERÄT (glClaim): Zwei Zeitpunkte derselben Uhr reichen. `at` ist der Moment, in dem ein Bild wirklich zu sehen war,
 *   `touch` der Moment der Berührung. In der App liefert sie der native Tisch, im Browser requestAnimationFrame und
 *   event.timeStamp. Verschickt wird nur der Abstand, nie eine Uhrzeit. Solange eine Fünf zu sehen ist oder ein Schlag
 *   jetzt noch einer gälte und keiner kam, meldet das Gerät alle GL_STILL_MS „bis hier nichts“: glClaim mit dem jetzigen
 *   Moment, danach noch einmal. So widerspricht die Meldung nie einem Schlag, der kurz nach einem neuen Bild noch dem
 *   alten gilt. Wer die Berührung zuerst sieht, muss auch melden: Kommt ein Finger von 890 erst an, wenn „bis 900 nichts“
 *   schon weg ist, zählt er als 900. Zeichnet die App den Tisch, meldet also die App und nicht das Web dahinter.
 *
 * BEIM GASTGEBER (GlRace): Je Fünf ein Rennen. Der Kanal ist geordnet, „nichts bis 900“ heißt also sicher, dass von dort
 *   kein schnellerer Schlag unterwegs ist. Das Urteil fällt, sobald alle geschlagen haben oder über der besten Zeit samt
 *   GL_TIE_MS sind, spätestens GL_WAIT_MS nach dem ersten Schlag. Bis dahin darf niemand erfahren, dass gehauen wurde, das
 *   Rennen gehört also nie in den Stand oder die Ansicht. Solange eins läuft (glHot), wartet auch die nächste Karte.
 *
 * Gelogene Zeiten: Wer „bis 900 nichts“ gemeldet hat, kann nicht 800 behaupten, und älter als GL_WAIT_MS ist kein Schlag.
 *   Strenger nach dem Ping geprüft träfe es ehrliche Leute, deren Paket verloren ging (nachgespielt). Gegen ein Programm,
 *   das selbst haut, hilft beides nicht. Um Coins geht es trotzdem (User, 27.12.2026), `coins: false` in games.json schaltet ab.
 */
import type { GlClaim, GlVerdict } from './glocke-typen';

/** Enger beieinander gilt als gleichzeitig */
export const GL_TIE_MS = 20;
/** So lange nach einem neuen Bild war der Finger noch für das vorige unterwegs */
export const GL_GRACE_MS = 250;
/** Abstand der Meldungen „bis hier nichts“ */
export const GL_STILL_MS = 100;
/** Länger wartet niemand auf ein stummes Gerät, und länger darf auch kein Schlag unterwegs gewesen sein */
export const GL_WAIT_MS = 1500;
/** So lange dagegen bei jemandem, dem die Karten vorgelesen werden (VoiceOver) */
export const GL_SLOW_MS = 4000;
/**
 * Schneller zählt kein Schlag auf eine vorgelesene Karte: Wer sie sieht, während sie vorgelesen wird, gewönne sonst jeden
 * Haufen. Knapp unter der Mitte dessen, was Leute mit Hinsehen brauchen (HAND in src/bots/glocke.ts)
 */
export const GL_READ_MS = 1000;
/** So lange dreht sich die Karte, erst dann ist sie überall zugleich zu sehen */
export const GL_FLIP_MS = 400;

/** Ein Bild, wie es an diesem Gerät zu sehen war */
export interface GlSeen {
  bild: number;
  five: boolean;
  at: number;
  /** Wird vorgelesen: wann der Satz zu Ende war, Infinity, solange er läuft. Fehlt bei allen, die hinsehen */
  read?: number;
}

/** Welches Bild ein Schlag meint und wie lange es schon da war. `seen` in der Reihenfolge der Bilder */
export function glClaim(seen: readonly GlSeen[], touch: number): GlClaim | null {
  let i = seen.length - 1;
  while (i >= 0 && seen[i].at > touch) i--;
  if (i < 0) return null;
  // Vorgelesen weiß man schon mit dem Aufdecken, welche Karte gemeint ist. Nur eine Fünf davor geht noch vor
  const alt = seen[i].read === undefined || (seen[i - 1]?.five && !seen[i].five);
  if (i && alt && touch - seen[i].at < GL_GRACE_MS) i--;
  while (i && seen[i].five && seen[i - 1].five) i--;
  const { bild, at, read } = seen[i];
  return { bild, ms: Math.round(read === undefined ? touch - at : Math.max(GL_READ_MS, touch - read)) };
}

/** Ein Ping: abgeschickt und zurück nach der eigenen Uhr, dazwischen die Uhr des Gastgebers */
export interface GlPing {
  sent: number;
  host: number;
  back: number;
}

/** Uhr des Gastgebers minus eigene Uhr. Der schnellste Ping irrt am wenigsten */
export function glOffset(pings: readonly GlPing[]): number | null {
  if (!pings.length) return null;
  const b = pings.reduce((a, p) => (p.back - p.sent < a.back - a.sent ? p : a));
  return b.host - (b.sent + b.back) / 2;
}

/** Rennen um eine Fünf, nur beim Gastgeber */
export interface GlRace {
  bild: number;
  /** Wann das Bild überall zu sehen war, Uhr des Gastgebers */
  at: number;
  /** Seit wann die Fünf zugedeckt ist */
  end?: number;
  /** Wer mitspielt */
  ids: readonly string[];
  hit: Record<string, number>;
  /** Bis hierhin kam sicher nichts */
  still: Record<string, number>;
  /** Ankunft des ersten Schlags */
  since?: number;
  /** Wem die Karten vorgelesen werden */
  slow?: ReadonlySet<string>;
}

export const glRace = (bild: number, at: number, ids: readonly string[]): GlRace => ({
  bild,
  at,
  ids,
  hit: {},
  still: {},
});

/** Läuft ein Rennen, in dem schon jemand gehauen hat? */
export const glHot = (R: readonly GlRace[]): boolean => R.some((r) => r.since !== undefined);

const waitOf = (r: GlRace, id: string): number => (r.slow?.has(id) ? GL_SLOW_MS : GL_WAIT_MS);
/** Auf wen das Urteil noch wartet, geht nach der langsamsten Person ohne Schlag */
const waitFor = (r: GlRace): number =>
  Math.max(GL_WAIT_MS, ...r.ids.filter((id) => !(id in r.hit)).map((id) => waitOf(r, id)));

const okMs = (ms: number): boolean => Number.isFinite(ms) && ms >= 0;

/** Ein Schlag auf die Fünf kommt an. Je Person zählt der erste. Falsch: Er gehört zu keinem Rennen mehr */
export function glHit(R: readonly GlRace[], id: string, h: GlClaim, now: number): boolean {
  const r = R.find((x) => x.bild === h.bild);
  if (!r || !r.ids.includes(id) || !okMs(h.ms)) return false;
  if (r.still[id] === Infinity || (r.end !== undefined && now - r.end > waitOf(r, id) + GL_GRACE_MS)) return false;
  r.hit[id] ??= Math.max(h.ms, r.still[id] ?? 0, now - r.at - waitOf(r, id));
  r.since ??= now;
  // Auf frühere Fünfen kam von hier nichts, sonst wäre es schon da
  glStill(R, id, { bild: h.bild, ms: 0 });
  return true;
}

/** „Bis hier nichts“ kommt an. Wer schon ein späteres Bild meldet, hat auf die früheren nicht gehauen */
export function glStill(R: readonly GlRace[], id: string, h: GlClaim): void {
  if (!okMs(h.ms)) return;
  for (const r of R) if (r.bild <= h.bild) r.still[id] = Math.max(r.still[id] ?? 0, r.bild < h.bild ? Infinity : h.ms);
}

/** Wann spätestens entschieden wird, null: kein Schlag bisher */
export const glDeadline = (R: readonly GlRace[]): number | null => {
  const r = R.find((x) => x.since !== undefined);
  return r ? r.since! + waitFor(r) : null;
};

/** Das Urteil, null: noch warten. Die frühere Fünf geht vor */
export function glVerdict(R: readonly GlRace[], now: number): GlVerdict | null {
  const r = R.find((x) => x.since !== undefined);
  if (!r) return null;
  const da = Object.entries(r.hit).sort((a, b) => a[1] - b[1]);
  const best = da[0][1];
  const offen = r.ids.some((id) => !(id in r.hit) && (r.still[id] ?? 0) < best + GL_TIE_MS);
  if (offen && now < r.since! + waitFor(r)) return null;
  const eng = da.filter(([, ms]) => ms - best < GL_TIE_MS);
  if (eng.length > 1) return { tie: eng.map(([id]) => id), ms: best };
  return { win: da[0][0], ms: best, ...(da[1] ? { lead: da[1][1] - best } : {}) };
}
