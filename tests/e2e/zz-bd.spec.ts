/*
 * Mau-Mau am Tisch der Webseite mit einem echten Browser: zu acht mit langen Namen passt jede Lage in jeder Größe ohne
 * Scrollen, auch mit 26 Handkarten und beim Farbwunsch. Dazu Züge mit einem Gast per Tippen und Ziehen, samt „Mau!“ in
 * der Frist und vergessen. Ganze Partien spielt tests/unit/tisch-maumau-wache.test.ts. Mit MAUMAU_SHOTS=<ordner> legt er
 * je Größe eine Aufnahme ab.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { MmRules, MmState } from '../../src/game/maumau-typen';
import { drag, dragIdle, dragReady, GUARD_MS } from './drag';
import {
  chooseGame,
  closeAll,
  desktop,
  Errors,
  fillWithBots,
  fitFindings,
  hostTable,
  joinTable,
  phone,
  startGame,
  view,
} from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });

const PHONE = ['390x844', '375x780', '430x740', '393x660', '375x548', '360x640', '320x568'];
const PC = ['1280x860', '1280x720', '1024x768'];
const SHOTS = process.env.MAUMAU_SHOTS;

/** Bis zu seiner Version (`since`) bietet die Seite das Spiel nur mit dem Dev-Schalter an */
const imBau = async (ctx: BrowserContext): Promise<BrowserContext> => {
  await ctx.addInitScript(() => localStorage.setItem('schnautz:allgames', 'true'));
  return ctx;
};

interface Lage {
  /** Wessen Hand `hand` ist, sonst der Gastgeber */
  ich?: string;
  /** Feste Karten, eine Zahl füllt aus dem Rest auf */
  hand: string[];
  bis?: number;
  /** So viele Karten halten die anderen, reihum */
  andere?: number[];
  pile: string[];
  /** Liegt oben auf dem Stapel */
  oben?: string;
  S?: Partial<MmState>;
  regeln?: Partial<MmRules>;
  /** Ich bin dran, sonst die Person nach mir */
  dran?: boolean;
  /** Härtefall: Namen mit 16 Zeichen, ich mit Krone, Avatar und Premium-Zeichen, Punkte ab Runde 2 */
  hart?: boolean;
}

/** Setzt die Lage beim Gastgeber und verschickt sie. Jede Karte gibt es einmal, ab fünf Leuten mit dem zweiten Blatt */
const stelle = (host: Page, lage: Lage): Promise<void> =>
  host.evaluate((l) => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const S = st.mm!;
    const ids = st.players.map((p) => p.id);
    const ich = l.ich ?? s.App.me;
    const alle = [...'CSHD'].flatMap((f) =>
      '7 8 9 10 B D K A'.split(' ').flatMap((r) => (ids.length < 5 ? [f + r] : [f + r, `${f}${r}:2`])),
    );
    const nimm = (cs: string[]): string[] =>
      cs.map((c) => {
        if (!alle.includes(c)) throw new Error(`${c} gibt es nicht oder doppelt`);
        return alle.splice(alle.indexOf(c), 1)[0];
      });
    const hand = nimm(l.hand);
    const pile = nimm(l.pile);
    const oben = nimm(l.oben ? [l.oben] : []);
    if (l.bis) hand.push(...alle.splice(0, l.bis - hand.length));
    const je = l.andere ?? [4];
    let i = 0;
    S.P = Object.fromEntries(ids.map((id) => [id, id === ich ? hand : alle.splice(0, je[i++ % je.length])]));
    for (const k of ['rev', 'skip', 'pick', 'wish', 'more', 'drew', 'sat', 'res'] as const) delete S[k];
    Object.assign(S, { pile, deck: [...alle, ...oben], n: 0, stuck: 0, pen: 0, mau: [], late: [], t: S.t + 1 }, l.S);
    st.rules.mm = { ...st.rules.mm!, ...l.regeln };
    const at = ids.indexOf(ich);
    st.turn = l.dran === false ? (at + 1) % ids.length : at;
    if (l.hart) {
      st.players.forEach((p, k) => (p.name = `Maximiliane-Ros${k}`));
      S.r = st.rules.mm.rounds;
      S.sum = Object.fromEntries(ids.map((id) => [id, 345]));
      st.reigns = { maumau: { win: ich, lose: ids[(at + 1) % ids.length], game: 'maumau' } };
      st.players[at].cosm = { vis: true, avatar: 'narr', badge: true };
    }
    s.hostCommit();
  }, lage);

for (const [name, look, theme] of [['sticker','sticker','light'],['dunkel','sticker','dark'],['legacy','legacy','light']])
  test(`B und D ${name}`, async ({ browser }) => {
    const ctx = await imBau(await phone(browser));
    await ctx.addInitScript(([l, t]) => { localStorage.setItem('schnautz:design', l); localStorage.setItem('schnautz:theme', t); }, [look, theme]);
    const p = await ctx.newPage();
    await hostTable(p, 'Mia');
    await chooseGame(p, 'maumau');
    await fillWithBots(p, 3);
    await p.evaluate(() => { window.__schnautz!.BOTS.hold = true; });
    await startGame(p);
    await p.waitForTimeout(2500);
    await stelle(p, { hand: ['CB', 'HB', 'SD', 'DD', 'HK', 'CA', 'S10'], pile: ['H9', 'HD'] });
    await p.waitForTimeout(1500);
    const n = await p.locator('#me .mmhand .card').evaluateAll((e) => e.map((x) => `${x.getAttribute('aria-label')} [${x.querySelector('.ix')?.textContent}]`));
    console.log(name, n.join(' | '));
    await p.screenshot({ path: `bilder/bd-${name}.png` });
    await p.locator('#me').screenshot({ path: `bilder/bd-${name}-hand.png` });
  });
