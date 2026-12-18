// Uppdaterar vm/data.json med schema och resultat från Sporting Life (huvudkälla)
// och Sky Sports (reserv för resultat). Körs av .github/workflows/vm.yml var 15:e minut.
// Skriptet lägger bara till och fyller i – det tar aldrig bort pass, matcher eller resultat.
// Lokalt: node vm/uppdatera.mjs [--fil sida.html]  (--fil läser en sparad sida i stället för nätet)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const KALLOR = {
  sportinglife: 'https://www.sportinglife.com/darts/news/world-darts-championship-draw/235778',
  reserver: [
    'https://www.skysports.com/darts/news/13622245/world-darts-championship-2027-schedule-fixtures-results-and-order-of-play-from-alexandra-palace-as-luke-littler-defends-title',
    'https://www.espn.com.au/darts/story/_/id/50135614/world-darts-championship-2026-2027-results-schedule',
  ],
};
const SLUT = new Date('2027-01-04T12:00:00Z');
const DATAFIL = fileURLToPath(new URL('./data.json', import.meta.url));

// ---------- text ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", ndash: '-', mdash: '-' };
const avkoda = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
export function rader(html) {
  return avkoda(html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|li|h\d|div|tr|ul|ol|section|strong)>|<(li|p|h\d)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u2013\u2014\u2212]/g, '-')
    .split('\n').map((r) => r.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
export const nyckel = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/gi, '').toLowerCase();
const parNyckel = (a, b) => [nyckel(a), nyckel(b)].sort().join('|');

