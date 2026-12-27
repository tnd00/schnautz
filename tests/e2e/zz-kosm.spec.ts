/*
 * Nur für den Prüfzweig pruef/kosm-spiele: Rommé, Schocken und Durak mit Schummeln in allen Designs, Decks und Rücken.
 * Je Lage und Größe ein Bild und eine Messung (Schrift gegen Untergrund aus Pixeln). Jedes Bild entsteht erst, wenn
 * html die gewünschte Kosmetik trägt. Ergebnis in bilder/<name>.png und bilder/<look>-<spiel>.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { chooseGame, closeAll, Errors, fillWithBots, fitFindings, hostTable, startGame, waitForPhase } from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
mkdirSync('bilder', { recursive: true });

interface Look {
  design: string;
  theme: string;
  deck: string;
  kd?: string;
  kr?: string;
}
const kd = (name: string, theme: string, kr: string): Look => ({
  design: 'sticker',
  theme,
  deck: 'vinyl',
  kd: name,
  kr,
});
const LOOKS: Record<string, Look> = {
  hell: { design: 'sticker', theme: 'light', deck: 'vinyl' },
  dunkel: { design: 'sticker', theme: 'dark', deck: 'vinyl' },
  legacy: { design: 'legacy', theme: 'light', deck: 'classic' },
  hellklassisch: { design: 'sticker', theme: 'light', deck: 'classic' },
  dunkelklassisch: { design: 'sticker', theme: 'dark', deck: 'classic' },
  legacyvinyl: { design: 'legacy', theme: 'light', deck: 'vinyl' },
  neon: kd('neon', 'dark', 'streifen'),
  kreide: kd('kreide', 'dark', 'punkte'),
  strand: kd('strand', 'light', 'wellen'),
  weltall: kd('weltall', 'dark', 'glitzer'),
  arcade: kd('arcade', 'dark', 'raster'),
  abendstrand: kd('abendstrand', 'dark', 'picknick'),
  gold: kd('gold', 'dark', 'rosegold'),
};
const WURF = ['holz', 'glas', 'pastell', 'leucht', 'marmor', 'eis'];
const PHONE = ['390x844', '375x548'];
const PC = '1280x860';

async function seite(browser: Browser, l: Look, errors: Errors, motion: 'reduce' | 'no-preference'): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: motion,
  });
  await ctx.addInitScript(
    (o) => {
      localStorage.setItem('schnautz:dev', 'true');
      for (const [k, v] of Object.entries(o)) localStorage.setItem(`schnautz:${k}`, JSON.stringify(v));
    },
    { ...l } as Record<string, string>,
  );
  return errors.watch(await ctx.newPage(), 'seite');
}

/** Bricht ab, wenn die Kosmetik nicht ankam: Ein Bild im falschen Design beweist nichts */
async function belegt(page: Page, l: Look): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const d = document.documentElement.dataset;
        const wait = getComputedStyle(document.querySelector('#table')!).visibility;
        return [d.look, d.theme ?? 'light', d.deck, d.kd ?? '', d.kr ?? '', wait].join('|');
      }),
    )
    .toBe([l.design, l.theme, l.deck, l.kd ?? '', l.kr ?? '', 'visible'].join('|'));
}

interface Mess {
  t: string;
  cls: string;
  r: number;
  min: number;
  px: number;
}

/** Schrift gegen das, was darunter liegt: ein Bild ohne Schrift, dann je Text das schlechteste Zehntel der Punkte */
async function kontrast(page: Page): Promise<Mess[]> {
  const list = await page.evaluate(() => {
    const out: {
      t: string;
      cls: string;
      x: number;
      y: number;
      w: number;
      h: number;
      c: string;
      op: number;
      px: number;
      big: boolean;
    }[] = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode;
      const t = (n.textContent ?? '').trim();
      const el = n.parentElement!;
      if (!t || !el.closest('#scr-game, #announce, #fly') || el.closest('.side, [hidden], script, style')) continue;
      if (/\p{Emoji_Presentation}/u.test(t)) continue;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || parseFloat(s.fontSize) < 1) continue;
      const g = document.createRange();
      g.selectNodeContents(n);
      const r = g.getBoundingClientRect();
      if (r.width < 2 || r.height < 5 || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight)
        continue;
      // Verdeckt von einer anderen Karte oder einem Fenster zählt nicht
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (top && !top.contains(el) && !el.contains(top)) continue;
      // Karten liegen übereinander: Nur was ganz auf der eigenen Karte liegt, zählt
      const karte = el.closest('.card');
      const ecken = [r.left + 1, r.right - 1].flatMap((x) => [r.top + 1, r.bottom - 1].map((y) => [x, y] as const));
      if (karte && ecken.some(([x, y]) => document.elementFromPoint(x, y)?.closest('.card') !== karte)) continue;
      let op = 1;
      for (let e: Element | null = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
      if (op < 0.05) continue;
      const px = parseFloat(s.fontSize);
      out.push({
        t: t.slice(0, 40),
        cls: `${el.tagName.toLowerCase()}.${el.className} < ${el.parentElement?.className ?? ''}`,
        ...{ x: r.x, y: r.y, w: r.width, h: r.height, c: s.color, op, px },
        big: px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700),
      });
    }
    return out;
  });
  const tag = await page.addStyleTag({
    content:
      '#scr-game *, #announce *, #fly * { color: transparent !important; text-shadow: none !important; -webkit-text-stroke-color: transparent !important }',
  });
  const png = (await page.screenshot({ type: 'png', animations: 'disabled' })).toString('base64');
  await tag.evaluate((e) => (e as Element).remove());
  // Nicht über data: laden, die CSP des Baus ließe es womöglich nicht zu
  return page.evaluate(
    async ([b64, L]) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const img = await createImageBitmap(new Blob([bin], { type: 'image/png' }));
      const k = img.width / innerWidth;
      const x = new OffscreenCanvas(img.width, img.height).getContext('2d', { willReadFrequently: true })!;
      x.drawImage(img, 0, 0);
      const f = (c: number): number => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const lum = (p: number[]): number => 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]);
      const one = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
      return L.map((e) => {
        one.clearRect(0, 0, 1, 1);
        one.fillStyle = e.c;
        one.fillRect(0, 0, 1, 1);
        const q = one.getImageData(0, 0, 1, 1).data;
        const al = (q[3] / 255) * e.op;
        const d = x.getImageData(
          Math.round(e.x * k),
          Math.round(e.y * k),
          Math.max(1, Math.round(e.w * k)),
          Math.max(1, Math.round(e.h * k)),
        ).data;
        const rs: number[] = [];
        for (let i = 0; i < d.length; i += 4 * 5) {
          const bg = [d[i], d[i + 1], d[i + 2]];
          const [a, b] = [lum(bg), lum(bg.map((c, j) => c * (1 - al) + q[j] * al))].sort((m, n) => n - m);
          rs.push((a + 0.05) / (b + 0.05));
        }
        rs.sort((a, b) => a - b);
        return { t: e.t, cls: e.cls, r: +rs[Math.floor(rs.length / 10)].toFixed(2), min: e.big ? 3 : 4.5, px: e.px };
      });
    },
    [png, list] as const,
  );
}

