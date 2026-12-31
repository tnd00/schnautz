/*
 * W78: Pasch als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md). Gebaut aus der View
 * und denselben Regeln wie der Web-Tisch (paWhy, tileOf, paPicks, callMode, isHeld), nie aus dem DOM. Lädt nach,
 * eingetragen in LOAD (./index.ts). Zu verbergen gibt es bei Pasch nichts, jeder Block liegt offen, aber nichts nennt
 * einen Wurf, bevor er liegt: Solange `PA.land` gilt, zeigt der Block den Stand davor und die Summe fehlt, beim Stechen
 * am Partieende kommen die Zeilen nacheinander (STICH). Was nur dieses Gerät betrifft (Block offen, Ansage-Modus, gerade
 * angetippte Würfel), steht wie am Web-Tisch in `PA`.
 */
import { paRollsOf } from '../../game/clock';
import { PA_BONUS, PA_BONUS_AT, PA_LOWER, PA_UPPER } from '../../game/constants';
import { paDropsFor, type PaDragKey } from '../../game/drop/pasch';
import type { LogEntry, PaField, Player, View } from '../../game/types';
import { PA_FIELD_NAME } from '../../content/texts/common';
import { dragLabel } from '../../content/texts/drag';
import { PA_UI } from '../../content/texts/pasch-say';
import { PA_STATUS, paCalled } from '../../content/texts/status-pasch';
import { TISCH } from '../../content/texts/tisch';
import { TISCH_PA } from '../../content/texts/tisch-pa';
import { App } from '../../ui/app';
import { cardName } from '../../ui/cards';
import { PA_STICH_MS } from '../../ui/ceremony-plan';
import { nameOf, turnId } from '../../ui/helpers';
import { spotsFor, TAP_FLING, TRAY_H, TRAY_W } from '../../ui/pasch/dice3d';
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
  paRules,
  paSaved,
  paSpent,
  paStich,
  stichTimes,
} from '../../ui/pasch/logic';
import type { CueEvent, Msg } from '../../ui/feedback';
import { paSheet } from '../../ui/pasch/sheet';
import { paStatus } from '../../ui/pasch/status';
import {
  callMode,
  cupWhy,
  isHeld,
  lastEntry,
  meNote,
  openRows,
  PA,
  paSpecBase,
  paWhy,
  ptsText,
  rollerOf,
  rollSeed,
  tileOf,
} from '../../ui/pasch/table';
import { appFlight, fallsAt, flugMs, rollAct, rollMs, shakeLock, throwDice } from '../../ui/pasch/throw';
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

type Wurf = Extract<LogEntry, { k: 'paroll' }>;
const letzter = (v: View): Wurf | undefined => v.log.filter((e): e is Wurf => e.k === 'paroll').at(-1);
/** Wessen Würfel gerade fliegen */
const fliegt = (v: View): string | undefined => (PA.land ? letzter(v)?.p : undefined);

/** Beim Anwürfeln und Stechen nennt der Status die Summen dieser Runde, der fliegende Wurf fehlt noch */
function status(v: View): ReturnType<typeof paStatus> {
  const S = v.pa?.s;
  const pid = fliegt(v);
  if (!S || !pid) {
    const st = paStatus(v);
    const weg = bonus(v);
    // Ist die Person weg, steht nur das da
    if ('off' in st) return st;
    // Zum Zug von anderen steht mein Weg allein, ihre Würfe zeigen die Punkte unter den Würfeln. Die zeichnet die App nur
    // bis sechs, mit gesparten Würfen sind es mehr und der Satz dazu bleibt allein stehen
    if (weg && turnId(v) !== App.me && v.pa?.roll) return wuerfe(v).max > 6 ? st : { ...st, sub: weg };
    // „Runde 4 von 13“ steht ohne Punkt
    return weg ? { ...st, sub: `${st.sub}${/[.!?]$/.test(st.sub) ? '' : '.'} ${weg}` } : st;
  }
  const d = Object.fromEntries(Object.entries(S.d).filter(([id]) => id !== pid));
  return paStatus({ ...v, pa: { ...v.pa!, s: { ...S, d } } });
}
const spec: NewTable = { ...paSpecBase, status, sheet: paSheet };

/** Für den Block ist ein Wurf, der noch fliegt, nicht gefallen */
const imBlock = (v: View): View => (PA.land && v.pa ? { ...v, pa: { ...v.pa, roll: 0 } } : v);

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
    const call = callMode(v);
    const type = call ? 'pacall' : 'pascore';
    const r = paWhy(imBlock(v), call ? { type: 'pacall', f } : { type: 'pascore', f });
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

