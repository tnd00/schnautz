/*
 * Zeremonie-Kino (2.10), nachgeladen an Durak- und Cabo-Tischen über src/ui/ceremony.ts:
 *
 * - Narrenschellen statt Posaune, wenn der Durak enthüllt wird (Punkt 13).
 * - Krawatte oder Schulterklappen (`dkend.six`, Punkt 14): Die Sechs fliegt auf den Platz oder zwei an die oberen
 *   Ecken der Kachel. Das Zeichen bleibt, solange diese Person Durak ist, bis zur Enthüllung verborgen.
 * - Anlauf der Cabo-Krönung (Punkt 21): Nach der Zählshow zählen die Gesamtstände hoch, wer über das Ziel geht,
 *   bekommt einen Sticker, danach fällt die Krone.
 * - Zeitlupe des letzten Durak-Angriffs und ein unsichtbarer Platzhalter in der Warteschlange der großen Meldungen,
 *   der Fertig-Meldung, Krönung und Revanche hinter Zeitlupe, Zählshow und Anlauf hält.
 * - Schnautz (2.11, Punkt 27): Nach dem Aufdecken der letzten Runde versinkt, wer zuletzt unterging, mit 🫧 und
 *   „Blub“, dann fällt die Krone. Das Banner der letzten Runde steht dafür im Platzhalter.
 *
 * Ruhig gibt es dieselben Zeichen und Zahlen ohne Bewegung.
 */
import '../styles/ceremony-kino.css';
import { ZER_TEXT } from '../content/texts/ceremony';
import { CB_TABLE } from '../content/texts/table-cb';
import { rankOf } from '../game/cards';
import { CB_RESET_AT } from '../game/constants';
import { reignOf } from '../game/games';
import type { Card, LogEntry, View } from '../game/types';
import { szShowPlan } from '../game/schnautz-show';
import { ffwdInLog } from '../net/pace';
import { plain, say, sentences } from './a11y/say';
import { flyG, type FlyGOptions } from './animations';
import { App } from './app';
import { jingle, releaseLog, shitheadCeremony, unhide, ZER, zerSlow } from './ceremony';
import { focusOpp } from './carousel';
import {
  CB_CLIMB_MS,
  CB_RUN_MS,
  DK_FLY,
  dkSlowMs,
  heroOf,
  planOf,
  revealDelayOf,
  SZ_SINK_MS,
  ZER_REVEAL_MS,
  ZER_SLOW_FLIGHT_MS,
} from './ceremony-plan';
import { $opt, num, reduceMotion } from './dom';
import { announce, type Announcement, emit, holdForAnnouncements, panelFor, skipAnnouncement } from './feedback';
import { nameOf, schnautzResult } from './helpers';
import { calm as calmPref } from './prefs';
import { CBK } from './render/cabo';
import { SZK } from './render/schnautz';
import { musicDuck, sfx } from './sound';
import { annIcon } from './sign';

/** Unsichtbarer Platzhalter, solange er dran ist, und die Partie, deren Durak-Zeitlupe schon wartet */
const CUR = { el: null as HTMLElement | null, held: -1 };

/**
 * Unsichtbarer Platzhalter vorn in der Warteschlange der großen Meldungen: Fertig-Meldung, Enthüllung und alles,
 * was danach kommt (Revanche), warten, bis `drive` ihn beendet oder `ms` um sind. Antippen erreicht ihn nicht,
 * die Klasse `zer` lässt ihn mit der Zeremonie verschwinden (ceremonyGuard).
 */
function curtain(ms: number, drive: (end: () => void) => void): void {
  const gen = ZER.gen;
  let el: HTMLElement | null = null;
  announce({
    title: '',
    cls: 'zer',
    ms,
    onShow: () => {
      el = $opt<HTMLElement>('#announce > .ann:last-child');
      if (el) el.style.display = 'none';
      CUR.el = el;
      drive(() => gen === ZER.gen && !!el && CUR.el === el && skipAnnouncement());
    },
    onEnd: () => {
      if (CUR.el === el) CUR.el = null;
    },
  });
}

