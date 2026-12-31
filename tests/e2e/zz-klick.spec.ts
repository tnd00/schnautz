/*
 * Bunt am Tisch der Webseite mit einem echten Browser: zu acht mit langen Namen passt jede Lage in jeder Größe ohne
 * Scrollen, auch mit 40 Handkarten, beim Farbwunsch und beim Tauschen. Dazu Züge mit einem Gast per Tippen und Ziehen,
 * samt Ruf in der Frist und vergessen. Ganze Partien spielt tests/unit/tisch-bunt-wache.test.ts. Mit
 * BUNT_SHOTS=<ordner> legt er je Größe eine Aufnahme ab.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { BuRules, BuState } from '../../src/game/bunt-typen';
import { BU_CALL as RUF_DE } from '../../src/content/texts/bunt-namen';
import { BU_CALL as RUF_EN } from '../../src/content/texts/bunt-namen.en';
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
const SHOTS = process.env.BUNT_SHOTS;
/** PW_LANG=en baut den englischen Tisch */
const [RUF, GRUEN] = process.env.PW_LANG === 'en' ? [RUF_EN, 'Green'] : [RUF_DE, 'Grün'];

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
  S?: Partial<BuState>;
  regeln?: Partial<BuRules>;
  /** Ich bin dran, sonst die Person nach mir */
  dran?: boolean;
  /** Härtefall: Namen mit 16 Zeichen, ich mit Krone, Avatar und Premium-Zeichen, Punkte ab Runde 2 */
  hart?: boolean;
}

/** Setzt die Lage beim Gastgeber und verschickt sie. Jede der 108 Karten gibt es einmal, dazu „Alles weg“ */
const stelle = (host: Page, lage: Lage): Promise<void> =>
  host.evaluate((l) => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const S = st.bu!;
    const ids = st.players.map((p) => p.id);
    const ich = l.ich ?? s.App.me;
    const alle = [...'1234'].flatMap((f) => [
      `u${f}0:0`,
      ...[...'123456789srp'].flatMap((k) => [`u${f}${k}:0`, `u${f}${k}:1`]),
    ]);
    alle.push(...[...'0123'].flatMap((n) => [`uw:${n}`, `uw4:${n}`]));
    if (l.regeln?.wild) alle.push(...[...'1234'].flatMap((f) => [...'0123'].map((n) => `u${f}a:${n}`)));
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
    for (const k of ['rev', 'pick', 'seat', 'wish', 'drew', 'sat', 'res'] as const) delete S[k];
    Object.assign(
      S,
      { pile, deck: [...alle, ...oben], n: 0, stuck: 0, pen: 0, ruf: [], late: [], eins: [], t: S.t + 1 },
      l.S,
    );
    st.rules.bu = { ...st.rules.bu!, ...l.regeln };
    const at = ids.indexOf(ich);
    st.turn = l.dran === false ? (at + 1) % ids.length : at;
    if (l.hart) {
      st.players.forEach((p, k) => (p.name = `Maximiliane-Ros${k}`));
      S.r = st.rules.bu.rounds;
      S.sum = Object.fromEntries(ids.map((id) => [id, 345]));
      st.reigns = { bunt: { win: ich, lose: ids[(at + 1) % ids.length], game: 'bunt' } };
      st.players[at].cosm = { vis: true, avatar: 'narr', badge: true };
    }
    s.hostCommit();
  }, lage);

const S = (host: Page): Promise<BuState> => host.evaluate(() => window.__schnautz!.H.st!.bu!);

/**
 * Was fitFindings nicht sieht: Schilder, Stapel und Etiketten am Kasten abgeschnitten oder aufeinander, Karten außerhalb
 * der Mitte, Hand auf den Knöpfen oder falsch umbrochen, Beschriftung breiter als ihr Knopf oder auf zwei Zeilen, eigene
 * Zeile unter der Leiste nach dem Blatt, offene Resthand breiter als ihre Kachel
 */
