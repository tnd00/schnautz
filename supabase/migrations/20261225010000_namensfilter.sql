-- Mehr gesperrte Wörter für Namen (App Store 1.2, docs/pruefung/store-geld.md Nr. 12, Auftrag a0 24.12.2026, für 0.16.0). Gehört ins
-- Web-Repo wie die anderen Dateien hier, web-main übernimmt sie. Liste und Beispiele stehen in supabase/web/namen, dieselbe Regel in
-- JavaScript in tools/namensfilter.mjs. Beide prüfen, dass nichts auseinanderläuft.
-- Bisher galt jeder Eintrag auch mitten im Wort. „fag“ oder „hure“ hätten so „Fagott“ und „Schure“ gesperrt. Jetzt:
-- 1. Wortteile wie bisher, dazu neue.
-- 2. Kurze Wörter und feste Wendungen nur als ganze Wörter. Auch „nazi“, das sperrte bisher den Vornamen Nazım.
-- 3. Andere Schriften so, wie sie dastehen, name_words behält nur a bis z.
-- 4. ! und | zählen als Trenner und als i („n!gger“), drei und mehr gleiche Buchstaben als einer und als zwei („fuuuck“).
-- 5. Eine Zahl am Wortrand fällt als weitere Lesart weg („Nazi1“, Fund web-sicherheit 25.12.2026).
-- 6. Unsichtbare Zeichen mitten im Wort zählen nicht mit: alle mit der Unicode-Eigenschaft Default_Ignorable_Code_Point, wie im Web.
--    Postgres kennt sie nicht beim Namen, deshalb stehen die Bereiche hier. Zeichen, die die Schrift umdrehen, sind ganz gesperrt.
-- name_words, die Signatur und die Rechte bleiben. Aufgerufen von tisch_melden und konto_bestenliste_zeigen, schon gespeicherte Namen
-- prüft niemand nach.
create or replace function public.name_ok(p text)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from (select regexp_replace(p, '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]', '', 'g') as p) as s,
         lateral (values (s.p), (regexp_replace(s.p, '(\S)[!|](?=\S)', '\1i', 'g'))) as b(name),
         lateral (values (b.name), (regexp_replace(b.name, '\m\d+|\d+\M', '', 'g'))) as q(name),
         lateral (select array_to_string(public.name_words(q.name), ' ') as t) as n,
         lateral (values (n.t), (regexp_replace(n.t, '(.)\1{2,}', '\1', 'g')), (regexp_replace(n.t, '(.)\1{2,}', '\1\1', 'g'))) as v(t)
    where exists (
      select 1 from unnest(array[
        'arschloch', 'arschgeige', 'fotze', 'hurensohn', 'hurenkind', 'wichser', 'missgeburt', 'spast', 'behindi', 'schwuchtel',
        'kanake', 'kanacke', 'neger', 'nigger', 'nigga', 'zigeuner', 'judensau', 'untermensch', 'hitler', 'heilhitler', 'siegheil',
        'fuhrer', 'fuehrer', 'reichsadler', 'fick', 'ficken', 'penis', 'vagina', 'porno', 'fuck', 'cunt', 'bitch', 'whore',
        'faggot', 'retard', 'rapist', 'vergewalt', 'kurva', 'kurvo', 'kokot', 'zmrd', 'debil', 'cikan', 'schlampe', 'nutte',
        'wixer', 'wixxer', 'wichsa', 'pimmel', 'schwanzlutscher', 'titten', 'muschi', 'paedo', 'pedophil', 'kinderschaender',
        'vergasen', 'auschwitz', 'hakenkreuz', 'nsdap', 'bimbo', 'kameltreiber', 'polacke', 'transe', 'behindert', 'asshole',
        'dickhead', 'slut', 'twat', 'wanker', 'dildo', 'pussy', 'chink', 'tranny', 'whitepower', 'kreten', 'hajzl', 'mrdka',
        'sukat', 'buzna', 'buzerant', 'vaffanculo', 'hijodeputa', 'cazzo', 'votze', 'wichse', 'kruppel', 'schlitzaug',
        'judenschwein', 'judenpack', 'drecksjud', 'saujud', 'turkensau', 'kummelturk', 'holocaust', 'gaskammer', 'himmler',
        'goebbels', 'vergasung', 'padophil', 'kinderschander', 'cocksuck', 'blowjob', 'handjob', 'cumshot', 'wetback', 'raghead',
        'niglet', 'kurwa', 'jebat', 'pierdol', 'blyat', 'blyad', 'pizda', 'orospu', 'siktir', 'yarrak', 'maricon', 'cabron',
        'putain', 'salope', 'encule', 'connard', 'puttana', 'stronzo', 'neonazi', 'obernazi', 'nazischw', 'nazisau', 'nazipack'
      ]::text[]) as s(stamm) where position(s.stamm in v.t) > 0
    ) or exists (
      select 1 from unnest(array[
        'hure', 'huren', 'fag', 'fags', 'spic', 'spics', 'gook', 'gooks', 'kike', 'kikes', 'paki', 'pakis', 'kkk', 'kys', 'pedo',
        'pedos', 'rape', 'raped', 'raper', 'raping', 'wank', 'jizz', 'nudes', 'vergast', 'nafri', 'pica', 'curak', 'curaci',
        'kurvy', 'jebac', 'suka', 'cyka', 'puta', 'putas', 'puto', 'amk', 'ibne', 'sieg heil', 'kill yourself', 'suck my dick',
        'bring dich um', 'nazi', 'nazis'
      ]::text[]) as w(wort) where position(' ' || w.wort || ' ' in ' ' || v.t || ' ') > 0
    )
  ) and not exists (
    select 1 from unnest(array['блядь', 'блять', 'пизд', 'нахуй', 'хуесос', '傻逼', '操你妈']::text[]) as r(roh)
    where position(r.roh in normalize(lower(regexp_replace(p, '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]', '', 'g')), NFC)) > 0
  ) and coalesce(p, '') !~ '[\u202A-\u202E\u2066-\u2069]'
$$;