/**
 * Cabo, letzte Runde mit Kamikaze: Die Pointe der Zählshow erscheint im wartenden Platzhalter, damit sie vor der
 * Krönung steht und nicht hinter Krone und Revanche. false, wenn gerade kein Platzhalter dran ist.
 */
export function pointe(m: Pick<Announcement, 'icon' | 'tone' | 'title' | 'sub'>): boolean {
  const el = CUR.el;
  if (!el?.isConnected) return false;
  el.className = `ann ${m.tone ?? ''}`.trim();
  el.innerHTML =
    (m.icon ? `<div class="ann-ic">${annIcon(m.icon)}</div>` : '') +
    `<div class="ann-t">${m.title}</div>` +
    (m.sub ? `<div class="ann-s">${m.sub}</div>` : '');
  el.style.display = '';
  say(sentences(plain(m.title), plain(m.sub ?? '')), 'big');
  return true;
}

/** Rommé: Die Enthüllung wartet, bis „ausgemacht“ verklungen ist. `ms` samt den 240 ms, die der Platzhalter ausblendet */
export const outWait = (ms: number): void => curtain(ms - 240, () => undefined);

/** Cabo: Die Krönung wartet auf die Zählshow (kann übersprungen werden), dann läuft der Anlauf. */
export function crownWait(v: View, gen: number): void {
  curtain((CBK.left?.() ?? 0) + CB_RUN_MS + 400, (end) => {
    const go = (): void => {
      if (gen !== ZER.gen) return;
      if ((CBK.left?.() ?? 0) > 0) {
        setTimeout(go, 100);
        return;
      }
      climb(v, gen);
      setTimeout(end, CB_RUN_MS);
    };
    go();
  });
}

/** Durak-Zeitlupe für diese Ansicht in Millisekunden, 0 ruhig und beim Vorspulen */
const dkSlowOf = (v: View, fresh: readonly LogEntry[]): number =>
  v.game !== 'durak' || reduceMotion() ? 0 : dkSlowMs(fresh, ffwdInLog(v.log));

/** Zusatz für flyG, damit die Karten des letzten Angriffs in Zeitlupe fliegen, Kinobalken ab der ersten */
export function slowFly(v: View, fresh: readonly LogEntry[]): ((first: boolean) => FlyGOptions) | null {
  const ms = dkSlowOf(v, fresh);
  if (!ms) return null;
  setTimeout(() => ZER.slow && zerSlow(false), ms + 100);
  return (first) => ({
    z: 49,
    slow: {
      extra: ZER_SLOW_FLIGHT_MS,
      onSlow: first
        ? () => {
            zerSlow(true, v.games);
            sfx('slowmo');
          }
        : undefined,
    },
  });
}

/** „Hotte ist fertig“ und die Enthüllung warten, bis die Karten des letzten Angriffs gelandet sind. */
export function hold(v: View, fresh: readonly LogEntry[]): void {
  const ms = dkSlowOf(v, fresh);
  if (!ms || CUR.held === v.games) return;
  CUR.held = v.games;
  const until = Date.now() + ms;
  curtain(ms + 400, (end) => setTimeout(end, Math.max(0, until - Date.now())));
  holdForAnnouncements();
}

/**
 * Zeigt die App das Spiel als Szene (W78, W80), läuft hier keine Show, nur ihre Zeit: Der Verlierer bleibt so lange
 * verborgen (App.zerHide), wie Zeitlupe, Zählshow und Anlauf dauern. Dann kommt er mit dem Jingle, und das Tischstück
 * schickt ihn samt Blatt als eigene Szene mit Kino (src/native/tisch/index.ts). Eigenes „Ruhig“ lässt wie im Web die
 * Zeitlupe weg. Die KIs des Gastgebers warten immer so lange wie nach der ganzen Enthüllung, damit Gäste am Web-Tisch
 * sie nicht mitten in ihrer Zeremonie sehen.
 */
