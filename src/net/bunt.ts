/*
 * Bunt beim Gastgeber: Wer die vorletzte Karte ohne Ruf legt, hat noch BU_RUF_MS dafür. Wessen Frist offen ist, steht im
 * Stand (`buOpen`), die Zeit misst nur dieses Gerät. Nach Neuladen und Gastgeberwechsel laufen offene Fristen deshalb
 * ganz neu. Lädt mit dem Stück src/ui/bunt und trägt sich in `H.buSync` ein.
 *
 * Mit „Erwischen“ hat jede Frist zwei Teile: erst nur rufen, dann dürfen die anderen tippen. Der zweite endet frühestens
 * nach BU_CATCH_MS und erst, wenn die nächste Person fertig ist (`bu.t` ist weiter).
 */
import { act } from '../game/actions';
import { buOpen, buRules } from '../game/bunt';
import type { BuAction } from '../game/bunt-typen';
import { BU_CATCH_MS, BU_QUICK_MS, BU_RUF_MS } from '../game/constants';
import type { State } from '../game/types';
import { App } from '../ui/app';
import type { Timer } from '../ui/dom';
import { testMs } from './directory';
import { H, hostCommit } from './host';

/** So viel länger wartet der Gastgeber: Bei Gästen steht der Knopf einen Weg später da, und ihr Ruf braucht noch einen */
export const BU_GRACE_MS = 1000;

/** So oft merkt es irgendeine KI, alle am Tisch zusammen, und so spät tippt sie (User über a0, 31.12.2026) */
const BOT_CATCH = { chance: 0.6, from: 1500, spread: 2000 };

interface Frist {
  /** Dürfen die anderen schon tippen? */
  on: boolean;
  /** `bu.t`, als die Person auf eine Karte kam */
  t: number;
  timer: Timer;
  bot?: Timer;
  /** Zeit um, es fehlt nur noch der Zug der nächsten Person */
  due?: true;
}
let of: State | null = null;
const open = new Map<string, Frist>();

/** Ging die Person erst, als ihre Karte schon lag? Eine KI, die selbst vergessen hat, zahlt dagegen ihre Strafe (R18) */
function took(st: State, id: string): boolean {
  if (!st.players.find((p) => p.id === id)?.bot) return false;
  const e = st.log.filter((x) => (x.k === 'tobot' || x.k === 'buplay') && x.p === id).at(-1);
  return e?.k === 'tobot';
}

function drop(id: string): void {
  const f = open.get(id);
  clearTimeout(f?.timer);
  clearTimeout(f?.bot);
  open.delete(id);
}

const send = (st: State, id: string, a: BuAction): void => {
  if (App.role !== 'host' || H.st !== st || !H.live) return;
  if (!act(st, id, a, undefined, true)) hostCommit();
};

function start(st: State, id: string, on: boolean, t: number): void {
  const wait = on ? BU_CATCH_MS : buRules(st).catch && !st.rules.stake ? BU_QUICK_MS : BU_RUF_MS;
  const f: Frist = {
    on,
    t,
    timer: setTimeout(
      () => {
        if (on && st.bu?.t === t) f.due = true;
        // Beim Versand beginnt buSync den zweiten Teil oder vergisst die Frist
        else send(st, st.host, { type: 'bulate', p: id });
      },
      testMs(wait + BU_GRACE_MS),
    ),
  };
  const bots = st.players.filter((p) => p.bot && p.id !== id && st.bu!.P[p.id]);
  if (on && bots.length && st.bu!.late.includes(id) && Math.random() < BOT_CATCH.chance) {
    const who = bots[Math.floor(Math.random() * bots.length)].id;
    f.bot = setTimeout(
      () => send(st, who, { type: 'bucatch', p: id }),
      testMs(BOT_CATCH.from + Math.random() * BOT_CATCH.spread),
    );
  }
  open.set(id, f);
}

/** Vor jedem Versand (hostCommit): übernommene Fristen beantworten, neue starten, erledigte vergessen */
export function buSync(st: State): void {
  const on = st.game === 'bunt' && st.phase === 'play' && !!st.bu;
  if (on) for (const id of [...st.bu!.late]) if (took(st, id)) act(st, id, { type: 'buruf' }, undefined, true);
  for (const [id, f] of [...open]) {
    if (st !== of) drop(id);
    else if (on && f.due && st.bu!.t !== f.t) act(st, st.host, { type: 'bulate', p: id }, undefined, true);
  }
  const late = on ? buOpen(st.bu!, buRules(st)) : [];
  for (const id of [...open.keys()]) if (!late.includes(id)) drop(id);
  of = st;
  for (const id of late) {
    const f = open.get(id);
    const now = !!st.bu!.eins?.includes(id);
    if (f && f.on === now) continue;
    drop(id);
    start(st, id, now, f?.t ?? st.bu!.t);
  }
}

H.buSync = buSync;
