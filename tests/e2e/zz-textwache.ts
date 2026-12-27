/* Nur Prüfzweig: liest laufend alle sichtbaren Texte am Tisch und merkt sich deutsche Reste und mitten im Wort Umbrochenes */
import type { BrowserContext, Page } from '@playwright/test';

export interface Fund {
  wo: string;
  text: string;
  was: string[];
}

export const wache = (ctx: BrowserContext): Promise<unknown> =>
  ctx.addInitScript(() => {
    const DEUTSCH =
      /[äöüÄÖÜß„]|\b(der|das|und|ist|nicht|keine?|mit|von|vom|zum|zur|auf|für|deine?|eine?|noch|schon|hier|du|bist|hast|dran|sonst|oder|Tisch|Karten?|Spiel|Partie|Runden?|Leute|Gastgeber|Punkten?|Punkte|Revanche|Mau|Stapel|Ablage|Farbe|Herz|Pik|Kreuz|Karo|satt|futsch|Regeln|Weiter|Bereit|Schwein|KI)\b/;
    const alle = new Map<string, Fund>();
    const w = window as unknown as { __texte: Map<string, Fund>; __lies: () => void };
    interface Fund { wo: string; text: string; was: string[] } // prettier-ignore
    w.__texte = alle;
    w.__lies = () => {
      for (const root of document.querySelectorAll(
        '#scr-game, #overlay, #modal, #fly, #announce, #menu, .toast, .top',
      )) {
        if (!root.getClientRects().length && !root.children.length) continue;
        const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (tw.nextNode()) {
          const n = tw.currentNode as Text;
          const el = n.parentElement!;
          const text = n.data.trim();
          if (!text || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
          const wo = el.closest('[id]')?.id + ' ' + el.tagName.toLowerCase() + '.' + [...el.classList].join('.');
          const was: string[] = [];
          if (DEUTSCH.test(text)) was.push('deutsch');
          const cs = getComputedStyle(el);
          if (
            el.scrollWidth > el.clientWidth + 1 &&
            el.clientWidth &&
            cs.overflowX !== 'visible' &&
            !el.closest('.nm, .sr')
          )
            was.push(`abgeschnitten ${el.scrollWidth}/${el.clientWidth}`);
          for (const m of n.data.matchAll(/[\p{L}\p{N}'’]{2,}/gu)) {
            const r = document.createRange();
            r.setStart(n, m.index);
            r.setEnd(n, m.index + m[0].length);
            const y = [...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => x.top + x.height / 2);
            // Schräg stehende Schilder geben ein Rechteck je Zeile, erst ein Sprung um eine halbe Zeile zählt
            if (y.length > 1 && Math.max(...y) - Math.min(...y) > parseFloat(cs.fontSize) * 0.6)
              was.push(`bricht in „${m[0]}“`);
          }
          const key = `${wo}|${text.replace(/\d+/g, '#')}`;
          const alt = alle.get(key);
          if (!alt) alle.set(key, { wo, text, was: was.map((x) => `${innerWidth}: ${x}`) });
          else for (const x of was) if (!alt.was.some((a) => a.endsWith(x))) alt.was.push(`${innerWidth}: ${x}`);
        }
        for (const e of root.querySelectorAll('[aria-label], [title], [placeholder]'))
          for (const a of ['aria-label', 'title', 'placeholder']) {
            const t = e.getAttribute(a);
            if (!t || !e.getClientRects().length) continue;
            const key = `@${a}|${t.replace(/\d+/g, '#')}`;
            if (!alle.has(key)) alle.set(key, { wo: `@${a}`, text: t, was: DEUTSCH.test(t) ? ['deutsch'] : [] });
          }
      }
      const sr = document.querySelector('#sr-say')?.textContent?.trim();
      if (sr && !alle.has(`sr|${sr}`))
        alle.set(`sr|${sr}`, { wo: 'sr', text: sr, was: DEUTSCH.test(sr) ? ['deutsch'] : [] });
    };
    addEventListener('DOMContentLoaded', () => setInterval(w.__lies, 400));
  });

/** Alle Texte ausgeben, zurück kommt nur, was einen Fund hat */
export async function bericht(page: Page, name: string): Promise<Fund[]> {
  const t = await page.evaluate(() => {
    const w = window as unknown as { __texte: Map<string, Fund>; __lies: () => void };
    interface Fund { wo: string; text: string; was: string[] } // prettier-ignore
    w.__lies();
    return [...w.__texte.values()];
  });
  for (const f of t) console.log(`TEXT ${name} | ${f.wo} | ${f.text.replace(/\s+/g, ' ')}`);
  const funde = t.filter((f) => f.was.length);
  for (const f of funde) console.log(`FUND ${name} | ${f.wo} | ${f.text} | ${f.was.join(', ')}`);
  return funde;
}
