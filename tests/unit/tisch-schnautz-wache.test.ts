/*
 * Wächter für die Szene Schnautz (src/native/tisch/schnautz.ts) über viele Zufallspartien mit 2 bis 8 Plätzen, mit und
 * ohne Wahl des Gebers, Klopfen ab dem ersten Zug und Feuer:
 * 1. Keine Szene verrät eine Karte, die der Leser gerade nicht sehen darf, je Platz gegen den vollen Stand geprüft.
 * 2. Während der Show am Rundenende (echtes Kino, eigene Uhr) steht nichts vor seinem Zeitpunkt aus szShowPlan da.
 * 3. Karten, Kennungen, Gründe, Leben und Knöpfe stimmen mit dem Web-Tisch überein.
 * 4. Das Kino zeigt nur, was schon offen ist, jeder Schritt des Aufdeckens kommt genau einmal und nie zu früh.
 * 5. Auf wen die Uhr wartet, der hat eine Eingabe. Jede angebotene Eingabe wird ausgelöst und angenommen.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { rankOf, suitOf } from '../../src/game/cards';
import { clockTurn } from '../../src/game/clock';
import { dropOf } from '../../src/game/drop';
import type { Reject } from '../../src/game/reject';
import { szShowPlan } from '../../src/game/schnautz-show';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, LogEntry, SchnautzResult, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { SZ_TABLE } from '../../src/content/texts/table-sz';
import type { Built, J, Kino } from '../../src/native/tisch/base';
import { schnautz } from '../../src/native/tisch/schnautz';
import { App } from '../../src/ui/app';
import { cardName } from '../../src/ui/cards';
import { SZK, szSpec } from '../../src/ui/render/schnautz';
import { endFindings, rngF } from './helpers';

const sent = vi.hoisted(() => [] as unknown[]);
vi.mock('../../src/net/dispatch', () => ({ doAct: (a: unknown) => void sent.push(a) }));
vi.mock('../../src/ui/render/index', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/index')>()),
  render: () => {},
}));
vi.mock('../../src/ui/render/log', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/log')>()),
  renderLog: () => {},
}));
// Nach dem Wählen zeichnet selCard den Web-Tisch neu, hier gibt es keinen. Ohne das Original: Es importiert im Kreis,
// und je nach Reihenfolge bekäme die Spec sonst doch das echte renderTable
vi.mock('../../src/ui/table/index', () => ({ renderTable: () => {}, dragOn: () => false, tableBusy: () => false }));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/feedback')>()),
  emit: () => {},
}));

type Teil = { id: string; bild: string | null; wahl?: boolean; tap?: { ok: boolean; grund?: string } };
type Zone = {
  id: string;
  teile?: Teil[];
  felder?: { teile: Teil[] }[];
  anzahl?: number;
  text?: string;
  wert?: { text: string; vorschau?: { text: string } };
};
type Platz = {
  id: string;
  zonen: Zone[];
  zeichen?: string[];
  wert: { zahl: number; text: string };
  etikett?: { text: string; art: string; symbol?: string };
  zustaende: string[];
  sag: string;
};
type Knopf = { id: string; ok: boolean; grund?: string; auswahl?: unknown };

const GAMES = Number(process.env.WACHE ?? 300);
const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
const SUITS = { Kreuz: 'C', Pik: 'S', Herz: 'H', Karo: 'D' } as const;
const T0 = 1_700_000_000_000;

const face = (c: Card): string => suitOf(c) + rankOf(c);
const cards = (x: unknown): Card[] => (Array.isArray(x) ? (x as Card[]) : []);
const partsOf = (z: Zone): Teil[] => [...(z.teile ?? []), ...(z.felder ?? []).flatMap((f) => f.teile)];
const plaetzeOf = (s: J): Platz[] => s.plaetze as Platz[];
const middleOf = (s: J): Zone[] => (s.mitte as { zonen: Zone[] }).zonen;
const knoepfeOf = (s: J): Knopf[] => ((s.leiste as J | undefined)?.knoepfe as Knopf[] | undefined) ?? [];

/** Alle Karten, die ein Text beim Namen nennt („Herz 9“, „Karo J, Bube“, siehe cardName) oder als Code trägt, dazu jedes `bild` */
function named(x: unknown, out = new Set<string>()): Set<string> {
  if (typeof x === 'string') {
    for (const [, s, r] of x.matchAll(/(Kreuz|Pik|Herz|Karo) (10|[2-9JQKA])\b/g))
      out.add(SUITS[s as 'Pik'] + (r === 'J' ? 'B' : r === 'Q' ? 'D' : r));
    for (const [, c] of x.matchAll(/(?:^|[^A-Za-z0-9])([CSHD](?:10|[2-9BDKA]))(?![A-Za-z0-9])/g)) out.add(c);
  } else if (Array.isArray(x)) x.forEach((y) => named(y, out));
  else if (x && typeof x === 'object') Object.values(x).forEach((y) => named(y, out));
  return out;
}