type Bericht = Record<string, { texte: number; schwach: Mess[]; passt: string[] }>;

async function bild(page: Page, l: Look, name: string, size: string, B: Bericht, mess = true): Promise<void> {
  const [width, height] = size.split('x').map(Number);
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(450);
  await belegt(page, l);
  await page.screenshot({ path: `bilder/${name}-${size}.png`, animations: 'disabled' });
  if (!mess) return;
  const m = await kontrast(page);
  B[`${name}-${size}`] = { texte: m.length, schwach: m.filter((x) => x.r < x.min), passt: await fitFindings(page) };
}

/** Jeder andere Platz bekommt eigene Karten oder Würfel, ich behalte die des Geräts */
const plaetze = (page: Page, art: 'karten' | 'wuerfel', namen: string[]): Promise<void> =>
  page.evaluate(
    ([art, namen]) => {
      const s = window.__schnautz!;
      let i = 0;
      for (const p of s.H.st!.players) if (p.id !== s.App.me) p.cosm = { vis: true, [art]: namen[i++ % namen.length] };
      s.hostCommit();
    },
    [art, namen] as const,
  );

async function tisch(page: Page, game: 'romme' | 'schocken' | 'durak', n: number): Promise<void> {
  await hostTable(page, 'Tahna');
  await chooseGame(page, game);
  await fillWithBots(page, n);
  await page.evaluate((game) => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    s.BOTS.hold = true;
    if (game === 'durak') st.rules.dk = { ...st.rules.dk!, cheat: true };
    st.players.forEach((p, i) => p.id !== s.App.me && i % 3 === 1 && (p.name = 'Maximiliane-Rosa'));
    s.hostCommit();
  }, game);
  await startGame(page);
  await waitForPhase(page, ['play']);
  await page.waitForTimeout(1500);
}

/* ---------- Rommé ---------- */

/** `voll`: 18 Figuren, zwei mit Joker, eine davon noch vorläufig, Joker auf Hand und Ablage. `hand`: 20 Handkarten */
const romme = (page: Page, fall: 'voll' | 'hand' | 'leer'): Promise<void> =>
  page.evaluate((fall) => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const S = st.ro!;
    const me = s.App.me;
    const ids = st.players.map((p) => p.id);
    const R = 'A 2 3 4 5 6 7 8 9 10 B D K'.split(' ');
    const alle = [...'CSHD'].flatMap((f) => R.flatMap((r) => [f + r, `${f}${r}:2`]));
    for (let i = 1; i <= 6; i++) alle.push(`X${i}`);
    const figs: typeof S.figs = [];
    const lege = (k: 'run' | 'set', c: string[], at?: number): void =>
      void figs.push({ id: figs.length + 1, by: ids[figs.length % ids.length], k, c, ...(at ? { at } : {}) });
    if (fall !== 'leer')
      for (const f of 'CSHD')
        for (const at of [2, 6, 10])
          lege(
            'run',
            [0, 1, 2, 3].map((i) => f + R[at - 1 + i]),
            at,
          );
    if (fall === 'voll')
      for (let r = 1; r <= 6; r++)
        lege(
          'set',
          [...'CSHD'].map((f) => `${f}${R[r]}:2`),
        );
    if (figs[1]) figs[1].c[1] = 'X1';
    if (figs[6]) figs[6].c[2] = 'X2';
    if (figs[17]) {
      figs[17].c[1] = 'X5';
      figs[17].neu = [...figs[17].c];
      figs[17].by = me;
    }
    const liegt = figs.flatMap((f) => f.c);
    const vor = ['CA', 'X3', 'H10:2', 'S8:2', 'DA'];
    const rest = alle.filter((c) => !liegt.includes(c) && !vor.includes(c) && c !== 'X4').reverse();
    const n = fall === 'hand' ? 20 : 14;
    S.P = Object.fromEntries(
      ids.map((id, i) => [
        id,
        id === me ? [...vor, ...rest.splice(0, n - vor.length)] : rest.splice(0, i === 1 || fall === 'leer' ? 1 : 4),
      ]),
    );
    S.pile = ['X4'];
    Object.assign(S, { deck: rest, figs, fid: figs.length, open: fall === 'leer' ? [] : ids, ops: [], pts: 0, owe: 0 });
    S.drew = { from: 'deck' };
    S.base = { hand: [...S.P[me]], figs: structuredClone(figs.filter((f) => !f.neu)) };
    S.t++;
    st.turn = ids.indexOf(me);
    s.hostCommit();
  }, fall);

