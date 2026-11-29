-- 23: hämtning var 15:e minut på tävlingskvällar (önskemål Henrik 2026-11-29)
--
-- Förut: torsdagar och söndagar kl. 23. Nu, i svensk tid:
--  - varje kväll kl. 23 (distriktsserien kan spelas andra dagar),
--  - torsdagar och söndagar var 15:e minut kl. 19.00–23.00, så att en kväll som är klar
--    hamnar i statistiken inom en kvart (liveläget läser n01 direkt men sparar inget).
-- pg_cron går i UTC, därför körs schemat var 15:e minut och funktionen avgör i svensk tid
-- (stämmer både sommar- och vintertid). Övriga gånger returnerar den direkt utan anrop.
-- En körning tar bara avslutade tävlingar och divisioner som ändrats i n01, så tomma körningar är billiga.

create or replace function public.starta_hamtning(kalla text default 'schema') returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  lokal timestamp := now() at time zone 'Europe/Stockholm';
  tim int := extract(hour from lokal);
  minut int := extract(minute from lokal);
  dag int := extract(dow from lokal);        -- 0 = söndag, 4 = torsdag
begin
  if kalla = 'schema' and not (
       (tim = 23 and minut < 15)                                   -- varje kväll kl. 23
    or (dag in (0, 4) and tim between 19 and 22)                   -- tor och sön 19.00–22.45
  ) then
    return null;
  end if;
  return net.http_post(
    url := 'https://xkfjbrkrtetkbjugresq.supabase.co/functions/v1/hamta',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-hamta-nyckel', (select decrypted_secret from vault.decrypted_secrets where name = 'hamta_nyckel')),
    body := jsonb_build_object('kalla', kalla),
    timeout_milliseconds := 150000);
end $$;

revoke execute on function public.starta_hamtning(text) from public, anon, authenticated;

select cron.unschedule('hamta-tor-son');
select cron.schedule('hamta', '*/15 * * * *', $$select public.starta_hamtning('schema')$$);
