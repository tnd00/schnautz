/*
 * Wächter für die Szene Shithead (src/native/tisch/shithead.ts) über viele Zufallspartien mit 2 bis 8 Plätzen, ein und
 * zwei Decks, mit und ohne 4er-Fenster und Bombe:
 * 1. Keine Szene verrät eine Karte, die der Leser gerade nicht sehen darf, je Platz gegen den vollen Stand geprüft.
 * 2. Mitten im Ablauf (SEQ) zeigt sie genau die Karten und Zahlen, die auch der Web-Tisch zeigt.
 * 3. Kennungen, graue und gewählte Karten sowie die Knöpfe stimmen mit dem Web-Tisch überein.
 * 4. Auf wen die Uhr wartet, der hat eine Eingabe. Jede angebotene Eingabe wird ausgelöst und angenommen.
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
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, ShView, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { MARKS } from '../../src/content/texts/ui-docs';
import type { Built, J } from '../../src/native/tisch/base';
import { shithead } from '../../src/native/tisch/shithead';
import { App } from '../../src/ui/app';
import { cardName } from '../../src/ui/cards';
import { shSpec } from '../../src/ui/render/shithead';
import { SEQ, shPlan, type Step } from '../../src/ui/shithead/sequence';
import { endFindings, rngF } from './helpers';

const sent = vi.hoisted(() => [] as unknown[]);
vi.mock('../../src/net/dispatch', () => ({ doAct: (a: unknown) => void sent.push(a) }));
// Nach dem Wählen zeichnet shTap den Web-Tisch neu, hier gibt es keinen
vi.mock('../../src/ui/render/shithead', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/shithead')>()),
  renderSh: () => {},
}));
// Die Stapelhand ab 10 Karten lädt nach und zeichnet dann neu
vi.mock('../../src/ui/shithead/kino', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/shithead/kino')>()),
  redraw: () => {},
}));

type Teil = { id: string; bild: string | null; wahl?: boolean; blass?: boolean; tap?: { ok: boolean; grund?: string } };
type Zone = { id: string; art: string; teile?: Teil[]; felder?: { teile: Teil[] }[]; anzahl?: number };
type Platz = {
  id: string;
  zonen: Zone[];
  wert?: { zahl: number };
  kurz?: string;
  zustaende: string[];
  zeichen?: string[];
  etikett?: { text: string };
};
type Knopf = {
  id: string;
  ok: boolean;
  ausserReihe?: boolean;
  grund?: string;
  auswahl?: { optionen: { id: string }[] };
};

const GAMES = Number(process.env.WACHE ?? 300);
const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
const SUITS = { Kreuz: 'C', Pik: 'S', Herz: 'H', Karo: 'D' } as const;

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
  [...html.matchAll(/data-r="([^"]+)" data-s="([CSHD])"/g)].map(([, r, s]) => s + r).sort();

/**
 * Was die Szene dem Leser `me` verrät, obwohl er es nicht sehen darf. `S` ist der volle Stand hinter dem, was der Tisch
 * gerade zeigt, `pile` die sichtbare Ablage.
 */
function leaks(s: J, me: string, st: State, table: ShView | null, pile: readonly Card[]): string[] {
  const out: string[] = [];
  const full = st.sh!;
  const revealed = st.phase === 'over' && !App.zerHide && !SEQ.ov;
  for (const p of plaetzeOf(s)) {
    const F = full.P[p.id];
    if (!F) continue;
    const ok = new Set([...F.up, ...cards(table?.P[p.id]?.up)].map(face));
    if (p.id === me) for (const c of [...F.hand, ...(SEQ.ov?.myHand ?? [])]) ok.add(face(c));
    if (revealed || (p.id === me && st.phase === 'over')) for (const c of [...F.hand, ...F.down]) ok.add(face(c));
    // Der Grund einer grauen Karte nennt auch die oberste Karte der Ablage
    if (p.id === me) pile.forEach((c) => ok.add(face(c)));
    for (const c of named(p)) if (!ok.has(c)) out.push(`Platz ${p.id} nennt ${c}`);
    for (const z of p.zonen)
      for (const t of partsOf(z)) {
        if (t.bild === null && named(t).size) out.push(`Rücken ${t.id} nennt eine Karte`);
        if (t.bild !== null && /(^|:)down:/.test(t.id) && !revealed && p.id !== me) out.push(`${t.id} liegt offen`);
      }
    if (st.phase === 'over' && App.zerHide && p.id !== me && !SEQ.ov)
      if (p.wert || p.kurz || p.zonen.some((z) => z.art === 'hand')) out.push(`Platz ${p.id} zeigt Handkarten vorab`);
  }
  const open = new Set([
    ...pile.map(face),
    ...Object.entries(full.P).flatMap(([id, P]) => (id === me || revealed ? [...P.up, ...P.hand] : P.up).map(face)),
  ]);
  const rest = { ...s, plaetze: null, ergebnis: null };
  for (const c of named(rest)) if (!open.has(c)) out.push(`Mitte, Leiste oder Status nennt ${c}`);
  if (s.ergebnis && !revealed) out.push('Ergebnis vor der Enthüllung');
  for (const p of plaetzeOf(s))
    if (!revealed && p.zustaende.includes('getroffen')) out.push(`Platz ${p.id} getroffen vor der Enthüllung`);
  return out;
}