const tischFunde = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    const box = (e: Element): DOMRect => e.getBoundingClientRect();
    const alle = (q: string): HTMLElement[] =>
      [...document.querySelectorAll<HTMLElement>(q)].filter(
        (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden',
      );
    const heisst = (e: Element): string => `${[...e.classList].join('.')} „${e.textContent?.trim()}“`;
    const cut = (a: DOMRect, b: DOMRect): boolean =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    for (const e of alle('#center :is(.buwish, .bupen, .cnt, .cap, .butop, .bupile .card), #opps > .opp .tag')) {
      const r = box(e);
      const opp = e.closest('.opp');
      // Das Karussell schiebt Kacheln gewollt seitlich hinaus
      if (opp && (box(opp).left < 0 || box(opp).right > innerWidth)) continue;
      if (r.left < -1 || r.right > innerWidth + 1) out.push(`${heisst(e)} ragt aus dem Bild`);
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        if (getComputedStyle(a).overflowY === 'visible') continue;
        const k = box(a);
        if (r.top < k.top - 1 || r.bottom > k.bottom + 1)
          out.push(`${heisst(e)} von ${a.id || a.className} oben oder unten abgeschnitten`);
      }
    }
    const auf = (oben: string, unten: string): void => {
      for (const a of alle(oben))
        for (const b of alle(unten)) if (cut(box(a), box(b))) out.push(`${heisst(a)} liegt auf ${heisst(b)}`);
    };
    auf('#center :is(.buwish, .bupen)', '#center :is(.cap, .cnt), #opps > .opp');
    auf('#center .cap', '#center :is(.butop, .bupile .card), #opps > .opp > .val');
    // Beim Tauschen läuft der Rahmen hinter Etikett und Zahl, sonst streicht er sie durch
    for (const k of alle('#opps > .opp:has(> .bupick)')) {
      const o = box(k);
      if (o.left < 0 || o.right > innerWidth) continue;
      for (const e of k.querySelectorAll<HTMLElement>(':scope > :is(.tag, .val)'))
        if (Number(getComputedStyle(e).zIndex) <= Number(getComputedStyle(k.querySelector('.bupick')!).zIndex))
          out.push(`Rahmen läuft über ${heisst(e)}`);
    }
    auf('#center .card', '#opps > .opp, #me');
    auf('#me .buhand .card', '#me .actions .btn, #me .mehead .pill');
    auf('#me .mehead .pill', '.fab');
    auf('.peek', '#me .mehead');
    const C = box(document.querySelector('#center')!);
    for (const c of alle('#center .card')) {
      const r = box(c);
      if (r.top < C.top || r.bottom > C.bottom || r.left < C.left || r.right > C.right)
        out.push(`${heisst(c)} ragt aus der Mitte`);
      if (c.offsetWidth < 40) out.push(`${heisst(c)} nur ${c.offsetWidth} px breit`);
    }
    // Ohne Karten im Stapel stünde dort „leer“, hier hat er immer welche
    if (
      !alle('#center .deck[data-k=deck] .butop').length ||
      !document.querySelector<HTMLElement>('#center .deck')!.offsetWidth
    )
      out.push('Stapel fehlt');
    const M = box(document.querySelector('#me')!);
    const reihen = new Set(alle('#me .buhand .card').map((c) => c.offsetTop)).size;
    const soll = document.querySelectorAll('#me .buhand .hbr').length + 1;
    if (reihen > soll) out.push(`Hand in ${reihen} Reihen statt ${soll}`);
    if (alle('#me .buhand .card').some((c) => box(c).left < M.left - 1 || box(c).right > M.right + 1))
      out.push('Hand ragt aus dem Platz');
    for (const b of alle('#me .actions .btn, #me .mehead .pill')) {
      const r = document.createRange();
      r.selectNodeContents(b);
      const t = [...r.getClientRects()].filter((x) => x.width);
      if (t.some((x) => x.left < box(b).left - 1 || x.right > box(b).right + 1))
        out.push(`Beschriftung ragt hinaus: ${heisst(b)}`);
      // Unten an den Farben sitzt der Name in der Rundung, dort braucht er Luft. Eng ist „Yellow“ (PW_LANG=en)
      if (b.classList.contains('bucolor') && t.some((x) => x.left < box(b).left + 3 || x.right > box(b).right - 3))
        out.push(`Name der Farbe klebt am Rand: ${heisst(b)}`);
      // Bei den Farben steht das Zeichen über dem Namen, sonst reicht eine Zeile. Nach der Mitte, Emojis sind höher
      const mitten = t.map((x) => x.top + x.height / 2);
      if (
        !b.classList.contains('bucolor') &&
        Math.max(...mitten) - Math.min(...mitten) > Math.min(...t.map((x) => x.height)) / 2
      )
        out.push(`Beschriftung bricht um: ${heisst(b)}`);
    }
    for (const k of alle('#opps .bushow')) {
      const o = box(k.closest('.opp')!);
      if (o.left < 0 || o.right > innerWidth) continue;
      if (k.children.length !== 7) out.push(`Resthand mit ${k.children.length} Teilen`);
      // Mit offsetLeft, die Kachel ist leicht gedreht
      for (const x of k.querySelectorAll<HTMLElement>(':scope > *')) {
        const l = x.offsetLeft - (x.offsetParent === k ? 0 : k.offsetLeft);
        if (l < -0.5 || l + x.offsetWidth > k.clientWidth + 0.5)
          out.push(`${heisst(x)} bei ${l} bis ${l + x.offsetWidth} von ${k.clientWidth}`);
      }
    }
    return out;
  });

