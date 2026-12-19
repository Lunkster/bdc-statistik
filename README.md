# bdc-statistik

Klubbstatistik för Bankeryd Dart Club ur turneringarna på n01darts.com. Statisk webbapp (GitHub Pages) + Supabase.

- Appen: `index.html`, `app.js` (router, inloggning), `turneringar.js`, `turnering.js`, `spelare.js`, `admin.js`, `lib.js`, `style.css`
- `supabase/` – schema och vyer som numrerade SQL-filer, Edge Function `hamta` (hämtar från n01)
- `docs/datamodell.md` – databasdiagram
- `tests/test.mjs` – test med attrapp (rör aldrig databasen): `node tests/test.mjs` (kräver Playwright)

All data ligger bakom inloggning; den publika nyckeln i `lib.js` ger ingen åtkomst utan konto.

## Dart-VM (`vm/`)

Fristående sida med schema och resultat från PDC:s VM 2026/27, öppen för alla utan inloggning: `https://lunkster.github.io/bdc-statistik/vm/`. All data ligger i `vm/data.json` (tider i svensk tid, `null` = ej spelad). GitHub Action `.github/workflows/vm.yml` kör `vm/uppdatera.mjs` var 15:e minut under speltid och hämtar schema och resultat från Sporting Life (Sky Sports och ESPN som reserv för resultat). Skriptet lägger bara till och fyller i, tar aldrig bort. Snitt fylls inte i automatiskt. Flikarna Sista 128 … Final byggs i webbläsaren ur `lottning` (de 64 förstarundsmatcherna i lottningens ordning) och resultaten i passen – lagra aldrig senare rundor separat. Kan köras för hand under Actions → "Dart-VM – uppdatera resultat" → Run workflow. Ta bort workflow-filen efter VM. Rör inte appen eller Supabase.
