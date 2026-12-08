-- Offene Tische (2.16), Nachbesserung nach der Abnahme:
-- 1. Namensfilter wie im Spiel (src/game/names-filter.ts): Unicode zerlegen, Akzente weg, Wörter getrennt prüfen,
--    einzelne Buchstaben hintereinander zählen als ein Wort. So bleibt „Anna Zimmer“ erlaubt, „Hïtler“ nicht.
-- 2. IPv6 zählt je /64, sonst hätte ein Anschluss beliebig viele Adressen.
-- 3. Die Liste kommt gemischt statt nach freien Plätzen sortiert, damit Fantasie-Tische nicht alle echten verdrängen.
-- 4. Tische merken sich die Kennungen am Tisch (leute). Meldungen gelten nur für Tische aus der Liste und nur für
--    Kennungen, die dort saßen. Geschlossene Tische bleiben dafür eine Stunde verborgen gespeichert.
-- 5. Mails höchstens 20 pro Stunde und 50 pro Tag (Resend im Gratisplan schafft 100 am Tag).
-- 6. Gleicher Stand wird nach 5 statt 10 Sekunden wieder angenommen (der Client meldet Änderungen nach 10 s).
-- 7. Ein veralteter Eintrag wird beim Auffrischen geprüft wie ein neuer (Grenzen je Adresse und insgesamt).
-- Wird erst nach dem OK des Users eingespielt, Schreibzugriffe bestätigt der Supabase-Server nur im Terminal.

alter table public.offene_tische_daten add column if not exists leute text[] not null default '{}';

-- Wörter der Normalform, genau wie nameWords im Spiel
create or replace function public.name_words(p text)
returns text[]
language sql
immutable
security definer
set search_path = ''
as $$
  select array_remove(regexp_split_to_array(
    regexp_replace(
      trim(regexp_replace(
        translate(
          replace(regexp_replace(normalize(lower(coalesce(p, '')), NFD), '[̀-ͯ]', '', 'g'), 'ß', 'ss'),
          'ıłøđ013457@$', 'ilodoieastas'),
        '[^a-z]+', ' ', 'g')),
      '\m([a-z]) (?=[a-z]\M)', '\1', 'g'),
    ' '), '')
$$;

-- Gesperrt, wenn ein Wort einen Stamm enthält. Die Stämme sind exakt die aus src/content/blocked-names.json.
create or replace function public.name_ok(p text)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from unnest(array['arschloch', 'arschgeige', 'fotze', 'hurensohn', 'hurenkind', 'wichser', 'missgeburt', 'spast', 'behindi', 'schwuchtel', 'kanake', 'kanacke', 'neger', 'nigger', 'nigga', 'zigeuner', 'judensau', 'untermensch', 'hitler', 'heilhitler', 'siegheil', 'nazi', 'fuhrer', 'fuehrer', 'reichsadler', 'fick', 'ficken', 'penis', 'vagina', 'porno', 'fuck', 'cunt', 'bitch', 'whore', 'faggot', 'retard', 'rapist', 'vergewalt', 'kurva', 'kurvo', 'kokot', 'zmrd', 'debil', 'cikan', 'schlampe', 'nutte', 'wixer', 'wixxer', 'wichsa', 'pimmel', 'schwanzlutscher', 'titten', 'muschi', 'paedo', 'pedophil', 'kinderschaender', 'vergasen', 'auschwitz', 'hakenkreuz', 'nsdap', 'bimbo', 'kameltreiber', 'polacke', 'transe', 'behindert', 'asshole', 'dickhead', 'slut', 'twat', 'wanker', 'dildo', 'pussy', 'chink', 'tranny', 'whitepower', 'kreten', 'hajzl', 'mrdka', 'sukat', 'buzna', 'buzerant', 'vaffanculo', 'hijodeputa', 'cazzo']::text[]) as s(stamm),
         unnest(public.name_words(p)) as w(wort)
    where position(s.stamm in w.wort) > 0
  )
$$;

-- IP wie bisher, IPv6 aber nur das /64-Netz
create or replace function public.ip_hash()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ip text;
  pepper text;