/** Misst in allen Größen. Unter Last dauert das Einpassen länger, erst was nach 3 s noch da ist, zählt */
async function miss(page: Page, sizes: string[], label: string, keys: string[]): Promise<void> {
  for (const s of sizes) {
    const [width, height] = s.split('x').map(Number);
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(450);
    let last: string[] = [];
    await expect
      .poll(
        async () =>
          (last = [...(await fitFindings(page, keys)), ...(await tischFunde(page))].filter(
            // „Last one!“ ragt zu zweit bei 320 px 1 px in den Kasten des Namens, über der Schrift bleibt es frei
            (f) => !/^Überlappung Etikett .* Name .* \d+x1 px$/.test(f),
          )),
        { timeout: 3000 },
      )
      .toEqual([])
      .catch(() => undefined);
    if (SHOTS || last.length) {
      const body = await page.screenshot(SHOTS ? { path: `${SHOTS}/${label}-${s}.png` } : {});
      if (last.length) await test.info().attach(`${label}-${s}`, { body, contentType: 'image/png' });
    }
    expect.soft(last, `${label} ${s}`).toEqual([]);
  }
}

/** Die Lagen zum Messen und woran man sieht, dass sie wirklich da sind. Niemand steht in `late`, sonst zahlt er bald */
const LAGEN: [name: string, lage: Lage, da: string][] = [
  [
    'normal',
    { hand: ['u27:0', 'u13:0', 'u4s:0', 'u35:0', 'uw:0'], pile: ['u18:0', 'u28:0', 'u2r:0'], S: { rev: true } },
    '#center .cap .buway',
  ],
  ['ruf', { hand: ['u27:0', 'u13:0'], pile: ['u18:0', 'u28:0', 'u2r:0'] }, '#me .bubar [data-act=buruf]'],
  ['farbe', { hand: ['u27:0'], pile: ['u28:0', 'u2r:0', 'uw:0'], S: { pick: true } }, '#me .bucolors .buruf'],
  ['ziehpflicht', { hand: ['u2p:0', 'u13:0'], bis: 14, pile: ['u18:0', 'u1p:0'], S: { pen: 8 } }, '#center .bupen'],
  ['ziehen-ruf', { hand: ['u2p:0', 'u13:0'], pile: ['u18:0', 'u1p:0'], S: { pen: 8 } }, '#me .bubar [data-act=buruf]'],
  ['wunsch', { hand: ['u27:0', 'u13:0', 'uw:1'], pile: ['u28:0', 'uw4:0'], S: { wish: 2 } }, '#center .buwish'],
  [
    'tausch',
    { hand: ['u27:0', 'u13:0', 'uw:1'], pile: ['u28:0', 'u17:0'], S: { seat: true } },
    '#opps .opp .bupick:visible',
  ],
  // „Alles weg“ in jeder Farbe, passend und blass, darunter liegt, was mitging
  [
    'wild',
    {
      ...{ hand: ['u1a:0', 'u2a:0', 'u3a:0', 'u4a:0', 'u27:0', 'u13:0', 'uw:1'], pile: ['u38:0', 'u3s:0', 'u36:0'] },
      ...{ bis: 14, regeln: { wild: true } },
    },
    '#me .buhand .card[data-fk="hand:u4a:0"]',
  ],
  ['hand-7', { hand: ['u27:0'], bis: 7, pile: ['u18:0', 'u2r:0'] }, '#me .buhand .card:nth-of-type(7)'],
  ['hand-20', { hand: ['u27:0'], bis: 20, pile: ['u18:0', 'u2r:0'] }, '#me .buhand .card:nth-of-type(20)'],
  ['hand-26', { hand: ['u27:0'], bis: 26, pile: ['u18:0', 'u2r:0'] }, '#me .buhand .card:nth-of-type(26)'],
  // Zu acht bleiben den anderen genug Karten, zu zweit auch
  ['hand-40', { hand: ['u27:0'], bis: 40, pile: ['u18:0', 'u2r:0'] }, '#me .buhand .card:nth-of-type(40)'],
];

