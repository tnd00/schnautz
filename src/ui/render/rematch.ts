/* Revanche in der Oberfläche: Knöpfe, Zeile im Ergebnisfenster, Ansagen und Verlauf. */
import type { LogEntry, RematchDuel, RematchOffer, View } from '../../game/types';
import { reignOf } from '../../game/games';
import { duelText, persp } from '../../content/texts/log';
import { App } from '../app';
import { esc } from '../dom';
import { nameOf, pById } from '../helpers';
import { RM_UI } from '../../content/texts/ui-sz-sh';

/** Offene Revanche dieser Partie und das daraus entstandene Duell, defensiv gelesen. */
export function rematchOf(v: View): { rm: RematchOffer | null; du: RematchDuel | null } {
  const r = v.rematch;
  const rm = v.phase === 'over' && r && r.game === v.games && Array.isArray(r.can) ? r : null;
  const d = v.rematchDuel;
  const du = rm?.by && d && d.by === rm.by && d.game === v.games + 1 ? d : null;
  return { rm, du };
}

/** Darf ich gerade Revanche fordern? */
export function canChallenge(v: View): boolean {
  const { rm } = rematchOf(v);
  const me = v.players.find((p) => p.id === App.me);
  return !!rm && !rm.by && rm.can.includes(App.me) && !!me && !me.ready;
}

/** Bin ich der Herausgeforderte und muss noch annehmen? */
export function mustAccept(v: View): boolean {
  const { du } = rematchOf(v);
  const me = v.players.find((p) => p.id === App.me);
  return !!du && du.vs === App.me && !!me && !me.ready;
}

const N = (v: View, id: string | null | undefined, fb?: string) => esc(nameOf(v, id, fb));

/** Zeile anstelle des Spruchs: offene Forderung oder Ausgang des Duells. */
export function rematchLine(v: View): string {
  const { rm, du } = rematchOf(v);
  if (rm?.by) {
    const by = rm.by;
    if (!du) return by === App.me ? RM_UI.line.wantMe : RM_UI.line.want(N(v, by));
    if (by === App.me) return RM_UI.line.challengeMe(N(v, du.vs));
    if (du.vs === App.me) return RM_UI.line.dare(N(v, by));
    return RM_UI.line.challenge(N(v, by), N(v, du.vs));
  }
  // Wer fordern darf, liest hier, was Revanche heißt (statt des Spruchs, so wächst das Blatt nicht)
  const win = reignOf(v)?.win;
  if (canChallenge(v) && win && win !== App.me) return RM_UI.line.explain(N(v, win));
  const d = v.rematchDuel;
  if (v.phase !== 'over' || !d || d.game !== v.games || !d.res) return '';
  return `⚔️ ${duelResult(v, d)}`;
}

/** Ausgang eines Duells aus Sicht der jeweiligen Person. Der Wortlaut steht im Katalog (duelText). */
export function duelResult(v: View, d: { by: string; vs: string; res?: string }, bn?: string, vn?: string): string {
  const t = persp({
    me: App.me,
    game: v.game,
    name: (id, fb) => pById(v, id)?.name ?? fb ?? RM_UI.someone,
    wrap: esc,
    esc,
    card: () => '',
  });
  return duelText(t, d, bn, vn);
}

/** ⚔️ hinter dem Namen, wer gefordert hat. */
export function rematchMark(v: View, id: string): string {
  const { rm } = rematchOf(v);
  return rm?.by === id ? ` <span class="rmk" title="${RM_UI.mark}">⚔️</span>` : '';
}

/** Große Ansage zur Forderung. */
export function rematchAnn(v: View, e: Extract<LogEntry, { k: 'rematch' }>): { title: string; sub: string } {
  const me = e.p === App.me;
  const vsMe = e.to === App.me;
  const by = N(v, e.p, e.name);
  const vs = N(v, e.to, e.tn);
  if (!e.to) return { title: me ? RM_UI.ann.wantMe : RM_UI.ann.want(by), sub: RM_UI.ann.allSub };
  if (e.c >= 2)
    return {
      title: RM_UI.ann.nth(e.c),
      sub: me ? RM_UI.ann.againMe(vs) : vsMe ? RM_UI.ann.againVsMe(by) : RM_UI.ann.popcorn(by, vs),
    };
  if (me) return { title: RM_UI.ann.meTitle, sub: RM_UI.ann.meSub(vs) };
  if (vsMe) return { title: RM_UI.ann.vsMeTitle(by), sub: RM_UI.ann.vsMeSub };
  return { title: RM_UI.ann.want(by), sub: RM_UI.ann.otherSub(vs) };
}

/** Kurzer Hinweis zu Beginn der Revanche-Partie. */
export function duelRunning(v: View): string {
  const d = v.rematchDuel;
  if (!d || d.game !== v.games || d.res) return '';
  if (d.by === App.me) return RM_UI.running.me(nameOf(v, d.vs));
  if (d.vs === App.me) return RM_UI.running.vsMe(nameOf(v, d.by));
  return RM_UI.running.other(nameOf(v, d.by), nameOf(v, d.vs));
}