/** Jede Karte des Stands liegt höchstens einmal in der Szene, sonst hätte Swift zwei Teile für eine Karte */
function doubles(s: J): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of [...plaetzeOf(s).flatMap((p) => p.zonen), ...middleOf(s)].flatMap(partsOf)) {
    const c = t.bild && /([CSHD](?:10|[2-9BDKA])(?::2)?)$/.exec(t.id)?.[1];
    if (!c) continue;
    if (seen.has(c)) out.push(`${c} doppelt`);
    seen.add(c);
  }
  return out;
}

/** Karten, die im laufenden Ablauf schon auf dem Stapel lagen */
const lag = new Set<Card>();

/** Unterschiede zwischen Szene und den Modellen, aus denen renderTable gerade den Web-Tisch zeichnen würde */
function apart(s: J, v: View): string[] {
  const out: string[] = [];
  const eq = (what: string, a: unknown, b: unknown): void => {
    if (JSON.stringify(a) !== JSON.stringify(b))
      out.push(`${what}: Szene ${JSON.stringify(a)} Web ${JSON.stringify(b)}`);
  };
  const flying = new Set((SEQ.ov?.pile ?? []).map(face));
  for (const p of plaetzeOf(s)) {
    const q = v.players.find((x) => x.id === p.id)!;
    if (p.id === App.me) {
      const parts = p.zonen.flatMap(partsOf);
      const faces = parts.flatMap((t) => (t.bild ? [t.bild] : [])).sort();
      const m = shSpec.me(v);
      if (!m || 'out' in m) continue;
      const html = m.rows;
      if (flying.size)
        eq(
          'eigene Karten',
          faces,
          webFaces(html).filter((c) => !flying.has(c) || faces.includes(c)),
        );
      else eq('eigene Karten', faces, webFaces(html));
      const tags = [...html.matchAll(/<div class="card[^>]*>/g)].map((x) => x[0]);
      const fk = (t: string): string => /data-fk="([^"]+)"/.exec(t)?.[1] ?? '';
      eq('Kennungen', parts.map((t) => t.id).sort(), (flying.size ? parts.map((t) => t.id) : tags.map(fk)).sort());
      const quick = shSpec.status(v).quick ?? '';
      const acts = (h: string): string[] => [...h.matchAll(/data-act="([a-z]+)"/g)].map((x) => x[1]).sort();
      if (SEQ.ov) {
        const now = knoepfeOf(s).filter((k) => k.ausserReihe && k.id !== 'betopen');
        eq('Knöpfe außer der Reihe', now.map((k) => k.id).sort(), acts(quick));
        if (parts.some((t) => t.tap || t.wahl || t.blass)) out.push('eigene Karte antippbar im Ablauf');
        continue;
      }
      const pick = (f: (t: string) => boolean): string[] => tags.filter(f).map(fk).sort();
      // Am Web-Tisch tragen nur wählbare und graue Karten einen Tipp, die Szene nennt bei allen anderen den Grund
      eq(
        'antippbar',
        parts
          .filter((t) => t.tap?.ok || t.blass)
          .map((t) => t.id)
          .sort(),
        pick((t) => t.includes('data-act=')),
      );
      eq(
        'grau',
        parts
          .filter((t) => t.blass)
          .map((t) => t.id)
          .sort(),
        pick((t) => t.includes('aria-disabled')),
      );
      eq(
        'gewählt',
        parts
          .filter((t) => t.wahl)
          .map((t) => t.id)
          .sort(),
        pick((t) => t.includes('aria-pressed="true"')),
      );
      const html2 = `${(m.bar?.btns ?? []).map((b) => `data-act="${b.act}"`).join()}${m.bar?.extra ?? ''}${quick}`;
      if (v.phase !== 'over')
        eq(
          'Knöpfe',
          knoepfeOf(s)
            .map((k) => k.id)
            .sort(),
          acts(html2),
        );
      continue;
    }
    const m = shSpec.seat(v, q);
    if (!m) continue;
    if (m.tag?.kind === 'role') {
      count.richtung++;
      eq(`als Nächstes bei ${p.id}`, p.etikett?.text, m.tag.text);
    }
    eq(`Krone bei ${p.id}`, !!p.zeichen?.includes('krone'), m.marks.includes(MARKS.lastWin));
    const table = p.zonen.filter((z) => z.art === 'auslage').flatMap(partsOf);
    // Offene Karten, die schon zum Stapel fliegen, fehlen in der Szene, am Web-Tisch liegen sie noch bis zum Ende.
    // Sie kommen auch nicht wieder, wenn der Stapel im selben Ablauf verbrennt oder aufgenommen wird
    const web = webFaces(m.body);
    const up = SEQ.ov ? (SEQ.prev?.sh?.P[p.id]?.up ?? []) : [];
    for (const c of up) if (lag.has(c)) web.splice(web.indexOf(face(c)), 1);
    const hidden = v.phase === 'over' && !!App.zerHide && !SEQ.ov;
    // Bis zur Enthüllung zeigt die Szene verdeckte Karten nicht einmal so früh wie der Web-Tisch
    if (!hidden) eq(`offene Karten bei ${p.id}`, table.flatMap((t) => (t.bild ? [t.bild] : [])).sort(), web);
    if (!hidden && !m.cls?.includes('handonly'))
      eq(`Rücken bei ${p.id}`, table.filter((t) => !t.bild).length, (m.body.match(/card back/g) ?? []).length);
    const rest = p.zonen.filter((z) => z.art === 'hand').flatMap(partsOf);
    // Am Web-Tisch stehen höchstens acht übrige Handkarten, dahinter die Zahl der weiteren
    eq(
      `übrige Karten bei ${p.id}`,
      rest
        .slice(0, 8)
        .map((t) => t.bild)
        .sort(),
      webFaces(m.count ?? ''),
    );
    if (hidden) continue;
    const n = Number(/^\D*?(\d+)/.exec(p.kurz ?? '')?.[1] ?? 0);
    const webN = Number(/(\d+) (?:Handkarte|auf)/.exec(m.say)?.[1] ?? 0);
    if (!p.zustaende.includes('fertig')) eq(`Zahl bei ${p.id}`, n, webN);
  }
  const c = shSpec.center(v)!;
  const [deck, pile, counter] = middleOf(s);
  // „Vom Stapel probieren“: Geht der Tipp in der Szene, geht er am Web-Tisch, und beide leuchten zugleich
  const tap = (deck as unknown as Teil).tap as { ok: boolean; leuchten?: boolean } | undefined;
  const webDeck = c.stacks.find((x) => x.k === 'deck')!;
  if (tap?.ok) eq('Probieren', 'shtry', webDeck.act?.act);
  if (webDeck.act && !tap) out.push('Probieren: fehlt in der Szene');
  eq('Stapel leuchtet', !!tap?.leuchten, !!webDeck.can);
  const stack = (k: string) => c.stacks.find((x) => x.k === k)!;
  eq(
    'Ablage',
    partsOf(pile)
      .map((t) => t.bild)
      .sort(),
    webFaces(stack('pile').body),
  );
  eq('Hinweis', (pile as unknown as J).text, stack('pile').cnt?.text);
  eq('Fenster', !!(pile as unknown as J).uhr, stack('pile').body.includes('wincd'));
  eq('Stapel', deck.anzahl, Number(/class="[^"]*pcount[^"]*"[^>]*>(\d+)/.exec(stack('deck').body)?.[1] ?? 0));
  eq('verbrannt', counter.anzahl, Number(/<b>(\d+)<\/b>/.exec(stack('counter').body)?.[1]));
  return out;
}

