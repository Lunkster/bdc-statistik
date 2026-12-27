// Attrapp-test: kör appen mot fasta data, amerikanska inställningar, kontrollerar format och fel.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROT = new URL('..', import.meta.url).pathname;
const F = JSON.parse(fs.readFileSync(new URL('fixtur.json', import.meta.url), 'utf8'));
// Uppskattad Checkout-% (v0.12.6): påhittade utgångar och pilar mot dubbel per match
F.spelare_match.forEach((m, i) => { m.co_utgangar = m.legs_vunna; m.co_pilar = 4 * m.legs_vunna + 3 + (i % 3); m.checkout = Math.round(1000 * m.co_utgangar / m.co_pilar) / 10; });
const coVantat = (() => { const u = F.spelare_match.reduce((s, m) => s + m.co_utgangar, 0), p = F.spelare_match.reduce((s, m) => s + m.co_pilar, 0); return (100 * u / p).toFixed(1).replace('.', ','); })();
const typer = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const p = path.join(ROT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/bdc-statistik/, '') || '/index.html');
  const fil = fs.existsSync(p) && fs.statSync(p).isFile() ? p : path.join(ROT, 'index.html');
  res.writeHead(200, { 'Content-Type': typer[path.extname(fil)] ?? 'application/octet-stream' });
  res.end(fs.readFileSync(fil));
}).listen(8765);

// 1×1 px PNG för porträtt i attrappen
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const jwt = (roll) => 'x.' + Buffer.from(JSON.stringify({ app_metadata: { roll } })).toString('base64url') + '.y';
let roll = 'admin';
const fel = [];
const skrivningar = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'en-US', timezoneId: 'America/New_York', viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => fel.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') fel.push('console: ' + m.text()); });
await page.route('https://xkfjbrkrtetkbjugresq.supabase.co/**', async (route) => {
  const u = new URL(route.request().url());
  const sq = u.searchParams;
  // offset/limit som PostgREST (exporten läser i sidor tills en tom sida kommer)
  const svara = (data, status = 200) => {
    if (Array.isArray(data) && sq.get('offset') !== null) data = data.slice(Number(sq.get('offset')), Number(sq.get('offset')) + Number(sq.get('limit') ?? 1e9));
    if (Array.isArray(data)) data = data.slice(0, 1000);   // som Supabase: högst 1 000 rader per anrop
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  };
  if (u.pathname.startsWith('/auth/v1/token')) {
    const b = JSON.parse(route.request().postData());
    if (b.password !== 'rattkod') return svara({ error: 'invalid' }, 400);
    roll = b.email.includes('bdcadmin') ? 'admin' : 'medlem';
    return svara({ access_token: jwt(roll), refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600 });
  }
  if (u.pathname.startsWith('/storage/v1/object/sign/') && route.request().method() === 'POST') return svara(JSON.parse(route.request().postData()).paths.map((p) => ({ path: p, signedURL: `/object/sign/portratt/${p}?token=x` })));
  if (u.pathname.startsWith('/storage/v1/object/sign/portratt/') || (u.pathname.startsWith('/storage/v1/') && route.request().method() === 'GET'))
    return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
  if (u.pathname.startsWith('/storage/v1/object/portratt/')) { skrivningar.push(`${route.request().method()} storage ${u.pathname}`); return svara({ Key: 'x' }); }
  if (u.pathname.startsWith('/functions/v1/hamta')) return svara({ ok: true, klart: true, kvar: 0, turneringar: 1, matcher: 30 });
  const tabell = u.pathname.split('/').pop();
  const q = u.searchParams;
  if (route.request().method() !== 'GET') { skrivningar.push(`${route.request().method()} ${tabell}${u.search} ${route.request().postData() ?? ''}`);
    return svara(tabell === 'spelare' ? [{ id: 99 }] : []); }
  if (tabell === 'v_turnering') return svara(q.get('tdid') ? F.turn : F.lista);
  if (tabell === 'turnering' && q.get('select') === 'tdid,startpoang') return svara([...F.lista.map((t) => ({ tdid: t.tdid, startpoang: t.serie === 'Söndagscup' ? 301 : 501 }))]);
  if (tabell === 'turnering') return svara((q.get('select') ?? '').includes('titel') ? F.turnlista : F.rad);
  if (tabell === 'tavling' && (q.get('id') ?? '').startsWith('eq.') && F.ds_liga.some((l) => `eq.${l.id}` === q.get('id'))) return svara(F.ds_liga.filter((l) => `eq.${l.id}` === q.get('id')));
  if (tabell === 'tavling') return svara(q.get('typ') === 'eq.distriktsserie' ? F.ds_liga : F.tavling.filter((r) => !(q.get('id') ?? '').startsWith('in.') || q.get('id').slice(4, -1).split(',').includes(String(r.id))));
  if (tabell === 'ds_division') return svara(F.ds_division);
  if (tabell === 'ds_lag') return svara(F.ds_lag);
  if (tabell === 'ds_alias') return svara([]);
  if (tabell === 'v_ds_tabell') return svara(F.ds_tabell.filter((r) => `eq.${r.tdid}` === q.get('tdid') || (q.get('tdid') ?? '').includes(`"${r.tdid}"`)));
  if (tabell === 'v_rekord_leg') return svara(q.get('utgang') ? [{ mid: 'm00', tdid: 't_nRTA_1280', datum: '2026-10-29', namn: 'Dag', spelare_id: 47, mot_namn: 'Bo', utgang: 121 }]
    : [{ mid: 'm00', tdid: 't_nRTA_1280', datum: '2026-10-29', namn: 'Dag', spelare_id: 47, mot_namn: 'Bo', pilar: 15, snitt: 100.2 }, { mid: 'm01', tdid: 't_nRTA_1280', datum: '2026-10-29', namn: 'Bo', spelare_id: null, mot_namn: 'Dag', pilar: 17, snitt: 88.41 },
      ...[18, 19, 20].map((p) => ({ mid: 'm02', tdid: 't_nRTA_1280', datum: '2026-10-29', namn: 'Cid', spelare_id: 50, mot_namn: 'Bo', pilar: p, snitt: Math.round(150300 / p) / 100 }))]);
  if (tabell === 'v_ds_lagmatch') return svara(F.ds_lagmatch.filter((r) => `eq.${r.tdid}` === q.get('tdid') && (!q.get('nyckel') || `eq.${r.nyckel}` === q.get('nyckel'))));
  if (tabell === 'v_ds_spelare') {
    if (q.get('spelare_id') === 'is.null') return svara(F.ds_spelare.filter((r) => !r.spelare_id));
    if (q.get('spelare_id')) return svara(F.ds_spelare.filter((r) => `eq.${r.spelare_id}` === q.get('spelare_id')));
    return svara(F.ds_spelare.filter((r) => !q.get('tdid') || `eq.${r.tdid}` === q.get('tdid')));
  }
  if (tabell === 'v_ds_match') return svara(F.ds_match.filter((r) => (!q.get('mid') || `eq.${r.mid}` === q.get('mid')) && (!q.get('nyckel') || `eq.${r.nyckel}` === q.get('nyckel'))));
  if (tabell === 'ds_leg') return svara(F.leg);
  if (tabell === 'ds_kast') return svara(F.kast);
  if (tabell === 'v_tavling_turnering') return svara(F.tt.filter((r) => !q.get('tdid') || `eq.${r.tdid}` === q.get('tdid')));
  if (tabell === 'v_cup_poang') return svara(F.cup_poang);
  if (tabell === 'tavling_val' || tabell === 'poang_manuell') return svara([]);
  if (tabell === 'uppgift') return svara(F.uppgift);
  if (tabell === 'v_turnering_statistik') {
    if (q.get('spelare_id')) return svara(F.stat.filter((s) => `eq.${s.spelare_id}` === q.get('spelare_id')));
    if (q.get('namn')) return svara(F.stat.filter((s) => `eq.${s.namn}` === q.get('namn')));
    // 1 000 tomma rader först, så att riktiga spelare bara kommer med om listan hämtas sida för sida
    if ([...q.keys()].some((k) => !['select', 'order', 'limit', 'offset'].includes(k))) return svara(F.stat);
    return svara([...Array.from({ length: 1000 }, (_, i) => ({ tdid: 't_fyll', tpid: `f${i}`, namn: null, spelare_id: null })), ...F.stat]);
  }
  if (tabell === 'v_match') return svara(F.match);
  if (tabell === 'v_spelare_match') {
    if (q.get('mid')) { const m = F.spelare_match.find((x) => `eq.${x.mid}` === q.get('mid'));
      return svara(m ? [m, { ...m, sida: 1, namn: m.mot_namn, spelare_id: null, mot_namn: m.namn, legs_vunna: m.legs_forlorade, legs_forlorade: m.legs_vunna, vann: !m.vann }] : []); }
    if (q.get('spelare_id') === 'eq.47') return svara(F.spelare_match);
    if (!q.get('spelare_id') && !q.get('namn')) return svara(F.spelare_match);   // spelarlistans formpilar
    return svara([]);
  }
  if (tabell === 'v_namn_underlag') return svara(F.underlag);
  if (tabell === 'alias_logg') return svara(F.alias_logg);
  if (tabell === 'leg') return svara(F.leg);
  if (tabell === 'kast') return svara(F.kast);
  if (tabell === 'turnering_statistik') return svara(F.n01stat);
  if (tabell === 'v_turnering_utgang') return svara(F.utgang);
  if (tabell === 'spelare' && q.get('bild')) return svara([{ id: 47, bild: '47.jpg?v=1' }]);
  if (tabell === 'spelare') return svara(F.spelare);
  if (tabell === 'alias') return svara(q.get('n01_namn') ? [] : F.alias);
  if (tabell === 'hamtning') return svara(F.hamtning);
  if (tabell === 'v_deltagare') return svara([{ namn: 'Ada' }, { namn: 'Ada' }, { namn: 'Bo' }]);
  if (['turnering_statistik', 'deltagare', 'match', 'match_spelare', 'ds_lagmatch', 'ds_match', 'ds_match_sida', 'ds_match_spelare'].includes(tabell)) return svara([]);
  return svara([], 404);
});