/** Karten, die der Web-Tisch in diesem HTML zeigt */
const webFaces = (html: string): string[] =>
  [...html.matchAll(/data-r="([^"]+)" data-s="([CSHD])"/g)].map(([, r, s]) => s + r);

/**
 * Was die Szene dem Leser `me` zur Zeit `t` der Show verrät (Infinity ohne Show), obwohl er es nicht sehen darf. `st` ist
 * der volle Stand, `before` der vor dem letzten Zug, `was` die Mitte davor. Der Fahrplan kommt aus den Regeln, nicht aus dem Kino.
 */
function leaks(s: J, me: string, st: State, t = Infinity, before?: View, was: readonly Card[] = []): string[] {
  const out: string[] = [];
  const done = st.phase === 'end' || st.phase === 'over';
  const r = done ? (st.result as SchnautzResult) : null;
  const plan = r && t < Infinity ? szShowPlan(r, false) : null;
  const seatAt = (id: string): number => plan?.seats.find((x) => x.id === id)?.at ?? 0;
  const mid = st.phase === 'choose' ? [] : st.middle.map(face);
  // Was vor dem Zug offen in der Mitte lag, darf noch fliegen
  const seen = new Set<string>([...mid, ...was.map(face)]);
  for (const p of plaetzeOf(s)) {
    const open = p.id === me || (!!r && t >= seatAt(p.id));
    const own = open ? cards(r?.hands[p.id] ?? st.hands[p.id]).map(face) : [];
    own.forEach((c) => seen.add(c));
    for (const c of named(p)) if (!own.includes(c)) out.push(`Platz ${p.id} nennt ${c}`);
    // Auch der Handwert verrät etwas
    const hand = p.zonen.find((z) => z.id === `${p.id}:hand`);
    if (!open && hand && (hand.wert || partsOf(hand).length)) out.push(`Hand von ${p.id} vor dem Aufdecken`);
    // Fund E1 von server: Bis zur Enthüllung trägt niemand ein Zeichen als Sieger oder Verlierer
    if (st.phase === 'over' && (App.zerHide || t < (plan?.ms ?? 0))) {
      if (p.zeichen?.length || p.sag.includes('Krone')) out.push(`Krone an ${p.id} vor der Enthüllung`);
      if (['verlierer', 'koenig'].includes(p.etikett?.art ?? '') || /getroffen|vorn/.test(p.zustaende.join()))
        out.push(`Zeichen an ${p.id} vor der Enthüllung`);
    }
    if (!plan || !before) continue;
    if (t < (plan.blinkAt ?? plan.ms))
      if (['verlierer', 'koenig'].includes(p.etikett?.art ?? '') || /getroffen|vorn/.test(p.zustaende.join()))
        out.push(`Folge an ${p.id} vor dem Herz`);
    const q = before.players.find((x) => x.id === p.id)!;
    if (t < (plan.flyAt ?? plan.ms)) {
      if (p.wert.text !== SZ_TABLE.lives(q)) out.push(`Leben von ${p.id} vor dem Flug`);
      if (p.zustaende.includes('raus') !== q.out) out.push(`Zustand raus an ${p.id} vor dem Flug`);
      if (['boje', 'blasen'].includes(p.etikett?.symbol ?? '')) out.push(`Folge an ${p.id} vor dem Flug`);
    }
  }
  if (plan && t < plan.ms && s.ergebnis) out.push('Ergebnis vor dem Ende der Show');
  if (App.zerHide && s.ergebnis) out.push('Ergebnis vor der Enthüllung');
  for (const c of named({ ...s, plaetze: null }))
    if (!seen.has(c)) out.push(`Mitte, Leiste, Status oder Blatt nennt ${c}`);
  return out;
}

