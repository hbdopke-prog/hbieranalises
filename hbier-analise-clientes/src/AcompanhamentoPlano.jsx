// v11.21: acompanhamento de uma projeção salva dentro da aba Diário/Semanal (plano congelado x realizado).
import React, { useState } from "react";
import { ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ReferenceLine, ReferenceArea } from "recharts";

const OURO = "#C99700", VERDE = "#3FAE5F", VERMELHO = "#E10600", CINZA = "#8a948d";
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const rotMes = ch => `${MESES[+ch.slice(5) - 1]}/${ch.slice(2, 4)}`;
const fmtNum = (v, d = 0) => (v == null || !isFinite(v) ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d }));
const dBR = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const corRitmo = x => (x == null ? CINZA : x >= 1 ? VERDE : x >= 0.9 ? OURO : VERMELHO);
const corTend = p => (p == null ? CINZA : p >= 1 ? VERDE : p >= 0.9 ? OURO : VERMELHO);
const painel = { background: "#15201A", border: "1px solid #3A5A44", borderRadius: 10, padding: "14px 16px", marginBottom: 18 };
const th = { textAlign: "right", padding: "7px 8px", color: OURO, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.3, borderBottom: "1px solid #2E3831", whiteSpace: "nowrap" };
const td = { textAlign: "right", padding: "6px 8px", color: "#ddd", fontSize: 13, borderBottom: "1px solid #232D26", whiteSpace: "nowrap" };
const tdL = { ...td, textAlign: "left", whiteSpace: "normal" };
const pill = (on, cor = OURO) => ({ background: on ? cor : "transparent", color: on ? "#0E1510" : "#ddd", border: `1px solid ${on ? cor : "#2E3831"}`, borderRadius: 20, padding: "5px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer" });

function Mini({ rotulo, valor, valor2, nota, cor }) {
  return (
    <div style={{ background: "#0F1812", borderRadius: 8, padding: "10px 12px", flex: "1 1 150px", border: "1px solid #2E3831" }}>
      <div style={{ color: OURO, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.4 }}>{rotulo}</div>
      <div style={{ color: cor || "#fff", fontSize: 20, fontWeight: 800, margin: "4px 0 2px" }}>{valor}</div>
      {valor2 && <div style={{ color: "#9fd0ff", fontSize: 15, fontWeight: 700, marginBottom: 2 }}>{valor2}</div>}
      {nota && <div style={{ color: CINZA, fontSize: 11 }}>{nota}</div>}
    </div>
  );
}

