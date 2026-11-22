// Formpil (v0.11.10, önskemål Henrik 2026-11-23): de senaste matcherna mot matcherna före dem, för spelaren själv.
// Snitt = 3 × summa poäng / summa pilar (långa matcher väger mer). Fasta gränser till att börja med –
// senare kan de anpassas efter spelarens egen spridning. Matcherna ska redan vara filtrerade på spelform.
import { esc, fmt } from './lib.js?v=0.11.10';

export const FORM = { nya: 10, fore: 30, minFore: 10, vilarDagar: 60, liten: 1, stor: 3 };
const PILAR = { 2: '↑', 1: '↗', 0: '→', '-1': '↘', '-2': '↓' };
const ORD = { 2: 'stigande', 1: 'svagt stigande', 0: 'jämn', '-1': 'svagt fallande', '-2': 'fallande' };
const tid = (m) => (m.starttid ? Date.parse(m.starttid) : Date.parse(`${m.datum}T12:00:00Z`));

/** matcher: [{ datum, starttid, poang, pilar }] → { niva, diff, nu, fore, antalNu, antalFore } eller { saknas: 'skäl' } */
export function formtrend(matcher, idag = Date.now()) {
  const m = matcher.filter((x) => Number(x.pilar) > 0).sort((a, b) => tid(b) - tid(a));
  if (m.length < FORM.nya + FORM.minFore) return { saknas: `för få matcher (${m.length} av minst ${FORM.nya + FORM.minFore})` };
  if (idag - tid(m[0]) > FORM.vilarDagar * 864e5) return { saknas: `ingen match på ${FORM.vilarDagar} dagar` };
  const snitt = (lista) => (3 * lista.reduce((s, x) => s + Number(x.poang), 0)) / lista.reduce((s, x) => s + Number(x.pilar), 0);
  const nyaM = m.slice(0, FORM.nya), foreM = m.slice(FORM.nya, FORM.nya + FORM.fore);
  const nu = snitt(nyaM), fore = snitt(foreM), diff = nu - fore;
  const a = Math.abs(diff);
  const niva = (a >= FORM.stor ? 2 : a >= FORM.liten ? 1 : 0) * Math.sign(diff);
  return { niva, diff, nu, fore, antalNu: nyaM.length, antalFore: foreM.length };
}

export const formText = (f) => (f.saknas ? `Ingen formpil: ${f.saknas}.`
  : `Form ${ORD[f.niva]}: snitt ${fmt(f.nu, 2)} de senaste ${f.antalNu} matcherna mot ${fmt(f.fore, 2)} i de ${f.antalFore} innan (${f.diff > 0 ? '+' : ''}${fmt(f.diff, 2)}).`);

/** Liten pil med förklaring (title + skärmläsartext). medDiff visar skillnaden bredvid pilen. */
export function formPil(f, medDiff = false) {
  if (!f || f.saknas) return `<span class="form form-ingen" title="${esc(formText(f ?? { saknas: 'inga matcher' }))}">–</span>`;
  const klass = f.niva > 0 ? 'upp' : f.niva < 0 ? 'ned' : 'jamn';
  return `<span class="form form-${klass}" title="${esc(formText(f))}" aria-label="${esc(formText(f))}">${PILAR[f.niva]}${medDiff ? ` <small>${f.diff > 0 ? '+' : ''}${fmt(f.diff, 1)}</small>` : ''}</span>`;
}
