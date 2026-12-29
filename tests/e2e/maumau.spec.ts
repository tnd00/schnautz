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

const S = (host: Page): Promise<MmState> => host.evaluate(() => window.__schnautz!.H.st!.mm!);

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
    for (const e of alle('#center :is(.mmwish, .mmpen, .cnt, .cap, .mmtop, .mmpile .card), #opps > .opp .tag')) {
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
    auf('#center :is(.mmwish, .mmpen)', '#center :is(.cap, .cnt), #opps > .opp');
    auf('#center .cap', '#center :is(.mmtop, .mmpile .card), #opps > .opp > .val');
    auf('#center .card', '#opps > .opp, #me');
    auf('#me .mmhand .card', '#me .actions .btn, #me .mehead .pill');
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
      !alle('#center .deck[data-k=deck] .mmtop').length ||
      !document.querySelector<HTMLElement>('#center .deck')!.offsetWidth
    )
      out.push('Stapel fehlt');
    const M = box(document.querySelector('#me')!);
    const reihen = new Set(alle('#me .mmhand .card').map((c) => c.offsetTop)).size;
    const soll = document.querySelectorAll('#me .mmhand .hbr').length + 1;
    if (reihen > soll) out.push(`Hand in ${reihen} Reihen statt ${soll}`);
    if (alle('#me .mmhand .card').some((c) => box(c).left < M.left - 1 || box(c).right > M.right + 1))
      out.push('Hand ragt aus dem Platz');
    for (const b of alle('#me .actions .btn, #me .mehead .pill')) {
      const r = document.createRange();
      r.selectNodeContents(b);
      const t = [...r.getClientRects()].filter((x) => x.width);
      if (t.some((x) => x.left < box(b).left - 1 || x.right > box(b).right + 1))
        out.push(`Beschriftung ragt hinaus: ${heisst(b)}`);
      // Unten an den Farben sitzt der Name in der Rundung, dort braucht er Luft. Eng ist nur „Diamonds“ (PW_LANG=en)
      if (b.classList.contains('mmsuit') && t.some((x) => x.left < box(b).left + 3 || x.right > box(b).right - 3))
        out.push(`Name der Farbe klebt am Rand: ${heisst(b)}`);
      // Bei den Farben steht das Zeichen über dem Namen, sonst reicht eine Zeile. Nach der Mitte, Emojis sind höher
      const mitten = t.map((x) => x.top + x.height / 2);
      if (
        !b.classList.contains('mmsuit') &&
        Math.max(...mitten) - Math.min(...mitten) > Math.min(...t.map((x) => x.height)) / 2
      )
        out.push(`Beschriftung bricht um: ${heisst(b)}`);
    }
    for (const k of alle('#opps .mmshow')) {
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
            // „Last card!“ ragt zu zweit bei 320 px 1 px in den Kasten des Namens, über der Schrift bleibt es frei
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
    { hand: ['HK', 'C10', 'D8', 'SA', 'CB'], pile: ['C7', 'S9', 'H9'], S: { rev: true } },
    '#center .cap .mmway',
  ],
  ['mau', { hand: ['HK', 'C10'], pile: ['C7', 'S9', 'H9'] }, '#me .mmbar [data-act=mmmau]'],
  ['farbe', { hand: ['HK'], pile: ['S9', 'H9', 'CB'], S: { pick: true } }, '#me .mmpick .mmmau'],
  ['ziehpflicht', { hand: ['H7', 'C10'], bis: 14, pile: ['C7', 'S7', 'D7'], S: { pen: 8 } }, '#center .mmpen'],
  ['ziehen-mau', { hand: ['H7', 'C10'], pile: ['C7', 'S7', 'D7'], S: { pen: 8 } }, '#me .mmbar [data-act=mmmau]'],
  ['wunsch', { hand: ['HK', 'C10', 'DB'], pile: ['S9', 'H9', 'CB'], S: { wish: 'D' } }, '#center .mmwish'],
  ['aussetzen', { hand: ['H8', 'C10', 'DB'], pile: ['S9', 'H9', 'C8'], S: { skip: true } }, '#me [data-act=mmsit]'],
  ['hand', { hand: ['HK'], bis: 26, pile: ['C7', 'S9', 'H9'] }, '#me .mmhand .card:nth-of-type(26)'],
];

async function tischMit(page: Page, leute = 8): Promise<void> {
  await hostTable(page, 'Tahna');
  await chooseGame(page, 'maumau');
  await fillWithBots(page, leute);
  await page.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(page);
  await expect(page.locator('#table[data-game=maumau] .mmhand .card').first()).toBeVisible({ timeout: 15_000 });
}

