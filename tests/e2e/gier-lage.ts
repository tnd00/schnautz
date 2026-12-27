/*
 * Gestellte Lagen für Gier im Browser (gier.spec.ts). `stelleLage` läuft in der Seite, darf also nichts von außen
 * benutzen. Ob es jede Lage im Kern wirklich geben kann, prüft tests/unit/gier-lage.test.ts ohne Browser.
 */
export type Stand = 'in' | 'done' | 'bust';
export interface Lage {
  /** Wessen Reihe `reihe` ist, sonst der Gastgeber. Karten ohne Nummer (`z7`), bei `bust` ist die letzte die doppelte */
  ich?: string;
  reihe: string[];
  s?: Stand;
  /** So viele Zahlen liegen bei den anderen, dazu reihum ihr Stand */
  andere?: number;
  stand?: Stand[];
  /** Nur diese Karten sind noch im Stapel, so steht die nächste fest */
  stapel?: string[];
  /** Diese Sonderkarte vergibt gerade, wer dran ist */
  ask?: string;
  /** „Nachschlag“ trifft mich, diese Sonderkarten warten */
  held?: string[];
  /** Ich bin dran, sonst die Person nach mir */
  dran?: boolean;
  /** Punkte aus den Runden davor, eine Liste geht reihum */
  sum?: number | number[];
  /** Härtefall: Namen mit 16 Zeichen, ich mit Krone, Avatar und Premium-Zeichen */
  hart?: boolean;
}

/** Setzt die Lage beim Gastgeber und verschickt sie. Jede Karte gibt es einmal */
export const stelleLage = ([l, karten]: readonly [Lage, readonly string[]]): void => {
  const s = window.__schnautz!;
  const st = s.H.st!;
  const S = st.gi!;
  const ids = st.players.map((p) => p.id);
  const ich = l.ich ?? s.App.me;
  const at = ids.indexOf(ich);
  const alle = [...karten];
  const nimm = (k: string): string => {
    const i = alle.findIndex((c) => c.startsWith(`${k}:`));
    if (i < 0) throw new Error(`${k} gibt es nicht mehr`);
    return alle.splice(i, 1)[0];
  };
  /** Zahlen, von denen am meisten übrig sind, sonst reichten sie nicht für acht */
  const zahlen = (n: number): string[] =>
    Array.from({ length: 13 }, (_, v) => `z${v}`)
      .map((k) => [k, alle.filter((c) => c.startsWith(`${k}:`)).length] as const)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k]) => nimm(k));
  const platz = (c: string[], z: Stand, pig?: string): (typeof S.P)[string] => ({
    ...{ c, s: z },
    ...(pig ? { pig } : {}),
  });
  const meine = l.reihe.filter((k) => k !== 'schwein').map(nimm);
  const bad = l.s === 'bust' ? meine.pop() : undefined;
  S.P = { [ich]: { ...platz(meine, l.s ?? 'in', l.reihe.includes('schwein') ? nimm('schwein') : undefined) } };
  if (bad) S.P[ich].bad = bad;
  const ask = l.ask ? nimm(l.ask) : undefined;
  const held = l.held?.map(nimm);
  const stapel = l.stapel?.map(nimm);
  let i = 0;
  for (const id of ids) {
    if (id === ich) continue;
    const z = l.stand?.[i++ % l.stand.length] ?? 'in';
    S.P[id] = platz(zahlen(l.andere ?? 2), z);
    if (z === 'bust') S.P[id].bad = nimm(S.P[id].c[0].split(':')[0]);
  }
  delete S.ask;
  delete S.res;
  st.turn = l.dran === false ? (at + 1) % ids.length : at;
  // Das Schwein geht nur an andere ohne Schwein (giTargets)
  const frei = ids.filter((id) => S.P[id].s === 'in' && (l.ask !== 'schwein' || (id !== ids[st.turn] && !S.P[id].pig)));
  if (ask) S.ask = { c: ask, to: frei };
  const todo: typeof S.todo = held ? [{ k: 'take', p: ich, by: ich, left: 3, held }] : [];
  Object.assign(S, { used: stapel ? alle : [], deal: [], todo, after: ids[st.turn], t: S.t + 1 });
  if (l.sum !== undefined) {
    const je = [l.sum].flat();
    S.sum = Object.fromEntries(ids.map((id, k) => [id, je[k % je.length]]));
  }
  if (l.hart) {
    st.players.forEach((p, k) => (p.name = `Maximiliane-Ros${k}`));
    S.r = 12;
    st.reigns = { gier: { win: ich, lose: ids[(at + 1) % ids.length], game: 'gier' } };
    st.players[at].cosm = { vis: true, avatar: 'narr', badge: true };
  }
  s.hostCommit();
};

export const ALLES = ['z0', 'z1', 'z2', 'z3', 'z4', 'z5', 'p2', 'p4', 'p6', 'p8', 'p10', 'mal2', 'schwein'];
/** Die Lagen zum Messen und woran man sieht, dass sie wirklich da sind */
export const LAGEN: [name: string, lage: Lage, da: string][] = [
  ['zug', { reihe: ['z5', 'z9'], andere: 3, stand: ['in', 'done', 'bust'] }, '#me [data-act=gidraw]'],
  ['voll', { reihe: ALLES, andere: 6, stand: ['in', 'done'] }, '#me .gimine.tight .gistk'],
  ['vorwahl', { reihe: ALLES, andere: 6, dran: false }, '#me [data-act=gipredraw]'],
  [
    'wahl',
    { reihe: ['z5', 'z9', 'schwein'], andere: 4, stand: ['in', 'done'], ask: 'heim' },
    '#me .actions .btn + .hint',
  ],
  ['wahl-schwein', { reihe: ['z5', 'z9', 'schwein'], andere: 5, ask: 'schwein' }, '#me .actions .hint:only-child'],
  ['nachschlag', { reihe: ALLES, andere: 5, held: ['heim', 'drei'] }, '#center .gilater .gic'],
  ['futsch', { reihe: ['z1', 'z2', 'z3', 'z4', 'z5', 'z8', 'z8'], s: 'bust', andere: 4, dran: false }, '#me .gic.bad'],
];
