/*
 * Schnautz-Kino (2.11), nachgeladen beim ersten Schnautz-Tisch (szSpec.after) und eingehängt über `SZK` in
 * src/ui/render/schnautz.ts:
 *
 * - Rundenende nach dem Fahrplan aus src/game/schnautz-show.ts: fremde Karten erst verdeckt, ✊ am Klopfer, reihum ab
 *   dem Klopfer dreht jeder Platz und bekommt seine Wertplakette (bei 31 und Feuer heben sich die drei Karten mit
 *   Stempel in die Mitte), 💔 blinkt an der niedrigsten Hand, ihr Leben fliegt weg, zuletzt das Banner. Gastgeber und
 *   Gast rechnen dieselbe Dauer, Blatt und Countdown kommen danach. Jede neue Ansicht zeichnet den Stand zur Uhrzeit,
 *   passt die Ansicht nicht mehr (neue Runde, andere Partie, Lobby), endet die Show sofort. Antippen oder Esc
 *   überspringt.
 * - Danach Werte mit Folge an jedem Platz, Schwimmen mit 🛟 und Welle, Rundenansage und Sprüche zur Lage.
 */
import '../../styles/schnautz-kino.css';
import { SZ_SHOW, szShowPlan, type SzShowPlan } from '../../game/schnautz-show';
import type { LogEntry, Player, SchnautzResult, View } from '../../game/types';
import { SZ_KINO } from '../../content/texts/table-sz-kino';
import { TAUNTS } from '../../content/taunt-pots';
import kinoTaunts from '../../content/taunts/schnautz-kino.json' with { type: 'json' };
import { SZ_TABLE } from '../../content/texts/table-sz';
import { TABLE } from '../../content/texts/table';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { cardHTML, livesHTML } from '../cards';
import { ZER, zerPointe } from '../ceremony';
import { $opt, esc, listJoin, num } from '../dom';
import { emit } from '../feedback';
import { nameOf, schnautzResult } from '../helpers';
import { cueOf, type LevelCtx } from '../levels';
import { render } from '../render/index';
import { renderLog } from '../render/log';
import { SZK } from '../render/schnautz';
import { sfx } from '../sound';
import { taunt } from '../taunts';
import { valueHTML } from '../table/seat';
import type { MeModel, SeatModel, TagModel } from '../table/types';
import { bannerOf, plaqueText, prevLosers, tauntOf } from './lines';

// Töpfe nur für das Rundenende (Wiederholung, mehrere, Klopfer, fremde 31 und Feuer) laden erst mit dem Kino
Object.assign(TAUNTS.screen, kinoTaunts.screen);

type Timer = ReturnType<typeof setTimeout>;
type Result = Extract<LogEntry, { k: 'result' }>;
type Lives = Pick<Player, 'lives' | 'out'>;

/** In diesem Fenster nach dem Aufdecken dreht die Karte und springt die Plakette, danach zeichnet sie still */
const FLIP_WIN = 150;
/** So lange fliegt ein verlorenes Leben (coasterLost in feedback.css samt Verzögerung) */
const FLY_SHOW = 1800;

const S = {
  key: '',
  t0: 0,
  plan: null as SzShowPlan | null,
  r: null as SchnautzResult | null,
  /** Leben vor der Runde, bis sie wegfliegen */
  old: {} as Record<string, Lives>,
  timers: [] as Timer[],
  /** Eigener Halt im Verlauf (ZER.logN), damit er das Ergebnis nicht vorwegnimmt */
  logN: 0,
  lift: null as HTMLElement | null,
};

const keyOf = (v: View): string => `${v.games}.${v.round}`;
const ms = (): number => Date.now() - S.t0;

function running(v: View | null | undefined): boolean {
  return !!v && !!S.plan && S.key === keyOf(v) && (v.phase === 'end' || v.phase === 'over') && ms() < S.plan.ms;
}

/** Ab wann dieser Platz aufdeckt, wer nicht mitspielte, ist nie verdeckt */
const seatAt = (id: string): number => S.plan?.seats.find((s) => s.id === id)?.at ?? -1;

/** Wer gerade aufdeckt oder seine Karten hebt */
function activeId(): string | null {
  const p = S.plan;
  const t = ms();
  const s = p?.seats.find((x) => t >= x.at && t < x.at + (p.hot ? SZ_SHOW.lift : SZ_SHOW.seat));
  return s?.id ?? null;
}

/** Steht 💔 schon da? Nach der Show immer, auch nach dem Neuladen, wenn es hier gar keine Show gab */
const blinked = (t: number): boolean => t === Infinity || (S.plan?.blinkAt != null && t >= S.plan.blinkAt);