/** Ich mache in der einzigen Runde aus. Jeder andere hält einen Joker unter seinen ersten Karten */
const rommeEnde = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const S = st.ro!;
    const me = s.App.me;
    st.rules.ro = { ...st.rules.ro!, rounds: 1 };
    const alle = [...Object.values(S.P).flat(), ...S.pile, ...S.deck, ...S.figs.flatMap((f) => f.c)];
    const joker = alle.filter((c) => c.startsWith('X'));
    const rest = alle.filter((c) => !c.startsWith('X') && c !== 'H4');
    S.P = Object.fromEntries(
      st.players.map((p, i) => [
        p.id,
        p.id === me ? ['H4'] : [rest.shift()!, joker.pop()!, ...rest.splice(0, i % 2 ? 3 : 14)],
      ]),
    );
    S.pile = rest.splice(0, 1);
    Object.assign(S, {
      deck: [...rest, ...joker],
      figs: [],
      ops: [],
      owe: 0,
      pts: 0,
      open: st.players.map((p) => p.id),
    });
    S.drew = { from: 'deck' };
    S.base = { hand: ['H4'], figs: [] };
    st.turn = st.players.findIndex((p) => p.id === me);
    const e = s.act(st, me, { type: 'rodrop', card: 'H4' });
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
  });

/* ---------- Durak ---------- */

const durak = (page: Page, ende: boolean, paare = 6): Promise<void> =>
  page.evaluate(
    ([ende, paare]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const D = st.dk!;
      const [h, ...rest] = st.players.map((p) => p.id);
      D.trump = 'H6';
      D.deck = ['C6', 'S6', 'D6', 'H6'];
      D.P = {
        [h]: ['SK', 'DD', 'C9', 'D9', 'S10'],
        ...Object.fromEntries(rest.map((id) => [id, ['DA', 'C10', 'S9']])),
      };
      Object.assign(D, { att: h, def: rest[0], take: false, done: [], limit: 6 });
      D.table = (['7', '8', 'B'] as const).flatMap((r) => [
        { a: `C${r}` as const, by: rest[1], d: `H${r}` as const },
        { a: `S${r}` as const, by: rest[1], d: `H${r === '7' ? '10' : r === '8' ? 'D' : 'K'}` as const },
      ]);
      if (!ende) D.table[5] = { a: 'SB', by: rest[1] };
      D.table.length = paare;
      D.fake = ['C8'];
      // Wer sich vertan hat, ist für diesen Angriff gesperrt
      D.off = [rest[2]];
      if (ende) D.end = { id: -1, until: Date.now() + 120_000 };
      else delete D.end;
      s.hostCommit();
    },
    [ende, paare] as const,
  );

/* ---------- Schocken ---------- */

/** Die anderen haben schon geworfen, ich bin im zweiten Wurf und habe eine Eins draußen */
const schocken = (page: Page, fall: 'leer' | 'wurf' | 'sechsen', wuerfel: string | null): Promise<void> =>
  page.evaluate(
    ([fall, wuerfel]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const S = st.sc!;
      const me = s.App.me;
      const ids = st.players.map((p) => p.id);
      const an = ids.filter((id) => id !== me);
      const mich = st.players.find((p) => p.id === me)!;
      if (wuerfel) mich.cosm = { vis: true, wuerfel };
      const D = [
        [6, 6, 5],
        [1, 1, 4],
        [0, 0, 0],
        [2, 1, 0],
        [3, 3, 3],
        [5, 4, 2],
        [6, 2, 0],
      ];
      const cups: typeof S.cups = {};
      an.slice(0, an.length - 1).forEach((id, i) => (cups[id] = { d: D[i % D.length], n: 2 }));
      Object.assign(S, {
        ...{ half: 2, r: 3, max: 3, pot: 6, must: undefined, shk: undefined },
        order: [...an.slice(0, an.length - 1), me, an[an.length - 1]],
        cups,
        lost: [an[1]],
        had: [an[0], an[1]],
        ...(fall === 'leer'
          ? { roll: 0, dice: [0, 0, 0], held: [false, false, false], fix: [] }
          : fall === 'wurf'
            ? { roll: 2, dice: [1, 4, 6], held: [true, false, false], fix: [0] }
            : { roll: 1, dice: [6, 6, 3], held: [false, false, false], fix: [] }),
      });
      ids.forEach((id, i) => (S.P[id] = i));
      delete S.lift;
      delete S.must;
      delete S.shk;
      S.t++;
      st.turn = ids.indexOf(me);
      s.hostCommit();
    },
    [fall, wuerfel] as const,
  );

