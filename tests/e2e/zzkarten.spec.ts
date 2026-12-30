import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { chooseGame, closeAll, fillWithBots, hostTable, startGame, START } from './helpers';
test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
const DIR = process.env.BUNT_SHOTS!;

/** Kontrast jedes Texts in `q`: häufigste Farbe im Kasten gegen den Pixel mit dem größten Abstand */
async function kontrast(page: Page, q: string): Promise<string[]> {
  const out: string[] = [];
  for (const el of await page.locator(q).all()) {
    if (!(await el.isVisible())) continue;
    const t = await el.evaluate((e) =>
      [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
        ? e.textContent!.trim().slice(0, 30)
        : '',
    );
    if (!t) continue;
    const b = (await el.screenshot({ animations: 'disabled' }).catch(() => null))?.toString('base64');
    if (!b) continue;
    out.push(`${t} | ${await pixel(page, b)}`);
  }
  return out;
}
const pixel = (page: Page, b: string): Promise<string> =>
  page.evaluate(async (b) => {
    const im = new Image();
    im.src = `data:image/png;base64,${b}`;
    await im.decode();
    const c = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height });
    const x = c.getContext('2d')!;
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const L = (r: number, g: number, b: number) =>
      [r, g, b]
        .map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const n = new Map<string, number>();
    for (let i = 0; i < d.length; i += 4) {
      const k = `${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`;
      n.set(k, (n.get(k) ?? 0) + 1);
    }
    const bg = [...n]
      .sort((a, z) => z[1] - a[1])[0][0]
      .split(',')
      .map((v) => Number(v) * 8 + 4);
    const l = L(bg[0], bg[1], bg[2]);
    let best = 1;
    for (let i = 0; i < d.length; i += 4) {
      const m = L(d[i], d[i + 1], d[i + 2]);
      best = Math.max(best, (Math.max(l, m) + 0.05) / (Math.min(l, m) + 0.05));
    }
    return `${best.toFixed(2)} auf rgb(${bg.join(',')})`;
  }, b);

