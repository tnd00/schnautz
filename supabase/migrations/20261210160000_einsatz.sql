-- W37 (2.20): Grundeinsatz offener Tische im Verzeichnis, nur für die App (die Webseite zeigt und rechnet nichts davon).
-- 1. offene_tische_daten bekommt die Spalte stake (null oder 100 mal 1, 2, 4, 8, 16, 32).
-- 2. tisch_melden nimmt p_stake mit Standard null, alte Aufrufe mit zehn Werten bleiben gültig. Rumpf sonst wie in
--    20261210120000_pasch.sql. Die alte Signatur wird gelöscht, sonst gäbe es zwei Überladungen und PostgREST könnte
--    alte Aufrufe nicht mehr zuordnen. Mit dem Löschen gehen die Rechte verloren, sie stehen unten neu.
-- 3. Nachtrag der App: Spalte konten (Konto-Kennungen der Plätze) und Parameter p_konten mit Standard null. Der
--    Gastgeber schickt sie nur an Tischen mit Einsatz, jede Meldung ersetzt die Liste. Leer heißt, niemand darf setzen.
--    Die öffentliche Liste offene_tische liefert sie nicht aus, sie ist nur für den Server der App.
-- 4. offene_tische liefert stake mit. Ein anderer Rückgabetyp geht nicht per create or replace, also auch löschen.
-- Alles in einer Transaktion, die Funktionen fehlen also nie. Noch nicht eingespielt, nur nach OK des Users per Werkzeug.

alter table public.offene_tische_daten
  add column if not exists stake int check (stake is null or stake in (100, 200, 400, 800, 1600, 3200)),
  add column if not exists konten uuid[] not null default '{}';

drop function if exists public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[]);
drop function if exists public.offene_tische(text);

create function public.tisch_melden(p_code text, p_schluessel text, p_spiel text, p_frei int, p_plaetze int, p_laeuft boolean, p_gastgeber text, p_version text, p_kennung text, p_leute text[], p_stake int default null, p_konten uuid[] default null)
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
          version = p_version, kennung = p_kennung, stake = p_stake, konten = v_konten, gemeldet = now(), ip_hash = coalesce(ip, t.ip_hash),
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
    insert into public.offene_tische_daten (code, spiel, frei, plaetze, laeuft, gastgeber, version, kennung, stake, konten, schluessel_hash, ip_hash, leute)
    values (p_code, p_spiel, p_frei, p_plaetze, p_laeuft, p_gastgeber, p_version, p_kennung, p_stake, v_konten, h, ip, v_leute);
  end if;

  return jsonb_build_object('gesperrt', coalesce((
    select jsonb_agg(distinct l.k)
    from unnest(p_leute) as l(k)
    where exists (select 1 from public.gesperrt g where g.kennung = l.k)
  ), '[]'::jsonb));
end
$$;

-- Liste gemischt: Lobby vor laufender Partie, sonst Zufall. Wie in 20261209130000_offene_tische_2.sql, dazu stake
create function public.offene_tische(p_version text)
returns table (code text, spiel text, frei int, plaetze int, laeuft boolean, gastgeber text, kennung text, stake int)
language sql
volatile
security definer
set search_path = ''
as $$
  select t.code, t.spiel, t.frei, t.plaetze, t.laeuft, t.gastgeber, t.kennung, t.stake
  from public.offene_tische_daten t
  where t.gemeldet > now() - interval '90 seconds'
    and t.frei > 0
    and t.version = p_version
    and not exists (select 1 from public.gesperrt g where g.kennung = t.kennung)
  order by t.laeuft, random()
  limit 100
$$;

revoke all on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[]) from public;
revoke all on function public.offene_tische(text) from public;
grant execute on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[]) to anon, authenticated;
grant execute on function public.offene_tische(text) to anon, authenticated;