for (const [i, [name, l]] of Object.entries(LOOKS).entries()) {
  test(`romme ${name}.`, async ({ browser }) => {
    test.setTimeout(5 * 60_000);
    const errors = new Errors();
    const page = await seite(browser, l, errors, 'no-preference');
    const B: Bericht = {};
    await tisch(page, 'romme', 6);
    await plaetze(page, 'karten', ['classic', 'holo', 'vinyl', 'karo', 'folie']);
    await romme(page, 'voll');
    await page.waitForTimeout(900);
    await page.locator('#me .card[data-fk="hand:CA"]').click({ position: { x: 7, y: 16 } });
    await expect(page.locator('#center .rofig.can').first()).toBeVisible();
    expect(await page.locator('#center .rofig').count()).toBe(18);
    expect(await page.locator('#center .joker').count()).toBe(4);
    for (const s of [...PHONE, PC]) await bild(page, l, `${name}-romme-voll`, s, B);
    // Befund 6: die Pik 10 rechts oben bei 375x548, Kasten des Zeichens und das Bild in vierfacher Größe
    await page.setViewportSize({ width: 375, height: 548 });
    await page.waitForTimeout(500);
    const zehn = await page.evaluate(() =>
      ['S10', 'SB', 'D10', 'C10'].map((c) => {
        const k = document.querySelector(`#center .card[data-fk="fig:${c}"]`)!;
        const i = k.querySelector('.ix i')!;
        const [a, b] = [k.getBoundingClientRect(), i.getBoundingClientRect()];
        const g = getComputedStyle(i);
        return `${c} Karte ${a.x} ${a.y} ${a.width} Zeichen ${b.x - a.x} ${b.y - a.y} ${b.width} ${b.height} ${g.maskSize} ${g.maskImage.length}`;
      }),
    );
    writeFileSync(`bilder/${name}-zehn.txt`, zehn.join('\n'));
    await page.setViewportSize({ width: 390, height: 844 });
    await romme(page, 'hand');
    await page.waitForTimeout(900);
    for (const s of PHONE) await bild(page, l, `${name}-romme-hand`, s, B);
    await romme(page, 'leer');
    await page.waitForTimeout(900);
    for (const s of PHONE) await bild(page, l, `${name}-romme-leer`, s, B);
    await page.setViewportSize({ width: 390, height: 844 });
    await rommeEnde(page);
    const blatt = page.locator('#overlay .paper.result');
    await expect(async () => {
      if (!(await blatt.isVisible())) await page.mouse.click(5, 5);
      await expect(blatt).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 60_000 });
    await page.waitForTimeout(700);
    await bild(page, l, `${name}-romme-blatt`, '390x844', B, false);
    await page.locator('#overlay [data-act=peek]').click();
    await expect(page.locator('#opps .roshow .joker').first()).toBeAttached();
    for (const s of [...PHONE, PC]) await bild(page, l, `${name}-romme-reste`, s, B);
    writeFileSync(`bilder/${name}-romme.json`, JSON.stringify(B, null, 1));
    expect(errors.list).toEqual([]);
  });

  test(`durak ${name}.`, async ({ browser }) => {
    test.setTimeout(5 * 60_000);
    const errors = new Errors();
    const page = await seite(browser, l, errors, 'no-preference');
    const B: Bericht = {};
    await tisch(page, 'durak', 6);
    await plaetze(page, 'karten', ['streifen', 'punkte', 'wellen', 'raster', 'picknick']);
    await durak(page, false);
    await page.waitForTimeout(1200);
    await expect(page.locator('#opps .tag', { hasText: 'gesperrt' })).toBeAttached();
    await expect(page.locator('#opps [data-kr=punkte]')).toBeAttached();
    for (const s of [...PHONE, PC]) await bild(page, l, `${name}-durak-voll`, s, B);
    // Erster Tipp auf eine Karte, die nicht passt: Warnung. Mit sechs Paaren wäre das Limit erreicht, also nur vier
    for (const s of PHONE) {
      const [width, height] = s.split('x').map(Number);
      await page.setViewportSize({ width, height });
      await durak(page, false, 4);
      await page.waitForTimeout(3500);
      await page
        .locator('#me .card.dim')
        .first()
        .click({ force: true, timeout: 10_000, position: { x: 7, y: 16 } });
      await page.waitForTimeout(250);
      await bild(page, l, `${name}-durak-warnung`, s, B, false);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await plaetze(page, 'karten', ['glitzer', 'rosegold', 'karo', 'folie', 'holo']);
    await durak(page, true);
    await page.waitForTimeout(1200);
    for (const s of [...PHONE, PC]) await bild(page, l, `${name}-durak-blick`, s, B);
    // Ertappt: Zettel, Stempel und die Karte auf dem Rückweg, in echter Bewegung
    await page.setViewportSize({ width: 390, height: 844 });
    await durak(page, false);
    await page.waitForTimeout(1200);
    await page.locator('#center [data-act=dkcatch][data-i="4"]').click({ timeout: 10_000, position: { x: 5, y: 6 } });
    for (let k = 0; k < 6; k++) {
      await page.waitForTimeout(k ? 380 : 120);
      await page.screenshot({ path: `bilder/${name}-durak-ertappt${k}-390x844.png` });
    }
    writeFileSync(`bilder/${name}-durak.json`, JSON.stringify(B, null, 1));
    expect(errors.list).toEqual([]);
  });

  test(`schocken ${name}.`, async ({ browser }) => {
    test.setTimeout(5 * 60_000);
    const errors = new Errors();
    const page = await seite(browser, l, errors, 'no-preference');
    const B: Bericht = {};
    await tisch(page, 'schocken', 8);
    await plaetze(page, 'wuerfel', WURF);
    const mein = i % 7 ? WURF[(i % 7) - 1] : null;
    for (const fall of ['leer', 'wurf', 'sechsen'] as const) {
      await schocken(page, fall, mein);
      await page.waitForTimeout(1600);
      for (const s of fall === 'wurf' ? ['360x640', ...PHONE, PC] : PHONE)
        await bild(page, l, `${name}-schocken-${fall}`, s, B);
      await page.setViewportSize({ width: 390, height: 844 });
    }
    // Lüften: Ich lasse stehen, der letzte Platz wirft, dann gehen die Becher reihum hoch
    await schocken(page, 'wurf', mein);
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const go = (id: string, a: Parameters<typeof s.act>[2]): void => {
        const e = s.act(st, id, a, () => 0.4);
        if (e) throw new Error(JSON.stringify(e));
      };
      go(s.App.me, { type: 'scstand' });
      const id = st.players[st.turn].id;
      go(id, { type: 'scthrow' });
      if (!st.sc!.lift && st.players[st.turn]?.id === id && st.sc!.roll) {
        const e = s.act(st, id, { type: 'scstand' });
        if (e) console.warn('stehen lassen geht nicht', JSON.stringify(e));
      }
      s.hostCommit();
    });
    for (let k = 0; k < 9; k++) {
      await page.waitForTimeout(k ? 420 : 150);
      await page.screenshot({ path: `bilder/${name}-schocken-lueften${k}-390x844.png` });
    }
    writeFileSync(`bilder/${name}-schocken.json`, JSON.stringify(B, null, 1));
    expect(errors.list).toEqual([]);
  });
}

