/*
 * W78: Pasch als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md). Gebaut aus der View
 * und denselben Regeln wie der Web-Tisch (paWhy, tileOf, paPicks, callMode, isHeld), nie aus dem DOM. Lädt nach,
 * eingetragen in LOAD (./index.ts). Zu verbergen gibt es bei Pasch nichts, jeder Block liegt offen. Was nur dieses
 * Gerät betrifft (Block offen, Ansage-Modus, gerade angetippte Würfel), steht wie am Web-Tisch in `PA`.
 */
import { PA_BONUS, PA_BONUS_AT, PA_LOWER, PA_ROLLS, PA_UPPER } from '../../game/constants';
import { paDropsFor, type PaDragKey } from '../../game/drop/pasch';
import type { LogEntry, PaField, Player, View } from '../../game/types';
import { PA_FIELD_NAME } from '../../content/texts/common';
import { dragLabel } from '../../content/texts/drag';
import { PA_UI } from '../../content/texts/pasch-say';
import { PA_STATUS } from '../../content/texts/status-pasch';
import { TISCH_PA } from '../../content/texts/tisch-pa';
import { App } from '../../ui/app';
import { cardName } from '../../ui/cards';
import { nameOf, turnId } from '../../ui/helpers';
import { flightMs, spotsFor, TAP_FLING, TRAY_H, TRAY_W } from '../../ui/pasch/dice3d';
import { paBlock, paCall, paCallBack, paDie, paEnter } from '../../ui/pasch/input';
import {
  diceSum,
  paBonusState,
  paCalling,
  paDone,
  paFields,
  paMax,
  paPicks,
  paPoints,
  paStich,
} from '../../ui/pasch/logic';
import { paSheet } from '../../ui/pasch/sheet';
import { paStatus } from '../../ui/pasch/status';
import {
  callMode,
  isHeld,
  lastEntry,
  openRows,
  PA,
  paSpecBase,
  paWhy,
  ptsText,
  rollerOf,
  rollSeed,
  tileOf,
} from '../../ui/pasch/table';
import { rollAct, throwDice } from '../../ui/pasch/throw';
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

const spec: NewTable = { ...paSpecBase, status: paStatus, sheet: paSheet };

const throwIt =
  (fl: (a: number, v: number) => { a: number; v: number }): Geste =>
  (v, t, a, schwung) => {
    const r = paWhy(v, rollAct(v));
    if (r) return t.fail(v, r);
    t.mine('paroll');
    throwDice(v, fl(a, schwung));
  };

const tapDie =
  (i: number): Hit =>
  (v, t) => {
    const r = paWhy(v, { type: 'pahold', i });
    if (r) return t.fail(v, r);
    t.mine('pahold');
    paDie(v, i);
  };

/** Feld im eigenen Block: trägt ein, im Ansage-Modus sagt es an */
const tapField =
  (f: PaField): Hit =>
  (v, t) => {
    const type = callMode(v) ? 'pacall' : 'pascore';
    const r = paWhy(v, { type, f });
    if (r) return t.fail(v, r);
    t.mine(type);
    (type === 'pacall' ? paCall : paEnter)(v, f);
  };

/** Knöpfe. Ohne Knopfschutz: Die Kennung trifft genau den Knopf der letzten Szene */
const press =
  (act: string): Hit =>
  (v, t) => {
    if (act === 'paroll') throwIt(() => TAP_FLING)(v, t, 0, 0);
    else if (act === 'pablock') paBlock(v);
    else paCallBack();
  };