async function tischMit(page: Page, leute = 8): Promise<void> {
  await hostTable(page, 'Tahna');
  await chooseGame(page, 'bunt');
  await fillWithBots(page, leute);
  await page.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(page);
  await expect(page.locator('#table[data-game=bunt] .buhand .card').first()).toBeVisible({ timeout: 15_000 });
}

async function missLagen(page: Page, sizes: string[], label: string): Promise<void> {
  const zwei = (await page.locator('#opps > .opp').count()) === 1;
  for (const [name, lage, da] of LAGEN) {
    await stelle(page, {
      ...lage,
      hart: true,
      regeln: { rounds: 3, stack: true, swap: true, wild: false, ...lage.regeln },
    });
    // Zwei andere tragen ein Etikett, sonst fehlte dieser Fall an den Kacheln
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const [a, b] = st.players.filter((p) => p.id !== s.App.me).map((p) => p.id);
      // Eine lässt sich erwischen
      Object.assign(st.bu!, { ruf: [a], sat: b, late: [b], eins: [b] });
      s.hostCommit();
    });
    // Zu zweit gibt es keine Richtung, der Pfeil fehlt dann zu Recht
    await expect(page.locator(zwei && name === 'normal' ? '#center .cap' : da).first()).toBeVisible();
    await expect(page.locator('#opps > .opp .tag[data-k=call]')).toHaveCount(1);
    await miss(page, sizes, `${label}-${name}`, ['#me .actions', '#me .buhand', '#center']);
  }
}

for (const look of ['sticker', 'legacy', 'dunkel']) {
  test(`Bunt zu acht passt am Handy ohne Scrollen, in jeder Lage und mit 40 Karten [${look}]`, async ({ browser }) => {
    test.setTimeout(4 * 60_000);
    const errors = new Errors();
    const ctx = await imBau(await phone(browser));
    await ctx.addInitScript((l) => {
      localStorage.setItem('schnautz:design', JSON.stringify(l === 'dunkel' ? 'sticker' : l));
      if (l === 'dunkel') localStorage.setItem('schnautz:theme', '"dark"');
    }, look);
    const page = errors.watch(await ctx.newPage(), 'handy');
    await tischMit(page);
    await missLagen(page, PHONE, `handy-${look}`);
    expect(errors.list).toEqual([]);
  });
}

