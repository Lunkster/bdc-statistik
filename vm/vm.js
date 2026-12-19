// Dart-VM 2026/27 – schema och resultat. All data ligger i data.json.
// Tider i data.json är svensk tid (CET, UTC+01:00).
{
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tidpunkt = (d, t) => new Date(`${d}T${t}:00+01:00`);
  const VECKODAG = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
  const dagText = (d) => `${VECKODAG[tidpunkt(d, '12:00').getDay()]} ${d}`;
  const passNamn = (t) => (t < '17:00' ? 'Eftermiddag' : 'Kväll');
  const snitt = (v) => v.toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const idag = (() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; })();

  let D, filter = 'alla';
  const spelad = (m) => m[1] != null;
  const ärSkräll = (m) => spelad(m) && ((m[1] < m[2] && D.seed[m[0]]) || (m[2] < m[1] && D.seed[m[3]]));
  const namn = (p) => esc(p) + (D.seed[p] ? `<span class="seed">(${D.seed[p]})</span>` : '');

  function match(m) {
    const [a, x, y, b, sa, sb] = m, klar = spelad(m);
    return `<div class="m">
      <div class="${klar && x < y ? 'forl' : ''}"><b>${namn(a)}</b>${sa ? `<small>${snitt(sa)} snitt</small>` : ''}</div>
      <div class="res">${klar ? `${x}–${y}` : 'v'}${ärSkräll(m) ? '<span class="skrall">skräll</span>' : ''}</div>
      <div class="h ${klar && y < x ? 'forl' : ''}"><b>${namn(b)}</b>${sb ? `<small>${snitt(sb)} snitt</small>` : ''}</div>
    </div>`;
  }

  function hero() {
    const nu = new Date();
    const nasta = D.pass.find((p) => tidpunkt(p.datum, p.tid) > nu && p.matcher.some((m) => !spelad(m)));
    const senaste = [...D.pass].reverse().find((p) => p.matcher.some(spelad));
    if (nasta) {
      $('nastaTitel').textContent = `${dagText(nasta.datum)} · ${nasta.tid}`;
      $('nastaLista').innerHTML = nasta.matcher.map(match).join('');
      const tick = () => {
        const ms = tidpunkt(nasta.datum, nasta.tid) - new Date();
        if (ms <= 0) { $('nedrakning').textContent = 'Pågår nu'; return; }
        const h = Math.floor(ms / 36e5), min = Math.floor((ms % 36e5) / 6e4);
        $('nedrakning').textContent = h > 23 ? `om ${Math.floor(h / 24)} d ${h % 24} h` : `om ${h} h ${min} min`;
      };
      tick(); setInterval(tick, 30000);
    } else {
      $('nastaTitel').textContent = 'Meddelas av PDC';
      $('nastaLista').innerHTML = '<p class="muted">Matcherna i nästa pass är inte lottade än.</p>';
    }
    if (senaste) {
      $('senasteTitel').textContent = `${dagText(senaste.datum)} · ${passNamn(senaste.tid).toLowerCase()}`;
      $('senasteLista').innerHTML = senaste.matcher.map(match).join('');
    }
  }


  // ---------- Runda för runda (byggs ur lottningens ordning) ----------
  const RUNDOR = [['Sista 128', 5], ['Sista 64', 5], ['Sista 32', 7], ['Sista 16', 7], ['Kvartsfinal', 9], ['Semifinal', 11], ['Final', 13]];
  const pk = (a, b) => [a, b].map((n) => n.toLowerCase()).sort().join('|');
  const efternamn = (n) => n.split(' ').slice(1).join(' ') || n;
  const DAGKORT = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
  const kortDag = (d) => `${DAGKORT[tidpunkt(d, '12:00').getDay()]} ${d}`;

  function bygg() {
    const index = new Map();
    for (const p of D.pass) for (const m of p.matcher) index.set(pk(m[0], m[3]), [m, p]);
    const nod = (a, b, ledA, ledB) => {
      const n = { a, b, ledA, ledB, x: null, y: null, p: null };
      const hit = a && b && index.get(pk(a, b));
      if (hit) {
        const [m, p] = hit, rak = m[0].toLowerCase() === a.toLowerCase();
        n.p = p; n.x = rak ? m[1] : m[2]; n.y = rak ? m[2] : m[1];
        n.sa = rak ? m[4] : m[5]; n.sb = rak ? m[5] : m[4];
      }
      if (n.x != null) n.vinnare = n.x > n.y ? a : b;
      return n;
    };
    const lager = [D.lottning.map(([a, b]) => nod(a, b))];
    while (lager.at(-1).length > 1) {
      const f = lager.at(-1), ny = [];
      for (let j = 0; j < f.length; j += 2) {
        const led = (k) => (k.a && k.b ? `${efternamn(k.a)} / ${efternamn(k.b)}` : 'Ej avgjord');
        ny.push(nod(f[j].vinnare ?? null, f[j + 1].vinnare ?? null, led(f[j]), led(f[j + 1])));
      }
      lager.push(ny);
    }
    return lager;
  }

  function rad(namnet, led, poang, snittet, vann, forlorade) {
    if (!namnet) return `<div class="rad ok"><span class="led">${esc(led)}</span><b></b></div>`;
    return `<div class="rad ${vann ? 'vann' : ''} ${forlorade ? 'forl' : ''}"><span>${namn(namnet)}${snittet ? `<small>${snitt(snittet)}</small>` : ''}</span><b>${poang ?? ''}</b></div>`;
  }
  function kortet(n) {
    const klar = n.vinnare != null;
    const info = klar ? (n.p ? `Klar · ${kortDag(n.p.datum)}` : 'Klar')
      : n.p ? `${kortDag(n.p.datum)} · ${n.p.tid}` : n.a && n.b ? 'Tid ej satt' : '';
    const skr = klar && ((n.vinnare === n.b && D.seed[n.a] && (!D.seed[n.b] || D.seed[n.b] > D.seed[n.a])) ||
      (n.vinnare === n.a && D.seed[n.b] && (!D.seed[n.a] || D.seed[n.a] > D.seed[n.b])));
    const idagKlass = n.p && n.p.datum === idag && !klar ? 'nu' : '';
    return `<div class="mk ${idagKlass}">
      ${rad(n.a, n.ledA, n.x, n.sa, klar && n.vinnare === n.a, klar && n.vinnare !== n.a)}
      ${rad(n.b, n.ledB, n.y, n.sb, klar && n.vinnare === n.b, klar && n.vinnare !== n.b)}
      <div class="info">${info}${skr ? '<span class="skrall">skräll</span>' : ''}</div>
    </div>`;
  }

  let aktiv = 0;
  function rundor() {
    const lager = bygg();
    const klara = lager.map((l) => l.filter((n) => n.vinnare != null).length);
    const start = Math.max(0, lager.findIndex((l, i) => klara[i] < l.length));
    $('flikar').innerHTML = RUNDOR.map(([t], i) => `<button type="button" role="tab" id="flik${i}" aria-controls="panel${i}" data-i="${i}">${t}<span>${klara[i]}/${lager[i].length}</span></button>`).join('');
    $('karusell').innerHTML = lager.map((l, i) => {
      const grupp = i < 4 ? l.length / 4 : 0;
      let html = '';
      l.forEach((n, j) => {
        if (grupp && j % grupp === 0) html += `${j ? '</div>' : ''}<h3 class="fjardedel">Fjärdedel ${j / grupp + 1}</h3><div class="mgrid">`;
        if (!grupp && j === 0) html += '<div class="mgrid">';
        html += kortet(n);
      });
      return `<div class="panel" id="panel${i}" role="tabpanel" aria-labelledby="flik${i}"><div class="inner">
        <p class="muted liten">${RUNDOR[i][0]} · bäst av ${RUNDOR[i][1]} set · ${klara[i]} av ${l.length} klara</p>${html}</div></div></div>`;
    }).join('');
    const k = $('karusell');
    const panels = [...k.children];
    const satt = (i, flytta) => {
      aktiv = i;
      document.querySelectorAll('#flikar button').forEach((b, j) => b.setAttribute('aria-selected', j === i));
      $(`flik${i}`).scrollIntoView({ block: 'nearest', inline: 'center' });
      k.style.height = panels[i].offsetHeight + 'px';
      if (flytta) k.scrollTo({ left: i * k.clientWidth, behavior: flytta === 'mjukt' ? 'smooth' : 'auto' });
    };
    $('flikar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) satt(+b.dataset.i, 'mjukt'); });
    $('flikar').addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
      const i = Math.min(panels.length - 1, Math.max(0, aktiv + d)); satt(i, 'mjukt'); $(`flik${i}`).focus();
    });
    let t;
    k.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => { const i = Math.round(k.scrollLeft / k.clientWidth); if (i !== aktiv) satt(i); }, 80); }, { passive: true });
    addEventListener('resize', () => satt(aktiv, 'direkt'));
    satt(start, 'direkt');
  }

  const FILTER = [['alla', 'Alla'], ['spelade', 'Resultat'], ['kvar', 'Kvar'], ['skrall', 'Skrällar']];
  function chips() {
    $('chips').innerHTML = FILTER.map(([k, t]) => `<button type="button" class="chip ${k === filter ? 'vald' : ''}" data-k="${k}" aria-pressed="${k === filter}">${t}</button>`).join('');
  }
  function behåll(m) {
    const s = $('sok').value.trim().toLowerCase();
    if (s && !`${m[0]} ${m[3]}`.toLowerCase().includes(s)) return false;
    if (filter === 'spelade') return spelad(m);
    if (filter === 'kvar') return !spelad(m);
    if (filter === 'skrall') return !!ärSkräll(m);
    return true;
  }
  function dagar() {
    const perDag = {};
    for (const p of D.pass) {
      const ms = p.matcher.filter(behåll);
      if (ms.length) (perDag[p.datum] ??= []).push([p, ms]);
    }
    const k = Object.keys(perDag);
    $('dagar').innerHTML = k.length ? k.map((d) => `<section class="dag ${d === idag ? 'idag' : ''}">
      <h2>${dagText(d)}<span>${esc(perDag[d][0][0].rond)}</span></h2>
      <div class="pass">${perDag[d].map(([p, ms]) => `<div class="kort"><h3>${passNamn(p.tid)}<em>${p.tid}</em></h3>${ms.map(match).join('')}</div>`).join('')}</div>
    </section>`).join('') : '<p class="tom">Inga matcher matchar sökningen.</p>';
  }

  $('chips').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    filter = b.dataset.k; chips(); dagar();
  });
  $('sok').addEventListener('input', dagar);

  fetch(`data.json?t=${Date.now()}`).then((r) => r.json()).then((data) => {
    D = data;
    hero(); chips(); dagar();
    $('steg').innerHTML = D.framat.map(([a, b, c]) => `<div><b>${esc(a)}</b><span>${esc(b)}<br>${esc(c)}</span></div>`).join('');
    rundor();
    $('fot').textContent = `Uppdaterad ${D.uppdaterad} · Källor: ${D.kallor} · (siffra) = seedning, snitt = 3-pilssnitt · Bankeryd Dart Club`;
  }).catch(() => { $('nastaTitel').textContent = 'Kunde inte läsa data.json'; });
}
