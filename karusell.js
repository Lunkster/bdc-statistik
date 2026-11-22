// Karusell (v0.9.1, önskemål Henrik 2026-11-01): pågående cupers topplistor, seriespelens tabeller
// där Bankeryd spelar och klubbrekorden. Byter bild automatiskt; svep eller tryck på prickarna.
// Visas överst på startsidan och i helskärm på #/karusell (t.ex. på en skärm i klubblokalen).
import { api, esc, fmt, spelarlank, serieNamn } from './lib.js?v=0.11.10';
import { hamtaRekord, rekordKort } from './rekord.js?v=0.11.10';

let timer = null;
const idag = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());

async function bilder() {
  const d = idag();
  const [cuper, bkLag, ligor] = await Promise.all([
    api('tavling?typ=eq.klubbcup&aktiv=eq.true&select=id,namn,fran,till,kvalgrans&order=fran.desc'),
    api('ds_lag?bankeryd=eq.true&select=tdid,namn').catch(() => []),
    api('tavling?typ=eq.distriktsserie&select=id,namn&order=fran.desc.nullslast').catch(() => []),
  ]);
  const pagaende = cuper.filter((c) => (!c.fran || c.fran <= d) && (!c.till || c.till >= d));
  const tdids = [...new Set(bkLag.map((l) => l.tdid))];
  const [poang, tabell, R] = await Promise.all([
    pagaende.length ? api(`v_cup_poang?tavling_id=in.(${pagaende.map((c) => c.id).join(',')})&select=tavling_id,spelare_id,n01_namn,visas,summa,deltagande,vunna_matcher&order=summa.desc`) : [],
    tdids.length ? api(`v_ds_tabell?tdid=in.(${tdids.map((t) => `"${t}"`).join(',')})&select=*&order=placering`) : [],
    hamtaRekord(3),
  ]);
  const ut = [];
  for (const c of pagaende) {
    const rader = poang.filter((p) => p.tavling_id === c.id).slice(0, 8);
    ut.push(`<div class="bild"><h2><a href="#/cup/${c.id}">${esc(c.namn)}</a></h2>
      ${rader.length ? `<table class="tabell kartabell"><thead><tr><th>#</th><th class="namnkol">Spelare</th><th title="Deltaganden" class="ej-mobil">Delt</th><th title="Vunna matcher">Vunna</th><th>Poäng</th></tr></thead>
      <tbody>${rader.map((p, i) => `<tr class="${c.kvalgrans && p.summa >= c.kvalgrans ? 'kval' : ''}"><td>${i + 1}</td><td class="namnkol">${spelarlank(p.visas, p.spelare_id)}</td>
        <td class="ej-mobil">${p.deltagande}</td><td>${p.vunna_matcher}</td><td><b>${p.summa}</b></td></tr>`).join('')}</tbody></table>
      ${c.kvalgrans ? `<p class="muted liten">Mint = kvalificerad till finalspelet (minst ${c.kvalgrans} poäng)</p>` : ''}` : '<p class="muted">Inga omgångar än.</p>'}</div>`);
  }
  for (const t of tdids) {
    const rader = tabell.filter((r) => r.tdid === t);
    if (!rader.length) continue;
    const liga = ligor.find((l) => l.id === rader[0].tavling_id);
    ut.push(`<div class="bild"><h2><a href="#/serien/${encodeURIComponent(t)}">${esc(serieNamn(liga?.namn ?? 'Seriespel', rader[0].division))}</a></h2>
      <table class="tabell kartabell"><thead><tr><th>#</th><th class="namnkol">Lag</th><th title="Spelade">S</th><th title="Vunna">V</th><th title="Oavgjorda" class="ej-mobil">O</th><th title="Förlorade">F</th><th title="Vunna minus förlorade delmatcher" class="ej-mobil">+/−</th><th>P</th></tr></thead>
      <tbody>${rader.map((r) => `<tr class="${r.bankeryd ? 'vart' : ''}"><td>${r.placering}</td><td class="namnkol" title="${esc(r.lag)}">${esc(r.lag)}</td><td>${r.spelade}</td><td>${r.vunna}</td><td class="ej-mobil">${r.oavgjorda}</td><td>${r.forlorade}</td>
        <td class="ej-mobil">${r.diff > 0 ? '+' : ''}${r.diff}</td><td><b>${r.poang}</b></td></tr>`).join('')}</tbody></table></div>`);
  }
  const kort = rekordKort(R);
  ut.push(`<div class="bild"><h2><a href="#/rekord">Klubbrekord 501</a></h2>
    <table class="tabell kartabell"><thead><tr><th class="grenkol">Gren</th><th class="namnkol">Namn</th><th>Rekord</th></tr></thead>
    <tbody>${kort.filter(([, , rader]) => rader.length).map(([titel, , rader, varde]) =>
      `<tr><td class="grenkol">${titel}</td><td class="namnkol">${spelarlank(rader[0].namn, rader[0].spelare_id)}</td><td>${varde(rader[0])}</td></tr>`).join('')}</tbody></table></div>`);
  return ut;
}

