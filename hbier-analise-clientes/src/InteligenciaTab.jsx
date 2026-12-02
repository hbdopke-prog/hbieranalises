import React, { useEffect, useMemo, useState } from "react";
import { carregarDiario, diarioEmCache } from "./diarioData.js";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";

/*
  Aba INTELIGÊNCIA — clientes em risco (churn), curva ABC/concentração, ticket e frequência, visão por vendedor.
  Fonte: os mesmos dados diários do ERP da aba Diário (doGet?diario=1). Nada novo no Apps Script.
*/
const OURO = "#C99700", VERDE = "#3FAE5F", VERMELHO = "#E10600", LARANJA = "#E8892B", CINZA = "#8a948d";
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const pad2 = n => String(n).padStart(2, "0");
const fmtMoeda = v => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }));
const fmtNum = (v, d = 0) => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: d }));
const fmtPct = (v, d = 1) => (v == null || !isFinite(v) ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: d })}%`);
const fmtDelta = v => (v == null || !isFinite(v) ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const semAcento = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const toD = iso => { const [a, m, d] = iso.split("-").map(Number); return Date.UTC(a, m - 1, d); };
const diasEntre = (a, b) => Math.round((toD(b) - toD(a)) / 864e5);
const dataBR = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const rotMes = ch => `${MESES[+ch.slice(5, 7) - 1]}/${ch.slice(2, 4)}`;
const mesAnterior = (ch, n) => { const [a, m] = ch.split("-").map(Number); const t = a * 12 + (m - 1) - n; return `${Math.floor(t / 12)}-${pad2((t % 12) + 1)}`; };
function famDoGrupo(g) {
  const n = String(g || "").trim().toUpperCase();
  if (!n) return "Sem grupo";
  if (n.includes("ONLINE")) return "Online";
  return n.replace(/^[\d.]+\s*/, "") || n;
}
const mediana = arr => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

const painel = { background: "#15201A", border: "1px solid #2E3831", borderRadius: 10, padding: "14px 16px", marginBottom: 18 };
const th = { textAlign: "right", padding: "7px 8px", color: OURO, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.3, borderBottom: "1px solid #2E3831", whiteSpace: "nowrap", background: "#111812", position: "sticky", top: 0 };
const thL = { ...th, textAlign: "left" };
const td = { textAlign: "right", padding: "6px 8px", color: "#ddd", fontSize: 13, borderBottom: "1px solid #232D26", whiteSpace: "nowrap" };
const tdL = { ...td, textAlign: "left" };
const btn = { background: "transparent", border: "1px solid #444", color: OURO, borderRadius: 6, padding: "6px 12px", fontSize: 12, cursor: "pointer", fontWeight: 600 };
const inp = { background: "#0E1510", color: "#fff", border: "1px solid #444", borderRadius: 6, padding: "6px 8px", fontSize: 13 };
const pill = (on, cor = OURO) => ({ background: on ? cor : "transparent", color: on ? "#0E1510" : "#bbb", border: `1px solid ${on ? cor : "#444"}`, borderRadius: 16, padding: "4px 12px", fontSize: 12, cursor: "pointer", fontWeight: 700 });

function Secao({ titulo, sub, children, direita }) {
  return (
    <div style={painel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ color: "#fff", fontFamily: "'HB Titulo','Barlow Condensed',sans-serif", fontSize: 22, letterSpacing: 0.6, textTransform: "uppercase" }}>{titulo}</div>
        {direita}
      </div>
      {sub ? <div style={{ color: CINZA, fontSize: 12, margin: "2px 0 12px" }}>{sub}</div> : <div style={{ height: 10 }} />}
      {children}
    </div>
  );
}
function Cartao({ rotulo, valor, nota, cor }) {
  return (
    <div style={{ background: "#15201A", borderRadius: 10, padding: "14px 16px", flex: "1 1 160px", minWidth: 160, border: "1px solid #2E3831" }}>
      <div style={{ color: OURO, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>{rotulo}</div>
      <div style={{ color: cor || "#fff", fontSize: 24, fontWeight: 800 }}>{valor}</div>
      {nota && <div style={{ color: CINZA, fontSize: 12, marginTop: 4 }}>{nota}</div>}
    </div>
  );
}
async function baixarExcel(nome, abas) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  abas.forEach(a => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a.linhas), a.nome.slice(0, 31)));
  XLSX.writeFile(wb, `${nome}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
const Tabela = ({ children, altura = 460 }) => <div style={{ overflow: "auto", maxHeight: altura }}><table style={{ borderCollapse: "collapse", width: "100%" }}>{children}</table></div>;

// ---------- cálculo base: um passe sobre as linhas ----------
function preparar(d) {
  const nC = d.clientes.length;
  const dias = Array.from({ length: nC }, () => new Map()); // iso -> {v, p}
  const porVend = Array.from({ length: nC }, () => ({})); // idxVend -> valor
  const meses = {}; // "YYYY-MM" -> { valor, ped, cli:Map idx->valor }
  for (const l of d.linhas) {
    const [iso, ci, , vi, , , valor, ped] = l;
    let m = dias[ci].get(iso); if (!m) { m = { v: 0, p: 0 }; dias[ci].set(iso, m); }
    m.v += valor; m.p += ped || 0;
    porVend[ci][vi] = (porVend[ci][vi] || 0) + valor;
    const mk = iso.slice(0, 7);
    let M = meses[mk]; if (!M) { M = { valor: 0, ped: 0, cli: new Map() }; meses[mk] = M; }
    M.valor += valor; M.ped += ped || 0;
    M.cli.set(ci, (M.cli.get(ci) || 0) + valor);
  }
  const vendDom = porVend.map(o => { let b = -1, bv = -Infinity; for (const k of Object.keys(o)) if (o[k] > bv) { bv = o[k]; b = +k; } return b; });
  return { dias, vendDom, meses };
}