test('Bunt zu zweit passt am Handy ohne Scrollen, in jeder Lage', async ({ browser }) => {
  test.setTimeout(9 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await imBau(await phone(browser))).newPage(), 'handy');
  await tischMit(page, 2);
  await missLagen(page, ['390x844', '320x568'], 'zwei');
  expect(errors.list).toEqual([]);
});

test('Bunt zu acht passt am PC ohne Scrollen, in jeder Lage und mit 40 Karten', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await imBau(await desktop(browser))).newPage(), 'pc');
  await tischMit(page);
  await missLagen(page, PC, 'pc');
  expect(errors.list).toEqual([]);
});

type Gesehen = { alle: string[]; beides: string[] };
const blatt = (page: Page) => page.locator('#overlay .paper.result');
/** Ein Tipp überspringt die Zeremonie */
const aufBlatt = (page: Page): Promise<void> =>
  expect(async () => {
    if (!(await blatt(page).isVisible())) await page.mouse.click(5, 5);
    await expect(blatt(page)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 40_000 });

for (const [rounds, r] of [
  [3, 1],
  [1, 1],
  [3, 3],
]) {
  const ende = r === rounds;
  test(`Bunt: Blatt am ${ende ? 'Partieende' : 'Rundenende'} zu acht mit langen Namen, Runde ${r} von ${rounds}`, async ({
    browser,
  }) => {
    test.setTimeout(2 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await imBau(await phone(browser))).newPage(), 'handy');
    await tischMit(page);
    // Sieben Karten passen ganz in die Kachel, bei acht sind es sechs und eine Zahl
    await stelle(page, { hand: ['u27:0'], andere: [7, 8], pile: ['u28:0'], regeln: { rounds }, hart: true });
    await page.evaluate((r) => {
      // Merkt sich jede Meldung, die zugleich mit dem Blatt dasteht, ohne Würfe der KI (merkMeldungen)
      window.__schnautz!.BOTS.tossAll = Infinity;
      const M: Gesehen = ((window as unknown as { __m: Gesehen }).__m = { alle: [], beides: [] });
      new MutationObserver(() => {
        for (const m of document.querySelectorAll('#fly .mid:not(.out), #announce .ann:not(.out)')) {
          const t = m.textContent?.trim();
          if (!t) continue;
          if (!M.alle.includes(t)) M.alle.push(t);
          if (document.querySelector('#overlay .paper.result') && !M.beides.includes(t)) M.beides.push(t);
        }
      }).observe(document.body, { childList: true, subtree: true });
      const s = window.__schnautz!;
      const st = s.H.st!;
      st.bu!.r = r;
      const e = s.act(st, s.App.me, { type: 'buplay', card: 'u27:0' });
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
      // Wie ein langsames Gerät: Kleine Meldungen kommen erst, wenn das Zeichnen fertig ist
      for (const bis = performance.now() + 900; performance.now() < bis;);
    }, r);
    expect((await view(page))?.phase).toBe(ende ? 'over' : 'end');
    if (!ende) {
      // Erst die Meldung, dann das Blatt, nie beides
      await expect(blatt(page)).toBeVisible({ timeout: 8000 });
      await page.waitForTimeout(2000);
      const m = await page.evaluate(() => (window as unknown as { __m: Gesehen }).__m);
      expect(m.alle, 'keine kleine Meldung gesehen').toContainEqual(
        expect.stringMatching(/keine Karten mehr|out of cards/),
      );
      expect(m.beides, `gesehen: ${m.alle.join(' | ')}`).toEqual([]);
      // Sonst beginnt beim Messen auf einem langsamen Rechner schon die nächste Runde
      await page.evaluate(() => void (window.__schnautz!.H.st!.phase = 'over'));
    }
    await aufBlatt(page);
    await miss(page, ['390x844', '375x548', '360x640'], `blatt-${rounds}-${r}`, ['#overlay .paper.result']);
    // Nach einer Runde liefe hier schon die Uhr zur nächsten
    if (ende) {
      await page.locator('#overlay [data-act=peek]').click();
      // Die erste Kachel kann im Karussell gerade außerhalb liegen
      await expect(page.locator('#opps .bushow:visible').first()).toBeVisible();
      await miss(page, ['360x640', '375x548', '390x844', '1280x860'], `reste-${rounds}`, ['#center']);
    }
    expect(errors.list).toEqual([]);
  });
}