/** Unterschiede zwischen Szene und den Modellen, aus denen renderTable gerade den Web-Tisch zeichnen würde */
function apart(s: J, v: View): string[] {
  const out: string[] = [];
  const eq = (what: string, a: unknown, b: unknown): void => {
    if (JSON.stringify(a) !== JSON.stringify(b))
      out.push(`${what}: Szene ${JSON.stringify(a)} Web ${JSON.stringify(b)}`);
  };
  /** Karten einer Reihe mit Kennung, Bild, Auswahl und Grund */
  const row = (what: string, parts: Teil[], html: string): void => {
    const tags = [...html.matchAll(/<(?:div|button) class="card[^>]*>/g)].map((x) => x[0]);
    const live = v.phase === 'choose' || v.phase === 'play';
    eq(
      `${what} Bilder`,
      parts.flatMap((t) => t.bild ?? []),
      webFaces(html),
    );
    if (parts.some((t) => t.bild === null)) return eq(`${what} Rücken`, parts.length, tags.length);
    eq(
      `${what} Kennungen`,
      parts.map((t) => t.id),
      tags.map((t) => /data-(?:fk|key)="([^"]+)"/.exec(t)?.[1]),
    );
    eq(
      `${what} gewählt`,
      parts.map((t) => !!t.wahl),
      tags.map((t) => t.includes('aria-pressed="true"')),
    );
    eq(
      `${what} Grund`,
      parts.map((t) => (live ? (t.tap?.grund ?? '') : '')),
      tags.map((t) => /aria-description="([^"]*)"/.exec(t)?.[1] ?? ''),
    );
  };
  for (const p of plaetzeOf(s)) {
    const parts = p.zonen.flatMap(partsOf);
    if (p.id !== App.me) {
      const m = szSpec.seat(
        v,
        v.players.find((x) => x.id === p.id)!,
      )!;
      eq(
        `Karten bei ${p.id}`,
        parts.map((t) => t.bild),
        webFaces(m.body),
      );
      eq(
        `Rücken bei ${p.id}`,
        (p.zonen[0]?.anzahl ?? 0) - parts.length,
        (m.body.match(/class="card back/g) ?? []).length,
      );
      eq(`Leben bei ${p.id}`, p.wert.text, /title="([^"]*)"/.exec(m.value ?? '')?.[1]);
      eq(`raus bei ${p.id}`, p.zustaende.includes('raus'), m.st.includes('out'));
      eq(`dran bei ${p.id}`, p.zustaende.includes('dran'), m.st.includes('turn'));
      continue;
    }
    const m = szSpec.me(v)!;
    if ('out' in m) continue;
    row('eigene Hand', parts, m.rows);
    const wert = p.zonen[0]?.wert;
    // Nach dem Aufdecken schreibt der Web-Tisch „30½“, die Szene bleibt bei „30,5“
    const pill = (m.head?.pill ?? '').replace(/<[^>]*>/g, '').replace('½', ',5');
    if (wert && !pill.includes(wert.text)) out.push(`Handwert: Szene ${wert.text} Web ${pill}`);
    eq('Vorschau', !!wert?.vorschau, pill.includes('→'));
    if (wert?.vorschau && !pill.endsWith(wert.vorschau.text) && !pill.includes(`→ ${wert.vorschau.text} `))
      out.push(`Vorschau: Szene ${wert.vorschau.text} Web ${pill}`);
    const html = `${(m.bar?.btns ?? []).map((b) => `data-act="${b.act}"`).join()}${szSpec.status(v).quick ?? ''}`;
    eq(
      'Knöpfe',
      knoepfeOf(s)
        .map((k) => k.id)
        .sort(),
      [...html.matchAll(/data-act="([a-z]+)"/gi)].map((x) => x[1]).sort(),
    );
  }
  const c = szSpec.center(v)!;
  const [deck, middle] = middleOf(s);
  row('Mitte', partsOf(middle), c.stacks[1].body);
  eq('Stapel', deck.anzahl, c.stacks[0].count);
  eq('geschoben', middle.text, c.stacks[1].cnt?.text);
  return out;
}

const OUT = process.env.TISCH_OUT;
let files = 0;
/** Szene für pruefe.py ablegen */
function save(szene: J): void {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `sz-wache-${files++}.json`), JSON.stringify({ e: 'szene', szene: { ...szene, seq: 1 } }));
}
let builds = 0;
let kinos = 0;
/** Szene bauen, dabei jede tausendste ablegen */
function scene(v: View): Built {
  const b = schnautz.build(v);
  if (builds++ % 1000 === 0) save(b.szene);
  return b;
}

