# Datamodell – bdc-statistik

Supabase-projektet `bdc-statistik`, schemat `public`. Original här i repot; kopia i Obsidian (`Dart-klubbdatabas - Datamodell`).

```mermaid
erDiagram
  turnering ||--o{ deltagare : "anmälda"
  turnering ||--o{ match : "spelade"
  turnering ||--o{ turnering_statistik : "n01:s statistik"
  match ||--|{ match_spelare : "två sidor"
  match ||--o{ leg : ""
  leg ||--o{ kast : "rundor"
  spelare ||--o{ alias : "kallas i n01"
  turnering |o--o{ alias : "bara i turneringen"
  deltagare }o..o| alias : "namn matchas"

  turnering {
    text tdid PK
    text titel
    date datum
    text serie
    smallint omgang
    smallint status
    smallint startpoang
    bigint n01_uppdaterad
    jsonb data
  }
  deltagare {
    text tdid PK
    text tpid PK
    text namn
    smallint ordning
  }
  match {
    text mid PK
    text tdid FK
    text tmid
    text ttype
    smallint rond
    text match_type
    smallint legs_for_vinst
    boolean klar
    jsonb data
  }
  match_spelare {
    text mid PK
    smallint sida PK
    text tpid
    text namn
    smallint legs
    integer poang
    integer pilar
  }
  leg {
    text mid PK
    smallint nr PK
    smallint forst
    smallint vinnare
    boolean mfd
  }
  kast {
    text mid PK
    smallint leg_nr PK
    smallint sida PK
    smallint runda PK
    smallint poang
    smallint kvar
    smallint pilar
    boolean utgang
  }
  turnering_statistik {
    text tdid PK
    text typ PK
    jsonb data
  }
  spelare {
    integer id PK
    text namn
    text visningsnamn
    text medlemsnummer UK
    boolean aktiv
    text bild
  }
  alias {
    integer id PK
    text n01_namn
    text tdid FK
    integer spelare_id FK
  }
  hamtning {
    integer id PK
    timestamptz start
    text kalla
    text status
    integer nya_turneringar
    integer nya_matcher
  }
```

## Seriespel: distriktsserien och Bonnaserien (v0.5, flera ligor v0.11.0)
Egna tabeller (`ds_*`), så att klubbens turneringar, spelarlista och cuper inte påverkas. En liga följs via en `tavling` med typ *distriktsserie* och `n01_lgid` (trots typnamnet gäller det alla n01-ligor). Ligor som följs: GDF Distriktserie 26/27 (`lg_raSv_5956`, migration 16) och Bonnaserien 2026/2027 (`lg_pMBF_4274`, migration 22). Varje division bär `tavling_id`, och appen visar en liga i taget under fliken Seriespel.

```mermaid
erDiagram
  tavling ||--o{ ds_division : "liga"
  ds_division ||--o{ ds_lag : "lag"
  ds_division ||--o{ ds_lagmatch : "lagmatcher"
  ds_division ||--o{ ds_match : "Bankeryds delmatcher"
  ds_match ||--|{ ds_match_sida : "två lag"
  ds_match_sida ||--|{ ds_match_spelare : "1–2 spelare"
  ds_match ||--o{ ds_leg : ""
  ds_leg ||--o{ ds_kast : "rundor"
  ds_division ||--o{ ds_alias : "lagmedlem"
  spelare ||--o{ ds_alias : ""

  ds_division {
    text tdid PK
    integer tavling_id FK
    text division
    smallint status
    bigint n01_uppdaterad
    jsonb data
    jsonb tabell
    jsonb spelarstatistik
  }
  ds_lag {
    text tdid PK
    text tpid PK
    text namn
    boolean bankeryd
  }
  ds_lagmatch {
    text tdid PK
    text nyckel PK
    text lag_a
    text lag_b
    smallint vunna_a
    smallint vunna_b
    date datum
  }
  ds_match {
    text mid PK
    text tdid FK
    text nyckel
    smallint nr
    text delmatch
    boolean dubbel
    boolean klar
    jsonb data
  }
  ds_match_sida {
    text mid PK
    smallint sida PK
    text lag_tpid
    smallint legs
    integer poang
    integer pilar
  }
  ds_match_spelare {
    text mid PK
    smallint sida PK
    smallint plats PK
    text oid
    text namn
  }
  ds_alias {
    text tdid PK
    text oid PK
    integer spelare_id FK
  }
```