/** Gastgeber am PC, Gast am Handy, dazu eine KI, die stillhält */
async function tischMitGast(browser: Browser, errors: Errors): Promise<{ host: Page; gast: Page; ich: string }> {
  const host = errors.watch(await (await imBau(await desktop(browser))).newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'bunt');
  await fillWithBots(host, 3);
  const gast = errors.watch(await (await imBau(await phone(browser))).newPage(), 'gast');
  await joinTable(gast, code, 'Lena');
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
  await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(host);
  await dragReady(gast);
  return { host, gast, ich: await gast.evaluate(() => window.__schnautz!.App.me) };
}

const karte = (page: Page, c: string) => page.locator(`#me .buhand .card[data-fk="hand:${c}"]`);
const oben = (page: Page, c: string) => page.locator(`#center .bupile .card[data-fk="pile:${c}"]`);
/** Nach einem Wechsel der Leiste schluckt sie Tipps kurz (barGuard), der Ruf ist davon ausgenommen */
async function druck(page: Page, act: string): Promise<void> {
  const b = page.locator(`#me [data-act=${act}]`);
  await expect(b).toBeVisible();
  await dragIdle(page);
  await page.waitForTimeout(GUARD_MS + 50);
  await b.click();
}
/** Karte antippen und mit „Legen“ spielen */
async function lege(page: Page, c: string): Promise<void> {
  await expect(karte(page, c)).toBeVisible();
  await dragIdle(page);
  await karte(page, c).click();
  await expect(karte(page, c)).toHaveClass(/\bsel\b/);
  await druck(page, 'buplay');
}
/** Die Frist beim Gastgeber mal `f`, er liest die Adresse erst, wenn sie beginnt */
const frist = (host: Page, f: number): Promise<void> =>
  host.evaluate((f) => {
    const u = new URL(location.href);
    u.searchParams.set('callms', String(f));
    history.replaceState(history.state, '', u);
  }, f);