export function sceneEnd(v: View, fresh: readonly LogEntry[], gen: number, shown = false): void {
  const look = planOf(v.game);
  if (gen !== ZER.gen || look.kind === 'none') return;
  const ffwd = ffwdInLog(v.log);
  const lead = revealDelayOf(v.game, fresh, 0, { ffwd, result: v.result, shown });
  App.holdUntil = Math.max(App.holdUntil, Date.now() + lead + ZER_REVEAL_MS + 260 + 250);
  const slow = dkSlowMs(fresh, ffwd);
  // Ab der Mitte des ersten Flugs, wie flyG
  if (slow && !calmPref()) setTimeout(() => gen === ZER.gen && sfx('slowmo'), DK_FLY.lead + DK_FLY.dur / 2);
  // Zählshow oder Aufdecken: Wer sie überspringt, wartet danach nur noch den Rest. Beginnt sie erst später (Stück kam
  // nach), nimmt das Ergebnis sie trotzdem nie vorweg
  const show = (): number => Math.max(CBK.left?.() ?? 0, SZK.left?.() ?? 0);
  let rest = lead - show() - (calmPref() ? slow : 0);
  const go = (): void => {
    if (gen !== ZER.gen) return;
    const ms = Math.min(show(), 100) || rest;
    if (!show()) rest = 0;
    if (ms > 0) return void setTimeout(go, ms);
    // Das Aufdecken der letzten Schnautz-Runde hält den Verlauf an und gibt ihn der Zeremonie ab
    releaseLog();
    unhide();
    ZER.stop = jingle(look);
    // Am Web-Tisch schweigt die Musik während der ganzen Zeremonie (ZER.on), hier läuft keine
    musicDuck(ZER_REVEAL_MS / 1000);
  };
  go();
}

const SIX = { pid: '', six: 0, landed: -1, el: null as HTMLStyleElement | null };

/** Die unbeantworteten Sechsen des letzten Angriffs aus dem Verlauf, sonst Ersatzkarten. */
function sixesOf(v: View): Card[] {
  const out: Card[] = [];
  const beat = new Set<Card>();
  let ends = 0;
  for (let i = v.log.length - 1; i >= 0 && ends < 2; i--) {
    const e = v.log[i];
    if (e.k === 'dkbito' || e.k === 'dkpickup' || e.k === 'dkdeal') ends++;
    else if (ends === 1 && e.k === 'dkdefend') beat.add(e.a);
    else if (ends === 1 && (e.k === 'dkattack' || e.k === 'dktransfer'))
      out.push(...e.cards.filter((c) => rankOf(c) === '6'));
  }
  const six = out.filter((c) => !beat.has(c));
  return [...six, 'S6', 'C6'];
}

/** Die Sechs fliegt aus der Tischmitte auf den Platz des Durak, danach steht das Zeichen. */
export function sixFly(v: View, pid: string, gen: number): void {
  const done = (): void => {
    if (gen !== ZER.gen) return;
    SIX.landed = v.games;
    sixMark(App.view);
  };
  const el = panelFor(pid);
  const from = $opt('#center')?.getBoundingClientRect();
  if (!el || !from || reduceMotion()) return done();
  const r = el.getBoundingClientRect();
  const w = Math.max(22, Math.min(40, r.width * 0.26));
  const h = w * 1.4;
  const two = sixCount(v) === 2;
  // Dieselben Stellen wie sixCSS: an der Gegnerkachel Krawatte rechts, Schulterklappen oben an den Ecken, am eigenen
  // Platz in der Kopfzeile neben Name und Pille
  const head = pid === App.me ? $opt('#me .mehead') : null;
  const a = head?.firstElementChild?.getBoundingClientRect();
  const b = head?.lastElementChild?.getBoundingClientRect();
  const spots: [number, number, number][] =
    a && b
      ? two
        ? [
            [a.left - 16, a.top + a.height / 2, -14],
            [b.right + 16, b.top + b.height / 2, 14],
          ]
        : [[b.right + 18, b.top + b.height / 2, 8]]
      : two
        ? [
            [r.left, r.top, -24],
            [r.right, r.top, 24],
          ]
        : [[r.right, r.top + r.height * 0.45, 8]];
  const cards = sixesOf(v);
  const src = {
    left: from.left + from.width / 2 - w / 2,
    top: from.top + from.height / 2 - h / 2,
    width: w,
    height: h,
  };
  spots.forEach(([x, y, deg], i) =>
    flyG(src, { left: x - w / 2, top: y - h / 2, width: w, height: h }, cards[i], {
      w,
      s1: 0.6,
      rot: `${deg}deg`,
      spin: deg * 2,
      fade: true,
      dur: 620,
      delay: i * 140,
      z: 49,
    }),
  );
  setTimeout(done, 560 + (spots.length - 1) * 140);
}

