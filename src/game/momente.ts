/*
 * W123: Momente einer Partie für die Herausforderungen der App (Vertrag docs/plans/2026-12-26-herausforderungen.md im
 * Swift-Repo). Gezählt wird beim Gastgeber aus dem Verlauf, außen um jeden Zug (actions.ts), nie in den Spielen. Es
 * zählt nur, was die Person selbst getan hat: `actor` hat den Zug geschickt und die KI hat nicht für sie gezogen. Was
 * erst später fertig wird (ein Angriff, eine Runde), hängt an Merkern in `m`. Am Partieende wandern die Zahlen in
 * `st.prev` und in die Zeilen des Abends, vorher steht in keiner Ansicht etwas davon.
 */
import { pIdx } from './state';
import type { LogEntry, Momente, State } from './types';

/** Wege, die am Ergebnis hängen: nur ohne KI auf dem Platz, von Anfang bis Ende */
const AM_ENDE = ['letztes', 'kein', 'hundert', 'p250', 'ruf', 'sauber'];

/** Merker, wessen Hand bei Schnautz zuletzt die KI getauscht hat */
const HAND = 'h-';
/** Merker bei Schocken und Rommé: Die KI hat in diesem Zug oder in dieser Hälfte für den Platz gespielt */
const KI = 'k-';
const HALB = 'kh-';
/** Mau-Mau: Diese Person hat in der Runde schon eine Karte gezogen */
const ZOG = 'zog-';
/** Gier: Wer dieser Person zuletzt selbst „Nachschlag“ gegeben hat, und wer in der Partie schon futsch war */
const GAB = 'gab-';
const FUTSCH = 'futsch-';
/** Klingelstreich: So schnell geklingelt zählt als `fix`, nach dem ersten Ausprobieren noch einmal prüfen */
const GL_FIX_MS = 700;
/** Rausschmiss: „Vor der Haustür“ heißt, so viele Schritte oder weniger fehlten noch bis ins Ziel */
const RA_TUER = 6;
/** Bunt: So viele Karten zieht jemand auf eine eigene Ziehkarte, und so voll war die Hand vor dem Sieg */
const BU_KETTE = 8;
const BU_VOLL = 10;
const VOLL = 'voll-';
/** Merker für ein Pasch-Endergebnis über 250, setzt paEnd (die Summe kennt nur das nachgeladene Spiel) */
export const P250 = 'p250-';

/** Eine Partie beginnt (beginGame), `at` ist der Stand des Verlaufs davor */
export const newMomente = (at: number): Momente => ({ at, n: {}, ki: [], m: {} });

/** Wessen Momente hier nicht zählen. Das Zählwerk der KI (`M.k`) kennt keinen Unterschied */
const istKi = (st: State, M: Momente, id: string): boolean => !M.alle && !!st.players[pIdx(st, id)]?.bot;

const plus = (M: Momente, id: string, weg: string, by = 1): void => {
  if (!by) return;
  const n = (M.n[id] ??= {});
  n[weg] = (n[weg] ?? 0) + by;
};

/**
 * Alles Neue im Verlauf auswerten. `actor` hat gerade gezogen, null heißt, die KI oder die Uhr war es. Was bis `vor`
 * im Verlauf stand, geschah an act() vorbei und gehört niemandem. Läuft nach jedem Zug und vor jeder neuen Runde.
 */
export function countMomente(st: State, actor: string | null, vor = 0): void {
  // Das Zählwerk der KI zuerst, am Partieende verschwindet `st.mo`
  if (st.mo?.k) zaehle(st, st.mo.k, actor, vor);
  if (st.mo) zaehle(st, st.mo, actor, vor);
}

function zaehle(st: State, M: Momente, actor: string | null, vor: number): void {
  if (st.n <= M.at) return;
  const me = actor && !istKi(st, M, actor) ? actor : null;
  for (const e of st.log) if (e.n > M.at) note(st, M, e, !!e.p && e.p === me && e.n > vor ? e.p : null);
  M.at = st.n;
  for (const p of st.players) if (istKi(st, M, p.id) && !M.ki.includes(p.id)) M.ki.push(p.id);
  if (st.phase === 'over') finish(st, M);
}

