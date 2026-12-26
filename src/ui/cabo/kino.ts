/*
 * Cabo-Kino (2.10), nachgeladen beim ersten Cabo-Tisch (src/ui/cabo/input.ts) und eingehängt über `CBK` in
 * src/ui/render/cabo.ts:
 *
 * - Zählshow am Rundenende nach dem Fahrplan aus src/game/cabo-show.ts. Gastgeber und Gast rechnen dieselbe Dauer,
 *   die Oberfläche deckt nur auf, was `cbround` ohnehin offenlegt. Jede neue Ansicht zeichnet den Stand zur Uhrzeit,
 *   passt die Ansicht nicht mehr (neue Runde, andere Partie), endet die Show sofort. Antippen oder Esc überspringt.
 * - Spur nach Blindtausch: beide Plätze 5 s mit 🔀-Rahmen, einmal wackeln.
 * - Spionierte Karte groß in der Spielfläche, nur im eigenen Browser, beim schwarzen König beide angesehenen.
 * - Letzte Runde nach dem Ruf: schmale Kinobalken, „Letzte Chance“ mit Trommelwirbel vor dem allerletzten Zug.
 */
import '../../styles/cabo-kino.css';
import { CB_SHOW, cbShowPlan, type CbShowPlan } from '../../game/cabo-show';
import { cbValAt } from '../../game/cabo';
import { CB_PENALTY, CB_RESET_AT } from '../../game/constants';
import type { CaboResult, LogEntry, Player, Table, View } from '../../game/types';
import { CB_TABLE } from '../../content/texts/table-cb';
import { CB_KINO } from '../../content/texts/table-cb-kino';
import { ffwdInLog } from '../../net/pace';
import { say } from '../a11y/say';
import { App } from '../app';
import { cardHTML } from '../cards';
import { ZER } from '../ceremony';
import { $opt, esc, num } from '../dom';
import { emit, panelFor } from '../feedback';
import { nameOf, turnId } from '../helpers';
import { render } from '../render/index';
import { renderLog } from '../render/log';
import { CBK, cbShownPoints } from '../render/cabo';
import { audio, noise, sfx, tone } from '../sound';
import { prefs } from '../prefs';
import { valueHTML } from '../table/seat';
import type { MeModel, SeatModel } from '../table/types';

type Timer = ReturnType<typeof setTimeout>;

/** So lange steht die Spur nach einem Blindtausch */
export const TRAIL_MS = 5000;
/** In diesem Fenster nach ihrer Drehung bekommt eine Karte die Dreh-Klasse, danach zeichnet sie still */
const FLIP_WIN = 150;

const S = {
  key: '',
  t0: 0,
  plan: null as CbShowPlan | null,
  r: null as CaboResult | null,
  timers: [] as Timer[],
  /** Übersprungen: dann urteilt das Blatt selbst */
  skipped: false,
  /** Eigener Halt im Verlauf (ZER.logN), damit er das Ergebnis nicht vorwegnimmt */
  logN: 0,
  stamp: null as HTMLElement | null,
};

const keyOf = (v: View): string => `${v.games}.${v.round}`;
const ms = (): number => Date.now() - S.t0;

/** Läuft für diese Ansicht gerade die Show? */
function running(v: View | null | undefined): boolean {
  return !!v && !!S.plan && S.key === keyOf(v) && (v.phase === 'end' || v.phase === 'over') && ms() < S.plan.ms;
}

const seatOf = (id: string) => S.plan?.seats.find((s) => s.id === id);

/**
 * Ab wann die Punkte eines Platzes im Gesamtstand stehen. Bei Kamikaze erst mit der Pointe (die 50 der anderen
 * verrieten sie sonst), beim Rufer mit seinem Stempel, sonst kurz nach der vollen Summe.
 */
export function landAt(plan: CbShowPlan, r: CaboResult, id: string): number {
  const s = plan.seats.find((x) => x.id === id);
  if (!s) return 0;
  const late = !!r.kami || (r.caller === id && r.ok !== null);
  return late && plan.stampAt != null ? plan.stampAt + 300 : s.sumAt + 250;
}

/** Laufende Summe eines Platzes zur Zeit `t` der Show, null bevor seine erste Karte offen ist. `tb` gibt die Regeln (−1). */
export function sumAt(
  plan: CbShowPlan,
  r: CaboResult,
  id: string,
  t: number,
  tb: Pick<Table, 'rules'> = { rules: {} as Table['rules'] },
): number | null {
  const s = plan.seats.find((x) => x.id === id);
  const hand = r.hands[id] ?? [];
  if (!s || t < s.at) return null;
  if (!plan.together) return hand.reduce((a, c, k) => a + (t >= (s.cards[k] ?? 0) ? cbValAt(tb, c) : 0), 0);
  const t1 = s.at + CB_SHOW.flip;
  if (t < t1) return null;
  return Math.round(num(r.sums[id]) * Math.min(1, (t - t1) / CB_SHOW.count));
}

