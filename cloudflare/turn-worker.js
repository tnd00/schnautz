// Schnautz: TURN-Zugangsdaten für Web und App (Cloudflare Worker „schnautz“)
// Secrets im Worker: TURN_KEY_ID und TURN_KEY_API_TOKEN (Realtime > TURN). Binding RL: Rate Limiting je IP.
// Gibt nur Zugangsdaten für 6 h (die Webseite merkt sie sich 2 h) aus, der Schlüssel selbst bleibt geheim.
// Quelle des von Hand ausgerollten Workers (W50), so seit 10.12. 13:32Z bei Cloudflare. Einstellungen dort:
// compatibility_date 2026-11-27, Binding RL Rate Limiting 20 Anfragen je 60 s und IP. Änderungen erst hier, dann ausrollen.

// tnd00.github.io ist die Webseite, capacitor://localhost die iOS-App, https://localhost die Android-App,
// localhost, 127.0.0.1 und 192.168.x.x nur für die Entwicklung (Vite, Testbuilds der App mit Dev-Adresse)
const ERLAUBT =
  /^(https:\/\/tnd00\.github\.io|capacitor:\/\/localhost|https:\/\/localhost|http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?)$/;
const TTL = 21600;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    // Fremde Webseiten und Aufrufe ohne Herkunft bekommen nichts (gegen Skripte außerhalb eines Browsers hilft nur die Begrenzung)
    if (!ERLAUBT.test(origin))
      return new Response('Herkunft nicht erlaubt', { status: 403, headers: { Vary: 'Origin' } });
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'GET') return new Response('Nur GET', { status: 405, headers: cors });

    const ip = req.headers.get('CF-Connecting-IP') || 'ohne';
    if (env.RL && !(await env.RL.limit({ key: ip })).success)
      return new Response('Zu viele Anfragen', { status: 429, headers: { ...cors, 'Retry-After': '60' } });

    const r = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: TTL }),
      },
    );
    if (!r.ok) return new Response('TURN nicht erreichbar', { status: 502, headers: cors });
    const j = await r.json();
    // Port 53 blockieren Browser, er kostet nur Wartezeit
    j.iceServers = (j.iceServers || []).map((s) => ({
      ...s,
      urls: [].concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)),
    }));
    return new Response(JSON.stringify(j), {
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  },
};
