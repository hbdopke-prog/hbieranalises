// Modelo de projeção por produto (v11.08): base = mesmo mês do ano anterior × fator de crescimento.
// Dois fatores: A = acumulado do ano (YTD vs mesmo período do ano anterior), B = últimos 3 meses fechados vs mesmos meses do ano anterior.
// "Sugerida" = o fator que teria errado menos nos últimos K meses (backtest de 1 mês à frente, erro WAPE).
const pad = n => String(n).padStart(2, "0");
export const addMes = (ch, k) => { const [a, m] = ch.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1 + k, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; };
export const diasNoMes = ch => { const [a, m] = ch.split("-").map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate(); };
const addDia = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export function embalagem(p) { const n = String(p || "").toUpperCase(); return n.includes("CHOPE") ? "Chope" : /\bPET\b/.test(n) ? "Pet" : "Outros"; }
const clamp = g => Math.min(3, Math.max(0.2, g));
const get = (s, ch) => s[ch] || 0;

// v11.30 (ajustes depois da análise de set–nov/26):
//  A. famílias: o crescimento é calculado por família (mesma cerveja e embalagem, ex.: PET 1L Helles + Redefort + PET 2L Helles)
//     e a previsão da família é dividida pelos produtos conforme o mix dos últimos 3 meses (lançamentos e migração de SKU não inflam).
//  B. tendência recente: quando os últimos 3 meses crescem menos que o ano, o fator do ano puxa para o recente ((ano + 2×3m) ÷ 3).
//  C. meses atípicos (ex.: pico de jun/26) ficam fora do cálculo dos fatores.
//  D. correção do viés: se o modelo errou para o mesmo lado na maioria dos últimos K meses, a previsão é corrigida (limite 80%–110%).
export const ATIPICOS_PADRAO = ["2026-06"];
const ehAtip = (atip, ch) => atip.includes(ch) || atip.includes(addMes(ch, -12));
function fatorYTDbruto(s, m0, atip) { // Jan..m0-1 do ano de m0
  const mes = +m0.slice(5); if (mes <= 1) return null;
  let num = 0, den = 0;
  for (let k = 1; k < mes; k++) { const ch = `${m0.slice(0, 4)}-${pad(k)}`; if (ehAtip(atip, ch)) continue; num += get(s, ch); den += get(s, addMes(ch, -12)); }
  return den > 0 ? num / den : null;
}
function fator3m(s, m0, atip = []) { // 3 últimos meses fechados não atípicos
  let num = 0, den = 0, n = 0;
  for (let k = 1; k <= 8 && n < 3; k++) { const ch = addMes(m0, -k); if (ehAtip(atip, ch)) continue; num += get(s, ch); den += get(s, addMes(ch, -12)); n++; }
  return den > 0 ? num / den : null;
}
function fatorYTD(s, m0, atip = []) {
  const a = fatorYTDbruto(s, m0, atip), b = fator3m(s, m0, atip);
  return a != null && b != null && b < a ? (a + 2 * b) / 3 : a;
}
function backtest(s, mesAtual, K, atip = []) {
  let eA = 0, eB = 0, tot = 0, n = 0; const detalhe = [];
  for (let k = 1; k <= K; k++) {
    const m = addMes(mesAtual, -k), base = get(s, addMes(m, -12)), real = get(s, m);
    if (atip.includes(m)) continue;
    const ga = fatorYTD(s, m, atip), gb = fator3m(s, m, atip);
    if (base <= 0 || ga == null || gb == null) continue;
    eA += Math.abs(base * clamp(ga) - real); eB += Math.abs(base * clamp(gb) - real); tot += real; n++;
    detalhe.push({ m, real, base, gA: ga, gB: gb, pA: base * clamp(ga), pB: base * clamp(gb) });
  }
  detalhe.reverse();
  const est = f => { // erro % mês a mês: viés (média, + = previu acima) e desvio padrão
    const e = detalhe.filter(d => d.real > 0).map(d => (d[f] - d.real) / d.real);
    if (e.length < 2) return { vies: null, dp: null, mesmoLado: 0 };
    const mu = e.reduce((a, b) => a + b, 0) / e.length;
    const mesmoLado = e.filter(x => Math.sign(x) === Math.sign(mu)).length / e.length;
    return { vies: mu, dp: Math.sqrt(e.reduce((a, b) => a + (b - mu) ** 2, 0) / (e.length - 1)), mesmoLado };
  };
  const eAx = est("pA"), eBx = est("pB");
  return n >= 2 && tot > 0
    ? { wapeA: eA / tot, wapeB: eB / tot, n, detalhe, viesA: eAx.vies, dpA: eAx.dp, viesB: eBx.vies, dpB: eBx.dp, ladoA: eAx.mesmoLado, ladoB: eBx.mesmoLado }
    : { wapeA: null, wapeB: null, n, detalhe, viesA: null, dpA: null, viesB: null, dpB: null };
}
const escolhe = (gA, gB, bt) => {
  if (bt.wapeA != null) return bt.wapeB <= bt.wapeA ? "B" : "A";
  if (gB != null) return "B";
  if (gA != null) return "A";
  return null;
};
// família = embalagem + cerveja (sem tamanho/marca); Redefort é Helles
export function familia(nome) {
  const n = String(nome || "").toUpperCase();
  const emb = embalagem(n);
  if (emb === "Outros") return "Outros|" + n;
  let est = n.replace(/\bREDEFORT\b/g, "HELLES").replace(/\b(CHOPE|PET|GARRAFA|LATA|BARRIL)\b/g, " ").replace(/\b\d+([,.]\d+)?\s*(L|ML|LITROS?)\b/g, " ").replace(/\s+/g, " ").trim();
  return emb + "|" + est;
}

