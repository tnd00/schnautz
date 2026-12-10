-- W34 (2.19): Chat melden. Meldungen tragen die Art (kind, bisher immer leer, neu 'chat') und die gemeldete
-- Nachricht (text, höchstens 240 Zeichen). Chat gibt es an jedem Tisch, auch an privaten: Eine Chatmeldung braucht
-- deshalb keinen Tisch aus der Liste. Steht der Tisch dort, gilt weiter, dass die Kennung dort saß. Sonst ist die
-- gemeldete Kennung ungeprüft (geprueft false), die Mail sagt das dazu.
-- Alte Aufrufe ohne p_kind und p_text bleiben gültig (Standardwerte), der Client schickt beides nur bei Chatmeldungen.
-- Wird erst nach dem OK des Users eingespielt, danach die Edge Function meldung-mail neu deployen.

alter table public.meldungen add column if not exists kind text not null default '';
alter table public.meldungen add column if not exists text text;
alter table public.meldungen add column if not exists geprueft boolean not null default true;

-- Die alte Fassung mit fünf Werten muss weg, sonst wären Aufrufe mit fünf Werten mehrdeutig
drop function if exists public.meldung(text, text, text, text, text);

create or replace function public.meldung(
  p_code text,
  p_name text,
  p_grund text,
  p_melder text,
  p_gemeldet text,
  p_kind text default null,
  p_text text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ip text;
  tisch public.offene_tische_daten;
  chat boolean := coalesce(p_kind, '') = 'chat';
  bekannt boolean;
begin
  if p_grund is null or p_grund not in ('name', 'verhalten', 'spam') then
    raise exception 'Grund ungültig' using errcode = '22023';
  end if;
  if coalesce(p_kind, '') not in ('', 'chat') then
    raise exception 'Art ungültig' using errcode = '22023';
  end if;
  if chat and (p_text is null or char_length(btrim(p_text)) = 0 or char_length(p_text) > 240) then
    raise exception 'Nachricht ungültig' using errcode = '22023';
  end if;
  if not chat and p_text is not null then
    raise exception 'Nachricht nur bei Chat' using errcode = '22023';
  end if;
  if p_code is null or p_code !~ '^[A-Z0-9]{5}$' then
    raise exception 'Code ungültig' using errcode = '22023';
  end if;
  if p_name is null or char_length(p_name) > 24 then
    raise exception 'Name ungültig' using errcode = '22023';
  end if;
  if coalesce(p_melder, '') !~ '^([0-9a-f]{16})?$' or coalesce(p_gemeldet, '') !~ '^([0-9a-f]{16})?$' then
    raise exception 'Kennung ungültig' using errcode = '22023';
  end if;
  select * into tisch from public.offene_tische_daten t where t.code = p_code;
  -- found gilt nur bis zur nächsten Anweisung (das delete unten setzt es neu)
  bekannt := found;
  if not bekannt and not chat then
    raise exception 'Tisch unbekannt' using errcode = '22023';
  end if;
  if bekannt and coalesce(p_gemeldet, '') <> '' and p_gemeldet <> tisch.kennung and not (p_gemeldet = any (tisch.leute)) then
    raise exception 'Kennung saß nicht an diesem Tisch' using errcode = '22023';
  end if;

  delete from public.meldungen m where m.zeit < now() - interval '90 days';

  ip := public.ip_hash();
  if (select count(*) from public.meldungen m where m.ip_hash = ip and m.zeit > now() - interval '1 hour') >= 5 then
    raise exception 'Zu viele Meldungen' using errcode = '42501';
  end if;
  if coalesce(p_melder, '') <> '' and (select count(*) from public.meldungen m
      where m.melder = p_melder and m.zeit > now() - interval '1 hour') >= 5 then
    raise exception 'Zu viele Meldungen' using errcode = '42501';
  end if;
  if (select count(*) from public.meldungen m where m.zeit > now() - interval '1 hour') >= 60 then
    raise exception 'Zu viele Meldungen' using errcode = '42501';
  end if;

  insert into public.meldungen (code, name, grund, melder, gemeldet, ip_hash, kind, text, geprueft)
  values (p_code, p_name, p_grund, coalesce(p_melder, ''), coalesce(p_gemeldet, ''), ip, coalesce(p_kind, ''),
    case when chat then p_text end, bekannt);
end
$$;

-- Rechte wie in den Migrationen davor
revoke all on function public.meldung(text, text, text, text, text, text, text) from public;
grant execute on function public.meldung(text, text, text, text, text, text, text) to anon, authenticated;