// n01:s öppna API (liveläget v0.12.0): en pågående tävling med påhittade namn (tests/n01live.json)
const L = JSON.parse(fs.readFileSync(new URL('n01live.json', import.meta.url), 'utf8'));
const nuSek = Math.floor(Date.now() / 1000);
L.turnering.t_date = nuSek - 3600;
const n01anrop = [];
await page.route('https://api.n01darts.com/api/v1/**', (route) => {
  const u = new URL(route.request().url()); const q = u.searchParams; const vag = u.pathname.replace('/api/v1/', '');
  n01anrop.push(vag + (q.get('mid') ? ' ' + q.get('mid') : ''));
  const svar = (j) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ result: 0, ...j }) });
  if (vag === 'tournament/list') return svar({ list: [
    { tdid: L.tdid, title: L.turnering.title, status: L.turnering.status, t_date: 0, createTime: nuSek - 3600, updateTime: 1 },   // arrangören satte inget datum (som 2026-11-26)
    { tdid: 't_KLAR_0002', title: 'Bankeryd Dart Club Söndagscup omg 9 22/11', status: 40, t_date: nuSek - 4 * 86400, updateTime: 1 },
    { tdid: 't_ANNAN_003', title: 'Någon annan klubb', status: 20, t_date: nuSek, updateTime: 1 }] });
  if (vag === 'tournament/get') return svar({ tournament: L.turnering });
  if (vag === 'match/list') return svar({ list: Number(q.get('skip') ?? 0) > 0 ? [] : Object.values(L.matcher).map((m) => ({ mid: m.mid, tmid: m.tmid, startTime: m.startTime, endMatch: m.endMatch, updateTime: m.updateTime, statsData: m.statsData })) });
  // Som n01: match/get har bara de legs som är klara (pågående leg står på startraden), match/live har det pågående leget
  if (vag === 'match/get') {
    const m = structuredClone(L.matcher[q.get('mid')]);
    const cur = m.legData.at(-1);
    if (m.endMatch !== 1 && cur && !cur.endFlag) cur.playerData = cur.playerData.map((r) => r.slice(0, 1));
    return svar({ match: m });
  }
  if (vag === 'match/live') {
    const m = L.matcher[q.get('mid')]; const tid = m.liveTid ?? m.updateTime;
    if (q.get('since') && Number(q.get('since')) === tid) return svar({ changed: 0, mid: m.mid, updateTime: tid });
    const nr = m.legData.length - 1; const l = m.legData[nr];
    const throws = [];
    [0, 1].forEach((p) => l.playerData[p].slice(1).forEach((r, i) => throws.push({ p, r: i + 1, score: r.score < 0 ? l.playerData[p][i].left : r.score, left: r.left, darts: r.score < 0 ? -r.score : 3, ...(r.score < 0 ? { finish: 1 } : {}) })));
    throws.sort((a, b) => a.r - b.r || (a.p === l.first ? -1 : 1));
    const stats = m.statsData.map((x) => ({ avg: x.allDarts ? Math.round(300 * x.allScore / x.allDarts) / 100 : 0, score: x.allScore, darts: x.allDarts }));
    return svar({ changed: 1, mid: m.mid, updateTime: tid, end_match: m.endMatch, format: { limit_leg: m.limitLeg, start_score: m.startScore }, legs: m.statsData.map((x) => x.winLegs),
      current_leg: nr, leg_count: nr + 1, players: m.statsData.map((x) => ({ name: x.name, tpid: x.tpid })), stats,
      leg: { leg: nr, first: l.first, end: l.endFlag ? 1 : 0, winner: l.endFlag ? l.winner : null, start: l.playerData.map((r) => r[0].left), left: l.playerData.map((r) => r.at(-1).left), throws } });
  }
  return route.fulfill({ status: 200, contentType: 'application/json', body: '{"result":-52,"error":"unknown endpoint"}' });
});

const B = 'http://localhost:8765/bdc-statistik/';
const kontroll = async (namn) => {
  const text = await page.locator('body').innerText();
  if (/\b(AM|PM)\b|\d{1,2}\/\d{1,2}\/\d{4}|\d,\d{3}\b/.test(text.replace(/\d{1,2}\/\d{1,2}(?!\/)/g, ''))) fel.push(`${namn}: amerikanskt format i texten`);
  await page.screenshot({ path: `/tmp/bdc-${namn}.png`, fullPage: true });
};