export default function AcompanhamentoPlano({ ac, ac2, mesFoco, onMes, hoje, nome, nMeses, fmt, fmt2, onRecongelar, msg }) {
  const [abertos, setAbertos] = useState({});
  const pm = ac.porMes.find(x => x.mes === mesFoco) || ac.porMes.find(x => x.status === "atual") || ac.porMes[0];
  const t = pm.total;
  // a mesma informação na outra medida (R$ ↔ litros)
  const pm2 = ac2 ? ac2.porMes.find(x => x.mes === pm.mes) : null;
  const t2 = pm2 ? pm2.total : null;
  const par = (x, campo) => {
    if (!pm2) return null;
    let y = null;
    if (x === t) y = t2;
    else { for (const g of pm2.grupos) { if (g.nome === x.nome && x.emb === x.nome) { y = g; break; } const pr = g.prods.find(q => q.nome === x.nome); if (pr) { y = pr; break; } } }
    return y && y[campo] != null ? fmt2(y[campo]) : null;
  };
  // v11.32: cada célula tem sempre 3 linhas fixas — 1) medida principal, 2) a outra medida, 3) comparação com o ritmo até hoje
  const seg = pm2 ? (String(fmt2(1)).includes("L") ? "litros" : "R$") : null;
  const pri = seg === "litros" ? "R$" : seg === "R$" ? "litros" : "";
  const getY = x => { if (!pm2) return null; if (x === t) return t2; for (const g of pm2.grupos) { if (g.nome === x.nome && x.emb === x.nome) return g; const pr = g.prods.find(q => q.nome === x.nome); if (pr) return pr; } return null; };
  const L = { height: 17, lineHeight: "17px", whiteSpace: "nowrap" };
  const tri = (a, b, c, corA) => (
    <>
      <div style={{ ...L, color: corA || "inherit" }}>{a ?? "—"}</div>
      <div style={{ ...L, color: "#9fd0ff", fontSize: 11 }}>{b ?? (pm2 ? "—" : "")}</div>
      <div style={{ ...L, fontSize: 11 }}>{c ?? ""}</div>
    </>
  );
  const atual = pm.status === "atual";
  const linha = (x, nivel, chave) => {
    const y = getY(x);
    const f2 = v => (v == null ? null : fmt2(v));
    const pc = v => (v == null ? null : `${fmtNum(v * 100)}%`);
    const dif = atual && x.esperado > 0 ? x.real - x.esperado : null;
    return (
      <tr key={chave} style={{ background: nivel === 0 ? "#1B2820" : nivel === 1 ? "#18231C" : "transparent", cursor: nivel === 1 ? "pointer" : "default", verticalAlign: "top" }} onClick={nivel === 1 ? () => setAbertos(a => ({ ...a, [x.nome]: !a[x.nome] })) : undefined}>
        <td style={{ ...tdL, fontWeight: nivel < 2 ? 700 : 400, paddingLeft: 8 + nivel * 14 }}><div style={{ ...L, whiteSpace: "normal", height: "auto", minHeight: 17 }}>{nivel === 1 ? (abertos[x.nome] ? "▾ " : "▸ ") : ""}{x.nome}{x.foraDoPlano && <span style={{ color: "#F0883E", fontSize: 10, marginLeft: 6 }}>novo · fora do plano</span>}</div></td>
        <td style={{ ...td, color: CINZA, fontSize: 10, textAlign: "left", paddingRight: 2 }}>{tri(pri, seg, atual ? "ritmo" : "")}</td>
        <td style={td}>{tri(fmt(x.plano), y && f2(y.plano))}</td>
        <td style={td}>{tri(fmt(x.real), y && f2(y.real))}</td>
        <td style={td}>{pm.status === "futuro" ? "—" : tri(fmt(x.esperado), y && f2(y.esperado), dif == null ? null : <span style={{ color: dif >= 0 ? VERDE : VERMELHO, fontWeight: 700 }}>{dif >= 0 ? "sobra " : "falta "}{fmt(Math.abs(dif))}</span>)}</td>
        <td style={{ ...td, fontWeight: 700 }}>{tri(pc(x.pct), y && pc(y.pct), atual && x.ritmo != null ? <span style={{ color: corRitmo(x.ritmo) }} title="Realizado ÷ esperado até ontem (100% = exatamente no ritmo do plano até hoje)">{fmtNum(x.ritmo * 100)}% até hoje</span> : null, corRitmo(x.ritmo))}</td>
        <td style={{ ...td, fontWeight: 700 }}>{!atual || x.tend == null ? "—" : tri(`${fmt(x.tend)} (${fmtNum(x.tendPct * 100)}%)`, y && y.tend != null ? `${f2(y.tend)} (${fmtNum(y.tendPct * 100)}%)` : null, null, corTend(x.tendPct))}</td>
        <td style={td}>{tri(fmt(x.falta), y && f2(y.falta))}</td>
        <td style={{ ...td, color: "#fff", fontWeight: 700 }}>{x.porDia == null ? "—" : tri(fmt(x.porDia), y && f2(y.porDia))}</td>
      </tr>
    );
  };
  return (
    <div style={painel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <div style={{ color: "#fff", fontFamily: "'HB Titulo','Barlow Condensed',sans-serif", fontSize: 22, letterSpacing: 0.6, textTransform: "uppercase" }}>📈 Acompanhamento da projeção · {nome}</div>
          {ac.retro && <div style={{ color: "#F0883E", fontSize: 12, fontWeight: 700, margin: "2px 0" }}>⏪ {rotMes(pm.mes)} está fora do plano congelado: mostrando o plano retroativo, ou seja, o que este mesmo modelo teria previsto em {dBR(ac.dataPlano)} usando só as vendas anteriores.</div>}
          <div style={{ color: CINZA, fontSize: 12 }}>{ac.retro ? "Plano calculado" : "Plano congelado"} em {dBR(ac.dataPlano)} (projeção Sugerida daquele dia, {ac.retro ? "só este mês" : `${nMeses} ${nMeses === 1 ? "mês" : "meses"}`}, empresa toda nas embalagens marcadas) · realizado até {dBR(ac.cutoff)} · "por dia útil" = segunda a sexta restantes no mês.</div>
        </div>
        <button style={pill(false, "#6EA8FE")} onClick={onRecongelar} title="Refaz o plano com as vendas até hoje e fixa a partir de hoje">🔒 Recongelar plano hoje</button>
      </div>
      {msg && <div style={{ color: CINZA, fontSize: 12, marginTop: 4 }}>{msg}</div>}
      {(() => {
        const fut = pm.status === "futuro";
        const r = pm.status === "fechado" ? (t.plano > 0 ? t.real / t.plano : null) : t.ritmo;
        const cor = fut ? CINZA : corRitmo(r);
        const txt = fut ? "Mês ainda não começou" : r == null ? "Sem base" : r >= 1 ? (pm.status === "fechado" ? "Plano atingido" : "No ritmo do plano") : r >= 0.9 ? "Atenção: um pouco atrás" : "Atrás do plano";
        const sub = fut ? `Plano ${fmt(t.plano)}` : pm.status === "fechado" ? `mês fechado · realizado ${fmt(t.real)} de ${fmt(t.plano)}` : `esperado até ontem ${fmtNum(pm.share * 100)}% · ${r != null && r >= 1 ? "à frente" : "atrás"} ${fmt(Math.abs(t.real - t.esperado))} · precisa de ${fmt(t.porDia)} por dia útil`;
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", margin: "12px 0 4px", padding: "12px 16px", borderRadius: 10, background: cor + "1F", border: `2px solid ${cor}` }}>
            <div style={{ width: 22, height: 22, borderRadius: "50%", background: cor, boxShadow: `0 0 12px ${cor}` }} />
            <div style={{ color: cor, fontSize: 38, fontWeight: 900, lineHeight: 1 }}>{fut || t.pct == null ? "—" : `${fmtNum(t.pct * 100)}%`}</div>
            <div>
              <div style={{ color: "#fff", fontSize: 16, fontWeight: 800 }}>{txt} <span style={{ color: CINZA, fontWeight: 600, fontSize: 13 }}>· {rotMes(pm.mes)} · do plano realizado</span></div>
              <div style={{ color: "#ddd", fontSize: 12, marginTop: 2 }}>{sub}</div>
              {pm.status === "atual" && t.tend != null && <div style={{ color: corTend(t.tendPct), fontSize: 14, fontWeight: 800, marginTop: 4 }}>📊 Tendência de fechamento: {fmt(t.tend)} ({fmtNum(t.tendPct * 100)}% do plano){t2 && t2.tend != null ? ` · ${fmt2(t2.tend)} (${fmtNum(t2.tendPct * 100)}%)` : ""}</div>}
              {t2 && <div style={{ color: "#9fd0ff", fontSize: 13, fontWeight: 700, marginTop: 4 }}>{fmt2(t2.real)} de {fmt2(t2.plano)}{t2.pct != null ? ` · ${fmtNum(t2.pct * 100)}% do plano` : ""}{pm.status === "atual" && t2.porDia != null ? ` · precisa de ${fmt2(t2.porDia)} por dia útil` : ""}</div>}
            </div>
          </div>
        );
      })()}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
        {(() => {
          const add = (m, k) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1)).toISOString().slice(0, 7);
          const mh = (hoje || "").slice(0, 7) || pm.mes;
          const lista = [add(mh, -3), add(mh, -2), add(mh, -1), mh, add(mh, 1), add(mh, 2)];
          return lista.map(m => <button key={m} style={pill(m === pm.mes)} onClick={() => onMes && onMes(m)}>{rotMes(m)}{m === mh ? " (atual)" : m < mh ? " ✓" : ""}</button>);
        })()}
        <span style={{ color: CINZA, fontSize: 11, alignSelf: "center" }}>o mês segue a data "até" do filtro acima</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
        <Mini rotulo={`Plano ${rotMes(pm.mes)}`} valor={fmt(t.plano)} valor2={t2 && fmt2(t2.plano)} nota={`${pm.diasUteisMes} dias úteis · ${fmt(t.plano / (pm.diasUteisMes || 1))} por dia útil`} />
        <Mini rotulo="Realizado" valor={fmt(t.real)} valor2={t2 && `${fmt2(t2.real)}${t2.pct != null ? ` (${fmtNum(t2.pct * 100)}%)` : ""}`} cor={corRitmo(pm.status === "futuro" ? null : t.ritmo)} nota={t.pct == null ? "" : `${fmtNum(t.pct * 100)}% do plano`} />
        {pm.status === "atual" && <Mini rotulo="Esperado até ontem" valor={fmt(t.esperado)} valor2={t2 && fmt2(t2.esperado)} nota={`${fmtNum(pm.share * 100)}% do mês pelo ritmo do ano passado${t.ritmo == null ? "" : t.ritmo >= 1 ? " · à frente" : ` · atrás ${fmt(t.esperado - t.real)}`}`} cor={corRitmo(t.ritmo)} />}
        {pm.status === "atual" && t.tend != null && <Mini rotulo="Tendência de fechamento" valor={fmt(t.tend)} valor2={t2 && t2.tend != null ? fmt2(t2.tend) : null} cor={corTend(t.tendPct)} nota={`${fmtNum(t.tendPct * 100)}% do plano se o mês seguir o ritmo do ano passado${t.tend < t.plano ? ` · faltariam ${fmt(t.plano - t.tend)}` : ""}`} />}
        <Mini rotulo="Falta vender" valor={fmt(t.falta)} valor2={t2 && fmt2(t2.falta)} nota={pm.status === "fechado" ? (t.falta > 0 ? "mês fechado abaixo do plano" : "plano atingido") : `em ${pm.diasRest} dias úteis`} />
        {pm.status !== "fechado" && <Mini rotulo="Necessário por dia útil" valor={t.porDia == null ? "—" : fmt(t.porDia)} valor2={t2 && t2.porDia != null ? fmt2(t2.porDia) : null} cor="#fff" nota={pm.status === "atual" && t.porDia != null ? `vs plano original ${fmt(t.plano / (pm.diasUteisMes || 1))}/dia` : ""} />}
      </div>
      {pm.status !== "futuro" && pm.curva && pm.curva.length > 0 && (
        <div style={{ margin: "6px 0 14px" }}>
          <div style={{ color: "#fff", fontSize: 14, fontWeight: 700, marginBottom: 2 }}>Curva do mês · % do plano de {rotMes(pm.mes)}</div>
          <div style={{ color: CINZA, fontSize: 11, marginBottom: 6 }}>Linha tracejada = como o mês do ano passado foi acumulando (aplicado ao plano). Verde = realizado acumulado. Laranja = tendência até o fim do mês. Barras = peso de cada dia no mês ({pm.temAnoPassado ? "ano passado" : "sem dados do ano passado: distribuição linear"}). Faixas = semanas (seg a dom).</div>
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={pm.curva} margin={{ top: 18, right: 14, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#232D26" vertical={false} />
              {pm.semanas.map((w, i) => <ReferenceArea key={w.n} x1={w.ini} x2={w.fim} yAxisId="a" fill={i % 2 ? "#ffffff" : "#6EA8FE"} fillOpacity={0.05} label={{ value: `S${w.n}: ${fmtNum(w.anoPassado)}%`, position: "insideTop", fill: CINZA, fontSize: 10 }} />)}
              <XAxis dataKey="dia" tick={{ fill: CINZA, fontSize: 10 }} interval={0} tickFormatter={d => (d % 2 ? d : "")} />
              <YAxis yAxisId="a" tick={{ fill: CINZA, fontSize: 10 }} tickFormatter={v => `${v}%`} domain={[0, dataMax => Math.max(110, Math.ceil(dataMax / 10) * 10)]} width={40} />
              <YAxis yAxisId="b" orientation="right" hide domain={[0, dataMax => dataMax * 4]} />
              <Tooltip contentStyle={{ background: "#0F1812", border: "1px solid #2E3831", fontSize: 12 }} labelFormatter={d => { const c = pm.curva[d - 1]; return `Dia ${d}${c ? ` (${({ d: "dom", s: "seg", t: "ter", q: "qua" })[c.semana] || ""})` : ""}`; }} formatter={(v, n) => [v == null ? "—" : `${fmtNum(v, 1)}%`, n]} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine yAxisId="a" y={100} stroke="#6EA8FE" strokeDasharray="4 4" label={{ value: "Plano 100%", fill: "#6EA8FE", fontSize: 10, position: "insideTopLeft" }} />
              <Bar yAxisId="b" dataKey="diaAnoPassado" name="Peso do dia (ano passado)" fill="#3A4A40" />
              <Bar yAxisId="b" dataKey="diaRealizado" name="Dia realizado (% do plano)" fill="#3FAE5F" fillOpacity={0.55} />
              <Line yAxisId="a" dataKey="esperado" name="Esperado acumulado" stroke={OURO} strokeDasharray="5 4" dot={false} strokeWidth={2} />
              <Line yAxisId="a" dataKey="realizado" name="Realizado acumulado" stroke={VERDE} dot={false} strokeWidth={3} connectNulls={false} />
              <Line yAxisId="a" dataKey="tendencia" name="Tendência" stroke="#F0883E" strokeDasharray="2 3" dot={false} strokeWidth={2} connectNulls={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
            {pm.semanas.map(w => (
              <div key={w.n} style={{ flex: "1 1 120px", background: "#0F1812", border: `1px solid ${w.parcial ? OURO : "#2E3831"}`, borderRadius: 8, padding: "6px 10px", fontSize: 11, color: "#ddd" }}>
                <div style={{ color: OURO, fontWeight: 700 }}>Semana {w.n} · dias {w.ini}–{w.fim}{w.parcial ? " (em andamento)" : ""}</div>
                <div>Ano passado: <b>{fmtNum(w.anoPassado)}%</b> do mês</div>
                <div>Este ano: {w.realPct == null ? "—" : <b style={{ color: w.fechada ? corTend(w.anoPassado > 0 ? w.realPct / w.anoPassado : null) : "#ddd" }}>{fmtNum(w.realPct)}% do plano</b>}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr>
            <th style={{ ...th, textAlign: "left" }}>Embalagem / produto</th><th style={th}></th><th style={th}>Plano</th><th style={th}>Realizado</th><th style={th} title="Quanto do plano já deveria ter saído, pelo ritmo do mesmo mês do ano anterior">Esperado até ontem</th><th style={th} title="Em cima: % do plano do mês inteiro já realizado. Embaixo: % do plano até hoje (realizado ÷ esperado até ontem)">% do plano</th><th style={th} title="Se o resto do mês seguir o ritmo do ano passado: realizado ÷ % do mês já decorrido">Tendência de fechamento</th><th style={th}>Falta vender</th><th style={th}>Necessário / dia útil</th>
          </tr></thead>
          <tbody>
            {pm.grupos.map(g => [linha(g, 1, g.nome), ...(abertos[g.nome] ? g.prods.map(x => linha(x, 2, g.nome + x.nome)) : [])])}
            {linha(t, 0, "total")}
          </tbody>
        </table>
      </div>
      <div style={{ color: CINZA, fontSize: 11, marginTop: 6 }}>Clique na embalagem para ver os produtos. Cor: verde = no ritmo ou à frente; amarelo = até 10% atrás; vermelho = mais de 10% atrás do esperado. Os filtros de grupo, vendedor e cliente não se aplicam ao plano (a projeção é da empresa toda).</div>
    </div>
  );
}
