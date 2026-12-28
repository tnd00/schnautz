/*
 * Wächter für den Mau-Mau-Tisch der App: ganze Partien mit 2 bis 8 Leuten und allen Regeln. Jede Eingabe der Szene
 * (src/native/tisch/maumau.ts) führt zu genau einem Zug, den der Gastgeber annimmt, und jeder Zug der KI geht über die
 * Szene. Keine Szene nennt Karten, die man nicht sehen darf, und bis zur Enthüllung sieht sie gleich aus, egal wer der
 * Hamster ist. Mit TISCH_OUT=<ordner> legt er Szenen für den Prüfer ab.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { botMaumau } from '../../src/bots/maumau';
import type { MmAction, MmRules } from '../../src/game/maumau-typen';
import type { Card, LogEntry, State, View } from '../../src/game/types';
import { addPlayer } from '../../src/game/state';
import type { TischCmd } from '../../src/native/bridge';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE, verlauf } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import { LS } from '../../src/ui/storage';
import { hideShithead } from '../../src/ui/ceremony';
import '../../src/ui/maumau/index';
import { mmTap } from '../../src/ui/maumau/input';
import { mmReset } from '../../src/ui/maumau/logic';
import { mmSays } from '../../src/ui/maumau/say';
import { rngF } from './helpers';
import { act, dran, lage, leg, mm, ok, sicht, tisch } from './maumau-tisch';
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
let sent: MmAction[] = [];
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
    writeFileSync(join(OUT, `maumau-${name || gebaut}.json`), JSON.stringify({ e: 'szene', szene: s }));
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
  for (const k of knoepfe(s)) if (k.ok) out.push({ t: 'knopf', id: k.id });
  return out;
}
/** Eingabe schicken, ohne die Tabelle der Szene zu verlieren */
function gib(x: Input): MmAction[] {
  const { hits, drops, gesten } = TISCH_STATE;
  sent = [];
  App.busy = false;
  command({ ...x } as TischCmd);
  Object.assign(TISCH_STATE, { hits, drops, gesten });
  return sent;
}

/** Zug der KI über die Szene */
function spiele(a: MmAction): MmAction[] {
  if (a.type === 'mmplay') {
    const erst = gib({ t: 'antippen', id: `hand:${a.card}` });
    return erst.length ? erst : gib({ t: 'knopf', id: 'mmplay' });
  }
  return gib({ t: 'knopf', id: a.type === 'mmwish' ? `mmwish${a.s.toLowerCase()}` : a.type });
}

beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', RUHIG);
  vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
  // Mau-Mau bietet noch keine Version an (`since`), wie im Dev-Menü „Spiele im Bau zeigen“
  const echt = LS.get.bind(LS);
  vi.spyOn(LS, 'get').mockImplementation(((k: string, d: unknown) =>
    k === 'allgames' ? true : echt(k, d as never)) as never);
  net.doAct.mockImplementation((a: MmAction) => void sent.push(a));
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
  mmReset();
  net.emit.mockClear();
});
afterAll(() => {
  command({ t: 'tisch', an: false });
  Object.assign(App, { me: '', role: null, view: null, code: '', busy: false, zerHide: '' });
  mmReset();
  vi.unstubAllGlobals();
});

