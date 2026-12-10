-- 2.21.0 Sicherheits-Paket (W45, W46). Noch nicht eingespielt: nur nach OK des Users, abgestimmt mit schnautz-a7,
-- und vor dem Push von 2.21 (sonst findet 2.21 das Verzeichnis nicht, weil es p_geraet mitschickt).
--
-- 1. W45 tisch_melden nimmt p_geraet (Gerätekennung im Klartext, Standard null). Der Server rechnet daraus die
--    Kennung nach und lehnt fremde ab. Pflicht ab Version 2.21.0. 2.20 und älter rufen ohne p_geraet auf und laufen
--    weiter, ihre Tische stehen aber nur in der Liste derselben Version (offene_tische filtert nach Version). Wer eine
--    fremde Kennung kopieren will, braucht damit deren Gerätekennung. Rumpf sonst wie in 20261210200000_regeln.sql
--    (W57, 13 Werte), die alte Signatur muss weg (sonst zwei Überladungen), die Rechte stehen unten neu.
-- 2. W45 meldungen merkt sich Kennung und IP-Hash des Tisches aus den Server-Daten (tisch_kennung, tisch_ip), damit
--    eine Meldung nicht nur an der Kennung hängt, die der Melder nennt. Rumpf von meldung sonst wie in
--    20261210140000_meldung_chat.sql, gleiche Signatur.
-- 3. W46 spiellog bekommt eine Mengengrenze: höchstens 60 Zeilen je Minute und 3000 je Tag für alle zusammen (heute
--    rund zehn am Tag). Die Grenze gilt für alle zusammen: Ein Skript kann damit das Spiel-Log bis zum nächsten Tag
--    lahmlegen (3000 Zeilen in 50 Minuten), aber die Datenbank nicht füllen. Das Log ist nur Statistik.
-- Alles in einer Transaktion (wie apply_migration sie öffnet), die Funktionen fehlen also nie.

alter table public.meldungen add column if not exists tisch_kennung text;
alter table public.meldungen add column if not exists tisch_ip text;

drop function if exists public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[], text[]);