/** Fünf Würfel in der Schale. Gehaltene liegen in der Bank, die übrigen, wo der Wurf sie hingelegt hat */
function tray(v: View, b: Built): J {
  const P = v.pa!;
  const S = v.phase === 'play' ? P.s : undefined;
  // Vor dem ersten Wurf sind die Würfel im Becher, im Stechen, bis in dieser Runde jemand geworfen hat
  const out = S ? Object.keys(S.d).length > 0 : P.roll > 0;
  // Im Becher lässt sich nichts antippen, dort wirft der Knopf
  const mine = out && !!P.P[App.me];
  const spots = spotsFor(rollSeed(v));
  const teile = P.dice.map((n, i): J => {
    const id = `mid:pa${i}`;
    const augen = out ? n : 0;
    const held = out && !S && isHeld(v, i);
    const r = paWhy(v, { type: 'pahold', i });
    if (mine) b.hits.set(id, tapDie(i));
    const key: PaDragKey = { g: 'pasch', from: held ? 'bank' : 'tray', i };
    const ziele = paDropsFor(v, App.me, key).map((dst): J => {
      b.drops.set(dropKey(id, dst.z), { key, dst });
      const text = dragLabel({ k: held ? 'pa.free' : 'pa.hold' }, { card: cardName, name: (p) => nameOf(v, p) });
      return { id: dst.z, text };
    });
    return {
      id,
      art: 'wuerfel',
      augen,
      sag: PA_UI.die(augen, held),
      ...(held ? { gehalten: true } : {}),
      ...(out && !held ? { lage: { x: spots[i].x / TRAY_W + 0.5, y: spots[i].y / TRAY_H + 0.5, r: spots[i].r } } : {}),
      ...(mine ? { tap: { ok: !r, ...(r ? { grund: why(v, r) } : {}) } } : {}),
      ...(ziele.length ? { ziehen: { ziele } } : {}),
    };
  });
  const kann = !!P.P[App.me] && !paWhy(v, rollAct(v));
  if (kann)
    b.gesten.set(
      'schale',
      throwIt((a, schwung) => ({ a, v: schwung })),
    );
  const wirft = rollerOf(v);
  return {
    id: 'schale',
    art: 'schale',
    sag: out ? TISCH_PA.dice(P.dice) : PA_UI.die(0, false),
    teile,
    wurf: S ? { nr: 0, max: 1 } : { nr: P.roll, max: PA_ROLLS },
    ...(wirft && v.players.some((p) => p.id === wirft) ? { wirft } : {}),
    ...(kann ? { gesten: ['schuetteln', 'wurf'] } : {}),
    ...(P.shk ? { geschuettelt: true } : {}),
    bank: 'hold',
    flaeche: 'table',
  };
}

/** Würfe je Person beim Anwürfeln oder Stechen, `marke` je Zeile. Ohne Wurf steht da, dass er noch offen ist */
function throws(
  v: View,
  sag: string,
  rows: readonly (readonly [string, number[] | undefined])[],
  marke: (pid: string, k: number) => string | false,
): J {
  return {
    id: 'middle',
    art: 'auslage',
    sag,
    felder: rows.map(([pid, d], k) => {
      // Mehrere Stechrunden: dieselbe Person steht mehrmals da
      const fid = `middle:${k}`;
      const text = d ? String(diceSum(d)) : PA_UI.pending;
      return {
        id: fid,
        ...(v.players.some((p) => p.id === pid) ? { platz: pid } : {}),
        teile: (d ?? []).map((n, i) => ({ id: `${fid}:${i}`, art: 'wuerfel', augen: n, sag: PA_UI.die(n, false) })),
        text,
        ...(marke(pid, k) ? { marke: marke(pid, k) } : {}),
        sag: `${nameOf(v, pid)} ${text}`,
      };
    }),
  };
}

function middle(v: View, b: Built): J {
  const P = v.pa!;
  const m = spec.center(v);
  const kopf = { titel: plain(m?.cap ?? ''), sag: m?.label ?? '' };
  const stich = v.phase === 'over' ? paStich(v.log) : [];
  if (stich.length) {
    const rows = stich.flatMap((e) => Object.entries(e.d));
    // Die Krone gehört an den Wurf, der entschieden hat, nicht an frühere Runden, und wartet auf die Enthüllung
    const last = rows.length - Object.keys(stich.at(-1)!.d).length;
    const win = App.zerHide ? null : v.winner;
    return { ...kopf, zonen: [throws(v, PA_UI.stich, rows, (pid, k) => k >= last && pid === win && 'krone')] };
  }
  const S = v.phase === 'play' ? P.s : undefined;
  const begun = openRows(v);
  const zonen = [tray(v, b)];
  // Der Becher steht bei der Person, die gerade wirft oder nach dem Anwürfeln beginnt
  if (S)
    zonen.push(
      throws(
        v,
        S.k === 'open' ? PA_UI.open : PA_UI.stich,
        S.ids.map((id) => [id, S.d[id]] as const),
        (pid) => pid === turnId(v) && 'becher',
      ),
    );
  else if (begun) zonen.push(throws(v, PA_UI.open, begun.rows, (pid) => pid === begun.first && 'becher'));
  return { ...kopf, zonen };
}

