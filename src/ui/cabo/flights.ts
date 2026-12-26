/*
 * Cabo: Karten fliegen sichtbar. Gezogene Karten kommen vom Stapel oder der Ablage, getauschte Karten fliegen von
 * ihrem Platz auf die Ablage, beim Blindtausch kreuzen sich zwei Rücken. Wer sich eine Karte ansieht, hebt sie
 * kurz an, damit alle sehen, welche. Vor dem Zeichnen merkt sich cbSnap, wo alles lag. Eigene gezogene Karten starten
 * dort, wo der Finger sie losließ (dragLanded).
 */
import type { Card, LogEntry, View } from '../../game/types';
import { flyG } from '../animations';
import { App, watch } from '../app';
import { $opt, reduceMotion } from '../dom';
import { dragLanded } from '../table/drag';
import { CBK } from '../render/cabo';

export interface CbSnap {
  /** Platz (Besitzer und Platz-ID) und wo er vor dem Zeichnen lag */
  slots: Map<string, DOMRect>;
  deck: DOMRect | null;
  pile: DOMRect | null;
  /** Meine gezogene Karte in der Mitte */
  hold: DOMRect | null;
  /** Gezogene Karten der anderen über ihrer Reihe */
  held: Map<string, DOMRect>;
}

/** So lange liegt eine daneben fremd geschnappte Karte offen, damit alle sie sehen */
export const PEEK_MS = 1600;

const key = (owner: string, id: number | undefined): string => `${owner}:${id ?? ''}`;
const rectOf = (el: Element | null | undefined): DOMRect | null => (el ? el.getBoundingClientRect() : null);

/** Element eines Platzes im aktuellen DOM. */
function slotEl(owner: string, id: number | undefined): HTMLElement | null {
  if (id == null) return null;
  const box = owner === App.me ? $opt('#me .cbrow') : $opt(`.opp[data-pid="${CSS.escape(owner)}"] .cbrow`);
  return box?.querySelector<HTMLElement>(`.cbslot[data-sid="${CSS.escape(String(id))}"]`) ?? null;
}

/** Vor dem Zeichnen: wo Plätze, Stapel, Ablage und gezogene Karten liegen. */
export function cbSnap(prev: View | null): CbSnap | null {
  if (!prev?.cb || prev.game !== 'cabo') return null;
  const slots = new Map<string, DOMRect>();
  Object.entries(prev.cb.P).forEach(([owner, row]) =>
    row.forEach((s) => {
      const r = rectOf(slotEl(owner, s.id));
      if (r) slots.set(key(owner, s.id), r);
    }),
  );
  const held = new Map<string, DOMRect>();
  document.querySelectorAll<HTMLElement>('.opp[data-pid] .cbheld').forEach((el) => {
    const pid = el.closest<HTMLElement>('.opp')?.dataset.pid;
    if (pid) held.set(pid, el.getBoundingClientRect());
  });
  return {
    slots,
    deck: rectOf($opt('#center .cbdeck')),
    pile: rectOf($opt('#center .cbpile')),
    hold: rectOf($opt('#center .cbhold')),
    held,
  };
}

const cardW = (): number => $opt<HTMLElement>('#center .cbpile .card, #center .cbdeck .card')?.offsetWidth ?? 60;

/** Kurz anheben: Hier schaut gerade jemand hin. */
function lift(owner: string, ids: (number | undefined)[]): void {
  ids.forEach((id) => {
    const el = slotEl(owner, id);
    if (!el) return;
    el.classList.remove('lift');
    void el.offsetWidth;
    el.classList.add('lift');
    setTimeout(() => el.classList.remove('lift'), 1400);
  });
}

