// Liveläge (v0.12.0, önskemål Henrik 2026-11-26): pågående tävlingar direkt från n01:s öppna API, med
// varje 3-pil i pågående matcher, avslutade matcher, gruppspel och slutspelsträd på samma sida.
// Samma filter som importen: "Bankeryd" i titeln. På en vanlig dator (minst 1 200 px bred) ska allt
// rymmas på skärmen utan att sidan rullar – panelerna förminskas vid behov. På telefon rullar man.
//
// Hämtning (snålt mot n01): matchlistan var 5:e sekund (ett lätt anrop med updateTime per match),
// pågående leg med match/live (litet svar när inget ändrats), de sparade legen med match/get när ett leg blivit klart, tävlingen (grupper, träd) när en match blir klar eller en
// gång i minuten. Pausar när fliken inte syns; vid fel glesas hämtningen ut till som mest 1 minut.
import { apiAlla, esc, fmt, spelarlank, datumTid } from './lib.js?v=0.12.9';
import { grupper, slutspel, matchrad, fasFor } from './tavling.js?v=0.12.9';
import { rakna, statistikHtml, legsHtml, protokollSida, koppla } from './protokoll.js?v=0.12.9';

const N01 = 'https://api.n01darts.com/api/v1';
export const INTERVALL = 5000;
const MAX_INTERVALL = 60_000;
const TURNERING_INTERVALL = 60_000;
const DATOR = '(min-width: 1200px)';
const MATCHFALT = 'mid,tmid,startTime,endMatch,updateTime,statsData';
export const KVAR_KLAR = 5 * 60_000;   // en avslutad match ligger kvar bland de pågående i 5 minuter (önskemål Henrik 2026-11-26)
// Klar alldeles nyss? updateTime (ms) är när matchen senast ändrades i n01, för en klar match alltså när den avgjordes
const nyssKlar = (m, nu = Date.now()) => m.endMatch === 1 && nu - Number(m.updateTime ?? 0) < KVAR_KLAR;

async function n01(vag) {
  const r = await fetch(`${N01}/${vag}`);
  if (!r.ok) throw new Error(`n01 svarar ${r.status}`);
  const j = await r.json();
  if (j.result !== 0) throw new Error(`n01: ${j.error ?? j.result}`);
  return j;
}
async function n01lista(vag) {
  const ut = [];
  for (let skip = 0; ; skip += 100) {
    const j = await n01(`${vag}&count=100&skip=${skip}`);
    ut.push(...(j.list ?? []));
    if (!j.list || j.list.length < 100) return ut;
  }
}

// "Bankeryd Dart Club Torsdagscup omg 6 29/10" -> "Torsdagscup omg 6" (som importens tolkaTitel)
export function kortTitel(titel) {
  let t = String(titel ?? '').replace(/bankeryd\s*dart\s*club\s*:?/i, '').replace(/bankeryd/i, '');
  const m = t.match(/\b(?:omg|v)\.?\s*(\d{1,2})\b/i);
  if (m) t = t.replace(m[0], '');
  t = t.replace(/\b\d{1,2}\/\d{1,2}\b/g, '').replace(/[-–:]\s*\d{2}\b/g, '').replace(/\s+/g, ' ').trim();
  const serie = t ? t.charAt(0).toUpperCase() + t.slice(1) : String(titel ?? '');
  return m ? `${serie} omg ${Number(m[1])}` : serie;
}

// Klubbens tävlingar i n01, nyast först. Pågående = inte avslutad (status 40; 30 = pågår, bekräftat 2026-11-26)
// och skapad eller daterad från i förrgår till i morgon. Arrangören sätter inte alltid datum (t_date = 0, t.ex. Torsdagscup
// omg 10), därför sorteras på createTime och tiden tas från t_date om det finns, annars createTime.
export const tavlingTid = (t) => (t.t_date > 0 ? t.t_date : t.createTime ?? 0);
async function klubbensTavlingar() {
  const j = await n01('tournament/list?keyword=Bankeryd&fields=tdid,title,status,t_date,createTime,updateTime&sort=createTime&order=desc&count=30');
  const nu = Date.now() / 1000;
  const alla = (j.list ?? []).filter((t) => /bankeryd/i.test(t.title));
  return {
    pagaende: alla.filter((t) => t.status !== 40 && tavlingTid(t) > nu - 2 * 86400 && tavlingTid(t) < nu + 86400),
    senaste: alla.filter((t) => t.status === 40).slice(0, 3),
  };
}

