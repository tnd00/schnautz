/*
 * Schocken als Szene der Tischsprache (~/Developer/schnautz-swift/docs/tischsprache/v1.md, Absprache in
 * docs/plans/2026-12-26-schocken.md dort). Gebaut aus `shown(v)` und denselben Regeln wie der Web-Tisch
 * (src/ui/schocken/logic.ts), nie aus dem DOM. Lädt nach, eingetragen in LOAD (./index.ts).
 *
 * Verdeckte Würfel tragen `verdeckt` und 0 Augen, ihre Augen gibt es bis zum Lüften nirgends. Gelüftet wird in zwei
 * Szenen: Die App zeigt während eines Kinos schon die neue Szene, deshalb bringt die erste nur die Becher (den Namen
 * nennt je Platz ein `markieren`), Deckel, vorn, hinten und Etiketten kommen mit der zweiten, wenn das Kino der ersten
 * vorbei ist. `sperre` gilt so lange von selbst, weil SEQ.busy läuft.
 */
import { SC_DICE } from '../../game/constants';
import { scDropsFor, type ScDragKey } from '../../game/drop/schocken';
import type { LogEntry, Player, View } from '../../game/types';
import { SC_NAME, scCaps } from '../../content/texts/common';
import { dragLabel } from '../../content/texts/drag';
import { SC_SHEET, SC_UI } from '../../content/texts/schocken-say';
import { TISCH_SC } from '../../content/texts/tisch-sc';
import { App } from '../../ui/app';
import { cardName } from '../../ui/cards';
import { num } from '../../ui/dom';
import { nameOf, turnId } from '../../ui/helpers';
import { throwCup } from '../../ui/pasch/cup';
import { TAP_FLING } from '../../ui/pasch/dice3d';
import { flyMs, type Throw } from '../../ui/schocken/fx';
import { scDie, scDo } from '../../ui/schocken/input';
import {
  capsAfter,
  cupAt,
  cupName,
  cupWhy,
  isOut,
  liftMark,
  lostHalves,
  openCup,
  rollsOf,
  SC,
  scWhy,
  seatOf as placeOf,
  shakeLock,
  shown,
  throwAct,
  underAt,
} from '../../ui/schocken/logic';
import { scSheet } from '../../ui/schocken/sheet';
import { scSpecial, scStatus } from '../../ui/schocken/status';
import { capsText, centerCap, centerSay, scSpecBase } from '../../ui/schocken/table';
import type { NewTable } from '../../ui/table/spec';
import type { BarButton } from '../../ui/table/types';
import {
  barOf,
  type Built,
  dropKey,
  type Geste,
  type Hit,
  type J,
  type Kino,
  newBuilt,
  own,
  plain,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  type TischGame,
  why,
} from './base';

const spec: NewTable = { ...scSpecBase, status: scStatus, sheet: scSheet };
const ALL = Array.from({ length: SC_DICE }, (_, i) => i);
/** Jeder Würfel behält seine Kennung, ob in der Schale oder vor seinem Platz */
const dieId = (pid: string, i: number): string => `w:${pid}:${i}`;
/** Der Haufen Deckel in der Mitte */
const POT = 'deckel';

const throwIt =
  (fl: (a: number, v: number) => { a: number; v: number }): Geste =>
  (v, t, a, schwung) => {
    const r = scWhy(v, throwAct(v));
    if (r) return t.fail(v, r);
    t.mine('scthrow');
    throwCup(v, fl(a, schwung));
  };

const tapDie =
  (i: number): Hit =>
  (v, t) => {
    const r = scWhy(v, { type: 'schold', i });
    if (r) return t.fail(v, r);
    t.mine('schold');
    scDie(v, i);
  };

/** Knöpfe. Ohne Knopfschutz: Die Kennung trifft genau den Knopf der letzten Szene */
const press =
  (act: string): Hit =>
  (v, t) => {
    if (act === 'scthrow') return throwIt(() => TAP_FLING)(v, t, 0, 0);
    if (act !== 'scstand' && act !== 'scturn') return;
    const r = scWhy(v, { type: act });
    if (r) return t.fail(v, r);
    t.mine(act);
    scDo(v, act);
  };