const normN = n => String(n || "").toUpperCase().replace(/\s+/g, " ").trim();
export function calcularProjecao({ dados, medida, nMeses, hoje, K = 4, estoque = null, producao = null, chopeViraPet = false, atipicos = ATIPICOS_PADRAO }) {
  const atip = atipicos || [];
  const idx = medida === "valor" ? 6 : 5;
  const cutoff = dados.ate >= hoje ? addDia(hoje, -1) : dados.ate; // só dias completos
  const mesAtual = hoje.slice(0, 7);
  const dPass = cutoff.slice(0, 7) === mesAtual ? +cutoff.slice(8) : 0;
  const nProd = dados.produtos.length;
  const ser = Array.from({ length: nProd }, () => ({}));
  const tot = {}, diaTot = {};
  const lpuQ = new Array(nProd).fill(0), lpuL = new Array(nProd).fill(0), pV = new Array(nProd).fill(0), pL = new Array(nProd).fill(0);
  const ini90 = addDia(cutoff, -90);
  for (const l of dados.linhas) {
    const iso = l[0]; if (iso > cutoff) continue;
    lpuQ[l[2]] += l[4]; lpuL[l[2]] += l[5];
    if (iso >= ini90) { pV[l[2]] += l[6]; pL[l[2]] += l[5]; }
    const ch = iso.slice(0, 7), v = l[idx];
    ser[l[2]][ch] = (ser[l[2]][ch] || 0) + v; tot[ch] = (tot[ch] || 0) + v;
    const a = diaTot[ch] || (diaTot[ch] = new Array(32).fill(0)); a[+iso.slice(8)] += v;
  }
  const mAnoPas = addMes(mesAtual, -12);
  const dt = diaTot[mAnoPas];
  let share = diasNoMes(mesAtual) ? dPass / diasNoMes(mesAtual) : 0;
  if (dt) { const t = dt.reduce((a, b) => a + b, 0); if (t > 0) share = dt.slice(1, dPass + 1).reduce((a, b) => a + b, 0) / t; }
  const meses = Array.from({ length: nMeses }, (_, i) => addMes(mesAtual, i));

  // D. correção do viés, medida no total da empresa
  const btTot = backtest(tot, mesAtual, K, atip);
  const usaTot = escolhe(fatorYTD(tot, mesAtual, atip), fator3m(tot, mesAtual, atip), btTot);
  const viesTot = usaTot === "A" ? btTot.viesA : btTot.viesB, ladoTot = usaTot === "A" ? btTot.ladoA : btTot.ladoB;
  const correcao = viesTot != null && Math.abs(viesTot) > 0.03 && ladoTot >= 0.75 ? Math.min(1.1, Math.max(0.8, 1 / (1 + viesTot))) : 1;

  // séries por família
  const famDe = dados.produtos.map(familia);
  const famSer = {};
  for (let p = 0; p < nProd; p++) { const f = famSer[famDe[p]] || (famSer[famDe[p]] = {}); for (const ch of Object.keys(ser[p])) f[ch] = (f[ch] || 0) + ser[p][ch]; }
  const r3de = s => [1, 2, 3].reduce((a, k) => a + get(s, addMes(mesAtual, -k)), 0) / 3;
  const famInfo = {};
  for (const f of Object.keys(famSer)) {
    const s = famSer[f], gA = fatorYTD(s, mesAtual, atip), gB = fator3m(s, mesAtual, atip), bt = backtest(s, mesAtual, K, atip), r3 = r3de(s);
    const porMes = {};
    for (const m of meses) { const b = get(s, addMes(m, -12)); porMes[m] = { A: (b > 0 && gA != null ? b * clamp(gA) : r3) * correcao, B: (b > 0 && gB != null ? b * clamp(gB) : r3) * correcao, b }; }
    famInfo[f] = { gA, gB, bt, r3, porMes };
  }

  const analisa = (s, nome, emb, p = null) => {
    const F = p == null ? null : famInfo[famDe[p]];
    const gA = F ? F.gA : fatorYTD(s, mesAtual, atip), gB = F ? F.gB : fator3m(s, mesAtual, atip);
    const bt = F ? F.bt : backtest(s, mesAtual, K, atip);
    const r3 = r3de(s);
    // mix do produto dentro da família: últimos 3 meses (ou, sem venda recente na família, a base do ano passado)
    let mix = 1;
    if (F) {
      if (F.r3 > 0) mix = r3 / F.r3;
      else { const bf = meses.reduce((a, m) => a + F.porMes[m].b, 0), bp = meses.reduce((a, m) => a + get(s, addMes(m, -12)), 0); mix = bf > 0 ? bp / bf : 0; }
    }
    const porMes = {};
    let base = 0, A = 0, B = 0;
    for (const m of meses) {
      const b = get(s, addMes(m, -12)); base += b;
      const fA = F ? F.porMes[m].A * mix : (b > 0 && gA != null ? b * clamp(gA) : r3);
      const fB = F ? F.porMes[m].B * mix : (b > 0 && gB != null ? b * clamp(gB) : r3);
      const aj = m === mesAtual ? (f => get(s, mesAtual) + f * (1 - share)) : (f => f);
      porMes[m] = { A: aj(fA), B: aj(fB) };
      A += porMes[m].A; B += porMes[m].B;
    }
    const usa = escolhe(gA, gB, bt);
    const dpS = usa === "A" ? bt.dpA : bt.dpB, S0 = usa === "A" ? A : B;
    return { nome, emb, gA, gB, ...bt, usa, base, A, B, S: S0, dpS, lo: dpS == null ? null : S0 * Math.max(0, 1 - dpS), hi: dpS == null ? null : S0 * (1 + dpS), porMes, novo: !meses.some(m => get(s, addMes(m, -12)) > 0), familia: p == null ? null : famDe[p], mix };
  };

  const prods = [];
  const grupoSer = { Chope: {}, Pet: {}, Outros: {} }, totSer = {};
  for (let p = 0; p < nProd; p++) {
    const s = ser[p], emb = embalagem(dados.produtos[p]);
    for (const ch of Object.keys(s)) { grupoSer[emb][ch] = (grupoSer[emb][ch] || 0) + s[ch]; totSer[ch] = (totSer[ch] || 0) + s[ch]; }
    const r = analisa(s, dados.produtos[p], emb, p);
    if (estoque) {
      const e = estoque[normN(dados.produtos[p])];
      const lpu = lpuQ[p] > 0 ? lpuL[p] / lpuQ[p] : null;
      let litEst = null;
      if (e) litEst = e.litros != null ? e.litros : (e.unidades != null && lpu ? e.unidades * lpu : null);
      const preco = pL[p] > 0 ? pV[p] / pL[p] : null;
      // produção em andamento (tanques): chope em litros; envasados em unidades → litros pelo volume médio
      let litProd = 0;
      if (producao) {
        const pr = producao[normN(dados.produtos[p])];
        if (pr) litProd = embalagem(dados.produtos[p]) === "Chope" ? pr : (lpu ? pr * lpu : 0);
      }
      r.estProd = litProd;
      if (litProd > 0) litEst = (litEst || 0) + litProd;
      r.est = litEst == null ? null : (medida === "valor" ? (preco == null ? null : litEst * preco) : litEst);
      r.estLitros = litEst;
      r.preco = preco;
      r.falta = r.est == null ? null : Math.max(0, r.S - r.est);
    }
    if (r.A + r.B + r.base > 0) prods.push(r);
  }
  prods.sort((a, b) => Math.max(b.A, b.B) - Math.max(a.A, a.B));
  // Simulação: o excedente de Chope Helles (estoque + tanques acima da previsão) vira PET Helles
  let petSim = null;
  if (estoque && chopeViraPet) {
    const ehHelles = r => /HELLES/.test(String(r.nome || r.produto || "").toUpperCase()) && !/SEM\s*[AÁ]LCOOL/.test(String(r.nome || r.produto || "").toUpperCase());
    const emLit = (r, v) => (medida === "valor" ? (r.preco ? v / r.preco : 0) : v);
    const deLit = (r, l) => (medida === "valor" ? (r.preco ? l * r.preco : 0) : l);
    const origem = prods.filter(r => r.emb === "Chope" && ehHelles(r) && r.estLitros != null).map(r => ({ r, exc: Math.max(0, r.estLitros - emLit(r, r.S)) })).filter(o => o.exc > 0);
    const ehDestino = r => ehHelles(r) || /REDEFORT/.test(String(r.nome || "").toUpperCase());
    const destinos = prods.filter(r => r.emb === "Pet" && ehDestino(r) && r.falta != null && r.falta > 0 && r.preco != null);
    const excTot = origem.reduce((a, o) => a + o.exc, 0);
    const faltaTot = destinos.reduce((a, r) => a + emLit(r, r.falta), 0);
    const usado = Math.min(excTot, faltaTot);
    if (usado > 0) {
      for (const o of origem) { const u = usado * o.exc / excTot; o.r.cedeParaPet = u; o.r.est = Math.max(0, o.r.est - deLit(o.r, u)); o.r.estLitros -= u; o.r.falta = Math.max(0, o.r.S - o.r.est); }
      for (const d of destinos) { const u = usado * emLit(d, d.falta) / faltaTot; d.recebeDoChope = u; const v = deLit(d, u); d.est += v; d.estLitros += u; d.falta = Math.max(0, d.falta - v); }
    }
    petSim = { excedenteL: excTot, usadoL: usado, sobraL: Math.max(0, excTot - usado), faltaPetL: faltaTot, destinos: destinos.map(d => ({ produto: d.nome || d.produto, litros: d.recebeDoChope || 0 })).filter(d => d.litros > 0) };
  }
  // grupos e total: fatores do agregado; previsões = soma dos produtos; sugerida = vencedor do agregado
  const agrega = (lista, serie, nome) => {
    const g = analisa(serie, nome, nome);
    const porMes = {};
    let A = 0, B = 0;
    for (const m of meses) { porMes[m] = { A: lista.reduce((a, r) => a + r.porMes[m].A, 0), B: lista.reduce((a, r) => a + r.porMes[m].B, 0) }; A += porMes[m].A; B += porMes[m].B; }
    const S0 = g.usa === "A" ? A : B;
    return { ...g, A, B, S: S0, lo: g.dpS == null ? null : S0 * Math.max(0, 1 - g.dpS), hi: g.dpS == null ? null : S0 * (1 + g.dpS), porMes };
  };
  const grupos = ["Chope", "Pet", "Outros"].map(e => agrega(prods.filter(r => r.emb === e), grupoSer[e], e));
  const total = agrega(prods, totSer, "Total");
  let estInfo = null;
  if (estoque) {
    for (const g of [...grupos, total]) {
      const L = g.nome === "Total" ? prods : prods.filter(r => r.emb === g.nome);
      const com = L.filter(r => r.est != null);
      g.est = com.reduce((a, r) => a + r.est, 0); g.falta = com.reduce((a, r) => a + r.falta, 0);
    }
    estInfo = { semEstoque: prods.filter(r => r.est == null && r.S > 0).length, comEstoque: prods.filter(r => r.est != null).length };
  }
  const grafico = meses.map(m => ({
    mes: m, ano25: get(totSer, addMes(m, -12)), realizado: m === mesAtual ? get(totSer, mesAtual) : null,
    A: total.porMes[m].A, B: total.porMes[m].B, S: total.usa === "A" ? total.porMes[m].A : total.porMes[m].B,
  }));
  return { prods, grupos, total, grafico, meses, estInfo, petSim, meta: { mesAtual, dPass, diasMes: diasNoMes(mesAtual), share, cutoff, hoje, K, realizado: get(totSer, mesAtual), correcao, viesTot, atipicos: atip } };
}