const sixCount = (v: View): number => {
  for (let i = v.log.length - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.k === 'dkend') return num(e.six);
  }
  return 0;
};

/**
 * Regeln für das Zeichen am Platz, Farben nur über Tokens. An der Gegnerkachel an Kante und Ecken, am eigenen Platz
 * als Teil der Kopfzeile neben Name und Pille (an der Kante von #me stünde es am Bildschirmrand).
 */
function sixCSS(sel: string, six: number, me: boolean): string {
  const at = me ? 'flex:none;' : 'position:absolute;z-index:4;';
  const tab =
    `content:'6';${at}pointer-events:none;font:800 11px/1 var(--ui);` +
    'padding:3px 5px;border-radius:3px;background:var(--tb-ink);color:var(--tb-light);';
  if (six === 2)
    return me
      ? `${sel}::before{${tab}rotate:-14deg}${sel}::after{${tab}rotate:14deg}`
      : `${sel}::before{${tab}top:-5px;left:-4px;rotate:-14deg}${sel}::after{${tab}top:-5px;right:-4px;rotate:14deg}`;
  const tie = `content:'👔';${at}pointer-events:none;rotate:8deg;font-size:20px;line-height:1`;
  return me ? `${sel}::after{${tie}}` : `${sel}::after{${tie};right:-6px;top:45%;translate:0 -50%}`;
}

/**
 * Jede Ansicht: Krawatte oder Schulterklappen am Platz, solange diese Person Durak ist. Bis zur Enthüllung
 * (App.zerHide) und während der Zeremonie bis zur Landung der Sechs verborgen. Kommt aus dem letzten `dkend` im
 * Verlauf und bleibt gemerkt, auch wenn er gekürzt wird.
 */
export function sixMark(v: View | null): void {
  if (v?.game === 'durak')
    for (let i = v.log.length - 1; i >= 0; i--) {
      const e = v.log[i];
      if (e.k !== 'dkend') continue;
      SIX.pid = e.p ?? '';
      SIX.six = num(e.six);
      break;
    }
  const on =
    !!v &&
    v.game === 'durak' &&
    v.phase !== 'lobby' &&
    SIX.six > 0 &&
    !!SIX.pid &&
    reignOf(v)?.lose === SIX.pid &&
    App.zerHide !== SIX.pid &&
    !(ZER.games === v.games && SIX.landed !== v.games);
  const me = SIX.pid === App.me;
  const sel = me ? '#me .mehead' : `.opp[data-pid="${CSS.escape(SIX.pid)}"]`;
  const css = on ? sixCSS(sel, SIX.six, me) : '';
  if (!SIX.el) {
    if (!css) return;
    SIX.el = document.createElement('style');
    SIX.el.id = 'zersix';
    document.head.append(SIX.el);
  }
  if (SIX.el.textContent !== css) SIX.el.textContent = css;
}

/** Wo die Punkte eines Platzes stehen: Pille der Gegnerkachel oder im eigenen Kopf */
const pillOf = (id: string): HTMLElement | null =>
  id === App.me ? $opt('#me .mehead .pill') : $opt(`.opp[data-pid="${CSS.escape(id)}"] > .val[data-k="points"]`);