// 1. Fel kod
await page.goto(B);
await page.fill('input[name=kod]', 'fel'); await page.click('button.btn');
await page.waitForSelector('.fel:text("Fel kod.")');
// 2. Medlem
await page.fill('input[name=kod]', 'rattkod'); await page.click('button.btn');
await page.waitForSelector('.valkommen');
if (await page.locator('#adminlank').isVisible()) fel.push('medlem ser adminlänken');
// Startsidan (v0.11.10): välkomsttext, senaste tävling, karusellen – ingen tävlingslista
if (!(await page.locator('.valkommen h1').textContent()).includes('Välkommen')) fel.push('startsidan: välkomsttext saknas');
if ((await page.locator('.valkommen-senast a').count()) !== 1) fel.push('startsidan: länk till senaste tävlingen saknas');
if (await page.locator('.tavlingsrad').count()) fel.push('startsidan: ska inte visa tävlingslistan');
if (!(await page.locator('.brand').getAttribute('class')).includes('aktiv')) fel.push('startsidan: loggan ska vara markerad');
await page.waitForSelector('.karusell .bild');
if ((await page.locator('.karusell .bild').count()) < 3) fel.push('karusell: för få bilder ' + await page.locator('.karusell .bild').count());
if ((await page.locator('.karusell .bild tr.vart').count()) !== 2) fel.push('karusell: en serietabell per liga med Bankeryd markerat');
if ((await page.locator('.karusell .kartabell').count()) < 3) fel.push('karusell: tabeller saknas');
const breda = await page.evaluate(() => [...document.querySelectorAll('.karusell .bild')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.querySelector('h2')?.textContent));
if (breda.length) fel.push('karusell: får inte plats i stående telefon: ' + breda.join(', '));
for (let i = 0; i < await page.locator('.karusell .bild').count(); i++) { await page.click(`.karusell .prick >> nth=${i}`); await page.waitForTimeout(500); await page.locator('.karusell').screenshot({ path: `/tmp/bdc-karusell-mobil-${i}.png` }); }
await page.click('.karusell .prick >> nth=1'); await page.waitForTimeout(600);
if (!(await page.locator('.karusell .prick >> nth=1').getAttribute('class')).includes('vald')) fel.push('karusell: prickarna byter inte bild');
await page.click('.karusell .prick >> nth=0'); await page.waitForTimeout(600);
await page.waitForTimeout(9000);   // har man bläddrat själv ska karusellen stå still (intervall 8 s)
if (!(await page.locator('.karusell .prick >> nth=0').getAttribute('class')).includes('vald')) fel.push('karusell: rullar vidare fast man har bläddrat själv');
await kontroll('1-start');
await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200); await page.screenshot({ path: '/tmp/bdc-start-mobil.png' });
await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/bdc-start-dator.png' }); await page.setViewportSize({ width: 390, height: 844 });
// Tävlingar: listan utan karusell
await page.click('a[data-route="tavlingar"]'); await page.waitForSelector('.tavlingsrad');
if (await page.locator('.karusell').count()) fel.push('tävlingar: karusellen ska bara finnas på startsidan');
if (!(await page.locator('a[data-route="tavlingar"]').getAttribute('class')).includes('aktiv')) fel.push('tävlingar: fliken ska vara markerad');
await kontroll('1-turneringar');
await page.click('.chip[data-serie="Söndagscup"]');
if ((await page.locator('.tavlingsrad').count()) !== 1) fel.push('filter fungerar inte');
await page.click('.chip[data-serie=""]');
// 2b. Rekord och helskärmskarusell
await page.click('a[data-route="rekord"]'); await page.waitForSelector('.rekordlista');
if ((await page.locator('.rekordlista').count()) !== 7) fel.push('rekord: antal listor ' + await page.locator('.rekordlista').count());
await page.evaluate(() => {});
const nav = await page.locator('.tabs a').evaluateAll((as) => as.map((a) => a.querySelector('.etikett')?.textContent ?? a.textContent));
if (nav.slice(0, 5).join(',') !== 'Tävlingar,Cuper,Seriespel,Spelare,Rekord') fel.push('menyns ordning: ' + nav.join(','));
// Mobil: ikoner i stället för text, loggan leder till startsidan, menyn på en rad
if ((await page.locator('.tabs .ikon:visible').count()) < 5) fel.push('mobilmenyn: ikonerna syns inte');
if (await page.locator('.tabs .etikett:visible').count()) fel.push('mobilmenyn: texten ska vara dold');
if ((await page.locator('.topbar').boundingBox()).height > 60) fel.push('mobilmenyn: får inte plats på en rad');
await page.screenshot({ path: '/tmp/bdc-meny-mobil.png', clip: { x: 0, y: 0, width: 390, height: 70 } });
if (!(await page.locator('.rekordlista >> nth=0').innerText()).includes('15 pilar')) fel.push('rekord: bästa leg');
if ((await page.locator('.rekordlista >> nth=0 >> li:visible').count()) !== 3) fel.push('rekord: ska visa tre');
await page.click('.rekordlista >> nth=0 >> .fler');
if ((await page.locator('.rekordlista >> nth=0 >> li:visible').count()) !== 5) fel.push('rekord: expanderar inte');
await page.click('.rekordlista >> nth=0 >> .fler');
if ((await page.locator('.rekordlista >> nth=0 >> li:visible').count()) !== 3) fel.push('rekord: fäller inte ihop');
if (!(await page.locator('.rekordsida').innerText()).includes('100,20')) fel.push('rekord: decimalkomma');
await kontroll('2b-rekord');
await page.goto(B + '#/karusell'); await page.waitForSelector('.karusell.helskarm');
await page.mouse.move(200, 300);   // musen över karusellen ska inte stoppa den i helskärm
await page.waitForFunction(() => document.querySelector('.karusell .prick.vald')?.dataset.i === '1', null, { timeout: 20000 }).catch(() => fel.push('karusell: helskärm startar inte av sig själv'));
if (await page.locator('.topbar').isVisible()) fel.push('karusell: menyn syns i helskärm');
await kontroll('2c-karusell');
await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/bdc-2d-karusell-tv.png' }); await page.setViewportSize({ width: 390, height: 844 });
await page.click('.karusell a:text("Stäng")'); await page.waitForSelector('.valkommen');
if (!(await page.locator('.topbar').isVisible())) fel.push('karusell: menyn kommer inte tillbaka');
await page.click('a[data-route="tavlingar"]'); await page.waitForSelector('.tavlingsrad');
// 3. Tävling: flikarna Resultat, Matcher, Statistik
await page.click('.tavlingsrad >> nth=0');
await page.waitForSelector('.tavlingsflikar');
await kontroll('2-turnering');
if ((await page.locator('a.cuplank[href="#/cup/1"]').count()) !== 1) fel.push('turnering: länk till cupen saknas');
if ((await page.locator('.tavlingsflikar [data-flik]').allInnerTexts()).join(',') !== 'Resultat,Matcher,Statistik') fel.push('flikar: fel namn eller ordning');
if (await page.locator('#stat').isVisible()) fel.push('flikar: statistiken ska inte synas på Resultat');
// Resultat: vinnare, slutspelsträd, gruppspel i den ordningen
const ordning = await page.evaluate(() => ['.vinnarrad', '.trad', '.grupper'].map((q) => document.querySelector(q)?.getBoundingClientRect().top ?? -1));
if (!(ordning[0] >= 0 && ordning[0] < ordning[1] && ordning[1] < ordning[2])) fel.push('resultat: ordningen ska vara vinnare, slutspelsträd, gruppspel: ' + ordning);
const grupper = await page.locator('.grupp').count(); if (grupper !== 2) fel.push('grupper: ' + grupper);
const g1 = await page.locator('.grupp >> nth=0 >> tbody tr >> nth=0').innerText();
if (!g1.startsWith('Bo')) fel.push('gruppetta grupp A: ' + g1);
await page.click('.gruppmatcher summary >> nth=0');
if ((await page.locator('.gruppmatcher >> nth=0 >> a.resultat').count()) < 1) fel.push('grupp: matcherna saknas');
if ((await page.locator('.tr-kol').count()) !== 2) fel.push('slutspelsträd: ska ha Semifinal och Final (ingen vinnarruta)');
if ((await page.locator('.tr-poang').count()) !== 6) fel.push('slutspelsträd: siffrorna ska länka till matcherna');
if (!(await page.locator('.tr-kol.final .tr-spelare.vann').innerText()).includes('Ada')) fel.push('slutspelsträd: Ada ska vara fet i finalen');
const ronder = await page.locator('.tr-kol h3').allInnerTexts();
if (ronder.join(',') !== 'Semifinal,Final') fel.push('rondnamn i trädet: ' + ronder);
const regel = await page.locator('.rundregel').innerText();
if (!regel.includes('gruppspel max 13 rundor (39 pilar var)') || !regel.includes('slutspel max 9 rundor (27 pilar var)')) fel.push('rundregel: ' + regel);
await kontroll('2-resultat');
// Matcher
await page.click('[data-flik="matcher"]');
if (!page.url().endsWith('/matcher')) fel.push('flikar: adressen ska sluta på /matcher: ' + page.url());
if ((await page.locator('.tl-rad').count()) !== 4) fel.push('tidslinje: ska visa 4 matcher');
const tl1 = await page.locator('.tl-huvud >> nth=0').innerText();
if (!tl1.includes('20:30') || !tl1.includes('Final')) fel.push('tidslinje: senaste först ska vara finalen 20:30 svensk tid: ' + tl1);
await page.click('.tl-ordning [data-ordning="forst"]');
const tl2 = await page.locator('.tl-huvud >> nth=0').innerText();
if (!tl2.includes('18:10') || !tl2.includes('Grupp A')) fel.push('tidslinje: första först: ' + tl2);
await kontroll('2b-tidslinje');
// Statistik
await page.click('[data-flik="statistik"]');
await page.waitForSelector('#stat table');
if (!page.url().endsWith('/statistik')) fel.push('flikar: adressen ska sluta på /statistik');
if ((await page.locator('.topp').count()) < 1) fel.push('statistik: topplistorna saknas');
const forsta = await page.locator('#stat tbody tr >> nth=0 >> td >> nth=0').innerText();
if (forsta !== 'Ada') fel.push('sortering på placering: ' + forsta);
await page.click('[data-sort="snitt"]');
const efterSnitt = await page.locator('#stat tbody tr >> nth=0 >> td >> nth=0').innerText();
if (efterSnitt !== 'Ada') fel.push('sortering snitt (högst först) gav ' + efterSnitt);
await page.click('[data-sort="snitt"]');
const lagst = await page.locator('#stat tbody tr >> nth=0 >> td >> nth=0').innerText();
if (lagst !== 'Fia') fel.push('sortering snitt (lägst först) gav ' + lagst);
if (await page.locator('#stat th:has-text("Keep")').isVisible()) fel.push('statistik: Keep ska vara dold i mobilen före Detaljer');
await page.click('.stat-detaljer');
if (!(await page.locator('#stat th:has-text("Keep")').isVisible())) fel.push('statistik: Detaljer visar inte Keep');
const adaRad = await page.locator('#stat tbody tr:has-text("Ada")').innerText();
if (!adaRad.includes('88,9 %') || !adaRad.includes('75,0 %') || !/\bF\b/.test(adaRad)) fel.push('statistik: Keep/Break/Omg för Ada: ' + adaRad.replace(/\s+/g, ' '));
if (!adaRad.includes('35,0 %')) fel.push('statistik: Utgång-% för Ada ska vara 35,0 %');
if (!(await page.locator('#stat th:has-text("Checkout-%")').isVisible())) fel.push('statistik: Checkout-% saknas');
if (!(await page.locator('body').innerText()).includes('43,63')) fel.push('decimalkomma saknas');
await kontroll('2a-statistik-detaljer');
// Direktlänk till en flik
await page.goto(B + '#/tavling/t_nRTA_1280/matcher'); await page.waitForSelector('.tl-rad');
if (!(await page.locator('[data-flik="matcher"]').getAttribute('class')).includes('vald')) fel.push('flikar: direktlänken öppnar inte Matcher');
// 4. Spelare (kopplad) och okopplat namn
await page.click('a[href="#/spelare/47"]:visible >> nth=0');
await page.waitForSelector('.nyckeltal');
await kontroll('3-spelare');
if ((await page.locator('.graf:has-text("För få värden")').count()) !== 7) fel.push('per turnering med en turnering ska visa för få värden');
await page.click('[data-lage="match"]');
const punkter = await page.locator('.graf >> nth=0 >> .punkt').count(); if (punkter !== 21) fel.push('punkter per match: ' + punkter);
await page.locator('.graf >> nth=0 >> svg').hover({ position: { x: 150, y: 60 } });
if (await page.locator('.graf >> nth=0 >> .tooltip').isHidden()) fel.push('tooltip visas inte');
await kontroll('3b-spelare-per-match');
if ((await page.locator('.spelarflikar [data-flik]').allInnerTexts()).join(',') !== 'Statistik,Tävlingar,Matcher') fel.push('spelarsidan: flikarna');
if (await page.locator('#matchlista').isVisible()) fel.push('spelarsidan: matcherna ska inte synas på Statistik');
await page.click('.spelarflikar [data-flik="matcher"]');
if (!page.url().endsWith('#/spelare/47/matcher')) fel.push('spelarsidan: adressen för Matcher: ' + page.url());
if ((await page.locator('#matchlista tbody tr').count()) !== 15) fel.push('spelarsidan: matchlistan ska visa 15');
await page.click('#alla-matcher');
if ((await page.locator('#matchlista tbody tr').count()) !== 21) fel.push('spelarsidan: visa alla matcher');
if ((await page.locator('#matchlista a.resultat').count()) !== 21) fel.push('spelarsidan: resultaten ska länka till matchen');
const legsnitt = await page.locator('.rekordkort', { hasText: 'Bästa legsnitt' }).innerText().catch(() => '');
if (!legsnitt.includes('100,20') || !legsnitt.includes('15 pilar')) fel.push('spelarsidan: rekordet Bästa legsnitt (v0.12.8): ' + legsnitt);
if ((await page.locator('.portratt img').count()) !== 1) fel.push('porträtt saknas på spelarsidan');
// Snitt per månad (v0.11.10): staplar för 3-pilssnitt och first 9 per månad
if ((await page.locator('#manadsgraf rect.stapel-a').count()) < 1 || (await page.locator('#manadsgraf rect.stapel-b').count()) < 1) fel.push('spelarsidan: staplar per månad saknas');
if (!/\d{4}-\d{2}/.test(await page.locator('#manadsgraf rect.stapel-a >> nth=0').innerHTML())) fel.push('spelarsidan: månadsstapel saknar ÅÅÅÅ-MM');
const stap = await page.evaluate(async () => {
  const m = await import('./diagram.js?v=0.12.6');
  return m.manadsstaplar([{ manad: '2025-12', varden: [40.5, 52.25], text: '' }, { manad: '2026-01', varden: [45.75, null], text: '' }],
    [{ namn: 'A', klass: 'stapel-a' }, { namn: 'B', klass: 'stapel-b' }]);
});
const axlar = await page.evaluate(async () => {
  const m = await import('./diagram.js?v=0.12.6');
  return [[40.5, 52.25, 45.75, 38.4], [44.1, 46.3], [30.2, 31, 33.9, 29.5, 35.1, 32.2], [18.5, 25.3, 21]].map((v) => {
    const yt = m.yAxelStaplar(v); return (Math.max(...v) - Math.min(...v)) / (yt.at(-1) - yt[0]);
  });
});
await page.evaluate(async () => {   // exempel med flera månader, för skärmbild
  const m = await import('./diagram.js?v=0.12.6');
  const r = [['2026-01', 41.2, 47.9], ['2026-02', 43.8, 50.1], ['2026-03', 40.1, 46.0], ['2026-04', 45.5, 52.3], ['2026-05', 44.0, 49.2],
    ['2026-06', 46.8, 54.0], ['2026-07', 45.0, 51.0], ['2026-08', 42.9, 48.8], ['2026-09', 47.3, 53.6], ['2026-10', 48.1, 55.9], ['2026-11', 46.2, 52.0], ['2026-12', 47.0, 53.1]];
  const d = document.createElement('div'); d.id = 'exempelgraf'; d.className = 'kort graf-manad';
  d.innerHTML = m.manadsstaplar(r.map(([manad, a, b]) => ({ manad, varden: [a, b], text: '' })), [{ namn: '3-pilssnitt', klass: 'stapel-a' }, { namn: 'First 9', klass: 'stapel-b' }]);
  document.querySelector('#app').prepend(d);
});
await page.locator('#exempelgraf').screenshot({ path: '/tmp/bdc-manadsgraf-exempel.png' });
await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(200);
await page.locator('#exempelgraf').screenshot({ path: '/tmp/bdc-manadsgraf-dator.png' });
if ((await page.locator('#exempelgraf svg').boundingBox()).width > 642) fel.push('månadsstaplar: för bred på dator');
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200);
await page.evaluate(() => document.getElementById('exempelgraf').remove());
if (axlar.some((a) => a < 0.5 || a > 0.7)) fel.push('månadsstaplar: variationen ska ta 50–70 % av y-axeln: ' + axlar.map((a) => Math.round(a * 100)).join(', '));
if ((stap.match(/<rect/g) ?? []).length !== 3 || !stap.includes('>2025<') || !stap.includes('>2026<') || !stap.includes('>dec<') || !stap.includes('2025-12 · B: 52,25')) fel.push('månadsstaplar: fel innehåll');
const formtest = await page.evaluate(async () => {
  const f = await import('./form.js?v=0.12.6');
  const idag = Date.parse('2026-11-23T12:00:00Z');
  const serie = (n, snitt, startdag) => Array.from({ length: n }, (_, i) => ({ datum: new Date(Date.parse(startdag) - i * 864e5).toISOString().slice(0, 10), starttid: null, poang: Math.round(snitt * 15 / 3), pilar: 15 }));
  const med = (nya, gamla) => [...serie(10, nya, '2026-11-20'), ...serie(30, gamla, '2026-10-01')];
  return {
    upp: f.formtrend(med(50, 46), idag).niva, svagtUpp: f.formtrend(med(48, 46.5), idag).niva, jamn: f.formtrend(med(46.5, 46), idag).niva,
    ned: f.formtrend(med(40, 46), idag).niva, fa: f.formtrend(serie(15, 45, '2026-11-20'), idag).saknas ?? '',
    vilar: f.formtrend(med(50, 46), Date.parse('2027-03-01T12:00:00Z')).saknas ?? '',
    viktat: f.formtrend([...serie(9, 40, '2026-11-20'), { datum: '2026-11-21', starttid: null, poang: 1000, pilar: 60 }, ...serie(30, 40, '2026-10-01')], idag).diff,
  };
});
if (formtest.upp !== 2 || formtest.svagtUpp !== 1 || formtest.jamn !== 0 || formtest.ned !== -2 || !formtest.fa.includes('för få') || !formtest.vilar.includes('60 dagar') || !(formtest.viktat > 2.5))
  fel.push('formpil: fel nivå ' + JSON.stringify(formtest));
