-- W56 (Sicherheitsprüfung der App, Fund N16): public.rls_auto_enable() stammt aus dem Dashboard, läuft als
-- SECURITY DEFINER und war für anon und authenticated ausführbar. Es ist eine Funktion für einen Event-Trigger, der
-- Trigger läuft unabhängig von diesen Rechten weiter. Ein Aufruf von außen braucht sie nie.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