/** Ein Eintrag, `own` ist die Person dahinter, wenn sie ihn selbst ausgelöst hat */
function note(st: State, M: Momente, e: LogEntry, own: string | null): void {
  const m = M.m;
  switch (e.k) {
    // Schnautz: Wer die letzte Karte selbst geholt hat, dem gehört die Hand. Beim Austeilen gehört sie allen
    case 'round':
      for (const k of Object.keys(m)) if (k.startsWith(HAND)) delete m[k];
      return;
    case 'swap':
    case 'swapAll':
    case 'take':
      if (own) delete m[HAND + own];
      else if (e.p) m[HAND + e.p] = '1';
      return;
    case 'result': {
      const vals = st.result && 'vals' in st.result ? st.result.vals : {};
      for (const [id, v] of Object.entries(vals))
        if ((v.kind === 'schnautz' || v.kind === 'feuer') && !m[HAND + id] && !istKi(st, M, id))
          plus(M, id, v.kind === 'feuer' ? 'feuer' : 's31');
      return;
    }
    // Shithead: Eine 10 zählt nur, wenn vorher etwas lag. Wie viele Karten sie mitbringt, steht im Eintrag davor
    case 'shplay':
      m.cnt = String(e.cards.length);
      return;
    case 'shburn':
      if (own && (e.four || e.cnt > Number(m.cnt))) plus(M, own, e.four ? 'bombe' : 'verbrannt');
      return;
    // Durak: `lead` hat selbst eröffnet, `ki` heißt, die KI hat in diesem Angriff mitgeschlagen
    case 'dkattack':
      if (!e.lead) return;
      m.lead = own ?? '';
      delete m.ki;
      return;
    case 'dkdefend':
      if (!own) m.ki = '1';
      return;
    case 'dkbito':
      // Mit „Schummeln“ zählt beides nicht, sonst ließe es sich erschummeln
      if (st.rules.dk?.cheat || !e.p || m.ki || istKi(st, M, e.p)) return;
      plus(M, e.p, 'abwehr');
      if (e.cnt >= 12) plus(M, e.p, 'sechs');
      return;
    case 'dkpickup':
      if (m.lead && m.lead !== e.p && !st.rules.dk?.cheat) plus(M, m.lead, 'druck');
      return;
    // Spicker
    case 'cbcabo':
      m.ruf = own ?? '';
      return;
    case 'cbround':
      if (e.ok && m.ruf && m.ruf === e.caller) plus(M, m.ruf, 'ruf');
      delete m.ruf;
      return;
    case 'cbspy':
      if (own) plus(M, own, 'spion');
      return;
    case 'cbreset':
      if (e.p) plus(M, e.p, 'hundert');
      return;
    // Pasch: jeder Wurf einmal, nicht noch einmal, wenn schon vorher so ein Wurf lag. Ohne Anwürfeln und Stechen
    case 'paroll': {
      if (e.s || e.o) return;
      const augen = new Set(e.d);
      const weg = augen.size === 1 ? 'pasch' : augen.size === 5 && !(augen.has(1) && augen.has(6)) ? 'strasse' : '';
      // Mit „Würfe aufsparen“ fällt der Pasch dreimal so oft, dort zählt er nicht
      const leicht = weg === 'pasch' && st.rules.pa?.save;
      if (own && weg && !leicht && (e.r === 1 || m.wurf !== weg)) plus(M, own, weg);
      m.wurf = weg;
      return;
    }
    // Schocken: Warf im Zug auch die KI, gehört der Wurf niemandem (`KI`). `HALB` gilt für die ganze Hälfte
    case 'scthrow':
    case 'scturn':
    case 'scstand':
      if (!own && e.p) {
        m[KI + e.p] = '1';
        m[HALB + e.p] = '1';
      }
      return;
    case 'sclift': {
      for (const [id, c] of Object.entries(e.w)) {
        const ki = m[KI + id];
        delete m[KI + id];
        if (ki || istKi(st, M, id)) continue;
        if (c.d.every((d) => d === 1)) plus(M, id, 'aus');
        if (id === e.hi && c.n === 1 && e.m > 1) plus(M, id, 'eins');
      }
      return;
    }
    case 'schalf':
      for (const id of e.z) if (!m[HALB + id] && !istKi(st, M, id)) plus(M, id, 'rein');
      for (const k of Object.keys(m)) if (k.startsWith(HALB)) delete m[k];
      return;
    // Rommé: Erst das Ablegen gilt. Wer selbst gelegt hat, dem gehört es auch, wenn die Uhr das Ablegen erledigt
    case 'rodraw':
      delete m[KI + e.p];
      return;
    case 'rolay':
    case 'roadd':
    case 'roswap':
      if (!own) m[KI + e.p] = '1';
      return;
    case 'rodrop':
    case 'roout':
      if (m[KI + e.p] || istKi(st, M, e.p)) return;
      if (e.k === 'roout') plus(M, e.p, 'hand', e.hand ? 1 : 0);
      else {
        plus(M, e.p, 'joker', e.swap?.length ?? 0);
        plus(M, e.p, 'anlegen', e.o ?? 0);
      }
      return;
    // Mau-Mau: `lead` hat die letzte 7 selbst gelegt, `pen` ist die Ziehpflicht danach
    case 'mmdeal':
      for (const k of Object.keys(m)) delete m[k];
      return;
    case 'mmplay':
      if (!own) m[KI + e.p] = '1';
      if (!e.pen) return;
      m.lead = own ?? '';
      m.pen = String(e.pen);
      return;
    case 'mmdraw':
      // Es zählt die Pflicht, auch wenn der Stapel nicht für alle Karten reicht
      if (e.must && m.lead && Number(m.pen) >= 6) plus(M, m.lead, 'ladung');
      if (e.must) delete m.lead;
      if (!own) m[KI + e.p] = '1';
      if (e.cnt) m[ZOG + e.p] = '1';
      return;
    case 'mmforgot':
      if (e.cnt) m[ZOG + e.p] = '1';
      return;
    case 'mmout':
      if (!own) return;
      if (e.jack) plus(M, own, 'bube');
      if (!m[ZOG + own] && !m[KI + own]) plus(M, own, 'trocken');
      return;
    // Bunt: `lead` hat die letzte Ziehkarte selbst gelegt, `pen` ist die Ziehpflicht danach. Mit Händetausch oder „Wild“
    // wäre es geschenkt, dann zählt `umgedreht` nicht
    case 'budeal':
      for (const k of Object.keys(m)) delete m[k];
      return;
    case 'buplay':
      if (!e.pen) return;
      m.lead = own ?? '';
      m.pen = String(e.pen);
      return;
    case 'budraw':
    case 'buforgot':
      if ('must' in e && e.must) {
        if (m.lead && Number(m.pen) >= BU_KETTE) plus(M, m.lead, 'kette');
        delete m.lead;
      }
      if (!st.rules.bu.swap && !st.rules.bu.wild && (st.bu?.P[e.p]?.length ?? 0) >= BU_VOLL) m[VOLL + e.p] = '1';
      return;
    case 'buout':
      if (!own) return;
      if (e.four) plus(M, own, 'vier');
      if (m[VOLL + own]) plus(M, own, 'umgedreht');
      return;
    // Gier: Karten beim Austeilen hat niemand genommen, sonst zählt jede fremde Entscheidung als KI (`sauber`)
    case 'giround':
      for (const k of Object.keys(m)) if (k.startsWith(GAB)) delete m[k];
      return;
    case 'gicard':
      if (!own && !e.deal) m[KI + e.p] = '1';
      return;
    case 'gistop':
      if (!own) m[KI + e.p] = '1';
      return;
    case 'gigive': {
      const mine = own ?? (e.only && !istKi(st, M, e.p) ? e.p : null);
      if (!mine) m[KI + e.p] = '1';
      if (!e.c.startsWith('drei')) return;
      if (mine && e.to !== e.p) m[GAB + e.to] = mine;
      else delete m[GAB + e.to];
      return;
    }
    case 'gibust':
      m[FUTSCH + e.p] = '1';
      if (e.by && m[GAB + e.p] === e.by) plus(M, e.by, 'nachschlag');
      delete m[GAB + e.p];
      return;
    // Klingelstreich: Das Urteil fällt der Gastgeber, geklingelt hat aber `p`
    case 'glwin':
      if (istKi(st, M, e.p)) return;
      if (e.ms < GL_FIX_MS) plus(M, e.p, 'fix');
      if (e.pot) plus(M, e.p, 'streich');
      if (e.bare) plus(M, e.p, 'letzte');
      return;
    case 'giall':
      if (own) plus(M, own, 'sieben');
      return;
    // Rausschmiss: Hat die KI in einem Zug einmal gewürfelt oder gezogen, zählt der ganze Zug nicht. Der einzige Zug, der
    // nach drei Sekunden allein lief (`auto`), zählt, wenn die Person selbst gewürfelt hat. Jeder Moment einmal je Partie
    case 'raroll':
      if (e.o) return;
      if (e.neu) delete m[KI + e.p];
      if (!own) m[KI + e.p] = '1';
      return;
    case 'ramove':
      if (!own && !e.auto) m[KI + e.p] = '1';
      if (!e.to || m[KI + e.p] || istKi(st, M, e.p)) return;
      if (e.rest! <= RA_TUER && !M.n[e.p]?.tuer) plus(M, e.p, 'tuer');
      if (e.rache && !M.n[e.p]?.rache) plus(M, e.p, 'rache');
      if (e.cnt === 2 && !M.n[e.p]?.doppel) plus(M, e.p, 'doppel');
      return;
  }
}

