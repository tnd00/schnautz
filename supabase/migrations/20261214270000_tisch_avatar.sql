-- S6 (Wunsch des Users „überall die Figur statt der Initiale“, Auftrag a0 14.12.2026): Der Gastgeber meldet seinen Avatar ins
-- Verzeichnis offener Tische, offene_tische gibt ihn zurück. Gehört ins Web-Repo (web-main nimmt die Datei in seine
-- Migrationen auf), geschrieben von server im Swift-Repo unter supabase/web/, weil das Verzeichnis lokal sonst fehlt.
-- Geprüft mit tools/tischavatar-probe.sh gegen den lokal aus den Web-Migrationen (v2-9) nachgebauten Web-Teil.
-- Rumpf von tisch_melden wie in 20261214160000_regeln_offen.sql, dazu p_avatar: nur Kennungen aus konto.items mit
-- art avatar, sonst null. Die alte Signatur wird zuerst entfernt, sonst stünden zwei Funktionen nebeneinander und Aufrufe
-- ohne p_avatar bekämen PGRST203. Aufrufe ohne p_avatar gehen danach unverändert (default null).
-- offene_tische bekommt die Spalte avatar dazu (neuer Rückgabetyp, deshalb drop und create).

alter table public.offene_tische_daten add column if not exists avatar text;

drop function if exists public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[], text[], text);
drop function if exists public.offene_tische(text);

create function public.tisch_melden(p_code text, p_schluessel text, p_spiel text, p_frei int, p_plaetze int, p_laeuft boolean, p_gastgeber text, p_version text, p_kennung text, p_leute text[], p_stake int default null, p_konten uuid[] default null, p_regeln text[] default null, p_geraet text default null, p_avatar text default null)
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
  v_avatar text;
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
  -- W62: Zeit nur in Stufen, höchstens 3 Sonderregeln, kein Schlüssel doppelt (konto.regeln_ok, Swift-Repo). Erst ab
  -- 2.24.0: ältere Web-Fassungen und die App 0.8.1 melden andere Zeiten und mehr Regeln und bleiben im Verzeichnis.
  -- Geprüft wird p_regeln wie gemeldet, vor dem Kürzen auf 16 Einträge, damit nichts still verschwindet
  if string_to_array(p_version, '.')::int[] >= array[2, 24, 0] and not konto.regeln_ok(p_spiel, p_regeln) then
    raise exception 'Sonderregeln ungültig' using errcode = '22023';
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

  -- S6: nur bekannte Avatar-Kennungen aus konto.items, alles andere wird still null (der Aufruf scheitert daran nie)
  v_avatar := case when char_length(p_avatar) <= 64
    and exists (select 1 from konto.items i where i.id = p_avatar and i.art = 'avatar') then p_avatar end;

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
          version = p_version, kennung = p_kennung, stake = p_stake, konten = v_konten, regeln = v_regeln, avatar = v_avatar, gemeldet = now(), ip_hash = coalesce(ip, t.ip_hash),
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
    insert into public.offene_tische_daten (code, spiel, frei, plaetze, laeuft, gastgeber, version, kennung, stake, konten, regeln, schluessel_hash, ip_hash, leute, avatar)
    values (p_code, p_spiel, p_frei, p_plaetze, p_laeuft, p_gastgeber, p_version, p_kennung, p_stake, v_konten, v_regeln, h, ip, v_leute, v_avatar);
  end if;

  return jsonb_build_object('gesperrt', coalesce((
    select jsonb_agg(distinct l.k)
    from unnest(p_leute) as l(k)
    where exists (select 1 from public.gesperrt g where g.kennung = l.k)
  ), '[]'::jsonb));
end
$$;

create function public.offene_tische(p_version text)
returns table (code text, spiel text, frei int, plaetze int, laeuft boolean, gastgeber text, kennung text, stake int, regeln text[], avatar text)
language sql
volatile
security definer
set search_path = ''
as $$
  select t.code, t.spiel, t.frei, t.plaetze, t.laeuft, t.gastgeber, t.kennung, t.stake, t.regeln, t.avatar
  from public.offene_tische_daten t
  where t.gemeldet > now() - interval '90 seconds'
    and t.frei > 0
    and t.version = p_version
    and not exists (select 1 from public.gesperrt g where g.kennung = t.kennung)
  order by t.laeuft, random()
  limit 100
$$;

revoke all on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[], text[], text, text) from public;
revoke all on function public.offene_tische(text) from public;
grant execute on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[], text[], text, text) to anon, authenticated;
grant execute on function public.offene_tische(text) to anon, authenticated;