/** Nach dem Zeichnen: Flüge zwischen alter und neuer Ansicht. */
export function cbFlights(prev: View, v: View, snap: CbSnap, fresh: LogEntry[]): void {
  const C = v.cb;
  if (!C || prev.games !== v.games || prev.round !== v.round) return;
  const calm = reduceMotion();
  const w = cardW();
  const pileTop = (): HTMLElement | null => $opt<HTMLElement>('#center .cbpile > .card:not(.under)');
  // Wo die gezogene Karte vorher lag: bei mir in der Mitte, sonst über der Reihe
  const heldFrom = (pid: string | undefined): DOMRect | null =>
    pid === App.me ? snap.hold : pid ? (snap.held.get(pid) ?? null) : null;
  // Mein Abwurf beim Ziehen: Karte Nummer i startet am Geist, wenn die Quelle passt (Stapel, Ablage, gezogene Karte
  // oder an Stelle i die Platz-ID)
  const L = dragLanded();
  const at = (pid: string, src: string | number | undefined, i = 0): DOMRect | undefined => {
    const k = L?.key;
    return k?.g === 'cabo' && pid === App.me && (k.from === src || (k.from === 'slot' && k.ids[i] === src))
      ? L?.rects[i]
      : undefined;
  };
  const held = (pid: string): DOMRect | undefined => at(pid, 'hold') ?? at(pid, 'pile');
  /** Daneben: die gezogene eigene Karte fliegt vom Geist zurück an ihren Platz, offen */
  const home = (pid: string, id: number | undefined, c: Card, from: DOMRect | undefined): void => {
    const el = slotEl(pid, id)?.querySelector<HTMLElement>('.card');
    if (from && el) flyG(null, el.getBoundingClientRect(), c, { from, pid, w: el.offsetWidth, hideEl: el, dur: 300 });
  };
  let d = 0;
  // Nehmen und tauschen in einem Zug (cbdraw mit into): Die Karte fliegt nur einmal, direkt von der Ablage an den Platz
  const drew = new Map<string, DOMRect | null>();
  fresh.forEach((e) => {
    const pid = e.p ?? '';
    switch (e.k) {
      case 'cblook':
        if (pid !== App.me) lift(pid, e.ids ?? []);
        return;
      case 'cbpeek':
        if (pid !== App.me) lift(pid, [e.id]);
        return;
      case 'cbspy':
        if (pid !== App.me) lift(e.to, [e.id]);
        return;
      case 'cbking':
        if (pid !== App.me) {
          lift(pid, [e.id]);
          lift(e.to, [e.oid]);
        }
        return;
      case 'cbsnap':
        // Auch ohne Bewegung: alle müssen die fremde Karte gesehen haben
        if (!e.ok && e.to) {
          peek(e.to, e.id, e.c, calm);
          // Den Flug sieht am nativen Tisch niemand, dort zeigt die Szene die Karte ebenso lange
          if (watch.table && e.id != null) {
            const at = Date.now();
            CBK.glimpse = { owner: e.to, id: e.id, c: e.c, at, until: at + PEEK_MS };
            setTimeout(() => watch.table?.(), PEEK_MS + 30);
          }
        }
        break;
      default:
        break;
    }
    if (calm) return;
    switch (e.k) {
      case 'cbdraw': {
        const from = e.from === 'pile' ? snap.pile : snap.deck;
        if (C.hold?.by !== pid) {
          drew.set(pid, from);
          return;
        }
        const to =
          pid === App.me
            ? $opt<HTMLElement>('#center .cbhold > .card')
            : $opt<HTMLElement>(`.opp[data-pid="${CSS.escape(pid)}"] .cbheld .card`);
        const c: Card | null = e.from === 'pile' ? (e.c ?? null) : pid === App.me ? (C.hold?.c ?? null) : null;
        if (to)
          flyG(from, to.getBoundingClientRect(), c, {
            pid,
            w: to.offsetWidth,
            hideEl: to,
            dur: 420,
            flip: pid === App.me && e.from === 'deck',
            delay: d,
            from: at(pid, e.from),
          });
        return;
      }
      case 'cbdiscard': {
        const to = pileTop();
        if (to)
          flyG(heldFrom(pid), to.getBoundingClientRect(), e.c, {
            pid,
            w: to.offsetWidth,
            hideEl: to,
            dur: 420,
            spin: 10,
            from: at(pid, 'hold'),
          });
        return;
      }
      case 'cbswap': {
        const ids = e.ids ?? [];
        const to = pileTop();
        // Die alten Karten gehen auf die Ablage
        if (e.ok && to)
          e.out.forEach((c, i) =>
            flyG(snap.slots.get(key(pid, ids[i])), to.getBoundingClientRect(), c, {
              pid,
              w: to.offsetWidth,
              fade: i < e.out.length - 1,
              hideEl: i === e.out.length - 1 ? to : undefined,
              dur: 460,
              delay: 80 + i * 90,
              spin: -8,
              from: at(pid, ids[i], i),
            }),
          );
        else if (!e.ok) e.out.forEach((c, i) => home(pid, ids[i], c, at(pid, ids[i], i)));
        // Die gezogene Karte kommt an ihren Platz, oder bei einem Fehlgriff auf die Ablage
        const slot = slotEl(pid, ids[0]);
        if (e.ok && slot) {
          const c = slot.querySelector<HTMLElement>('.card');
          flyG(
            drew.get(pid) ?? heldFrom(pid),
            slot.getBoundingClientRect(),
            // Meine eigene Tauschkarte kenne ich: offen fliegen, am Platz liegt sie wieder verdeckt
            e.up
              ? (C.P[pid]?.find((s) => s.id === ids[0])?.c ?? null)
              : pid === App.me
                ? (prev.cb?.hold?.c ?? null)
                : null,
            {
              pid,
              w: c?.offsetWidth ?? w,
              hideEl: c ?? undefined,
              dur: 480,
              delay: 160,
              from: held(pid),
            },
          );
        } else if (!e.ok && to)
          flyG(drew.get(pid) ?? heldFrom(pid), to.getBoundingClientRect(), null, {
            pid,
            w,
            fade: true,
            dur: 420,
            from: held(pid),
          });
        if (e.pen) penalty(pid);
        // Ortsgedächtnis: Die übrigen Karten gleiten an ihre neue Stelle (src/ui/cabo/kino.ts)
        if (e.ok && ids.length > 1) CBK.slide?.(pid, snap.slots, ids[0]);
        return;
      }
      case 'cbsnap': {
        const to = pileTop();
        // Fremd geschnappt (Hausregel): die Karte kommt aus der Reihe von e.to
        const owner = e.to ?? pid;
        if (e.ok && to)
          flyG(snap.slots.get(key(owner, e.id)), to.getBoundingClientRect(), e.c, {
            pid: owner,
            w: to.offsetWidth,
            hideEl: to,
            dur: 380,
            spin: 14,
            from: at(pid, e.id),
          });
        else if (!e.ok) {
          if (!e.to) home(pid, e.id, e.c, at(pid, e.id));
          penalty(pid);
        }
        // Dafür wandert die abgegebene eigene Karte an die frei gewordene Stelle
        const gave = e.ok && e.to && e.give != null ? slotEl(e.to, e.give)?.querySelector<HTMLElement>('.card') : null;
        if (gave) {
          const s = C.P[e.to ?? '']?.find((x) => x.id === e.give);
          flyG(snap.slots.get(key(pid, e.give)), gave.getBoundingClientRect(), s?.up ? (s.c ?? null) : null, {
            pid: e.to,
            w: gave.offsetWidth,
            hideEl: gave,
            dur: 560,
            delay: 200,
            arc: 70,
            spin: 12,
          });
        }
        if (e.ok) CBK.slide?.(pid, snap.slots);
        return;
      }
      case 'cbblind': {
        // Zwei fremde Karten (Zusatzregel): Die erste gehört e.from statt der Person am Zug
        const von = e.from ?? pid;
        const a = slotEl(von, e.id);
        const b = slotEl(e.to, e.oid);
        const ra = snap.slots.get(key(von, e.id));
        const rb = snap.slots.get(key(e.to, e.oid));
        const ca = a?.querySelector<HTMLElement>('.card');
        const cb = b?.querySelector<HTMLElement>('.card');
        const faceA = C.P[von]?.find((s) => s.id === e.id);
        const faceB = C.P[e.to]?.find((s) => s.id === e.oid);
        if (ca && rb)
          flyG(rb, ca.getBoundingClientRect(), faceA?.up ? (faceA.c ?? null) : null, {
            pid: von,
            w: ca.offsetWidth,
            hideEl: ca,
            dur: 640,
            arc: 90,
            spin: 20,
          });
        if (cb && ra)
          flyG(ra, cb.getBoundingClientRect(), faceB?.up ? (faceB.c ?? null) : null, {
            pid: e.to,
            w: cb.offsetWidth,
            hideEl: cb,
            dur: 640,
            arc: -60,
            spin: -20,
            from: at(pid, e.id),
          });
        return;
      }
      default:
        return;
    }
  });

  /** Daneben bei fremd: Die Karte hebt sich offen, alle sehen sie, und liegt danach wieder verdeckt. */
  function peek(owner: string, id: number | undefined, c: Card, still: boolean): void {
    const el = slotEl(owner, id)?.querySelector<HTMLElement>('.card');
    const r = el?.getBoundingClientRect();
    if (!el || !r) return;
    const o = { pid: owner, w: el.offsetWidth, hideEl: el, arc: 0 };
    if (still) return flyG(r, r, c, { ...o, dur: PEEK_MS });
    flyG(r, r, c, { ...o, dur: 320, flip: true });
    // Erst danach, sonst läge die offene Kopie schon über dem Umdrehen
    setTimeout(() => flyG(r, r, c, { ...o, dur: 1300, arc: 26 }), 300);
  }

  /** Strafkarte: ein Rücken vom Stapel an den neuen, letzten Platz. */
  function penalty(pid: string): void {
    const row = C?.P[pid];
    const last = row?.[row.length - 1];
    const el = slotEl(pid, last?.id)?.querySelector<HTMLElement>('.card');
    if (el)
      flyG(snap.deck, el.getBoundingClientRect(), null, {
        pid,
        w: el.offsetWidth,
        hideEl: el,
        dur: 520,
        delay: 380 + d++ * 60,
      });
  }
}