// v11.21: acompanhamento (aba Diário/Semanal) de um plano congelado. O plano é a projeção recalculada só com as vendas até dataPlano
// (mesmo resultado que o modelo mostrava naquele dia). Compara com o realizado até ontem.
// v11.27: tendência de fechamento (realizado ÷ % do mês esperado pelo ritmo do ano passado) e curva diária/semanal do mês.
const diasUteis = (de, ate) => { let n = 0; for (let d = de; d <= ate; d = addDia(d, 1)) { const w = new Date(d + "T12:00:00Z").getUTCDay(); if (w >= 1 && w <= 5) n++; } return n; };
export function acompanharPlano({ dados, medida, nMeses, K = 4, dataPlano, hoje, embs = null, atipicos = ATIPICOS_PADRAO }) {
  const plano = calcularProjecao({ dados, medida, nMeses, hoje: dataPlano, K, atipicos });
  const idx = medida === "valor" ? 6 : 5;
  const cutoff = dados.ate >= hoje ? addDia(hoje, -1) : dados.ate; // até ontem (dias completos)
  const meses = plano.meses, mesCut = hoje.slice(0, 7); // mês corrente = mês de hoje (mesmo se o ERP estiver atrasado)
  const iProd = {}; dados.produtos.forEach((n, i) => { iProd[n] = i; });
  const okEmb = dados.produtos.map(n => !embs || embs.includes(embalagem(n).toLowerCase()));
  const real = {}, diaAnt = {}, diaReal = {};
  const mesesAnt = new Set(meses.map(m => addMes(m, -12)));
  for (const l of dados.linhas) {
    const iso = l[0], ch = iso.slice(0, 7), v = l[idx];
    if (iso <= cutoff && meses.includes(ch)) {
      const k = l[2] + "|" + ch; real[k] = (real[k] || 0) + v;
      if (okEmb[l[2]]) { const a = diaReal[ch] || (diaReal[ch] = new Array(32).fill(0)); a[+iso.slice(8)] += v; }
    }
    if (mesesAnt.has(ch) && okEmb[l[2]]) { const a = diaAnt[ch] || (diaAnt[ch] = new Array(32).fill(0)); a[+iso.slice(8)] += v; }
  }
  const porMes = meses.map(m => {
    const N = diasNoMes(m), fim = `${m}-${pad(N)}`;
    const a = diaAnt[addMes(m, -12)], totAnt = a ? a.reduce((x, y) => x + y, 0) : 0;
    const fracAte = d => (d <= 0 ? 0 : d >= N ? 1 : totAnt > 0 ? a.slice(1, d + 1).reduce((x, y) => x + y, 0) / totAnt : d / N);
    const diaCut = m < mesCut ? N : m > mesCut ? 0 : (cutoff.slice(0, 7) === m ? +cutoff.slice(8) : 0);
    const share = m < mesCut ? 1 : m > mesCut ? 0 : fracAte(diaCut);
    const de = addDia(cutoff, 1) > `${m}-01` ? addDia(cutoff, 1) : `${m}-01`;
    const diasRest = m < mesCut ? 0 : diasUteis(m > mesCut ? `${m}-01` : de, fim);
    const linha = (nome, emb, pl, re) => {
      const esp = pl * share, falta = Math.max(0, pl - re);
      const tend = share >= 1 ? re : share > 0 ? re / share : null;
      return { nome, emb, plano: pl, real: re, esperado: esp, pct: pl > 0 ? re / pl : null, ritmo: esp > 0 ? re / esp : null, falta, porDia: diasRest > 0 ? falta / diasRest : null, tend, tendPct: tend != null && pl > 0 ? tend / pl : null };
    };
    const prods = plano.prods.filter(r => !embs || embs.includes(r.emb.toLowerCase())).map(r => {
      const pm = r.porMes[m]; const pl = r.usa === "A" ? pm.A : pm.B;
      return linha(r.nome, r.emb, pl, real[iProd[r.nome] + "|" + m] || 0);
    }).filter(x => x.plano > 0 || x.real > 0);
    // v11.29: produtos vendidos no mês que não existiam no plano (ex.: SKU lançado depois) entram no realizado com plano 0
    const noPlano = new Set(plano.prods.map(r => r.nome));
    dados.produtos.forEach((nome, i) => {
      if (noPlano.has(nome) || !okEmb[i]) return;
      const re = real[i + "|" + m] || 0;
      if (re) prods.push({ ...linha(nome, embalagem(nome), 0, re), foraDoPlano: true });
    });
    prods.sort((a, b) => b.plano - a.plano || b.real - a.real);
    const soma = (lista, nome, emb) => linha(nome, emb, lista.reduce((a, x) => a + x.plano, 0), lista.reduce((a, x) => a + x.real, 0));
    const grupos = ["Chope", "Pet", "Outros"].map(e => ({ ...soma(prods.filter(x => x.emb === e), e, e), prods: prods.filter(x => x.emb === e) })).filter(g => g.prods.length);
    const total = soma(prods, "Total", "Total");
    // curva do mês em % do plano: esperado acumulado (ritmo do ano passado), realizado acumulado e tendência
    const r = diaReal[m] || new Array(32).fill(0);
    const P = total.plano || 0, curva = [];
    let acum = 0;
    for (let d = 1; d <= N; d++) {
      acum += r[d];
      const iso = `${m}-${pad(d)}`, w = new Date(iso + "T12:00:00Z").getUTCDay();
      curva.push({
        dia: d, rot: `${d}`, semana: "dstqqss"[w],
        esperado: P > 0 ? fracAte(d) * 100 : null,
        diaAnoPassado: totAnt > 0 ? (a[d] / totAnt) * 100 : null,
        realizado: d <= diaCut && P > 0 ? (acum / P) * 100 : null,
        diaRealizado: d <= diaCut && P > 0 ? (r[d] / P) * 100 : null,
        tendencia: total.tend != null && P > 0 && d >= diaCut && diaCut > 0 && m === mesCut ? (total.tend * fracAte(d) / P) * 100 : null,
      });
    }
    // semanas do mês (segunda a domingo, cortadas no mês)
    const semanas = []; let ini = 1;
    for (let d = 1; d <= N; d++) {
      const w = new Date(`${m}-${pad(d)}T12:00:00Z`).getUTCDay();
      if (w === 0 || d === N) {
        const anoPassado = (fracAte(d) - fracAte(ini - 1)) * 100;
        const fechada = d <= diaCut, parcial = ini <= diaCut && d > diaCut;
        const realW = ini <= diaCut ? r.slice(ini, Math.min(d, diaCut) + 1).reduce((x, y) => x + y, 0) : null;
        semanas.push({ n: semanas.length + 1, ini, fim: d, anoPassado, real: realW, realPct: realW != null && P > 0 ? (realW / P) * 100 : null, fechada, parcial });
        ini = d + 1;
      }
    }
    const du = diasUteis(`${m}-01`, fim);
    return { mes: m, share, diasRest, diasUteisMes: du, diaCut, status: m < mesCut ? "fechado" : m > mesCut ? "futuro" : "atual", total, grupos, curva, semanas, temAnoPassado: totAnt > 0 };
  });
  // meta diária: plano do mês ÷ dias úteis do mês, só de segunda a sexta
  const metaDia = iso => { const pm = porMes.find(x => x.mes === iso.slice(0, 7)); if (!pm || !pm.diasUteisMes) return null; const w = new Date(iso + "T12:00:00Z").getUTCDay(); return w >= 1 && w <= 5 ? pm.total.plano / pm.diasUteisMes : 0; };
  return { dataPlano, cutoff, meses, porMes, metaDia };
}