export default function InteligenciaTab({ gasUrl, contexto, usuario, senha }) {
  const [dados, setDados] = useState(() => diarioEmCache());
  const [erro, setErro] = useState("");
  const [vis, setVis] = useState("risco");
  useEffect(() => {
    let vivo = true;
    const local = diarioEmCache();
    carregarDiario(gasUrl).then(j => { if (vivo) setDados(j); })
      .catch(e => { if (vivo && !local) setErro(e.message || "Falha ao buscar os dados do ERP."); });
    return () => { vivo = false; };
  }, [gasUrl]);

  const base = useMemo(() => (dados && dados.linhas.length ? preparar(dados) : null), [dados]);
  if (erro) return <div style={{ ...painel, color: "#ffb4a8" }}>⚠️ {erro}</div>;
  if (!dados) return <div style={{ color: "#aaa", padding: 20 }}>Carregando dados do ERP… (a primeira vez pode levar até ~30 segundos)</div>;
  if (!base) return <div style={{ ...painel, color: "#ddd" }}>Ainda não há dados do ERP.</div>;
  const ate = dados.ate || dados.linhas[dados.linhas.length - 1][0];

  const VIS = [["risco", "⚠️ Clientes em risco"], ["abc", "📊 Curva ABC"], ["ticket", "🧾 Ticket e frequência"], ["vend", "👤 Por vendedor"], ["margem", "💰 Margem"], ["conf", "✅ Conferência ERP × BI"], ["acessos", "🔐 Quem acessou"]];
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {VIS.map(([id, nome]) => <button key={id} style={pill(vis === id)} onClick={() => setVis(id)}>{nome}</button>)}
        <span style={{ color: CINZA, fontSize: 12, alignSelf: "center", marginLeft: 6 }}>Dados do ERP até {dataBR(ate)}{dados._carregadoEm ? ` · carregado às ${new Date(dados._carregadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : " · do cache do navegador (atualizando…)"}</span>
      </div>
      {vis === "risco" && <Risco dados={dados} base={base} ate={ate} />}
      {vis === "abc" && <Abc dados={dados} base={base} ate={ate} />}
      {vis === "ticket" && <Ticket dados={dados} base={base} ate={ate} />}
      {vis === "vend" && <PorVendedor dados={dados} base={base} ate={ate} />}
      {vis === "margem" && <Margem dados={dados} base={base} ate={ate} gasUrl={gasUrl} usuario={usuario} senha={senha} />}
      {vis === "acessos" && <Acessos gasUrl={gasUrl} usuario={usuario} senha={senha} />}
      {vis === "conf" && <Conferencia base={base} ate={ate} contexto={contexto} />}
    </div>
  );
}

// ---------- 1) clientes em risco ----------
function calcRisco(dados, base, ate) {
  const lim12 = `${+ate.slice(0, 4) - 1}${ate.slice(4)}`;
  const out = [];
  dados.clientes.forEach((c, ci) => {
    const mp = base.dias[ci]; if (!mp.size) return;
    if (/EVENTO/.test(famDoGrupo(c[2]))) return; // clientes de eventos são sazonais: nunca entram como "em risco/perdido"
    const datas = [...mp.keys()].sort();
    if (datas.length < 3) return; // sem histórico suficiente para saber o ritmo
    const gaps = []; for (let i = 1; i < datas.length; i++) gaps.push(diasEntre(datas[i - 1], datas[i]));
    const rec = gaps.slice(-8); // ritmo recente
    const ritmo = Math.max(1, mediana(rec));
    const ultima = datas[datas.length - 1];
    const desde = diasEntre(ultima, ate);
    const razao = desde / ritmo;
    let v12 = 0, p12 = 0; for (const [iso, m] of mp) if (iso > lim12) { v12 += m.v; p12 += m.p; }
    if (v12 <= 0) return;
    const status = desde > 180 ? "Perdido" : razao >= 2.5 ? "Crítico" : razao >= 1.5 ? "Atenção" : "Ok";
    if (status === "Ok") return;
    out.push({ ci, nome: c[1], grupo: famDoGrupo(c[2]), vend: base.vendDom[ci] >= 0 ? dados.vendedores[base.vendDom[ci]] : "—", ritmo, ultima, desde, razao, v12, mensal: v12 / 12, ped12: p12, status });
  });
  return out.sort((a, b) => b.v12 - a.v12);
}
const COR_STATUS = { Atenção: LARANJA, Crítico: VERMELHO, Perdido: CINZA };
function Risco({ dados, base, ate }) {
  const todos = useMemo(() => calcRisco(dados, base, ate), [dados, base, ate]);
  const [status, setStatus] = useState(["Atenção", "Crítico"]);
  const [vend, setVend] = useState("");
  const [grupo, setGrupo] = useState("");
  const [minV, setMinV] = useState(0);
  const [busca, setBusca] = useState("");
  const vendedores = useMemo(() => [...new Set(todos.map(o => o.vend))].sort(), [todos]);
  const grupos = useMemo(() => [...new Set(todos.map(o => o.grupo))].sort(), [todos]);
  const lista = useMemo(() => todos.filter(o => status.includes(o.status) && (!vend || o.vend === vend) && (!grupo || o.grupo === grupo) && o.v12 >= minV && (!busca || semAcento(o.nome).includes(semAcento(busca)))), [todos, status, vend, grupo, minV, busca]);
  const soma = lista.reduce((s, o) => s + o.mensal, 0);
  const porStatus = s => todos.filter(o => o.status === s);
  const tog = s => setStatus(status.includes(s) ? status.filter(x => x !== s) : [...status, s]);
  const porVend = useMemo(() => { const m = {}; for (const o of lista) { m[o.vend] = m[o.vend] || { n: 0, v: 0 }; m[o.vend].n++; m[o.vend].v += o.mensal; } return Object.entries(m).sort((a, b) => b[1].v - a[1].v); }, [lista]);
  function exportar() {
    baixarExcel("HBier_Clientes_em_Risco", [{ nome: "Clientes em risco", linhas: [["Cliente", "Grupo", "Vendedor", "Status", "Última compra", "Dias sem comprar", "Ritmo normal (dias)", "Vezes o ritmo", "Faturamento 12m (R$)", "Média mensal (R$)"], ...lista.map(o => [o.nome, o.grupo, o.vend, o.status, dataBR(o.ultima), o.desde, o.ritmo, +o.razao.toFixed(1), o.v12, o.mensal])] }]);
  }
  return (
    <div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <Cartao rotulo="Em atenção" valor={porStatus("Atenção").length} nota="1,5× a 2,5× o intervalo normal" cor={LARANJA} />
        <Cartao rotulo="Críticos" valor={porStatus("Crítico").length} nota="mais de 2,5× o intervalo normal" cor={VERMELHO} />
        <Cartao rotulo="Perdidos" valor={porStatus("Perdido").length} nota="mais de 180 dias sem comprar" cor={CINZA} />
        <Cartao rotulo="Receita mensal em jogo" valor={fmtMoeda(soma)} nota={`${lista.length} clientes no filtro (média 12 meses)`} />
      </div>
      <Secao titulo="Clientes em risco" sub="Compara há quantos dias o cliente não compra com o intervalo normal entre as compras dele (mediana das últimas 8). Só entram clientes com 3+ dias de compra e faturamento nos últimos 12 meses. Clientes dos grupos de eventos ficam de fora, porque compram por temporada." direita={<button style={btn} onClick={exportar}>📊 Exportar Excel</button>}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 12 }}>
          {["Atenção", "Crítico", "Perdido"].map(s => <button key={s} style={pill(status.includes(s), COR_STATUS[s])} onClick={() => tog(s)}>{s}</button>)}
          <select style={inp} value={vend} onChange={e => setVend(e.target.value)}><option value="">Todos os vendedores</option>{vendedores.map(v => <option key={v} value={v}>{v}</option>)}</select>
          <select style={inp} value={grupo} onChange={e => setGrupo(e.target.value)}><option value="">Todos os grupos</option>{grupos.map(v => <option key={v} value={v}>{v}</option>)}</select>
          <select style={inp} value={minV} onChange={e => setMinV(+e.target.value)}>
            <option value={0}>Qualquer valor</option><option value={5000}>12m ≥ R$ 5 mil</option><option value={20000}>12m ≥ R$ 20 mil</option><option value={50000}>12m ≥ R$ 50 mil</option>
          </select>
          <input style={{ ...inp, width: 180 }} placeholder="Buscar cliente…" value={busca} onChange={e => setBusca(e.target.value)} />
        </div>
        {porVend.length > 0 && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {porVend.map(([v, o]) => <span key={v} style={{ border: "1px solid #2E3831", borderRadius: 8, padding: "4px 10px", fontSize: 12, color: "#ddd" }}><b style={{ color: OURO }}>{v}</b>: {o.n} clientes · {fmtMoeda(o.v)}/mês</span>)}
        </div>}
        <Tabela>
          <thead><tr><th style={thL}>Cliente</th><th style={thL}>Grupo</th><th style={thL}>Vendedor</th><th style={thL}>Status</th><th style={th}>Última compra</th><th style={th}>Dias sem comprar</th><th style={th}>Ritmo normal</th><th style={th}>Fat. 12m</th><th style={th}>Média mensal</th></tr></thead>
          <tbody>
            {lista.slice(0, 400).map(o => (
              <tr key={o.ci}>
                <td style={tdL}>{o.nome}</td><td style={tdL}>{o.grupo}</td><td style={tdL}>{o.vend}</td>
                <td style={{ ...tdL, color: COR_STATUS[o.status], fontWeight: 700 }}>{o.status}</td>
                <td style={td}>{dataBR(o.ultima)}</td><td style={td}>{o.desde}</td><td style={td}>a cada {fmtNum(o.ritmo)} d ({fmtNum(o.razao, 1)}×)</td>
                <td style={td}>{fmtMoeda(o.v12)}</td><td style={td}>{fmtMoeda(o.mensal)}</td>
              </tr>
            ))}
            {!lista.length && <tr><td style={{ ...tdL, color: CINZA }} colSpan={9}>Nenhum cliente neste filtro.</td></tr>}
          </tbody>
        </Tabela>
        {lista.length > 400 && <div style={{ color: CINZA, fontSize: 12, marginTop: 6 }}>Mostrando 400 de {lista.length}. O Excel traz todos.</div>}
      </Secao>
    </div>
  );
}

// ---------- 2) curva ABC ----------
function Abc({ dados, base, ate }) {
  const [janela, setJanela] = useState(12);
  const [busca, setBusca] = useState("");
  const mesFim = ate.slice(0, 7);
  const calc = useMemo(() => {
    const meses = Array.from({ length: janela }, (_, i) => mesAnterior(mesFim, janela - 1 - i));
    const tot = new Map();
    for (const mk of meses) { const M = base.meses[mk]; if (!M) continue; for (const [ci, v] of M.cli) tot.set(ci, (tot.get(ci) || 0) + v); }
    const rank = [...tot.entries()].filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]);
    const total = rank.reduce((s, e) => s + e[1], 0);
    let ac = 0;
    const linhas = rank.map(([ci, v], i) => { ac += v; const antes = (ac - v) / total; return { pos: i + 1, ci, nome: dados.clientes[ci][1], grupo: famDoGrupo(dados.clientes[ci][2]), vend: base.vendDom[ci] >= 0 ? dados.vendedores[base.vendDom[ci]] : "—", v, pct: v / total, acum: ac / total, cls: antes < 0.8 ? "A" : antes < 0.95 ? "B" : "C" }; });
    // concentração mensal: % do top 10 (e top 1) de cada mês dos últimos 12
    const serie = Array.from({ length: 12 }, (_, i) => mesAnterior(mesFim, 11 - i)).map(mk => {
      const M = base.meses[mk]; if (!M || !M.valor) return { mes: rotMes(mk), top10: null, top1: null };
      const v = [...M.cli.values()].sort((a, b) => b - a);
      return { mes: rotMes(mk), top10: v.slice(0, 10).reduce((s, x) => s + x, 0) / M.valor * 100, top1: v[0] / M.valor * 100 };
    });
    return { linhas, total, serie };
  }, [dados, base, janela, mesFim]);
  const cls = c => calc.linhas.filter(l => l.cls === c);
  const top10 = calc.linhas.slice(0, 10).reduce((s, l) => s + l.v, 0) / (calc.total || 1);
  const lista = calc.linhas.filter(l => !busca || semAcento(l.nome).includes(semAcento(busca)));
  const CORC = { A: VERDE, B: OURO, C: CINZA };
  function exportar() {
    baixarExcel("HBier_Curva_ABC", [{ nome: "Curva ABC", linhas: [["#", "Cliente", "Grupo", "Vendedor", "Faturamento (R$)", "% do total", "% acumulado", "Classe"], ...calc.linhas.map(l => [l.pos, l.nome, l.grupo, l.vend, l.v, l.pct, l.acum, l.cls])] }]);
  }
  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center" }}>
        <span style={{ color: CINZA, fontSize: 12 }}>Período</span>
        {[[3, "3 meses"], [6, "6 meses"], [12, "12 meses"]].map(([n, t]) => <button key={n} style={pill(janela === n)} onClick={() => setJanela(n)}>{t}</button>)}
        <span style={{ color: CINZA, fontSize: 12 }}>(meses fechados + o mês em andamento)</span>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <Cartao rotulo="Classe A" valor={cls("A").length} nota={`clientes = 80% do faturamento (${fmtPct(cls("A").length / (calc.linhas.length || 1), 0)} da base)`} cor={VERDE} />
        <Cartao rotulo="Classe B" valor={cls("B").length} nota="próximos 15%" cor={OURO} />
        <Cartao rotulo="Classe C" valor={cls("C").length} nota="últimos 5%" cor={CINZA} />
        <Cartao rotulo="Top 10 clientes" valor={fmtPct(top10)} nota={`de ${fmtMoeda(calc.total)} no período`} />
        <Cartao rotulo="Maior cliente" valor={fmtPct((calc.linhas[0] || { pct: 0 }).pct)} nota={(calc.linhas[0] || {}).nome} />
      </div>
      <Secao titulo="Concentração mês a mês" sub="Quanto do faturamento do mês veio dos 10 maiores clientes e do maior cliente. Subindo = dependência crescendo.">
        <div style={{ height: 260 }}>
          <ResponsiveContainer>
            <ComposedChart data={calc.serie}>
              <CartesianGrid stroke="#2E3831" strokeDasharray="3 3" />
              <XAxis dataKey="mes" stroke="#8a948d" fontSize={12} /><YAxis stroke="#8a948d" fontSize={12} unit="%" />
              <Tooltip contentStyle={{ background: "#0E1510", border: "1px solid #2E3831" }} formatter={v => `${fmtNum(v, 1)}%`} />
              <Legend />
              <Line type="monotone" dataKey="top10" name="Top 10" stroke={OURO} strokeWidth={2} dot connectNulls />
              <Line type="monotone" dataKey="top1" name="Maior cliente" stroke={VERMELHO} strokeWidth={2} dot connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Secao>
      <Secao titulo="Clientes por classe" direita={<button style={btn} onClick={exportar}>📊 Exportar Excel</button>}>
        <input style={{ ...inp, width: 220, marginBottom: 10 }} placeholder="Buscar cliente…" value={busca} onChange={e => setBusca(e.target.value)} />
        <Tabela>
          <thead><tr><th style={th}>#</th><th style={thL}>Cliente</th><th style={thL}>Grupo</th><th style={thL}>Vendedor</th><th style={th}>Faturamento</th><th style={th}>% total</th><th style={th}>% acum.</th><th style={th}>Classe</th></tr></thead>
          <tbody>
            {lista.slice(0, 400).map(l => (
              <tr key={l.ci}><td style={td}>{l.pos}</td><td style={tdL}>{l.nome}</td><td style={tdL}>{l.grupo}</td><td style={tdL}>{l.vend}</td><td style={td}>{fmtMoeda(l.v)}</td><td style={td}>{fmtPct(l.pct)}</td><td style={td}>{fmtPct(l.acum)}</td><td style={{ ...td, color: CORC[l.cls], fontWeight: 800 }}>{l.cls}</td></tr>
            ))}
          </tbody>
        </Tabela>
        {lista.length > 400 && <div style={{ color: CINZA, fontSize: 12, marginTop: 6 }}>Mostrando 400 de {lista.length}. O Excel traz todos.</div>}
      </Secao>
    </div>
  );
}

// ---------- 3) ticket médio e frequência ----------
function Ticket({ dados, base, ate }) {
  const mesFim = ate.slice(0, 7);
  const linhas = useMemo(() => Array.from({ length: 13 }, (_, i) => mesAnterior(mesFim, 12 - i)).map(mk => {
    const M = base.meses[mk]; const ant = base.meses[mesAnterior(mk, 12)];
    const f = (X) => X && X.cli.size ? { valor: X.valor, ped: X.ped, cli: X.cli.size, ticket: X.ped ? X.valor / X.ped : null, freq: X.ped / X.cli.size, porCli: X.valor / X.cli.size } : null;
    return { mk, rot: rotMes(mk), cur: f(M), ant: f(ant), parcial: mk === mesFim };
  }), [base, mesFim]);
  const serie = linhas.map(l => ({ mes: l.rot + (l.parcial ? "*" : ""), ticket: l.cur ? l.cur.ticket : null, freq: l.cur ? l.cur.freq : null, cli: l.cur ? l.cur.cli : null }));
  const fechados = linhas.filter(l => !l.parcial && l.cur).slice(-12);
  const media = k => fechados.length ? fechados.reduce((s, l) => s + (l.cur[k] || 0), 0) / fechados.length : null;
  const u = linhas[linhas.length - 1];
  function exportar() {
    baixarExcel("HBier_Ticket_Frequencia", [{ nome: "Mensal", linhas: [["Mês", "Faturamento", "Pedidos", "Clientes ativos", "Ticket médio (R$/pedido)", "Pedidos por cliente", "R$ por cliente", "Ticket ano anterior", "Pedidos/cliente ano anterior", "Clientes ano anterior"], ...linhas.filter(l => l.cur).map(l => [l.rot, l.cur.valor, l.cur.ped, l.cur.cli, l.cur.ticket, l.cur.freq, l.cur.porCli, l.ant ? l.ant.ticket : "", l.ant ? l.ant.freq : "", l.ant ? l.ant.cli : ""])] }]);
  }
  const dlt = (a, b) => (a != null && b ? a / b - 1 : null);
  const corD = v => (v == null ? "#ddd" : v >= 0 ? VERDE : VERMELHO);
  return (
    <div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <Cartao rotulo="Ticket médio (média 12m fechados)" valor={fmtMoeda(media("ticket"))} nota="R$ por pedido" />
        <Cartao rotulo="Pedidos por cliente/mês" valor={fmtNum(media("freq"), 1)} nota="frequência média" />
        <Cartao rotulo="Clientes ativos/mês" valor={fmtNum(media("cli"))} nota="média dos 12 meses fechados" />
        <Cartao rotulo={`${u.rot} (parcial)`} valor={u.cur ? fmtMoeda(u.cur.ticket) : "—"} nota={u.cur ? `${fmtNum(u.cur.cli)} clientes · ${fmtNum(u.cur.freq, 1)} pedidos/cliente` : ""} />
      </div>
      <Secao titulo="Crescimento vem de onde?" sub="Mais clientes, mais pedidos por cliente ou pedidos maiores. * = mês em andamento.">
        <div style={{ height: 280 }}>
          <ResponsiveContainer>
            <ComposedChart data={serie}>
              <CartesianGrid stroke="#2E3831" strokeDasharray="3 3" />
              <XAxis dataKey="mes" stroke="#8a948d" fontSize={12} />
              <YAxis yAxisId="a" stroke="#8a948d" fontSize={12} /><YAxis yAxisId="b" orientation="right" stroke="#8a948d" fontSize={12} />
              <Tooltip contentStyle={{ background: "#0E1510", border: "1px solid #2E3831" }} formatter={(v, n) => n === "Ticket médio (R$)" ? fmtMoeda(v) : fmtNum(v, 1)} />
              <Legend />
              <Bar yAxisId="a" dataKey="ticket" name="Ticket médio (R$)" fill={OURO} />
              <Line yAxisId="b" type="monotone" dataKey="freq" name="Pedidos por cliente" stroke={VERDE} strokeWidth={2} dot connectNulls />
              <Line yAxisId="b" type="monotone" dataKey="cli" name="Clientes ativos" stroke="#fff" strokeWidth={2} dot connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Secao>
      <Secao titulo="Mês a mês" direita={<button style={btn} onClick={exportar}>📊 Exportar Excel</button>}>
        <Tabela altura={520}>
          <thead><tr><th style={thL}>Mês</th><th style={th}>Faturamento</th><th style={th}>Clientes</th><th style={th}>Δ vs ano ant.</th><th style={th}>Pedidos/cliente</th><th style={th}>Δ vs ano ant.</th><th style={th}>Ticket médio</th><th style={th}>Δ vs ano ant.</th></tr></thead>
          <tbody>
            {[...linhas].reverse().filter(l => l.cur).map(l => {
              const dc = dlt(l.cur.cli, l.ant && l.ant.cli), df = dlt(l.cur.freq, l.ant && l.ant.freq), dt = dlt(l.cur.ticket, l.ant && l.ant.ticket);
              return (
                <tr key={l.mk}><td style={tdL}>{l.rot}{l.parcial ? " *" : ""}</td><td style={td}>{fmtMoeda(l.cur.valor)}</td><td style={td}>{fmtNum(l.cur.cli)}</td><td style={{ ...td, color: corD(dc) }}>{fmtDelta(dc)}</td>
                  <td style={td}>{fmtNum(l.cur.freq, 1)}</td><td style={{ ...td, color: corD(df) }}>{fmtDelta(df)}</td><td style={td}>{fmtMoeda(l.cur.ticket)}</td><td style={{ ...td, color: corD(dt) }}>{fmtDelta(dt)}</td></tr>
              );
            })}
          </tbody>
        </Tabela>
      </Secao>
    </div>
  );
}

// ---------- 4) por vendedor ----------
function PorVendedor({ dados, base, ate }) {
  const linhas = useMemo(() => {
    const lim90 = (() => { const t = new Date(toD(ate) - 89 * 864e5); return t.toISOString().slice(0, 10); })();
    const limAnt = (() => { const t = new Date(toD(ate) - 179 * 864e5); return t.toISOString().slice(0, 10); })();
    const primeiraJanela = dados.ate ? (() => { const m = dados.linhas[0][0]; return m; })() : "";
    const risco = calcRisco(dados, base, ate);
    const rPorV = {};
    for (const o of risco) { if (o.status === "Perdido") continue; rPorV[o.vend] = rPorV[o.vend] || { n: 0, v: 0 }; rPorV[o.vend].n++; rPorV[o.vend].v += o.mensal; }
    const out = {};
    dados.clientes.forEach((c, ci) => {
      const vi = base.vendDom[ci]; if (vi < 0) return;
      const nome = dados.vendedores[vi];
      const o = out[nome] = out[nome] || { nome, ativos: 0, v90: 0, vAnt: 0, novos: 0, carteira: 0 };
      const mp = base.dias[ci]; let a90 = false, primeira = "9999";
      for (const [iso, m] of mp) { if (iso > lim90) { o.v90 += m.v; a90 = true; } else if (iso > limAnt) o.vAnt += m.v; if (iso < primeira) primeira = iso; }
      if (a90) o.ativos++;
      o.carteira++;
      // novo = primeira compra nos últimos 90 dias e histórico começa bem antes (janela de dados > 120 dias)
      if (primeira > lim90 && diasEntre(primeiraJanela, lim90) > 30) o.novos++;
    });
    return Object.values(out).filter(o => o.v90 > 0 || o.vAnt > 0).map(o => ({ ...o, risco: (rPorV[o.nome] || { n: 0 }).n, riscoV: (rPorV[o.nome] || { v: 0 }).v, var: o.vAnt ? o.v90 / o.vAnt - 1 : null })).sort((a, b) => b.v90 - a.v90);
  }, [dados, base, ate]);
  function exportar() {
    baixarExcel("HBier_Por_Vendedor", [{ nome: "Vendedores", linhas: [["Vendedor", "Faturamento 90d (R$)", "Δ vs 90d anteriores", "Clientes ativos 90d", "Clientes novos 90d", "Clientes em risco", "Receita mensal em risco (R$)"], ...linhas.map(o => [o.nome, o.v90, o.var == null ? "" : o.var, o.ativos, o.novos, o.risco, o.riscoV])] }]);
  }
  return (
    <Secao titulo="Painel por vendedor" sub="Cada cliente conta para o vendedor que mais fatura nele. Janela: últimos 90 dias contra os 90 anteriores." direita={<button style={btn} onClick={exportar}>📊 Exportar Excel</button>}>
      <Tabela>
        <thead><tr><th style={thL}>Vendedor</th><th style={th}>Faturamento 90d</th><th style={th}>Δ vs 90d ant.</th><th style={th}>Clientes ativos</th><th style={th}>Novos clientes</th><th style={th}>Em risco</th><th style={th}>Receita/mês em risco</th></tr></thead>
        <tbody>
          {linhas.map(o => (
            <tr key={o.nome}><td style={tdL}>{o.nome}</td><td style={td}>{fmtMoeda(o.v90)}</td><td style={{ ...td, color: o.var == null ? "#ddd" : o.var >= 0 ? VERDE : VERMELHO }}>{fmtDelta(o.var)}</td><td style={td}>{fmtNum(o.ativos)}</td><td style={td}>{fmtNum(o.novos)}</td><td style={{ ...td, color: o.risco ? LARANJA : "#ddd" }}>{fmtNum(o.risco)}</td><td style={td}>{fmtMoeda(o.riscoV)}</td></tr>
          ))}
        </tbody>
      </Tabela>
    </Secao>
  );
}

// ---------- 5) conferência ERP × BI ----------
function Conferencia({ base, ate, contexto }) {
  const mesFim = ate.slice(0, 7);
  const linhas = useMemo(() => {
    const bi = {};
    if (contexto && contexto.dados) for (const cod of Object.keys(contexto.dados)) for (const r of contexto.dados[cod] || []) bi[r.chave] = (bi[r.chave] || 0) + r.faturamento;
    return Array.from({ length: 12 }, (_, i) => mesAnterior(mesFim, 11 - i)).map(mk => {
      const erp = base.meses[mk] ? base.meses[mk].valor : null, b = bi[mk] == null ? null : bi[mk];
      const dif = erp != null && b != null ? b - erp : null;
      const pct = dif != null && erp ? dif / erp : null;
      return { mk, erp, bi: b, dif, pct, parcial: mk === mesFim };
    });
  }, [base, contexto, mesFim]);
  const fora = linhas.filter(l => !l.parcial && l.pct != null && Math.abs(l.pct) > 0.005);
  const cor = l => (l.pct == null ? "#ddd" : Math.abs(l.pct) > 0.005 ? VERMELHO : VERDE);
  function exportar() { baixarExcel("HBier_Conferencia_ERP_BI", [{ nome: "Conferência", linhas: [["Mês", "ERP (R$)", "BI (R$)", "Diferença (R$)", "Diferença %"], ...linhas.map(l => [rotMes(l.mk), l.erp, l.bi, l.dif, l.pct])] }]); }
  return (
    <Secao titulo="Conferência ERP × BI" sub="Compara o faturamento mensal que o app mostra nas outras abas (BI) com o somado direto das saídas do ERP. Diferença acima de 0,5% em mês fechado acende o alerta: pode ser falha do robô de sincronização, cancelamento/devolução ou critério diferente." direita={<button style={btn} onClick={exportar}>📊 Exportar Excel</button>}>
      <div style={{ border: `1px solid ${fora.length ? VERMELHO : VERDE}`, borderRadius: 8, padding: "10px 12px", marginBottom: 12, color: fora.length ? "#ffb4a8" : "#9be3b0", fontSize: 13 }}>
        {fora.length ? `⚠️ ${fora.length} mês(es) fechado(s) com diferença acima de 0,5%: ${fora.map(l => rotMes(l.mk)).join(", ")}.` : "✅ Todos os meses fechados batem dentro de 0,5%."}
      </div>
      <Tabela altura={520}>
        <thead><tr><th style={thL}>Mês</th><th style={th}>ERP</th><th style={th}>BI</th><th style={th}>Diferença</th><th style={th}>%</th></tr></thead>
        <tbody>
          {[...linhas].reverse().map(l => (
            <tr key={l.mk}><td style={tdL}>{rotMes(l.mk)}{l.parcial ? " (parcial)" : ""}</td><td style={td}>{fmtMoeda(l.erp)}</td><td style={td}>{fmtMoeda(l.bi)}</td><td style={{ ...td, color: l.parcial ? "#ddd" : cor(l) }}>{fmtMoeda(l.dif)}</td><td style={{ ...td, color: l.parcial ? "#ddd" : cor(l), fontWeight: 700 }}>{l.pct == null ? "—" : fmtDelta(l.pct)}</td></tr>
          ))}
        </tbody>
      </Tabela>
    </Secao>
  );
}

// ---------- 6) margem por produto e por cliente (custo do Centro de Custos) ----------
const normProd = t => semAcento(t).replace(/\s+/g, " ").trim();
function Margem({ dados, base, ate, gasUrl, usuario, senha }) {
  const [custos, setCustos] = useState(null);
  const [erro, setErro] = useState("");
  const [janela, setJanela] = useState(6);
  const [imp, setImp] = useState(null);
  const [vari, setVari] = useState(null);
  const [vis, setVis] = useState("cliente");
  const [busca, setBusca] = useState("");
  const [soNeg, setSoNeg] = useState(false);
  const mesFim = ate.slice(0, 7);
  useEffect(() => {
    let vivo = true;
    fetch(gasUrl, { method: "POST", body: JSON.stringify({ action: "custos", usuario, senha }) })
      .then(r => r.json()).then(j => {
        if (!vivo) return;
        if (!j.ok) throw new Error(/desconhecida/i.test(j.erro || "") ? "O Apps Script ainda não tem a ação de custos. Cole o Code.gs v4.3 e publique uma NOVA VERSÃO da implantação." : (j.erro || "Erro ao ler os custos."));
        setCustos(j); setImp(j.impostoPct); setVari(j.variavelPct);
      }).catch(e => { if (vivo) setErro(String(e.message || e)); });
    return () => { vivo = false; };
  }, [gasUrl, usuario, senha]);

  const calc = useMemo(() => {
    if (!custos) return null;
    const custoPorProd = {}; custos.produtos.forEach(p => { custoPorProd[normProd(p.produto)] = p.custoLitro; });
    const cp = dados.produtos.map(n => custoPorProd[normProd(n)]);
    const ini = `${mesAnterior(mesFim, janela - 1)}-01`;
    const pI = (imp == null ? custos.impostoPct : imp) / 100, vI = (vari == null ? custos.variavelPct : vari) / 100;
    const cli = new Map(), prod = new Map(); let semCusto = 0, total = 0;
    for (const l of dados.linhas) {
      if (l[0] < ini) continue;
      const valor = l[6], litros = l[5]; total += valor;
      const c = cp[l[2]];
      if (c === undefined) { semCusto += valor; continue; }
      const margem = valor * (1 - pI - vI) - c * litros;
      let a = cli.get(l[1]); if (!a) { a = { valor: 0, litros: 0, margem: 0 }; cli.set(l[1], a); } a.valor += valor; a.litros += litros; a.margem += margem;
      let b = prod.get(l[2]); if (!b) { b = { valor: 0, litros: 0, margem: 0 }; prod.set(l[2], b); } b.valor += valor; b.litros += litros; b.margem += margem;
    }
    const comCusto = total - semCusto;
    const sumM = [...cli.values()].reduce((x, o) => x + o.margem, 0);
    const clientes = [...cli.entries()].map(([ci, o]) => ({ ci, nome: dados.clientes[ci][1], grupo: famDoGrupo(dados.clientes[ci][2]), vend: base.vendDom[ci] >= 0 ? dados.vendedores[base.vendDom[ci]] : "—", ...o })).filter(o => o.valor > 0).sort((a, b) => b.margem - a.margem);
    const produtos = [...prod.entries()].map(([pi, o]) => ({ nome: dados.produtos[pi], custoL: cp[pi], ...o })).sort((a, b) => b.margem - a.margem);
    return { clientes, produtos, total, semCusto, comCusto, sumM };
  }, [custos, dados, base, janela, imp, vari, mesFim]);

  if (erro) return <div style={{ ...painel, color: "#ffb4a8" }}>⚠️ {erro}</div>;
  if (!calc) return <div style={{ color: "#aaa", padding: 20 }}>Carregando custos do Centro de Custos…</div>;
  const pct = (m, v) => (v > 0 ? m / v : null);
  const corM = p => (p == null ? "#ddd" : p < 0.15 ? VERMELHO : p < 0.3 ? LARANJA : VERDE);
  const lista = calc.clientes.filter(o => (!busca || semAcento(o.nome).includes(semAcento(busca))) && (!soNeg || pct(o.margem, o.valor) < 0.15));
  const nBaixa = calc.clientes.filter(o => pct(o.margem, o.valor) < 0.15).length;
  function exportar() {
    baixarExcel("HBier_Margem_Estimada", [
      { nome: "Por cliente", linhas: [["Cliente", "Grupo", "Vendedor", "Litros", "Faturamento (R$)", "Preço por litro", "Margem contribuição estimada (R$)", "Margem por litro", "Margem %"], ...calc.clientes.map(o => [o.nome, o.grupo, o.vend, o.litros, o.valor, o.litros ? o.valor / o.litros : "", o.margem, o.litros ? o.margem / o.litros : "", pct(o.margem, o.valor)])] },
      { nome: "Por produto", linhas: [["Produto", "Custo por litro", "Litros", "Faturamento (R$)", "Margem estimada (R$)", "Margem por litro", "Margem %"], ...calc.produtos.map(o => [o.nome, o.custoL, o.litros, o.valor, o.margem, o.litros ? o.margem / o.litros : "", pct(o.margem, o.valor)])] },
    ]);
  }
  const inpN = { ...inp, width: 64 };
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <span style={{ color: CINZA, fontSize: 12 }}>Período</span>
        {[[3, "3 meses"], [6, "6 meses"], [12, "12 meses"]].map(([n, t]) => <button key={n} style={pill(janela === n)} onClick={() => setJanela(n)}>{t}</button>)}
        <span style={{ color: CINZA, fontSize: 12, marginLeft: 8 }}>Impostos %</span><input style={inpN} type="number" step="0.5" value={imp == null ? custos.impostoPct : imp} onChange={e => setImp(e.target.value === "" ? 0 : Number(e.target.value))} />
        <span style={{ color: CINZA, fontSize: 12 }}>Variáveis comerciais %</span><input style={inpN} type="number" step="0.5" value={vari == null ? custos.variavelPct : vari} onChange={e => setVari(e.target.value === "" ? 0 : Number(e.target.value))} />
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <Cartao rotulo="Margem de contribuição estimada" valor={fmtMoeda(calc.sumM)} nota={`${fmtPct(pct(calc.sumM, calc.comCusto))} do faturamento com custo`} cor={corM(pct(calc.sumM, calc.comCusto))} />
        <Cartao rotulo="Faturamento do período" valor={fmtMoeda(calc.total)} nota={`${fmtPct(calc.comCusto / (calc.total || 1), 0)} tem custo cadastrado`} />
        <Cartao rotulo="Clientes com margem < 15%" valor={nBaixa} nota={`de ${calc.clientes.length} clientes`} cor={nBaixa ? LARANJA : VERDE} />
      </div>
      <Secao titulo="Margem estimada" sub="Margem de contribuição = faturamento − impostos − custos variáveis comerciais − custo do produto (custo por litro da aba Margem por SKU do seu Centro de Custos, que vem do custo médio de produção do ERP). Usa um imposto médio único: é uma estimativa para comparar clientes e produtos. Para o número oficial por canal, use o Centro de Custos. Eventos e itens sem custo cadastrado ficam de fora." direita={<button style={btn} onClick={exportar}>📊 Exportar Excel</button>}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10, alignItems: "center" }}>
          <button style={pill(vis === "cliente")} onClick={() => setVis("cliente")}>Por cliente</button>
          <button style={pill(vis === "produto")} onClick={() => setVis("produto")}>Por produto</button>
          {vis === "cliente" && <>
            <input style={{ ...inp, width: 200 }} placeholder="Buscar cliente…" value={busca} onChange={e => setBusca(e.target.value)} />
            <button style={pill(soNeg, LARANJA)} onClick={() => setSoNeg(!soNeg)}>Só margem &lt; 15%</button>
          </>}
        </div>
        {vis === "cliente" ? (
          <Tabela>
            <thead><tr><th style={thL}>Cliente</th><th style={thL}>Grupo</th><th style={thL}>Vendedor</th><th style={th}>Litros</th><th style={th}>Faturamento</th><th style={th}>Preço/L</th><th style={th}>Margem</th><th style={th}>Margem/L</th><th style={th}>Margem %</th></tr></thead>
            <tbody>
              {lista.slice(0, 400).map(o => { const p = pct(o.margem, o.valor); return (
                <tr key={o.ci}><td style={tdL}>{o.nome}</td><td style={tdL}>{o.grupo}</td><td style={tdL}>{o.vend}</td><td style={td}>{fmtNum(o.litros)}</td><td style={td}>{fmtMoeda(o.valor)}</td><td style={td}>{o.litros ? `R$ ${fmtNum(o.valor / o.litros, 2)}` : "—"}</td>
                  <td style={td}>{fmtMoeda(o.margem)}</td><td style={td}>{o.litros ? `R$ ${fmtNum(o.margem / o.litros, 2)}` : "—"}</td><td style={{ ...td, color: corM(p), fontWeight: 700 }}>{fmtPct(p)}</td></tr>
              ); })}
            </tbody>
          </Tabela>
        ) : (
          <Tabela>
            <thead><tr><th style={thL}>Produto</th><th style={th}>Custo/L</th><th style={th}>Litros</th><th style={th}>Faturamento</th><th style={th}>Margem</th><th style={th}>Margem/L</th><th style={th}>Margem %</th></tr></thead>
            <tbody>
              {calc.produtos.map(o => { const p = pct(o.margem, o.valor); return (
                <tr key={o.nome}><td style={tdL}>{o.nome}</td><td style={td}>{`R$ ${fmtNum(o.custoL, 2)}`}</td><td style={td}>{fmtNum(o.litros)}</td><td style={td}>{fmtMoeda(o.valor)}</td><td style={td}>{fmtMoeda(o.margem)}</td><td style={td}>{o.litros ? `R$ ${fmtNum(o.margem / o.litros, 2)}` : "—"}</td><td style={{ ...td, color: corM(p), fontWeight: 700 }}>{fmtPct(p)}</td></tr>
              ); })}
            </tbody>
          </Tabela>
        )}
        {vis === "cliente" && lista.length > 400 && <div style={{ color: CINZA, fontSize: 12, marginTop: 6 }}>Mostrando 400 de {lista.length}. O Excel traz todos.</div>}
      </Secao>
    </div>
  );
}

// ---------- 7) quem acessou o BI ----------
function Acessos({ gasUrl, usuario, senha }) {
  const [linhas, setLinhas] = useState(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    fetch(gasUrl, { method: "POST", body: JSON.stringify({ action: "acessos", usuario, senha }) })
      .then(r => r.json()).then(j => {
        if (!vivo) return;
        if (!j.ok) throw new Error(/desconhecida/i.test(j.erro || "") ? "O Apps Script ainda não tem o registro de acessos (Code.gs v4.4)." : (j.erro || "Erro ao ler os acessos."));
        setLinhas(j.linhas);
      }).catch(e => { if (vivo) setErro(String(e.message || e)); });
    return () => { vivo = false; };
  }, [gasUrl, usuario, senha]);
  const resumo = useMemo(() => {
    if (!linhas) return null;
    const lim30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const m = {};
    for (const [dh, u, nome] of linhas) {
      const o = m[u] || (m[u] = { u, nome, ultimo: "", total: 0, n30: 0, dias: new Set() });
      if (dh > o.ultimo) o.ultimo = dh;
      o.total++; o.dias.add(dh.slice(0, 10)); if (dh.slice(0, 10) >= lim30) o.n30++;
      if (nome) o.nome = nome;
    }
    return Object.values(m).sort((a, b) => (a.ultimo < b.ultimo ? 1 : -1));
  }, [linhas]);
  const fmtDH = dh => (dh ? `${dh.slice(8, 10)}/${dh.slice(5, 7)}/${dh.slice(0, 4)} ${dh.slice(11, 16)}` : "—");
  function exportar() { baixarExcel("HBier_Acessos", [{ nome: "Acessos", linhas: [["Data/hora", "Usuário", "Nome"], ...[...linhas].reverse()] }]); }
  if (erro) return <div style={{ ...painel, color: "#ffb4a8" }}>⚠️ {erro}</div>;
  if (!linhas) return <div style={{ color: "#aaa", padding: 20 }}>Carregando acessos…</div>;
  return (
    <div>
      <Secao titulo="Quem acessou o BI" sub="Cada login feito no app grava data e hora. O registro começou quando o Code.gs v4.4 foi publicado; antes disso não há histórico." direita={<button style={btn} onClick={exportar}>📊 Exportar Excel</button>}>
        {!linhas.length ? <div style={{ color: CINZA }}>Ainda não há logins registrados.</div> : (
          <>
            <Tabela altura={300}>
              <thead><tr><th style={thL}>Usuário</th><th style={thL}>Nome</th><th style={th}>Último acesso</th><th style={th}>Logins (30 dias)</th><th style={th}>Dias com acesso</th><th style={th}>Logins no total</th></tr></thead>
              <tbody>{resumo.map(o => <tr key={o.u}><td style={tdL}>{o.u}</td><td style={tdL}>{o.nome}</td><td style={td}>{fmtDH(o.ultimo)}</td><td style={td}>{o.n30}</td><td style={td}>{o.dias.size}</td><td style={td}>{o.total}</td></tr>)}</tbody>
            </Tabela>
            <div style={{ color: "#fff", fontWeight: 700, margin: "16px 0 6px" }}>Últimos acessos</div>
            <Tabela altura={320}>
              <thead><tr><th style={thL}>Data/hora</th><th style={thL}>Usuário</th><th style={thL}>Nome</th></tr></thead>
              <tbody>{[...linhas].reverse().slice(0, 100).map((l, i) => <tr key={i}><td style={tdL}>{fmtDH(l[0])}</td><td style={tdL}>{l[1]}</td><td style={tdL}>{l[2]}</td></tr>)}</tbody>
            </Tabela>
          </>
        )}
      </Secao>
    </div>
  );
}