const OUT = process.env.TISCH_OUT;
let files = 0;
let builds = 0;
/** Szene bauen, dabei jede tausendste für pruefe.py ablegen */
function scene(v: View): Built {
  const b = shithead.build(v);
  if (OUT && builds % 1000 === 0) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `wache-${files++}.json`), JSON.stringify({ e: 'szene', szene: { ...b.szene, seq: 1 } }));
  }
  builds++;
  return b;
}

function look(pid: string, v: View): void {
  Object.assign(App, { me: pid, role: pid === 'h' ? 'host' : 'guest', busy: false, throwing: false });
  App.view = v;
  App.ss = { src: null, idx: [] };
  App.sw = { h: null, u: null };
  sent.length = 0;
}

const found = new Map<string, string>();
const note = (k: string, detail: string): void => void (found.has(k) || found.set(k, detail));
const count = {
  lagen: 0,
  zuege: 0,
  ablauf: 0,
  sperre: 0,
  ausserReihe: 0,
  tipps: 0,
  richtung: 0,
  probiert: 0,
  gedreht: 0,
};

/** Einen Tipp der Szene auslösen, zurück der Zug, den er schickt, oder der Grund */
function hit(b: Built, v: View, id: string, wahl?: string): { a: Action | null; r: Reject | null } {
  let r: Reject | null = null;
  Object.assign(App, { busy: false, throwing: false });
  sent.length = 0;
  b.hits.get(id)?.(v, { fail: (_v, x) => void (r = x), mine: () => {}, wahl });
  return { a: (sent[0] as Action | undefined) ?? null, r };
}

