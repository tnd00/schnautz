/*
 * Wächter für den Bunt-Tisch der App: ganze Partien mit 2 bis 8 Leuten und allen Regeln. Jede Eingabe der Szene
 * (src/native/tisch/bunt.ts) führt zu genau einem Zug, den der Gastgeber annimmt, und jeder Zug der KI geht über die
 * Szene. Keine Szene nennt Karten, die man nicht sehen darf, und bis zur Enthüllung sieht sie gleich aus, egal wer der
 * Schlusslicht ist. Mit TISCH_OUT=<ordner> legt er Szenen für den Prüfer ab.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { botBunt } from '../../src/bots/bunt';
import { buLogic } from '../../src/game/bunt';
import { buCards } from '../../src/game/bunt-karten';
import type { BuAction, BuRules } from '../../src/game/bunt-typen';
import type { Card, LogEntry, State, View } from '../../src/game/types';
import { addPlayer } from '../../src/game/state';
import type { TischCmd } from '../../src/native/bridge';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE, verlauf } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import { LS } from '../../src/ui/storage';
import { hideShithead } from '../../src/ui/ceremony';
import '../../src/ui/bunt/index';
import { buTap } from '../../src/ui/bunt/input';
import { buNote, buReset } from '../../src/ui/bunt/logic';
import { buSays } from '../../src/ui/bunt/say';
import { buBtns } from '../../src/ui/bunt/table';
import { rngF } from './helpers';
import { act, bu, dran, lage, leg, oben, offen, ok, sicht, tisch } from './bunt-tisch';
import { knoepfe, plaetze, texte } from './tisch-cabo-hilfe';
import { RUHIG } from './tisch-pasch-hilfe';

const net = vi.hoisted(() => ({ doAct: vi.fn(), emit: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/sound')>()),
  unlockAudio: () => undefined,
  sfx: () => () => undefined,
}));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/feedback')>()),
  emit: net.emit,
}));

const PARTIEN = Number(process.env.WACHE ?? 64);
const OUT = process.env.TISCH_OUT;
type Teil = J & { id: string; tap?: { ok: boolean; grund?: string }; ziehen?: { ziele: { id: string }[] } };
type Zone = Teil & { teile: Teil[]; dazu?: number; symbol?: string; text?: string };

let post: (string | J)[] = [];
let sent: BuAction[] = [];
let gebaut = 0;

function bild(name = ''): J {
  TISCH_STATE.sig = '';
  post = [];
  App.busy = false;
  flush();
  const x = post.filter((m) => typeof m === 'string').at(-1) as string;
  expect(x, `keine Szene ${name}`).toBeTruthy();
  const s = (JSON.parse(x) as { szene: J }).szene;
  if (OUT && (name || gebaut++ % 40 === 0)) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `bunt-${name || gebaut}.json`), JSON.stringify({ e: 'szene', szene: s }));
  }
  return s;
}
const zone = (s: J, id: string): Zone => ((s.mitte as J).zonen as Zone[]).find((z) => z.id === id)!;
const hand = (s: J, id: string): Zone =>
  plaetze(s)
    .find((p) => p.id === id)!
    .zonen.find((z) => z.id === `${id}:hand`) as unknown as Zone;
const zeige = (v: View, ich: string): void =>
  void Object.assign(App, { me: ich, role: ich === 'h' ? 'host' : 'guest', view: v, zerHide: '' });
const blick = (st: State, ich = 'h', name = ''): J => {
  zeige(structuredClone(sicht(st, ich)), ich);
  return bild(name);
};

type Input = { t: string; [k: string]: unknown };
/** Alles, was die Szene gerade als Zug anbietet. Eine Karte antippen wählt nur, das prüft `spiele` */
function inputs(s: J): Input[] {
  const out: Input[] = [];
  const zieht = (t: Teil): void => t.ziehen?.ziele.forEach((z) => out.push({ t: 'ablegen', von: t.id, nach: z.id }));
  for (const z of (s.mitte as J).zonen as Zone[]) {
    if (z.tap?.ok) out.push({ t: 'antippen', id: z.id });
    [z, ...z.teile].forEach(zieht);
  }
  hand(s, App.me).teile.forEach(zieht);
  for (const p of plaetze(s)) if ((p as unknown as Teil).tap?.ok) out.push({ t: 'antippen', id: p.id });
  for (const k of knoepfe(s)) if (k.ok) out.push({ t: 'knopf', id: k.id });
  return out;
}
/** Eingabe schicken, ohne die Tabelle der Szene zu verlieren */
function gib(x: Input): BuAction[] {
  const { hits, drops, gesten } = TISCH_STATE;
  sent = [];
  App.busy = false;
  command({ ...x } as TischCmd);
  Object.assign(TISCH_STATE, { hits, drops, gesten });
  return sent;
}

/** Zug der KI über die Szene */
function spiele(a: BuAction): BuAction[] {
  if (a.type === 'buswap') return gib({ t: 'antippen', id: a.p });
  if (a.type === 'buplay') {
    const erst = gib({ t: 'antippen', id: `hand:${a.card}` });
    return erst.length ? erst : gib({ t: 'knopf', id: 'buplay' });
  }
  return gib({ t: 'knopf', id: a.type === 'buwish' ? `buwish${' abcd'[a.f]}` : a.type });
}

beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', RUHIG);
  vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
  // Bunt bietet noch keine Version an (`since`), wie im Dev-Menü „Spiele im Bau zeigen“
  const echt = LS.get.bind(LS);
  vi.spyOn(LS, 'get').mockImplementation(((k: string, d: unknown) =>
    k === 'allgames' ? true : echt(k, d as never)) as never);
  net.doAct.mockImplementation((a: BuAction) => void sent.push(a));
  start({
    post: (m) => void post.push(m as string | J),
    mine: () => undefined,
    v: 1,
    chat: () => [],
    emote: () => undefined,
  });
  command({ t: 'tisch', an: true, v: 1 });
  App.code = 'WACHE';
  zeige(sicht(tisch(2), 'h'), 'h');
  flush();
  await vi.waitFor(() => expect(post.length).toBeGreaterThan(0), 30_000);
}, 60_000);
beforeEach(() => {
  buReset();
  net.emit.mockClear();
});
afterAll(() => {
  command({ t: 'tisch', an: false });
  Object.assign(App, { me: '', role: null, view: null, code: '', busy: false, zerHide: '' });
  buReset();
  vi.unstubAllGlobals();
});

describe('Bunt am nativen Tisch', () => {
  it(`${PARTIEN} Partien: Jede Eingabe gilt, jeder Zug geht, keine Szene nennt Geheimes`, () => {
    const funde = new Map<string, string>();
    const note = (k: string, d: unknown): void => void (funde.has(k) || funde.set(k, JSON.stringify(d).slice(0, 500)));
    const zahl: Record<string, number> = {};
    const zaehle = (k: string): void => void (zahl[k] = (zahl[k] ?? 0) + 1);

    const allgemein = (st: State, s: J, ich: string): void => {
      const S = bu(st);
      const ids: string[] = [];
      const sammle = (x: unknown): void => {
        if (Array.isArray(x)) return x.forEach(sammle);
        if (!x || typeof x !== 'object') return;
        for (const [k, y] of Object.entries(x))
          if (k === 'id' && typeof y === 'string') ids.push(y);
          else if (!['kino', 'chat', 'ziehen'].includes(k)) sammle(y);
      };
      sammle(s);
      if (new Set(ids).size < ids.length)
        note(
          'Kennung doppelt',
          ids.filter((x, i) => ids.indexOf(x) !== i),
        );
      const fremd = st.phase === 'play' ? Object.entries(S.P).flatMap(([id, h]) => (id === ich ? [] : h)) : [];
      const zu = new Set<Card>([...S.deck, ...fremd, ...S.pile.slice(0, -offen(st).length)]);
      for (const id of ids) if (zu.has(id.replace(/^(?:hand|pile|[a-z0-9]+:hand):/, ''))) note('nennt Geheimes', id);
      // Fremde Hände sind während der Runde leer, sonst stünde dort wenigstens `bild` (H40)
      if (st.phase === 'play')
        for (const p of plaetze(s)) if (p.id !== ich && hand(s, p.id).teile.length) note('fremde Hand hat Teile', p);
      for (const t of texte(s)) if (/undefined|NaN|null|<|&[a-z]+;/.test(t)) note(`Text ${t}`, '');
      const pile = zone(s, 'pile');
      if (pile.teile.at(-1)?.id !== `pile:${S.pile.at(-1)}`) note('oben liegt eine andere Karte', pile);
      if ((zone(s, 'deck').dazu ?? 0) !== S.pen) note('dazu stimmt nicht', zone(s, 'deck'));
      if (!!pile.symbol !== !!S.wish || (pile.text === '?') !== !!S.pick) note('Schild an der Ablage', pile);
      if ('drehung' in s !== st.players.length > 2) note('Drehung', s.drehung);
      for (const p of plaetze(s)) {
        const aus = ((p as unknown as J).zustaende as string[]).includes('setztAus');
        if (st.phase === 'play' && aus !== (S.sat === p.id)) note('setzt aus', p);
        if (aus) zaehle('setztAus');
      }
      for (const k of knoepfe(s)) if (!k.ok && !k.grund) note(`${k.id} ohne Grund`, k);
      if (st.phase === 'play')
        for (const t of hand(s, ich).teile) if (!t.tap?.ok && !t.tap?.grund) note('Karte ohne Grund', t);
    };

    for (let g = 0; g < PARTIEN; g++) {
      const n = 2 + (g % 7);
      const bit = (k: number): boolean => ((g >> k) & 1) === 1;
      const R: Partial<BuRules> = {
        ...{ stack: !bit(0), swap: bit(1), draw: bit(2), rounds: g % 4 ? 1 : 3, wild: g % 5 < 2 },
        catch: g % 3 > 0,
      };
      const st = tisch(n, R, 700 + g);
      const rng = rngF(g + 50);
      const ids = st.players.map((p) => p.id);
      const ich = ids[g % n];
      for (let i = 0; st.phase !== 'over' && i < 4000; i++) {
        if (st.log.length > 60) st.log = st.log.slice(-30);
        if (st.phase === 'end') {
          const s = blick(st, ich);
          allgemein(st, s, ich);
          if ((s.ergebnis as J | undefined)?.weiter !== 'runde') note('kein Blatt nach der Runde', s.ergebnis);
          for (const p of st.players) act(st, p.id, { type: 'ready' } as unknown as BuAction, rng);
          zaehle('runde');
          continue;
        }
        const spaet = bu(st).late[0];
        if (spaet && rng() < 0.4) {
          ok(st, { type: 'bulate', p: spaet }, 'h', rng);
          zaehle('bulate');
          continue;
        }
        const pid = dran(st);
        const a = botBunt(sicht(st, pid), rng, 'normal') as BuAction | null;
        if (!a) {
          note('KI ohne Zug', pid);
          break;
        }
        buReset();
        const s = blick(st, pid);
        allgemein(st, s, pid);
        if (i % 3 === 0) {
          for (const x of inputs(s)) {
            const out = gib(x);
            if (out.length !== 1) {
              note(`${x.t} ${String(x.id ?? x.nach)} schickt ${out.length}`, { x, post: post.at(-1) });
              continue;
            }
            const no = act(structuredClone({ ...st, log: [] }), pid, out[0], rng);
            if (no) note(`${out[0].type} abgelehnt`, { no, a: out[0], x });
            zaehle(`${x.t} ${out[0].type}`);
          }
          buReset();
          bild();
        }
        const out = spiele(a);
        if (JSON.stringify(out) !== JSON.stringify([a]))
          note(`KI-Zug ${a.type} geht nicht über die Szene`, { a, out, post: post.at(-1) });
        const no = act(st, pid, a, rng);
        if (no) {
          note('KI abgelehnt', { no, a });
          break;
        }
        // Und jemand sieht zu, der vielleicht noch rufen darf
        buReset();
        const v = structuredClone(sicht(st, ich));
        zeige(v, ich);
        if (v.phase === 'over') hideShithead(v, v.log.slice(-6));
        const z = bild();
        allgemein(st, z, ich);
        // Beim Erwischen leuchtet genau der Platz, der den Ruf vergessen hat
        for (const p of plaetze(z) as unknown as (J & { id: string })[]) {
          const darf = st.phase === 'play' && p.id !== ich && !!bu(st).eins?.includes(p.id);
          const tap = p.tap as { ok: boolean; text?: string } | undefined;
          if (tap?.text && !darf) note('Erwischen zur falschen Zeit', p);
          if (!darf || (bu(st).seat && dran(st) === ich)) continue;
          if (JSON.stringify(tap) !== '{"ok":true,"leuchten":true,"text":"Erwischen!"}') note('Erwischen fehlt', p);
          const out = gib({ t: 'antippen', id: p.id });
          if (JSON.stringify(out) !== JSON.stringify([{ type: 'bucatch', p: p.id }]))
            note('Erwischen schickt das Falsche', out);
          zaehle('erwischt');
        }
        if (bu(st).late.includes(ich)) {
          if (!knoepfe(z).some((k) => k.id === 'buruf' && k.ausserReihe)) note('Ruf in der Frist fehlt', z.leiste);
          if (JSON.stringify(gib({ t: 'knopf', id: 'buruf' })) !== '[{"type":"buruf"}]') note('Ruf geht nicht', sent);
          zaehle('ruf in der Frist');
        }
      }
      if (st.phase !== 'over') {
        note(`Partie ${g} endet nicht`, { phase: st.phase });
        continue;
      }
      App.zerHide = '';
      const s = bild(g === 0 ? 'ende' : '');
      if ((s.ergebnis as { zeilen: J[] } | undefined)?.zeilen.length !== n) note('Blatt unvollständig', s.ergebnis);
      if (texte(s).some((t) => t.includes('Gleich steht fest'))) note('nach der Enthüllung noch verborgen', s.status);
    }
    expect([...funde].map(([k, d]) => `${k} | ${d}`)).toEqual([]);
    for (const k of [
      ...['ablegen buplay', 'antippen budraw', 'antippen buplay', 'knopf budraw', 'knopf bukeep'],
      ...[
        'erwischt',
        'antippen buswap',
        'knopf buwish',
        'knopf buruf',
        'ruf in der Frist',
        'bulate',
        'setztAus',
        'runde',
      ],
    ])
      expect(zahl[k] ?? 0, k).toBeGreaterThan(0);
  }, 240_000);

  it('Erwischen: Szenen zu dritt und zu acht, eine Person hat gerufen, eine nicht', () => {
    for (const n of [3, 8]) {
      const rest = ['31 32', '33 34', '41 42', '43 44', '45 46'];
      const st = lage(['16 21 22', '17', '18', ...rest.slice(0, n - 3)], {}, { catch: true });
      Object.assign(bu(st), { ruf: ['p1'], late: ['p2'], eins: ['p2'] });
      const s = blick(st, 'h', `erwischen-${n}`);
      const [a, b] = ['p1', 'p2'].map((id) => plaetze(s).find((p) => p.id === id) as unknown as J);
      expect(a.tap).toBeUndefined();
      expect(b.tap).toEqual({ ok: true, leuchten: true, text: 'Erwischen!' });
      expect([(a.etikett as J | undefined)?.text, b.etikett]).toEqual(['Letzte!', undefined]);
      // Dazu groß in der Leiste, gemeint ist die Person dieser Szene, auch wenn inzwischen noch jemand vergessen hat
      expect(knoepfe(s).find((k) => k.id === 'bucatch')).toMatchObject({
        ...{ text: 'Erwischen!', art: 'ruf', ok: true, ausserReihe: true },
        sag: 'Erwischen! P2 hat das Rufen vergessen.',
      });
      Object.assign(App.view!.bu!, { ruf: [], late: ['p2', 'p1'], eins: ['p2', 'p1'] });
      expect(gib({ t: 'knopf', id: 'bucatch' })).toEqual([{ type: 'bucatch', p: 'p2' }]);
      // Wer selbst noch rufen muss, hat beide nebeneinander, „Letzte!“ rechts
      Object.assign(bu(st), { P: { ...bu(st).P, h: bu(st).P.h.slice(0, 1) }, late: ['h', 'p2'], eins: ['h', 'p2'] });
      const eigen = blick(st, 'h', `erwischen-beide-${n}`);
      expect(
        knoepfe(eigen)
          .map((k) => k.id)
          .slice(-2),
      ).toEqual(['bucatch', 'buruf']);
      expect(gib({ t: 'knopf', id: 'bucatch' })).toEqual([{ type: 'bucatch', p: 'p2' }]);
      expect(gib({ t: 'knopf', id: 'buruf' })).toEqual([{ type: 'buruf' }]);
      // Im Web nur einer, den anderen gibt es am Platz
      expect(buBtns(App.view!).map((k) => k.act)).not.toContain('bucatch');
    }
  });

  it('Bis zur Enthüllung sieht der Tisch gleich aus, egal wer der Schlusslicht ist und wer gewinnt', () => {
    let ende = 0;
    for (let g = 0; g < 12; g++) {
      const n = 3 + (g % 4);
      const st = tisch(n, { rounds: g % 2 ? 1 : 3 }, 900 + g);
      const rng = rngF(g);
      let prev = structuredClone(st);
      while (st.phase !== 'over') {
        if (st.phase === 'end') {
          for (const p of st.players) act(st, p.id, { type: 'ready' } as unknown as BuAction, rng);
          continue;
        }
        if (st.log.length > 60) st.log = st.log.slice(-30);
        prev = structuredClone(st);
        ok(st, botBunt(sicht(st, dran(st)), rng, 'normal') as BuAction, dran(st), rng);
      }
      const vor = prev.log.at(-1)!.n;
      const ids = st.players.map((p) => p.id);
      const next = (id: string): string => ids[(ids.indexOf(id) + 1) % n];
      const wer = (id: string): string => ids[(ids.indexOf(id) + n - 1) % n];
      const rot = <T>(m: Record<string, T>): Record<string, T> =>
        Object.fromEntries(ids.map((id) => [id, m[next(id)]]));
      const end = st.log.find((e) => e.k === 'buend');
      if (end?.k !== 'buend' || !end.p || !end.w) continue;
      ende++;
      const lose = wer(end.p);
      /** Dieselbe Partie, nur dass alle das Ergebnis der nächsten Person haben */
      const anders = (v: View): View => {
        const w = structuredClone(v);
        w.bu!.sum = rot(w.bu!.sum);
        w.bu!.res!.pts = rot(w.bu!.res!.pts);
        const platz = Object.fromEntries(v.players.map((p) => [p.id, p.place]));
        for (const p of w.players) {
          p.place = platz[next(p.id)];
          p.stats = { ...p.stats, bunt: { ...p.stats!.bunt!, lost: p.id === lose ? 1 : 0 } };
        }
        if (w.winner) w.winner = wer(w.winner);
        w.reigns = { bunt: { game: 'bunt', win: w.winner ?? undefined, lose } } as View['reigns'];
        w.log = w.log.map((e) =>
          e.k === 'buend'
            ? ({ ...e, p: lose, ...(e.w ? { w: wer(e.w) } : {}) } as LogEntry)
            : e.k === 'buscore' && e.n > vor
              ? { ...e, pts: rot(e.pts), sum: rot(e.sum) }
              : e,
        );
        return w;
      };
      for (const ich of ids) {
        const szene = (v: View): [J, unknown, unknown] => {
          const fresh = v.log.filter((e) => e.n > vor);
          buReset();
          zeige(structuredClone(sicht(prev, ich)), ich);
          hideShithead(v, fresh);
          App.view = v;
          expect(App.zerHide).toBeTruthy();
          net.emit.mockClear();
          for (const e of fresh) buSays({ v, prev: sicht(prev, ich), fresh, me: ich } as never, e);
          const s = bild(ich === 'h' && !g ? 'verborgen' : '');
          return [{ ...s, seq: 0 }, verlauf(), net.emit.mock.calls];
        };
        const v = structuredClone(sicht(st, ich));
        const [s, zeilen, sagt] = szene(v);
        expect(szene(anders(v))).toEqual([s, zeilen, sagt]);
        expect(s.ergebnis).toBeUndefined();
        for (const p of plaetze(s)) {
          expect(p.zeichen, `${p.id} trägt schon ein Zeichen`).toBeUndefined();
          if (p.id !== ich) expect(hand(s, p.id).teile.length, 'fremde Karten offen').toBe(0);
        }
        // Gegenprobe: Danach ist es zu sehen, und zwar verschieden
        const offen = (w: View): J => {
          zeige(w, ich);
          return { ...bild(), seq: 0 };
        };
        expect(offen(v)).not.toEqual(offen(anders(v)));
      }
    }
    expect(ende).toBeGreaterThan(5);
  }, 120_000);

  it('Wunsch: erst „?“ und vier Farben mit ihrer Zahl, dann Schild und Satz, nach dem Bedienen nichts mehr', () => {
    const st = lage(['w 21 22 35', '28 17 18', '26 27 38']);
    leg(st, 'w');
    let s = blick(st, 'h', 'farbe');
    expect(zone(s, 'pile')).toMatchObject({ text: '?' });
    expect(zone(s, 'pile').symbol).toBeUndefined();
    expect(knoepfe(s)).toMatchObject([
      { id: 'buwisha', text: 'Rot', symbol: 'farbe1', unter: 'keine', sag: 'Rot (Flamme), 0 auf der Hand' },
      { id: 'buwishb', text: 'Gelb', symbol: 'farbe2', unter: '2 Karten' },
      { id: 'buwishc', text: 'Grün', symbol: 'farbe3', unter: '1 Karte' },
      { id: 'buwishd', text: 'Blau', symbol: 'farbe4', unter: 'keine' },
    ]);
    // Den anderen sagt es nur die Zeile über der Hand, nicht noch einmal das Feld
    s = blick(st, 'p1', 'farbe-andere');
    expect(s.hinweis).toEqual({ text: 'Mia überlegt sich eine Farbe.' });
    expect((s.status as J).unter).toBeUndefined();
    ok(st, { type: 'buwish', f: 2 });
    s = blick(st, 'p1', 'wunsch');
    expect(zone(s, 'pile')).toMatchObject({
      text: 'Gelb',
      symbol: 'farbe2',
      sag: 'Ablage, oben Farbwahl, Gelb (Blitz) gewünscht',
    });
    expect(s.status).toMatchObject({ text: 'Du bist dran.', unter: 'Mia wünscht sich Gelb (Blitz)', ton: 'dran' });
    expect(s.hinweis).toBeUndefined();
    expect(hand(s, 'p1').teile.find((t) => t.id === 'hand:u17:0')).toMatchObject({
      ...{ bild: 'u17', sag: 'Rot 7, Flamme', blass: true },
      tap: { ok: false, grund: 'Gewünscht ist Gelb (Blitz).' },
    });
    leg(st, '28');
    s = blick(st, 'p2');
    expect(s.status).toMatchObject({ unter: 'Gelb (Blitz) oder 8, sonst zieh eine Karte.' });
    expect(zone(s, 'pile').symbol ?? zone(s, 'pile').text).toBeUndefined();
  });

  it('mit einer schwarzen Karte auf der Hand rät der Hinweis nicht nur zum Ziehen', () => {
    const st = lage(['16 27 38', '18 28', '36 37']);
    const unter = (): unknown => (blick(st, 'h').status as J).unter;
    expect(unter()).toBe('Rot (Flamme) oder 5, sonst zieh eine Karte.');
    st.bu!.P.h = ['u27:0', 'u38:0', 'uw4:0'];
    expect(unter()).toBe('Rot (Flamme), 5 oder eine schwarze Karte, sonst zieh.');
    // Nach einem Wunsch sagt die App nur, wer ihn hatte. Den ganzen Satz liest der Web-Tisch vor
    st.bu!.wish = 3;
    expect(buNote(sicht(st, 'h'))).toBe(
      'Grün (Blatt) ist gewünscht. Leg Grün (Blatt) oder eine schwarze Karte, sonst zieh.',
    );
    st.bu!.P.h = ['u27:0', 'u38:0', 'u28:0'];
    expect(buNote(sicht(st, 'h'))).toBe('Grün (Blatt) ist gewünscht. Leg Grün (Blatt) oder zieh.');
  });

  it('Ziehpflicht mit Kette am Stapel, „setzt aus“ am Platz, meine Punkte ab Runde zwei', () => {
    const st = lage(['1p 21 38', '2p 22 2s', '4p w4 23'], { r: 2, sum: { h: 18, p1: 4, p2: 0 } }, { rounds: 3 });
    leg(st, '1p');
    leg(st, '2p');
    let s = blick(st, 'p2', 'kette');
    expect(zone(s, 'deck')).toMatchObject({ dazu: 4, sag: expect.stringContaining('4 Karten zu ziehen') });
    expect(knoepfe(s)[0]).toMatchObject({ id: 'budraw', text: '4 Karten ziehen', kurz: '4 ziehen', art: 'nehmen' });
    expect(s.hinweis).toEqual({ text: 'Leg eine Ziehkarte drauf oder zieh 4 Karten.' });
    expect(s.status).toMatchObject({ ton: 'alarm' });
    leg(st, '4p');
    // Ohne Ziehkarte verspricht der Satz nichts
    s = blick(st, 'h', 'kette-ohne-ausweg');
    expect(s.hinweis).toEqual({ text: '6 Karten für dich, da hilft nichts.' });
    ok(st, { type: 'budraw' });
    expect((s.mitte as J).titel).toBe('Runde 2 von 3');
    const aus = lage(['1s 11 12', '28 29', '16 27 38'], { r: 2, sum: { h: 18, p1: 4, p2: 0 } }, { rounds: 3 });
    leg(aus, '1s');
    s = blick(aus, 'h', 'setzt-aus');
    expect(plaetze(s).find((p) => p.id === 'p1')).toMatchObject({
      zustaende: ['setztAus'],
      etikett: { text: 'setzt aus', art: 'schlicht' },
      wert: { art: 'karten' },
    });
    expect(plaetze(s)[0].wert).toMatchObject({ art: 'punkte', zahl: 18, text: '18 Punkte' });
    expect(blick(aus, 'p2').status).toMatchObject({ unter: 'Rot (Flamme) oder Aussetzen, sonst zieh eine Karte.' });
  });

  it('Der Ruf geht vorher und in der Frist, auch wenn jemand anderes dran ist, und wartet nicht auf andere Tipps', () => {
    const st = lage(['17 26', '18 28', '36 37']);
    let s = blick(st, 'h', 'ruf');
    expect(knoepfe(s).at(-1)).toMatchObject({ id: 'buruf', text: 'Letzte!', art: 'ruf', ausserReihe: true });
    expect(s.hinweis).toEqual({ text: 'Vergiss nicht zu rufen: „Letzte!“' });
    leg(st, '17');
    s = blick(st, 'h', 'frist');
    expect(knoepfe(s).map((k) => k.id)).toEqual(['buruf']);
    expect(s.hinweis).toEqual({ text: 'Schnell, ruf „Letzte!“' });
    expect(knoepfe(blick(st, 'p1')).map((k) => k.id)).toEqual(['budraw', 'buplay', 'buruf']);
    zeige(structuredClone(sicht(st, 'h')), 'h');
    sent = [];
    App.busy = true;
    expect(buTap('budraw', {} as HTMLElement)).toBe(true);
    expect(sent).toEqual([]);
    expect(buTap('buruf', {} as HTMLElement)).toBe(true);
    expect(sent).toEqual([{ type: 'buruf' }]);
    ok(st, { type: 'buruf' }, 'h');
    s = blick(st, 'h');
    expect(knoepfe(s)).toEqual([]);
    expect((plaetze(s)[0] as unknown as J).etikett).toMatchObject({ text: 'Letzte!', art: 'ruft' });
  });

  it('Tausch nach einer 7: jeder andere Platz ist ein Ziel, danach kennt nur die neue Person ihre Karten', () => {
    const st = lage(['17 21 22 23', '31 32 33 34 36', '41 42'], {}, { swap: true });
    leg(st, '17');
    let s = blick(st, 'h', 'tausch-vorher');
    expect(s.hinweis).toEqual({ text: 'Mit wem tauschst du die Hand? Tipp auf einen Platz.' });
    expect(plaetze(s).map((p) => (p as unknown as Teil).tap)).toEqual([
      undefined,
      { ok: true, leuchten: true },
      { ok: true, leuchten: true },
    ]);
    // Meine Karten sind solange nicht blass, sagen beim Tipp aber, was fehlt
    expect(hand(s, 'h').teile[0]).toMatchObject({ tap: { ok: false, grund: expect.stringContaining('Tauschen') } });
    expect(hand(s, 'h').teile.some((t) => t.blass)).toBe(false);
    expect(gib({ t: 'antippen', id: 'p2' })).toEqual([{ type: 'buswap', p: 'p2' }]);
    expect(blick(st, 'p1').hinweis).toEqual({ text: 'Mia überlegt, mit wem getauscht wird.' });
    ok(st, { type: 'buswap', p: 'p2' });
    s = blick(st, 'h', 'tausch-nachher');
    expect((s.kino as J).schritte).toMatchObject([
      { von: 'h:hand', nach: 'p2:hand' },
      { von: 'p2:hand', nach: 'h:hand' },
    ]);
    expect(hand(s, 'h').teile.map((t) => t.id)).toEqual(['hand:u41:0', 'hand:u42:0']);
    expect(JSON.stringify(blick(st, 'p1'))).not.toMatch(/u[24][0-9]/);
    expect(plaetze(s).some((p) => (p as unknown as Teil).tap)).toBe(false);
  });

  it('Händetausch: Die Szene nennt jede wandernde Hand, nie ihre Karten', () => {
    const wand = (von: string, nach: string, beiMs = 0): J => ({
      ...{ art: 'bewegen', beiMs, dauerMs: 700, teile: [], von: `${von}:hand`, nach: `${nach}:hand` },
    });
    const legt = (c: string, von: string): J => ({
      ...{ art: 'bewegen', beiMs: 0, dauerMs: 340, teile: [`pile:u${c}:0`], bild: [`u${c}`] },
      ...{ von: `${von}:hand`, nach: 'pile' },
    });
    // Zwei andere mit gleich vielen Karten: Ohne Kino gleicht die Szene der vorigen
    let st = lage(['21 22 23', '17 31 32', '41 42'], { am: 'p1' }, { swap: true });
    leg(st, '17');
    blick(st, 'h', 'tausch-andere-vorher');
    ok(st, { type: 'buswap', p: 'p2' });
    let s = blick(st, 'h', 'tausch-andere-nachher');
    expect(s.kino).toEqual({ dauerMs: 700, schritte: [wand('p1', 'p2'), wand('p2', 'p1')] });
    expect(JSON.stringify(s)).not.toMatch(/u[34][0-9]/);
    // Es gilt nur für den Schub, danach steht der Tisch still
    expect(blick(st, 'h').kino).toBeUndefined();
    // Reihum nach einer 0, auch gegen die Richtung
    for (const rev of [false, true]) {
      st = lage(['21 22 23', '10 31 32 33', '41 42'], { am: 'p1', ...(rev ? { rev } : {}) }, { swap: true });
      blick(st, 'h', rev ? '' : 'weitergeben-vorher');
      leg(st, '10');
      s = blick(st, 'h', rev ? '' : 'weitergeben-nachher');
      const ring = rev ? ['h p2', 'p1 h', 'p2 p1'] : ['h p1', 'p1 p2', 'p2 h'];
      expect(s.kino).toEqual({
        dauerMs: 1040,
        schritte: [legt('10', 'p1'), ...ring.map((x) => wand(x.split(' ')[0], x.split(' ')[1], 340))],
      });
    }
    // Zu zweit tauscht die 7 im selben Schub
    st = lage(['17 21 22', '31 32'], {}, { swap: true });
    blick(st, 'p1');
    leg(st, '17');
    s = blick(st, 'p1');
    expect(s.kino).toEqual({ dauerMs: 1040, schritte: [legt('17', 'h'), wand('h', 'p1', 340), wand('p1', 'h', 340)] });
    // Kam gleich noch ein Zug, stimmen Anzahl und Richtung nicht mehr
    st = lage(['10 21 22', '1r 31 32', '41 42'], {}, { swap: true });
    blick(st, 'h');
    leg(st, '10');
    ok(st, { type: 'budraw' });
    expect(blick(st, 'h').kino).toBeUndefined();
  });

  it('„Alles weg“: Erst fliegt sie, dann einzeln, was unter sie geht, und alle Karten liegen offen im Stapel', () => {
    for (const ich of ['h', 'p1']) {
      const st = lage(['2a 27 2s 2p w', '14 15 16'], { pile: '25' }, { wild: true });
      blick(st, ich, `weg-${ich}-vorher`);
      leg(st, '2a');
      const s = blick(st, ich, `weg-${ich}-nachher`);
      const unten = ['pile:u27:0', 'pile:u2s:0', 'pile:u2p:0'];
      expect(s.kino).toEqual({
        dauerMs: 550,
        schritte: [
          { art: 'bewegen', beiMs: 0, dauerMs: 340, teile: ['pile:u2a:0'], bild: ['u2a'], von: 'h:hand', nach: 'pile' },
          {
            ...{ art: 'bewegen', beiMs: 70, dauerMs: 480, abstandMs: 70, von: 'h:hand', nach: 'pile' },
            ...{ teile: unten, bild: ['u27', 'u2s', 'u2p'] },
          },
        ],
      });
      expect(zone(s, 'pile').teile.map((t) => t.id)).toEqual([...unten, 'pile:u2a:0']);
      if (ich === 'p1') expect(JSON.stringify(s)).not.toContain('uw');
      // Mit der nächsten Karte liegen wieder nur die oberen drei da
      ok(st, { type: 'budraw' });
      if (bu(st).drew) ok(st, { type: 'bukeep' });
      leg(st, 'w');
      expect(zone(blick(st, ich), 'pile').teile).toHaveLength(3);
    }
  });

  it('„Alles weg“ mit einer Karte: `kino` nennt genau, was dazukam, nach neuem Mischen fliegt nichts', () => {
    const st = lage(['2a 27 w 13', '14 15 16'], { pile: '35 25' }, { wild: true });
    const vor = zone(blick(st), 'pile').anzahl as number;
    leg(st, '2a');
    const s = blick(st, 'h', 'weg-eine-nachher');
    const teile = ((s.kino as J).schritte as J[]).flatMap((x) => x.teile as string[]);
    expect(teile).toEqual(['pile:u2a:0', 'pile:u27:0']);
    expect(zone(s, 'pile').anzahl).toBe(vor + teile.length);
    // Oben liegen trotzdem drei
    expect(zone(s, 'pile').teile).toHaveLength(3);

    const leer = lage(['2a 27 2s w 13', '36 37'], { pile: '35 25', deck: '' }, { wild: true });
    blick(leer);
    leg(leer, '2a');
    ok(leer, { type: 'budraw' });
    expect(leer.log.some((e) => e.k === 'bumix')).toBe(true);
    const n = blick(leer);
    expect(zone(n, 'pile').teile.map((t) => t.id)).toEqual(['pile:u2a:0']);
    expect(n.kino).toBeUndefined();
  });

  it('Offene Hand nach der Runde: Eine kurze liest sich vor, eine lange nennt ihre Anzahl', () => {
    const st = lage(['17', '21 22', '11 12 13 14 16 18 19 23 24 26 27 28 29'], {}, { rounds: 3 });
    leg(st, '17');
    expect(st.phase).toBe('end');
    const s = blick(st, 'h');
    expect(hand(s, 'p1').sag).toBe('Übrige Karten, Gelb 1, Blitz, Gelb 2, Blitz');
    expect(hand(s, 'p2')).toMatchObject({ sag: 'Hand, 13 Karten', anzahl: 13 });
    expect(hand(s, 'p2').teile).toHaveLength(13);
  });

  it('Gezogen und passt: Sie ist gewählt, ein Tipp auf die Ablage legt sie. Andere sehen nur, dass jemand zog', () => {
    const st = lage(['27 38', '18 28', '36 37']);
    oben(st, '19');
    ok(st, { type: 'budraw' });
    const s = blick(st, 'h', 'gezogen');
    expect(hand(s, 'h').teile.find((t) => t.id === 'hand:u19:0')).toMatchObject({ wahl: true, tap: { ok: true } });
    expect(knoepfe(s)).toMatchObject([{ id: 'bukeep' }, { id: 'buplay', ok: true }]);
    expect(s.hinweis).toEqual({ text: 'Die passt. Legen oder behalten?' });
    expect(gib({ t: 'antippen', id: 'pile' })).toEqual([{ type: 'buplay', card: 'u19:0' }]);
    expect(JSON.stringify(blick(st, 'p1'))).not.toContain('u19');
  });

  it('Der erste Tipp wählt, der zweite legt, bei jeder Größe der Hand. Ziehen auf die Ablage legt sofort', () => {
    const alle = buCards().filter((c) => c !== 'u15:0');
    /** Je 13 verschiedene in drei Farben und eine ohne Farbe, zusammen 40: volle Reihen, der engste Fall */
    const eng = [...alle.filter((c) => /^u[1-3].:0$/.test(c)), 'u15:1', 'uw:0'];
    /** Lauter doppelte: 24 Karten, 13 verschiedene */
    const gleich = alle.filter((c) => /^u(1[0-6]|2[1-4]|3[12]):/.test(c));
    const viele = (n: number): Card[] => alle.filter((_, i) => (i * 37) % alle.length < n).slice(0, n);
    for (const [name, karten] of [
      ...[7, 16, 27, 40, 107].map((n) => [`hand-${n}`, viele(n)] as const),
      ['hand-eng', eng] as const,
      ['hand-gleiche', gleich] as const,
    ]) {
      if (name === 'hand-eng')
        expect([karten.length, new Set(karten.map((c) => c.split(':')[0])).size]).toEqual([40, 40]);
      const st = lage(['16', '1s', '2s']);
      const S = bu(st);
      S.P = { h: [...karten], p1: ['frei'], p2: ['frei'] } as unknown as typeof S.P;
      S.pile = ['u15:0'];
      S.deck = [];
      const rest = alle.filter((c) => !karten.includes(c));
      S.P.p1 = rest.splice(0, 1);
      S.P.p2 = rest.splice(0, 1);
      S.deck = rest;
      const s = blick(st, 'h', name);
      const teile = hand(s, 'h').teile;
      expect(teile, name).toHaveLength(karten.length);
      // Sortiert nach Farbe, dann Zahl, Zeichen und +2, schwarze hinten
      const bilder = teile.map((t) => t.bild as string);
      const platz = (b: string): number =>
        b[1] === 'w' ? 900 + b.length : Number(b[1]) * 100 + '0123456789srp'.indexOf(b[2]);
      expect(bilder, name).toEqual([...bilder].sort((a, b) => platz(a) - platz(b)));
      const t = teile.find((x) => x.tap?.ok)!;
      expect(gib({ t: 'antippen', id: t.id }), name).toEqual([]);
      expect(
        hand(bild(), 'h')
          .teile.filter((x) => x.wahl)
          .map((x) => x.id),
      ).toEqual([t.id]);
      expect(gib({ t: 'antippen', id: t.id }), name).toEqual([{ type: 'buplay', card: t.id.slice(5) }]);
      buReset();
      blick(st, 'h');
      expect(gib({ t: 'ablegen', von: t.id, nach: 'pile' })).toEqual([{ type: 'buplay', card: t.id.slice(5) }]);
      buReset();
    }
  });

  it('Um Coins nennt „Ziehen“ den Grund, solange etwas passt', () => {
    const st = lage(['16 27 38', '18 28', '36 37']);
    Object.assign(st.rules, { open: true, stake: 100 });
    const s = blick(st, 'h', 'coins');
    expect(knoepfe(s)[0]).toMatchObject({
      id: 'budraw',
      ok: false,
      grund: 'Um Coins musst du legen, wenn du kannst.',
    });
    expect(zone(s, 'deck').tap).toEqual({ ok: false, grund: 'Um Coins musst du legen, wenn du kannst.' });
    expect(hand(s, 'h').ziel).toBeUndefined();
    // Und es steht schon da, bevor jemand tippt, zusammen mit dem, was passt
    expect(s.hinweis).toEqual({ text: 'Um Coins musst du legen, wenn du kannst.' });
    expect(s.status).toMatchObject({ unter: 'Rot (Flamme) oder 5, sonst zieh eine Karte.' });
    st.bu!.P.h = ['u26:0', 'u27:0', 'u38:0'];
    expect(blick(st, 'h').hinweis).toBeUndefined();
    expect(knoepfe(bild())[0]).toMatchObject({ id: 'budraw', ok: true });
  });

  it('Ende mit acht Leuten: alle im Blatt, die übrigen Karten offen, Krone und Schlusslicht', () => {
    const st = lage(['16', '28 29', '36 37', '46 47', 'w w4', '21 22 23', '1s 1r', '2p 4p']);
    leg(st, '16');
    expect(st.phase).toBe('over');
    const s = blick(st, 'h', 'ende-acht');
    const blatt = s.ergebnis as { zeilen: J[]; titel: string };
    expect(blatt.zeilen).toHaveLength(8);
    expect(blatt.zeilen[0]).toMatchObject({ platz: 'h', symbol: 'krone' });
    expect(blatt.zeilen.at(-1)).toMatchObject({ platz: 'p4', symbol: 'schlusslicht', kern: '100 Punkte auf der Hand' });
    expect(hand(s, 'p4').teile.map((t) => t.bild)).toEqual(['uw', 'uw4']);
  });

  it('Meldungen: Farbe nie ohne Zeichen, keine „0 Karten“, beim Tausch keine Karte', () => {
    const sagt = (st: State, ich: string, k: string): string => {
      zeige(structuredClone(sicht(st, ich)), ich);
      net.emit.mockClear();
      const v = App.view!;
      const e = v.log.filter((x) => x.k === k).pop()!;
      buSays({ v, prev: v, fresh: [e], me: ich } as never, e);
      return (net.emit.mock.calls.at(-1)?.[1] as { text: string } | undefined)?.text ?? '';
    };
    const wahl = lage(['w 21 22', '28 29', '36 37']);
    leg(wahl, 'w');
    ok(wahl, { type: 'buwish', f: 4 });
    expect(sagt(wahl, 'p1', 'buwish')).toBe('wünscht sich Blau (Tropfen)');
    const leer = lage(['26 27', '28 29', '36 37'], { pile: '1p', deck: '', pen: 2 });
    ok(leer, { type: 'budraw' });
    expect(sagt(leer, 'p1', 'budraw')).toBe('hat Glück, es gibt keine Karten mehr zum Ziehen');
    const vergessen = lage(['26 27', '28', '36 37'], { late: ['p1'] });
    ok(vergessen, { type: 'bulate', p: 'p1' }, 'h');
    expect(sagt(vergessen, 'h', 'buforgot')).toBe('hat das Rufen vergessen und zieht 2 Karten');
    const tausch = lage(['17 21 22', '31 32 33', '41 42'], {}, { swap: true });
    leg(tausch, '17');
    ok(tausch, { type: 'buswap', p: 'p1' });
    expect(sagt(tausch, 'p1', 'buswap')).toBe('tauscht die Hand mit dir');
    expect(sagt(tausch, 'p2', 'buswap')).toBe('tauscht die Hand mit P1');
    // Um Coins legt die Uhr, das erfährt, wer nicht hingesehen hat
    const uhr = lage(['16 27 38', '18 28 29', '36 37 39']);
    Object.assign(uhr.rules, { open: true, stake: 100 });
    expect(buLogic.auto(uhr, 'h', rngF(1))).toBeNull();
    expect(sagt(uhr, 'h', 'buplay')).toBe('Zeit um. Gelegt ist Rot 6 (Flamme).');
  });

  it('Wer nicht mitspielt, sieht den Tisch ohne Hand und Knöpfe, für Abwesende spielt der Gastgeber', () => {
    const st = lage(['16 27', '18 28', '36 37']);
    st.phase = 'lobby';
    expect(addPlayer(st, 'z', 'Zoe')).toBeNull();
    st.phase = 'play';
    let s = blick(st, 'z', 'zuschauen');
    expect(plaetze(s)[0]).toMatchObject({ id: 'z', zustaende: ['zuschauer'], zonen: [] });
    expect(knoepfe(s)).toEqual([]);
    st.turn = 1;
    st.players[1].online = false;
    s = blick(st, 'h', 'offline');
    expect(knoepfe(s).at(-1)).toMatchObject({ id: 'skip', ausserReihe: true });
  });
});