/**
 * Leben zur Zeit `t` der Show als HTML, null heißt der Stand der Ansicht. Vor dem Flug der alte Stand, im Flug die
 * alten Punkte mit den eben verlorenen als `justlost` (feedback.css), auch das letzte vor dem Schwimmen.
 */
function livesAt(v: View, p: Player, t: number): string | null {
  const c = S.r?.changes[p.id];
  const o = S.old[p.id];
  const fly = S.plan?.flyAt;
  if (!c || !o || fly == null || t >= fly + FLY_SHOW) return null;
  if (t < fly) return o.out ? SZ_TABLE.lives(o) : livesHTML(o, v.rules);
  if (c.to === 'out' || o.lives <= p.lives) return null;
  const max = Math.min(8, Math.max(v.rules.lives, o.lives));
  let h = `<span class="lives" title="${TABLE.lives(num(p.lives))}">`;
  for (let i = 0; i < max; i++)
    h += `<span class="coaster${i < p.lives ? '' : i < o.lives ? ' lost justlost szfly' : ' lost'}"></span>`;
  return `${h}</span>`;
}

/** Zustände ohne Urteil, solange 💔 noch nicht steht, und den Rahmen an dem, der gerade aufdeckt */
function stNow<T extends string>(st: readonly T[], id: string, t: number, out: boolean): T[] {
  const hide = new Set<string>(blinked(t) ? [] : ['lose', 'win']);
  if (!out) hide.add('out');
  const s = st.filter((x) => !hide.has(x));
  return activeId() === id && !s.includes('turn' as T) ? [...s, 'turn' as T] : s;
}

/** Wertplakette eines Platzes, `t` Infinity nach der Show */
function plaque(r: SchnautzResult, id: string, t: number): TagModel | null {
  const at = seatAt(id);
  if (!r.vals[id]) return null;
  if (t < at)
    return r.reason === 'knock' && r.knocker === id ? { text: SZ_KINO.knocked, kind: 'knock', cls: 'knock' } : null;
  const lo = !!r.changes[id] && blinked(t);
  const blink = lo && S.plan?.blinkAt != null && t < S.plan.blinkAt + SZ_SHOW.blink;
  // Erst blinkt 💔, dann fliegt das Leben, danach steht die Folge (🛟, 🫧)
  const heart = S.plan?.flyAt != null && t < S.plan.flyAt + FLY_SHOW;
  const text = plaqueText(r, id, lo, heart);
  return {
    text,
    kind: 'plain',
    cls: ['szv', lo && 'lo', t - at < FLIP_WIN && 'pop', blink && 'blink'].filter(Boolean).join(' '),
    title: text,
  };
}

const SWIM = '<i class="szswim" aria-hidden="true">🛟</i>';

/** Schwimmt jemand (nach dem Flug), trägt die Kachel 🛟 und eine sanfte Welle */
const swims = (p: Player, t: number): boolean =>
  !p.out && p.lives === 0 && !(S.r?.changes[p.id] && S.plan?.flyAt != null && t < S.plan.flyAt + FLY_SHOW);

function seat(v: View, p: Player, m: SeatModel): void {
  const run = running(v);
  const t = run ? ms() : Infinity;
  if (swims(p, t)) {
    m.badges = (m.badges ?? '') + SWIM;
    m.cls = [...m.cls, 'szswims'];
  }
  const r = schnautzResult(v);
  if (!r || (v.phase !== 'end' && v.phase !== 'over')) return;
  const hand = r.hands[p.id];
  const at = seatAt(p.id);
  if (run && hand) {
    if (t < at) m.body = `<div class="ocards">${hand.map(() => cardHTML(null, { key: '' })).join('')}</div>`;
    else if (t - at < FLIP_WIN) m.body = m.body.replace('class="ocards"', 'class="ocards szflip"');
  }
  m.tag = plaque(r, p.id, t);
  const lh = run ? livesAt(v, p, t) : null;
  const shown: Lives = lh != null && t < (S.plan?.flyAt ?? 0) ? S.old[p.id] : p;
  m.value = valueHTML({
    k: 'lives',
    html: lh ?? (p.out ? SZ_TABLE.lives(p) : livesHTML(p, v.rules)),
    title: SZ_TABLE.lives(shown),
  });
  if (run) {
    m.st = stNow(m.st, p.id, t, !!shown.out);
    if (!blinked(t)) m.cls = m.cls.filter((c) => c !== 'rlose' && c !== 'rwin');
  }
  m.say = SZ_TABLE.seat({ bot: !!p.bot, crown: !!m.marks, lives: SZ_TABLE.lives(shown), tag: m.tag?.title ?? '' });
}

