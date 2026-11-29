-- 24: Uppskattad Checkout-% (dubbelprocent) per match och spelare (önskemål 2026-11-29)
--
-- Samma uppskattning som Checkout-%* i appen (utgang.js, v0.9.6): utgångar / uppskattat antal pilar
-- mot dubbel. Bara utgångsrundans pilar är kända; för övriga rundor i utgångsläge gissas hur många av
-- de tre pilarna som gick mot dubbel. Här räknas den ur våra egna rundor (kast) per match och sida,
-- så att den finns för varje match, varje tävling och hela karriären (spelarlistan, graferna).
-- Kvar före rundan = kvar + poang (en utgång har poang = kvar före, en bust poang 0).
-- Tävlingssidans Checkout-%* räknas ur n01:s stats_list och kan skilja någon tiondel (n01:s lista saknar
-- rundor som slutar över 50).

create or replace function public.pilar_mot_dubbel(fore int, efter int, pilar int) returns numeric
language sql immutable parallel safe set search_path = '' as $$
  select case
    when fore is null or fore < 2 or fore > 170 or fore in (159, 162, 163, 165, 166, 168, 169) then 0
    when fore = 50 or (fore <= 40 and fore % 2 = 0) then                       -- står på en dubbel
      case when efter = 0 then pilar                                             -- utgång: alla pilar
           when efter = fore or efter = 50 or (efter between 2 and 40 and efter % 2 = 0) then 3   -- miss eller delad dubbel
           else 2 end                                                            -- singel som lämnar udda
    when efter = 0 then case when pilar = 1 then 1 else 1.5 end                  -- utgång efter uppställning
    when fore <= 98 and (efter = fore or efter = 50 or (efter between 2 and 40 and efter % 2 = 0)) then 1.5
    else 0 end::numeric
$$;

create materialized view intern.match_checkout as
select k.mid, k.sida,
       count(*) filter (where k.utgang)                                     as utgangar,
       sum(public.pilar_mot_dubbel(k.kvar + k.poang, k.kvar, k.pilar))      as pilar_dubbel
from public.kast k
group by k.mid, k.sida;
create unique index on intern.match_checkout (mid, sida);
grant select on intern.match_checkout to authenticated;
revoke all on intern.match_checkout from anon;

create or replace function public.uppdatera_statistik() returns void
language plpgsql security definer set search_path = '' as $$
begin
  refresh materialized view concurrently intern.match_kast;
  refresh materialized view concurrently intern.leg_kast;
  refresh materialized view concurrently intern.match_checkout;
end $$;
revoke execute on function public.uppdatera_statistik() from public, anon, authenticated;
grant execute on function public.uppdatera_statistik() to service_role;

-- v_spelare_match får tre kolumner sist: utgångar, uppskattade pilar mot dubbel och procenten
create or replace view public.v_spelare_match with (security_invoker = true) as
select m.mid, m.tdid, t.datum, m.starttid, m.ttype, m.rond,
       ms.sida, ms.tpid, ms.namn, d.spelare_id,
       mo.namn as mot_namn, dm.spelare_id as mot_spelare_id,
       ms.legs as legs_vunna, mo.legs as legs_forlorade, (ms.legs > mo.legs) as vann,
       ms.poang, ms.pilar,
       round(3.0 * ms.poang / nullif(ms.pilar, 0), 2)                     as snitt,
       round(3.0 * p.f9_poang / nullif(p.f9_pilar, 0), 2)                 as snitt_f9,
       p.legs_vunna_pilar,
       round(p.pilar_vunna_legs / nullif(p.legs_vunna_pilar, 0), 1)       as pilar_per_leg,
       p.basta_leg, p.hogsta_runda, p.hogsta_utgang, p.t180, p.t140, p.t100, p.t170,
       c.utgangar as co_utgangar, c.pilar_dubbel as co_pilar,
       round(100.0 * c.utgangar / nullif(c.pilar_dubbel, 0), 1)           as checkout
from public.match m
join public.turnering t on t.tdid = m.tdid
join public.match_spelare ms on ms.mid = m.mid
left join public.match_spelare mo on mo.mid = m.mid and mo.sida = 1 - ms.sida
left join public.v_deltagare d  on d.tdid = m.tdid and d.tpid = ms.tpid
left join public.v_deltagare dm on dm.tdid = m.tdid and dm.tpid = mo.tpid
left join intern.match_kast p on p.mid = m.mid and p.sida = ms.sida
left join intern.match_checkout c on c.mid = m.mid and c.sida = ms.sida
where ms.pilar > 0;

revoke insert, update, delete, truncate, references, trigger on public.v_spelare_match from authenticated;
grant select on public.v_spelare_match to authenticated;