create function public.tisch_melden(p_code text, p_schluessel text, p_spiel text, p_frei int, p_plaetze int, p_laeuft boolean, p_gastgeber text, p_version text, p_kennung text, p_leute text[], p_stake int default null, p_konten uuid[] default null, p_regeln text[] default null, p_geraet text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  h bytea;
  alt public.offene_tische_daten;
  ip text;
  v_leute text[];
  v_konten uuid[];
  v_regeln text[];
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{5}$' then
    raise exception 'Code ungültig' using errcode = '22023';
  end if;
  if p_spiel is null or p_spiel not in ('schnautz', 'shithead', 'durak', 'cabo', 'pasch') then
    raise exception 'Spiel ungültig' using errcode = '22023';
  end if;
  if p_plaetze is null or p_plaetze < 2 or p_plaetze > 8 or p_frei is null or p_frei < 0 or p_frei > p_plaetze then
    raise exception 'Plätze ungültig' using errcode = '22023';
  end if;
  if p_laeuft is null then
    raise exception 'Stand ungültig' using errcode = '22023';
  end if;
  if p_gastgeber is null or char_length(p_gastgeber) < 1 or char_length(p_gastgeber) > 16 then
    raise exception 'Name ungültig' using errcode = '22023';
  end if;
  if not public.name_ok(p_gastgeber) then
    raise exception 'Name gesperrt' using errcode = '22023';
  end if;
  if p_version is null or p_version !~ '^\d+\.\d+\.\d+$' then
    raise exception 'Version ungültig' using errcode = '22023';
  end if;
  if p_kennung is null or p_kennung !~ '^[0-9a-f]{16}$' then
    raise exception 'Kennung ungültig' using errcode = '22023';
  end if;
  -- W45: Die Kennung rechnet der Server aus der Gerätekennung nach (wie deviceHash im Client: die ersten 16 Hex von
  -- sha256). Ab 2.21.0 Pflicht, ältere Fassungen melden weiter ohne und stehen nur in ihrer eigenen Liste.
  if p_geraet is not null then
    if char_length(p_geraet) < 8 or char_length(p_geraet) > 64 or p_geraet !~ '^[0-9A-Za-z_-]+$' then
      raise exception 'Gerät ungültig' using errcode = '22023';
    end if;
    if left(encode(extensions.digest(p_geraet, 'sha256'), 'hex'), 16) <> p_kennung then
      raise exception 'Kennung passt nicht' using errcode = '42501';
    end if;
  elsif string_to_array(p_version, '.')::int[] >= array[2, 21, 0] then
    raise exception 'Gerät fehlt' using errcode = '22023';
  end if;
  if p_schluessel is null or char_length(p_schluessel) < 16 or char_length(p_schluessel) > 64 then
    raise exception 'Schlüssel ungültig' using errcode = '22023';
  end if;
  if p_stake is not null and p_stake not in (100, 200, 400, 800, 1600, 3200) then
    raise exception 'Einsatz ungültig' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_leute), 0) > 8 then
    raise exception 'Zu viele Leute' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_konten), 0) > p_plaetze then
    raise exception 'Zu viele Konten' using errcode = '22023';
  end if;
  if exists (select 1 from public.gesperrt g where g.kennung = p_kennung) then
    raise exception 'Gesperrt' using errcode = '42501';
  end if;
  v_leute := coalesce(array(select distinct l.k from unnest(p_leute) as l(k) where l.k ~ '^[0-9a-f]{16}$'), '{}');
  -- Konten nur mit Einsatz, ohne Doppelte und ohne null
  v_konten := case when p_stake is null then '{}'
    else coalesce(array(select distinct k.k from unnest(p_konten) as k(k) where k.k is not null), '{}') end;

  -- W57: nur Einträge der festen Form, höchstens 16
  v_regeln := coalesce(array(select r.r from unnest(p_regeln) with ordinality as r(r, i)
    where r.r ~ '^[A-Za-z0-9_.=]{1,24}$' order by r.i limit 16), '{}');

  delete from public.offene_tische_daten t where t.gemeldet < now() - interval '1 hour';

  h := extensions.digest(p_schluessel, 'sha256');
  select * into alt from public.offene_tische_daten t where t.code = p_code for update;
  if found then
    if alt.schluessel_hash is distinct from h then
      raise exception 'Schlüssel passt nicht' using errcode = '42501';
    end if;
    -- Ein veralteter (oder geschlossener) Eintrag zählt wie ein neuer, sonst ließe sich die Grenze umgehen:
    -- drei Codes anlegen, veralten lassen, drei neue anlegen, die alten wieder auffrischen
    if alt.gemeldet < now() - interval '90 seconds' then
      ip := public.ip_hash();
      if (select count(*) from public.offene_tische_daten t
          where t.ip_hash = ip and t.code <> p_code and t.gemeldet > now() - interval '90 seconds') >= 3 then
        raise exception 'Zu viele Tische' using errcode = '42501';
      end if;
      if (select count(*) from public.offene_tische_daten t
          where t.code <> p_code and t.gemeldet > now() - interval '90 seconds') >= 300 then
        raise exception 'Verzeichnis voll' using errcode = '42501';
      end if;
    end if;
    if alt.gemeldet < now() - interval '5 seconds' then
      update public.offene_tische_daten t
      set spiel = p_spiel, frei = p_frei, plaetze = p_plaetze, laeuft = p_laeuft, gastgeber = p_gastgeber,
          version = p_version, kennung = p_kennung, stake = p_stake, konten = v_konten, regeln = v_regeln, gemeldet = now(), ip_hash = coalesce(ip, t.ip_hash),
          leute = array(select distinct u.x from unnest(t.leute || v_leute) as u(x) limit 16)
      where t.code = p_code;
    end if;
  else
    ip := public.ip_hash();
    if (select count(*) from public.offene_tische_daten t
        where t.ip_hash = ip and t.gemeldet > now() - interval '90 seconds') >= 3 then
      raise exception 'Zu viele Tische' using errcode = '42501';
    end if;
    if (select count(*) from public.offene_tische_daten t where t.gemeldet > now() - interval '90 seconds') >= 300 then
      raise exception 'Verzeichnis voll' using errcode = '42501';
    end if;
    insert into public.offene_tische_daten (code, spiel, frei, plaetze, laeuft, gastgeber, version, kennung, stake, konten, regeln, schluessel_hash, ip_hash, leute)
    values (p_code, p_spiel, p_frei, p_plaetze, p_laeuft, p_gastgeber, p_version, p_kennung, p_stake, v_konten, v_regeln, h, ip, v_leute);
  end if;

  return jsonb_build_object('gesperrt', coalesce((
    select jsonb_agg(distinct l.k)
    from unnest(p_leute) as l(k)
    where exists (select 1 from public.gesperrt g where g.kennung = l.k)
  ), '[]'::jsonb));
end
$$;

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

  insert into public.meldungen (code, name, grund, melder, gemeldet, ip_hash, kind, text, geprueft, tisch_kennung, tisch_ip)
  values (p_code, p_name, p_grund, coalesce(p_melder, ''), coalesce(p_gemeldet, ''), ip, coalesce(p_kind, ''),
    case when chat then p_text end, bekannt,
    -- Nur nachgerechnete Kennungen (ab 2.21.0 Pflicht), ältere Fassungen können eine fremde eintragen
    case when bekannt and string_to_array(tisch.version, '.')::int[] >= array[2, 21, 0] then tisch.kennung end,
    case when bekannt then tisch.ip_hash end);
end
$$;

create or replace function public.spiellog_grenze()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.spiellog s where s.at > now() - interval '1 minute') >= 60
     or (select count(*) from public.spiellog s where s.at > now() - interval '1 day') >= 3000 then
    raise exception 'Zu viele Einträge' using errcode = '42501';
  end if;
  return new;
end
$$;

-- Der Trigger zählt zweimal je Zeile nach Zeit
create index if not exists spiellog_at on public.spiellog (at);

drop trigger if exists spiellog_grenze on public.spiellog;
create trigger spiellog_grenze before insert on public.spiellog for each row execute function public.spiellog_grenze();

revoke all on function public.spiellog_grenze() from public, anon, authenticated;
revoke all on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[], text[], text) from public;
grant execute on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[], text[], text) to anon, authenticated;
revoke all on function public.meldung(text, text, text, text, text, text, text) from public;
grant execute on function public.meldung(text, text, text, text, text, text, text) to anon, authenticated;