describe('Mau-Mau am nativen Tisch', () => {
  it(`${PARTIEN} Partien: Jede Eingabe gilt, jeder Zug geht, keine Szene nennt Geheimes`, () => {
    const funde = new Map<string, string>();
    const note = (k: string, d: unknown): void => void (funde.has(k) || funde.set(k, JSON.stringify(d).slice(0, 500)));
    const zahl: Record<string, number> = {};
    const zaehle = (k: string): void => void (zahl[k] = (zahl[k] ?? 0) + 1);

    const allgemein = (st: State, s: J, ich: string): void => {
      const S = mm(st);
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
      const zu = new Set<Card>([...S.deck, ...fremd, ...S.pile.slice(0, -3)]);
      for (const id of ids) if (zu.has(id.replace(/^(?:hand|pile|[a-z0-9]+:hand):/, ''))) note('nennt Geheimes', id);
      for (const t of texte(s)) if (/undefined|NaN|null|<|&[a-z]+;/.test(t)) note(`Text ${t}`, '');
      const pile = zone(s, 'pile');
      if (pile.teile.at(-1)?.id !== `pile:${S.pile.at(-1)}`) note('oben liegt eine andere Karte', pile);
      if ((zone(s, 'deck').dazu ?? 0) !== S.pen) note('dazu stimmt nicht', zone(s, 'deck'));
      if (!!pile.symbol !== !!S.wish || (pile.text === '?') !== !!S.pick) note('Schild an der Ablage', pile);
      if ('drehung' in s !== (st.rules.mm.nine && st.players.length > 2)) note('Drehung', s.drehung);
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
      const R: Partial<MmRules> = {
        ...{ stack: !bit(0), jack: bit(1), ace: bit(2), nine: bit(3), eight: bit(4), noplay: g % 5 === 0 },
        ...{ noend: bit(5), rounds: g % 4 ? 1 : 3 },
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
          for (const p of st.players) act(st, p.id, { type: 'ready' } as unknown as MmAction, rng);
          zaehle('runde');
          continue;
        }
        const spaet = mm(st).late[0];
        if (spaet && rng() < 0.4) {
          ok(st, { type: 'mmlate', p: spaet }, 'h', rng);
          zaehle('mmlate');
          continue;
        }
        const pid = dran(st);
        const a = botMaumau(sicht(st, pid), rng, 'normal') as MmAction | null;
        if (!a) {
          note('KI ohne Zug', pid);
          break;
        }
        mmReset();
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
          mmReset();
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
        mmReset();
        const v = structuredClone(sicht(st, ich));
        zeige(v, ich);
        if (v.phase === 'over') hideShithead(v, v.log.slice(-6));
        const z = bild();
        allgemein(st, z, ich);
        if (mm(st).late.includes(ich)) {
          if (!knoepfe(z).some((k) => k.id === 'mmmau' && k.ausserReihe)) note('Ruf in der Frist fehlt', z.leiste);
          if (JSON.stringify(gib({ t: 'knopf', id: 'mmmau' })) !== '[{"type":"mmmau"}]') note('Ruf geht nicht', sent);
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
      ...['ablegen mmplay', 'antippen mmdraw', 'antippen mmplay', 'knopf mmdraw', 'knopf mmkeep'],
      ...['knopf mmsit', 'knopf mmwish', 'knopf mmmau', 'ruf in der Frist', 'mmlate', 'setztAus', 'runde'],
    ])
      expect(zahl[k] ?? 0, k).toBeGreaterThan(0);
  }, 240_000);

  it('Bis zur Enthüllung sieht der Tisch gleich aus, egal wer der Hamster ist und wer gewinnt', () => {
    let ende = 0;
    for (let g = 0; g < 12; g++) {
      const n = 3 + (g % 4);
      const st = tisch(n, { rounds: g % 2 ? 1 : 3 }, 900 + g);
      const rng = rngF(g);
      let prev = structuredClone(st);
      while (st.phase !== 'over') {
        if (st.phase === 'end') {
          for (const p of st.players) act(st, p.id, { type: 'ready' } as unknown as MmAction, rng);
          continue;
        }
        if (st.log.length > 60) st.log = st.log.slice(-30);
        prev = structuredClone(st);
        ok(st, botMaumau(sicht(st, dran(st)), rng, 'normal') as MmAction, dran(st), rng);
      }
      const vor = prev.log.at(-1)!.n;
      const ids = st.players.map((p) => p.id);
      const next = (id: string): string => ids[(ids.indexOf(id) + 1) % n];
      const wer = (id: string): string => ids[(ids.indexOf(id) + n - 1) % n];
      const rot = <T>(m: Record<string, T>): Record<string, T> =>
        Object.fromEntries(ids.map((id) => [id, m[next(id)]]));
      const end = st.log.find((e) => e.k === 'mmend');
      if (end?.k !== 'mmend' || !end.p || !end.w) continue;
      ende++;
      const lose = wer(end.p);
      /** Dieselbe Partie, nur dass alle das Ergebnis der nächsten Person haben */
      const anders = (v: View): View => {
        const w = structuredClone(v);
        w.mm!.sum = rot(w.mm!.sum);
        w.mm!.res!.pts = rot(w.mm!.res!.pts);
        const platz = Object.fromEntries(v.players.map((p) => [p.id, p.place]));
        for (const p of w.players) {
          p.place = platz[next(p.id)];
          p.stats = { ...p.stats, maumau: { ...p.stats!.maumau!, lost: p.id === lose ? 1 : 0 } };
        }
        if (w.winner) w.winner = wer(w.winner);
        w.reigns = { maumau: { game: 'maumau', win: w.winner ?? undefined, lose } } as View['reigns'];
        w.log = w.log.map((e) =>
          e.k === 'mmend'
            ? ({ ...e, p: lose, ...(e.w ? { w: wer(e.w) } : {}) } as LogEntry)
            : e.k === 'mmscore' && e.n > vor
              ? { ...e, pts: rot(e.pts), sum: rot(e.sum) }
              : e,
        );
        return w;
      };
      for (const ich of ids) {
        const szene = (v: View): [J, unknown, unknown] => {
          const fresh = v.log.filter((e) => e.n > vor);
          mmReset();
          zeige(structuredClone(sicht(prev, ich)), ich);
          hideShithead(v, fresh);
          App.view = v;
          expect(App.zerHide).toBeTruthy();
          net.emit.mockClear();
          for (const e of fresh) mmSays({ v, prev: sicht(prev, ich), fresh, me: ich } as never, e);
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
    const st = lage(['CB SK DA H8', 'HK CD D8', 'D10 H10 S9']);
    leg(st, 'CB');
    let s = blick(st, 'h', 'farbe');
    expect(zone(s, 'pile')).toMatchObject({ text: '?' });
    expect(zone(s, 'pile').symbol).toBeUndefined();
    expect(knoepfe(s)).toMatchObject([
      { id: 'mmwishc', text: 'Kreuz', symbol: 'kreuz', unter: 'keine' },
      { id: 'mmwishs', text: 'Pik', symbol: 'pik', unter: '1 Karte' },
      { id: 'mmwishh', text: 'Herz', symbol: 'herz', unter: '1 Karte' },
      { id: 'mmwishd', text: 'Karo', symbol: 'karo', unter: '1 Karte' },
    ]);
    // Den anderen sagt es nur die Zeile über der Hand, nicht noch einmal das Feld
    s = blick(st, 'p1');
    expect(s.hinweis).toEqual({ text: 'Mia überlegt sich eine Farbe.' });
    expect((s.status as J).unter).toBeUndefined();
    ok(st, { type: 'mmwish', s: 'H' });
    s = blick(st, 'p1', 'wunsch');
    expect(zone(s, 'pile')).toMatchObject({ text: 'Herz', symbol: 'herz' });
    expect(s.status).toMatchObject({ text: 'Du bist dran.', unter: 'Mia wünscht sich Herz', ton: 'dran' });
    expect(s.hinweis).toBeUndefined();
    leg(st, 'HK');
    s = blick(st, 'p2');
    expect(s.status).toMatchObject({ unter: 'Herz oder König, sonst zieh eine Karte.' });
    expect(zone(s, 'pile').symbol ?? zone(s, 'pile').text).toBeUndefined();
  });

  it('Ziehpflicht am Stapel, „setzt aus“ am Platz, meine Punkte ab Runde zwei', () => {
    const st = lage(['H7 HK S8', 'S7 CD D8', 'D10 H10'], { r: 2, sum: { h: 18, p1: 4, p2: 0 } }, { rounds: 3 });
    leg(st, 'H7');
    leg(st, 'S7');
    let s = blick(st, 'p2', 'plus4');
    expect(zone(s, 'deck').dazu).toBe(4);
    expect(knoepfe(s)[0]).toMatchObject({ id: 'mmdraw', text: '4 Karten ziehen', kurz: '4 ziehen', art: 'nehmen' });
    expect(s.status).toMatchObject({ ton: 'alarm' });
    ok(st, { type: 'mmdraw' });
    expect((s.mitte as J).titel).toBe('Runde 2 von 3');
    leg(st, 'S8');
    s = blick(st, 'h', 'setzt-aus');
    expect(plaetze(s).find((p) => p.id === 'p1')).toMatchObject({
      zustaende: ['setztAus'],
      etikett: { text: 'setzt aus', art: 'schlicht' },
      wert: { art: 'karten' },
    });
    expect(plaetze(s)[0].wert).toMatchObject({ art: 'punkte', zahl: 18, text: '18 Punkte' });
    expect(s.drehung).toBeUndefined();
    // Wer dann dran ist, liest trotzdem, was passt (W6)
    expect(blick(st, 'p2').status).toMatchObject({
      text: 'Du bist dran.',
      unter: 'Pik oder Acht, sonst zieh eine Karte.',
    });
  });

  it('„Mau!“ geht vorher und in der Frist, auch wenn jemand anderes dran ist', () => {
    const st = lage(['HK C10', 'C9 CA D8', 'D9 DA']);
    let s = blick(st, 'h', 'mau');
    expect(knoepfe(s).at(-1)).toMatchObject({ id: 'mmmau', art: 'ruf', ausserReihe: true, symbol: 'megafon' });
    leg(st, 'HK');
    s = blick(st, 'h', 'frist');
    expect(knoepfe(s).map((k) => k.id)).toEqual(['mmmau']);
    expect(s.hinweis).toEqual({ text: 'Schnell, ruf „Mau“!' });
    expect(knoepfe(blick(st, 'p1')).map((k) => k.id)).toEqual(['mmdraw', 'mmplay']);
    ok(st, { type: 'mmmau' }, 'h');
    s = blick(st, 'h');
    expect(knoepfe(s)).toEqual([]);
    expect((plaetze(s)[0] as unknown as J).etikett).toMatchObject({ text: 'Mau!', art: 'ruft' });
  });

  it('„Mau!“ wartet am Web-Tisch nicht auf den Zug, der noch unterwegs ist, andere Tipps schon', () => {
    const st = lage(['HK C10', 'C9 CA D8', 'D9 DA']);
    leg(st, 'HK');
    zeige(structuredClone(sicht(st, 'h')), 'h');
    sent = [];
    App.busy = true;
    expect(mmTap('mmdraw', {} as HTMLElement)).toBe(true);
    expect(sent).toEqual([]);
    expect(mmTap('mmmau', {} as HTMLElement)).toBe(true);
    expect(sent).toEqual([{ type: 'mmmau' }]);
  });

  it('Meldungen: keine „0 Karten“, und „gleich noch mal dran“ liest nur, wer mitspielt', () => {
    let spruch: string | undefined;
    const sagt = (st: State, ich: string, k: string): string => {
      zeige(structuredClone(sicht(st, ich)), ich);
      net.emit.mockClear();
      const v = App.view!;
      const e = v.log.filter((x) => x.k === k).pop()!;
      // Die Stufe kann ein Spruch heben, gemeldet wird in jedem Fall
      mmSays({ v, prev: v, fresh: [e], me: ich } as never, e);
      const m = net.emit.mock.calls.at(-1)?.[1] as { text: string; taunt?: string } | undefined;
      spruch = m?.taunt;
      return m?.text ?? '';
    };
    const leer = lage(['HK C10', 'H10 SD', 'D9 DA'], { pile: 'H7', deck: '', pen: 2 });
    ok(leer, { type: 'mmdraw' });
    expect(sagt(leer, 'p1', 'mmdraw')).toBe('hat Glück, es gibt keine Karten mehr zum Ziehen');
    // Die Sprüche zur Sieben sagen „zwei“, also nur bei genau zwei (W7)
    expect(spruch).toBeUndefined();
    const voll = lage(['HK C10', 'H10 SD', 'D9 DA'], { pile: 'H7', pen: 2 });
    ok(voll, { type: 'mmdraw' });
    expect(sagt(voll, 'p1', 'mmdraw')).toBe('zieht 2 Karten');
    expect(spruch).toBeTruthy();
    // „Mau“ vergessen: Auch die Strafe kann kleiner ausfallen, dann passt kein Spruch mit „zwei Karten“
    for (const [deck, rest, spruchDa] of [
      ['', ', aber es gibt keine Karten mehr', false],
      ['C7', ' und zieht 1 Karte', false],
      ['C7 C8', ' und zieht 2 Karten', true],
    ] as const) {
      const st = lage(['HK C10', 'H10', 'D9 DA'], { deck, late: ['p1'] });
      ok(st, { type: 'mmlate', p: 'p1' }, 'h');
      expect(sagt(st, 'h', 'mmforgot')).toBe(`hat „Mau“ vergessen${rest}`);
      expect(!!spruch, `Spruch bei „${deck}“`).toBe(spruchDa);
    }
    const zwei = lage(['H8 CK CA', 'S7 CD']);
    zwei.phase = 'lobby';
    expect(addPlayer(zwei, 'z', 'Zoe')).toBeNull();
    zwei.phase = 'play';
    leg(zwei, 'H8');
    expect(sagt(zwei, 'h', 'mmsit')).toBe('P1 setzt aus, du bist gleich noch mal dran.');
    expect(sagt(zwei, 'z', 'mmsit')).toBe('setzt aus');
  });

  it('Neu gemischt: Die oberste Karte behält ihre Kennung, auch mit zwei Blättern und ihrem Zwilling im Stapel', () => {
    for (const [n, top, rest] of [
      [3, 'H9', 'C7 C8 CK'],
      [5, 'H9:2', 'C7 H9 CK'],
      [5, 'H9', 'C7 H9:2 CK'],
    ] as const) {
      const haende = ['HK C10 CD', 'S10 SD S8', 'D9 DA D8', 'SK SA S7', 'DK D10 D7'].slice(0, n);
      const st = lage(haende, { pile: `${rest} ${top}`, deck: '' });
      const oben = (ich: string): unknown => {
        const p = zone(blick(st, ich), 'pile');
        return [p.teile.at(-1)!.id, p.teile.filter((t) => t.id === `pile:${top}`).length];
      };
      const vorher = ['h', 'p1'].map(oben);
      expect(vorher).toEqual([
        [`pile:${top}`, 1],
        [`pile:${top}`, 1],
      ]);
      ok(st, { type: 'mmdraw' });
      expect(st.log.some((e) => e.k === 'mmmix')).toBe(true);
      expect(mm(st).pile).toEqual([top]);
      expect([...mm(st).deck, ...mm(st).P.h].filter((c) => c === top)).toEqual([]);
      expect(['h', 'p1'].map(oben)).toEqual(vorher);
    }
  });

  it('Zeile über der Hand: Übliches steht nur unter dem Status, Besonderes nur im Hinweis, der Status bleibt', () => {
    const drei = 'H9 C9 C10';
    const faelle: [string, ReturnType<typeof lage>, string | undefined, string | undefined][] = [
      ['gewöhnlich', lage([drei, 'CA', 'DA'], { pile: 'HA' }), 'Herz oder Ass, sonst zieh eine Karte.', undefined],
      ['Bube ohne Wunsch', lage([drei, 'CA', 'DA'], { pile: 'HB' }), 'Herz, sonst zieh eine Karte.', undefined],
      ['Farbe wählen', lage([drei, 'CA', 'DA'], { pile: 'HB', pick: true }), undefined, 'Such dir eine Farbe aus.'],
      [
        'Ziehpflicht',
        lage([drei, 'CA', 'DA'], { pile: 'H7', pen: 2 }),
        undefined,
        'Leg eine 7 drauf oder zieh 2 Karten.',
      ],
      ['Aussetzen', lage([drei, 'CA', 'DA'], { pile: 'H8', skip: true }), undefined, 'Leg eine 8 drauf oder setz aus.'],
      [
        'nach dem Ass',
        lage([drei, 'CK', 'DA'], { pile: 'HA', more: true }),
        undefined,
        'Noch eine Karte, das Ass will Gesellschaft.',
      ],
      ['Mau', lage(['H9 C9', 'CA', 'DA'], { pile: 'HA' }), undefined, 'Denk an „Mau“!'],
    ];
    for (const [name, st, unter, hinweis] of faelle) {
      const s = blick(st, 'h');
      expect((s.status as J).text, name).toBe('Du bist dran.');
      expect((s.status as J).unter, name).toBe(unter);
      expect((s.hinweis as J | undefined)?.text, name).toBe(hinweis);
    }
    const offen = lage([drei, 'CA', 'DA'], { pile: 'H7', pen: 2 }, { stack: false });
    expect(blick(offen, 'h').hinweis).toEqual({ text: 'Zwei Karten für dich, da hilft nichts.' });
    const leer = lage([drei, 'CA', 'DA'], { pile: 'HA', deck: '' });
    expect(blick(leer, 'h').hinweis).toEqual({ text: 'Keine Karten mehr zum Ziehen. Leg eine.' });
    const bube = lage(['CB SK DA H8', 'HB CD D8', 'D10 H10'], {}, { jack: true });
    leg(bube, 'CB');
    ok(bube, { type: 'mmwish', s: 'H' });
    const s = blick(bube, 'p1');
    expect(s.hinweis).toEqual({ text: 'Ein Bube geht auch.' });
    expect(s.status).toMatchObject({ text: 'Du bist dran.', unter: 'Mia wünscht sich Herz' });
  });

  it('Gezogen und passt: Sie ist gewählt, ein Tipp auf die Ablage legt sie', () => {
    const st = lage(['HK C10', 'C9 CA', 'D9 DA']);
    mm(st).deck.push('HA');
    ok(st, { type: 'mmdraw' });
    const s = blick(st, 'h', 'gezogen');
    expect(hand(s, 'h').teile.find((t) => t.id === 'hand:HA')).toMatchObject({ wahl: true, tap: { ok: true } });
    expect(knoepfe(s)).toMatchObject([{ id: 'mmkeep' }, { id: 'mmplay', ok: true }]);
    expect(s.hinweis).toEqual({ text: 'Die passt. Legen oder behalten?' });
    expect(gib({ t: 'antippen', id: 'pile' })).toEqual([{ type: 'mmplay', card: 'HA' }]);
    // Andere sehen nur, dass jemand gezogen hat
    expect(JSON.stringify(blick(st, 'p1'))).not.toContain('HA');
  });

  it('Wer nicht mitspielt, sieht den Tisch ohne Hand und Knöpfe, für Abwesende spielt der Gastgeber', () => {
    const st = lage(['HK C10', 'C9 CA', 'D9 DA']);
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