/** Schale der Person, die gerade wirft. Was draußen liegt, steht in der Bank */
function tray(v: View, who: string, b: Built): J {
  const S = v.sc!;
  const cast = S.roll > 0;
  const mine = cast && who === App.me;
  const teile = ALL.map((i): J => {
    const id = dieId(who, i);
    const held = cast && isOut(v, i);
    const augen = S.dice[i];
    const r = scWhy(v, { type: 'schold', i });
    if (mine) b.hits.set(id, tapDie(i));
    const key: ScDragKey = { g: 'schocken', from: held ? 'bank' : 'tray', i };
    const ziele = scDropsFor(v, App.me, key).map((dst): J => {
      b.drops.set(dropKey(id, dst.z), { key, dst });
      const text = dragLabel({ k: held ? 'sc.back' : 'sc.out' }, { card: cardName, name: (p) => nameOf(v, p) });
      return { id: dst.z, text };
    });
    return {
      id,
      art: 'wuerfel',
      augen,
      // Solange der Wurf fliegt, nennt auch der Vorleser seine Augen nicht
      sag: SC_UI.die(SC.land && !S.fix.includes(i) ? 0 : augen, held),
      ...(held ? { gehalten: true } : {}),
      ...(mine ? { tap: { ok: !r, ...(r ? { grund: why(v, r) } : {}) } } : {}),
      ...(ziele.length ? { ziehen: { ziele } } : {}),
    };
  });
  const kann = who === App.me && !cupWhy(v);
  if (kann)
    b.gesten.set(
      'schale',
      throwIt((a, schwung) => ({ a, v: schwung })),
    );
  const cup = openCup(v);
  return {
    id: 'schale',
    art: 'schale',
    sag: cup ? SC_UI.now(cupName(v, cup)) : SC_UI.tray([]),
    teile,
    wurf: rollsOf(v),
    wirft: who,
    ...(kann ? { gesten: shakeLock(v) ? ['wurf'] : ['schuetteln', 'wurf'] } : {}),
    ...(S.shk ? { geschuettelt: true } : {}),
    bank: 'hold',
    flaeche: 'table',
  };
}

function middle(v: View, b: Built): J {
  const S = v.sc!;
  const who = v.phase === 'play' ? turnId(v) : null;
  return {
    titel: centerCap(v),
    sag: centerSay(v),
    zonen: [
      ...(who ? [tray(v, who, b)] : []),
      {
        id: POT,
        art: 'stapel',
        sag: SC_UI.pot(S.pot),
        teile: [],
        anzahl: S.pot,
        symbol: 'deckel',
        text: scCaps(S.pot),
      },
    ],
  };
}

/** Fertiger Becher vor einem Platz: drei Felder, je ein Würfel. Wer gerade wirft, dessen Würfel liegen in der Schale */
function cupZone(v: View, pid: string): J {
  const cup = cupAt(v, pid);
  const zu = cup ? underAt(v, pid) : [];
  // Beim Lüften liegen die Augen schon in der Szene, gesagt werden sie erst mit der zweiten
  const still = SC.show?.step === 1 && zu.length > 0;
  const name = cup && !still ? cupName(v, cup) : '';
  return {
    id: `wurf:${pid}`,
    art: 'auslage',
    sag: !cup ? TISCH_SC.empty : name || SC_UI.under,
    felder: ALL.map((i) => ({
      id: `wurf:${pid}:${i}`,
      teile: cup
        ? [
            {
              id: dieId(pid, i),
              art: 'wuerfel',
              augen: cup.d[i],
              ...(cup.d[i] ? {} : { verdeckt: true }),
              sag: SC_UI.die(still && zu.includes(i) ? 0 : cup.d[i], false),
            },
          ]
        : [],
    })),
  };
}