/** Block einer Person. Meiner lässt sich antippen, fremde zeigt die App auf Wunsch */
function block(v: View, p: Player, b: Built): J {
  const me = p.id === App.me;
  const P = v.pa!;
  const card = P.P[p.id];
  const play = v.phase === 'play';
  const call = me && callMode(v);
  const { up, got } = paBonusState(v, p.id);
  // Solange die Würfel fliegen, stehen die Punkte noch nicht da
  const picks = me && play && turnId(v) === p.id && !PA.land && !call ? paPicks(v, p.id).map((x) => x.f) : [];
  const field = (f: PaField): J => {
    const n = card[f];
    const x = f === 'pasch' ? P.x[p.id] : 0;
    const base = { name: PA_FIELD_NAME[f], max: paMax(f), ...(x ? { extra: `+${x}` } : {}) };
    const zu = n === undefined ? {} : { zahl: n, zustand: n ? 'eingetragen' : 'gestrichen' };
    if (!me) {
      const called = play && turnId(v) === p.id && P.c === f;
      return { id: `block:${p.id}:${f}`, ...base, zustand: 'frei', ...zu, ...(called ? { angesagt: true } : {}) };
    }
    const id = `zone:pa-${f}`;
    const t = tileOf(v, f, call);
    if (play) b.hits.set(id, tapField(f));
    return {
      id,
      ...base,
      zustand: t.st === 'can' ? 'kann' : t.st === 'lock' ? 'gesperrt' : 'frei',
      ...zu,
      ...(t.st === 'can' && !PA.land ? { moeglich: t.pts } : {}),
      ...(t.called ? { angesagt: true } : {}),
      ...(picks.includes(f) ? { vorschlag: true } : {}),
      ...(play
        ? {
            tap: t.why
              ? { ok: false, grund: why(v, t.why) }
              : { ok: true, ...(t.st === 'can' ? { leuchten: true } : {}) },
          }
        : {}),
    };
  };
  const part = (fs: readonly PaField[]): J[] =>
    paFields(v)
      .filter((f) => fs.includes(f))
      .map(field);
  const pts = paPoints(v, p.id);
  return {
    id: `block:${p.id}`,
    art: 'block',
    sag: me ? (call ? PA_UI.myBlockCall : PA_UI.myBlock) : PA_UI.blockOf(p.name),
    platz: p.id,
    ...(call ? { titel: own(PA_UI.callMode) } : {}),
    offen: me && PA.open && play,
    ...(me ? {} : { sichtbar: 'aufWunsch' }),
    gruppen: [
      {
        titel: PA_UI.upper,
        felder: part(PA_UPPER),
        summe: { text: TISCH_PA.bonus(up, PA_BONUS_AT), zahl: got ? PA_BONUS : 0, ziel: PA_BONUS_AT, erreicht: got },
      },
      { titel: PA_UI.lower, felder: part(PA_LOWER) },
    ],
    summe: { text: ptsText(pts), zahl: pts },
  };
}

function seat(v: View, p: Player, b: Built): J {
  const me = p.id === App.me;
  const has = !!v.pa?.P[p.id];
  const m = spec.seat(v, p);
  // Am eigenen Platz sagt der Rahmen, dass ich dran bin
  if (m && me && m.tag?.kind === 'turn') m.tag = null;
  const mein = me ? spec.me(v) : null;
  const pts = paPoints(v, p.id);
  const { done, all } = paDone(v, p.id);
  const c = v.phase === 'play' && turnId(v) === p.id ? v.pa?.c : undefined;
  const last = c ? PA_UI.seatCall(PA_FIELD_NAME[c]) : lastEntry(v, p.id);
  return seatOf(v, p, m, {
    zonen: has ? [block(v, p, b)] : [],
    wert: has && { art: 'punkte', zahl: pts, text: ptsText(pts) },
    st: has ? [] : ['zuschauer'],
    kurz: has && `${done}/${all}${last ? ` · ${last}` : ''}`,
    hinweis: !has && (me ? PA_UI.out : PA_UI.notIn),
    sag: mein ? ('out' in mein ? mein.out : mein.say) : (m?.say ?? ''),
  });
}

/** Block und Becher tragen eine kleine zweite Zeile, dazu Zähler und Zeichen am Becher */
function extra(v: View): (k: BarButton) => J {
  return (k) => {
    const [klein] = /<small.*?<\/small>/s.exec(k.label) ?? [''];
    const roll = v.pa?.roll ?? 0;
    const becher = k.act === 'paroll';
    return {
      text: own(k.label.replace(klein, '')),
      ...(klein ? { unter: own(klein) } : {}),
      ...(k.aria ? { sag: own(k.aria) } : {}),
      ...(k.act === 'pablock' ? { an: PA.open } : {}),
      ...(becher ? { symbol: 'becher' } : {}),
      // Wer nicht dran ist, sieht statt des Wurfstands, wer gerade würfelt
      ...(becher && turnId(v) === App.me && !v.pa?.s ? { zaehler: { zahl: roll, max: PA_ROLLS } } : {}),
    };
  };
}