/** Wer gerade dran ist: der Platz, dessen Karten laufen, mit dem Stempel der Letzte. */
function activeId(): string | null {
  const p = S.plan;
  if (!p) return null;
  const t = ms();
  const s = p.seats.find((x) => t >= x.at && t < x.doneAt);
  if (s) return s.id;
  return p.stampAt != null && t >= p.stampAt ? (p.seats.at(-1)?.id ?? null) : null;
}

/** Punkte vor dieser Runde (wie cbShownPoints während der Krönung) */
function before(r: CaboResult, id: string): number {
  const base = r.resets.includes(id) ? CB_RESET_AT : num(r.totals[id]);
  return Math.max(0, base - num(r.scores[id]));
}

/** Etikett, Stand und Rahmen eines Platzes zur Zeit der Show */
function seatNow(v: View, p: Player): { tag: string | null; pts: number; jump: boolean; on: boolean } | null {
  const plan = S.plan;
  const r = S.r;
  if (!plan || !r || !running(v) || !seatOf(p.id)) return null;
  const t = ms();
  const land = landAt(plan, r, p.id);
  const landed = t >= land;
  const sum = sumAt(plan, r, p.id, t, v);
  return {
    tag: landed
      ? (r.scores[p.id] < 0 ? '' : '+') + CB_TABLE.val(num(r.scores[p.id]))
      : sum == null
        ? null
        : CB_TABLE.val(sum),
    pts: landed ? cbShownPoints(v, p) : before(r, p.id),
    jump: landed && t - land < 500,
    on: activeId() === p.id,
  };
}

function paint(): void {
  const v = App.view;
  // Andere Partie, neue Runde oder schon in der Lobby: die Show ist vorbei, nichts mehr neu zeichnen
  if (!v || v.game !== 'cabo' || S.key !== keyOf(v) || (v.phase !== 'end' && v.phase !== 'over')) return stop();
  App.anim = {};
  render();
}

function stop(): void {
  S.timers.forEach(clearTimeout);
  S.timers = [];
  S.stamp?.remove();
  S.stamp = null;
  if (S.logN && ZER.logN === S.logN) {
    ZER.logN = 0;
    if (App.view) renderLog(App.view);
  }
  S.logN = 0;
  document.removeEventListener('pointerdown', onTap, true);
  document.removeEventListener('keydown', onKey, true);
}

/** Ende der Show, regulär oder übersprungen: alles offen, Verlauf frei, einmal zeichnen. */
function finish(): void {
  const plan = S.plan;
  stop();
  if (plan && ms() < plan.ms) S.t0 = Date.now() - plan.ms;
  if (App.view?.game === 'cabo') {
    App.anim = {};
    render();
  }
}

/** Antippen am Tisch oder Esc überspringt. Am Partieende wartet das Blatt trotzdem auf die Krönung. */
function skip(): void {
  if (!running(App.view)) return;
  S.skipped = true;
  if (App.view?.phase === 'end') App.holdUntil = Date.now();
  finish();
}

function onTap(e: PointerEvent): void {
  if (e.target instanceof Element && e.target.closest('#table')) skip();
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') skip();
}

/** Ein Klang je Schritt, jeder etwas höher (höchstens eine Oktave), leise und mit der eingestellten Lautstärke. */
function ping(k: number): void {
  const ac = audio();
  if (!ac || App.muted) return;
  tone(ac, 440 * 2 ** (Math.min(k, 24) / 24), ac.currentTime + 0.01, 0.1, 'triangle', 0.06 * prefs().volume);
}

/** Trommelwirbel aus kurzem Rauschen, lauter werdend. Gibt eine Funktion zum Abbrechen zurück. */
export function drum(dur: number): () => void {
  const ac = audio();
  if (!ac || App.muted) return () => undefined;
  const out = ac.createGain();
  out.gain.value = prefs().volume;
  out.connect(ac.destination);
  const t0 = ac.currentTime + 0.01;
  const end = dur / 1000;
  for (let t = 0; t < end; t += 0.045) noise(ac, t0 + t, 0.04, 'bandpass', 900, 0.2 + (0.5 * t) / end, out, 1.5);
  return () => {
    out.gain.setTargetAtTime(0, ac.currentTime, 0.02);
    setTimeout(() => out.disconnect(), 300);
  };
}