- **Urval (beslut Henrik 2026-10-31):** alla divisioner i ligan med serietabell (`tabell` = n01:s standings) och alla lagmatchresultat (`lg_result`); delmatcher, legs, rundor och spelarstatistik (`player_stats_list`) bara för lag med *Bankeryd* i namnet.
- **Lagmatch:** nyckeln är n01:s `<grupp>_<id>` ur `tmid` (`<tdid>_lg_0_xpj5_<lag>_<lag>`); `vunna_a/b` = vunna singlar + dubblar. 18 delmatcher per lagmatch: 16 singlar och 2 dubblar.
- **Lagmedlemmar:** `oid` gäller i hela divisionen. Kopplas till `spelare` via `ds_alias` (admin), annars samma fullständiga namn (om entydigt), annars ett allmänt `alias`.
- **Pågående:** divisionerna har status 30 (pågår) hela säsongen; hämtningen jämför `updateTime` och hämtar om ändrade divisioner och delmatcher.
- **Kontroll 2026-10-31:** singlar + dubblar ur delmatcherna stämmer med n01:s `set`/`winSet` för alla 11 spelare i Bankeryd A och B.

## Regler
- **Källa:** n01:s API, alla turneringar med *Bankeryd* i titeln. Importen skriver med service role; rådata sparas i `data` (jsonb).
- **Spelaridentitet:** n01 har inget spelar-ID mellan turneringar. `alias` kopplar ett n01-namn (skiftlägesokänsligt) till en `spelare` – allmänt (`tdid` tom) eller bara i en turnering (`tdid` satt, går före det allmänna).
- **match_spelare** har ingen främmande nyckel till `deltagare` – n01 kan ha matcher med namn utanför anmälningslistan.
- **kast:** en rad per runda i 01-legs; startraden sparas inte. Vid utgång är `poang` det som var kvar och `pilar` 1–3. Cricket finns bara i rådata.
- **Middle for diddle:** legs avgjorda med närmast bull (`leg.mfd`, vanligt när rundtaket nås) **räknas med** i poäng och pilar – så gör n01 i både matchdata och turneringsstatistik (kontrollerat 2026-10-31: 4 245 av 4 246 matchsidor stämmer mot `allScore`/`allDarts`, 967 av 968 deltagare mot n01:s `stats_list`).
- **Bästa leg och pilar per leg** räknar bara legs vunna med pilar; n01 räknar även legs avgjorda med middle for diddle (+1 pil). 100+/140+/170+/180 och högsta utgång stämmer exakt med n01 (kontrollerat 2026-10-31, 967 av 967).
- **Handikapp:** en sida kan starta på annan poäng än matchens `startpoang` (t.ex. 401 mot 301) – första raden i n01:s `playerData` visar startpoängen.
- **Hämtning:** Edge Function `hamta` (`supabase/functions/hamta`) – nyckeln i Vault (`03_hamtning_schema.sql`). Schema (`23_hamtning_tavlingskvallar.sql`): pg_cron-jobbet `hamta` var 15:e minut; `starta_hamtning('schema')` släpper igenom varje kväll kl. 23 och torsdagar och söndagar 19.00–23.00 var 15:e minut, svensk tid.
- **Spelare:** `fornamn` + `efternamn`; `namn` sätts av en trigger när någon av dem finns. `medlemsnummer` unikt, tomt = null.
- **Ändringslogg:** `alias_logg` fylls av en trigger vid varje ny, flyttad eller borttagen koppling, och av `sla_ihop_spelare(fran, till)` (bara admin) som flyttar alla kopplingar – `alias`, inmatade bull-utgångar (`poang_manuell`) och lagmedlemskopplingar i distriktsserien (`ds_alias`) – och sedan tar bort den ena spelaren. `ta_bort_spelare` vägrar om spelaren har någon av dessa kopplingar (migration 19; tidigare raderades bull-utgångar och `ds_alias` tyst av `on delete cascade`).
- **Automatisk koppling (migration 20):** en trigger på `deltagare` kopplar ett nytt n01-namn i formen *Förnamn X* (klubbens regel från 2026-11-01) med en allmän koppling när `forslag_spelare(namn)` hittar exakt en aktiv spelare: förnamnet = förnamn, första ordet i visningsnamnet eller ett redan kopplat namn (smeknamn), och efternamnet börjar på initialen. Loggas som *kopplad automatiskt*. Annars hamnar namnet under Koppla namn.
- **Utgång-% (migration 21):** vyn `v_turnering_utgang` (tdid, tpid, utgangar, utgangslagen) – utgångsläge = runda som började på 2–170 utom 159, 162, 163, 165, 166, 168, 169. Checkout-% per pil räknas i appen (`utgang.js`) ur n01:s `co` i `stats_list` – vår egen uppskattning, inte n01:s.
- **Cuper:** `tavling` (namn, typ klubbcup/distriktsserie, serie, från, till, kvalgräns, poängregler i `regler` jsonb), `tavling_val` (undantag per turnering: final, omgang, utesluten), `poang_manuell` (bull-utgångar). Placering 1 = finalvinst, 2 = finalförlust, 3 = semifinalplats (n01:s rank).
- **Stängd cup (migration 19):** `tavling.stangd`. Poängtabellen räknas fortfarande live, men i en stängd cup är det som avgör poängen låst av triggrar: `typ`, `serie`, `fran`, `till`, `n01_lgid`, `kvalgrans` och `regler` på `tavling`, alla ändringar i `tavling_val`, samt att lägga till, ta bort eller ändra antal på `poang_manuell`. Fria: `namn`, `aktiv`, `kommentar`, alias, spelare och ihopslagning (så att felkopplingar går att rätta; ställningen räknas om). Bara admin kan stänga och öppna igen. Obs: en ny turnering som importeras och passar cupens serie och period kommer fortfarande med automatiskt – sätt `till` innan cupen stängs.
- **Porträtt (v0.7.0):** bilden ligger i den privata Storage-bucketen `portratt` som `<spelare_id>.jpg` (256×256 JPEG, förminskad i webbläsaren). `spelare.bild` = filnamnet med versionsstämpel (`47.jpg?v=…`), null = ingen bild. Alla inloggade får lägga upp, byta och ta bort (beslut Henrik 2026-11-01) – bilden sätts via `satt_bild(sid, bild)`, som bara ändrar den kolumnen. Appen visar bilderna via signerade länkar som gäller en timme.
- **Spelform:** turneringens `startpoang` – 501 (torsdagar) eller 301 (söndagar, sedan 2026-06-28 med handikapp 301–421 per spelare; den egna startpoängen syns i första rundan i `kast`). Appen delar statistiken per spelform (beslut Henrik 2026-11-01).
- **Behörighet:** roll i `app_metadata.roll`. `medlem` och `admin` läser allt; bara `admin` skriver `spelare` och `alias`. Anonyma har ingen åtkomst.