/* ---------- Kartenflüge bei Rommé ---------- */

/**
 * Ein Schritt in Zeitlupe: Während der Zug gezeichnet wird, laufen Zeitgeber zehnmal so lang, danach stehen alle
 * Animationen und werden auf die Stelle `f` ihres Weges gestellt. So ist jedes Bild genau diese Stelle, auch unter Last
 */
async function flug(page: Page, name: string, fn: string, l: Look, liste: string[]): Promise<void> {
  // Als Text über CDP, denn new Function verbietet die CSP des Baus
  const da = await page.evaluate<string[]>(`(async () => {
    const w = window;
    const alt = w.setTimeout.bind(window);
    w.setTimeout = (f, ms = 0, ...a) => alt(f, ms > 60 ? ms * 40 : ms, ...a);
    try {
      const s = window.__schnautz;
      ${fn}
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
    } finally {
      w.setTimeout = alt;
    }
    const A = document.getAnimations().filter((a) => {
      const e = a.effect && a.effect.target;
      const t = a.effect && a.effect.getComputedTiming();
      return e && e.closest('#center, #me, #fly') && Number.isFinite(t.endTime) && a.playState !== 'finished';
    });
    A.forEach((a) => a.pause());
    window.FL = A;
    return A.map((a) => {
      const e = a.effect.target;
      const box = e.closest('[data-kr]');
      const flug = e.closest('#fly') ? ' im Flug, Rücken ' + box?.dataset.kr + ', Deck ' + box?.dataset.deck : '';
      return (e.dataset.fk ?? e.className) + ' ' + a.effect.getComputedTiming().endTime + ' ms' + flug;
    });
  })()`);
  liste.push(`${name}: ${da.length} Bewegungen\n   ${da.join('\n   ')}`);
  for (const f of [0.02, 0.2, 0.4, 0.65, 0.98]) {
    await page.evaluate((f) => {
      for (const a of (window as unknown as { FL: Animation[] }).FL) {
        const t = a.effect!.getComputedTiming();
        a.currentTime = Number(t.delay ?? 0) + Number(t.duration) * f;
      }
    }, f);
    await page.screenshot({ path: `bilder/${name}-${String(Math.round(f * 100)).padStart(2, '0')}.png` });
  }
  await page.evaluate(() => (window as unknown as { FL: Animation[] }).FL.forEach((a) => a.finish()));
  await page.waitForTimeout(300);
  await belegt(page, l);
}

const MICH =
  'const st=s.H.st,S=st.ro,me=s.App.me;const go=(id,a)=>{const e=s.act(st,id,a);if(e)throw new Error(JSON.stringify(a)+JSON.stringify(e))};';
for (const [name, size] of [
  ['hell', '390x844'],
  ['dunkel', '375x548'],
  ['strand', PC],
] as const)
  test(`fluege ${name}.`, async ({ browser }) => {
    test.setTimeout(4 * 60_000);
    const errors = new Errors();
    const l = { ...LOOKS[name], deck: 'vinyl', kr: LOOKS[name].kr ?? 'karo' };
    const page = await seite(browser, l, errors, 'no-preference');
    const [width, height] = size.split('x').map(Number);
    await page.setViewportSize({ width, height });
    await tisch(page, 'romme', 4);
    await plaetze(page, 'karten', ['holo', 'classic', 'streifen']);
    // Feste Lage: Ich bin dran und habe noch nicht gezogen
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const S = st.ro!;
      const me = s.App.me;
      const alle = [...Object.values(S.P).flat(), ...S.pile, ...S.deck, ...S.figs.flatMap((f) => f.c)];
      const nimm = (cs: string[]): string[] => cs.map((c) => alle.splice(alle.indexOf(c), 1)[0]);
      const hand = nimm(['C6:2', 'D7', 'D8', 'D9', 'S6:2', 'H9:2', 'X3', 'HK']);
      const naechste = nimm(['S9', 'H9', 'C9', 'CA', 'H2', 'D2']);
      S.figs = [
        { id: 1, by: me, k: 'run', c: nimm(['C2', 'C3', 'C4', 'C5']), at: 2 },
        { id: 2, by: st.players[1].id, k: 'run', c: nimm(['S5', 'X1', 'S7']), at: 5 },
        { id: 3, by: st.players[2].id, k: 'set', c: nimm(['C10', 'S10', 'H10']) },
      ];
      S.pile = nimm(['D9:2']);
      const mi = st.players.findIndex((p) => p.id === me);
      const ni = (mi + 1) % st.players.length;
      S.P = Object.fromEntries(
        st.players.map((p, i) => [p.id, i === mi ? hand : i === ni ? naechste : alle.splice(0, 6)]),
      );
      Object.assign(S, { deck: alle, fid: 3, ops: [], owe: 0, pts: 0, open: st.players.map((p) => p.id) });
      delete S.drew;
      delete S.base;
      S.t++;
      st.turn = mi;
      s.hostCommit();
    });
    await page.waitForTimeout(1200);
    const L: string[] = [];
    const N = 'const nx=st.players[st.turn].id;';
    const step = (k: string, js: string): Promise<void> =>
      flug(page, `flug-${name}-${k}`, `${MICH}${js}s.hostCommit();`, l, L);
    await step('01-ziehen', "go(me,{type:'rodraw',from:'deck'});");
    await step('02-auslegen', "go(me,{type:'rolay',cards:['D7','D8','D9']});");
    await step('03-anlegen', "go(me,{type:'roadd',f:1,cards:['C6:2']});");
    await step('04-joker', "go(me,{type:'roswap',f:2,card:'S6:2'});");
    await step('05-zurueck', "go(me,{type:'roback'});");
    await step('06-ablegen', "go(me,{type:'rodrop',card:'HK'});");
    await step('07-anderer-ablage', `${N}go(nx,{type:'rodraw',from:'pile'});`);
    await step('08-anderer-legt', `${N}go(nx,{type:'rolay',cards:['S9','H9','C9']});`);
    await step('09-anderer-legt-an', `${N}go(nx,{type:'roadd',f:1,cards:['CA']});`);
    await step('10-anderer-legt-ab', `${N}go(nx,{type:'rodrop',card:'H2'});`);
    await step('11-dritter-zieht', `${N}go(nx,{type:'rodraw',from:'deck'});`);
    writeFileSync(`bilder/flug-${name}.txt`, L.join('\n'));
    expect(errors.list).toEqual([]);
  });