// ---------- tolkning av Sporting Lifes dagsschema ----------
const MANAD = { december: 12, january: 1 };
const RUNDA = [
  [/^first\s*\/\s*second round/i, 'Rond 1–2'], [/^first round/i, 'Rond 1'], [/^second round/i, 'Rond 2'],
  [/^third\s*\/\s*fourth round/i, 'Rond 3–4'], [/^third round/i, 'Rond 3'], [/^fourth round/i, 'Rond 4'],
  [/^quarter-?finals?/i, 'Kvartsfinaler'], [/^semi-?finals?/i, 'Semifinaler'], [/^final\b/i, 'Final'],
];
const ORD = { three: 3, five: 5, seven: 7, nine: 9, eleven: 11, thirteen: 13 };
// "Afternoon Session (12.30pm GMT)", "Evening Session (7pm GMT)", "Session (8pm GMT)", "(1230 GMT)"
const PASS = /session[^(]*\((\d{1,2})(?:[.:]?(\d{2}))?\s*(am|pm)?\s*(?:gmt|uk)\)/i;
const DAG = /^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(december|january)\s+(\d{1,2})\b/i;
// "- (1) Luke Littler 3-0 Christian Kist", "Dave Chisnall v Lisa Ashton", "(6) A vs. B (12)"
const MATCH = /^-?\s*(?:\((\d+)\)\s*)?([A-Za-zÀ-ÿ'.\- ]+?)\s*(?:\((\d+)\))?\s+(?:(\d{1,2})\s*-\s*(\d{1,2})|v|vs\.?)\s+(?:\((\d+)\)\s*)?([A-Za-zÀ-ÿ'.\- ]+?)\s*(?:\((\d+)\))?$/;

function svenskTid(h, m, ampm) {
  let t = +h;
  if (ampm) { if (ampm.toLowerCase() === 'pm' && t < 12) t += 12; if (ampm.toLowerCase() === 'am' && t === 12) t = 0; }
  else if (t > 99) { m = String(t % 100); t = Math.floor(t / 100); }
  return `${String((t + 1) % 24).padStart(2, '0')}:${String(m ?? 0).padStart(2, '0')}`; // GMT → CET
}

export function tolkaSchema(lista) {
  const pass = [], seed = {};
  let dag = null, akt = null, runda = null;
  // börja vid dagsschemat; lottningen överst listar matcher utan datum
  const start = lista.findIndex((r) => DAG.test(r));
  for (const r of lista.slice(start < 0 ? lista.length : start)) {
    let m;
    if ((m = r.match(DAG))) {
      const man = MANAD[m[1].toLowerCase()], år = man === 12 ? 2026 : 2027;
      dag = `${år}-${String(man).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`; akt = null; continue;
    }
    if (!dag) continue;
    if ((m = r.match(PASS))) {
      akt = { datum: dag, tid: svenskTid(m[1], m[2], m[3]), rond: runda ?? '', matcher: [] };
      pass.push(akt); continue;
    }
    const rr = RUNDA.find(([re]) => re.test(r));
    if (rr) {
      const bo = r.match(/best of (\d+|\w+) sets/i);
      const n = bo ? (+bo[1] || ORD[bo[1].toLowerCase()]) : null;
      runda = rr[1] + (n ? ` · bäst av ${n} set` : '');
      if (akt && !akt.matcher.length) akt.rond = runda;
      continue;
    }
    if (!akt || /tv coverage|matches$|winner|tbc|tbd/i.test(r)) continue;
    if ((m = r.match(MATCH))) {
      const [, s1a, a, s1b, x, y, s2a, b, s2b] = m;
      if (a.split(' ').length > 5 || b.split(' ').length > 5) continue;
      const sa = s1a ?? s1b, sb = s2a ?? s2b;
      if (sa) seed[a.trim()] = +sa;
      if (sb) seed[b.trim()] = +sb;
      akt.matcher.push([a.trim(), x == null ? null : +x, y == null ? null : +y, b.trim()]);
    }
  }
  return { pass: pass.filter((p) => p.matcher.length), seed };
}

// Letar resultat för givna par i vilken text som helst (reservkällor)
export function hittaResultat(lista, par) {
  const ut = new Map();
  for (const r of lista) {
    const m = r.match(MATCH);
    if (!m || m[4] == null) continue;
    const k = parNyckel(m[2], m[7]);
    if (!par.has(k)) continue;
    const forst = nyckel(m[2]) === par.get(k);
    ut.set(k, forst ? [+m[4], +m[5]] : [+m[5], +m[4]]);
  }
  return ut;
}

// ---------- sammanslagning (bara tillägg) ----------
export function slaIhop(data, tolkat) {
  let andrat = 0;
  const allaMatcher = new Map();
  for (const p of data.pass) for (const m of p.matcher) allaMatcher.set(parNyckel(m[0], m[3]), m);
  for (const np of tolkat.pass) {
    let p = data.pass.find((q) => q.datum === np.datum && q.tid === np.tid);
    if (!p) { p = { datum: np.datum, tid: np.tid, rond: np.rond, matcher: [] }; data.pass.push(p); andrat++; }
    if (!p.rond && np.rond) { p.rond = np.rond; andrat++; }
    for (const nm of np.matcher) {
      const k = parNyckel(nm[0], nm[3]);
      let m = allaMatcher.get(k);
      if (!m) { m = [nm[0], null, null, nm[3]]; p.matcher.push(m); allaMatcher.set(k, m); andrat++; }
      if (nm[1] != null && m[1] == null) {
        const sammaHall = nyckel(m[0]) === nyckel(nm[0]);
        m[1] = sammaHall ? nm[1] : nm[2]; m[2] = sammaHall ? nm[2] : nm[1]; andrat++;
      }
    }
  }
  for (const [n, s] of Object.entries(tolkat.seed)) if (data.seed[n] == null) { data.seed[n] = s; andrat++; }
  data.pass.sort((a, b) => (a.datum + a.tid).localeCompare(b.datum + b.tid));
  // klara rond 2-matcher som nu har fått ett pass tas bort ur listan
  const fore = data.rond2_klara.length;
  data.rond2_klara = data.rond2_klara.filter(([a, b]) => !allaMatcher.has(parNyckel(a, b)));
  andrat += fore - data.rond2_klara.length;
  return andrat;
}

function fyllMedReserv(data, lista) {
  const par = new Map();
  for (const p of data.pass) for (const m of p.matcher) if (m[1] == null) par.set(parNyckel(m[0], m[3]), nyckel(m[0]));
  let andrat = 0;
  for (const [k, [x, y]] of hittaResultat(lista, par)) {
    for (const p of data.pass) for (const m of p.matcher) {
      if (m[1] == null && parNyckel(m[0], m[3]) === k) { m[1] = x; m[2] = y; andrat++; }
    }
  }
  return andrat;
}

async function hamta(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (BDC dart-VM-sida; github.com/Lunkster/bdc-statistik)', 'accept-language': 'en-GB' } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
}

const nuText = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', dateStyle: 'short', timeStyle: 'short' }).format(new Date());

async function main() {
  if (new Date() > SLUT) { console.log('VM är slut – inget att göra.'); return; }
  const data = JSON.parse(readFileSync(DATAFIL, 'utf8'));
  const fil = process.argv.indexOf('--fil');
  let andrat = 0;
  try {
    const html = fil > 0 ? readFileSync(process.argv[fil + 1], 'utf8') : await hamta(KALLOR.sportinglife);
    const tolkat = tolkaSchema(rader(html));
    console.log(`Sporting Life: ${tolkat.pass.length} pass, ${tolkat.pass.reduce((s, p) => s + p.matcher.length, 0)} matcher`);
    andrat += slaIhop(data, tolkat);
  } catch (e) { console.warn('Sporting Life misslyckades:', e.message); }
  if (fil < 0) for (const url of KALLOR.reserver) {
    try { andrat += fyllMedReserv(data, rader(await hamta(url))); } catch (e) { console.warn('Reserv misslyckades:', e.message); }
  }
  console.log(`Ändringar: ${andrat}`);
  if (!andrat) return;
  data.uppdaterad = nuText();
  writeFileSync(DATAFIL, JSON.stringify(data, null, 1) + '\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