async function missLagen(page: Page, sizes: string[], label: string): Promise<void> {
  const zwei = (await page.locator('#opps > .opp').count()) === 1;
  for (const [name, lage, da] of LAGEN) {
    // Zu zweit sind nur 32 Karten im Spiel
    if (zwei && name === 'hand') continue;
    await stelle(page, { ...lage, hart: true, regeln: { rounds: 3, nine: true, eight: true, stack: true } });
    // Zwei andere tragen ein Etikett, sonst fehlte dieser Fall an den Kacheln
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const [a, b] = st.players.filter((p) => p.id !== s.App.me).map((p) => p.id);
      Object.assign(st.mm!, { mau: [a], sat: b });
      s.hostCommit();
    });
    // Zu zweit dreht die Neun nichts um, der Pfeil fehlt dann zu Recht
    await expect(page.locator(zwei && name === 'normal' ? '#center .cap' : da)).toBeVisible();
    await expect(page.locator('#opps > .opp .tag[data-k=call]')).toHaveCount(1);
    await miss(page, sizes, `${label}-${name}`, ['#me .actions', '#me .mmhand', '#center']);
  }
}

for (const look of ['sticker', 'legacy', 'dunkel']) {
  test(`Mau-Mau zu acht passt am Handy ohne Scrollen, in jeder Lage und mit 26 Karten [${look}]`, async ({
    browser,
  }) => {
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

test('Mau-Mau zu zweit passt am Handy ohne Scrollen, in jeder Lage', async ({ browser }) => {
  test.setTimeout(9 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await imBau(await phone(browser))).newPage(), 'handy');
  await tischMit(page, 2);
  await missLagen(page, ['390x844', '320x568'], 'zwei');
  expect(errors.list).toEqual([]);
});

test('Mau-Mau zu acht passt am PC ohne Scrollen, in jeder Lage und mit 26 Karten', async ({ browser }) => {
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
  test(`Mau-Mau: Blatt am ${ende ? 'Partieende' : 'Rundenende'} zu acht mit langen Namen, Runde ${r} von ${rounds}`, async ({
    browser,
  }) => {
    test.setTimeout(2 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await imBau(await phone(browser))).newPage(), 'handy');
    await tischMit(page);
    // Sieben Karten passen ganz in die Kachel, bei acht sind es sechs und eine Zahl
    await stelle(page, { hand: ['HK'], andere: [7, 8], pile: ['H9'], regeln: { rounds }, hart: true });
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
      st.mm!.r = r;
      const e = s.act(st, s.App.me, { type: 'mmplay', card: 'HK' });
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
      await expect(page.locator('#opps .mmshow:visible').first()).toBeVisible();
      await miss(page, ['360x640', '375x548', '390x844', '1280x860'], `reste-${rounds}`, ['#center']);
    }
    expect(errors.list).toEqual([]);
  });
}

/** Gastgeber am PC, Gast am Handy, dazu eine KI, die stillhält */
async function tischMitGast(browser: Browser, errors: Errors): Promise<{ host: Page; gast: Page; ich: string }> {
  const host = errors.watch(await (await imBau(await desktop(browser))).newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'maumau');
  await fillWithBots(host, 3);
  const gast = errors.watch(await (await imBau(await phone(browser))).newPage(), 'gast');
  await joinTable(gast, code, 'Lena');
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
  await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(host);
  await dragReady(gast);
  return { host, gast, ich: await gast.evaluate(() => window.__schnautz!.App.me) };
}

const karte = (page: Page, c: string) => page.locator(`#me .mmhand .card[data-fk="hand:${c}"]`);
const oben = (page: Page, c: string) => page.locator(`#center .mmpile .card[data-fk="pile:${c}"]`);
/** Nach einem Wechsel der Leiste schluckt sie Tipps kurz (barGuard), „Mau!“ ist davon ausgenommen */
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
  await druck(page, 'mmplay');
}
/** Die Frist beim Gastgeber mal `f`, er liest die Adresse erst, wenn sie beginnt */
const frist = (host: Page, f: number): Promise<void> =>
  host.evaluate((f) => {
    const u = new URL(location.href);
    u.searchParams.set('callms', String(f));
    history.replaceState(history.state, '', u);
  }, f);