/* Leere Plätze auf Sand, das Token gilt für alle Spiele */
test('sand', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const l = LOOKS.strand;
  const page = await seite(browser, l, errors, 'no-preference');
  await hostTable(page, 'Tahna');
  await fillWithBots(page, 4);
  await page.evaluate(() => (window.__schnautz!.BOTS.hold = true));
  for (const g of ['pasch', 'shithead', 'cabo'] as const) {
    await chooseGame(page, g);
    await startGame(page);
    await page.waitForTimeout(5000);
    await page.screenshot({ path: `bilder/sand-${g}.png` });
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const e = s.act(s.H.st!, s.App.me, { type: 'tolobby' } as Parameters<typeof s.act>[2]);
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    });
    await page.waitForTimeout(800);
  }
});

/* ---------- Neue Teile vom 27.12. ---------- */

const ITEMS: Record<string, Look> = {
  hell: { ...LOOKS.hell, kr: 'spicker' },
  legacy: LOOKS.legacy,
  neon: { ...LOOKS.neon, kr: 'spicker' },
};
for (const [name, l] of Object.entries(ITEMS)) {
  test(`items ${name}. @drag`, async ({ browser }) => {
    test.setTimeout(6 * 60_000);
    const errors = new Errors();
    const page = await seite(browser, l, errors, 'no-preference');
    const B: Bericht = {};
    await tisch(page, 'durak', 4);
    const ids = await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const e = s.act(st, s.App.me, {
        type: 'cosm',
        c: {
          avatar: 'avatar.narr',
          karten: 'karten.spicker',
          wuerfel: 'wuerfel.weltall',
          wurf: ['wurf.tomato', 'wurf.bombe', 'wurf.eselsmuetze', 'wurf.becher'],
          emote: ['emote.😂', 'emote.asse', 'emote.joker'],
          klang: ['klang.horn', 'klang.trommelwirbel', 'klang.gong'],
        },
        vis: true,
      } as Parameters<typeof s.act>[2]);
      if (e) throw new Error(JSON.stringify(e));
      const an = st.players.filter((p) => p.id !== s.App.me);
      // Als Menschen, denn eine KI zeigt immer ihren Roboter
      an.forEach((p, i) => {
        p.bot = undefined;
        p.cosm = { vis: true, karten: 'spicker', avatar: i % 2 ? 'narr' : 'naerrin', wurf: 'fgh', emote: 'mn' };
      });
      s.hostCommit();
      return an.map((p) => p.id);
    });
    await expect(page.locator('#opps [data-kr=spicker]').first()).toBeAttached();
    await page.waitForTimeout(1500);
    for (const s of [...PHONE, PC]) await bild(page, l, `${name}-items-durak`, s, B);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    const serie = async (n: string, zeiten: number[]): Promise<void> => {
      const t0 = Date.now();
      for (const t of zeiten) {
        await page.waitForTimeout(Math.max(0, t - (Date.now() - t0)));
        await page.screenshot({ path: `bilder/${name}-${n}-${String(t).padStart(4, '0')}.png` });
      }
    };
    const da: string[] = [];
    for (const item of ['bombe', 'eselsmuetze', 'becher']) {
      // Ich werfe auf den Gegner und bekomme gleichzeitig einen zurück
      await page.evaluate(
        ([item, to]) => {
          const s = window.__schnautz!;
          for (const [von, an] of [
            [s.App.me, to],
            [to, s.App.me],
          ]) {
            const e = s.act(s.H.st!, von, { type: 'toss', item: item as never, to: an });
            if (e) throw new Error(JSON.stringify(e));
          }
          s.hostCommit();
        },
        [item, ids[0]] as const,
      );
      const marke = page.locator(`.tossmark.${item}`).first();
      const [, ok] = await Promise.all([
        serie(`wurf-${item}`, [300, 750, 1100, 1900, 2900]),
        marke.waitFor({ state: 'attached', timeout: 3000 }).then(
          () => true,
          () => false,
        ),
      ]);
      da.push(`${item} Marke ${ok}`);
      await page.waitForTimeout(3500);
    }
    for (const e of ['asse', 'joker'])
      for (const k of [1, 2]) {
        await page.evaluate((e) => {
          const s = window.__schnautz!;
          const r = s.act(s.H.st!, s.App.me, { type: 'emote', e });
          if (r) throw new Error(JSON.stringify(r));
          s.hostCommit();
        }, e);
        await page.waitForTimeout(250);
        da.push(`${e} ${k} ${(await page.locator('.emo img').first().getAttribute('src'))?.slice(0, 5)}`);
        if (k === 2) await serie(`emote-${e}`, [100, 600, 1100, 1600, 2000, 2400]);
        await page.waitForTimeout(3000);
      }
    writeFileSync(`bilder/${name}-items.txt`, da.join('\n'));
    // Menü mit allen drei Reitern
    await page.locator('#me [data-act=emotes], [data-act=emotes]').first().click();
    for (const t of ['emo', 'snd', 'toss']) {
      await page.locator(`#emotes [data-act=etab][data-t=${t}]`).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `bilder/${name}-menue-${t}.png` });
    }
    writeFileSync(`bilder/${name}-items.json`, JSON.stringify(B, null, 1));
    expect(da.join(' ')).not.toContain('false');
    expect(da.filter((x) => / 2 /.test(x)).every((x) => x.endsWith('blob:'))).toBe(true);
    expect(errors.list).toEqual([]);
  });

  test(`weltall ${name}. @drag`, async ({ browser }) => {
    test.setTimeout(4 * 60_000);
    const errors = new Errors();
    const page = await seite(browser, l, errors, 'no-preference');
    const B: Bericht = {};
    await tisch(page, 'schocken', 5);
    await plaetze(page, 'wuerfel', ['weltall', 'eis']);
    await schocken(page, 'wurf', 'weltall');
    await page.waitForTimeout(1600);
    await expect(page.locator('html[data-paw~=weltall]')).toBeAttached();
    for (const s of [...PHONE, PC]) await bild(page, l, `${name}-weltall-schocken`, s, B);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const e = s.act(s.H.st!, s.App.me, { type: 'tolobby' } as Parameters<typeof s.act>[2]);
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    });
    await page.waitForTimeout(800);
    await chooseGame(page, 'pasch');
    await startGame(page);
    await page.waitForTimeout(5000);
    const nichtIch = await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      st.turn = st.players.findIndex((p) => p.id === s.App.me);
      delete (st.pa as unknown as { open?: unknown }).open;
      s.hostCommit();
      return st.pa ? JSON.stringify(Object.keys(st.pa)) : 'kein Pasch';
    });
    writeFileSync(`bilder/${name}-pasch.txt`, nichtIch);
    await page.waitForTimeout(800);
    const wurf = page.locator('#me [data-act=paroll], [data-act=paroll]').first();
    if (await wurf.isVisible()) {
      await wurf.click();
      await page.waitForTimeout(2600);
    }
    await page.screenshot({ path: `bilder/${name}-weltall-pasch.png` });
    expect(errors.list).toEqual([]);
  });
}