function seat(v: View, p: Player, b0: View): J {
  const me = p.id === App.me;
  const S = v.sc!;
  const has = p.id in S.P;
  const m = spec.seat(b0, p);
  // Am eigenen Platz sagt der Rahmen, dass ich dran bin
  if (m && me && m.tag?.kind === 'turn') m.tag = null;
  const at = placeOf(v, p.id);
  const cup = cupAt(v, p.id);
  // Name des Wurfs als Etikett, beim Lüften erst mit der zweiten Szene (die erste nennt ihn im Kino)
  const name = cup && SC.show?.step !== 1 ? cupName(v, cup) || TISCH_SC.hidden : '';
  const hi = cup ? Math.max(...cup.d) : 0;
  if (m && !m.tag && name && v.phase !== 'over')
    m.tag = { text: name === SC_NAME.generalOf(hi) ? TISCH_SC.general(hi) : name, kind: 'plain' };
  const mein = me ? spec.me(b0) : null;
  const lost = v.phase === 'over' ? 0 : lostHalves(v, p.id);
  const mark = liftMark(v, p.id);
  const s = seatOf(v, p, m, {
    zonen: has && at !== 'turn' ? [cupZone(v, p.id)] : [],
    wert: has && { art: 'deckel', zahl: S.P[p.id], text: capsText(v, p.id) },
    st: [...(has ? [] : ['zuschauer']), ...(mark ? [mark === 'win' ? 'vorn' : 'getroffen'] : [])],
    kurz: has && TISCH_SC.short(capsText(v, p.id), name),
    hinweis: !has && (me ? SC_UI.out : SC_UI.notIn),
    lose: 'zylinder',
    wieOft: SC_SHEET.count,
    sag: mein ? ('out' in mein ? mein.out : mein.say) : (m?.say ?? ''),
  });
  if (lost)
    s.marken = [{ symbol: 'haelfte', zahl: lost, text: SC_UI.lostHalf }, ...((s.marken as J[] | undefined) ?? [])];
  return s;
}

/** Kleine zweite Zeile, dazu Zähler und Zeichen am Becher */
function extra(v: View): (k: BarButton) => J {
  return (k) => {
    const [klein] = /<small.*?<\/small>/s.exec(k.label) ?? [''];
    const { nr, max } = rollsOf(v);
    const becher = k.act === 'scthrow';
    return {
      ...(klein ? { text: own(k.label.replace(klein, '')), unter: own(klein) } : {}),
      ...(becher ? { symbol: 'becher' } : {}),
      ...(becher && turnId(v) === App.me ? { zaehler: { zahl: nr, max } } : {}),
    };
  };
}

function build(v0: View): Built {
  const b = newBuilt();
  const v = shown(v0);
  if (!v.sc) throw new Error('Schocken ohne Stand');
  const m = spec.me(v0);
  const s = scSheet(v0);
  const note = plain(scSpecial(v0));
  b.szene = sceneOf(
    v,
    spec,
    seatsOf(v).map((p) => seat(v, p, v0)),
    {
      mitte: middle(v, b),
      leiste: barOf(v, b, (m && !('out' in m) && m.bar?.btns) || [], press, {
        quick: scStatus(v0).quick,
        more: extra(v),
      }),
      hinweis: note ? { text: note } : undefined,
      ergebnis: SC.show
        ? undefined
        : sheetOf(v0, b, s, {
            kopf: v0.phase === 'over' && s?.key === App.me ? 'zylinder' : v0.phase === 'over' ? 'pokal' : 'zylinder',
            zeile: (r) => (r.id === s?.key ? 'zylinder' : r.id === v0.winner ? 'krone' : undefined),
            kurz: (r) => scCaps(num(v0.sc!.got[r.id])),
          }),
    },
  );
  return b;
}

/** Zwischen den beiden Szenen des Lüftens: Kämen sie gleichzeitig, spulte die App das Kino der ersten vor */
const GAP_MS = 80;

/** Erste Szene: Der letzte Becher geht runter, dann alle reihum hoch, jeder mit dem Namen seines Wurfs */
function liftUp(v: View): Kino | undefined {
  const s = SC.show;
  if (!s) return undefined;
  const { lead, cup, up } = s.at;
  const dauerMs = up - GAP_MS;
  const teile = (pid: string): string[] => underAt(shown(v), pid).map((i) => dieId(pid, i));
  const schritte: Kino['schritte'] = [];
  if (s.last)
    schritte.push({
      art: 'becher',
      beiMs: 0,
      dauerMs: Math.min(500, lead),
      platz: s.last.p,
      teile: teile(s.last.p),
      hoch: false,
    });
  Object.entries(s.L.w).forEach(([pid, w], k) => {
    const beiMs = lead + k * cup;
    const zu = teile(pid);
    if (zu.length)
      schritte.push({ art: 'becher', beiMs, dauerMs: Math.min(500, cup), platz: pid, teile: zu, hoch: true });
    const ab = beiMs + Math.round(cup / 2);
    schritte.push({ art: 'markieren', beiMs: ab, dauerMs: dauerMs - ab, ziel: pid, text: cupName(v, w), ton: 'ruhig' });
  });
  return { dauerMs, schritte };
}