function me(v: View, m: MeModel): void {
  const p = v.players.find((x) => x.id === App.me);
  if (!p) return;
  const run = running(v);
  const t = run ? ms() : Infinity;
  if (swims(p, t)) m.cls = [...m.cls, 'szswims'];
  const r = schnautzResult(v);
  if (!r || !m.head?.pill || (v.phase !== 'end' && v.phase !== 'over')) return;
  if (!run) {
    // Partieende: Die Krone sagt schon, wer gewonnen hat, „beste Hand“ läge unter ihr
    if (v.phase === 'over' && v.winner === App.me) m.head.tags = '';
    // ✊ bleibt an der eigenen Pille nur ohne Etikett daneben, sonst reicht die Zeile am Handy nicht (Chat-Knopf)
    if (!m.head.tags && r.reason === 'knock' && r.knocker === App.me && r.vals[App.me])
      m.head.pill = `<span class="pill szv">${esc(plaqueText(r, App.me, false))}</span>`;
    return;
  }
  // Während der Show stehen die Leben immer da, die Plakette mit der Folge kommt erst danach
  m.head.count = livesAt(v, p, t) ?? livesHTML(p, v.rules);
  m.head.tags = '';
  const at = seatAt(App.me);
  if (at >= 0 && t >= at) {
    const pq = plaque(r, App.me, t);
    // Die eigene Pille wird zur Plakette, die Leben daneben bleiben frei
    m.head.pill = `<span class="pill ${pq?.cls ?? ''}">${esc(pq?.text ?? '')}</span>`;
  }
  m.st = stNow(m.st, App.me, t, true);
  if (!blinked(t)) m.cls = m.cls.filter((c) => c !== 'rlose' && c !== 'rwin');
}

/** Für die Szene der App, dieselben Zeitpunkte wie in seat() */
function stage(v: View, p: Player): ReturnType<NonNullable<typeof SZK.stage>> {
  if (!running(v)) return null;
  const t = ms();
  const fly = S.plan?.flyAt;
  return { open: t >= seatAt(p.id), done: blinked(t), lives: (fly != null && t < fly && S.old[p.id]) || p };
}

function paint(): void {
  const v = App.view;
  // Andere Partie, neue Runde oder schon in der Lobby: die Show ist vorbei, nichts mehr neu zeichnen
  if (!v || v.game !== 'schnautz' || S.key !== keyOf(v) || (v.phase !== 'end' && v.phase !== 'over')) return stop();
  App.anim = {};
  render();
}