/** Partie vorbei: was am Ergebnis hängt, dann alles zur Wertung der Partie und in den Abend */
function finish(st: State, M: Momente): void {
  if (!M.alle) delete st.mo;
  for (const p of st.players) {
    if (istKi(st, M, p.id) || p.away || M.ki.includes(p.id)) {
      for (const weg of AM_ENDE) delete M.n[p.id]?.[weg];
      continue;
    }
    if (st.game === 'schnautz' && st.winner === p.id && p.lives === 0) plus(M, p.id, 'letztes');
    if (st.game === 'shithead' && st.sh?.finished.includes(p.id)) plus(M, p.id, 'kein');
    if (M.m[P250 + p.id]) plus(M, p.id, 'p250');
    // Ab fünf Runden gewonnen, ohne einmal futsch zu sein, und jede Entscheidung selbst getroffen
    if (st.game === 'gier' && st.winner === p.id && (st.gi?.r ?? 0) >= 5 && !M.m[FUTSCH + p.id] && !M.m[KI + p.id])
      plus(M, p.id, 'sauber');
  }
  const mo = Object.fromEntries(Object.entries(M.n).filter(([, n]) => Object.keys(n).length));
  if (!Object.keys(mo).length) return;
  if (st.prev && !M.alle) st.prev.mo = mo;
  // Für die Party als Spielshow (a0, 26.12.2026): je Person über den Abend, noch ohne Anzeige
  for (const [id, n] of Object.entries(mo)) {
    const r = st.evening?.rows.find((x) => x.id === id);
    // Spielt die KI den Platz zu Ende, gehört ihr die Zeile, nicht der Person, die ging. Ihr eigenes Zählwerk gilt nur ihr
    if (!r || !!r.bot !== !!M.alle) continue;
    const sum = (r.mo ??= {});
    for (const [weg, x] of Object.entries(n)) sum[weg] = (sum[weg] ?? 0) + x;
  }
}
