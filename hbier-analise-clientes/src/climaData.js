import { useEffect, useState } from "react";
import base from "./climaSCS.json";

/*
  Clima de Santa Cruz do Sul (Open-Meteo, reanálise ERA5): resumo mensal desde jan/2023 embutido no app
  (src/climaSCS.json) + os últimos dias/meses buscados ao vivo (Open-Meteo, grátis, sem chave) e guardados 6 h.
  Cada mês: { dias, tmax, tmin, tmed, calor (dias com máx. >= 30 °C), chuvaD (dias com >= 1 mm), prec (mm no mês) }
*/
export const LIMIAR_CALOR = 30;
const LS = "hbier-clima-v1";

function dosEmbutidos() {
  const m = {};
  Object.keys(base.m).forEach(k => {
    const a = base.m[k];
    m[k] = { dias: a[0], tmax: a[1], tmin: a[2], tmed: a[3], calor: a[4], chuvaD: a[5], prec: a[6] };
  });
  return m;
}

export function diasDoMes(chave) { const [a, m] = chave.split("-").map(Number); return new Date(a, m, 0).getDate(); }

function agregarDiario(d) {
  // d = { time, temperature_2m_max, ... } só dias já encerrados
  const m = {};
  d.time.forEach((t, i) => {
    if (d.temperature_2m_max[i] == null) return;
    const k = t.slice(0, 7);
    const o = m[k] || (m[k] = { dias: 0, tmax: -99, tmin: 99, soma: 0, calor: 0, chuvaD: 0, prec: 0, primeiro: t });
    o.dias++; o.tmax = Math.max(o.tmax, d.temperature_2m_max[i]); o.tmin = Math.min(o.tmin, d.temperature_2m_min[i]);
    o.soma += d.temperature_2m_mean[i]; if (d.temperature_2m_max[i] >= LIMIAR_CALOR) o.calor++;
    if (d.precipitation_sum[i] >= 1) o.chuvaD++; o.prec += d.precipitation_sum[i] || 0;
  });
  const out = {};
  Object.keys(m).forEach(k => {
    const o = m[k];
    out[k] = { dias: o.dias, tmax: +o.tmax.toFixed(1), tmin: +o.tmin.toFixed(1), tmed: +(o.soma / o.dias).toFixed(1), calor: o.calor, chuvaD: o.chuvaD, prec: +o.prec.toFixed(1), primeiro: o.primeiro };
  });
  return out;
}

async function buscarRecente() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${base.lat}&longitude=${base.lng}&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum&past_days=92&forecast_days=1&timezone=America%2FSao_Paulo`;
  const r = await fetch(url);
  const j = await r.json();
  if (!j.daily) throw new Error("sem dados");
  const hoje = new Date(); const iso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  const idx = j.daily.time.map((t, i) => (t < iso ? i : -1)).filter(i => i >= 0); // só dias encerrados
  const d = {}; Object.keys(j.daily).forEach(k => { d[k] = idx.map(i => j.daily[k][i]); });
  return agregarDiario(d);
}

// meses com clima: embutidos + (se buscou) os recentes que começam no dia 1 (ou que ainda não existem)
export function useClima(ativo) {
  const [clima, setClima] = useState(() => dosEmbutidos());
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    const aplicar = rec => {
      const m = dosEmbutidos();
      Object.keys(rec).forEach(k => {
        const o = rec[k];
        if (o.primeiro && o.primeiro.endsWith("-01") || !m[k]) { const { primeiro, ...resto } = o; m[k] = resto; }
      });
      if (vivo) setClima(m);
    };
    try { const c = JSON.parse(localStorage.getItem(LS) || "null"); if (c && Date.now() - c.t < 6 * 3600e3) { aplicar(c.rec); return () => { vivo = false; }; } } catch (e) { /* sem cache */ }
    buscarRecente().then(rec => { try { localStorage.setItem(LS, JSON.stringify({ t: Date.now(), rec })); } catch (e) { /* cota */ } aplicar(rec); })
      .catch(() => { if (vivo) setStatus("Clima dos últimos dias indisponível agora (usando o resumo salvo no app)."); });
    return () => { vivo = false; };
  }, [ativo]);
  return { clima, status };
}

export function mesCompleto(clima, chave) { const c = clima[chave]; return !!c && c.dias >= diasDoMes(chave); }

// ---------- clima DIÁRIO (aba Diário/Semanal) ----------
// { 'AAAA-MM-DD': [tmax, tmin, tmed, chuvaMm] } de 2023 até ontem; buscado no Open-Meteo e guardado 12 h
const LS_DIA = "hbier-clima-dia-v1";
let PROM_DIA = null, DIARIO = null;
export function climaDiarioEmCache() { return DIARIO; }
export function carregarClimaDiario() {
  if (DIARIO) return Promise.resolve(DIARIO);
  try { const c = JSON.parse(localStorage.getItem(LS_DIA) || "null"); if (c && Date.now() - c.t < 12 * 3600e3) { DIARIO = c.d; return Promise.resolve(DIARIO); } } catch (e) { /* sem cache */ }
  if (PROM_DIA) return PROM_DIA;
  const campos = "temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum";
  const hoje = new Date(); const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const fimArq = new Date(hoje.getTime() - 7 * 86400e3);
  const ua = `https://archive-api.open-meteo.com/v1/archive?latitude=${base.lat}&longitude=${base.lng}&start_date=2023-01-01&end_date=${iso(fimArq)}&daily=${campos}&timezone=America%2FSao_Paulo`;
  const ur = `https://api.open-meteo.com/v1/forecast?latitude=${base.lat}&longitude=${base.lng}&daily=${campos}&past_days=14&forecast_days=1&timezone=America%2FSao_Paulo`;
  const juntar = (out, j, ate) => { const d = j.daily; if (!d) return; d.time.forEach((t, i) => { if (t < ate && d.temperature_2m_max[i] != null) out[t] = [d.temperature_2m_max[i], d.temperature_2m_min[i], d.temperature_2m_mean[i], d.precipitation_sum[i] || 0]; }); };
  PROM_DIA = Promise.all([fetch(ua).then(r => r.json()), fetch(ur).then(r => r.json())]).then(([a, r]) => {
    const out = {}; juntar(out, a, "9999"); juntar(out, r, iso(hoje)); // forecast só dias já encerrados
    DIARIO = out;
    try { localStorage.setItem(LS_DIA, JSON.stringify({ t: Date.now(), d: out })); } catch (e) { /* cota */ }
    return out;
  }).finally(() => { PROM_DIA = null; });
  return PROM_DIA;
}

// resume os dias de ini a fim (ISO, inclusive); null se não houver nenhum dia
export function resumoClima(diario, ini, fim) {
  if (!diario) return null;
  let n = 0, tmax = -99, tmin = 99, soma = 0, calor = 0, chuvaD = 0, prec = 0, total = 0;
  const f = new Date(fim + "T12:00:00");
  for (let d = new Date(ini + "T12:00:00"); d <= f; d.setDate(d.getDate() + 1)) {
    total++;
    const t = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const x = diario[t]; if (!x) continue;
    n++; tmax = Math.max(tmax, x[0]); tmin = Math.min(tmin, x[1]); soma += x[2]; if (x[0] >= LIMIAR_CALOR) calor++; if (x[3] >= 1) chuvaD++; prec += x[3];
  }
  return n ? { n, total, tmax, tmin, tmed: soma / n, calor, chuvaD, prec } : null;
}
