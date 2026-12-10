// Edge Function (Deno): schickt bei jeder Meldung (offener Tisch, seit W34 auch Chat an jedem Tisch) eine Mail per
// Resend. Aufgerufen vom Trigger auf public.meldungen mit nur der Nummer der Meldung. Die Funktion liest die Zeile
// selbst mit dem Geheimschlüssel des Projekts und setzt gemailt, bevor sie mailt. Ein fremder Aufruf kann so
// höchstens eine echte Meldung einmal mailen.
// Deploy mit verify_jwt aus. Secrets: RESEND_API_KEY, MAIL_TO.

/** Eine Zeile der Mail: Zeilenumbrüche und anderer Leerraum werden zu einem Leerzeichen, damit kein Feld eine eigene
 * Zeile (etwa ein falsches „Zum Sperren“) vortäuschen kann */
const zeile = (v: unknown, max: number): string =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .slice(0, max);
const kurz = (v: unknown): string => zeile(v, 60);

/** Geheimschlüssel des Projekts: neuer Schlüssel „default“, sonst der alte service_role-Schlüssel */
function secretKey(): string {
  try {
    const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
    if (typeof k === 'string' && k) return k;
  } catch {
    /* alter Schlüssel */
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

/** Zugriff auf die Tabelle meldungen mit dem Geheimschlüssel */
function db(path: string, init: RequestInit = {}): Promise<Response> {
  const key = secretKey();
  const headers: Record<string, string> = {
    apikey: key,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
  // Neue Schlüssel gehen nur in apikey, der alte ist ein JWT und braucht Authorization
  if (!key.startsWith('sb_')) headers.Authorization = `Bearer ${key}`;
  return fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/meldungen?${path}`, { ...init, headers });
}

/** Markiert die Meldung als gemailt und liefert sie, nur wenn sie es noch nicht war */
async function claim(id: number): Promise<Record<string, unknown> | null> {
  const res = await db(`id=eq.${id}&gemailt=is.false`, { method: 'PATCH', body: JSON.stringify({ gemailt: true }) });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows[0] ? (rows[0] as Record<string, unknown>) : null;
}

/** Schon 20 Mails in der letzten Stunde oder 50 am Tag? Dann nicht mailen, auch wenn jemand Nummern durchzählt */
async function zuViel(): Promise<boolean> {
  const tag = new Date(Date.now() - 86_400_000).toISOString();
  const res = await db(`gemailt=is.true&zeit=gt.${tag}&select=zeit`).catch(() => null);
  if (!res?.ok) return true;
  const rows = (await res.json()) as { zeit: string }[];
  const stunde = Date.now() - 3_600_000;
  return rows.length >= 50 || rows.filter((r) => Date.parse(r.zeit) > stunde).length >= 20;
}

/** Scheitert der Versand, bleibt die Meldung offen */
const unclaim = (id: number): Promise<unknown> =>
  db(`id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ gemailt: false }) }).catch(() => undefined);

/** Wie viele verschiedene Geräte und Anschlüsse dieselbe Kennung in den letzten 24 Stunden gemeldet haben */
async function wieOft(kennung: string): Promise<string> {
  if (!/^[0-9a-f]{16}$/.test(kennung)) return '';
  const seit = new Date(Date.now() - 86_400_000).toISOString();
  const res = await db(`gemeldet=eq.${kennung}&zeit=gt.${seit}&select=melder,ip_hash`).catch(() => null);
  if (!res?.ok) return '';
  const rows = (await res.json()) as { melder?: string; ip_hash?: string }[];
  const melder = new Set(rows.map((r) => r.melder || '?')).size;
  const netze = new Set(rows.map((r) => r.ip_hash || '?')).size;
  return `In 24 Stunden ${rows.length} Meldungen zu dieser Kennung, von ${melder} Geräten aus ${netze} Netzen.`;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return new Response('Nur POST', { status: 405 });
  let id: number;
  try {
    id = Number((await req.json())?.id);
  } catch {
    return new Response('Kein JSON', { status: 400 });
  }
  if (!Number.isSafeInteger(id) || id < 1) return new Response('Keine Nummer', { status: 400 });
  // Ohne Mail-Zugang nichts als gemailt markieren, die Meldung bleibt in der Tabelle offen
  if (!Deno.env.get('RESEND_API_KEY') || !Deno.env.get('MAIL_TO')) return new Response('Mail fehlt', { status: 503 });

  if (await zuViel()) return new Response('Genug für heute', { status: 429 });
  const m = await claim(id).catch(() => null);
  if (!m) return new Response('Nichts zu tun', { status: 200 });

  const code = kurz(m.code);
  const gemeldet = kurz(m.gemeldet);
  // W34: Chatmeldungen gibt es an jedem Tisch, sie tragen die gemeldete Nachricht (höchstens 240 Zeichen)
  const chat = m.kind === 'chat';
  const nachricht = zeile(m.text, 240);
  // Chat an einem Tisch außerhalb der Liste: Ob die Kennung dort saß, konnte niemand prüfen
  const ungeprueft = m.geprueft === false ? ' (Kennung ungeprüft, Tisch nicht in der Liste)' : '';
  const sperren = /^[0-9a-f]{16}$/.test(gemeldet)
    ? `Zum Sperren in Supabase:\ninsert into public.gesperrt (kennung) values ('${gemeldet}');`
    : 'Ohne Kennung lässt sich dieses Gerät nicht sperren.';
  const text = [
    chat ? 'Neue Meldung zu einer Chatnachricht.' : 'Neue Meldung an einem offenen Tisch.',
    '',
    `Code: ${code}`,
    `Name: ${kurz(m.name)}`,
    `Grund: ${kurz(m.grund)}`,
    ...(chat ? [`Nachricht: ${nachricht}`] : []),
    `Zeit: ${kurz(m.zeit)}`,
    `Gemeldete Kennung: ${gemeldet || 'keine'}${gemeldet ? ungeprueft : ''}`,
    await wieOft(gemeldet),
    '',
    sperren,
  ].join('\n');

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Schnautz <onboarding@resend.dev>',
        to: Deno.env.get('MAIL_TO'),
        subject: `Schnautz: Meldung zu ${chat ? 'Chat an ' : ''}Tisch ${code}`,
        text,
      }),
    });
    if (res.ok) return new Response('ok', { status: 200 });
  } catch {
    /* unten wie ein gescheiterter Versand */
  }
  await unclaim(id);
  return new Response('Mail gescheitert', { status: 502 });
});