/**
 * Wurf und Zahl der Würfe dieses Zugs, für Schale und Becher. Die Tischsprache kennt höchstens 10. Mit gesparten Würfen
 * können es mehr sein, dann wechseln sich 9 und 10 ab: Der Vorleser der App erkennt einen neuen Wurf an der neuen Zahl.
 */
function wuerfe(v: View): { nr: number; max: number } {
  const n = v.pa?.roll ?? 0;
  return { nr: n > 10 ? 10 - (n % 2) : n, max: Math.min(10, paRollsOf(v, turnId(v))) };
}

/** Fünf Würfel in der Schale. Gehaltene liegen in der Bank, die übrigen, wo der Wurf sie hingelegt hat */
function tray(v: View, b: Built): J {
  const P = v.pa!;
  const S = v.phase === 'play' ? P.s : undefined;
  // Vor dem ersten Wurf sind die Würfel im Becher, im Stechen, bis in dieser Runde jemand geworfen hat
  const out = S ? Object.keys(S.d).length > 0 : P.roll > 0;
  // Im Becher lässt sich nichts antippen, dort wirft der Knopf
  const mine = out && !!P.P[App.me];
  const spots = spotsFor(rollSeed(v));
  const leer = v.phase === 'play' && !S && paSpent(v, turnId(v)) && !PA.land;
  const teile = P.dice.map((n, i): J => {
    const id = `mid:pa${i}`;
    const augen = out ? n : 0;
    // Nach dem letzten Wurf räumen sich alle in die Bank, sobald er liegt (paCenter)
    const held = out && !S && (leer || isHeld(v, i));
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
      sag: PA_UI.die(augen, held && !leer),
      ...(held ? { gehalten: true } : {}),
      ...(out && !held ? { lage: { x: spots[i].x / TRAY_W + 0.5, y: spots[i].y / TRAY_H + 0.5, r: spots[i].r } } : {}),
      ...(mine ? { tap: { ok: !r, ...(r ? { grund: why(v, r) } : {}) } } : {}),
      ...(ziele.length ? { ziehen: { ziele } } : {}),
    };
  });
  const kann = !!P.P[App.me] && !cupWhy(v);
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
    wurf: S ? { nr: 0, max: 1 } : wuerfe(v),
    ...(wirft && v.players.some((p) => p.id === wirft) ? { wirft } : {}),
    ...(kann ? { gesten: shakeLock(v) ? ['wurf'] : ['schuetteln', 'wurf'] } : {}),
    ...(P.shk ? { geschuettelt: true } : {}),
    bank: 'hold',
    flaeche: 'table',
  };
}

/** Wurf einer Person. Ohne `d` ist er noch offen, mit `zu` fliegt er gerade in seine Zeile und die Summe fehlt noch */
type Zeile = { pid: string; d?: number[]; zu?: boolean };
const summe = (z: Zeile): string => (z.d && !z.zu ? String(diceSum(z.d)) : PA_UI.pending);
const summen = (v: View, rows: readonly Zeile[]): string =>
  rows.map((z) => `${nameOf(v, z.pid)} ${summe(z)}`).join(', ');

