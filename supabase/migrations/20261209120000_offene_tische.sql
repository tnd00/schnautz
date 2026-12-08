-- Offene Tische (2.16): Verzeichnis der offenen Tische, Meldungen und Sperren nach Geräte-Kennung.
-- Der öffentliche Schlüssel kommt nur über die vier Prüffunktionen tisch_melden, tisch_schliessen,
-- offene_tische und meldung an die Tabellen, nie direkt. Jede Meldung löst per pg_net eine Mail aus
-- (Edge Function meldung-mail). public.spiellog bleibt unberührt.
-- Wird erst nach dem OK des Users eingespielt.

create extension if not exists pg_net with schema extensions;

-- Tabellen: RLS an, keine Policies, keine Rechte für anon und authenticated

create table if not exists public.offene_tische_daten (
  code text primary key check (code ~ '^[A-Z0-9]{5}$'),
  spiel text,
  frei int,
  plaetze int,
  laeuft boolean,
  gastgeber text,
  version text,
  kennung text,
  schluessel_hash bytea,
  ip_hash text,
  gemeldet timestamptz default now()
);

create table if not exists public.meldungen (
  id bigint generated always as identity primary key,
  zeit timestamptz default now(),
  code text,
  name text,
  grund text,
  melder text,
  gemeldet text,
  ip_hash text,
  -- Die Mail-Funktion setzt das, bevor sie mailt: jede Meldung geht höchstens einmal raus
  gemailt boolean not null default false
);

create table if not exists public.gesperrt (
  kennung text primary key,
  zeit timestamptz default now(),
  notiz text
);

alter table public.offene_tische_daten enable row level security;
alter table public.meldungen enable row level security;
alter table public.gesperrt enable row level security;

revoke all on table public.offene_tische_daten from anon, authenticated;
revoke all on table public.meldungen from anon, authenticated;
revoke all on table public.gesperrt from anon, authenticated;

-- Namensprüfung, gleiche Normalform wie normalizeName im Spiel: klein, Akzente weg, ß zu ss,
-- Leetspeak zurück, alles außer a bis z raus. Gesperrt, wenn ein Stamm darin vorkommt.
-- Die Stämme sind exakt die aus src/content/blocked-names.json.
create or replace function public.name_ok(p text)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from unnest(array['arschloch', 'arschgeige', 'fotze', 'hurensohn', 'hurenkind', 'wichser', 'missgeburt', 'spast', 'behindi', 'schwuchtel', 'kanake', 'kanacke', 'neger', 'nigger', 'nigga', 'zigeuner', 'judensau', 'untermensch', 'hitler', 'heilhitler', 'siegheil', 'nazi', 'fuhrer', 'fuehrer', 'reichsadler', 'fick', 'ficken', 'penis', 'vagina', 'porno', 'fuck', 'cunt', 'bitch', 'whore', 'faggot', 'retard', 'rapist', 'vergewalt', 'kurva', 'kurvo', 'kokot', 'zmrd', 'debil', 'cikan', 'schlampe', 'nutte', 'wixer', 'wixxer', 'wichsa', 'pimmel', 'schwanzlutscher', 'titten', 'muschi', 'paedo', 'pedophil', 'kinderschaender', 'vergasen', 'auschwitz', 'hakenkreuz', 'nsdap', 'bimbo', 'kameltreiber', 'polacke', 'transe', 'behindert', 'asshole', 'dickhead', 'slut', 'twat', 'wanker', 'dildo', 'pussy', 'chink', 'tranny', 'whitepower', 'kreten', 'hajzl', 'mrdka', 'sukat', 'buzna', 'buzerant', 'vaffanculo', 'hijodeputa', 'cazzo']::text[]) as s(stamm)
    where position(
      s.stamm in regexp_replace(
        translate(
          translate(
            replace(replace(lower(coalesce(p, '')), 'ß', 'ss'), 'ẞ', 'ss'),
            'äöüéèêáàâíìóòúùčřšžýěůÄÖÜÉÈÊÁÀÂÍÌÓÒÚÙČŘŠŽÝĚŮ',
            'aoueeeaaaiioouucrszyeuaoueeeaaaiioouucrszyeu'
          ),
          '013457@$',
          'oieastas'
        ),
        '[^a-z]', '', 'g'
      )
    ) > 0
  )
