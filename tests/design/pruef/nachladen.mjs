// Bringt ein zweiter import() etwas, wenn der erste am Netz scheitert? Einmal bricht die Verbindung ab, einmal kommt 503
import { createServer } from 'node:http';
import * as pw from 'playwright';
for (const engine of ['chromium', 'webkit', 'firefox'])
  for (const art of ['abbruch', '503', 'nie']) {
    let n = 0;
    const s = createServer((q, r) => {
      if (q.url === '/') return r.setHeader('content-type', 'text/html').end('<p>x');
      n++;
      if (art === 'nie' || n <= 2) return art === '503' ? r.writeHead(503).end() : q.socket.destroy();
      r.setHeader('content-type', 'text/javascript').end('export const da = 1;');
    });
    await new Promise((f) => s.listen(0, '127.0.0.1', f));
    const b = await pw[engine].launch();
    const p = await b.newPage();
    await p.goto(`http://127.0.0.1:${s.address().port}/`);
    const aus = await p.evaluate(async () => {
      const aus = [];
      for (let i = 0; i < 5; i++) {
        aus.push(await import('/m.js').then(() => 'da', () => 'Fehler'));
        await new Promise((f) => setTimeout(f, 300));
      }
      return aus.join(' ');
    });
    console.log(`${engine} ${b.version()} ${art}: ${aus} | Anfragen ${n}`);
    await b.close();
    s.close();
  }