// tmid = "<tdid>_<typ>_<rond eller grupp>_<tpid A>_<tpid B>"; typen kan innehålla understreck (s2_3)
export function tolkaTmid(tmid, tdid) {
  const delar = String(tmid ?? '').slice(tdid.length + 1).split('_');
  if (delar.length < 4) return { ttype: 'm', rond: 0 };
  delar.pop(); delar.pop();
  const rond = Number(delar.pop());
  return { ttype: delar.join('_') || 'm', rond: Number.isFinite(rond) ? rond : 0 };
}

// n01:s legData -> samma form som tabellerna leg och kast (som importen gör), för protokoll.js
export function protokollUrN01(m) {
  const legs = (m.legData ?? []).map((l, nr) => ({ nr, forst: l.first ?? null, vinnare: l.endFlag ? (l.winner ?? null) : null, mfd: l.middleForDiddle === 1 }));
  const kast = [];
  (m.legData ?? []).forEach((l, nr) => (l.playerData ?? []).slice(0, 2).forEach((rader, sida) => {
    let foreg = m.startScore ?? null;
    (rader ?? []).forEach((r, i) => {
      if (typeof r?.score !== 'number') return;
      if (i === 0) { foreg = r.left; return; }
      const utgang = r.score < 0;
      kast.push({ leg_nr: nr, sida, runda: i, poang: utgang ? foreg : r.score, kvar: r.left, pilar: utgang ? -r.score : 3, utgang });
      foreg = r.left;
    });
  }));
  return { legs, kast };
}

// n01 sparar matchen (match/get, match/list) först när ett leg är klart; det pågående leget finns bara i match/live
// (v0.12.2, upptäckt under Torsdagscup omg 10). medLive lägger in det i matchen i samma form som legData,
// så att resten av sidan (tavlorna, protokollet) inte behöver veta varifrån rundorna kom.
export function medLive(arkiv, lv) {
  if (!lv) return arkiv;
  const d = structuredClone(arkiv ?? { mid: lv.mid, legData: [], statsData: [] });
  const l = lv.leg;
  if (l && Number.isInteger(lv.current_leg)) {
    const rader = [0, 1].map((p) => [{ score: 0, left: l.start?.[p] ?? lv.format?.start_score ?? null },
      ...(l.throws ?? []).filter((t) => t.p === p).map((t) => ({ score: t.finish ? -(t.darts ?? 3) : t.score, left: t.left }))]);
    const leg = { first: l.first ?? 0, endFlag: l.end ? 1 : 0, winner: l.winner ?? null, middleForDiddle: l.middle_for_diddle ? 1 : 0, playerData: rader };
    d.legData = [...(d.legData ?? []).slice(0, lv.current_leg), leg];
  }
  d.limitLeg ??= lv.format?.limit_leg;
  d.startScore ??= lv.format?.start_score;
  return d;
}

// Pågående leg för en match: rundorna per sida, kvar, och vem som kastar
export function lage(d) {
  const legs = d?.legData ?? [];
  const cur = legs.at(-1);
  const sidor = [0, 1].map((s) => {
    const rader = (cur?.playerData?.[s] ?? []).filter((r) => typeof r?.score === 'number');
    let foreg = rader[0]?.left ?? d?.startScore ?? null;
    const besok = rader.slice(1).map((r) => {
      const ut = r.score < 0; const p = ut ? foreg : r.score; foreg = r.left;
      return { poang: p, ut, pilar: ut ? -r.score : 3 };
    });
    return { start: rader[0]?.left ?? d?.startScore ?? null, kvar: rader.at(-1)?.left ?? d?.startScore ?? null, besok };
  });
  let kastar = null;
  if (cur && !cur.endFlag) {
    const [a, b] = sidor.map((s) => s.besok.length);
    kastar = a === b ? (cur.first ?? 0) : a < b ? 0 : 1;
  }
  return { legNr: legs.length || 1, legKlart: !!cur?.endFlag, sidor, kastar };
}

