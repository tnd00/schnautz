-- Spiele-Hub (2.17): Pasch darf ins Verzeichnis offener Tische und ins Spiel-Log.
-- 1. tisch_melden nimmt 'pasch' als Spiel an. Sonst unverändert gegenüber 20261209130000_offene_tische_2.sql
--    (Stand vom 9.12. live verglichen), Rechte bleiben bei create or replace erhalten.
-- 2. spiellog: Die Bedingung auf spiel kennt 'pasch' (gleicher Name, in einem Schritt getauscht, keine Zeile geht verloren).
-- Ältere Seiten sehen Pasch-Tische nicht, die Liste zeigt nur Tische der eigenen Version (offene_tische).
-- Wird erst nach dem OK des Users eingespielt, Schreibzugriffe bestätigt der Supabase-Server nur im Terminal.

alter table public.spiellog
  drop constraint if exists spiellog_spiel_check,
  add constraint spiellog_spiel_check check (spiel = any (array['schnautz', 'shithead', 'durak', 'cabo', 'pasch']));

create or replace function public.tisch_melden(p_code text, p_schluessel text, p_spiel text, p_frei int, p_plaetze int, p_laeuft boolean, p_gastgeber text, p_version text, p_kennung text, p_leute text[])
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
  if coalesce(cardinality(p_leute), 0) > 8 then
    raise exception 'Zu viele Leute' using errcode = '22023';
  end if;
  if exists (select 1 from public.gesperrt g where g.kennung = p_kennung) then
    raise exception 'Gesperrt' using errcode = '42501';
  end if;
  v_leute := coalesce(array(select distinct l.k from unnest(p_leute) as l(k) where l.k ~ '^[0-9a-f]{16}$'), '{}');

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
          version = p_version, kennung = p_kennung, gemeldet = now(), ip_hash = coalesce(ip, t.ip_hash),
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
    insert into public.offene_tische_daten (code, spiel, frei, plaetze, laeuft, gastgeber, version, kennung, schluessel_hash, ip_hash, leute)
    values (p_code, p_spiel, p_frei, p_plaetze, p_laeuft, p_gastgeber, p_version, p_kennung, h, ip, v_leute);
  end if;

  return jsonb_build_object('gesperrt', coalesce((
    select jsonb_agg(distinct l.k)
    from unnest(p_leute) as l(k)
    where exists (select 1 from public.gesperrt g where g.kennung = l.k)
  ), '[]'::jsonb));
end
$$;
