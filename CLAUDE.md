# Instruktioner för Claude – Bankeryd Dart Clubs statistik

- Läs först Obsidian `Projekt/Dart-klubbdatabas/Dart-klubbdatabas - Projektdokument.md` (tågordning), `Dart-klubbdatabas - Logg.md` (senaste punkterna), `Dart-klubbdatabas - Krav.md` och `Dart-klubbdatabas - n01-API.md`.
- Följ skillen `obsidian-projekt`: logga i `Dart-klubbdatabas - Logg.md` (nyaste sist), temporära filer i `~/Dokument/Claude/Dart-klubbdatabas/`, aldrig i Obsidian.
- Databasen är Supabase-projektet `bdc-statistik` (`xkfjbrkrtetkbjugresq`) i klubbens eget konto (`lundqvist.henrik@proton.me`). Claudes Supabase-koppling måste vara inloggad med det kontot.
- Källa: n01:s API `https://api.n01darts.com/api/v1`, alla turneringar med "Bankeryd" i titeln, plus seriespelen (ligor i `tavling` med typ `distriktsserie` och `n01_lgid`, tabellerna `ds_*`): GDF:s distriktsserie och Bonnaserien. Varje liga hålls isär via `tavling_id`. Importen körs som Edge Function `hamta`; sedan 2026-10-31 når Claudes molnmiljö API:et för provanrop.
- Roller i `app_metadata.roll`: `medlem` (läser) och `admin` (läser, kopplar namn, startar hämtning). Importen skriver med service role.
- Schemaändringar: ny numrerad fil i `supabase/` + `apply_migration` (namn `bdc_NN_...`). Kör `get_advisors` efteråt. Uppdatera `docs/datamodell.md` och kopian i Obsidian.
- Supabase ger högst 1 000 rader per anrop: listor som kan växa förbi det (statistik, deltagare, matcher) hämtas med `apiAlla` i `lib.js` och en entydig `order=`.
- Lagra aldrig härledda värden – lägg logiken i vyerna. Rådata från n01 sparas i `data` (jsonb).
- Format enligt SI: ÅÅÅÅ-MM-DD, 24 h, decimalkomma, `toLocaleString("sv-SE")`.
- Inga personuppgifter, exporter eller nycklar (utom publishable key) i repot – testdatan i `tests/` har påhittade namn.
- Versionsnummer i `index.html` (`?v=`), i importerna och i `#version` ändras vid varje release.
- Testa med `tests/test.mjs` (attrapp, amerikanska inställningar för att fånga fel format) före commit.
- Nyheter: skriv i Obsidian `Dart-klubbdatabas - Nyheter.md` och kör `python3 ~/Dokument/Claude/Dart-klubbdatabas/skript/nyheter.py` → `nyheter.json` (visas under i-knappen). Inga spelarnamn i nyheterna – repot är publikt.
- Databasändringar som tar bort data (delete, drop) går inte via Claudes Supabase-koppling (bekräftelsefrågan når inte Henrik): lägg SQL i en fil och be Henrik köra den i SQL Editor, eller gör det i appen.
- Repot: GitHub `Lunkster/bdc-statistik` (publikt, Pages från `main` / rot) – Henrik pushar själv.
- Begrepp (beslut Henrik 2026-11-01): i appen heter en kväll i n01 **tävling** (adress `#/tavling/<tdid>`, filerna `tavling.js`/`tavlingar.js`), flera tävlingar med poängtabell är en **cup**, ligorna (distriktsserien, Bonnaserien …) heter **Seriespel** (fliken, `serien.js`, adress `#/serien/<tdid>`) och visas en liga i taget – slå aldrig ihop ligornas tabeller eller statistik. Ordet turnering används inte i appen. I databasen heter en tävling fortfarande `turnering` (och vyerna `v_turnering…`), och en cup heter `tavling` – byt inte namn där utan en plan för hämtningen och vyerna. Gamla länkar `#/turnering/…` leds om.

## Väntande uppgifter för Claude (gör dem först i nästa Claude Code-session, ta sedan bort punkten)
- 2026-12-18: För in Dart-VM-arbetet i Obsidian enligt `obsidian-projekt` – Henrik ska inte göra det själv. I `Dart-klubbdatabas - Logg.md` (nyaste sist): ny fristående sida `vm/` (PDC-VM 2026/27, schema och resultat, öppen utan inloggning, https://lunkster.github.io/bdc-statistik/vm/), egen färglayout i VM-stil, GitHub Action `.github/workflows/vm.yml` som kör `vm/uppdatera.mjs` var 15:e minut under speltid (Sporting Life, reserv Sky/ESPN, bara tillägg, snitt fylls inte i), samt att Claude pushade direkt till `main` på Henriks begäran. Notera i Projektdokument/Krav att VM-sidan är en sidotjänst utan Supabase. Bocka av Todoist-uppgiften "Claude Code: uppdatera Obsidian för Dart-VM-sidan".
- Efter 2027-01-03: påminn Henrik om att ta bort `.github/workflows/vm.yml` och fråga om `vm/` ska ligga kvar.
