-- 22: Bonnaserien 2026/2027 (n01-liga lg_pMBF_4274, en division t_ovVR_3328, 12 lag varav Bankeryd DC).
-- Följs precis som distriktsserien: en tavling med typ 'distriktsserie' och n01_lgid. Hämtningen (Edge Function
-- hamta) tar alla aktiva ligor och sparar varje division i ds_*-tabellerna med tavling_id, så ligorna hålls isär.
-- I appen visas båda under Seriespel (v0.11.0), en liga i taget. Ingen schemaändring.
insert into public.tavling (namn, typ, fran, till, n01_lgid, kommentar)
select 'Bonnaserien 2026/2027', 'distriktsserie', '2026-10-17', null, 'lg_pMBF_4274',
       'En division med 12 lag, Bankeryd DC är med. Singlar och dubblar i 501.'
where not exists (select 1 from public.tavling where n01_lgid = 'lg_pMBF_4274');