if (!(await page.locator('.nyckeltal').innerText()).includes('Form')) fel.push('spelarsidan: nyckeltalet Form saknas');
if (!(await page.locator('.nyckeltal').innerText()).includes(coVantat)) fel.push('spelarsidan: Checkout-%* i nyckeltalen, väntat ' + coVantat);
if ((await page.locator('.graf h3', { hasText: 'Checkout-%' }).count()) !== 1) fel.push('spelarsidan: grafen för Checkout-% saknas');
if ((await page.locator('.graf', { hasText: 'Checkout-%' }).locator('.punkt').count()) < 2) fel.push('spelarsidan: grafen för Checkout-% har inga punkter');
if (!(await page.locator('.formrad').innerText()).match(/Form|Ingen formpil/)) fel.push('spelarsidan: formraden saknas');
const fore = await page.locator('.spelarflikar .vald').getAttribute('data-flik');
await page.click('.spelarflikar [data-flik="statistik"]'); await page.waitForTimeout(200);
await page.locator('#manadsgraf').screenshot({ path: '/tmp/bdc-manadsgraf.png' });
await page.click(`.spelarflikar [data-flik="${fore}"]`); await page.waitForTimeout(200);
await page.click('#matchlista [data-sort="snitt"]');
const msnitt = (await page.locator('#matchlista tbody tr td:nth-child(4)').allInnerTexts()).map((x) => Number(x.replace(',', '.')));
if (msnitt.some((v, i) => i && v > msnitt[i - 1])) fel.push('matchlistan sorteras inte på snitt: ' + msnitt);
await page.click('#matchlista [data-sort="snitt"]');
const msnitt2 = (await page.locator('#matchlista tbody tr td:nth-child(4)').allInnerTexts()).map((x) => Number(x.replace(',', '.')));
if (msnitt2.some((v, i) => i && v < msnitt2[i - 1])) fel.push('matchlistan vänder inte sorteringen');
await page.click('#matchlista [data-sort="datum"]');
await page.click('.spelarflikar [data-flik="tavlingar"]');
if (!(await page.locator('#turnlista table').isVisible())) fel.push('spelarsidan: fliken Tävlingar visar inte tabellen');
const dsOrdning = await page.evaluate(() => { const p = document.querySelector('[data-panel="tavlingar"]'); const h = [...p.querySelectorAll('h2')].map((x) => x.textContent); return h.join(','); });
if (dsOrdning !== 'Seriespel,Klubbens tävlingar') fel.push('spelarsidan: distriktsserien ska stå överst under Tävlingar: ' + dsOrdning);
if ((await page.locator('[data-panel="statistik"] h2:has-text("Seriespel")').count()) !== 0) fel.push('spelarsidan: distriktsserien ska inte ligga under Statistik');
if ((await page.locator('#turnlista [data-sort="snitt"]').count()) !== 1) fel.push('turneringstabellen saknar sortering');
await page.setInputFiles('#bildfil', { name: 'bild.png', mimeType: 'image/png', buffer: PNG }); await page.waitForTimeout(800);
if (!skrivningar.some((s) => s.startsWith('POST storage /storage/v1/object/portratt/47.jpg'))) fel.push('porträtt laddades inte upp: ' + skrivningar.slice(-3).join(' | '));
if (!skrivningar.some((s) => s.startsWith('POST satt_bild') && /"bild":"47\.jpg\?v=\d+"/.test(s))) fel.push('satt_bild anropades inte');
await page.waitForSelector('.spelform');
await page.click('.spelform [data-form="301"]'); await page.waitForTimeout(300);
if (!(await page.locator('.spelform [data-form="301"]').getAttribute('class')).includes('vald')) fel.push('spelform 301 väljs inte');
await page.click('.spelform [data-form="alla"]'); await page.waitForTimeout(300);
if (!(await page.locator('.spelarflikar [data-flik="tavlingar"]').getAttribute('class')).includes('vald')) fel.push('spelarsidan: fliken ska vara kvar efter byte av spelform');
await page.click('.spelarflikar [data-flik="statistik"]');
await page.click('[data-lage="match"]');
const rekord = await page.locator('.rekordkort').count(); if (rekord < 6) fel.push('rekord: ' + rekord);
await page.click('.rekordkort:has-text("Högsta utgång")');
await page.waitForSelector('.leg');
if ((await page.locator('.leg').count()) !== 3) fel.push('legs på matchsidan');
if ((await page.locator('.protokoll td.ut').count()) !== 6) fel.push('utgångar på matchsidan');
if ((await page.locator('.protokoll tr.start').count()) !== 3) fel.push('startpoäng på matchsidan');
if ((await page.locator('.protokoll tr.start td.kvar >> nth=0').innerText()) !== '501') fel.push('startpoäng 501');
if (!/^x\d$/.test(await page.locator('.protokoll td.ut-pilar >> nth=0').innerText())) fel.push('utgången ska visa xN pilar');
if ((await page.locator('.borjade').count()) !== 3) fel.push('* för den som började ska finnas i varje leg');
if (await page.locator('.matchstat tr:has-text("60+")').isVisible()) fel.push('60+ ska vara dold innan Detaljer');
await page.click('.detaljer-knapp');
if (!(await page.locator('.matchstat tr:has-text("60+")').isVisible())) fel.push('Detaljer fälls inte ut');
if (!(await page.locator('.matchstat tr:has-text("120+")').isVisible())) fel.push('120+ saknas under Detaljer');
if (!(await page.locator('.matchstat tr:has-text("Utgång-%")').innerText()).includes('3/9')) fel.push('matchsidan: Utgång-% ska visa 3/9');
await kontroll('3c-match');
await page.click('.detaljer-knapp');
await page.goto(B + '#/namn/Ada');
await page.waitForSelector('.nyckeltal');
await kontroll('4-namn');
await page.goto(B + '#/spelare');
await page.waitForSelector('table');
await kontroll('5-spelarlista');
// 5. Admin
await page.goto(B + '#/loggaut'); await page.waitForSelector('#login');
await page.fill('input[name=kod]', 'rattkod'); await page.check('input[name=admin]'); await page.click('button.btn');
await page.waitForSelector('.valkommen');
if (!(await page.locator('#adminlank').isVisible())) fel.push('admin ser inte adminlänken');
await page.goto(B + '#/admin'); await page.waitForSelector('#hamta');
await page.click('#hamta'); await page.waitForSelector('#hamtsvar:text("Klart")');
await kontroll('6-admin');
// 4b. Spelarlistan: sortering, nyheter
await page.goto(B + '#/spelare'); await page.waitForSelector('#spelarlista table');
const huvud = await page.locator('#spelarlista th').allInnerTexts();
if (!huvud.some((h) => h.includes('180')) || !huvud.some((h) => h.toLowerCase().includes('first 9'))) fel.push('spelarlistan saknar kolumner: ' + huvud);
await page.click('[data-sort="snitt"]');
const snitt = (await page.locator('#spelarlista tbody tr td:nth-child(5)').allInnerTexts()).map((x) => Number(x.replace(',', '.'))).filter((x) => !Number.isNaN(x));
if (snitt.some((v, i) => i && v > snitt[i - 1])) fel.push('sortering på snitt: ' + snitt);
await page.click('[data-sort="namn"]');
const namnLista = await page.locator('#spelarlista tbody tr td:first-child').allInnerTexts();
await page.waitForFunction(() => !document.querySelector('#spelarlista .formkol .muted'), null, { timeout: 10000 }).catch(() => fel.push('spelarlistan: formpilarna fylls aldrig i'));
if ((await page.locator('#spelarlista th', { hasText: 'Form' }).count()) !== 1) fel.push('spelarlistan: kolumnen Form saknas');
{ const kolNr = (await page.locator('#spelarlista th').allInnerTexts()).findIndex((h) => h.toLowerCase().includes('checkout')) + 1;
  if (!kolNr) fel.push('spelarlistan: kolumnen Checkout-%* saknas');
  else { const rad = page.locator('#spelarlista tbody tr', { has: page.locator('a[href="#/spelare/47"]') });
    const v = await rad.locator(`td:nth-child(${kolNr})`).innerText();
    if (v !== coVantat) fel.push(`spelarlistan: Checkout-%* för spelare 47 är ${v}, väntat ${coVantat}`); } }
