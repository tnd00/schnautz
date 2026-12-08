// Edge Function (Deno): schickt bei jeder Meldung an einem offenen Tisch eine Mail per Resend.
// Aufgerufen vom Trigger auf public.meldungen, geschützt über die Kopfzeile x-hook. Deploy mit verify_jwt aus.

const kurz = (v: unknown): string => String(v ?? '').slice(0, 60);

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return new Response('Nur POST', { status: 405 });
  const secret = Deno.env.get('HOOK_SECRET');
  if (!secret || req.headers.get('x-hook') !== secret) return new Response('Nicht erlaubt', { status: 401 });

  let m: Record<string, unknown>;
  try {
    m = await req.json();
  } catch {
    return new Response('Kein JSON', { status: 400 });
  }
  const code = kurz(m.code);
  const gemeldet = kurz(m.gemeldet);
  const sperren = /^[0-9a-f]{16}$/.test(gemeldet)
    ? `Zum Sperren in Supabase:\ninsert into public.gesperrt (kennung) values ('${gemeldet}');`
    : 'Ohne Kennung lässt sich dieses Gerät nicht sperren.';
  const text = [
    'Neue Meldung an einem offenen Tisch.',
    '',
    `Code: ${code}`,
    `Name: ${kurz(m.name)}`,
    `Grund: ${kurz(m.grund)}`,
    `Zeit: ${kurz(m.zeit)}`,
    `Gemeldete Kennung: ${gemeldet || 'keine'}`,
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
        subject: `Schnautz: Meldung zu Tisch ${code}`,
        text,
      }),
    });
    return new Response(res.ok ? 'ok' : 'Mail gescheitert', { status: res.ok ? 200 : 502 });
  } catch {
    return new Response('Mail gescheitert', { status: 502 });
  }
});