// Prispall ur slutspelsträdet (t_table: sista raden = segraren, raden före = finalisterna, raden före den = semifinalisterna).
// Trean delas av de två som förlorade semifinalerna (n01 spelar ingen bronsmatch i klubbens tävlingar).
export function prispall(t, alla, lista) {
  const tab = t?.t_table;
  if (!Array.isArray(tab) || tab.length < 2) return '';
  const etta = tab.at(-1)?.[0];
  if (!etta) return '';
  const final = (tab.at(-2) ?? []).filter(Boolean);
  const tvaa = final.find((x) => x !== etta);
  const trea = tab.length >= 3 ? (tab.at(-3) ?? []).filter((x) => x && !final.includes(x)) : [];
  const namn = Object.fromEntries((t.entry_list ?? []).map((e) => [e.tpid, (e.name ?? '').trim() || e.tpid]));
  // Snitt i hela tävlingen: summa poäng / summa pilar över spelarens matcher
  const sum = {};
  for (const m of lista) for (const x of (m.statsData ?? []).slice(0, 2)) {
    if (!x?.tpid) continue;
    const a = (sum[x.tpid] ??= { p: 0, d: 0 }); a.p += x.allScore ?? 0; a.d += x.allDarts ?? 0;
  }
  const snitt = (tp) => (sum[tp]?.d ? fmt((3 * sum[tp].p) / sum[tp].d, 1) : '');
  const finalen = alla.find((r) => r.ttype === 't' && r.rond === tab.length - 2 && [r.tpid_a, r.tpid_b].includes(etta) && [r.tpid_a, r.tpid_b].includes(tvaa));
  const res = finalen ? (finalen.tpid_a === etta ? `${finalen.legs_a}–${finalen.legs_b}` : `${finalen.legs_b}–${finalen.legs_a}`) : '';
  // Namnen är vanlig text (inte länkar) så att de får pallens färg (önskemål Henrik 2026-11-26)
  const person = (tp, stor = false) => `<div class="lv-pall-namn${stor ? ' stor' : ''}">${esc(namn[tp] ?? tp)}</div>
    ${snitt(tp) ? `<div class="lv-pall-snitt muted">snitt ${snitt(tp)}</div>` : ''}`;
  const plats = (nr, tps, klass) => `<div class="lv-plats ${klass}">
      <div class="lv-pall-personer">${tps.map((tp) => person(tp, nr === 1)).join('')}</div>
      <div class="lv-block"><span class="lv-medalj" aria-hidden="true">${['', '🥇', '🥈', '🥉'][nr]}</span><b>${nr}</b></div></div>`;
  return `<div class="lv-prispall">
    <div class="lv-segrare"><span class="lv-pokal" aria-hidden="true">🏆</span>
      <div><div class="lv-segrare-namn">${esc(namn[etta] ?? etta)}</div>
      <div class="muted">${tvaa ? `vann finalen${res ? ` <b>${res}</b>` : ''} mot ${esc(namn[tvaa] ?? tvaa)}` : 'segrare'}</div></div></div>
    <div class="lv-pall" role="list" aria-label="Prispall">
      ${tvaa ? plats(2, [tvaa], 'andra') : '<div></div>'}
      ${plats(1, [etta], 'forsta')}
      ${trea.length ? plats(3, trea, 'tredje') : '<div></div>'}
    </div></div>`;
}

let korning = 0;   // varje visning får ett nummer; gamla hämtslingor slutar när numret byts
let passaLyssnare = null;
let klickAvbryt = null;   // lyssnarna på app (klick, tangenter) tas bort när liveläget ritas om

// Utan inloggning (v0.12.0, önskemål Henrik 2026-11-26): allt syns, men namnen länkar inte till spelarsidorna
// (de kräver inloggning) och kopplingen n01-namn → spelare hämtas inte. Datan är ändå publik hos n01.
const avlanka = (el) => el.querySelectorAll('a[href^="#/spelare/"], a[href^="#/namn/"]').forEach((a) => {
  const s = document.createElement('span'); s.className = 'lv-namnlos'; s.textContent = a.textContent; a.replaceWith(s);
});

// Ruta på startsidan och inloggningssidan när en klubbtävling pågår
export async function liveRuta() {
  const { pagaende } = await klubbensTavlingar();
  if (!pagaende.length) return '';
  return `<div class="liveruta">${pagaende.map((t) => `<a class="kort lv-ruta" href="#/live/${encodeURIComponent(t.tdid)}">
    <span class="lv-prick"></span><span><b>Live nu</b> · ${esc(kortTitel(t.title))}</span><span class="lv-ruta-pil">Följ →</span></a>`).join('')}</div>`;
}