test('Bunt per Tippen mit Gast: legen, Farbe wünschen, tauschen, Ruf in der Frist und vergessen, fertig werden', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const { host, gast, ich } = await tischMitGast(browser, errors);
  const vergessen = (): Promise<number> =>
    host.evaluate(() => window.__schnautz!.H.st!.log.filter((e) => e.k === 'buforgot').length);

  // Der Gastgeber legt, der Gast sieht es
  await stelle(host, { hand: ['u19:0', 'u23:0', 'u34:0'], pile: ['u15:0'] });
  await lege(host, 'u19:0');
  await expect(oben(gast, 'u19:0')).toBeVisible();

  // Der Gast legt die Farbwahl und wünscht sich Grün, beide sehen das Schild
  await stelle(host, { ich, hand: ['uw:0', 'u27:0', 'u31:0'], pile: ['u19:0'] });
  await lege(gast, 'uw:0');
  await expect.poll(async () => (await S(host)).pick).toBe(true);
  await druck(gast, 'buwishc');
  await expect.poll(async () => (await S(host)).wish).toBe(3);
  for (const p of [host, gast]) await expect(p.locator('#center .buwish')).toContainText(GRUEN);

  // „Alles weg“ beim Gast: Beide sehen drei gelbe Karten einzeln unter sie fliegen, Schwarz und Rot bleiben
  await stelle(host, {
    ...{ ich, hand: ['u2a:0', 'u27:0', 'u2s:0', 'u2p:0', 'u13:0', 'uw:0'], pile: ['u25:0'] },
    regeln: { wild: true, swap: false },
  });
  for (const p of [host, gast])
    await p.evaluate(() => {
      const w = window as unknown as { fluege: [string, number][] };
      w.fluege = [];
      const echt = Element.prototype.animate;
      Element.prototype.animate = function (k, o) {
        const fk = (this as HTMLElement).dataset?.fk;
        if (fk?.startsWith('pile:')) w.fluege.push([fk, typeof o === 'object' ? Number(o.delay ?? 0) : 0]);
        return echt.call(this, k, o);
      };
    });
  await lege(gast, 'u2a:0');
  await expect.poll(async () => (await S(host)).P[ich]).toEqual(['u13:0', 'uw:0']);
  for (const p of [host, gast]) {
    await expect(oben(p, 'u2a:0')).toBeVisible();
    const fluege = (): Promise<[string, number][]> =>
      p.evaluate(() => (window as unknown as { fluege: [string, number][] }).fluege);
    await expect.poll(async () => (await fluege()).length).toBe(4);
    expect((await fluege()).sort((a, b) => a[1] - b[1])).toEqual([
      ['pile:u2a:0', 0],
      ['pile:u27:0', 70],
      ['pile:u2s:0', 140],
      ['pile:u2p:0', 210],
    ]);
  }

  // Nach einer 7 tippt der Gast auf den Platz des Gastgebers, die Hände wechseln. Der Gastgeber hält vier Karten
  await stelle(host, { ich, hand: ['u17:0', 'u31:0', 'u32:0'], pile: ['u19:0'], regeln: { swap: true, wild: false } });
  await lege(gast, 'u17:0');
  await expect.poll(async () => (await S(host)).seat).toBe(true);
  const ziel = await host.evaluate(() => window.__schnautz!.App.me);
  await dragIdle(gast);
  await gast.waitForTimeout(GUARD_MS + 50);
  await gast.locator(`#opps .bupick[data-to="${ziel}"]`).click();
  await expect.poll(async () => [...(await S(host)).P[ziel]].sort()).toEqual(['u31:0', 'u32:0']);
  await expect(gast.locator('#me .buhand .card')).toHaveCount(4);

  // Ruf in der Frist: Sie ist sechsmal so lang, damit Last bei GitHub den Tipp nicht zu spät ankommen lässt
  await frist(host, 6);
  await stelle(host, { ich, hand: ['u27:0', 'u13:0'], pile: ['u28:0'], regeln: { swap: false } });
  await lege(gast, 'u27:0');
  await expect.poll(async () => (await S(host)).late).toEqual([ich]);
  await gast.locator('#me [data-act=buruf]').click();
  await expect.poll(async () => (await S(host)).ruf).toEqual([ich]);
  const nach = await S(host);
  expect(nach.late).toEqual([]);
  expect(nach.P[ich]).toEqual(['u13:0']);
  expect(await vergessen()).toBe(0);
  await expect(host.locator(`#opps .opp[data-pid="${ich}"] .tag`)).toContainText(RUF);

  // Ohne Ruf steht beim Gastgeber nach der Frist „Erwischen!“ am Platz, ein Tipp kostet den Gast zwei Karten
  await frist(host, 0.1);
  await stelle(host, { ich, hand: ['u27:0', 'u13:0'], pile: ['u28:0'], regeln: { catch: true } });
  await lege(gast, 'u27:0');
  await expect(host.locator('#me [data-act="bucatch"]')).toBeVisible();
  const wer = `#opps [data-act="bucatch"][data-to="${ich}"]`;
  const stand = () => host.evaluate(() => { const st = window.__schnautz!.H.st!; return JSON.stringify({ t: st.bu!.t, late: st.bu!.late, eins: st.bu!.eins, ruf: st.bu!.ruf, n: Object.values(st.bu!.P).map((h) => h.length), turn: st.players[st.turn]?.id, log: st.log.slice(-6), drag: document.documentElement.className, body: document.body.className, view: document.getAnimations().filter((x) => String((x.effect as KeyframeEffect)?.pseudoElement).includes('view-transition')).length }); });
  console.log('VOR', await stand());
  await host.locator(wer).click({ timeout: 6000 }).catch(async (e) => { console.log('FEHLT', String(e).slice(0, 900), await stand()); throw e; });
  console.log('NACH', await stand());
  await expect.poll(async () => (await S(host)).P[ich].length).toBe(3);
  expect(await vergessen()).toBe(1);
  await expect(gast.locator('#me .buhand .card')).toHaveCount(3);
  await expect(host.locator('[data-act="bucatch"]')).toHaveCount(0);

  // Ist „Erwischen“ aus, kommen sie nach der Frist von selbst
  await stelle(host, { ich, hand: ['u27:0', 'u13:0'], pile: ['u28:0'], regeln: { catch: false } });
  await lege(gast, 'u27:0');
  await expect.poll(async () => (await S(host)).P[ich].length).toBe(3);
  expect(await vergessen()).toBe(2);
  await expect(gast.locator('#me .buhand .card')).toHaveCount(3);

  // Die letzte Karte beendet die Partie, beide bekommen das Blatt
  await stelle(host, { ich, hand: ['u27:0'], pile: ['u28:0'], regeln: { rounds: 1 } });
  await lege(gast, 'u27:0');
  await expect.poll(async () => (await view(gast))?.phase).toBe('over');
  for (const p of [host, gast]) await aufBlatt(p);
  expect((await view(host))?.winner).toBe(ich);
  expect(errors.list).toEqual([]);
});