/** Pointe: Stempel am Rufer oder Kamikaze als große Meldung. */
function pointe(r: CaboResult, kami: () => void): void {
  if (r.kami) {
    kami();
    return;
  }
  const c = r.caller;
  if (!c || r.ok === null) return;
  const text = r.ok ? CB_KINO.stampOk : CB_KINO.stampFail(CB_PENALTY);
  sfx(r.ok === (c === App.me) ? 'jround_w' : 'jround_l');
  say(`${nameOf(App.view as View, c)}: ${text}`);
  const box = panelFor(c)?.getBoundingClientRect();
  const fly = $opt('#fly');
  if (!box || !fly) return;
  const el = document.createElement('div');
  el.className = `cbstamp${r.ok ? ' ok' : ''}`;
  el.setAttribute('aria-hidden', 'true');
  el.textContent = text;
  el.style.left = '-999px';
  fly.append(el);
  const w = el.offsetWidth;
  el.style.left = `${Math.min(Math.max(box.left + box.width / 2, w / 2 + 12), innerWidth - w / 2 - 12)}px`;
  el.style.top = `${box.top + box.height / 2}px`;
  S.stamp = el;
}

/** Zählshow zu `cbround` starten. false, wenn es keine gibt (Vorspulen, kein Cabo-Ergebnis). */
function show(v: View, e: Extract<LogEntry, { k: 'cbround' }>, kami: () => void): boolean {
  const r = v.result?.reason === 'cabo' ? v.result : null;
  if (!r) return false;
  const plan = cbShowPlan(r, ffwdInLog(v.log));
  if (!plan.ms) return false;
  stop();
  Object.assign(S, { key: keyOf(v), t0: Date.now(), plan, r, skipped: false });
  App.holdUntil = Math.max(App.holdUntil, Date.now() + plan.ms + 250);
  if (!ZER.logN) ZER.logN = S.logN = e.n;
  emit({ level: 'small' }, { text: CB_KINO.show });
  const at = (t: number, fn: () => void) => S.timers.push(setTimeout(fn, t));
  let step = 0;
  plan.seats.forEach((s) => {
    if (plan.together) {
      const k = step++;
      at(s.at, () => ping(k));
      at(s.at, paint);
      for (let q = 0; q <= 3; q++) at(s.at + CB_SHOW.flip + (CB_SHOW.count * q) / 3, paint);
    } else
      s.cards.forEach((t) => {
        const k = step++;
        at(t, () => ping(k));
        at(t, paint);
      });
    at(landAt(plan, r, s.id), paint);
    at(s.doneAt, paint);
  });
  if (plan.stampAt != null) {
    at(plan.stampAt, () => pointe(r, kami));
    at(plan.stampAt, paint);
    at(landAt(plan, r, plan.seats.at(-1)?.id ?? ''), paint);
  }
  at(plan.ms + 30, finish);
  document.addEventListener('pointerdown', onTap, true);
  document.addEventListener('keydown', onKey, true);
  return true;
}

/* Spur nach Blindtausch: Besitzer und Platz, seit wann */
const TR = { key: '', at: new Map<string, number>() };

function trail(v: View, e: Extract<LogEntry, { k: 'cbblind' }>): void {
  if (TR.key !== keyOf(v)) TR.at.clear();
  TR.key = keyOf(v);
  const t = Date.now();
  TR.at.set(`${e.from ?? e.p ?? ''}:${e.id}`, t);
  TR.at.set(`${e.to}:${e.oid}`, t);
  setTimeout(() => App.view?.game === 'cabo' && paint(), TRAIL_MS + 30);
}

function trailCls(v: View, owner: string, id: number): string {
  if (TR.key !== keyOf(v)) return '';
  const t = TR.at.get(`${owner}:${id}`);
  const age = t ? Date.now() - t : Infinity;
  return age < TRAIL_MS ? `cbtrail${age < FLIP_WIN ? ' wob' : ''}` : '';
}

/**
 * Spionierte Karte groß in der Spielfläche, nur hier zu sehen und nur so lange wie die Einblendung. Beim schwarzen
 * König (Hausregel) stehen die eigene und die fremde nebeneinander, damit man vergleichen und entscheiden kann.
 */