/** Würfe je Person beim Anwürfeln oder Stechen, `marke` je Zeile */
function throws(v: View, sag: string, rows: readonly Zeile[], marke: (pid: string, k: number) => string | false): J {
  return {
    id: 'middle',
    art: 'auslage',
    sag,
    felder: rows.map((z, k) => {
      const { pid, d } = z;
      // Mehrere Stechrunden: dieselbe Person steht mehrmals da
      const fid = `middle:${k}`;
      const text = summe(z);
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

/** Stechen am Partieende: seit wann es läuft, ob alle Zeilen dastehen und ob der letzte Wurf schon geflogen ist */
const STICH = { key: '', at: 0, alle: false, flog: false };

/**
 * Zeilen des Stechens. Bis zur Enthüllung kommen die der letzten Runde nacheinander, zu den Zeiten des Web-Tischs
 * (stichShow in src/ui/pasch/fx.ts). Der Wurf, der entscheidet, ist der letzte und fliegt erst dann. Neu gebaut wird
 * ohnehin alle 100 ms, solange `sperre` gilt (./index.ts).
 */
function stechen(v: View, stich: ReturnType<typeof paStich>): Zeile[] {
  const rows = stich.flatMap((e) => Object.entries(e.d).map(([pid, d]): Zeile => ({ pid, d })));
  if (!App.zerHide) return rows;
  const key = `${App.code}|${v.games}`;
  if (STICH.key !== key) Object.assign(STICH, { key, at: Date.now(), alle: false, flog: false });
  const n = Object.keys(stich.at(-1)!.d).length;
  const ab = stichTimes(n, PA_STICH_MS);
  const ms = Date.now() - STICH.at;
  STICH.alle = ms >= ab[n - 1];
  const e = letzter(v);
  const liegt = ms >= ab[n - 1] + (e ? appFlight(e) : 0);
  return rows.map((z, k) => {
    const i = k - (rows.length - n);
    if (i < 0) return z;
    return ms < ab[i] ? { pid: z.pid } : { ...z, zu: i === n - 1 && !liegt };
  });
}

function middle(v: View, b: Built): J {
  const P = v.pa!;
  const m = spec.center(v);
  const titel = plain(m?.cap ?? '');
  const stich = v.phase === 'over' ? paStich(v.log) : [];
  if (stich.length) {
    const rows = stechen(v, stich);
    // Die Krone gehört an den Wurf, der entschieden hat, nicht an frühere Runden, und wartet auf die Enthüllung
    const last = rows.length - Object.keys(stich.at(-1)!.d).length;
    const win = App.zerHide ? null : v.winner;
    return {
      titel,
      sag: `${titel}: ${summen(v, rows)}`,
      zonen: [throws(v, PA_UI.stich, rows, (pid, k) => k >= last && pid === win && 'krone')],
    };
  }
  const S = v.phase === 'play' ? P.s : undefined;
  const begun = openRows(v);
  const luft = fliegt(v);
  // Im Stechen liegt der fliegende Wurf in der Schale, nach dem letzten Anwurf fliegt er gleich in seine Zeile
  const rows: Zeile[] = S
    ? S.ids.map((pid) => ({ pid, d: pid === luft ? undefined : S.d[pid] }))
    : (begun?.rows.map(([pid, d]) => ({ pid, d, zu: pid === luft })) ?? []);
  // Solange einer fliegt, nennt auch der Satz für den Vorleser seine Summe nicht
  const sag = luft && rows.length ? `${titel}${/[?]$/.test(titel) ? '' : '.'} ${summen(v, rows)}` : (m?.label ?? '');
  const kopf = { titel, sag };
  const zonen = [tray(v, b)];
  // Der Becher steht bei der Person, die gerade wirft oder nach dem Anwürfeln beginnt. Weiter wandert er wie am
  // Web-Tisch erst, wenn der Wurf liegt (passCup in src/ui/pasch/fx.ts)
  const becher = luft ?? (S ? turnId(v) : begun?.first);
  if (S || begun)
    zonen.push(throws(v, S && S.k !== 'open' ? PA_UI.stich : PA_UI.open, rows, (pid) => pid === becher && 'becher'));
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
  // Solange die Würfel fliegen, steht der Block da wie vor dem Wurf
  const w = imBlock(v);
  const picks = me && play && turnId(v) === p.id && !PA.land && !call ? paPicks(v, p.id).map((x) => x.f) : [];
  const field = (f: PaField): J => {
    const n = card[f];
    const x = f === 'pasch' ? P.x[p.id] : 0;
    const base = { name: PA_FIELD_NAME[f], max: paMax(f, paRules(v)), ...(x ? { extra: `+${x}` } : {}) };
    const zu = n === undefined ? {} : { zahl: n, zustand: n ? 'eingetragen' : 'gestrichen' };
    const called = play && !call && turnId(v) === p.id && P.c === f;
    if (!me) {
      return { id: `block:${p.id}:${f}`, ...base, zustand: 'frei', ...zu, ...(called ? { angesagt: true } : {}) };
    }
    const id = `zone:pa-${f}`;
    const t = tileOf(w, f, call);
    if (play) b.hits.set(id, tapField(f));
    return {
      id,
      ...base,
      zustand: t.st === 'can' ? 'kann' : t.st === 'lock' ? 'gesperrt' : 'frei',
      ...zu,
      ...(t.st === 'can' ? { moeglich: t.pts } : {}),
      ...(called ? { angesagt: true } : {}),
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
  // W129: Was angesagt ist, steht im Etikett, am eigenen Platz im Hinweis
  if (c && m?.tag?.kind === 'turn') m.tag = { ...m.tag, text: PA_UI.seatCall(PA_FIELD_NAME[c]) };
  const last = lastEntry(v, p.id);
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
    const { nr, max } = wuerfe(v);
    const becher = k.act === 'paroll';
    return {
      ...(klein ? { text: own(k.label.replace(klein, '')), unter: own(klein) } : {}),
      ...(k.act === 'pablock' ? { an: PA.open } : {}),
      ...(becher ? { symbol: 'becher' } : {}),
      // Wer nicht dran ist, sieht statt des Wurfstands, wer gerade würfelt
      ...(becher && turnId(v) === App.me && !v.pa?.s ? { zaehler: { zahl: nr, max } } : {}),
    };
  };
}

/** W128: Was gerade besonders ist: Anwurf, Stechen, Ansage und gesparte Würfe. Im offenen Block steht es schon */
function lead(v: View): string {
  const P = v.pa;
  const mine = turnId(v) === App.me;
  if (v.phase !== 'play' || !P?.P[App.me]) return '';
  if (P.s) return !mine ? '' : P.s.k === 'open' ? PA_STATUS.openMe : PA_STATUS.stichMe;
  if (PA.open) return '';
  if (paCalling(v, App.me)) return PA_STATUS.callSub;
  if (mine && P.c) return paCalled(PA_FIELD_NAME[P.c]);
  return paSaved(v, App.me) && !(mine && P.roll > 0) ? meNote(v) : '';
}

/** Weg zum Bonus, solange er nicht im offenen Block steht und ich nicht gerade würfle. Gehört in den Status (W128) */
function bonus(v: View): string {
  const P = v.pa;
  if (v.phase !== 'play' || !P?.P[App.me] || P.s || PA.open || paSaved(v, App.me)) return '';
  // Nennt die Zeile zum Zug eines anderen schon ein Feld, ist kein Platz mehr
  if (turnId(v) !== App.me && (P.c || v.rules.pa?.order)) return '';
  return turnId(v) === App.me && P.roll > 0 ? '' : meNote(v);
}

function build(v: View): Built {
  const b = newBuilt();
  if (!v.pa) throw new Error('Pasch ohne Stand');
  if (v.phase !== 'over') STICH.key = '';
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
        kurz: (r) => TISCH.points(r.val ?? ''),
      }),
    },
  );
  return b;
}

/**
 * Der neueste Wurf fliegt aus dem Becher der Person in die Schale, mit Richtung und Schwung wie im Web. `augen` sind nur
 * die geworfenen Würfel, `teile` ihre Kennungen in derselben Reihenfolge, gehaltene bleiben liegen. Schüttelt jemand
 * anderes, wackelt sein Becher. Der letzte Stechwurf fliegt erst, wenn seine Zeile dran ist (stechen).
 */
function kino(_prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const dran = v.phase === 'over' && !!App.zerHide && STICH.alle && !STICH.flog;
  if (dran) STICH.flog = true;
  else if (v.phase === 'over') return undefined;
  const e = dran ? letzter(v) : fresh.filter((x) => x.k === 'paroll' || x.k === 'pashake').at(-1);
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
  const dauerMs = rollMs(e);
  // Nach dem letzten Anwurf oder Stechwurf ist die Schale schon leer, die Würfe stehen in der Reihe je Person, beim
  // Stechen mit allen Runden untereinander (middle)
  const zeilen =
    v.phase === 'over' ? paStich(v.log).flatMap((x) => Object.keys(x.d)) : openRows(v)?.rows.map(([pid]) => pid);
  const k = zeilen?.lastIndexOf(e.p) ?? -1;
  const [zone, vor] = k < 0 ? ['schale', 'mid:pa'] : ['middle', `middle:${k}:`];
  const teile = los.map((i) => `${vor}${i}`);
  // Q4: `vomTisch` fliegt bis `flugMs` über den Rand, fällt und fliegt dann neu, bis der Schritt endet
  const weg = k < 0 ? fallsAt(v, e) : null;
  const fall = weg === null ? {} : { vomTisch: `${vor}${weg}`, flugMs: flugMs(e) };
  return {
    dauerMs,
    schritte: [{ art: 'wuerfeln', beiMs: 0, dauerMs, zone, platz: e.p, augen, teile, a, v: schwung, ...fall }],
  };
}

/**
 * Pasch: Konfetti wie am Web-Tisch (rollSay in src/ui/pasch/say.ts), mit der Meldung und so lange wie sie. Mit „Wenigste
 * Punkte gewinnen“ gibt es nichts zu feiern
 */
const KONFETTI_MS = 1800;
const moment = (c: CueEvent, m: Msg): Kino | undefined => {
  const v = App.view;
  if (c.level !== 'big' || m.sfx !== 'jpasch' || v?.phase !== 'play' || paRules(v).low) return undefined;
  return {
    dauerMs: KONFETTI_MS,
    schritte: [{ art: 'effekt', beiMs: 0, dauerMs: KONFETTI_MS, vorlage: 'konfetti', ort: 'schale' }],
  };
};

export const pasch: TischGame = {
  build,
  kino,
  moment,
  // Ein Würfel wechselt sofort die Seite, der Gastgeber bekommt den Zug hinterher
  commit: (v, a) => void (a.type === 'pahold' && paDie(v, a.i)),
  away: () => false,
};