## Vyer
| Vy | Innehåll |
| --- | --- |
| `v_deltagare` | Deltagare med kopplad `spelare_id` (turneringsspecifikt alias före allmänt) |
| `v_turnering_statistik` | n01:s statistik per spelare och turnering ur `stats_list`: placering, matcher, legs, snitt, first 9, 100+/140+/170+/180, high out, bästa/sämsta leg |
| `v_turnering` | Turneringslistan: serie, omgång, antal deltagare och matcher, vinnare, länk till n01 |
| `v_match` | En rad per match med båda sidorna: legs, snitt, kopplad spelare |
| `v_spelare_match` | En rad per match och spelare: motståndare, legs, snitt, first 9, pilar per vunnet leg, bästa leg, högsta runda och utgång, 100+/140+/170+/180, uppskattad Checkout-% (`co_utgangar`, `co_pilar`, `checkout`) – spelarsidans grafer, rekord, matchsidan och spelarlistan |
| `v_namn_underlag` | Ett n01-namn per turnering: datum, serie, snitt, placering, koppling per turnering och allmänt – adminsidans underlag för att koppla namn |
| `v_tavling_turnering` | En cups turneringar: regeln (serie + datum) plus tillagda, minus uteslutna; roll omgång eller final |
| `v_cup_rad` | Per cup, omgång och deltagare: placering, vunna matcher, 180, 171, hög utgång (≥ cupens gräns), kortset (≤ cupens pilar) |
| `v_cup_poang` | Poängtabellen per cup och person med cupens poängregler, inklusive inmatade bull-utgångar |
| `v_rekord_leg` | En rad per leg och spelare i klubbens turneringar: startpoäng, pilar, snitt, vunnet med pilar, utgång, 180 – klubbrekorden och karusellen |
| `intern.leg_kast` | Materialiserad vy (schemat `intern`): rundorna summerade per leg och sida, med sidans startpoäng. Räknas om av `uppdatera_statistik()` |
| `intern.match_kast` | Materialiserad vy (schemat `intern`, inte i API:et): rundorna summerade per match och sida. Räknas om av `public.uppdatera_statistik()` när hämtningen fått nya matcher |
| `intern.match_checkout` | Materialiserad vy: utgångar och uppskattade pilar mot dubbel per match och sida (funktionen `pilar_mot_dubbel`, samma uppskattning som `utgang.js`). Räknas om av `uppdatera_statistik()` (migration 24) |
| `v_ds_tabell` | Distriktsserien: serietabell per division (placering, spelade, V/O/F, +/−, poäng), Bankeryds lag markerade |
| `v_ds_lagmatch` | Distriktsserien: lagmatcher med lagnamn, resultat och antal hämtade delmatcher |
| `v_ds_spelare` | Distriktsserien: Bankeryds lagmedlemmar med n01:s statistik och kopplad spelare, singlar och dubblar vunna–spelade |
| `v_ds_match` | Distriktsserien: delmatcher med båda lagen, legs, snitt och spelarna (jsonb) |

Vyerna har `security_invoker = true` (följer tabellernas RLS) och är skrivskyddade.