/**
 * Sticker „über 100!“: an der Gegnerkachel oben in der Mitte, wo sonst das Etikett steht (bis zur Enthüllung leer),
 * am eigenen Platz über der Pille. Nach der Enthüllung stehen dort wieder Platz und Krone.
 */
function sticker(id: string, pill: HTMLElement, text: string | null): void {
  const host = id === App.me ? pill : pill.parentElement;
  const el = host?.querySelector<HTMLElement>(':scope > .zover');
  if (!text) return el?.remove();
  if (el?.textContent === text) return;
  el?.remove();
  const z = document.createElement('span');
  z.className = 'zover';
  z.textContent = text;
  host?.append(z);
}

/** Stand im Anlauf bei Fortschritt `k` (0 bis 1), mit Zwischenhalt `mid` in der Mitte */
export const climbAt = (from: number, mid: number | null, to: number, k: number): number =>
  mid == null ? from + (to - from) * k : k < 0.5 ? from + (mid - from) * k * 2 : mid + (to - mid) * (k * 2 - 1);

/**
 * Anlauf der Cabo-Krönung: Die Gesamtstände zählen in `CB_CLIMB_MS` vom Stand vor der letzten Runde auf den neuen,
 * wer über das Ziel geht, trägt den Sticker. Bis zur Enthüllung schreibt jedes Bild den Stand neu, denn bis dahin
 * zeichnet der Tisch noch den alten (cbShownPoints).
 */
export function climb(v: View, gen: number): void {
  const r = v.result?.reason === 'cabo' ? v.result : null;
  if (!r) return;
  // Vier Runden (Zusatzregel): kein Ziel, über das jemand geht
  const target = v.rules.cb?.rounds ? Infinity : num(v.rules.cb?.target ?? 100);
  const rows = v.players
    .filter((p) => p.id in r.scores)
    .map((p) => {
      const reset = r.resets.includes(p.id);
      const base = reset ? CB_RESET_AT : num(r.totals[p.id]);
      // Wer genau auf dem Ziel landet und zurückfällt, zählt erst bis dorthin und dann hinunter
      return { id: p.id, from: Math.max(0, base - num(r.scores[p.id])), mid: reset ? base : null, to: num(p.cbp) };
    });
  const t0 = Date.now();
  const calm = reduceMotion();
  const frame = (): void => {
    const live = gen === ZER.gen && !!App.zerHide && App.view?.game === 'cabo';
    const k = calm ? 1 : Math.min(1, (Date.now() - t0) / CB_CLIMB_MS);
    const ease = 1 - (1 - k) ** 3;
    rows.forEach((x) => {
      const el = pillOf(x.id);
      if (!el) return;
      if (!live) return sticker(x.id, el, null);
      const n = Math.round(climbAt(x.from, x.mid, x.to, ease));
      const pts = CB_TABLE.points(n);
      if (el.firstChild?.nodeType !== Node.TEXT_NODE || el.firstChild.textContent !== pts) {
        el.querySelectorAll(':scope > :not(.zover)').forEach((c) => c.remove());
        if (el.firstChild?.nodeType === Node.TEXT_NODE) el.firstChild.textContent = pts;
        else el.prepend(pts);
      }
      sticker(x.id, el, n > target ? ZER_TEXT.over(target) : null);
    });
    if (live) requestAnimationFrame(frame);
  };
  frame();
}

/** Was gerade versinkt: Regel für die Kacheln und aufsteigende Blasen, beides räumt `unsink` ab */
const SINK = { css: null as HTMLStyleElement | null, els: [] as HTMLElement[] };

/**
 * Schnautz: Wer in der letzten Runde unterging, versinkt mit 🫧 und „Blub“ (bei Feuer auch mehrere). Die Kachel
 * sinkt und blasst ab und bleibt so bis zum Ende der Zeremonie. Als Regel statt am Element, denn der Tisch zeichnet
 * die Kachel dazwischen neu (Ende des Aufdeckens, Enthüllung). Ruhig blasst sie nur ab, die Blasen stehen still.
 */
