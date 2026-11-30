import React, { useMemo, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";

/*
  Mix por tipo de embalagem — % de faturamento e de litros: Barril (chope), PET 2L / 1L / 500ml / outros, Outros (garrafa, lata…).
  Visão "Envasados × Barril": envasados = PET + garrafa + lata.
*/
const OURO = "#C99700", VERDE = "#3FAE5F";
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const TIPOS = [
  { id: "barril", nome: "Barril (chope)", cor: "#C99700", env: false },
  { id: "pet2", nome: "PET 2L", cor: "#025F1D", env: true },
  { id: "pet1", nome: "PET 1L", cor: "#3FAE5F", env: true },
  { id: "pet05", nome: "PET 500ml", cor: "#7CCB92", env: true },
  { id: "petx", nome: "PET (outros)", cor: "#A8D5B5", env: true },
  { id: "outros", nome: "Garrafa / lata / outros", cor: "#E6E0CC", env: true },
];
const GRUPOS = [{ id: "barril", nome: "Barril", cor: "#C99700" }, { id: "env", nome: "Envasados (PET + garrafa + lata)", cor: "#3FAE5F" }];

function tipoDoProduto(nome) {
  const n = (nome || "").trim().toUpperCase();
  if (n.startsWith("CHOPE")) return "barril";
  if (n.startsWith("PET")) {
    if (/500\s*ML/.test(n)) return "pet05";
    if (/\b2\s*L\b/.test(n)) return "pet2";
    if (/\b1\s*L\b/.test(n)) return "pet1";
    return "petx";
  }
  return "outros";
}
const pad2 = n => String(n).padStart(2, "0");
const labelMes = ch => `${MESES[+ch.slice(5, 7) - 1]}/${ch.slice(2, 4)}`;
const fmtPct = (v, d = 1) => (v == null || !isFinite(v) ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: d })}%`);
const fmtMoeda = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const fmtL = v => `${Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} L`;
function somaMeses(ch, k) { const [a, m] = ch.split("-").map(Number); const t = a * 12 + (m - 1) + k; return `${Math.floor(t / 12)}-${pad2((t % 12) + 1)}`; }

const painel = { background: "#15201A", border: "1px solid #2E3831", borderRadius: 10, padding: "14px 16px", marginBottom: 20 };
const th = { textAlign: "right", padding: "7px 8px", color: OURO, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.3, borderBottom: "1px solid #2E3831", whiteSpace: "nowrap", background: "#111812" };
const td = { textAlign: "right", padding: "6px 8px", color: "#ddd", fontSize: 13, borderBottom: "1px solid #232D26", whiteSpace: "nowrap" };
const tdL = { ...td, textAlign: "left" };
const btn = { background: "transparent", border: "1px solid #444", color: OURO, borderRadius: 6, padding: "6px 12px", fontSize: 12, cursor: "pointer", fontWeight: 600 };
const pill = (on, cor = OURO) => ({ background: on ? cor : "transparent", color: on ? "#0E1510" : "#bbb", border: `1px solid ${on ? cor : "#444"}`, borderRadius: 16, padding: "4px 12px", fontSize: 12, cursor: "pointer", fontWeight: 700 });
const sel = { background: "#0E1510", color: "#fff", border: "1px solid #444", borderRadius: 6, padding: "6px 8px", fontSize: 13 };

async function baixarExcel(abas) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  abas.forEach(a => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a.linhas), a.nome.slice(0, 31)));
  XLSX.writeFile(wb, `HBier_Mix_Embalagem_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export default function MixEmbalagem({ produtosDados, produtosNomes, produtosPeriodos, chaveMesAtual }) {
  const [visao, setVisao] = useState("grupos"); // grupos (envasados x barril) | detalhe
  const [medida, setMedida] = useState("fat");  // fat | lit
  const periodos = produtosPeriodos || [];
  const ultimoFechado = useMemo(() => {
    const ult = periodos[periodos.length - 1];
    return ult === chaveMesAtual ? periodos[periodos.length - 2] : ult;
  }, [periodos, chaveMesAtual]);
  const [ini, setIni] = useState(() => (ultimoFechado ? somaMeses(ultimoFechado, -11) : ""));
  const [fim, setFim] = useState(() => periodos[periodos.length - 1] || "");

  const itens = visao === "grupos" ? GRUPOS : TIPOS;
  const idDe = nome => { const t = tipoDoProduto(nome); return visao === "grupos" ? (t === "barril" ? "barril" : "env") : t; };

  // mapa mês -> { id: {fat, lit} }
  const porMes = useMemo(() => {
    const m = {};
    for (const nome of produtosNomes) {
      const id = idDe(nome);
      for (const r of produtosDados[nome] || []) {
        const o = m[r.chave] || (m[r.chave] = {});
        const c = o[id] || (o[id] = { fat: 0, lit: 0 });
        c.fat += r.faturamento; c.lit += r.litros;
      }
    }
    return m;
  }, [produtosNomes, produtosDados, visao]); // eslint-disable-line react-hooks/exhaustive-deps

  const somaIntervalo = (a, b) => {
    const t = {}; let tot = { fat: 0, lit: 0 };
    Object.keys(porMes).filter(c => c >= a && c <= b).forEach(c => {
      Object.entries(porMes[c]).forEach(([id, v]) => { const o = t[id] || (t[id] = { fat: 0, lit: 0 }); o.fat += v.fat; o.lit += v.lit; tot.fat += v.fat; tot.lit += v.lit; });
    });
    return { t, tot };
  };
  const val = (o, id) => (o.t[id] ? o.t[id][medida] : 0);
  const pct = (o, id) => (o.tot[medida] > 0 ? val(o, id) / o.tot[medida] : null);

  const meses = useMemo(() => { const out = []; let c = ini; let g = 0; while (c && c <= fim && g++ < 200) { out.push(c); c = somaMeses(c, 1); } return out; }, [ini, fim]);
  const grafico = meses.map(c => {
    const o = somaIntervalo(c, c); const row = { mes: labelMes(c) + (c === chaveMesAtual ? "*" : "") };
    itens.forEach(i => { const p = pct(o, i.id); row[i.nome] = p == null ? 0 : Math.round(p * 1000) / 10; });
    return row;
  });

  const anoRef = (ultimoFechado || fim).slice(0, 4);
  const linhasPeriodo = [];
  if (ultimoFechado) {
    linhasPeriodo.push([`Último mês fechado (${labelMes(ultimoFechado)})`, somaIntervalo(ultimoFechado, ultimoFechado)]);
    linhasPeriodo.push([`Acumulado ${anoRef} (jan–${MESES[+ultimoFechado.slice(5, 7) - 1].toLowerCase()})`, somaIntervalo(`${anoRef}-01`, ultimoFechado)]);
    linhasPeriodo.push([`Mesmo período de ${+anoRef - 1}`, somaIntervalo(`${+anoRef - 1}-01`, `${+anoRef - 1}-${ultimoFechado.slice(5, 7)}`)]);
    linhasPeriodo.push(["Últimos 12 meses fechados", somaIntervalo(somaMeses(ultimoFechado, -11), ultimoFechado)]);
  }
  if (chaveMesAtual && periodos.includes(chaveMesAtual)) linhasPeriodo.push([`${labelMes(chaveMesAtual)} (em andamento)`, somaIntervalo(chaveMesAtual, chaveMesAtual)]);
  linhasPeriodo.push([`Período do gráfico (${ini ? labelMes(ini) : ""} a ${fim ? labelMes(fim) : ""})`, somaIntervalo(ini, fim)]);

  // média mensal do período do gráfico: média dos % de cada mês e média mensal do valor (só meses fechados com venda)
  const mesesMedia = meses.filter(c => c !== chaveMesAtual && somaIntervalo(c, c).tot[medida] > 0);
  const media = (() => {
    const n = mesesMedia.length; const r = { n, pct: {}, val: {}, tot: 0 };
    itens.forEach(i => { r.pct[i.id] = 0; r.val[i.id] = 0; });
    mesesMedia.forEach(c => { const o = somaIntervalo(c, c); itens.forEach(i => { r.pct[i.id] += (pct(o, i.id) || 0) / n; r.val[i.id] += val(o, i.id) / n; }); r.tot += o.tot[medida] / n; });
    return r;
  })();

  const unidade = medida === "fat" ? "faturamento" : "litros";
  const fmtV = v => (medida === "fat" ? fmtMoeda(v) : fmtL(v));

  function exportar() {
    baixarExcel([
      { nome: "Resumo", linhas: [["Período", ...itens.flatMap(i => [`${i.nome} (R$)`, `${i.nome} (L)`, `${i.nome} % fat.`, `${i.nome} % litros`]), "Total (R$)", "Total (L)"],
        ...linhasPeriodo.map(([rot, o]) => [rot, ...itens.flatMap(i => { const t = o.t[i.id] || { fat: 0, lit: 0 }; return [Math.round(t.fat), Math.round(t.lit), o.tot.fat ? t.fat / o.tot.fat : "", o.tot.lit ? t.lit / o.tot.lit : ""]; }), Math.round(o.tot.fat), Math.round(o.tot.lit)]),
        ...(media.n ? [[`Média mensal (${media.n} meses fechados, ${unidade})`, ...itens.flatMap(i => ["", "", "", ""].map((_, k) => (k === (medida === "fat" ? 0 : 1) ? Math.round(media.val[i.id]) : k === (medida === "fat" ? 2 : 3) ? media.pct[i.id] : ""))), medida === "fat" ? Math.round(media.tot) : "", medida === "lit" ? Math.round(media.tot) : ""]] : [])] },
      { nome: "Mês a mês", linhas: [["Mês", ...itens.flatMap(i => [`${i.nome} (R$)`, `${i.nome} (L)`, `${i.nome} % fat.`, `${i.nome} % litros`]), "Total (R$)", "Total (L)"],
        ...meses.map(c => { const o = somaIntervalo(c, c); return [labelMes(c), ...itens.flatMap(i => { const t = o.t[i.id] || { fat: 0, lit: 0 }; return [Math.round(t.fat), Math.round(t.lit), o.tot.fat ? t.fat / o.tot.fat : "", o.tot.lit ? t.lit / o.tot.lit : ""]; }), Math.round(o.tot.fat), Math.round(o.tot.lit)]; })] },
    ]);
  }

  if (!periodos.length) return null;
  return (
    <div style={painel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ color: "#fff", fontFamily: "'HB Titulo','Barlow Condensed',sans-serif", fontSize: 22, letterSpacing: 0.6, textTransform: "uppercase" }}>Mix por tipo de embalagem</div>
        <button style={btn} onClick={exportar}>📊 Exportar Excel</button>
      </div>
      <div style={{ color: "#8a948d", fontSize: 12, margin: "2px 0 12px" }}>
        % de cada tipo no total vendido. Envasados = PET + garrafa + lata; barril = chope. Todos os produtos entram (independe do filtro de embalagem abaixo). * mês em andamento.
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}><span style={{ color: "#8a948d", fontSize: 12 }}>Visão</span>
          <button style={pill(visao === "grupos")} onClick={() => setVisao("grupos")}>Envasados × Barril</button>
          <button style={pill(visao === "detalhe")} onClick={() => setVisao("detalhe")}>Detalhado (PET 2L, 1L, 500ml…)</button></div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}><span style={{ color: "#8a948d", fontSize: 12 }}>Medida</span>
          <button style={pill(medida === "fat", VERDE)} onClick={() => setMedida("fat")}>Faturamento</button>
          <button style={pill(medida === "lit", VERDE)} onClick={() => setMedida("lit")}>Litros</button></div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span style={{ color: "#8a948d", fontSize: 12 }}>De</span>
          <select style={sel} value={ini} onChange={e => setIni(e.target.value)}>{periodos.map(c => <option key={c} value={c}>{labelMes(c)}</option>)}</select>
          <span style={{ color: "#8a948d", fontSize: 12 }}>até</span>
          <select style={sel} value={fim} onChange={e => setFim(e.target.value)}>{periodos.map(c => <option key={c} value={c}>{labelMes(c)}</option>)}</select>
        </div>
      </div>

      <div style={{ overflowX: "auto", marginBottom: 16 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={{ ...th, textAlign: "left" }}>Período ({unidade})</th>{itens.map(i => <th key={i.id} style={{ ...th, color: i.cor }}>{i.nome}</th>)}<th style={th}>Total</th></tr></thead>
          <tbody>
            {linhasPeriodo.map(([rot, o]) => (
              <tr key={rot}>
                <td style={tdL}>{rot}</td>
                {itens.map(i => <td key={i.id} style={td}><strong style={{ color: "#fff" }}>{fmtPct(pct(o, i.id))}</strong> <span style={{ color: "#8a948d", fontSize: 11 }}>{fmtV(val(o, i.id))}</span></td>)}
                <td style={td}>{fmtV(o.tot[medida])}</td>
              </tr>
            ))}
            {media.n > 0 && (
              <tr style={{ background: "rgba(201,151,0,0.10)" }}>
                <td style={{ ...tdL, color: OURO, fontWeight: 700, borderTop: "2px solid #444" }}>Média mensal ({media.n} meses fechados do gráfico)</td>
                {itens.map(i => <td key={i.id} style={{ ...td, borderTop: "2px solid #444" }}><strong style={{ color: "#fff" }}>{fmtPct(media.pct[i.id])}</strong> <span style={{ color: "#8a948d", fontSize: 11 }}>{fmtV(media.val[i.id])}</span></td>)}
                <td style={{ ...td, borderTop: "2px solid #444", fontWeight: 700 }}>{fmtV(media.tot)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div style={{ width: "100%", height: 340 }}>
        <ResponsiveContainer>
          <BarChart data={grafico} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
            <CartesianGrid stroke="#2E3831" strokeDasharray="3 3" />
            <XAxis dataKey="mes" stroke="#8a948d" tick={{ fontSize: 11 }} />
            <YAxis stroke="#8a948d" tick={{ fontSize: 11 }} tickFormatter={v => `${v}%`} domain={[0, 100]} width={44} />
            <Tooltip contentStyle={{ background: "#0E1510", border: "1px solid #2E3831", color: "#fff" }} formatter={(v, n) => [`${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`, n]} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {itens.map(i => <Bar key={i.id} dataKey={i.nome} stackId="a" fill={i.cor} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
