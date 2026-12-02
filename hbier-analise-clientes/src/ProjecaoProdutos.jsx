import React, { useEffect, useMemo, useState } from "react";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { carregarDiario, diarioEmCache } from "./diarioData.js";
import { calcularProjecao } from "./projecaoModelo.js";

const OURO = "#C99700", VERDE = "#3FAE5F", VERMELHO = "#E10600", CINZA = "#8a948d";
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const rotMes = ch => `${MESES[+ch.slice(5) - 1]}/${ch.slice(2, 4)}`;
const fmtNum = (v, d = 0) => (v == null || !isFinite(v) ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d }));
const painel = { background: "#15201A", border: "1px solid #2E3831", borderRadius: 10, padding: "14px 16px", marginBottom: 18 };
const th = { textAlign: "right", padding: "7px 8px", color: OURO, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.3, borderBottom: "1px solid #2E3831", whiteSpace: "nowrap" };
const td = { textAlign: "right", padding: "6px 8px", color: "#ddd", fontSize: 13, borderBottom: "1px solid #232D26", whiteSpace: "nowrap" };
const tdL = { ...td, textAlign: "left", whiteSpace: "normal" };
const pill = (on, cor = OURO) => ({ background: on ? cor : "transparent", color: on ? "#0E1510" : "#ddd", border: `1px solid ${on ? cor : "#2E3831"}`, borderRadius: 20, padding: "5px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" });
const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const pctG = g => (g == null ? "—" : `${g >= 1 ? "+" : ""}${((g - 1) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const pctE = w => (w == null ? "—" : `${(w * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);

function Cartao({ rotulo, valor, nota, cor }) {
  return (
    <div style={{ ...painel, flex: "1 1 200px", marginBottom: 0 }}>
      <div style={{ color: OURO, fontSize: 12, letterSpacing: 0.5, textTransform: "uppercase" }}>{rotulo}</div>
      <div style={{ color: cor || "#fff", fontSize: 26, fontWeight: 800, margin: "6px 0 2px" }}>{valor}</div>
      <div style={{ color: CINZA, fontSize: 12 }}>{nota}</div>
    </div>
  );
}

export default function ProjecaoProdutos({ gasUrl }) {
  const [dados, setDados] = useState(() => diarioEmCache());
  const [erro, setErro] = useState("");
  const [medida, setMedida] = useState("litros");
  const [nMeses, setNMeses] = useState(3);
  const [verTodos, setVerTodos] = useState(false);
  useEffect(() => {
    let vivo = true;
    carregarDiario(gasUrl).then(j => { if (vivo) { setDados(j); setErro(""); } }).catch(e => { if (vivo && !dados) setErro(e.message); });
    return () => { vivo = false; };
  }, [gasUrl]);

  const r = useMemo(() => (dados ? calcularProjecao({ dados, medida, nMeses, hoje: hojeSP() }) : null), [dados, medida, nMeses]);
  if (erro) return <div style={{ ...painel, color: "#f5a" }}>⚠️ {erro}</div>;
  if (!r) return <div style={{ ...painel, color: "#ddd" }}>Carregando dados do ERP…</div>;

  const fmt = v => (medida === "valor" ? `R$ ${fmtNum(v)}` : `${fmtNum(v)} L`);
  const { meta, total } = r;
  const vsBase = x => (total.base > 0 ? `${pctG(x / total.base)} vs mesmo período do ano anterior` : "");
  const nomeModelo = u => (u === "A" ? "Ano até agora" : u === "B" ? "Últimos 3 meses" : "—");
  const linhas = [...r.grupos, ...(verTodos ? r.prods : r.prods.slice(0, 15))];
  const Linha = ({ x, forte }) => (
    <tr style={forte ? { background: "#1B2A21" } : null}>
      <td style={{ ...tdL, fontWeight: forte ? 800 : 400, color: forte ? "#fff" : "#ddd" }}>{x.nome}{x.novo ? " (sem base do ano anterior)" : ""}</td>
      <td style={td}>{fmt(x.base)}</td>
      <td style={{ ...td, color: x.gA == null ? CINZA : x.gA >= 1 ? VERDE : VERMELHO }}>{pctG(x.gA)}</td>
      <td style={{ ...td, color: x.gB == null ? CINZA : x.gB >= 1 ? VERDE : VERMELHO }}>{pctG(x.gB)}</td>
      <td style={td}>{fmt(x.A)}</td>
      <td style={td}>{fmt(x.B)}</td>
      <td style={{ ...td, color: "#fff", fontWeight: 700 }}>{fmt(x.S)} <span style={{ color: OURO, fontSize: 11 }}>{x.usa === "A" ? "(ano)" : x.usa === "B" ? "(3m)" : ""}</span></td>
      <td style={td}>{pctE(x.wapeA)}</td>
      <td style={td}>{pctE(x.wapeB)}</td>
    </tr>
  );

  return (
    <div>
      <div style={painel}>
        <div style={{ color: "#fff", fontFamily: "'HB Titulo','Barlow Condensed',sans-serif", fontSize: 22, letterSpacing: 0.6, textTransform: "uppercase" }}>Projeção por produto</div>
        <div style={{ color: CINZA, fontSize: 12, margin: "4px 0 10px" }}>
          Base = mesmo mês do ano anterior × crescimento. Dois cálculos de crescimento: <b>Ano até agora</b> (acumulado do ano vs mesmo período do ano anterior) e <b>Últimos 3 meses</b> (3 meses fechados vs os mesmos meses do ano anterior). A <b>Sugerida</b> usa o que teria errado menos nos últimos {meta.K} meses.
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ color: CINZA, fontSize: 12 }}>Projetar</span>
          {[1, 2, 3, 4, 6, 12].map(n => <button key={n} style={pill(nMeses === n)} onClick={() => setNMeses(n)}>{n} {n === 1 ? "mês" : "meses"}</button>)}
          <span style={{ color: CINZA, fontSize: 12, marginLeft: 8 }}>Medida</span>
          {[["litros", "Litros"], ["valor", "R$"]].map(([id, n]) => <button key={id} style={pill(medida === id, "#7CCB92")} onClick={() => setMedida(id)}>{n}</button>)}
        </div>
        <div style={{ color: "#ddd", fontSize: 13, marginTop: 10 }}>
          Início: <b>{rotMes(meta.mesAtual)}</b> (em andamento). Já passaram <b>{meta.dPass}</b> de {meta.diasMes} dias (dados completos até {meta.cutoff.split("-").reverse().join("/")}); no ano passado esses dias foram <b>{fmtNum(meta.share * 100, 1)}%</b> do mês. O realizado do mês ({fmt(meta.realizado)}) é somado ao que falta vender (previsão × {fmtNum((1 - meta.share) * 100, 1)}%).
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
        <Cartao rotulo={`Sugerida · ${nomeModelo(total.usa)}`} valor={fmt(total.S)} cor={VERDE} nota={vsBase(total.S)} />
        <Cartao rotulo="Ano até agora" valor={fmt(total.A)} nota={`crescimento ${pctG(total.gA)} · erro histórico ${pctE(total.wapeA)}`} />
        <Cartao rotulo="Últimos 3 meses" valor={fmt(total.B)} nota={`crescimento ${pctG(total.gB)} · erro histórico ${pctE(total.wapeB)}`} />
        <Cartao rotulo="Base ano anterior" valor={fmt(total.base)} nota={`mesmo período (${rotMes(r.meses[0])}${r.meses.length > 1 ? " a " + rotMes(r.meses[r.meses.length - 1]) : ""})`} />
      </div>

      <div style={painel}>
        <div style={{ color: "#fff", fontFamily: "'HB Titulo','Barlow Condensed',sans-serif", fontSize: 20, textTransform: "uppercase" }}>Mês a mês</div>
        <div style={{ width: "100%", height: 320, marginTop: 8 }}>
          <ResponsiveContainer>
            <ComposedChart data={r.grafico.map(g => ({ ...g, rot: rotMes(g.mes) }))} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
              <CartesianGrid stroke="#2E3831" strokeDasharray="3 3" />
              <XAxis dataKey="rot" stroke="#8a948d" fontSize={12} />
              <YAxis stroke="#8a948d" fontSize={12} tickFormatter={v => (medida === "valor" ? `R$${fmtNum(v / 1000)}k` : v >= 1000 ? `${fmtNum(v / 1000, 1)}k` : fmtNum(v))} />
              <Tooltip formatter={(v, n) => [v == null ? "—" : fmt(v), n]} contentStyle={{ background: "#0E1510", border: "1px solid #2E3831", color: "#fff" }} />
              <Legend />
              <Bar dataKey="ano25" name="Base (ano anterior)" fill="#4a5a50" />
              <Bar dataKey="realizado" name="Realizado até agora" fill={VERDE} />
              <Line dataKey="A" name="Ano até agora" stroke="#7CCB92" strokeWidth={2} strokeDasharray="5 4" />
              <Line dataKey="B" name="Últimos 3 meses" stroke="#6EA8FE" strokeWidth={2} strokeDasharray="5 4" />
              <Line dataKey="S" name="Sugerida" stroke={OURO} strokeWidth={3} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={painel}>
        <div style={{ color: "#fff", fontFamily: "'HB Titulo','Barlow Condensed',sans-serif", fontSize: 20, textTransform: "uppercase" }}>Por embalagem e por produto</div>
        <div style={{ color: CINZA, fontSize: 12, margin: "4px 0 8px" }}>Soma do período projetado. "Erro" = quanto cada cálculo teria errado nos últimos {meta.K} meses (menor = mais fiel). Produtos sem base no ano anterior usam a média dos últimos 3 meses.</div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>
              <th style={{ ...th, textAlign: "left" }}>Produto</th><th style={th}>Base ano ant.</th><th style={th}>Cresc. ano</th><th style={th}>Cresc. 3m</th>
              <th style={th}>Prev. ano</th><th style={th}>Prev. 3m</th><th style={th}>Sugerida</th><th style={th}>Erro ano</th><th style={th}>Erro 3m</th>
            </tr></thead>
            <tbody>
              <Linha x={total} forte />
              {r.grupos.map(g => <Linha key={g.nome} x={g} forte />)}
              {(verTodos ? r.prods : r.prods.slice(0, 15)).map(p => <Linha key={p.nome} x={p} />)}
            </tbody>
          </table>
        </div>
        {r.prods.length > 15 && <button style={{ ...pill(false), marginTop: 10 }} onClick={() => setVerTodos(v => !v)}>{verTodos ? "Mostrar só os 15 maiores" : `Ver todos os ${r.prods.length} produtos`}</button>}
      </div>
      <div style={{ color: CINZA, fontSize: 12, marginBottom: 18 }}>É uma estimativa estatística, não garantia: não considera promoções, eventos, clima ou novos clientes específicos. Limites: o crescimento é travado entre -80% e +200%.</div>
    </div>
  );
}