const rules = (st: State, pid: string, a: Action): unknown => {
  count.zuege++;
  return act(structuredClone(st), pid, a, () => 0.5);
};

/** Alles, was die Szene diesem Platz gerade anbietet, auslösen und vom Gastgeber prüfen lassen. true, wenn etwas ging */
function tryAll(st: State, pid: string, v: View, pick: () => number): boolean {
  look(pid, v);
  const b = scene(v);
  const lage = `${st.phase} ${pid} ${JSON.stringify(v.sh?.P[pid])} Ablage ${v.sh?.pile.slice(-3).join()} win ${JSON.stringify(v.sh?.win)}`;
  let any = false;
  const good = (what: string, a: Action | null): void => {
    const r = a ? rules(st, pid, a) : 'kein Zug';
    if (r) note(`${what} angeboten, aber abgelehnt`, `${lage} ${JSON.stringify(a)} -> ${JSON.stringify(r)}`);
    else any = true;
  };
  const mine = plaetzeOf(b.szene).find((p) => p.id === pid)!;
  const parts = mine.zonen.flatMap(partsOf).filter((t) => t.tap);
  const okParts = parts.filter((t) => t.tap!.ok);
  for (const t of parts.filter((x) => !x.tap!.ok)) {
    if (!t.tap!.grund) note('graue Karte ohne Grund', lage);
    const { a, r } = hit(b, v, t.id);
    if (a || !r) note('graue Karte schickt einen Zug oder schweigt', lage);
  }
  // Jede eigene Karte sagt, was geht oder warum nicht. Unter einer offenen Karte und in der Tauschrunde liegt sie nur da
  if (st.phase !== 'over')
    for (const f of mine.zonen.flatMap((z) => z.felder?.map((x) => x.teile) ?? [partsOf(z)]))
      if (f.length && !f.at(-1)!.tap && !(st.phase === 'swap' && f.at(-1)!.id.startsWith('down:')))
        note('eigene Karte ohne Grund', `${f.at(-1)!.id} ${lage}`);
  const lock = !!st.sh?.win?.lock;
  const t = okParts[Math.floor(pick() * okParts.length)];
  if (t && st.phase === 'swap') {
    hit(b, v, t.id);
    const other = parts.find((x) => x.id.split(':')[0] !== t.id.split(':')[0]);
    if (other) good('Tauschen', hit(scene(v), v, other.id).a);
  } else if (t && t.id.startsWith('down:')) good('blind legen', hit(b, v, t.id).a);
  else if (t) {
    if (hit(b, v, t.id).a) note('Wählen schickt schon einen Zug', lage);
    let b2 = scene(v);
    apart(b2.szene, v).forEach((x) => note(`mit Auswahl ${x.split(':')[0]}`, `${x} ${lage}`));
    if (knoepfeOf(b2.szene).some((k) => k.id === 'shselall')) {
      hit(b2, v, 'shselall');
      b2 = scene(v);
    }
    const play = knoepfeOf(b2.szene).find((k) => k.id === 'shplay');
    if (lock ? play?.ok : !play?.ok) note('Ausspielen passt nicht zur Sperre', lage);
    if (play?.ok) good('Ausspielen', hit(b2, v, 'shplay').a);
    look(pid, v);
  }
  const drops = [...b.drops.values()];
  const d = drops[Math.floor(pick() * drops.length)];
  if (d) {
    const r = dropOf(v, pid, d.key, d.dst);
    if (!r.ok) note('Ziehen angeboten, Regel lehnt ab', lage);
    else {
      sent.length = 0;
      shithead.commit(v, r.a);
      good('Ziehen', sent[0] as Action);
      look(pid, v);
    }
  }
  for (const k of knoepfeOf(b.szene)) {
    if (k.id === 'shplay' || k.id === 'shselall' || k.auswahl) continue;
    // Vorspulen schickt keinen Zug, das prüft tisch-base.test.ts
    if (k.id === 'ffwd') continue;
    const { a, r } = hit(b, v, k.id);
    if (k.ok) good(`Knopf ${k.id}`, a);
    else if (a || !r || !k.grund) note(`Knopf ${k.id} gesperrt ohne Grund`, lage);
    if (k.id === 'shthrow' || k.id === 'shbomb') count.ausserReihe++;
  }
  // Der Nachziehstapel selbst, wie der Knopf „Probieren“
  const deck = middleOf(b.szene)[0] as unknown as Teil;
  if (deck.tap) {
    const { a, r } = hit(b, v, 'deck');
    if (deck.tap.ok) {
      count.probiert++;
      good('Probieren', a);
    } else if (a || !r || !deck.tap.grund) note('Nachziehstapel gesperrt ohne Grund', lage);
  } else if (st.phase === 'play' && !rules(st, pid, { type: 'shtry' })) note('shtry ginge, fehlt aber', lage);
  const bet = knoepfeOf(b.szene).find((k) => k.id === 'betopen');
  for (const o of bet?.auswahl?.optionen ?? []) {
    count.tipps++;
    good('Tipp auf den Verlierer', hit(b, v, 'betopen', o.id).a);
  }
  // Umgekehrt fehlt nichts: Was der Gastgeber außer der Reihe annähme, steht auch in der Leiste
  if (st.phase === 'play')
    for (const type of ['shthrow', 'shbomb'] as const)
      if (!knoepfeOf(b.szene).some((k) => k.id === type) && !rules(st, pid, { type }))
        note(`${type} ginge, fehlt aber`, lage);
  look(pid, v);
  return any;
}