function sink(v: View, ids: string[]): void {
  unsink();
  if (!ids.length) return;
  emit({ level: 'small' }, { text: ZER_TEXT.sink(nameOf(v, ids[0]), ids.length, ids[0] === App.me) });
  sfx('blub');
  const opp = ids.find((id) => id !== App.me);
  if (opp) focusOpp(opp);
  // translate statt transform, das Karussell setzt die Lage der Kachel per transform. Der eigene Platz sinkt nicht
  // aus dem Bild, er blasst nur ab
  const calm = reduceMotion();
  const rule = (id: string): string =>
    id === App.me
      ? `#table #me{${calm ? 'opacity:.35' : 'animation:zsinkMe .9s ease-in both'}}`
      : `#opps .opp[data-pid="${CSS.escape(id)}"]{${calm ? 'opacity:.35' : 'animation:zsink .9s ease-in both'}}`;
  SINK.css = document.createElement('style');
  SINK.css.textContent = ids.map(rule).join('');
  document.head.append(SINK.css);
  const fly = $opt('#fly');
  for (const id of ids) {
    const r = panelFor(id)?.getBoundingClientRect();
    if (!fly || !r?.width) continue;
    const b = document.createElement('div');
    b.className = 'zsink';
    b.setAttribute('aria-hidden', 'true');
    b.innerHTML = '<i>🫧</i><i>🫧</i><i>🫧</i>';
    b.style.left = `${r.left + r.width / 2}px`;
    b.style.top = `${r.top + r.height * 0.4}px`;
    fly.append(b);
    SINK.els.push(b);
  }
}

/** Kacheln zurück, Blasen weg (Ende der Zeremonie, Abbruch) */
export function unsink(): void {
  SINK.css?.remove();
  SINK.css = null;
  SINK.els.forEach((b) => b.remove());
  SINK.els = [];
}

/**
 * Schnautz: Die Krönung wartet auf das Aufdecken der letzten Runde (kann übersprungen werden), dessen Banner im
 * Platzhalter steht. Danach versinkt, wer zuletzt unterging, dann fällt die Krone.
 */
export function sinkWait(v: View, ids: string[], gen: number): void {
  const ms = ids.length ? SZ_SINK_MS : 0;
  // Lädt das Schnautz-Kino noch (langsames Netz), wartet der Platzhalter so lange, wie das Aufdecken dauern wird,
  // und etwas für das Laden, damit das Banner trotzdem vor der Krone steht
  const r = SZK.left ? null : schnautzResult(v);
  const est = r ? szShowPlan(r, false).ms + 1500 : 0;
  const t0 = Date.now();
  curtain((SZK.left?.() ?? est) + ms + 460, (end) => {
    const go = (): void => {
      if (gen !== ZER.gen) return;
      const left = SZK.left?.() ?? est - (Date.now() - t0);
      if (left > 0) {
        setTimeout(go, Math.min(left, 100));
        return;
      }
      // Das Banner der letzten Runde (pointe) macht Platz. Kurz warten, bis das Aufdecken fertig gezeichnet hat
      if (CUR.el) CUR.el.style.display = 'none';
      setTimeout(() => gen === ZER.gen && sink(v, ids), 60);
      setTimeout(end, ms + 60);
    };
    go();
  });
}

/** Dev-Menü (replayCeremony in src/ui/ceremony.ts): Die Enthüllung der letzten Partie noch einmal zeigen */
export function replay(): void {
  const v = App.view;
  if (!v || v.phase !== 'over' || ZER.on) return;
  const look = planOf(v.game);
  if (look.kind === 'none') return;
  for (let i = v.log.length - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.k !== look.endKind || !heroOf(e)) continue;
    shitheadCeremony(v, e as Parameters<typeof shitheadCeremony>[1]);
    return;
  }
}
