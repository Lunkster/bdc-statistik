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
      $('nastaTitel').textContent = 'Nästa runda';
      $('nastaLista').innerHTML = D.rond2_klara.map(([a, b]) => match([a, null, null, b])).join('');
    }
    if (senaste) {
      $('senasteTitel').textContent = `${dagText(senaste.datum)} · ${passNamn(senaste.tid).toLowerCase()}`;
      $('senasteLista').innerHTML = senaste.matcher.map(match).join('');
    }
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
    $('rond2').innerHTML = D.rond2_klara.map(([a, b]) => match([a, null, null, b])).join('');
    $('fot').textContent = `Uppdaterad ${D.uppdaterad} · Källor: ${D.kallor} · (siffra) = seedning, snitt = 3-pilssnitt · Bankeryd Dart Club`;
  }).catch(() => { $('nastaTitel').textContent = 'Kunde inte läsa data.json'; });
}