/** Zwischenstände des Ablaufs wie in runStep (src/ui/shithead/sequence.ts), an jedem wird die Szene geprüft */
function playSeq(st: State, prev: View, v: View, steps: Step[], pid: string): void {
  const hidden = new Set(
    steps.flatMap((s) => (s.k === 'play' ? s.e.cards : s.k === 'blind' ? [s.e.card] : [])) as Card[],
  );
  // Vor dem Zug schon zu sehen: offene Tischkarten und die eigene Hand
  Object.values(prev.sh!.P).forEach((P) => P.up.forEach((c) => hidden.delete(c)));
  cards(prev.sh!.P[pid]?.hand).forEach((c) => hidden.delete(c));
  const mineUp = steps.some((x) => (x.k === 'pickup' || x.k === 'blind') && x.e.p === pid);
  if (!steps.length) return;
  SEQ.ov = {
    pile: prev.sh!.pile.slice(),
    burned: prev.sh!.burned,
    myHand: mineUp ? cards(prev.sh!.P[pid].hand).slice() : null,
  };
  lag.clear();
  const check = (where: string): void => {
    count.ablauf++;
    SEQ.ov!.pile.forEach((c) => lag.add(c));
    const s = scene(v).szene;
    const at = `${where} ${pid} ${JSON.stringify(steps.map((x) => [x.k, x.e.p]))}`;
    leaks(s, pid, st, prev.sh, SEQ.ov!.pile).forEach((x) => note(`Ablauf ${x.replace(/ \S+$/, '')}`, `${x} ${at}`));
    apart(s, v).forEach((x) => note(`Ablauf ${x.split(':')[0]}`, `${x} ${at}`));
    doubles(s).forEach((x) => note('Ablauf Karte doppelt', `${x} ${at}`));
    const ids = [...plaetzeOf(s).flatMap((p) => p.zonen), ...middleOf(s)].flatMap(partsOf).map((t) => t.id);
    for (const c of hidden) if (ids.some((id) => id.endsWith(`:${c}`))) note('Karte vor ihrem Schritt', `${c} ${at}`);
    if (s.uhr || s.ergebnis) note('Uhr oder Ergebnis im Ablauf', at);
  };
  check('Anfang');
  for (const s of steps) {
    if (s.k === 'play' || s.k === 'blind') {
      SEQ.ov.pile = s.pile;
      (s.k === 'play' ? s.e.cards : [s.e.card]).forEach((c) => hidden.delete(c));
      check(s.k);
    } else if (s.k === 'burn') {
      SEQ.ov.pile = [];
      SEQ.ov.burned = s.burned;
      check('burn');
    } else {
      SEQ.ov.pile = [];
      check('pickup');
      if (s.e.p === pid && SEQ.ov.myHand) {
        SEQ.ov.myHand = null;
        // Ab hier steht der aufgenommene Stapel in der eigenen Hand
        cards(v.sh!.P[pid].hand).forEach((c) => hidden.delete(c));
        check('aufgenommen');
      }
    }
  }
  SEQ.ov = null;
}