export async function visaLive(app, tdidArg, { publik = false } = {}) {
  const min = ++korning;
  const aktuell = () => min === korning && location.hash.startsWith('#/live');
  const lista = await klubbensTavlingar();
  if (!aktuell()) return;
  const tdid = tdidArg || (lista.pagaende.length === 1 ? lista.pagaende[0].tdid : null);
  if (!tdid) return visaVal(app, lista);

  document.body.classList.add('live');
  app.setAttribute('aria-live', 'off');   // uppdateras var 5:e sekund – ska inte läsas upp hela tiden
  const alias = publik ? [] : await apiAlla('alias?tdid=is.null&select=id,n01_namn,spelare_id&order=id').catch(() => []);
  const perNamn = new Map(alias.map((a) => [a.n01_namn.trim().toLowerCase(), a.spelare_id]));
  const sid = (namn) => perNamn.get(String(namn ?? '').trim().toLowerCase()) ?? null;

  const S = { t: null, tTid: 0, lista: new Map(), arkiv: new Map(), live: new Map(), andrade: new Set(), detalj: new Map(), intervall: INTERVALL, fel: '', senast: null, oppen: null, andra: lista.pagaende };

  app.innerHTML = `
    <div class="live">
      <div class="lv-huvud">
        <h1 id="lv-titel">Live</h1>
        <span class="lv-status" id="lv-status"><span class="lv-prick"></span> Hämtar …</span>
        <span class="lv-lankar" id="lv-lankar"></span>
        <span class="lv-knappar">
          <button type="button" class="lv-knapp" id="lv-helskarm" title="Helskärm (F11)" aria-label="Helskärm">⛶</button>
          <a class="lv-knapp lv-avsluta" href="#/" title="${publik ? 'Till inloggningen' : 'Lämna liveläget'}" aria-label="Lämna liveläget">✕</a>
        </span>
      </div>
      <div class="lv-grid">
        <section class="lv-panel" data-panel="pagar"><h2><button type="button" class="lv-fall" data-fall="pagar" aria-expanded="true" title="Dölj eller visa spalten">
          <span class="lv-fall-text"><span id="lv-rubrik-pagar">Pågående matcher</span> <span class="muted" id="lv-antal-pagar"></span></span><span class="lv-fall-pil" aria-hidden="true">‹</span></button></h2>
          <div class="lv-kropp"><div class="lv-inner" id="lv-pagar"></div></div></section>
        <section class="lv-panel" data-panel="resultat">
          <div class="lv-del" data-del="trad"><h2><button type="button" class="lv-fall" data-fall="trad" aria-expanded="true" title="Dölj eller visa slutspelet">
            <span class="lv-fall-text">Slutspel</span><span class="lv-fall-pil" aria-hidden="true">‹</span></button></h2>
            <div class="lv-kropp"><div class="lv-inner" id="lv-trad"></div></div></div>
          <div class="lv-del" data-del="grupper"><h2><button type="button" class="lv-fall" data-fall="grupper" aria-expanded="true" title="Dölj eller visa gruppspelet">
            <span class="lv-fall-text">Gruppspel</span><span class="lv-fall-pil" aria-hidden="true">‹</span></button></h2>
            <div class="lv-kropp"><div class="lv-inner" id="lv-grupper"></div></div></div></section>
        <section class="lv-panel" data-panel="klara"><h2><button type="button" class="lv-fall" id="lv-fall" data-fall="klara" aria-expanded="true" title="Dölj eller visa de avslutade matcherna">
          <span class="lv-fall-text">Avslutade <span class="muted" id="lv-antal-klara"></span></span><span class="lv-fall-pil" aria-hidden="true">›</span></button></h2>
          <div class="lv-kropp"><div class="lv-inner" id="lv-klara"></div></div></section>
      </div>
    </div>
    <div class="lv-modal" id="lv-modal" hidden><div class="lv-modal-ruta kort" role="dialog" aria-modal="true" aria-label="Matchen">
      <button type="button" class="lv-stang" aria-label="Stäng">✕</button><div id="lv-modal-innehall"></div></div></div>`;

  const $ = (id) => app.querySelector(`#${id}`);

  // Avslutade matcher går att fälla ihop (v0.12.0, önskemål Henrik 2026-11-26); valet minns
  // Vänsterspalten (pågående / prispall) och Avslutade går att fälla ihop var för sig (önskemål Henrik 2026-11-26); valet minns
  // Mittspalten har två delar, slutspelet och gruppspelet, som fälls ihop var för sig (önskemål 2026-11-29)
  const SPALTER = ['pagar', 'trad', 'grupper', 'klara'];
  const fallIhop = (namn, dolda) => {
    app.querySelector('.live').classList.toggle(`${namn}-dolda`, dolda);
    app.querySelector(`.lv-fall[data-fall="${namn}"]`).setAttribute('aria-expanded', String(!dolda));
    try { localStorage.setItem(`bdc-live-${namn}`, dolda ? '1' : '0'); } catch { /* ok */ }
    passa();
  };
  app.querySelectorAll('.lv-fall').forEach((k) => k.addEventListener('click', () =>
    fallIhop(k.dataset.fall, !app.querySelector('.live').classList.contains(`${k.dataset.fall}-dolda`))));
  // Helskärm: webbläsaren kräver ett klick, så menyn döljs direkt (som på TV:n) och knappen ger riktig helskärm
  const hk = $('lv-helskarm');
  if (!document.fullscreenEnabled) hk.hidden = true;
  hk.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}));

  // ---------- rader i samma form som vyn v_match, så att tavling.js kan rita grupper och träd ----------
  const rader = () => [...S.lista.values()].map((m) => {
    const [a, b] = m.statsData ?? [];
    const lv = m.endMatch !== 1 ? S.live.get(m.mid) : null;   // pågående: legs och snitt ur match/live (färskare än listan)
    const snitt = (x, i) => (lv?.stats?.[i]?.darts ? lv.stats[i].avg : x?.allDarts ? (3 * x.allScore) / x.allDarts : null);
    return {
      mid: m.mid, ...tolkaTmid(m.tmid, tdid), t_no: null, klar: m.endMatch === 1, uppdaterad: m.updateTime,
      starttid: m.startTime ? new Date(m.startTime * 1000).toISOString() : null,
      tpid_a: a?.tpid ?? null, namn_a: (a?.name ?? '').trim() || '?', spelare_a: sid(a?.name), legs_a: lv?.legs?.[0] ?? a?.winLegs ?? 0, snitt_a: snitt(a, 0),
      tpid_b: b?.tpid ?? null, namn_b: (b?.name ?? '').trim() || null, spelare_b: sid(b?.name), legs_b: lv?.legs?.[1] ?? b?.winLegs ?? 0, snitt_b: snitt(b, 1),
    };
  });

  const tavla = (r, alla) => {
    const d = S.detalj.get(r.mid);
    const l = lage(d);
    if (r.klar) l.kastar = null;
    const fas = fasFor(r, alla, S.t);
    const spelare = [['a', 0], ['b', 1]].map(([x, s]) => {
      const sd = l.sidor[s];
      const chips = sd.besok.slice(-9).map((b) => `<span class="lv-runda${b.ut ? ' ut' : b.poang === 180 ? ' max' : b.poang >= 100 ? ' hog' : ''}"${b.ut ? ` title="Utgång med ${b.pilar} pilar"` : ''}>${b.poang}</span>`).join('');
      const vann = r.klar && r[`legs_${x}`] > r[`legs_${x === 'a' ? 'b' : 'a'}`];
      return `<div class="lv-spelare${l.kastar === s ? ' kastar' : ''}${vann ? ' vann' : ''}">
        <span class="lv-namn">${l.kastar === s ? '<span class="lv-pil" title="Kastar">▶</span>' : ''}${r[`namn_${x}`] ? spelarlank(r[`namn_${x}`], r[`spelare_${x}`]) : '–'}
          <small class="muted">${fmt(r[`snitt_${x}`], 1)}</small></span>
        <span class="lv-rundor">${sd.besok.length > 9 ? '<span class="muted">…</span>' : ''}${chips}</span>
        <b class="lv-legs" title="Vunna legs">${r[`legs_${x}`]}</b>
        <b class="lv-kvar" title="Kvar">${sd.kvar ?? ''}</b>
      </div>`;
    }).join('');
    return `<div class="kort lv-tavla${r.klar ? ' klar' : ''}" data-mid="${esc(r.mid)}" tabindex="0" title="Visa hela matchen">
      <div class="lv-fas"><span>${esc(fas)}${r.klar ? ' <span class="etikett lv-klar-etikett">Klar</span>' : ''}</span><span class="muted">${d ? `Leg ${l.legNr}${d.limitLeg ? ` · först till ${d.limitLeg}` : ''}` : ''}</span></div>
      ${spelare}</div>`;
  };

  const rita = () => {
    const t = S.t;
    if (t) {
      $('lv-titel').textContent = kortTitel(t.title);
      document.title = `Live · ${kortTitel(t.title)}`;
      const andra = S.andra.filter((x) => x.tdid !== tdid);
      $('lv-lankar').innerHTML = `${andra.map((x) => `<a class="chip" href="#/live/${encodeURIComponent(x.tdid)}">${esc(kortTitel(x.title))}</a>`).join('')}
        ${t.status === 40 && !publik ? `<a class="chip" href="#/tavling/${encodeURIComponent(tdid)}">Statistiksidan →</a>` : ''}
        <a href="https://n01darts.com/n01/tournament/comp.php?id=${encodeURIComponent(tdid)}" target="_blank" rel="noopener">n01 ↗</a>`;
    }
    const alla = rader();
    // Ordning (önskemål Henrik 2026-11-26): pågående med senast startade överst, därunder de nyss avslutade
    // (senast avgjorda först), som ligger kvar i 5 minuter innan de flyttar till Avslutade
    const nu = Date.now();
    const kvarIdag = (r) => r.klar && nyssKlar(S.lista.get(r.mid), nu);
    const igang = alla.filter((r) => !r.klar).sort((a, b) => (b.starttid ?? '').localeCompare(a.starttid ?? ''));
    const nyss = alla.filter(kvarIdag).sort((a, b) => (b.uppdaterad ?? 0) - (a.uppdaterad ?? 0));
    const pagar = [...igang, ...nyss];
    const klara = alla.filter((r) => r.klar && !kvarIdag(r)).sort((a, b) => (b.uppdaterad ?? 0) - (a.uppdaterad ?? 0));
    S.visadeNyss = nyss.map((r) => r.mid).join();
    // Avslutad livesändning: prispall i vänsterspalten i stället för tavlorna (önskemål Henrik 2026-11-26)
    const pall = !pagar.length && t?.status === 40 ? prispall(t, alla, [...S.lista.values()]) : '';
    app.querySelector('.live').classList.toggle('slut', !!pall);
    $('lv-rubrik-pagar').textContent = pall ? 'Prispall' : 'Pågående matcher';
    $('lv-antal-pagar').textContent = igang.length ? `(${igang.length})` : '';
    $('lv-antal-klara').textContent = klara.length ? `(${klara.length})` : '';
    $('lv-pagar').innerHTML = pagar.length ? `<div class="lv-tavlor">${pagar.map((r) => tavla(r, alla)).join('')}</div>`
      : pall || `<p class="muted">${t?.status === 40 ? 'Tävlingen är avslutad.' : 'Ingen match pågår just nu.'}</p>`;
    $('lv-klara').innerHTML = klara.length ? klara.map((r) => `<div class="lv-klar">
        <div class="lv-klar-info"><b>${esc(fasFor(r, alla, t))}</b><small class="muted">${esc(datumTid(r.starttid).slice(11))}</small></div>${matchrad(r)}</div>`).join('')
      : '<p class="muted">Inga avslutade matcher än.</p>';
    if (t) {
      const perTpid = Object.fromEntries((t.entry_list ?? []).map((e) => [e.tpid, { namn: (e.name ?? '').trim() || e.tpid, spelare_id: sid(e.name) }]));
      const sp = slutspel(alla, t, perTpid), gr = grupper(t, perTpid, alla);
      $('lv-trad').innerHTML = sp || '<p class="muted">Inget slutspel lottat än.</p>';
      $('lv-grupper').innerHTML = gr || '<p class="muted">Inget gruppspel.</p>';
      app.querySelector('.live').classList.toggle('utan-grupper', !gr);
    }
    if (publik) avlanka(app);
    if (S.oppen) ritaModal(false);
    passa();
  };

  const status = () => {
    const el = $('lv-status'); if (!el) return;
    const klar = S.t?.status === 40;
    el.className = `lv-status${S.fel ? ' fel' : klar ? ' klar' : ''}`;
    const tid = S.senast ? datumTid(S.senast.toISOString()).slice(11) + `:${String(S.senast.getSeconds()).padStart(2, '0')}` : '';
    el.innerHTML = `<span class="lv-prick"></span> ${S.fel ? `${esc(S.fel)} – försöker igen om ${Math.round(S.intervall / 1000)} s` : klar ? 'Avslutad' : 'Live'}${tid ? ` · uppdaterad ${tid}` : ''}`;
  };

  // ---------- förminska panelerna så att allt ryms på en datorskärm ----------
  function passa() {
    const dator = matchMedia(DATOR).matches;
    app.querySelectorAll('.lv-kropp').forEach((kropp) => {
      const inner = kropp.querySelector('.lv-inner');
      inner.style.zoom = '';
      if (!dator) return;
      const for_ = () => kropp.scrollHeight > kropp.clientHeight + 1 || kropp.scrollWidth > kropp.clientWidth + 1
        || [...inner.querySelectorAll('.trad-rulla')].some((x) => x.scrollWidth > x.clientWidth + 1);
      for (let z = 1; for_() && z > 0.5; ) { z = Math.round((z - 0.05) * 100) / 100; inner.style.zoom = z; }
    });
  }
  for (const namn of SPALTER) {
    let dold = false;
    try { dold = localStorage.getItem(`bdc-live-${namn}`) === '1'; } catch { /* ok */ }
    app.querySelector('.live').classList.toggle(`${namn}-dolda`, dold);
    app.querySelector(`.lv-fall[data-fall="${namn}"]`).setAttribute('aria-expanded', String(!dold));
  }
  if (passaLyssnare) removeEventListener('resize', passaLyssnare);
  passaLyssnare = () => { if (aktuell()) passa(); };
  addEventListener('resize', passaLyssnare);

  // ---------- hela matchen i en ruta ----------
  async function ritaModal(hamta = true) {
    const mid = S.oppen; if (!mid) return;
    const modal = $('lv-modal'); modal.hidden = false;
    let d = S.detalj.get(mid);
    if (!d && hamta) {
      $('lv-modal-innehall').innerHTML = '<p class="muted">Hämtar matchen …</p>';
      try { d = (await n01(`match/get?mid=${encodeURIComponent(mid)}`)).match; S.arkiv.set(mid, d); S.detalj.set(mid, d); } catch (e) { $('lv-modal-innehall').innerHTML = `<p class="fel">${esc(e.message)}</p>`; return; }
      if (S.oppen !== mid) return;
    }
    if (!d) return;
    const r = rader().find((x) => x.mid === mid) ?? {};
    const { legs, kast } = protokollUrN01(d);
    const [a, b] = d.statsData ?? [];
    const namn = (x) => (x?.name ?? '').trim();
    const oppnaDetaljer = modal.querySelector('.matchstat.oppen') != null;
    $('lv-modal-innehall').innerHTML = `
      <p class="muted">${esc(fasFor(r, rader(), S.t))}${d.endMatch === 1 ? '' : ' · <span class="etikett lv-etikett">live</span>'}</p>
      <div class="kort matchhuvud">
        <span class="${r.legs_a > r.legs_b ? 'vinst' : ''}">${spelarlank(namn(a), sid(a?.name))}</span>
        <b class="resultat stor">${a?.winLegs ?? 0}–${b?.winLegs ?? 0}</b>
        <span class="${r.legs_b > r.legs_a ? 'vinst' : ''}">${b ? spelarlank(namn(b), sid(b?.name)) : '–'}</span>
      </div>
      ${protokollSida(statistikHtml(namn(a), namn(b), rakna(kast, legs, 0, a?.winLegs), rakna(kast, legs, 1, b?.winLegs)),
        legsHtml([...legs].reverse(), kast, (s) => namn(s === 0 ? a : b)), ' Senaste leget står först.')}`;
    if (oppnaDetaljer) $('lv-modal-innehall').querySelector('.matchstat')?.classList.add('oppen');
    koppla($('lv-modal-innehall'));
    if (publik) avlanka($('lv-modal-innehall'));
  }
  const stang = () => { S.oppen = null; $('lv-modal').hidden = true; };
  // app är samma element på alla sidor: utan signal och aktuell() låg lyssnaren kvar efter liveläget
  // och slukade klicken på matchlänkar överallt i appen (rättat i v0.12.8)
  klickAvbryt?.abort();
  const ctl = (klickAvbryt = new AbortController()), signal = ctl.signal;
  app.addEventListener('click', (e) => {
    if (!aktuell()) return ctl.abort();
    if (e.target.closest('.lv-stang') || e.target.id === 'lv-modal') return stang();
    const lank = e.target.closest('a[href^="#/match/"]');
    const kort = e.target.closest('.lv-tavla');
    if (lank) { e.preventDefault(); S.oppen = decodeURIComponent(lank.getAttribute('href').slice(8)); return ritaModal(); }
    if (kort && !e.target.closest('a')) { S.oppen = kort.dataset.mid; ritaModal(); }
  }, { signal });
  app.addEventListener('keydown', (e) => {
    if (!aktuell()) return ctl.abort();
    if (e.key === 'Escape' && S.oppen) stang();
    if (e.key === 'Enter' && e.target.classList?.contains('lv-tavla')) { S.oppen = e.target.dataset.mid; ritaModal(); }
  }, { signal });

  // ---------- håll skärmen tänd (v0.12.9, önskemål Henrik 2026-12-27) ----------
  // Screen Wake Lock: skärmsläckaren går inte igång så länge en pågående tävling visas. Webbläsaren släpper låset
  // när fliken döljs, så hämtslingan begär ett nytt vid varje varv om det saknas. Saknas stöd, eller säger
  // webbläsaren nej (t.ex. energisparläge), fungerar sidan som förut.
  let vakenlas = null;
  const slappSkarmen = () => { vakenlas?.release().catch(() => {}); vakenlas = null; };
  async function hallTand() {
    if (!navigator.wakeLock || document.hidden || (vakenlas && !vakenlas.released)) return;
    try { vakenlas = await navigator.wakeLock.request('screen'); } catch { return; }
    if (!aktuell()) slappSkarmen();   // hann lämna sidan under tiden
  }
  addEventListener('hashchange', slappSkarmen, { once: true });

  // ---------- hämtslingan ----------
  async function tick() {
    const ny = await n01lista(`match/list?tdid=${encodeURIComponent(tdid)}&fields=${MATCHFALT}`);
    let andrad = !S.senast, nyKlar = false;
    const forut = S.lista;
    for (const m of ny) {
      const f = forut.get(m.mid);
      if (!f || f.updateTime !== m.updateTime) andrad = true;
      if (m.endMatch === 1 && f && f.endMatch !== 1) nyKlar = true;
    }
    if (ny.length !== forut.size) { andrad = true; nyKlar = true; }
    S.lista = new Map(ny.map((m) => [m.mid, m]));
    // Sparade legs (match/get) för pågående matcher när ett leg blivit klart, och för den som visas i rutan
    const behov = ny.filter((m) => (m.endMatch !== 1 || nyssKlar(m) || m.mid === S.oppen || (forut.get(m.mid) && forut.get(m.mid).endMatch !== 1))
      && S.arkiv.get(m.mid)?.updateTime !== m.updateTime);
    const parallellt = async (lista, f) => { for (let i = 0; i < lista.length; i += 6) await Promise.all(lista.slice(i, i + 6).map(f)); };
    await parallellt(behov, async (m) => {
      const d = (await n01(`match/get?mid=${encodeURIComponent(m.mid)}`)).match;
      if (d) { S.arkiv.set(m.mid, d); S.andrade.add(m.mid); }
    });
    // Pågående leg: match/live med since = förra svarets updateTime ger bara {changed: 0} när inget hänt
    await parallellt(ny.filter((m) => m.endMatch !== 1), async (m) => {
      const f = S.live.get(m.mid);
      const j = await n01(`match/live?mid=${encodeURIComponent(m.mid)}${f?.updateTime ? `&since=${f.updateTime}` : ''}`);
      if (j.changed === 0) return;
      S.live.set(m.mid, j); S.andrade.add(m.mid); andrad = true;
    });
    for (const mid of S.andrade) {
      const m = S.lista.get(mid);
      S.detalj.set(mid, m?.endMatch === 1 ? S.arkiv.get(mid) : medLive(S.arkiv.get(mid), S.live.get(mid)));
    }
    S.andrade.clear();
    if (nyKlar || !S.t || Date.now() - S.tTid > TURNERING_INTERVALL) {
      S.t = (await n01(`tournament/get?tdid=${encodeURIComponent(tdid)}`)).tournament;
      S.tTid = Date.now(); andrad = true;
    }
    if (Date.now() - (S.andraTid ?? Date.now()) > TURNERING_INTERVALL) { S.andra = (await klubbensTavlingar()).pagaende; }
    S.andraTid ??= Date.now();
    // En nyss avslutad match som passerat 5 minuter flyttas även om inget annat ändrats
    const nyssNu = [...S.lista.values()].filter((m) => nyssKlar(m)).map((m) => m.mid);
    if (andrad || nyssNu.length !== (S.visadeNyss ? S.visadeNyss.split(',').length : 0)) rita();
  }

  const vanta = (ms) => new Promise((ok) => {
    const t = setTimeout(ok, ms);
    const vakna = () => { if (!document.hidden) { clearTimeout(t); document.removeEventListener('visibilitychange', vakna); ok(); } };
    if (document.hidden) { clearTimeout(t); document.addEventListener('visibilitychange', vakna); }
  });

  (async () => {
    while (aktuell()) {
      if (!document.hidden) {
        try { await tick(); S.fel = ''; S.intervall = INTERVALL; S.senast = new Date(); }
        catch (e) { S.fel = e.message || 'n01 svarar inte'; S.intervall = Math.min(S.intervall * 2, MAX_INTERVALL); }
        if (!aktuell()) return;
        status();
        // avslutad: ingen mer hämtning när inget pågår och ingen nyss avslutad match står kvar
        if (S.t?.status === 40 && !S.fel && ![...S.lista.values()].some((m) => m.endMatch !== 1 || nyssKlar(m))) return slappSkarmen();
        hallTand();
      }
      await vanta(S.intervall);
    }
  })();
}

// Ingen eller flera pågående tävlingar: välj en
function visaVal(app, { pagaende, senaste }) {
  const rad = (t) => `<a class="tavlingsrad" href="#/live/${encodeURIComponent(t.tdid)}">
      <span class="datum">${esc(datumTid(new Date(tavlingTid(t) * 1000).toISOString()).slice(0, 10))}</span>
      <span class="namn">${esc(kortTitel(t.title))}</span><span class="muted antal">${t.status === 40 ? 'avslutad' : 'pågår'}</span><span></span></a>`;
  app.innerHTML = `
    <h1>Live</h1>
    <p class="muted">Pågående tävlingar med "Bankeryd" i titeln, direkt från n01. Uppdateras var ${INTERVALL / 1000}:e sekund.</p>
    ${pagaende.length ? `<h2>Pågår nu</h2>${pagaende.map(rad).join('')}` : '<div class="kort"><p>Ingen tävling pågår just nu.</p></div>'}
    ${senaste.length ? `<h2>Senast avslutade</h2><p class="muted liten">Öppnas i liveläget som de såg ut när de var klara.</p>${senaste.map(rad).join('')}` : ''}`;
}
