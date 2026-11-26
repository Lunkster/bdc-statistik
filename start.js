// Startsida (v0.11.10, önskemål Henrik 2026-11-23): välkomsttext och karusellen. Loggan leder hit;
// Tävlingar (#/tavlingar) är tävlingslistan som förut, utan karusell.
import { api, esc } from './lib.js?v=0.12.4';
import { visaKarusell } from './karusell.js?v=0.12.4';
import { liveRuta } from './live.js?v=0.12.4';

export async function visaStart(app) {
  const [senaste] = await api('v_turnering?select=tdid,titel,datum,serie,omgang,vinnare&order=datum.desc,tdid.desc&limit=1').catch(() => []);
  const namn = senaste ? (senaste.serie ? `${senaste.serie}${senaste.omgang ? ` omg ${senaste.omgang}` : ''}` : senaste.titel) : '';
  app.innerHTML = `
    <section class="valkommen">
      <img src="emblem.png" alt="" class="valkommen-emblem" aria-hidden="true">
      <div>
        <p class="valkommen-over">Bankeryd Dart Club</p>
        <h1>Välkommen till BDC Statistik</h1>
        <p>Resultat, cuper, seriespel och klubbrekord – allt från klubbens tävlingar i n01, samlat på ett ställe.</p>
        ${senaste ? `<p class="valkommen-senast">Senaste tävling: <a href="#/tavling/${encodeURIComponent(senaste.tdid)}">${esc(namn)}</a>
          <span class="muted">${esc(senaste.datum ?? '')}${senaste.vinnare ? ` · 🏆 ${esc(senaste.vinnare)}` : ''}</span></p>` : ''}
      </div>
    </section>
    <div id="startlive"></div>
    <div id="karusell"></div>`;
  liveRuta().then((h) => { const el = app.querySelector('#startlive'); if (el) el.innerHTML = h; }).catch(() => {});   // pågående tävling (v0.12.0)
  await visaKarusell(app.querySelector('#karusell')).catch(() => {});
}
