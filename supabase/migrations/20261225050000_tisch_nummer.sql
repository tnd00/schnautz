-- Die Nummer der Partie im Verzeichnis (Entwurf docs/plans/2026-12-25-partie-dran.md, von a0 angenommen 25.12.2026, Wunsch W114). Gehört
-- ins Web-Repo wie die anderen Dateien hier, web-main übernimmt sie. Braucht 60, denn sie ersetzt tisch_melden von dort.
-- p_since ist der Beginn des Abends, p_n die letzte Partie, die begonnen hat oder jetzt gleich beginnt. konto_setzen lässt damit keine
-- Zahlung für spätere Partien mehr zu (supabase/migrations/20261225030000_konto_partie_dran.sql).
-- Jede Meldung ersetzt beide. Ohne sie steht dort keine Nummer und alles läuft wie bisher, auch wenn ein älteres Web den Tisch übernimmt.

alter table public.offene_tische_daten add column if not exists since bigint, add column if not exists n integer;

-- Die alte Signatur muss weg, sonst ist ein Aufruf ohne die neuen Angaben mehrdeutig (PGRST203)
drop function if exists public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[], text[], text, text, text[], text);

create function public.tisch_melden(p_code text, p_schluessel text, p_spiel text, p_frei int, p_plaetze int, p_laeuft boolean, p_gastgeber text, p_version text, p_kennung text, p_leute text[], p_stake int default null, p_konten uuid[] default null, p_regeln text[] default null, p_geraet text default null, p_avatar text default null, p_nachfolger text[] default null, p_neu text default null, p_since bigint default null, p_n int default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  h bytea;
  h_neu bytea;
  alt public.offene_tische_daten;
  ip text;
  v_leute text[];
  v_konten uuid[];
  v_regeln text[];
  v_avatar text;
  v_nachfolger bytea[];
  v_wechsel boolean := false;
  v_verworfen boolean := false;
  v_since bigint;
  v_n int;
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
  -- 67: höchstens fünf Ziffern je Teil, sonst ließen sich beliebig lange Zeilen ablegen
  if p_version is null or p_version !~ '^\d{1,5}\.\d{1,5}\.\d{1,5}$' then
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
  if p_neu is not null and (char_length(p_neu) < 16 or char_length(p_neu) > 64) then
    raise exception 'Neuer Schlüssel ungültig' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_nachfolger), 0) > 7
     or exists (select 1 from unnest(p_nachfolger) as n(n) where n.n is null or char_length(n.n) < 16 or char_length(n.n) > 64) then
    raise exception 'Nachfolger ungültig' using errcode = '22023';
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

  -- 67: Beginn und Nummer der Partie, die dran ist, nur mit Einsatz. Was nicht passt, wird still null, dann gilt keine
  if p_stake is not null and p_since > 0 and p_n between 0 and 100000 then
    v_since := p_since;
    v_n := p_n;
  end if;

  delete from public.offene_tische_daten t where t.gemeldet < now() - interval '1 hour';

  h := extensions.digest(p_schluessel, 'sha256');
  h_neu := extensions.digest(p_neu, 'sha256');
  v_nachfolger := coalesce(array(select extensions.digest(n.n, 'sha256') from unnest(p_nachfolger) as n(n)), '{}');
  select * into alt from public.offene_tische_daten t where t.code = p_code for update;
  if found then
    if alt.schluessel_hash = h then
      v_wechsel := coalesce(h_neu <> h, false);             -- geordnete Übergabe
    elsif alt.schluessel_hash = h_neu then
      null;                                                 -- übernommen ist schon, nur die Antwort ging verloren
    elsif h = any (alt.nachfolger) then
      -- Der Gastgeber meldet spätestens alle 30 Sekunden. Solange er da sein kann, zählt nur sein Schlüssel
      if alt.gemeldet > now() - interval '75 seconds' then
        raise exception 'Zu früh' using errcode = 'PT409';
      end if;
      -- Die Schlüssel der Liste kennt auch der alte Gastgeber, deshalb nur mit einem frischen
      if h_neu is null or h_neu = any (alt.nachfolger) then
        raise exception 'Neuer Schlüssel fehlt' using errcode = '22023';
      end if;
      v_wechsel := true;
    else
      raise exception 'Schlüssel gilt nicht mehr' using errcode = 'PT410';
    end if;
    -- Ein veralteter (oder geschlossener) Eintrag zählt wie ein neuer, sonst ließe sich die Grenze umgehen:
    -- drei Codes anlegen, veralten lassen, drei neue anlegen, die alten wieder auffrischen
    -- Wer übernimmt, meldet von seinem eigenen Anschluss (steht auch in Meldungen als tisch_ip), dort gelten dieselben Grenzen
    if v_wechsel or alt.gemeldet < now() - interval '90 seconds' then
      ip := public.ip_hash();
      perform pg_advisory_xact_lock(hashtext('public.tisch_melden'));
      if (select count(*) from public.offene_tische_daten t
          where t.ip_hash = ip and t.code <> p_code and t.gemeldet > now() - interval '90 seconds') >= 3 then
        raise exception 'Zu viele Tische' using errcode = '42501';
      end if;
      if (select count(*) from public.offene_tische_daten t
          where t.code <> p_code and t.gemeldet > now() - interval '90 seconds') >= 300 then
        raise exception 'Verzeichnis voll' using errcode = '42501';
      end if;
    end if;
    -- Eine neuere Nummer kommt genau vor dem Start, darauf wartet der ganze Tisch. Eine ältere gilt erst nach den 5 Sekunden, sonst
    -- überschriebe eine Meldung, die im Netz hing, die Nummer der Partie, die gerade beginnt
    if v_wechsel or alt.gemeldet < now() - interval '5 seconds' or (v_n is not null and (alt.n is null or (v_since, v_n) > (alt.since, alt.n))) then
      update public.offene_tische_daten t
      set spiel = p_spiel, frei = p_frei, plaetze = p_plaetze, laeuft = p_laeuft, gastgeber = p_gastgeber,
          version = p_version, kennung = p_kennung, stake = p_stake, konten = v_konten, regeln = v_regeln, avatar = v_avatar, gemeldet = now(),
          since = v_since, n = v_n,
          schluessel_hash = case when v_wechsel then h_neu else t.schluessel_hash end, nachfolger = v_nachfolger, ip_hash = coalesce(ip, t.ip_hash),
          leute = array(select distinct u.x from unnest(t.leute || v_leute) as u(x) limit 16)
      where t.code = p_code;
    else
      v_verworfen := true;
    end if;
  else
    ip := public.ip_hash();
    -- 67: Gleichzeitige erste Meldungen zählen nacheinander. Dazu höchstens 30 Zeilen je Anschluss, auch veraltete und geschlossene:
    -- Sonst füllte einer das Verzeichnis mit melden, schließen, nächster Code
    perform pg_advisory_xact_lock(hashtext('public.tisch_melden'));
    if (select count(*) from public.offene_tische_daten t where t.ip_hash = ip) >= 30 then
      raise exception 'Zu viele Tische' using errcode = '42501';
    end if;
    if (select count(*) from public.offene_tische_daten t
        where t.ip_hash = ip and t.gemeldet > now() - interval '90 seconds') >= 3 then
      raise exception 'Zu viele Tische' using errcode = '42501';
    end if;
    if (select count(*) from public.offene_tische_daten t where t.gemeldet > now() - interval '90 seconds') >= 300 then
      raise exception 'Verzeichnis voll' using errcode = '42501';
    end if;
    insert into public.offene_tische_daten (code, spiel, frei, plaetze, laeuft, gastgeber, version, kennung, stake, konten, regeln, schluessel_hash, ip_hash, leute, avatar, nachfolger, since, n)
    values (p_code, p_spiel, p_frei, p_plaetze, p_laeuft, p_gastgeber, p_version, p_kennung, p_stake, v_konten, v_regeln, coalesce(h_neu, h), ip, v_leute, v_avatar, v_nachfolger, v_since, v_n);
  end if;

  return jsonb_build_object('gesperrt', coalesce((
    select jsonb_agg(distinct l.k)
    from unnest(p_leute) as l(k)
    where exists (select 1 from public.gesperrt g where g.kennung = l.k)
  ), '[]'::jsonb)) || case when v_verworfen then '{"verworfen": true}'::jsonb else '{}'::jsonb end;
end
$$;

revoke all on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[], text[], text, text, text[], text, bigint, int) from public;
grant execute on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[], int, uuid[], text[], text, text, text[], text, bigint, int) to anon, authenticated;