function look(pid: string, v: View): void {
  Object.assign(App, { me: pid, role: pid === 'h' ? 'host' : 'guest', busy: false, view: v });
  App.sel = { h: null, m: null };
  sent.length = 0;
}

const found = new Map<string, string>();
const note = (k: string, detail: string): void => void (found.has(k) || found.set(k, detail));
/** Gleiche Funde an verschiedenen Plätzen und Karten zählen als einer */
const kind = (x: string): string => x.split(': ')[0].replace(/ (?:[a-h]|[CSHD][0-9BDKA]+)(?= |$)/g, '');
const count = {
  fluege: 0,
  stempel: 0,
  versunken: 0,
  lagen: 0,
  zuege: 0,
  show: 0,
  letzte: 0,
  geber: 0,
  frueh: 0,
  ziehen: 0,
  raus: 0,
  heiss: 0,
  ohneSchieben: 0,
  sofortRaus: 0,
  mitgezahlt: 0,
};

/** Einen Tipp der Szene auslösen, zurück der Zug, den er schickt, oder der Grund */
function hit(b: Built, v: View, id: string): { a: Action | null; r: Reject | null } {
  let r: Reject | null = null;
  sent.length = 0;
  b.hits.get(id)?.(v, { fail: (_v, x) => void (r = x), mine: () => {} });
  return { a: (sent[0] as Action | undefined) ?? null, r };
}

