import React, { useMemo, useState } from "react";
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ScatterChart, Scatter, ZAxis } from "recharts";
import { mesCompleto, diasDoMes, LIMIAR_CALOR } from "./climaData.js";

/*
  Partes "climáticas" da aba Global/Climática.
  rows = meses do Global (já com o filtro de categoria): [{ ano, mes, chave, faturamento, litros }]
*/
const OURO = "#C99700", VERDE = "#3FAE5F", VERMELHO = "#E10600", AZUL = "#4FA3E0", CINZA = "#8a948d";
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const nf = (v, d = 1) => (v == null || !isFinite(v) ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const sinal = (v, d = 1, suf = "") => (v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + nf(v, d) + suf);
const card = { background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 10, padding: 14 };
const th = (i = 1) => ({ textAlign: i ? "right" : "left", padding: "6px 8px", color: OURO, fontSize: 11, textTransform: "uppercase", borderBottom: "1px solid #2E3831", whiteSpace: "nowrap" });
const td = (i = 1) => ({ textAlign: i ? "right" : "left", padding: "6px 8px", color: "#ddd", fontSize: 13, borderBottom: "1px solid #232D26", whiteSpace: "nowrap" });

// ---------- estatística ----------
function pearson(xs, ys) {
  const n = xs.length; if (n < 4) return null;
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  if (!sxx || !syy) return null;
  const r = sxy / Math.sqrt(sxx * syy);
  const t = r * Math.sqrt((n - 2) / Math.max(1e-9, 1 - r * r));
  const crit = n - 2 < 10 ? 2.3 : n - 2 < 20 ? 2.1 : 2.0;
  return { r, n, slope: sxy / sxx, mx, my, significativa: Math.abs(t) > crit };
}
const forca = r => { const a = Math.abs(r); return a < 0.2 ? "muito fraca" : a < 0.4 ? "fraca" : a < 0.6 ? "moderada" : a < 0.8 ? "forte" : "muito forte"; };
const corR = r => (Math.abs(r) < 0.4 ? CINZA : r > 0 ? VERDE : AZUL);

function mesAnterior(chave) { const [a, m] = chave.split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; }

// ---------- 1) Clima do mês de referência, em cada ano ----------
export function ClimaPorMes({ rows, mesRefAno, setMesRefAno, clima, fmtMoeda, fmtLitros, Section, corDoAno }) {
  const mes = mesRefAno ? Number(mesRefAno.slice(5)) : 0;
  const linhas = useMemo(() => {
    if (!mes) return [];
    const doMes = rows.filter(r => r.mes === mes).sort((a, b) => a.ano - b.ano);
    return doMes.map((r, i) => {
      const c = clima[r.chave] || null;
      const ant = i > 0 && doMes[i - 1].ano === r.ano - 1 ? doMes[i - 1] : null;
      const cAnt = ant ? clima[ant.chave] : null;
      return { ...r, c, parcial: c ? c.dias < diasDoMes(r.chave) : false, dLit: ant && ant.litros ? (r.litros / ant.litros - 1) * 100 : null, dTmed: c && cAnt ? c.tmed - cAnt.tmed : null, dCalor: c && cAnt ? c.calor - cAnt.calor : null, dPrec: c && cAnt && cAnt.prec ? (c.prec / cAnt.prec - 1) * 100 : null };
    });
  }, [rows, mes, clima]);
  if (!mes) return null;
  const escolherMes = m => {
    const anoRef = Number(mesRefAno.slice(0, 4));
    const r = rows.find(x => x.mes === m && x.ano === anoRef) || [...rows].filter(x => x.mes === m).sort((a, b) => b.ano - a.ano)[0];
    if (r && setMesRefAno) setMesRefAno(r.chave);
  };
  const temMes = m => rows.some(x => x.mes === m);
  const dados = linhas.map(l => ({ ano: String(l.ano), Litros: l.litros, "Temp. média": l.c ? l.c.tmed : null, "Chuva (mm)": l.c ? l.c.prec : null }));
  return (
    <Section title={`Clima de ${MESES[mes - 1]} em cada ano`} icon={<span>🌡️</span>}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <span style={{ color: "#888", fontSize: 12, marginRight: 4 }}>Mês:</span>
        {MESES.map((nome, i) => {
          const on = i + 1 === mes, ok = temMes(i + 1);
          return <button key={nome} disabled={!ok} onClick={() => escolherMes(i + 1)} style={{ background: on ? OURO : "transparent", color: on ? "#0E1510" : ok ? "#ddd" : "#555", border: `1px solid ${on ? OURO : "#444"}`, borderRadius: 16, padding: "5px 12px", fontSize: 12, cursor: ok ? "pointer" : "default", fontWeight: 700 }}>{nome.slice(0, 3)}</button>;
        })}
      </div>
      <div style={{ color: CINZA, fontSize: 12, marginBottom: 10 }}>
        Santa Cruz do Sul · dados do Open-Meteo. Dia de calor = máxima de {LIMIAR_CALOR} °C ou mais. A variação é sempre contra o mesmo mês do ano anterior. Escolha o mês nos botões acima.
      </div>
      <div style={{ ...card, overflow: "auto", marginBottom: 14 }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr>
            <th style={th(0)}>Ano</th><th style={th()}>Máxima</th><th style={th()}>Dias de calor</th><th style={th()}>Mínima</th><th style={th()}>Temp. média</th>
            <th style={th()}>Chuva total</th><th style={th()}>Chuva média/dia</th><th style={th()}>Dias de chuva</th><th style={th()}>Litros</th><th style={th()}>Faturamento</th>
          </tr></thead>
          <tbody>
            {linhas.map(l => (
              <tr key={l.chave}>
                <td style={{ ...td(0), fontWeight: 700, color: "#fff" }}>{l.ano}{l.parcial ? " (parcial)" : ""}</td>
                {l.c ? (<>
                  <td style={td()}>{nf(l.c.tmax)} °C</td>
                  <td style={td()}>{l.c.calor}{l.dCalor != null && <span style={{ color: CINZA, fontSize: 11 }}> ({sinal(l.dCalor, 0)})</span>}</td>
                  <td style={td()}>{nf(l.c.tmin)} °C</td>
                  <td style={td()}>{nf(l.c.tmed)} °C{l.dTmed != null && <span style={{ color: CINZA, fontSize: 11 }}> ({sinal(l.dTmed, 1, " °C")})</span>}</td>
                  <td style={td()}>{nf(l.c.prec, 0)} mm{l.dPrec != null && <span style={{ color: CINZA, fontSize: 11 }}> ({sinal(l.dPrec, 0, "%")})</span>}</td>
                  <td style={td()}>{nf(l.c.prec / l.c.dias, 1)} mm</td>
                  <td style={td()}>{l.c.chuvaD}</td>
                </>) : <td style={{ ...td(), color: CINZA }} colSpan={7}>sem dados de clima</td>}
                <td style={td()}>{fmtLitros(l.litros)}{l.dLit != null && <span style={{ color: l.dLit >= 0 ? VERDE : VERMELHO, fontSize: 11 }}> ({sinal(l.dLit, 1, "%")})</span>}</td>
                <td style={td()}>{fmtMoeda(l.faturamento)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dados.length > 0 && (
        <div style={card}>
          <div style={{ color: "#fff", fontWeight: 700, fontSize: 13, marginBottom: 6 }}>{MESES[mes - 1]}: litros (barras), temperatura média (linha vermelha) e chuva (linha azul) por ano</div>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={dados}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis dataKey="ano" tick={{ fill: "#fff", fontSize: 13 }} />
              <YAxis yAxisId="l" tick={{ fill: "#ccc", fontSize: 12 }} tickFormatter={v => `${(v / 1000).toFixed(1)}k L`} />
              <YAxis yAxisId="t" orientation="right" tick={{ fill: VERMELHO, fontSize: 12 }} tickFormatter={v => `${v}°`} domain={["auto", "auto"]} />
              <YAxis yAxisId="p" orientation="right" tick={{ fill: AZUL, fontSize: 12 }} tickFormatter={v => `${v} mm`} domain={[0, "auto"]} width={52} />
              <Tooltip contentStyle={{ background: "#15201A", border: "1px solid #333" }} formatter={(v, n) => (n === "Litros" ? fmtLitros(v) : n === "Chuva (mm)" ? `${nf(v, 0)} mm` : `${nf(v)} °C`)} />
              <Legend />
              <Bar yAxisId="l" dataKey="Litros" fill={OURO} radius={[4, 4, 0, 0]} />
              <Line yAxisId="t" type="monotone" dataKey="Temp. média" stroke={VERMELHO} strokeWidth={2} dot={{ r: 4 }} />
              <Line yAxisId="p" type="monotone" dataKey="Chuva (mm)" stroke={AZUL} strokeWidth={2} strokeDasharray="5 3" dot={{ r: 4 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </Section>
  );
}

// ---------- 2) Correlação clima × vendas ----------
const VARS = [
  { id: "tmed", nome: "Temperatura média", un: "°C", d: 1, get: c => c.tmed },
  { id: "tmax", nome: "Temperatura máxima", un: "°C", d: 1, get: c => c.tmax },
  { id: "calor", nome: `Dias de calor (≥ ${LIMIAR_CALOR} °C)`, un: "dias", d: 0, get: c => c.calor },
  { id: "tmin", nome: "Temperatura mínima", un: "°C", d: 1, get: c => c.tmin },
  { id: "prec", nome: "Chuva (mm no mês)", un: "mm", d: 0, get: c => c.prec },
];

export function CorrelacaoClima({ rows, clima, emAndamentoChave, fmtMoeda, fmtLitros, Section, corDoAno }) {
  const [medida, setMedida] = useState("litros");
  const [defas, setDefas] = useState(0); // 0 = clima do mesmo mês; 1 = clima do mês anterior
  const fmtV = medida === "litros" ? fmtLitros : fmtMoeda;

  // meses fechados com clima completo
  const base = useMemo(() => rows.filter(r => r.chave !== emAndamentoChave && r[medida] > 0).map(r => {
    const ck = defas ? mesAnterior(r.chave) : r.chave;
    return { ...r, y: r[medida], clk: ck, c: mesCompleto(clima, ck) ? clima[ck] : null };
  }).filter(r => r.c), [rows, clima, medida, defas, emAndamentoChave]);

  // pares "mesmo mês do ano anterior" (tira a sazonalidade e o crescimento)
  const pares = useMemo(() => {
    const por = {}; base.forEach(r => { por[r.chave] = r; });
    const out = [];
    base.forEach(r => { const a = por[`${r.ano - 1}-${String(r.mes).padStart(2, "0")}`]; if (a) out.push({ r, a }); });
    return out;
  }, [base]);

  const corrBruta = useMemo(() => VARS.map(v => ({ v, ...(pearson(base.map(r => v.get(r.c)), base.map(r => r.y)) || {}) })), [base]);
  const corrYoY = useMemo(() => VARS.map(v => {
    const xs = pares.map(p => v.id === "prec" ? (p.a.c.prec ? (p.r.c.prec / p.a.c.prec - 1) * 100 : 0) : v.get(p.r.c) - v.get(p.a.c));
    // variação % sobre o ano anterior, descontando a variação média daquele ano (tira o crescimento geral da empresa)
    const bruto = pares.map(p => (p.r.y / p.a.y - 1) * 100);
    const mAno = {}; pares.forEach((p, i) => { (mAno[p.r.ano] = mAno[p.r.ano] || []).push(bruto[i]); });
    const ys = pares.map((p, i) => bruto[i] - mAno[p.r.ano].reduce((s, x) => s + x, 0) / mAno[p.r.ano].length);
    return { v, ...(pearson(xs, ys) || {}), xs, ys };
  }), [pares]);

  const tmedBruta = corrBruta[0], tmedYoY = corrYoY[0];
  const pontosPorAno = useMemo(() => {
    const anos = [...new Set(base.map(r => r.ano))].sort();
    return anos.map((a, i) => ({ ano: a, cor: corDoAno(i), pts: base.filter(r => r.ano === a).map(r => ({ x: r.c.tmed, y: r.y, nome: `${MESES[r.mes - 1].slice(0, 3)}/${r.ano}` })) }));
  }, [base, corDoAno]);
  const reta = useMemo(() => {
    if (!tmedBruta || !tmedBruta.n) return [];
    const xs = base.map(r => r.c.tmed); const x0 = Math.min(...xs), x1 = Math.max(...xs);
    const b = tmedBruta.slope, a = tmedBruta.my - b * tmedBruta.mx;
    return [{ x: x0, y: a + b * x0 }, { x: x1, y: a + b * x1 }];
  }, [base, tmedBruta]);

  const linha = useMemo(() => base.map(r => ({ mes: `${String(r.mes).padStart(2, "0")}/${String(r.ano).slice(2)}`, [medida === "litros" ? "Litros" : "Faturamento"]: r.y, "Temp. média": r.c.tmed, "Chuva (mm)": r.c.prec })), [base, medida]);
  const nomeMed = medida === "litros" ? "Litros" : "Faturamento";

  // faixas de temperatura média
  const faixas = useMemo(() => {
    const defs = [["Abaixo de 15 °C", -99, 15], ["15 a 18 °C", 15, 18], ["18 a 21 °C", 18, 21], ["21 a 24 °C", 21, 24], ["24 °C ou mais", 24, 99]];
    const tot = base.length ? base.reduce((s, r) => s + r.y, 0) / base.length : 0;
    return defs.map(([nome, a, b]) => {
      const m = base.filter(r => r.c.tmed >= a && r.c.tmed < b);
      const med = m.length ? m.reduce((s, r) => s + r.y, 0) / m.length : null;
      return { nome, n: m.length, med, idx: med != null && tot ? (med / tot) * 100 : null };
    });
  }, [base]);

  const leitura = () => {
    if (!tmedBruta || !tmedBruta.n) return "Poucos meses com clima e vendas para calcular.";
    const partes = [];
    const r = tmedBruta.r;
    partes.push(`Olhando todos os ${tmedBruta.n} meses, a correlação entre temperatura média e ${nomeMed.toLowerCase()} é ${forca(r)} e ${r >= 0 ? "positiva" : "negativa"} (r = ${nf(r, 2)}): ${r >= 0 ? "meses mais quentes" : "meses mais frios"} tendem a vender mais.`);
    if (tmedYoY && tmedYoY.n) {
      const ry = tmedYoY.r;
      partes.push(`Tirando a sazonalidade (comparando cada mês com o mesmo mês do ano anterior, ${tmedYoY.n} pares), a relação é ${forca(ry)} (r = ${nf(ry, 2)}${tmedYoY.significativa ? "" : ", sem significância estatística"}). Em média, cada +1 °C de diferença na temperatura vem com ${sinal(tmedYoY.slope, 1, "%")} de variação em ${nomeMed.toLowerCase()}.`);
    }
    partes.push("Correlação não prova causa: as vendas também sobem por preço, novos clientes, eventos e calendário. Por isso a leitura da comparação com o ano anterior é a mais confiável para saber o quanto o clima pesa.");
    return partes.join(" ");
  };

  const btn = on => ({ background: on ? OURO : "transparent", color: on ? "#0E1510" : "#bbb", border: `1px solid ${on ? OURO : "#444"}`, borderRadius: 16, padding: "4px 12px", fontSize: 12, cursor: "pointer", fontWeight: 700 });
  const tabCorr = (lista, rotulo, sub) => (
    <div style={{ ...card, overflow: "auto", flex: "1 1 460px" }}>
      <div style={{ color: "#fff", fontWeight: 700, fontSize: 13 }}>{rotulo}</div>
      <div style={{ color: CINZA, fontSize: 11, marginBottom: 6 }}>{sub}</div>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead><tr><th style={th(0)}>Clima</th><th style={th()}>Correlação (r)</th><th style={th()}>Leitura</th><th style={th()}>{lista === corrYoY ? "% por unidade" : "Meses"}</th></tr></thead>
        <tbody>
          {lista.map(o => (
            <tr key={o.v.id}>
              <td style={td(0)}>{o.v.nome}</td>
              {o.r == null ? <td style={{ ...td(), color: CINZA }} colSpan={3}>sem dados</td> : (<>
                <td style={{ ...td(), color: corR(o.r), fontWeight: 700 }}>{nf(o.r, 2)}</td>
                <td style={td()}>{forca(o.r)}{o.significativa ? "" : " · não significativa"}</td>
                <td style={td()}>{lista === corrYoY ? `${sinal(o.slope, 1, "%")} / ${o.v.id === "prec" ? "+1% chuva" : "+1 " + o.v.un}` : o.n}</td>
              </>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <Section title="Correlação Clima × Vendas" icon={<span>📈</span>}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <span style={{ color: "#888", fontSize: 12 }}>Vendas em:</span>
        <button style={btn(medida === "litros")} onClick={() => setMedida("litros")}>Litros</button>
        <button style={btn(medida === "faturamento")} onClick={() => setMedida("faturamento")}>Faturamento</button>
        <span style={{ color: "#888", fontSize: 12, marginLeft: 10 }}>Clima do:</span>
        <button style={btn(defas === 0)} onClick={() => setDefas(0)}>mesmo mês</button>
        <button style={btn(defas === 1)} onClick={() => setDefas(1)}>mês anterior</button>
      </div>
      <div style={{ ...card, borderColor: "rgba(201,151,0,0.5)", background: "rgba(201,151,0,0.06)", color: "#e8e8e0", fontSize: 14, lineHeight: 1.5, marginBottom: 14 }}>
        <b style={{ color: OURO }}>Leitura rápida · </b>{leitura()}
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 14 }}>
        {tabCorr(corrBruta, "Todos os meses (inclui a sazonalidade)", `${base.length} meses fechados com clima completo. r vai de -1 a +1: perto de ±1 é relação forte, perto de 0 é nenhuma.`)}
        {tabCorr(corrYoY, "Mês contra o mesmo mês do ano anterior", `${pares.length} pares. Compara a diferença de clima com a variação de ${nomeMed.toLowerCase()} (já descontado o crescimento médio de cada ano): tira a sazonalidade e o crescimento da empresa.`)}
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ ...card, flex: "1 1 460px" }}>
          <div style={{ color: "#fff", fontWeight: 700, fontSize: 13, marginBottom: 6 }}>{nomeMed} × temperatura média do mês</div>
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis type="number" dataKey="x" name="Temp. média" unit=" °C" domain={["auto", "auto"]} tick={{ fill: "#ccc", fontSize: 12 }} />
              <YAxis type="number" dataKey="y" name={nomeMed} tick={{ fill: "#ccc", fontSize: 12 }} tickFormatter={v => (medida === "litros" ? `${(v / 1000).toFixed(0)}k` : `${(v / 1000).toFixed(0)}k`)} />
              <ZAxis range={[60, 60]} />
              <Tooltip cursor={{ strokeDasharray: "3 3" }} contentStyle={{ background: "#15201A", border: "1px solid #333" }} content={({ payload }) => { const p = payload && payload[0] && payload[0].payload; return p && p.nome ? <div style={{ background: "#15201A", border: "1px solid #333", padding: "6px 10px", fontSize: 12, color: "#fff" }}><b>{p.nome}</b><br />{nf(p.x)} °C · {fmtV(p.y)}</div> : null; }} />
              <Legend />
              {pontosPorAno.map(g => <Scatter key={g.ano} name={String(g.ano)} data={g.pts} fill={g.cor} />)}
              {reta.length === 2 && <Scatter name="Tendência" data={reta} line={{ stroke: "#fff", strokeDasharray: "5 4", strokeWidth: 1.5 }} shape={() => null} legendType="line" fill="#fff" />}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <div style={{ ...card, flex: "1 1 460px", overflow: "auto" }}>
          <div style={{ color: "#fff", fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Média por faixa de temperatura</div>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr><th style={th(0)}>Temp. média do mês</th><th style={th()}>Meses</th><th style={th()}>{nomeMed} média/mês</th><th style={th()}>Índice (100 = média geral)</th></tr></thead>
            <tbody>
              {faixas.map(f => (
                <tr key={f.nome}>
                  <td style={td(0)}>{f.nome}</td><td style={td()}>{f.n}</td>
                  <td style={td()}>{f.med == null ? "—" : fmtV(f.med)}</td>
                  <td style={{ ...td(), color: f.idx == null ? CINZA : f.idx >= 100 ? VERDE : VERMELHO, fontWeight: 700 }}>{f.idx == null ? "—" : nf(f.idx, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ color: CINZA, fontSize: 11, marginTop: 8 }}>A média inclui o crescimento da empresa ao longo dos anos; os meses mais recentes pesam mais.</div>
        </div>
      </div>
      <div style={card}>
        <div style={{ color: "#fff", fontWeight: 700, fontSize: 13, marginBottom: 6 }}>{nomeMed} (barras), temperatura média (linha vermelha) e chuva (linha azul), mês a mês</div>
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={linha}>
            <CartesianGrid strokeDasharray="3 3" stroke="#333" />
            <XAxis dataKey="mes" tick={{ fill: "#ccc", fontSize: 11 }} interval={2} />
            <YAxis yAxisId="l" tick={{ fill: "#ccc", fontSize: 12 }} tickFormatter={v => `${(v / 1000).toFixed(0)}k`} />
            <YAxis yAxisId="t" orientation="right" tick={{ fill: VERMELHO, fontSize: 12 }} tickFormatter={v => `${v}°`} domain={["auto", "auto"]} />
            <YAxis yAxisId="p" orientation="right" tick={{ fill: AZUL, fontSize: 12 }} tickFormatter={v => `${v} mm`} domain={[0, "auto"]} width={52} />
            <Tooltip contentStyle={{ background: "#15201A", border: "1px solid #333" }} formatter={(v, n) => (n === "Temp. média" ? `${nf(v)} °C` : n === "Chuva (mm)" ? `${nf(v, 0)} mm` : fmtV(v))} />
            <Legend />
            <Bar yAxisId="l" dataKey={nomeMed} fill={OURO} radius={[3, 3, 0, 0]} />
            <Line yAxisId="t" type="monotone" dataKey="Temp. média" stroke={VERMELHO} strokeWidth={2} dot={false} />
            <Line yAxisId="p" type="monotone" dataKey="Chuva (mm)" stroke={AZUL} strokeWidth={2} strokeDasharray="5 3" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Section>
  );
}