/* Rücken „Spicker“ in Spicker, Tauschrunde und Rommé */
for (const [name, l] of Object.entries({ hell: ITEMS.hell, dunkel: { ...LOOKS.dunkel, kr: 'spicker' } }))
  test(`ruecken ${name}.`, async ({ browser }) => {
    test.setTimeout(5 * 60_000);
    const errors = new Errors();
    const page = await seite(browser, l, errors, 'no-preference');
    const B: Bericht = {};
    await hostTable(page, 'Tahna');
    await fillWithBots(page, 4);
    await page.evaluate(() => (window.__schnautz!.BOTS.hold = true));
    await plaetze(page, 'karten', ['spicker', 'vinyl', 'spicker']);
    for (const g of ['cabo', 'shithead', 'romme'] as const) {
      await chooseGame(page, g);
      await startGame(page);
      await page.waitForTimeout(6000);
      await expect(page.locator('#table .card.back').first()).toBeVisible();
      for (const s of [...PHONE, PC]) await bild(page, l, `${name}-ruecken-${g}`, s, B);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => {
        const s = window.__schnautz!;
        const e = s.act(s.H.st!, s.App.me, { type: 'tolobby' } as Parameters<typeof s.act>[2]);
        if (e) throw new Error(JSON.stringify(e));
        s.hostCommit();
      });
      await page.waitForTimeout(800);
    }
    writeFileSync(`bilder/${name}-ruecken.json`, JSON.stringify(B, null, 1));
    expect(errors.list).toEqual([]);
  });

/* Eselsbollen an Kachel und eigenem Platz, dann die Knopfleiste unter „Tisch ansehen“ */
for (const name of ['hell', 'dunkel', 'legacy'])
  test(`bollen ${name}.`, async ({ browser }) => {
    test.setTimeout(5 * 60_000);
    const errors = new Errors();
    const l = LOOKS[name];
    const page = await seite(browser, l, errors, 'no-preference');
    const B: Bericht = {};
    const L: string[] = [];
    await tisch(page, 'romme', 6);
    await romme(page, 'hand');
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const S = st.ro!;
      st.rules.ro = { ...st.rules.ro!, rounds: 5 };
      S.r = 5;
      st.players.forEach((p, i) => {
        S.sum[p.id] = 254 - i;
        (S.bollen ??= {})[p.id] = (i % 4) + 1;
        if (p.id === s.App.me) p.cosm = { vis: true, avatar: 'narr' };
      });
      s.hostCommit();
    });
    await page.waitForTimeout(1200);
    for (const s of ['360x640', '390x844', '375x548', PC]) {
      await bild(page, l, `${name}-bollen`, s, B);
      L.push(
        `${s} ` +
          (await page.evaluate(() => {
            const kopf = document.querySelector('#me .mehead')!;
            const teile = [...kopf.children].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
            const bilder = [...document.querySelectorAll('#me .mehead .sg img, #opps .sg img')].map((i) => {
              const r = i.getBoundingClientRect();
              return `${Math.round(r.width)}x${Math.round(r.height)}`;
            });
            const zeilen = new Set(teile.map((r) => Math.round((r.top + r.bottom) / 12))).size;
            return `Bilder ${bilder.length} (${[...new Set(bilder)].join(' ')}), Kopf ${Math.round(kopf.getBoundingClientRect().height)} hoch, Mitten ${zeilen}: ${kopf.textContent}`;
          })),
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await rommeEnde(page);
    const blatt = page.locator('#overlay .paper.result');
    await expect(async () => {
      if (!(await blatt.isVisible())) await page.mouse.click(5, 5);
      await expect(blatt).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 60_000 });
    await page.waitForTimeout(700);
    await page.locator('#overlay [data-act=peek]').click();
    for (const s of ['320x568', '360x640', '390x844', '375x548']) {
      await bild(page, l, `${name}-leiste`, s, B);
      const m = await page.evaluate(() =>
        [...document.querySelectorAll('button')]
          .filter((b) => /Ergebnis|Wechseln|Neue Partie|Nächste/.test(b.textContent ?? '') && b.getClientRects().length)
          .map((b) => {
            const r = b.getBoundingClientRect();
            const g = document.createRange();
            g.selectNodeContents(b);
            const t = g.getBoundingClientRect();
            const luft = Math.min(t.left - r.left, r.right - t.right);
            const raus = r.left < 0 || r.right > innerWidth || luft < 0 || b.scrollWidth > b.clientWidth;
            return `${b.textContent?.trim()} ${Math.round(r.left)} bis ${Math.round(r.right)}, Luft ${luft.toFixed(1)}, hoch ${Math.round(r.height)}${raus ? ' RAUS' : ''}`;
          }),
      );
      L.push(`Leiste ${s}: ${m.join(' | ')}`);
    }
    writeFileSync(`bilder/${name}-bollen.txt`, L.join('\n'));
    writeFileSync(`bilder/${name}-bollen.json`, JSON.stringify(B, null, 1));
    expect(errors.list).toEqual([]);
  });