for (const look of ['sticker', 'dunkel', 'legacy']) {
  test(`Karten [${look}]`, async ({ browser }) => {
    test.setTimeout(240_000);
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      hasTouch: true,
      isMobile: true,
    });
    await ctx.addInitScript((l) => {
      localStorage.setItem('schnautz:allgames', 'true');
      localStorage.setItem('schnautz:design', JSON.stringify(l === 'dunkel' ? 'sticker' : l));
      if (l === 'dunkel') localStorage.setItem('schnautz:theme', '"dark"');
    }, look);
    const page = await ctx.newPage();
    const z: string[] = [];
    await page.goto(START);
    await page.waitForTimeout(800);
    z.push('Startseite', ...(await kontrast(page, '#st-games .g-bunt, #st-games .g-bunt *')));
    await page
      .locator('#st-games .g-bunt')
      .first()
      .screenshot({ path: `${DIR}/k-${look}-start.png` })
      .catch(() => undefined);
    await hostTable(page, 'Tahna');
    await chooseGame(page, 'bunt');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${DIR}/k-${look}-lobby.png` });
    z.push('Lobby', ...(await kontrast(page, '#scr-lobby .lgc.g-bunt, #scr-lobby .lgc.g-bunt *')));
    await fillWithBots(page, 4);
    await page.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
    await startGame(page);
    await expect(page.locator('#me .buhand .card').first()).toBeVisible({ timeout: 15_000 });
    // Alle 54 Vorderseiten aus der eigenen Hand holen
    const karten: string[] = [];
    const alle = [...'1234'].flatMap((f) => [...'0123456789srp'].map((k) => `u${f}${k}:0`)).concat('uw:0', 'uw4:0');
    for (const teil of [alle.slice(0, 27), alle.slice(27)]) {
      await page.evaluate((h) => {
        const s = window.__schnautz!;
        const st = s.H.st!;
        st.bu!.P[s.App.me] = h as never;
        st.bu!.pile = ['u18:1'] as never;
        st.turn = st.players.findIndex((p) => p.id === s.App.me);
        s.hostCommit();
      }, teil);
      await expect(page.locator('#me .buhand .card')).toHaveCount(27);
      karten.push(
        ...(await page.locator('#me .buhand .card').evaluateAll((e) =>
          e.map((x) => {
            const y = x.cloneNode(true) as HTMLElement;
            y.classList.remove('dim', 'sel');
            y.removeAttribute('style');
            y.removeAttribute('data-fk');
            return `${x.getAttribute('data-fk')}|${y.outerHTML}`;
          }),
        )),
      );
    }
    z.push(
      'Tisch',
      ...(await kontrast(
        page,
        '#me .tag, #opps .tag, .top .brand, .top .brand *, #me .btn, #center .cap, #opps .opp .nm',
      )),
    );
    await page.setViewportSize({ width: 860, height: 1300 });
    for (const [w, dim] of [
      [110, 0],
      [110, 1],
      [44, 0],
      [44, 1],
      [24, 0],
      [24, 1],
    ] as const) {
      await page.evaluate(
        ([w, dim, ks]) => {
          document.querySelector('#probe')?.remove();
          const d = document.createElement('div');
          d.id = 'probe';
          d.style.cssText = `position:fixed;inset:0;z-index:9999;padding:10px;display:grid;grid-template-columns:repeat(${w > 60 ? 7 : 14},max-content);gap:8px;align-content:start;background:var(--tb-bg,${document.documentElement.dataset.look === 'legacy' ? '#1d4a35' : document.documentElement.dataset.theme === 'dark' ? '#241f55' : '#6f6cf0'})`;
          const pick = w > 60 ? /:u[1-4][067srp]:|:uw/ : /./;
          d.innerHTML = (ks as string[])
            .filter((k) => pick.test(k.split('|')[0]))
            .map((k) => k.slice(k.indexOf('|') + 1))
            .join('');
          for (const c of d.children) {
            (c as HTMLElement).style.cssText = `--cw:${w}px;margin:0;transform:none`;
            c.classList.toggle('dim', !!dim);
          }
          document.querySelector('#table')!.append(d);
        },
        [w, dim, karten] as const,
      );
      await page.waitForTimeout(400);
      await page.locator('#probe').screenshot({ path: `${DIR}/k-${look}-${w}${dim ? '-blass' : ''}.png` });
      if (dim) {
        // Nur die Ecke mit dem Wert, wie in der großen Hand
        for (const i of w > 60 ? [2, 8, 14, 20, 24, 25] : [7, 20, 33, 46, 52, 53]) {
          const c = page.locator('#probe > .card').nth(i);
          const b = (await c.boundingBox())!;
          const s = await page.screenshot({
            clip: {
              x: b.x + b.width * 0.08,
              y: b.y + b.height * 0.055,
              width: b.width * 0.32,
              height: b.height * 0.16,
            },
          });
          z.push(`blass ${w} ${await c.getAttribute('aria-label')} | ${await pixel(page, s.toString('base64'))}`);
        }
      }
    }
    await page.evaluate(() => document.querySelector('#probe')?.remove());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      st.bu!.P[s.App.me] = ['u17:0'] as never;
      st.bu!.pile = ['u18:1'] as never;
      st.rules.bu!.rounds = 1;
      const e = s.act(st, s.App.me, { type: 'buplay', card: 'u17:0' } as never);
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    });
    await expect(async () => {
      if (!(await page.locator('#overlay .paper.result').isVisible())) await page.mouse.click(5, 5);
      await expect(page.locator('#overlay .paper.result')).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 40_000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${DIR}/k-${look}-blatt.png` });
    z.push('Blatt', ...(await kontrast(page, '#overlay .paper.result *')));
    writeFileSync(`${DIR}/k-${look}.txt`, z.join('\n'));
    console.log(look + '\n' + z.join('\n'));
  });
}