function table(g: number): { st: State; rng: () => number } {
  const n = 2 + (g % 7);
  const rng = rngF(4200 + g);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'shithead' }, rng);
  const sh = { ...st.rules.sh, four: g % 3 !== 0, cut: g % 4 !== 1, nine: g % 2 === 1, luck: g % 5 < 2 };
  act(st, 'h', { type: 'rules', rules: { seats: 8, turnSecs: 20, sh } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return { st, rng };
}

/** Ruhige Lage prüfen: Geheimnisse, Doppelte und Gleichheit mit dem Web-Tisch */
function still(st: State, pid: string, v = viewFor(st, pid)): void {
  look(pid, v);
  const s = scene(v).szene;
  const at = `${st.phase} ${pid} hide=${App.zerHide}`;
  leaks(s, pid, st, null, st.sh!.pile).forEach((x) => note(x.replace(/ \S+$/, ''), `${x} ${at}`));
  doubles(s).forEach((x) => note('Karte doppelt', `${x} ${at}`));
  apart(s, v).forEach((x) => note(x.split(':')[0], `${x} ${at}`));
}

beforeAll(async () => {
  vi.stubGlobal('document', { hidden: false, querySelector: () => null, querySelectorAll: () => [] });
  await import('../../src/ui/shithead/kino');
});
afterAll(() => {
  vi.unstubAllGlobals();
  Object.assign(App, { me: '', role: null, zerHide: '', busy: false, throwing: false });
  Object.assign(SEQ, { ov: null, prev: null });
});

describe('Szene Shithead', () => {
  it(
    `verrät nichts, gleicht dem Web-Tisch und bietet nur gültige Züge, ${GAMES} Partien`,
    // Unter voller Last auf dem Mac dauert es ein Mehrfaches. Hängen kann es nicht, jede Partie hat eine Grenze
    { timeout: 600000 },
    async () => {
      for (let g = 0; g < GAMES; g++) {
        // Luft für das Nachladen der Stapelhand, ab dann zeichnet der Web-Tisch lange Hände damit
        await new Promise((ok) => setImmediate(ok));
        const { st, rng } = table(g);
        const pick = rngF(77 + g);
        let guard = 0;
        while (st.phase !== 'over' && guard++ < 4000) {
          const waits = clockTurn(st).ids;
          // Der Wartende und reihum ein anderer Platz, über die Partie kommen alle dran
          const other = st.players[guard % st.players.length].id;
          const who = [...new Set([waits[guard % Math.max(1, waits.length)], other])].filter(Boolean);
          // Gewöhnliche Züge aus der Hand reichen als Stichprobe, 4er-Fenster und Züge vom Tisch zählen öfter. Die ersten
          // Partien (alle Tischgrößen) sind dicht geprüft, der Rest bringt Breite, sonst liefe der Wächter Minuten
          const turn = st.sh!.P[st.players[st.turn]?.id];
          const rare = !!st.sh!.win || (st.phase === 'play' && !turn?.hand.length);
          const near = pick() < (g < 21 ? (rare ? 1 : 0.2) : rare ? 0.2 : 0.04);
          const show = near || pick() < (g < 21 ? 0.5 : 0.05);
          const before = show ? who.map((pid) => viewFor(st, pid)) : [];
          for (const [i, pid] of near ? who.entries() : []) {
            count.lagen++;
            const v = before[i];
            still(st, pid, v);
            const any = tryAll(st, pid, v, pick);
            // Während der 4er-Sperre darf niemand legen, ein Blinder hat dann zu Recht nichts zu tun
            if (waits.includes(pid) && !any && !st.sh?.win?.lock)
              note('wartet ohne Eingabe', `${st.phase} ${pid} g=${g}`);
          }
          const n0 = st.n;
          // Der Verlauf macht jede Kopie des Stands teuer, die Regeln brauchen ihn nicht
          st.log = st.log.slice(-10);
          if (st.sh?.win?.lock) {
            count.sperre++;
            act(st, st.host, { type: 'shunlock', id: st.sh.win.id }, rng);
            continue;
          }
          let moved = false;
          // Meist zuerst die Person am Zug, sonst kostet das Fragen aller KIs die meiste Zeit. 4er und Bomben von anderen
          // kommen, wenn alle der Reihe nach gefragt werden
          const all = !!st.sh!.win || st.phase !== 'play' || pick() < 0.3;
          for (const p of all ? st.players : [st.players[st.turn], ...st.players]) {
            const a = botDecide(viewFor(st, p.id), rng, 'normal');
            if (!a) continue;
            expect(act(st, p.id, a, rng)).toBeNull();
            moved = true;
            break;
          }
          if (!moved) throw new Error(`Partie ${g} hängt`);
          const fresh = st.log.filter((e) => e.n > n0);
          if (fresh.some((e) => e.k === 'shturn')) count.gedreht++;
          before.forEach((prev, i) => {
            const v = viewFor(st, who[i]);
            look(who[i], v);
            if (st.phase === 'over') App.zerHide = st.sh?.shithead ?? '';
            const steps = shPlan(prev, v, fresh);
            // Zwischenstände mit Verbrennen, Aufnehmen oder verdeckter Karte immer, bloßes Legen nur in der Stichprobe
            if (near || steps.some((s) => s.k !== 'play' || s.src !== 'hand')) playSeq(st, prev, v, steps, who[i]);
            App.zerHide = '';
          });
        }
        expect(st.phase).toBe('over');
        for (const p of st.players)
          for (const hide of [st.sh?.shithead ?? '', '']) {
            App.zerHide = hide;
            still(st, p.id);
            const s = scene(viewFor(st, p.id)).szene;
            endFindings(s, st.winner, !!hide, st.sh!.finished.slice(-1)).forEach((x) =>
              note(x.replace(/ [a-h](?= |$)/, ''), `${x} für ${p.id}`),
            );
          }
      }
      console.log('tisch-shithead-wache', JSON.stringify({ ...count, szenen: builds, funde: found.size }));
      for (const [k, d] of found) console.log(`FUND ${k}\n  ${d}`);
      expect([...found.keys()]).toEqual([]);
      // Der Wächter hat auch wirklich alles gesehen
      for (const [k, x] of Object.entries(count)) expect(x, k).toBeGreaterThan(0);
    },
  );

  it('Gegenprobe: eine eingebaute fremde Karte, ihr Name und ein vorgezogener Stand fallen auf', () => {
    const { st, rng } = table(3);
    for (const p of st.players) act(st, p.id, { type: 'shready' }, rng);
    expect(st.phase).toBe('play');
    const v = viewFor(st, 'h');
    look('h', v);
    const bad = (f: (p: Platz) => void): string[] => {
      const s = structuredClone(shithead.build(v).szene);
      f(plaetzeOf(s).find((p) => p.id === 'a')!);
      return leaks(s, 'h', st, null, st.sh!.pile);
    };
    const { up, hand, down } = st.sh!.P.a;
    const closed = [...hand, ...down].filter((c) => !up.some((u) => face(u) === face(c)));
    expect(bad(() => {})).toEqual([]);
    for (const c of closed) {
      expect(bad((p) => p.zonen.push({ id: 'x', art: 'hand', teile: [{ id: 'x:1', bild: face(c) }] }))).not.toEqual([]);
      expect(bad((p) => p.zonen.push({ id: 'x', art: 'hand', teile: [{ id: `x:${c}`, bild: null }] }))).not.toEqual([]);
      expect(bad((p) => void (p.kurz = `Lena hat ${cardName(c)}`))).not.toEqual([]);
    }
  });
});