if (!namnLista.some((n) => n.includes('Ada'))) fel.push('spelarlistan: spelare saknas när statistiken har fler än 1 000 rader');
if (namnLista.join() !== [...namnLista].sort((a, b) => a.localeCompare(b, 'sv')).join()) fel.push('sortering på namn');
if ((await page.locator('#spelarlista img.avatar').count()) < 1) fel.push('avatar saknas i spelarlistan');
await page.click('.spelform [data-form="501"]'); await page.waitForSelector('#spelarlista table');
const antal501 = await page.locator('#spelarlista tbody tr').count();
await page.click('.spelform [data-form="alla"]'); await page.waitForSelector('#spelarlista table');
if (antal501 > (await page.locator('#spelarlista tbody tr').count())) fel.push('spelform filtrerar inte spelarlistan');
await kontroll('5b-spelarlista');
await page.click('a.info'); await page.waitForSelector('.nyhet');
if ((await page.locator('.nyhet li').count()) < 1) fel.push('nyheter');
// 4c. Cuper
await page.click('a[data-route="cuper"]'); await page.waitForSelector('.cupkort');
await page.click('.cupkort'); await page.waitForSelector('.poangtabell');
const forstaCup = await page.locator('.poangtabell tbody tr >> nth=0 >> td >> nth=1').innerText();
if (forstaCup !== 'Ada') fel.push('cup: ledare ' + forstaCup);
if ((await page.locator('.poangtabell tr.kval').count()) !== 2) fel.push('cup: kvalificerade');
const rubriker = await page.locator('.poangtabell th').allInnerTexts();
if (!rubriker.some((r) => r.includes('KS')) || !rubriker.some((r) => r.includes('171'))) fel.push('cup: kolumner ' + rubriker);
await page.click('.poangtabell [data-sort="visas"]');
if ((await page.locator('.poangtabell tbody tr >> nth=0 >> td >> nth=1').innerText()) !== 'Ada') fel.push('cup: sortering på namn');
await kontroll('4c-cup');
// 4d. Distriktsserien
await page.click('a[data-route="serien"]'); await page.waitForSelector('.serietabell');
if ((await page.locator('.serietabell tr.vart').count()) !== 1) fel.push('serien: Bankeryd markeras inte i tabellen');
if ((await page.locator('[aria-label="Divisioner"] .chip').count()) !== 2) fel.push('serien: divisionsval');
if ((await page.locator('[aria-label="Serier"] .chip').count()) !== 2) fel.push('serien: ligaval saknas');
if ((await page.locator('[aria-label="Serier"] .chip.vald').innerText()) !== 'Testserie 26/27') fel.push('serien: fel liga förvald');
if ((await page.locator('#ds-spelare tbody tr').count()) !== 2) fel.push('serien: spelare');
if (!(await page.locator('#ds-spelare').innerText()).includes('6–8')) fel.push('serien: singlar vunna–spelade');
await page.click('#ds-spelare [data-sort="snitt"]');
if ((await page.locator('#ds-spelare tbody tr >> nth=0 >> td >> nth=0').innerText()) !== 'Ada') fel.push('serien: sortering på snitt');
if ((await page.locator('a.lagmatch').count()) !== 1 || (await page.locator('div.lagmatch').count()) !== 1) fel.push('serien: bara Bankeryds lagmatcher ska gå att öppna');
await kontroll('4d-serien');
// Två ligor hålls isär: Bonnaserien har en division och egen tabell
await page.click('[aria-label="Serier"] .chip >> text=Bonnaserien 2026/2027'); await page.waitForSelector('h2.liganamn:has-text("Bonnaserien")');
if (await page.locator('[aria-label="Divisioner"]').count()) fel.push('serien: liga med en division ska inte ha divisionsval');
const bonna = await page.locator('.serietabell tbody').innerText();
if (!bonna.includes('Tibro') || bonna.includes('Lag Ett')) fel.push('serien: ligornas tabeller blandas ihop');
await kontroll('4d-serien-bonna');
await page.click('[aria-label="Serier"] .chip >> text=Testserie 26/27'); await page.waitForSelector('a.lagmatch');
await page.click('a.lagmatch'); await page.waitForSelector('.delmatcher');
if ((await page.locator('.delmatcher tbody tr').count()) !== 2) fel.push('lagmatch: delmatcher');
if (!(await page.locator('.delmatcher').innerText()).includes('Ada & Okänd')) fel.push('lagmatch: dubbelns spelare');
await kontroll('4e-lagmatch');
await page.click('.delmatcher a[href="#/dsmatch/dm1"] >> nth=0'); await page.waitForSelector('.leg');
if ((await page.locator('.leg').count()) !== 3) fel.push('dsmatch: legs');
if (!(await page.locator('.jamfor').innerText()).includes(',')) fel.push('dsmatch: decimalkomma');
await kontroll('4f-dsmatch');
await page.goto(B + '#/spelare/47/tavlingar'); await page.waitForSelector('.spelarflikar');
await page.waitForSelector('a[href="#/serien/t_div2"]');
if (!(await page.locator('main').innerText()).includes('6–8')) fel.push('spelarsidan: distriktsserien saknas');
await page.goto(B + '#/serien/t_div3'); await page.waitForSelector('h1');
if (await page.locator('#ds-spelare').count()) fel.push('serien: division utan Bankeryd visar spelare');
// 5b. Admin: koppla namn, register, logg
await page.goto(B + '#/admin/namn/Ada'); await page.waitForSelector('#allman');
await page.selectOption('#allman', '90'); await page.click('#spara-allman');
await page.waitForSelector('.svar:text("Sparat.")');
if (!skrivningar.some((s) => s.startsWith('POST alias') && s.includes('"spelare_id":90') && s.includes('"tdid":null'))) fel.push('allmän koppling skrevs inte: ' + skrivningar.join(' | '));
await page.locator('tr[data-tdid="t_M2Vv_6390"] .valj-har').selectOption('91');
await page.click('tr[data-tdid="t_M2Vv_6390"] .spara-har'); await page.waitForTimeout(300);
if (!skrivningar.some((s) => s.includes('"tdid":"t_M2Vv_6390"') && s.includes('"spelare_id":91'))) fel.push('koppling per turnering skrevs inte');
await kontroll('6b-admin-namn');
await page.goto(B + '#/admin/spelare'); await page.waitForSelector('.register');
await page.fill('tr[data-id="47"] [name=efternamn]', 'Dagsson'); await page.fill('tr[data-id="47"] [name=medlemsnummer]', '1234');
await page.click('tr[data-id="47"] .spara'); await page.waitForTimeout(300);
if (!skrivningar.some((s) => s.startsWith('PATCH spelare?id=eq.47') && s.includes('Dagsson') && s.includes('1234'))) fel.push('register sparades inte');
page.once('dialog', (d) => d.accept());
await page.locator('tr[data-id="91"] .ihop').selectOption('90'); await page.click('tr[data-id="91"] .sla-ihop'); await page.waitForTimeout(300);
if (!skrivningar.some((s) => s.startsWith('POST sla_ihop_spelare') && s.includes('"fran":91') && s.includes('"till":90'))) fel.push('slå ihop anropades inte');
await kontroll('6c-register');
await page.goto(B + '#/admin/cuper/1'); await page.waitForSelector('#c-spara');
await page.fill('[data-regel="kortset_pilar"]', '20'); await page.click('#c-spara'); await page.waitForTimeout(300);
if (!skrivningar.some((s) => s.startsWith('PATCH tavling?id=eq.1') && s.includes('"kortset_pilar":20'))) fel.push('cup: regler sparades inte ' + skrivningar.slice(-3).join(' | ') + ' svar: ' + await page.locator('.svar').innerText());
await page.locator('tr[data-tdid="t_Hx2V_6884"] .roll').selectOption('utesluten'); await page.waitForTimeout(300);
if (!skrivningar.some((s) => s.startsWith('POST tavling_val') && s.includes('utesluten'))) fel.push('cup: uteslutning skrevs inte');
await page.selectOption('#lagg-till', 't_AkVq_9412'); await page.click('#lagg'); await page.waitForTimeout(300);
if (!skrivningar.some((s) => s.startsWith('POST tavling_val') && s.includes('t_AkVq_9412') && s.includes('final'))) fel.push('cup: final lades inte till');
await page.selectOption('#bull-spelare', '90'); await page.click('#bull-lagg'); await page.waitForTimeout(300);
if (!skrivningar.some((s) => s.startsWith('POST poang_manuell') && s.includes('"spelare_id":90'))) fel.push('cup: bull lades inte till');
await kontroll('6d-admin-cup');
await page.goto(B + '#/admin/gora'); await page.waitForSelector('.uppgift');
if ((await page.locator('.uppgift').count()) !== 2) fel.push('att göra: uppgifter');
if ((await page.locator('.kontroller li').count()) < 2) fel.push('att göra: automatiska kontroller');
await page.click('[data-ansvar="administratör"]'); await page.waitForTimeout(200);
if ((await page.locator('.uppgift').count()) !== 1) fel.push('att göra: filter på ansvar');
await page.locator('.uppgift .klar-ruta').first().check(); await page.waitForTimeout(300);
if (!skrivningar.some((s) => s.startsWith('PATCH uppgift?id=eq.2') && s.includes('klar'))) fel.push('att göra: bocka av');
await kontroll('6e-att-gora');
if (!(await page.locator('.kontroller').innerText()).includes('seriespelen')) fel.push('att göra: okopplade i seriespelen');
await page.goto(B + '#/admin/serien'); await page.waitForSelector('.ds-val');
await page.locator('tr[data-oid="o2"] .ds-val').selectOption('90'); await page.click('tr[data-oid="o2"] .ds-spara'); await page.waitForTimeout(300);
if (!skrivningar.some((s) => s.startsWith('POST ds_alias') && s.includes('"oid":"o2"') && s.includes('"spelare_id":90'))) fel.push('admin serien: koppling skrevs inte');
await kontroll('6f-admin-serien');
// Export
await page.goto(B + '#/admin/export'); await page.waitForSelector('#exportera');
const [csvFil] = await Promise.all([page.waitForEvent('download'), page.click('.csv[data-namn="spelare"]')]);
const csvText = fs.readFileSync(await csvFil.path(), 'utf8');
if (!csvText.startsWith('\uFEFFid;namn;') || !csvText.includes('47;Dag;')) fel.push('export: spelare.csv ' + csvText.slice(0, 80));
const [zipFil] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#exportera')]);
fs.copyFileSync(await zipFil.path(), '/tmp/bdc-export.zip');
await page.waitForSelector('#status:text("Klart")');
await kontroll('6g-export');
// Gamla länkar #/turnering/… leder till #/tavling/…
await page.goto(B + '#/turnering/t_nRTA_1280'); await page.waitForSelector('.tavlingsflikar');
if (!page.url().includes('#/tavling/t_nRTA_1280')) fel.push('gammal länk leder inte rätt: ' + page.url());
await page.goto(B + '#/admin/logg'); await page.waitForSelector('table');
await page.goto(B + '#/admin/namn'); await page.waitForSelector('table');
// 6. Skrivbord
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(B + '#/tavling/t_nRTA_1280/statistik'); await page.waitForSelector('#stat table');
await page.screenshot({ path: '/tmp/bdc-7-turnering-dator.png', fullPage: true });