/** Alles, was die Szene diesem Platz gerade anbietet, auslösen und vom Gastgeber prüfen lassen. true, wenn etwas ging */
function tryAll(st: State, pid: string, v: View, pick: () => number): boolean {
  look(pid, v);
  const b = scene(v);
  const lage = `${st.phase} ${pid} Hand ${JSON.stringify(v.hands[pid])} Mitte ${v.middle.join()} Klopfer ${v.knocker}`;
  let any = false;
  const good = (what: string, a: Action | null): void => {
    count.zuege++;
    const r = a ? act(structuredClone(st), pid, a, () => 0.5) : 'kein Zug';
    if (r) note(`${what} angeboten, aber abgelehnt`, `${lage} ${JSON.stringify(a)} -> ${JSON.stringify(r)}`);
    else any = true;
  };
  const parts = [...plaetzeOf(b.szene).flatMap((p) => p.zonen), ...middleOf(b.szene)].flatMap(partsOf);
  for (const t of parts.filter((x) => x.tap && !x.tap.ok)) {
    if (!t.tap!.grund) note('graue Karte ohne Grund', lage);
    const { a, r } = hit(b, v, t.id);
    if (a || !r) note('graue Karte schickt einen Zug oder schweigt', lage);
  }
  const ok = parts.filter((t) => t.tap?.ok);
  if (ok.length) {
    const h = Math.floor(pick() * 3);
    const m = Math.floor(pick() * 3);
    for (const id of [`hand:${h}`, `mid:${m}`]) {
      if (knoepfeOf(scene(v).szene).find((k) => k.id === 'swap')?.ok) note('Tauschen geht ohne Auswahl', lage);
      if (hit(b, v, id).a) note('Wählen schickt schon einen Zug', lage);
    }
    const b2 = scene(v);
    apart(b2.szene, v).forEach((x) => note(`mit Auswahl ${kind(x)}`, `${x} ${lage}`));
    const { a } = hit(b2, v, 'swap');
    if (JSON.stringify(a) !== JSON.stringify({ type: 'swap', h, m })) note('Tauschen nimmt andere Karten', lage);
    good('Tauschen', a);
    // Die Vorschau hält, was sie verspricht
    const zahl = (plaetzeOf(b2.szene)[0].zonen[0].wert as { vorschau?: { zahl: number } }).vorschau?.zahl;
    const after = structuredClone(st);
    if (a) act(after, pid, a, () => 0.5);
    const hand = cards(after.hands[pid]);
    look(pid, v);
    const v2 = { ...v, hands: { ...v.hands, [pid]: hand } } as View;
    const now = (plaetzeOf(scene(v2).szene)[0].zonen[0].wert as unknown as { zahl: number }).zahl;
    if (after.round === st.round && hand.length && zahl !== now)
      note('Vorschau stimmt nicht', `${zahl} ${now} ${lage}`);
    look(pid, v);
  }
  const drops = [...b.drops.values()];
  if (ok.length && drops.length !== 18) note('Ziele beim Ziehen fehlen', `${drops.length} ${lage}`);
  const d = drops[Math.floor(pick() * drops.length)];
  if (d) {
    count.ziehen++;
    const r = dropOf(v, pid, d.key, d.dst);
    if (!r.ok) note('Ziehen angeboten, Regel lehnt ab', lage);
    else {
      sent.length = 0;
      schnautz.commit(v, r.a);
      good('Ziehen', sent[0] as Action);
    }
  }
  if (st.phase === 'play' && st.rules.noPass) {
    count.ohneSchieben++;
    if (knoepfeOf(b.szene).some((k) => k.id === 'pass')) note('Schieben steht noch da', lage);
  }
  for (const k of knoepfeOf(b.szene)) {
    // Vorspulen, Neue Partie und Zur Lobby prüft tisch-base.test.ts
    if (k.id === 'swap' || k.id === 'ffwd' || k.auswahl) continue;
    const { a, r } = hit(b, v, k.id);
    if (k.ok) good(`Knopf ${k.id}`, a);
    else if (a || !r || !k.grund) note(`Knopf ${k.id} gesperrt ohne Grund`, lage);
    if (!k.ok && k.id === 'knock') count.frueh++;
  }
  look(pid, v);
  return any;
}