begin
  begin
    ip := coalesce(
      nullif(current_setting('request.headers', true)::json ->> 'cf-connecting-ip', ''),
      nullif(trim(split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1)), '')
    );
  exception when others then
    ip := null;
  end;
  if ip like '%:%' then
    begin
      ip := host(network(set_masklen(ip::inet, 64)));
    exception when others then
      null;
    end;
  end if;
  ip := coalesce(nullif(ip, ''), 'none');
  select s.decrypted_secret into pepper from vault.decrypted_secrets s where s.name = 'ip_pepper' limit 1;
  return left(encode(extensions.digest(ip || coalesce(pepper, ''), 'sha256'), 'hex'), 16);
end
$$;

-- Wie bisher, dazu leute speichern, 5 s Schwelle und Aufräumen erst nach einer Stunde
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
  if p_spiel is null or p_spiel not in ('schnautz', 'shithead', 'durak', 'cabo') then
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

-- Schließen versteckt den Eintrag nur (für späte Meldungen), aufgeräumt wird nach einer Stunde
create or replace function public.tisch_schliessen(p_code text, p_schluessel text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_code is null or p_schluessel is null then
    return;
  end if;
  update public.offene_tische_daten t
  set gemeldet = least(t.gemeldet, now() - interval '91 seconds')
  where t.code = p_code and t.schluessel_hash = extensions.digest(p_schluessel, 'sha256');
end
$$;

-- Liste gemischt: Lobby vor laufender Partie, sonst Zufall
create or replace function public.offene_tische(p_version text)
returns table (code text, spiel text, frei int, plaetze int, laeuft boolean, gastgeber text, kennung text)
language sql
volatile
security definer
set search_path = ''
as $$
  select t.code, t.spiel, t.frei, t.plaetze, t.laeuft, t.gastgeber, t.kennung
  from public.offene_tische_daten t
  where t.gemeldet > now() - interval '90 seconds'
    and t.frei > 0
    and t.version = p_version
    and not exists (select 1 from public.gesperrt g where g.kennung = t.kennung)
  order by t.laeuft, random()
  limit 100
$$;

-- Meldung nur zu einem Tisch aus der Liste (auch eine Stunde nach dem Schließen) und nur zu einer Kennung von dort
create or replace function public.meldung(p_code text, p_name text, p_grund text, p_melder text, p_gemeldet text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ip text;
  tisch public.offene_tische_daten;
begin
  if p_grund is null or p_grund not in ('name', 'verhalten', 'spam') then
    raise exception 'Grund ungültig' using errcode = '22023';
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
  if not found then
    raise exception 'Tisch unbekannt' using errcode = '22023';
  end if;
  if coalesce(p_gemeldet, '') <> '' and p_gemeldet <> tisch.kennung and not (p_gemeldet = any (tisch.leute)) then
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

  insert into public.meldungen (code, name, grund, melder, gemeldet, ip_hash)
  values (p_code, p_name, p_grund, coalesce(p_melder, ''), coalesce(p_gemeldet, ''), ip);
end
$$;

-- Mail höchstens 20 pro Stunde und 50 pro Tag
create or replace function public.meldung_mail()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    -- die neue Zeile zählt schon mit
    if (select count(*) from public.meldungen m where m.zeit > now() - interval '1 hour') <= 20
       and (select count(*) from public.meldungen m where m.zeit > now() - interval '1 day') <= 50 then
      perform net.http_post(
        url := 'https://qmaepdlgaqsdhfbeowih.supabase.co/functions/v1/meldung-mail',
        headers := jsonb_build_object('Content-Type', 'application/json'),
        body := jsonb_build_object('id', new.id)
      );
    end if;
  exception when others then
    null;
  end;
  return new;
end
$$;

-- Rechte wie in der ersten Migration
revoke all on function public.name_words(text) from public, anon, authenticated;
revoke all on function public.name_ok(text) from public, anon, authenticated;
revoke all on function public.ip_hash() from public, anon, authenticated;
revoke all on function public.meldung_mail() from public, anon, authenticated;

revoke all on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[]) from public;
revoke all on function public.tisch_schliessen(text, text) from public;
revoke all on function public.offene_tische(text) from public;
revoke all on function public.meldung(text, text, text, text, text) from public;

grant execute on function public.tisch_melden(text, text, text, int, int, boolean, text, text, text, text[]) to anon, authenticated;
grant execute on function public.tisch_schliessen(text, text) to anon, authenticated;
grant execute on function public.offene_tische(text) to anon, authenticated;
grant execute on function public.meldung(text, text, text, text, text) to anon, authenticated;