// 7. Liveläge (v0.12.0): pågående tävling direkt från n01, allt på en HD-skärm utan att sidan rullar
await page.setViewportSize({ width: 1920, height: 1080 });
// Skärmen hålls tänd (v0.12.9): attrapp för navigator.wakeLock som räknar låsen
const vakenAttrapp = () => {
  window.__las = [];
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
    const l = { released: false, release: async () => { l.released = true; } }; window.__las.push(l); return l; } } });
};
const tanda = () => page.evaluate(() => window.__las.filter((l) => !l.released).length);
await page.addInitScript(vakenAttrapp); await page.evaluate(vakenAttrapp);
await page.goto(B + '#/live'); await page.waitForSelector('.lv-tavla');
await page.waitForFunction(() => window.__las.filter((l) => !l.released).length === 1, null, { timeout: 8000 }).catch(() => fel.push('live: skärmen hålls inte tänd'));
await page.evaluate(() => { window.__las[0].released = true; });   // som när webbläsaren släpper låset
await page.waitForFunction(() => window.__las.length === 2 && !window.__las[1].released, null, { timeout: 12000 }).catch(() => fel.push('live: skärmlåset tas inte om när det släppts'));
if (!page.url().endsWith('#/live')) fel.push('live: en pågående tävling ska öppnas direkt');
if (!(await page.locator('a[data-route="live"]').getAttribute('class')).includes('aktiv')) fel.push('live: fliken ska vara markerad');
if ((await page.locator('#lv-titel').textContent()) !== 'Torsdagscup omg 10') fel.push('live: rubrik ' + await page.locator('#lv-titel').innerText());
if ((await page.locator('.lv-tavla').count()) !== 2) fel.push('live: två pågående matcher ' + await page.locator('.lv-tavla').count());
if ((await page.locator('.lv-klar').count()) !== 22) fel.push('live: avslutade matcher ' + await page.locator('.lv-klar').count());
if ((await page.locator('.live .grupp').count()) !== 4) fel.push('live: grupperna saknas');
if ((await page.locator('.live .tr-kol').count()) < 3) fel.push('live: slutspelsträdet saknas');
if ((await page.locator('.lv-spelare.kastar').count()) !== 2) fel.push('live: en spelare per match ska vara markerad som den som kastar');
if ((await page.locator('.lv-tavla >> nth=0 >> .lv-runda').count()) !== 5) fel.push('live: rundorna i pågående leg ' + await page.locator('.lv-tavla >> nth=0 >> .lv-runda').count());
if (!(await page.locator('#lv-status').innerText()).includes('uppdaterad')) fel.push('live: status ' + await page.locator('#lv-status').innerText());
const rull = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, v: innerHeight, b: document.documentElement.scrollWidth, w: innerWidth,
  paneler: [...document.querySelectorAll('.lv-kropp')].map((k) => k.scrollHeight - k.clientHeight) }));