function table(g: number): { st: State; rng: () => number } {
  const n = 2 + (g % 7);
  const rng = rngF(9100 + g);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'schnautz' }, rng);
  const rules = { seats: 8, turnSecs: 20, lives: 1 + (g % 3), dealerChoice: g % 2 === 0, knockFirst: g % 3 === 1 };
  const neu = { oneSwim: g % 4 === 1, low21: g % 5 === 2, noPass: g % 6 === 5 };
  act(st, 'h', { type: 'rules', rules: { ...rules, ...neu, feuer: g % 4 !== 3, knockDouble: g % 5 === 0 } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return { st, rng };
}

/** Eine Lage prüfen: Geheimnisse und Gleichheit mit dem Web-Tisch */
function check(st: State, pid: string, v: View, t = Infinity, before?: View, kino?: Kino): void {
  const s = { ...scene(v).szene, ...(kino ? { kino } : {}) } as J;
  if (kino && kinos++ % 50 === 0) save(s);
  const at = `${st.phase} ${pid} t=${t} hide=${App.zerHide}`;
  leaks(s, pid, st, t, before).forEach((x) => note(kind(x), `${x} ${at}`));
  apart(s, v).forEach((x) => note(kind(x), `${x} ${at}`));
  const ids = [...plaetzeOf(s).flatMap((p) => [p, ...p.zonen]), ...middleOf(s)];
  const all = [...ids.map((x) => x.id), ...ids.flatMap((x) => partsOf(x as Zone)).map((x) => x.id)];
  if (new Set(all).size !== all.length) note('Kennung doppelt', `${all.join()} ${at}`);
}

/** Kino nach einem Zug: nur bekannte Karten, und jede landet als das, was die neue Szene dort zeigt */
function moved(st: State, pid: string, before: View, n0: number): void {
  const v = viewFor(st, pid);
  look(pid, v);
  const s = scene(v).szene;
  const kino = schnautz.kino!(
    before,
    v,
    v.log.filter((e) => e.n > n0),
  );
  const swap = ['swap', 'swapAll', 'take', 'renew'].includes(st.last?.k ?? '');
  const at = `${pid} ${JSON.stringify(st.last)} ${JSON.stringify(kino)}`;
  if (swap !== !!kino) note('Flug fehlt oder ist zu viel', at);
  if (!kino) return;
  if (count.fluege++ % 20 === 0) save({ ...s, kino });
  leaks({ ...s, kino }, pid, st, Infinity, undefined, before.middle).forEach((x) =>
    note(`Flug ${kind(x)}`, `${x} ${at}`),
  );
  const parts = [...plaetzeOf(s).flatMap((p) => p.zonen), ...middleOf(s)].flatMap(partsOf);
  const orte = [...plaetzeOf(s).flatMap((p) => p.zonen), ...middleOf(s)].flatMap((z) => [
    z.id,
    ...((z.felder ?? []) as unknown as { id: string }[]).map((f) => f.id),
  ]);
  for (const x of kino.schritte as unknown as { teile: string[]; bild?: string[]; von: string; nach: string }[]) {
    if (!orte.includes(x.von) || !orte.includes(x.nach)) note('Flug ohne Ort', at);
    x.teile.forEach((id, i) => {
      const t = parts.find((y) => y.id === id);
      if (t && t.bild !== (x.bild?.[i] ?? null)) note('Flug landet als andere Karte', at);
    });
  }
}

/** Prüft die Schritte des Aufdeckens zur Zeit `t` und zählt sie in `got` */
function steps(kino: Kino | undefined, st: State, pid: string, t: number, got: Map<string, number>): void {
  const plan = szShowPlan(st.result as SchnautzResult, false);
  const add = (k: string, from: number | null): void => {
    got.set(k, (got.get(k) ?? 0) + 1);
    if (from == null || t < from) note('Schritt zu früh', `${k} t=${t} ab ${from} ${st.phase} ${pid}`);
  };
  const seatAt = (id: string): number | null => plan.seats.find((x) => x.id === id)?.at ?? null;
  let last = 0;
  for (const x of (kino?.schritte ?? []) as (Kino['schritte'][number] & Record<string, unknown>)[]) {
    if (x.beiMs < last || x.beiMs + (x.dauerMs ?? 0) > kino!.dauerMs)
      note('Schritt außerhalb des Kinos', JSON.stringify(kino));
    last = x.beiMs;
    if (x.art === 'umdrehen') for (const id of x.teile as string[]) add(`offen ${id}`, seatAt(id.split(':')[0]));
    else if (x.art === 'markieren' && x.symbol === 'herzbruch') add(`Herz ${String(x.ziel)}`, plan.blinkAt);
    else if (x.art === 'markieren') add(`Wert ${String(x.ziel)}`, seatAt(String(x.ziel).split(':')[0]));
    else if (x.vorlage === 'lebenWeg') add(`Leben ${String(x.ort)}`, plan.flyAt);
    else if (x.vorlage === 'versinken') add(`versinkt ${String(x.ort)}`, plan.ms);
    else if (x.vorlage === 'stempel') add('Stempel', plan.liftAt);
  }
}

/** Alle Schritte, die eine Show für diesen Leser haben muss */
function wanted(st: State, pid: string): string[] {
  const r = st.result as SchnautzResult;
  const lost = Object.keys(r.changes);
  const out = [
    ...Object.keys(r.hands).flatMap((id) => (id === pid ? [] : [0, 1, 2].map((i) => `offen ${id}:hand:${i}`))),
    ...Object.keys(r.hands).map((id) => `Wert ${id}:hand`),
    ...lost.flatMap((id) => [`Herz ${id}`, `Leben ${id}`]),
    ...(r.reason === 'knock' ? [] : ['Stempel']),
    ...(st.phase === 'over' ? lost.filter((id) => r.changes[id].to === 'out').map((id) => `versinkt ${id}`) : []),
  ];
  return out.sort();
}

let tables = 0;
/** Die Show am Rundenende mit dem echten Kino, kurz vor und an jedem Zeitpunkt des Fahrplans */
function show(st: State, pid: string, before: View): void {
  const v = viewFor(st, pid);
  look(pid, v);
  // Die Uhr springt zurück, sonst gälte noch die Wartezeit der Partie davor
  App.holdUntil = 0;
  vi.setSystemTime(T0);
  const e = st.log.filter((x): x is Extract<LogEntry, { k: 'result' }> => x.k === 'result').at(-1)!;
  SZK.result!({ v, prev: before, fresh: [e], me: pid, seqd: false }, e);
  const plan = szShowPlan(st.result as SchnautzResult, false);
  const marks = [...plan.seats.map((x) => x.at), plan.blinkAt, plan.flyAt, plan.bannerAt, plan.ms];
  const times = new Set([0, ...marks.flatMap((x) => (x == null ? [] : [x - 1, x]))]);
  // Am Partieende bleibt der Sieger auch nach der Show noch verborgen (hideShithead, sceneEnd). Ohne das Stück der
  // Zeremonie ist er es nie, dann hält ihn die Show selbst zurück
  for (const hide of st.phase === 'over' ? [st.winner ?? '', ''] : ['']) {
    const got = new Map<string, number>();
    App.code = `T${tables++}`;
    for (const t of [...times].sort((a, b) => a - b)) {
      count.show++;
      App.zerHide = hide;
      vi.setSystemTime(T0 + t);
      // Reihenfolge wie in index.ts: erst die Szene, dann ihr Kino
      scene(v);
      const kino = schnautz.kino!(v, v, []);
      steps(kino, st, pid, t, got);
      check(st, pid, v, t < plan.ms ? t : Infinity, before, kino);
    }
    if (got.has('Stempel')) count.stempel++;
    if ([...got.keys()].some((k) => k.startsWith('versinkt'))) count.versunken++;
    const list = [...got].flatMap(([k, n]) => Array<string>(n).fill(k)).sort();
    if (JSON.stringify(list) !== JSON.stringify(wanted(st, pid)))
      note('Schritte fehlen oder doppelt', `${st.phase} ${pid} ${list.join()} statt ${wanted(st, pid).join()}`);
  }
  // Am Rundenende 250 ms danach, wie am Web-Tisch (App.holdUntil)
  vi.setSystemTime(T0 + plan.ms + 250);
  if (!scene(v).szene.ergebnis) note('kein Ergebnis nach der Show', `${st.phase} ${pid}`);
  if (plan.hot) count.heiss++;
}

beforeAll(async () => {
  const none = (): null => null;
  const noop = (): void => {};
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: none,
    addEventListener: noop,
    removeEventListener: noop,
    getElementById: none,
  });
  await import('../../src/ui/schnautz/kino');
  vi.useFakeTimers({ now: T0, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.assign(App, { me: '', role: null, zerHide: '', busy: false, view: null, holdUntil: 0 });
  App.sel = { h: null, m: null };
});

describe('Szene Schnautz', () => {
  // Unter voller Last auf dem Mac dauert es ein Mehrfaches. Hängen kann es nicht, jede Partie hat eine Grenze
  it(`verrät nichts, gleicht dem Web-Tisch und bietet nur gültige Züge, ${GAMES} Partien`, { timeout: 600000 }, () => {
    for (let g = 0; g < GAMES; g++) {
      const { st, rng } = table(g);
      const pick = rngF(77 + g);
      let guard = 0;
      while (st.phase !== 'over' && guard++ < 3000) {
        const waits = clockTurn(st).ids;
        const other = st.players[guard % st.players.length].id;
        // Der Wartende und reihum ein anderer Platz. Die ersten Partien (alle Tischgrößen) sind dicht geprüft
        const who = [...new Set([waits[0], other])].filter(Boolean);
        const near = pick() < (g < 21 ? 0.5 : 0.08);
        const before = who.map((pid) => viewFor(st, pid));
        if (near && (st.phase === 'choose' || st.phase === 'play'))
          who.forEach((pid, i) => {
            count.lagen++;
            if (st.phase === 'choose') count.geber++;
            if (st.players.find((p) => p.id === pid)?.out) count.raus++;
            look(pid, before[i]);
            check(st, pid, before[i]);
            if (!tryAll(st, pid, before[i], pick) && waits.includes(pid))
              note('wartet ohne Eingabe', `${st.phase} ${pid} g=${g}`);
          });
        // Der Verlauf macht jede Kopie des Stands teuer, die Regeln brauchen ihn nicht
        st.log = st.log.slice(-10);
        if (st.phase === 'end') {
          // „Nächste Runde“ aus dem Blatt der Szene, auch wer schon raus ist
          vi.setSystemTime(T0 + 60_000);
          for (const p of st.players) {
            if ((st.phase as State['phase']) !== 'end') break;
            if (!near) {
              act(st, p.id, { type: 'ready' }, rng);
              continue;
            }
            const v = viewFor(st, p.id);
            look(p.id, v);
            const { a } = hit(scene(v), v, 'ready');
            if (a?.type !== 'ready') note('Nächste Runde fehlt', `${p.id} g=${g}`);
            else act(st, p.id, a, rng);
          }
          if (st.phase === 'end') act(st, 'h', { type: 'force' }, rng);
          continue;
        }
        const p = st.players.find((x) => x.id === waits[0])!;
        const a = botDecide(viewFor(st, p.id), rng, 'normal');
        if (!a) throw new Error(`Partie ${g} hängt`);
        const n0 = st.n;
        expect(act(st, p.id, a, rng)).toBeNull();
        const now = st.phase as State['phase'];
        if (near && now !== 'end' && now !== 'over') who.forEach((pid, i) => moved(st, pid, before[i], n0));
        if (now !== 'end' && now !== 'over') continue;
        const res = st.result as SchnautzResult;
        if (res.losers.some((id) => res.vals[id].v !== res.vals[res.losers[0]].v)) count.mitgezahlt++;
        const alt = (id: string): number => before[0].players.find((x) => x.id === id)!.lives;
        if (res.losers.some((id) => res.changes[id].n === 1 && res.changes[id].to === 'out' && alt(id)))
          count.sofortRaus++;
        if (now === 'over') count.letzte++;
        // Jede Show hat bis zu 40 Zeitpunkte: dicht über alle Tischgrößen, danach als Stichprobe
        if (g < 35 || pick() < 0.1) who.forEach((pid, i) => show(st, pid, before[i]));
      }
      expect(st.phase).toBe('over');
      for (const p of st.players)
        for (const hide of [st.winner ?? '', '']) {
          look(p.id, viewFor(st, p.id));
          App.zerHide = hide;
          check(st, p.id, App.view!);
          endFindings(scene(App.view!).szene, st.winner, !!hide).forEach((x) => note(kind(x), `${x} für ${p.id}`));
        }
    }
    console.log('tisch-schnautz-wache', JSON.stringify({ ...count, szenen: builds, funde: found.size }));
    for (const [k, d] of found) console.log(`FUND ${k}\n  ${d}`);
    expect([...found.keys()]).toEqual([]);
    // Der Wächter hat auch wirklich alles gesehen
    for (const [k, x] of Object.entries(count)) expect(x, k).toBeGreaterThan(0);
  });

  it('Gegenprobe: eine eingebaute fremde Karte, ihr Name und ihr Handwert fallen auf', () => {
    const { st } = table(1);
    expect(st.phase).toBe('play');
    const v = viewFor(st, 'h');
    look('h', v);
    const bad = (f: (p: Platz, s: J) => void): string[] => {
      const s = structuredClone(schnautz.build(v).szene);
      f(
        plaetzeOf(s).find((p) => p.id === 'a')!,
        s,
      );
      return leaks(s, 'h', st);
    };
    expect(bad(() => {})).toEqual([]);
    for (const c of [...st.hands.a, st.deck[0]]) {
      expect(bad((p) => void (p.zonen[0].teile = [{ id: 'a:hand:0', bild: face(c) }]))).not.toEqual([]);
      expect(bad((p) => void (p.sag = `P1 hat ${cardName(c)}`))).not.toEqual([]);
      expect(bad((_p, s) => void ((s.status as J).unter = cardName(c)))).not.toEqual([]);
    }
    expect(bad((p) => void (p.zonen[0].wert = { text: '19' }))).not.toEqual([]);
  });
});