/** Zweite Szene: Die Deckel wandern, aus der Mitte oder von der Person mit dem höchsten Wurf, bei Schock aus von allen */
function liftCaps(): Kino | undefined {
  const s = SC.show;
  const S = s?.prev.sc;
  if (!s || !S) return undefined;
  const dauerMs = s.at.ms - s.at.up - GAP_MS;
  const nach = capsAfter(S.P, S.pot, s.L);
  const teil = { beiMs: 200, dauerMs: dauerMs - 200 };
  const weg = [
    { von: POT, zahl: S.pot - nach.pot },
    ...Object.keys(S.P).map((id) => ({ von: id, zahl: S.P[id] - nach.P[id] })),
  ].filter((x) => x.zahl > 0);
  return {
    dauerMs,
    schritte: [
      ...weg.map((x) => ({ art: 'deckel', ...teil, ...x, nach: s.L.lo })),
      ...Object.keys(S.P)
        .filter((id) => S.P[id] !== nach.P[id])
        .map((id) => ({ art: 'zaehlen', ...teil, platz: id, von: S.P[id], nach: nach.P[id] })),
      ...(s.L.all ? [{ art: 'effekt', ...teil, vorlage: 'konfetti', ort: s.L.hi }] : []),
    ],
  };
}

/** Welche Szene des laufenden Lüftens ihr Kino schon hat */
const LIFT = { at: null as object | null, step: 0 };

/**
 * Der neueste Wurf fliegt offen in die Schale wie bei Pasch, ein verdeckter bleibt unter dem Becher, der auf den Tisch
 * geht. Schüttelt jemand anderes, wackelt sein Becher. Beim Lüften siehe liftUp und liftCaps.
 */
function kino(_prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const s = SC.show;
  if (s) {
    if (LIFT.at !== s.L) Object.assign(LIFT, { at: s.L, step: 0 });
    if (LIFT.step >= s.step) return undefined;
    LIFT.step = s.step;
    return s.step === 1 ? liftUp(v) : liftCaps();
  }
  const e = fresh.filter((x) => x.k === 'scthrow' || x.k === 'scshake').at(-1);
  if (!e?.p || v.phase !== 'play' || !v.sc) return undefined;
  if (e.k === 'scshake') {
    if (e.p === App.me || !v.sc.shk) return undefined;
    return { dauerMs: 1000, schritte: [{ art: 'schuetteln', beiMs: 0, dauerMs: 1000, zone: 'schale', platz: e.p }] };
  }
  if (e.k !== 'scthrow') return undefined;
  const los = ALL.filter((i) => !e.h?.includes(i));
  const teile = los.map((i) => dieId(e.p!, i));
  if (e.u)
    return cupAt(v, e.p)
      ? { dauerMs: 700, schritte: [{ art: 'becher', beiMs: 0, dauerMs: 700, platz: e.p, teile, hoch: false }] }
      : undefined;
  // Ganzer Zug in einem Schub (Uhr abgelaufen, jemand ist weg): Der Wurf liegt schon vor dem Platz, nichts fliegt
  if (turnId(v) !== e.p || v.sc.roll !== e.r) return undefined;
  const { a, v: schwung } = e.fl ?? TAP_FLING;
  const dauerMs = flyMs(e as Throw);
  const augen = los.map((i) => e.d?.[i] ?? 0);
  return {
    dauerMs,
    schritte: [{ art: 'wuerfeln', beiMs: 0, dauerMs, zone: 'schale', platz: e.p, augen, teile, a, v: schwung }],
  };
}

export const schocken: TischGame = {
  build,
  kino,
  // Ein Würfel wechselt sofort die Seite, der Gastgeber bekommt den Zug hinterher
  commit: (v, a) => void (a.type === 'schold' && scDie(v, a.i)),
  away: () => false,
};