if (rull.h > rull.v || rull.b > rull.w) fel.push('live: sidan rullar på HD-skärm ' + JSON.stringify(rull));
if (rull.paneler.some((x) => x > 1)) fel.push('live: en panel rullar på HD-skärm ' + rull.paneler);
if (await page.locator('.topbar').isVisible()) fel.push('live: menyn ska vara dold på datorn (helskärmsläge)');
if (!(await page.locator('.lv-avsluta').isVisible())) fel.push('live: knappen för att lämna liveläget saknas');
const info = await page.locator('.lv-klar >> nth=0 >> .lv-klar-info b').innerText();
if (info !== 'Kvartsfinal') fel.push('live: fasen ska stå i vänsterkolumnen: ' + info);
const storlek = await page.locator('.lv-klar >> nth=0 >> a.resultat').evaluate((e) => parseFloat(getComputedStyle(e).fontSize) * (parseFloat(e.closest('.lv-inner').style.zoom) || 1));
if (storlek < 14) fel.push('live: siffrorna i avslutade matcher är för små: ' + storlek);
await kontroll('7-live-hd');
await page.click('#lv-fall');
if (await page.locator('.lv-klar >> nth=0').isVisible()) fel.push('live: avslutade fälls inte ihop');
const bredd = await page.locator('[data-panel="pagar"]').boundingBox();
await page.screenshot({ path: '/tmp/bdc-7a-live-hopfalld.png' });
await page.reload(); await page.waitForSelector('.lv-tavla');
if (await page.locator('.lv-klar >> nth=0').isVisible()) fel.push('live: hopfällningen minns inte');
if (bredd.width < 800) fel.push('live: panelerna breddas inte när avslutade är hopfällda ' + bredd.width);
await page.click('#lv-fall');
if (!(await page.locator('.lv-klar >> nth=0').isVisible())) fel.push('live: avslutade fälls inte ut');
// Uppdatering: en ny runda i en pågående match, sedan blir matchen klar
const [m1] = L.pagaende; const lm = L.matcher[m1]; const cur = lm.legData.at(-1);
const s0 = cur.playerData[0].length <= cur.playerData[1].length ? 0 : 1;
const kvar0 = cur.playerData[s0].at(-1).left;
cur.playerData[s0].push({ score: 60, left: kvar0 - 60 }); lm.liveTid = Date.now();   // bara match/live ändras mitt i ett leg (som hos n01)
const anropFore = n01anrop.length;
await page.waitForFunction(([mid, v]) => document.querySelector(`.lv-tavla[data-mid="${mid}"]`)?.innerText.includes(String(v)), [m1, kvar0 - 60], { timeout: 12000 })
  .catch(() => fel.push('live: ny runda syns inte inom 12 s'));