function reveal(v: View): void {
  const its = App.cbShow.items;
  const mid = $opt('#center')?.getBoundingClientRect();
  const fly = $opt('#fly');
  if (!its.some((x) => x.owner !== App.me) || !mid || !fly || App.cbShow.until <= Date.now()) return;
  $opt('#fly .cbspy')?.remove();
  const el = document.createElement('div');
  el.className = `cbspy${its.length > 1 ? ' two' : ''}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = its
    .map((it) => {
      const i = v.cb?.P[it.owner]?.findIndex((s) => s.id === it.slot) ?? -1;
      const val = CB_TABLE.val(cbValAt(v, it.c));
      const txt = it.owner === App.me ? CB_KINO.ownBig(i, val) : CB_KINO.spyBig(nameOf(v, it.owner), i, val);
      return cardHTML(it.c) + `<span>${esc(txt)}</span>`;
    })
    .join('');
  el.style.left = `${mid.left + mid.width / 2}px`;
  el.style.top = `${mid.top + mid.height / 2}px`;
  fly.append(el);
  setTimeout(() => el.remove(), Math.max(0, App.cbShow.until - Date.now()));
}

/** Ortsgedächtnis (FLIP): übrige Plätze gleiten von ihrer alten an die neue Stelle */
function slide(pid: string, was: Map<string, DOMRect>, skip?: number): void {
  const box = pid === App.me ? $opt('#me .cbrow') : $opt(`.opp[data-pid="${CSS.escape(pid)}"] .cbrow`);
  App.view?.cb?.P[pid]?.forEach((s) => {
    const from = was.get(`${pid}:${s.id}`);
    const el =
      s.id === skip ? null : box?.querySelector<HTMLElement>(`.cbslot[data-sid="${CSS.escape(String(s.id))}"]`);
    if (!from || !el) return;
    const to = el.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (Math.abs(dx) + Math.abs(dy) > 2)
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: 320,
        delay: 120,
        easing: 'cubic-bezier(.2,.8,.2,1)',
        fill: 'backwards',
      });
  });
}

/* Letzte Runde: Balken und einmal „Letzte Chance“ je Person und Runde */
const LAST = { key: '', bars: null as HTMLElement | null };

function after(v: View): void {
  const C = v.cb;
  const on = !!C?.cabo && v.phase === 'play';
  if (on && !LAST.bars) {
    LAST.bars = document.createElement('div');
    LAST.bars.className = 'cbbars';
    LAST.bars.setAttribute('aria-hidden', 'true');
    document.body.append(LAST.bars);
  }
  LAST.bars?.classList.toggle('on', on);
  const last = on && C.left.length === 1 && turnId(v) === C.left[0] ? C.left[0] : '';
  const key = last && `${keyOf(v)}.${last}`;
  if (!key || key === LAST.key) return;
  LAST.key = key;
  // Bin ich es selbst, sagt es mein eigener Hinweis zum letzten Zug, hier nur der Wirbel
  if (last !== App.me) emit({ level: 'small' }, { text: CB_KINO.lastChance(nameOf(v, last)) });
  drum(900);
}

Object.assign(CBK, {
  slot(v: View, owner: string, id: number) {
    const cls = trailCls(v, owner, id);
    const plan = S.plan;
    const s = seatOf(owner);
    if (!plan || !s || !running(v)) return cls ? { cls } : null;
    const k = v.cb?.P[owner]?.findIndex((x) => x.id === id) ?? -1;
    const age = ms() - (s.cards[k] ?? 0);
    if (age < 0) return { hide: true };
    return { cls: [cls, age < FLIP_WIN && `cbflip${plan.together ? ' slow' : ''}`].filter(Boolean).join(' ') };
  },
  seat(v: View, p: Player, m: SeatModel) {
    const n = seatNow(v, p);
    if (!n) return;
    m.tag = n.tag == null ? null : { text: n.tag, kind: 'plain', cls: 'cbsum' };
    m.value = valueHTML({
      k: 'points',
      html: CB_TABLE.points(n.pts),
      title: CB_TABLE.points(n.pts),
      cls: n.jump ? 'cbjump' : undefined,
    });
    if (n.on && !m.st.includes('turn')) m.st = [...m.st, 'turn'];
  },
  me(v: View, m: MeModel) {
    const p = v.players.find((x) => x.id === App.me);
    const n = p && seatNow(v, p);
    if (!n || !m.head) return;
    m.head.tags = n.tag == null ? '' : `<span class="tag cbsum">${esc(n.tag)}</span>`;
    m.head.pill = `<span class="pill${n.jump ? ' cbjump' : ''}">${CB_TABLE.points(n.pts)}</span>`;
    if (n.on && !m.st.includes('turn')) m.st = [...m.st, 'turn'];
  },
  actor: (v: View) => (running(v) ? activeId() : null),
  played: (v: View) => !!S.plan && S.key === keyOf(v) && !S.skipped,
  left: () => (running(App.view) && S.plan ? Math.max(0, S.plan.ms - ms()) : 0),
  skip,
  pts: (v: View, p: Player) => seatNow(v, p)?.pts ?? null,
  show,
  trail,
  reveal,
  after,
  slide,
} satisfies typeof CBK);