$$;

-- Gekürzter Hash der IP mit Pfeffer aus Vault. cf-connecting-ip setzt Cloudflare, sie ist nicht fälschbar. Fehlt sie,
-- gilt der erste Eintrag aus x-forwarded-for (wie in der Doku von Supabase), damit nicht alle in einem Topf landen.
-- Welche Kopfzeile ankommt, prüft die Abnahme nach dem Einspielen. Ohne beide (SQL ohne Kopfzeilen) gilt 'none'.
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
  ip := coalesce(nullif(ip, ''), 'none');
  select s.decrypted_secret into pepper from vault.decrypted_secrets s where s.name = 'ip_pepper' limit 1;
  return left(encode(extensions.digest(ip || coalesce(pepper, ''), 'sha256'), 'hex'), 16);
end
$$;

-- Gastgeber meldet seinen offenen Tisch an oder frischt ihn auf (alle 30 s oder bei Änderung)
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

  delete from public.offene_tische_daten t where t.gemeldet < now() - interval '10 minutes';

  h := extensions.digest(p_schluessel, 'sha256');
  select * into alt from public.offene_tische_daten t where t.code = p_code for update;
  if found then
    if alt.schluessel_hash is distinct from h then
      raise exception 'Schlüssel passt nicht' using errcode = '42501';
    end if;
    if alt.gemeldet < now() - interval '10 seconds' then
      update public.offene_tische_daten t
      set spiel = p_spiel, frei = p_frei, plaetze = p_plaetze, laeuft = p_laeuft, gastgeber = p_gastgeber,
          version = p_version, kennung = p_kennung, gemeldet = now()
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
    insert into public.offene_tische_daten (code, spiel, frei, plaetze, laeuft, gastgeber, version, kennung, schluessel_hash, ip_hash)
    values (p_code, p_spiel, p_frei, p_plaetze, p_laeuft, p_gastgeber, p_version, p_kennung, h, ip);
  end if;

  return jsonb_build_object('gesperrt', coalesce((
    select jsonb_agg(distinct l.k)
    from unnest(p_leute) as l(k)
    where exists (select 1 from public.gesperrt g where g.kennung = l.k)
  ), '[]'::jsonb));
end
$$;

-- Gastgeber nimmt seinen Tisch aus der Liste (nur mit passendem Schlüssel)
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
  delete from public.offene_tische_daten t
  where t.code = p_code and t.schluessel_hash = extensions.digest(p_schluessel, 'sha256');
end
$$;

-- Liste für die Startseite: frisch, mit freiem Platz, gleiche Version, ohne gesperrte Gastgeber
create or replace function public.offene_tische(p_version text)
returns table (code text, spiel text, frei int, plaetze int, laeuft boolean, gastgeber text, kennung text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.code, t.spiel, t.frei, t.plaetze, t.laeuft, t.gastgeber, t.kennung
  from public.offene_tische_daten t
  where t.gemeldet > now() - interval '90 seconds'
    and t.frei > 0
    and t.version = p_version
    and not exists (select 1 from public.gesperrt g where g.kennung = t.kennung)
  order by t.laeuft, t.frei desc
  limit 100
$$;

-- Meldung zu einer Person an einem offenen Tisch
create or replace function public.meldung(p_code text, p_name text, p_grund text, p_melder text, p_gemeldet text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ip text;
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

-- Trigger: Mail per Edge Function, höchstens 20 pro Stunde. Scheitert die Mail, bleibt die Meldung gespeichert.
-- Er schickt nur die Nummer. Die Funktion liest die Zeile selbst und markiert sie (gemailt), deshalb braucht es kein
-- gemeinsames Geheimnis: Ein fremder Aufruf kann höchstens eine echte Meldung ein einziges Mal mailen.
create or replace function public.meldung_mail()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    -- die neue Zeile zählt schon mit
    if (select count(*) from public.meldungen m where m.zeit > now() - interval '1 hour') <= 20 then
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

drop trigger if exists meldung_mail on public.meldungen;
create trigger meldung_mail
after insert on public.meldungen
for each row execute function public.meldung_mail();

-- Rechte: Supabase gibt neuen Funktionen sonst Ausführrechte für anon und authenticated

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