/** Was unter dem zugeklappten Block steht: der Weg zum Bonus oder dass man erst ansagen muss */
function lead(v: View): string {
  if (v.phase !== 'play' || !v.pa?.P[App.me] || PA.open) return '';
  if (paCalling(v, App.me)) return PA_STATUS.callSub;
  if (turnId(v) === App.me && !v.pa.s && v.pa.roll > 0) return '';
  const { up, got } = paBonusState(v, App.me);
  return got ? PA_UI.bonusDone(PA_BONUS) : PA_UI.bonusWay(up, PA_BONUS_AT);
}

function build(v: View): Built {
  const b = newBuilt();
  if (!v.pa) throw new Error('Pasch ohne Stand');
  const m = spec.me(v);
  const btns: BarButton[] = [...((m && !('out' in m) && m.bar?.btns) || [])];
  // Am Web-Tisch steht der Rückweg im offenen Block, hier in der Leiste
  if (callMode(v)) btns.push({ act: 'pacallmode', intent: 'alt', cls: '', label: PA_UI.callBack, ok: true });
  const s = paSheet(v);
  const text = lead(v);
  b.szene = sceneOf(
    v,
    spec,
    seatsOf(v).map((p) => seat(v, p, b)),
    {
      mitte: middle(v, b),
      leiste: barOf(v, b, btns, press, { quick: paStatus(v).quick, more: extra(v) }),
      hinweis: text ? { text } : undefined,
      ergebnis: sheetOf(v, b, s, {
        kopf: s?.key ? 'krone' : 'handschlag',
        zeile: (r) => (r.id === s?.key ? 'krone' : undefined),
      }),
    },
  );
  return b;
}

/**
 * Der neueste Wurf fliegt aus dem Becher der Person in die Schale, mit Richtung und Schwung wie im Web. `augen` sind nur
 * die geworfenen Würfel, `teile` ihre Kennungen in derselben Reihenfolge, gehaltene bleiben liegen. Schüttelt jemand
 * anderes, wackelt sein Becher.
 */
function kino(_prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const e = fresh.filter((x) => x.k === 'paroll' || x.k === 'pashake').at(-1);
  if (!e?.p || !v.pa) return undefined;
  if (e.k === 'pashake') {
    if (e.p === App.me || !v.pa.shk) return undefined;
    return { dauerMs: 1000, schritte: [{ art: 'schuetteln', beiMs: 0, dauerMs: 1000, zone: 'schale', platz: e.p }] };
  }
  // Ganzer Zug in einem Schub (Uhr abgelaufen, jemand ist weg): Der Wurf ist schon eingetragen, nichts fliegt
  if (e.k !== 'paroll' || fresh.some((x) => x.k === 'pascore' && x.n > e.n)) return undefined;
  const { a, v: schwung } = e.fl ?? TAP_FLING;
  const kept = e.s || e.o ? [] : (e.h ?? []);
  const los = e.d.flatMap((_, i) => (kept.includes(i) ? [] : [i]));
  const augen = los.map((i) => e.d[i]);
  const dauerMs = flightMs(schwung, augen.length - 1);
  // Nach dem letzten Anwurf oder Stechwurf ist die Schale schon leer, die Würfe stehen in der Reihe je Person, beim
  // Stechen mit allen Runden untereinander (middle)
  const zeilen =
    v.phase === 'over' ? paStich(v.log).flatMap((x) => Object.keys(x.d)) : openRows(v)?.rows.map(([pid]) => pid);
  const k = zeilen?.lastIndexOf(e.p) ?? -1;
  const [zone, vor] = k < 0 ? ['schale', 'mid:pa'] : ['middle', `middle:${k}:`];
  const teile = los.map((i) => `${vor}${i}`);
  return { dauerMs, schritte: [{ art: 'wuerfeln', beiMs: 0, dauerMs, zone, platz: e.p, augen, teile, a, v: schwung }] };
}

export const pasch: TischGame = {
  build,
  kino,
  // Ein Würfel wechselt sofort die Seite, der Gastgeber bekommt den Zug hinterher
  commit: (v, a) => void (a.type === 'pahold' && paDie(v, a.i)),
  away: () => false,
};