test('Bunt per Ziehen als Gast: Karte auf die Ablage, Stapel auf die Hand, gezogene Karte legen', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const { host, gast, ich } = await tischMitGast(browser, errors);
  const hand = gast.locator('#me .buhand');
  const ablage = gast.locator('#center .bupile');
  const zieh = async (a: Parameters<typeof drag>[1], b: Parameters<typeof drag>[2]): Promise<void> => {
    await dragIdle(gast);
    // Karten gleiten 380 ms an ihre neue Stelle
    await gast.waitForTimeout(500);
    await drag(gast, a, b);
  };
  await stelle(host, { ich, hand: ['u27:0', 'u36:0', 'u41:0'], pile: ['u28:0'] });
  await expect(karte(gast, 'u27:0')).toBeVisible();
  await zieh(karte(gast, 'u27:0'), ablage);
  await expect.poll(async () => (await S(host)).pile.at(-1)).toBe('u27:0');

  // Passt die gezogene Karte nicht, ist der Zug vorbei
  await stelle(host, { ich, hand: ['u36:0', 'u41:0', 'u3s:0'], pile: ['u28:0'], oben: 'u13:0' });
  await expect(karte(gast, 'u3s:0')).toBeVisible();
  await zieh(gast.locator('#center .butop'), hand);
  await expect.poll(async () => (await S(host)).P[ich]).toContain('u13:0');
  expect(await host.evaluate(() => window.__schnautz!.H.st!.players[window.__schnautz!.H.st!.turn].id)).not.toBe(ich);

  // Passt sie, ist sie gewählt und darf gleich auf die Ablage
  await stelle(host, { ich, hand: ['u36:0', 'u41:0', 'u3s:0'], pile: ['u28:0'], oben: 'u22:0' });
  await expect(karte(gast, 'u13:0')).toHaveCount(0);
  await zieh(gast.locator('#center .butop'), hand);
  await expect.poll(async () => (await S(host)).drew).toBe('u22:0');
  await expect(karte(gast, 'u22:0')).toHaveClass(/\bsel\b/);
  await zieh(karte(gast, 'u22:0'), ablage);
  await expect.poll(async () => (await S(host)).pile.at(-1)).toBe('u22:0');
  expect(errors.list).toEqual([]);
});