test('Mau-Mau per Tippen mit Gast: legen, Farbe wünschen, „Mau!“ in der Frist und vergessen, fertig werden', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const { host, gast, ich } = await tischMitGast(browser, errors);
  const vergessen = (): Promise<number> =>
    host.evaluate(() => window.__schnautz!.H.st!.log.filter((e) => e.k === 'mmforgot').length);

  // Der Gastgeber legt, der Gast sieht es
  await stelle(host, { hand: ['S9', 'C8', 'DK'], pile: ['S10'] });
  await lege(host, 'S9');
  await expect(oben(gast, 'S9')).toBeVisible();

  // Der Gast legt den Buben und wünscht sich Herz, beide sehen das Schild
  await stelle(host, { ich, hand: ['CB', 'HK', 'D10'], pile: ['S9'] });
  await lege(gast, 'CB');
  await expect.poll(async () => (await S(host)).pick).toBe(true);
  await druck(gast, 'mmwishh');
  await expect.poll(async () => (await S(host)).wish).toBe('H');
  for (const p of [host, gast]) await expect(p.locator('#center .mmwish')).toContainText('Herz');

  // „Mau!“ in der Frist: Sie ist sechsmal so lang, damit Last bei GitHub den Tipp nicht zu spät ankommen lässt
  await frist(host, 6);
  await stelle(host, { ich, hand: ['HK', 'C10'], pile: ['H9'] });
  await lege(gast, 'HK');
  await expect.poll(async () => (await S(host)).late).toEqual([ich]);
  await gast.locator('#me [data-act=mmmau]').click();
  await expect.poll(async () => (await S(host)).mau).toEqual([ich]);
  const nach = await S(host);
  expect(nach.late).toEqual([]);
  expect(nach.P[ich]).toEqual(['C10']);
  expect(await vergessen()).toBe(0);
  await expect(host.locator(`#opps .opp[data-pid="${ich}"] .tag`)).toContainText('Mau!');

  // Ohne Ruf kommen nach der Frist zwei Karten dazu
  await frist(host, 0.1);
  await stelle(host, { ich, hand: ['HK', 'C10'], pile: ['H9'] });
  await lege(gast, 'HK');
  await expect.poll(async () => (await S(host)).P[ich].length).toBe(3);
  expect(await vergessen()).toBe(1);
  await expect(gast.locator('#me .mmhand .card')).toHaveCount(3);

  // Die letzte Karte beendet die Partie, beide bekommen das Blatt
  await stelle(host, { ich, hand: ['HK'], pile: ['H9'], regeln: { rounds: 1 } });
  await lege(gast, 'HK');
  await expect.poll(async () => (await view(gast))?.phase).toBe('over');
  for (const p of [host, gast]) await aufBlatt(p);
  expect((await view(host))?.winner).toBe(ich);
  expect(errors.list).toEqual([]);
});

test('Mau-Mau per Ziehen als Gast: Karte auf die Ablage, Stapel auf die Hand, gezogene Karte legen', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const { host, gast, ich } = await tischMitGast(browser, errors);
  const hand = gast.locator('#me .mmhand');
  const ablage = gast.locator('#center .mmpile');
  const zieh = async (a: Parameters<typeof drag>[1], b: Parameters<typeof drag>[2]): Promise<void> => {
    await dragIdle(gast);
    // Karten gleiten 380 ms an ihre neue Stelle
    await gast.waitForTimeout(500);
    await drag(gast, a, b);
  };
  await stelle(host, { ich, hand: ['HK', 'C10', 'D8'], pile: ['H9'] });
  await expect(karte(gast, 'HK')).toBeVisible();
  await zieh(karte(gast, 'HK'), ablage);
  await expect.poll(async () => (await S(host)).pile.at(-1)).toBe('HK');

  // Passt die gezogene Karte nicht, ist der Zug vorbei
  await stelle(host, { ich, hand: ['C10', 'D8', 'SA'], pile: ['H9'], oben: 'C7' });
  await expect(karte(gast, 'SA')).toBeVisible();
  await zieh(gast.locator('#center .mmtop'), hand);
  await expect.poll(async () => (await S(host)).P[ich]).toContain('C7');
  expect(await host.evaluate(() => window.__schnautz!.H.st!.players[window.__schnautz!.H.st!.turn].id)).not.toBe(ich);

  // Passt sie, ist sie gewählt und darf gleich auf die Ablage
  await stelle(host, { ich, hand: ['C10', 'D8', 'SA'], pile: ['H9'], oben: 'HA' });
  await expect(karte(gast, 'C7')).toHaveCount(0);
  await zieh(gast.locator('#center .mmtop'), hand);
  await expect.poll(async () => (await S(host)).drew).toBe('HA');
  await expect(karte(gast, 'HA')).toHaveClass(/\bsel\b/);
  await zieh(karte(gast, 'HA'), ablage);
  await expect.poll(async () => (await S(host)).pile.at(-1)).toBe('HA');
  expect(errors.list).toEqual([]);
});