function stop(): void {
  S.timers.forEach(clearTimeout);
  S.timers = [];
  S.lift?.remove();
  S.lift = null;
  // Letzte Runde: Den Verlauf gibt die Partie-Zeremonie frei, wenn die Krone fällt (src/ui/ceremony.ts)
  if (S.logN && ZER.logN === S.logN && ZER.games !== App.view?.games) {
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
  if (App.view?.game === 'schnautz') {
    App.anim = {};
    render();
  }
}

/** Antippen am Tisch oder Esc überspringt. Am Partieende wartet das Blatt trotzdem auf die Zeremonie. */
function skip(): void {
  if (!running(App.view)) return;
  if (App.view?.phase === 'end') App.holdUntil = Date.now();
  finish();
}

function onTap(e: PointerEvent): void {
  if (e.target instanceof Element && e.target.closest('#table')) skip();
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') skip();
}

/** Bei 31 und Feuer heben sich die drei Karten in die Mitte, mit Stempel ⭐ oder Flammen an den Assen */
function lift(r: SchnautzResult): void {
  const mid = $opt('#center')?.getBoundingClientRect();
  const fly = $opt('#fly');
  const cards = r.by ? r.hands[r.by] : null;
  if (!mid || !fly || !cards) return;
  const fire = r.reason === 'feuer';
  const el = document.createElement('div');
  el.className = `szlift${fire ? ' fire' : ''}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML =
    cards.map((c) => cardHTML(c, { key: '', extra: fire ? '<i class="szfl">🔥</i>' : '' })).join('') +
    (fire ? '' : `<b class="szstamp">${SZ_KINO.stamp31}</b>`);
  el.style.left = `${mid.left + mid.width / 2}px`;
  el.style.top = `${mid.top + mid.height / 2}px`;
  fly.append(el);
  S.lift = el;
  sfx(fire ? 'fire' : 'thirtyone');
}

/** Banner „Aufgedeckt!“, „Schnautz!“ oder „Feuer!“ mit einer Zeile und den Folgen als Plaketten */
function banner(c: LevelCtx, e: Result): void {
  const r = schnautzResult(c.v);
  const cue = cueOf(e, c);
  if (!r || !cue) return;
  const b = bannerOf(r, (id) => (id === App.me ? SZ_KINO.du : esc(nameOf(c.v, id, e.names?.[id]))), App.me);
  const qs = b.plaques.map((q) => `<span class="szcq">${q}</span>`).join('');
  const sub = b.line + (qs ? `<span class="szcqs">${qs}</span>` : '');
  setTimeout(() => sfx(r.changes[App.me] ? 'jround_l' : 'jround_w'), 300);
  // Letzte Runde: Das Banner steht im wartenden Platzhalter der Krönung, sonst käme es erst nach Krone und Revanche
  if (c.v.phase === 'over' && zerPointe({ icon: b.icon, tone: b.tone, title: b.title, sub })) return;
  emit(cue, {
    text: b.title,
    title: b.title,
    icon: b.icon,
    tone: b.tone,
    sub,
    ms: SZ_SHOW.banner,
    hold: 400,
  });
}

/** Rundenende: Show nach Fahrplan, ohne Show (Vorspulen, Gehen) gleich das Banner. */
function result(c: LevelCtx, e: Result): void {
  const { v, prev } = c;
  const r = schnautzResult(v);
  const plan = r ? szShowPlan(r, ffwdInLog(v.log)) : null;
  if (!r || !plan?.ms) {
    banner(c, e);
    return;
  }
  stop();
  Object.assign(S, {
    key: keyOf(v),
    t0: Date.now(),
    plan,
    r,
    old: Object.fromEntries(prev.players.map((p) => [p.id, { lives: p.lives, out: p.out }])),
  });
  App.holdUntil = Math.max(App.holdUntil, Date.now() + plan.ms + 250);
  if (!ZER.logN) ZER.logN = S.logN = e.n;
  // Bei 31 und Feuer läge der Hinweis auf dem Stempel, der sie feiert
  if (r.reason === 'knock') emit({ level: 'small' }, { text: SZ_KINO.show });
  const at = (t: number, fn: () => void) => S.timers.push(setTimeout(fn, t));
  // Gleich nach dem Zeichnen: nimmt das Wackeln und den Lebensflug aus markLost zurück, beides kommt später
  at(0, paint);
  plan.seats.forEach((s, i) => {
    if (!plan.hot || i < 2) at(s.at, () => sfx('card'));
    at(s.at, paint);
  });
  const last = plan.seats.at(-1);
  if (last) at(last.at + SZ_SHOW.seat, paint);
  if (plan.liftAt != null) {
    at(plan.liftAt, () => lift(r));
    at(plan.liftAt + SZ_SHOW.lift, () => {
      S.lift?.remove();
      S.lift = null;
    });
  }
  if (plan.blinkAt != null) at(plan.blinkAt, paint);
  if (plan.flyAt != null) {
    at(plan.flyAt, paint);
    at(plan.flyAt + FLY_SHOW, paint);
  }
  at(plan.bannerAt, () => {
    if (running(App.view)) banner(c, e);
  });
  at(plan.ms + 30, finish);
  document.addEventListener('pointerdown', onTap, true);
  document.addEventListener('keydown', onKey, true);
}

/** Rundenansage, klein: „Runde 3 · Elfi gibt, du fängst an“, in Runde 1 mit dem Ziel */
function round(c: LevelCtx, e: Extract<LogEntry, { k: 'round' }>): void {
  const v = c.v;
  if (!e.p || !e.start || ffwdInLog(v.log)) return;
  const nm = (id: string) => (id === App.me ? SZ_KINO.du : nameOf(v, id));
  const text = SZ_KINO.round(e.r, nm(e.p), e.p === App.me, nm(e.start), e.start === App.me);
  // Runde 1 nur mit dem Ziel, sonst ist die Zeile in der kurzen Zeit nicht lesbar (Geber und Zug zeigt der Tisch)
  emit({ level: 'small' }, { text: e.r === 1 ? `${SZ_KINO.round1} · ${SZ_KINO.goal}` : text, delay: 700 });
}

/** Spruch im Blatt am Rundenende */
function sheetTaunt(v: View, r: SchnautzResult): { text: string; good: boolean } | null {
  const t = tauntOf(r, App.me, prevLosers(v.log));
  if (!t) return null;
  // Mehrere Verlierer stehen gemeinsam für {name} (Topf scLoseMany), ab vier nur die Zahl wie im Banner
  const name = t.ids.length > 3 ? SZ_KINO.people(t.ids.length) : listJoin(t.ids.map((id) => nameOf(v, id)));
  const text = taunt(t.cat, { name }, `o${v.games}:${v.round}`);
  return text ? { text, good: t.good } : null;
}

Object.assign(SZK, {
  seat,
  me,
  actor: (v: View) => (running(v) ? activeId() : null),
  left: () => (running(App.view) && S.plan ? Math.max(0, S.plan.ms - ms()) : 0),
  skip,
  stage,
  result,
  round,
  taunt: sheetTaunt,
} satisfies typeof SZK);

// Geladen, während schon ein Schnautz-Tisch steht: einmal neu zeichnen (Schwimmen, Werte, Spruch im Blatt)
if (App.view?.game === 'schnautz') render();
