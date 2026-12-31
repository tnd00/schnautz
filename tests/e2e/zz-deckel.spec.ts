/* Nur zum Messen: längste Meldung „Du liegst am niedrigsten …“ am Web-Tisch, abgeschnitten oder über etwas? */
import { appendFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { chooseGame, closeAll, fillWithBots, hostTable, phone, startGame } from './helpers';
import { overlapFindings } from './overlap';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
for (const s of ['320x568', '360x640', '375x548', '390x844', '430x740', '1280x860'])
  test(`Deckel ${s}`, async ({ browser }) => {
    test.setTimeout(3 * 60_000);
    const [width, height] = s.split('x').map(Number);
    const p = await (await phone(browser)).newPage();
    await hostTable(p, 'Tahna');
    await chooseGame(p, 'schocken');
    await fillWithBots(p, 8);
    await p.evaluate(() => void Object.assign(window.__schnautz!.BOTS, { hold: true, tossAll: Infinity }));
    await startGame(p);
    await expect(p.locator('#table[data-game=schocken] .sctray')).toBeVisible({ timeout: 15_000 });
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(1500);
    await p.evaluate(() => {
      const w = window.__schnautz!;
      const st = w.H.st!;
      const S = st.sc!;
      st.players.forEach((q, j) => (q.name = `Maximiliane-Ros${j}`));
      const no = [false, false, false];
      Object.assign(S, { order: st.players.map((q) => q.id), cups: {}, max: 0, roll: 0, dice: [0, 0, 0], held: no, fix: [] });
      delete S.lift;
      st.turn = 0;
      const wirf = (d: number[]) => {
        const id = st.players[st.turn].id;
        const erste = !S.max;
        const e = w.act(st, id, { type: 'scthrow' }, () => (d.shift()! - 0.5) / 6);
        const f = erste ? w.act(st, id, { type: 'scstand' }) : null;
        if (e || f) throw new Error(JSON.stringify(e ?? f));
      };
      wirf([2, 2, 1]);
      for (let i = 0; i < 6; i++) wirf([4, 3, 1]);
      w.hostCommit();
    });
    await p.waitForTimeout(3500);
    await p.waitForFunction(() => !window.__schnautz!.SEQ.busy, null, { timeout: 20_000 });
    // Alles mitschreiben, was als Meldung erscheint, samt Lage nach 350 ms
    await p.evaluate(() => {
      const x = window as unknown as { gesehen: string[] };
      x.gesehen = [];
      const alt = new WeakSet<Element>();
      setInterval(() => {
        for (const el of document.querySelectorAll('#fly > *, #announce > *, #turnnote')) {
          const t = el.textContent?.trim();
          if (!t || alt.has(el)) continue;
          alt.add(el);
          setTimeout(() => {
            const r = el.getBoundingClientRect();
            const ab = [el, ...el.querySelectorAll('*')].filter((e) => e.clientWidth && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && getComputedStyle(e).overflow !== 'visible').length;
            x.gesehen.push(`${el.className || el.id} | ${t} | ${[r.left, r.top, r.right, r.bottom].map(Math.round)} | deckkraft ${getComputedStyle(el).opacity} ab ${ab}`);
          }, 350);
        }
      }, 30);
      const w = window.__schnautz!;
      const st = w.H.st!;
      const d = [6, 6, 6, ...Array(6).fill([4, 3, 1]).flat()] as number[];
      const e = w.act(st, st.players[st.turn].id, { type: 'scthrow' }, () => (d.shift()! - 0.5) / 6);
      if (e) throw new Error(JSON.stringify(e));
      w.hostCommit();
    });
    const da = await p
      .waitForFunction(() => [...document.querySelectorAll('#fly > *, #announce > *')].some((e) => /am niedrigsten|rolled lowest/.test(e.textContent ?? '')), null, { timeout: 15_000, polling: 50 })
      .then(() => true, () => false);
    await p.waitForTimeout(400);
    const o = await p.evaluate(overlapFindings);
    await p.screenshot({ path: `bilder/deckel-${s}.png` });
    await p.waitForTimeout(500);
    const z = await p.evaluate(() => ({ g: (window as unknown as { gesehen: string[] }).gesehen, log: window.__schnautz!.App.view!.log.slice(-5) }));
    appendFileSync('bilder/deckel.txt', `== ${s} da ${da} | ${o.join('; ') || 'frei'}\n${z.g.join('\n')}\n${JSON.stringify(z.log)}\n`);
  });