export async function visaKarusell(el, { intervall = 8000, helskarm = false } = {}) {
  const ut = await bilder();
  if (!ut.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="karusell${helskarm ? ' helskarm' : ''}" aria-roledescription="karusell">
      <div class="spar">${ut.join('')}</div>
      <div class="prickar">${ut.map((_, i) => `<button type="button" class="prick" data-i="${i}" aria-label="Bild ${i + 1}"></button>`).join('')}
        ${helskarm ? '<a href="#/" class="liten">Stäng</a>' : '<a href="#/karusell" class="liten" title="Visa i helskärm, t.ex. på en skärm i klubblokalen">⛶ Helskärm</a>'}</div>
    </div>`;
  const spar = el.querySelector('.spar'), prickar = [...el.querySelectorAll('.prick')];
  let nu = 0, paus = false, stoppad = false, igenTimer = null;
  const visa = (i, mjukt = true) => { nu = (i + ut.length) % ut.length; spar.scrollTo({ left: nu * spar.clientWidth, behavior: mjukt ? 'smooth' : 'auto' }); markera(); };
  const markera = () => prickar.forEach((p, i) => p.classList.toggle('vald', i === nu));
  spar.addEventListener('scroll', () => { const i = Math.round(spar.scrollLeft / Math.max(1, spar.clientWidth)); if (i !== nu) { nu = i; markera(); } }, { passive: true });
  // Bläddrar man själv (svep, prickarna, mushjul) stannar karusellen, så att man hinner läsa (önskemål Henrik 2026-11-22).
  // Startsidan: stannar tills sidan laddas om. Helskärm (skärmen i klubblokalen): rullar igen efter en minut.
  const stanna = () => {
    stoppad = true;
    if (helskarm) { clearTimeout(igenTimer); igenTimer = setTimeout(() => { stoppad = false; }, 60000); }
  };
  spar.addEventListener('touchstart', stanna, { passive: true });
  spar.addEventListener('pointerdown', stanna);
  spar.addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) stanna(); }, { passive: true });
  el.querySelector('.prickar').addEventListener('click', (e) => { const b = e.target.closest('.prick'); if (b) { stanna(); visa(Number(b.dataset.i)); } });
  // Paus bara när en mus pekar på karusellen på startsidan – i helskärm täcker den hela skärmen
  if (!helskarm) {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') paus = true; });
    el.addEventListener('pointerleave', () => { paus = false; });
  }
  markera();
  // Fönstret ändrar storlek (t.ex. helskärm på tv:n): ställ in samma bild igen
  new ResizeObserver(() => spar.scrollTo({ left: nu * spar.clientWidth })).observe(spar);
  clearInterval(timer);
  timer = setInterval(() => {
    if (!document.body.contains(el) || !el.querySelector('.spar')) { clearInterval(timer); return; }
    if (!paus && !stoppad && !document.hidden) visa(nu + 1);
  }, intervall);
}

export async function visaKarusellSida(app) {
  document.body.classList.add('tv');
  app.innerHTML = '<div id="karusell"></div>';
  await visaKarusell(app.querySelector('#karusell'), { intervall: 15000, helskarm: true });
}