/* Schilder am eigenen Platz: Kopf (Krone, Avatar, Du, Etikett, Pille) und Uhr gegen die Mitte des Platzes, alle Spiele */
const SPIELE = ['schnautz', 'shithead', 'durak', 'cabo', 'pasch', 'schocken', 'romme'] as const;
for (const name of ['hell', 'legacy'])
  for (const g of SPIELE)
    test(`mitte ${name} ${g}.`, async ({ browser }) => {
      test.setTimeout(5 * 60_000);
      const errors = new Errors();
      const l = LOOKS[name];
      const page = await seite(browser, l, errors, 'no-preference');
      const L: string[] = [];
      await hostTable(page, 'Tahna');
      await chooseGame(page, g);
      await fillWithBots(page, 4);
      await page.evaluate(() => {
        const s = window.__schnautz!;
        const e = s.act(s.H.st!, s.App.me, { type: 'rules', rules: { turnSecs: 20 } });
        if (e) throw new Error(JSON.stringify(e));
        s.hostCommit();
      });
      await startGame(page);
      const uhr = page.locator('#me > .clk.mine');
      // Tauschrunde bei Shithead und Ansehen bei Spicker haben schon eine Uhr
      if (g === 'shithead' || g === 'cabo') {
        await expect(uhr).toBeVisible({ timeout: 60_000 });
        await miss('anfang', ['390x844']);
      }
      // Ohne Tipp zieht die KI für mich, bis ich in der Partie mit Uhr dran bin
      const dran = (): Promise<unknown> =>
        page.waitForFunction(
          () => {
            const s = window.__schnautz!;
            const v = s.App.view!;
            return (
              v.phase === 'play' && !s.SEQ.busy && !!document.querySelector('#me.turn > .clk.mine, #me > .clk.mine')
            );
          },
          null,
          { timeout: 150_000 },
        );
      await dran();
      await page.evaluate((g) => {
        const s = window.__schnautz!;
        const st = s.H.st!;
        s.BOTS.hold = true;
        if (g === 'romme') {
          const S = st.ro!;
          st.rules.ro = { ...st.rules.ro!, rounds: 5 };
          S.r = 5;
          st.players.forEach((p, i) => {
            S.sum[p.id] = 254 - i;
            (S.bollen ??= {})[p.id] = (i % 4) + 1;
          });
        }
        s.hostCommit();
      }, g);
      await miss('dran', ['320x568', '360x640', '390x844', '375x548', PC], dran);
      // Härtefall: Krone und Avatar dazu
      await page.evaluate((g) => {
        const s = window.__schnautz!;
        const st = s.H.st!;
        st.reigns = { [g]: { win: s.App.me, lose: null, game: g } } as typeof st.reigns;
        st.players.find((p) => p.id === s.App.me)!.cosm = { vis: true, avatar: 'narr' };
        s.hostCommit();
      }, g);
      await miss('voll', ['320x568', '360x640', '390x844', PC], dran);
      writeFileSync(`bilder/${name}-${g}-mitte.txt`, L.join('\n'));
      expect(errors.list).toEqual([]);

      async function miss(fall: string, sizes: string[], vorher?: () => Promise<unknown>): Promise<void> {
        for (const s of sizes) {
          const [width, height] = s.split('x').map(Number);
          await page.setViewportSize({ width, height });
          await page.waitForTimeout(700);
          await vorher?.();
          await belegt(page, l);
          const m = await page.evaluate(() => {
            const me = document.querySelector('#me')!.getBoundingClientRect();
            const mitte = me.left + me.width / 2;
            const um = (rs: DOMRect[]): string => {
              const q = rs.filter((r) => r.width);
              if (!q.length) return 'fehlt';
              const [a, b] = [Math.min(...q.map((r) => r.left)), Math.max(...q.map((r) => r.right))];
              return ((a + b) / 2 - mitte).toFixed(1);
            };
            const box = (sel: string): DOMRect[] =>
              [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect());
            const kopf = document.querySelector('#me .mehead');
            const uhr = document.querySelector('#me > .clk.mine')?.getBoundingClientRect();
            const beruehrt =
              uhr && box('#me .mehead > *').some((r) => r.top < uhr.bottom && r.left < uhr.right && r.right > uhr.left);
            return (
              `Platz ${(mitte - innerWidth / 2).toFixed(1)}, Kopf ${um(box('#me .mehead > *'))}, Uhr ${um(uhr ? [uhr] : [])}` +
              `, Kopf ${kopf ? Math.round(kopf.getBoundingClientRect().height) : 0} hoch${beruehrt ? ', UHR BERÜHRT KOPF' : ''}: ` +
              [...(kopf?.children ?? [])]
                .map((e) => e.textContent?.trim() || `<${e.className || e.tagName}>`)
                .join(' | ')
            );
          });
          L.push(`${fall} ${s}: ${m}`);
          await page.screenshot({ path: `bilder/${name}-${g}-${fall}-${s}.png`, animations: 'disabled' });
        }
      }
    });