const getAnrop = n01anrop.slice(anropFore).filter((a) => a.startsWith('match/get'));
if (getAnrop.length) fel.push('live: match/get ska inte hämtas mitt i ett leg ' + getAnrop.join(', '));
if (!n01anrop.slice(anropFore).some((a) => a.startsWith('match/live'))) fel.push('live: match/live används inte');
await page.click(`.lv-tavla[data-mid="${m1}"]`); await page.waitForSelector('#lv-modal:not([hidden]) .leg');
if ((await page.locator('#lv-modal .leg').count()) !== 2) fel.push('live: protokollet ska visa två legs');
if (!(await page.locator('#lv-modal .leg >> nth=0').innerText()).includes(String(kvar0 - 60))) fel.push('live: senaste leget ska stå först');
await kontroll('7b-live-match');
await page.keyboard.press('Escape');
if (await page.locator('#lv-modal').isVisible()) fel.push('live: Esc stänger inte rutan');
// Ordningen: senast startade pågående match överst
const starter = await page.locator('.lv-tavla').evaluateAll((t) => t.map((x) => x.dataset.mid));
const vantat = [...L.pagaende].sort((a, b) => L.matcher[b].startTime - L.matcher[a].startTime);
if (starter.join() !== vantat.join()) fel.push('live: senast startade match ska stå överst');
// Klar match: ligger kvar 5 minuter längst ned bland de pågående, markerad Klar, sedan till Avslutade
const lm2 = L.matcher[L.pagaende.find((x) => x !== m1)];
lm.endMatch = 1; lm.updateTime = Date.now();
await page.waitForSelector(`.lv-tavla.klar[data-mid="${m1}"]`, { timeout: 12000 }).catch(() => fel.push('live: klar match markeras inte Klar'));
const ordning2 = await page.locator('.lv-tavla').evaluateAll((t) => t.map((x) => x.dataset.mid));
if (ordning2.at(-1) !== m1 || ordning2.length !== 2) fel.push('live: nyss klar match ska stå sist bland de pågående ' + ordning2);
if ((await page.locator('.lv-klar').count()) !== 22) fel.push('live: nyss klar match ska inte stå bland avslutade än');
if (!(await page.locator(`.lv-tavla[data-mid="${m1}"] .lv-spelare.vann`).count())) fel.push('live: vinnaren markeras inte');
if (await page.locator(`.lv-tavla[data-mid="${m1}"] .lv-pil`).count()) fel.push('live: ingen kastar i en klar match');
if ((await page.locator('#lv-antal-pagar').innerText()) !== '(1)') fel.push('live: antalet pågående ska inte räkna den klara');
await page.screenshot({ path: '/tmp/bdc-7d-live-nyss-klar.png' });
lm.updateTime = Date.now() - 6 * 60_000;   // 6 minuter sedan
await page.waitForFunction(() => document.querySelectorAll('.lv-tavla').length === 1, null, { timeout: 12000 }).catch(() => fel.push('live: klar match flyttas inte efter 5 minuter'));
if ((await page.locator('.lv-klar').count()) !== 23) fel.push('live: klar match ska stå bland avslutade');
if (!lm2) fel.push('live: testdata');
await page.click('.lv-klar a.resultat >> nth=0'); await page.waitForSelector('#lv-modal:not([hidden]) .leg');
if (!page.url().endsWith('#/live')) fel.push('live: resultatlänken ska öppna rutan, inte lämna sidan');
await page.click('.lv-stang');
// Pausar i bakgrunden och slutar hämta när man lämnar sidan
await page.click('.lv-avsluta'); await page.waitForSelector('.valkommen');
if (!(await page.locator('.topbar').isVisible())) fel.push('live: menyn kommer inte tillbaka efter ✕');
if (await tanda()) fel.push('live: skärmen hålls tänd efter att man lämnat sidan');
const efter = n01anrop.length; await page.waitForTimeout(6500);
if (n01anrop.length !== efter) fel.push('live: hämtar vidare efter att man lämnat sidan');
if (await page.evaluate(() => document.body.classList.contains('live'))) fel.push('live: klassen live ligger kvar');
// v0.12.7: efter liveläget ska matchlänkarna på andra sidor fungera (lyssnaren på app låg kvar och slukade klicken)
await page.evaluate(() => { location.hash = '#/spelare/47/matcher'; }); await page.waitForSelector('#matchlista a.resultat');
await page.click('#matchlista a.resultat >> nth=0');
await page.waitForSelector('.matchhuvud', { timeout: 5000 }).catch(() => fel.push('efter liveläget: resultatet på spelarsidan öppnar inte matchen ' + page.url()));
// Telefon: allt under varandra, sidan får rulla
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(B + '#/live/' + L.tdid); await page.waitForSelector('.lv-tavla');
const mobilBred = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
if (mobilBred) fel.push('live: för bred på telefon ' + await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 6).map((e) => e.className || e.tagName).join(' | ')));
await kontroll('7c-live-mobil');
// Utan inloggning (v0.12.0): rutan på inloggningssidan leder till liveläget, namnen länkar inte
await page.goto(B + '#/loggaut'); await page.waitForSelector('#login');
await page.waitForSelector('.login-live .lv-ruta', { timeout: 8000 }).catch(() => fel.push('live: rutan saknas på inloggningssidan'));
await kontroll('7e-login-live');
await page.click('.login-live .lv-ruta'); await page.waitForSelector('.lv-tavla');
if (await page.locator('#login').count()) fel.push('live: kräver inloggning');
if (await page.locator('.live a[href^="#/spelare/"], .live a[href^="#/namn/"]').count()) fel.push('live: namnen ska inte länka utan inloggning');
if (!(await page.locator('.lv-namnlos').count())) fel.push('live: namnen saknas utan inloggning');
if (await page.locator('.topbar').isVisible()) fel.push('live: menyn ska inte synas utan inloggning');
if (!(await page.locator('.lv-avsluta').isVisible())) fel.push('live: ✕ saknas på telefon utan inloggning');
await page.click('.lv-klar a.resultat >> nth=0'); await page.waitForSelector('#lv-modal:not([hidden]) .leg');
if (await page.locator('#lv-modal a[href^="#/spelare/"], #lv-modal a[href^="#/namn/"]').count()) fel.push('live: protokollet länkar namn utan inloggning');
await page.click('.lv-stang');
await kontroll('7f-live-publik');
await page.goto(B + '#/tavlingar'); await page.waitForSelector('#login');
if (await page.evaluate(() => document.body.classList.contains('live'))) fel.push('live: klassen live ligger kvar på inloggningssidan');
await page.fill('input[name=kod]', 'rattkod'); await page.click('button.btn'); await page.waitForSelector('.tavlingsrad');
await page.goto(B + '#/'); await page.waitForSelector('.valkommen');
await page.waitForSelector('#startlive .lv-ruta', { timeout: 8000 }).catch(() => fel.push('live: rutan saknas på startsidan'));
// Avslutad livesändning (v0.12.3): prispall i vänsterspalten, och vänsterspalten går att fälla ihop
await page.setViewportSize({ width: 1920, height: 1080 });
await page.goto(B + '#/live/' + L.tdid); await page.waitForSelector('.lv-tavla');
await page.click('[data-fall="pagar"]');
if (await page.locator('.lv-tavla >> nth=0').isVisible()) fel.push('live: vänsterspalten fälls inte ihop');
const mitten = (await page.locator('[data-panel="resultat"]').boundingBox()).width;
if (mitten < 1000) fel.push('live: mittspalten breddas inte när vänsterspalten är hopfälld ' + mitten);
await page.click('[data-fall="pagar"]');
// Mittspalten (v0.12.5): slutspel och gruppspel fälls ihop var för sig
const hojd = async (del) => (await page.locator(`[data-del="${del}"] .lv-kropp`).boundingBox())?.height ?? 0;
const bredd2 = async () => (await page.locator('[data-panel="resultat"]').boundingBox()).width;
const fore2 = { trad: await hojd('trad'), grupper: await hojd('grupper'), bredd: await bredd2() };
if (!(fore2.trad > 200 && fore2.grupper > 150)) fel.push('live: slutspel och gruppspel ska båda synas ' + JSON.stringify(fore2));
await page.click('[data-fall="grupper"]');
if (await page.locator('[data-del="grupper"] .grupp >> nth=0').isVisible()) fel.push('live: gruppspelet fälls inte ihop');
if ((await hojd('trad')) < fore2.trad + fore2.grupper - 60) fel.push('live: slutspelet tar inte hela höjden ' + await hojd('trad'));
await page.click('[data-fall="grupper"]'); await page.click('[data-fall="trad"]');
if (await page.locator('.live .tr-kol >> nth=0').isVisible()) fel.push('live: slutspelet fälls inte ihop');
const kolumner = await page.locator('.live .grupper').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
if (kolumner !== 1) fel.push('live: grupperna ska stå i en kolumn när slutspelet är hopfällt: ' + kolumner);
if ((await bredd2()) > fore2.bredd - 50) fel.push('live: mittspalten smalnar inte när bara grupperna visas');
await kontroll('7h-live-bara-grupper');
await page.click('[data-fall="grupper"]');
if ((await bredd2()) > 60) fel.push('live: mittspalten ska bli en smal list när båda är hopfällda ' + await bredd2());
await page.reload(); await page.waitForSelector('.lv-tavla');
if (!(await page.evaluate(() => document.querySelector('div.live').classList.contains('trad-dolda') && document.querySelector('div.live').classList.contains('grupper-dolda')))) fel.push('live: mittspaltens val minns inte ' + await page.evaluate(() => document.querySelector('div.live').className));
if (await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)) fel.push('live: sidan rullar med mittspalten hopfälld');
await kontroll('7i-live-mitt-hopfalld');
await page.click('[data-fall="trad"]'); await page.click('[data-fall="grupper"]');
const tab = L.turnering.t_table; L.turnering.t_table = L.t_table_klar; L.turnering.status = 40;
Object.values(L.matcher).forEach((m) => { m.endMatch = 1; m.updateTime = Date.now() - 3_600_000; });
await page.goto(B + '#/'); await page.waitForSelector('.valkommen');
await page.goto(B + '#/live/' + L.tdid); await page.waitForSelector('.lv-prispall', { timeout: 12000 }).catch(() => fel.push('live: prispallen saknas'));
await page.waitForTimeout(500);
if (await tanda()) fel.push('live: skärmen ska inte hållas tänd när tävlingen är slut');
const pall = { etta: await page.locator('.lv-plats.forsta .lv-pall-namn').allInnerTexts(), tvaa: await page.locator('.lv-plats.andra .lv-pall-namn').allInnerTexts(),
  trea: await page.locator('.lv-plats.tredje .lv-pall-namn').allInnerTexts() };
const namnFor = (tp) => L.turnering.entry_list.find((e) => e.tpid === tp)?.name;
const t2 = L.t_table_klar; const vantadPall = { etta: [namnFor(t2.at(-1)[0])], tvaa: [namnFor(t2.at(-2).find((x) => x !== t2.at(-1)[0]))],
  trea: t2.at(-3).filter((x) => x && !t2.at(-2).includes(x)).map(namnFor) };
if (JSON.stringify(pall) !== JSON.stringify(vantadPall)) fel.push('live: prispallen ' + JSON.stringify(pall) + ' ≠ ' + JSON.stringify(vantadPall));
if ((await page.locator('#lv-rubrik-pagar').textContent()) !== 'Prispall') fel.push('live: rubriken ska vara Prispall');
if (await page.locator('.lv-prispall a').count()) fel.push('live: namnen på pallen ska inte vara länkar');
const fargEtta = await page.locator('.lv-plats.forsta .lv-pall-namn').evaluate((e) => getComputedStyle(e).color);
if (fargEtta !== 'rgb(232, 194, 90)') fel.push('live: ettans namn ska vara guld: ' + fargEtta);
const rull2 = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight);
if (rull2) fel.push('live: sidan rullar med prispallen');
await kontroll('7g-live-prispall');
L.turnering.t_table = tab;
// Ingen pågående: listan med senast avslutade
L.turnering.status = 40; Object.values(L.matcher).forEach((m) => { m.endMatch = 1; });
await page.goto(B + '#/'); await page.waitForSelector('.valkommen');
await page.goto(B + '#/live'); await page.waitForSelector('h1:text("Live")');
await page.goto(B + '#/'); await page.waitForSelector('.valkommen'); await page.waitForTimeout(1500);
if (await page.locator('#startlive .lv-ruta').count()) fel.push('live: rutan ska inte synas när inget pågår');

await browser.close(); server.close();
const riktiga = fel.filter((f) => !f.includes('400 (Bad Request)'));
console.log(riktiga.length ? 'FEL:\n' + riktiga.join('\n') : '0 fel');
