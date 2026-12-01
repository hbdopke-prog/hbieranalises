import React, { useEffect, useMemo, useState, lazy, Suspense } from "react";
import { carregarDiario, diarioEmCache, vendedorPorCliente, carregarCidades, cidadesEmCache } from "./diarioData.js";
const MapaCalor = lazy(() => import("./MapaCalor.jsx"));
import {
  ResponsiveContainer, ComposedChart, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";

/*
  Aba NOVOS CLIENTES — quanto os clientes recém-cadastrados já representam nas vendas.
  Turma (coorte) = mês da data de cadastro do cliente. Usa só os dados que o app já carregou.
*/

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const OURO = "#C99700", VERDE = "#3FAE5F", VERMELHO = "#E10600";
const FAMILIAS = [
  { id: "1", nome: "Varejo" }, { id: "2", nome: "PDVs" }, { id: "3", nome: "HBier Go" },
  { id: "4", nome: "PDVs Delivery (Pub/Box)" }, { id: "5", nome: "Consumidor final" },
  { id: "6", nome: "Eventos próprios" }, { id: "O", nome: "Venda online" }, { id: "?", nome: "Sem grupo" },
];
const PADRAO_FAM = ["1", "2", "3", "4", "?"]; // consumidor final, eventos e online ficam de fora por padrão

const fmtMoeda = v => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }));
const fmtPct = (v, d = 0) => (v == null || !isFinite(v) ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: d })}%`);
const fmtK = v => `R$${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}k`;
const labelMes = ch => (ch ? `${MESES[+ch.split("-")[1] - 1]}/${ch.split("-")[0].slice(2)}` : "—");
const pad2 = n => String(n).padStart(2, "0");
function somaMeses(ch, k) { const [a, m] = ch.split("-").map(Number); const t = a * 12 + (m - 1) + k; return `${Math.floor(t / 12)}-${pad2((t % 12) + 1)}`; }
const difMeses = (a, b) => { const [a1, m1] = a.split("-").map(Number), [a2, m2] = b.split("-").map(Number); return (a2 * 12 + m2) - (a1 * 12 + m1); };
function famDoGrupo(g) {
  const n = String(g || "").trim().toUpperCase();
  if (!n) return "?";
  if (n.includes("ONLINE")) return "O";
  const m = n.match(/^(\d)/);
  return m && "123456".includes(m[1]) ? m[1] : "?";
}
const nomeFam = id => (FAMILIAS.find(f => f.id === id) || { nome: id }).nome;
const corCalor = p => (p == null ? "transparent" : p >= 0.6 ? "rgba(63,174,95,0.40)" : p >= 0.3 ? "rgba(201,151,0,0.30)" : "rgba(225,6,0,0.25)");
const n2 = v => (v == null || isNaN(v) ? "" : Number(Number(v).toFixed(2)));

const painel = { background: "#15201A", border: "1px solid #2E3831", borderRadius: 10, padding: "14px 16px", marginBottom: 18 };
const th = { textAlign: "right", padding: "7px 8px", color: OURO, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.3, borderBottom: "1px solid #2E3831", whiteSpace: "nowrap", background: "#111812" };
const td = { textAlign: "right", padding: "6px 8px", color: "#ddd", fontSize: 13, borderBottom: "1px solid #232D26", whiteSpace: "nowrap" };
const tdL = { ...td, textAlign: "left" };
const btn = { background: "transparent", border: "1px solid #444", color: OURO, borderRadius: 6, padding: "6px 12px", fontSize: 12, cursor: "pointer", fontWeight: 600 };
const sel = { background: "#0E1510", color: "#fff", border: "1px solid #444", borderRadius: 6, padding: "6px 8px", fontSize: 13 };

function Secao({ titulo, sub, children }) {
  return (
    <div style={painel}>
      <div style={{ color: "#fff", fontFamily: "'HB Titulo','Barlow Condensed',sans-serif", fontSize: 22, letterSpacing: 0.6, textTransform: "uppercase" }}>{titulo}</div>
      {sub ? <div style={{ color: "#8a948d", fontSize: 12, margin: "2px 0 12px" }}>{sub}</div> : <div style={{ height: 10 }} />}
      {children}
    </div>
  );
}
function Cartao({ rotulo, valor, nota, cor }) {
  return (
    <div style={{ background: "#15201A", borderRadius: 10, padding: "14px 16px", flex: "1 1 170px", minWidth: 170, border: "1px solid #2E3831" }}>
      <div style={{ color: OURO, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>{rotulo}</div>
      <div style={{ color: cor || "#fff", fontSize: 24, fontWeight: 800 }}>{valor}</div>
      {nota && <div style={{ color: "#8a948d", fontSize: 12, marginTop: 4 }}>{nota}</div>}
    </div>
  );
}
const Tabela = ({ children }) => <div style={{ overflowX: "auto", border: "1px solid #2E3831", borderRadius: 8 }}><table style={{ borderCollapse: "collapse", width: "100%" }}>{children}</table></div>;

async function baixarExcel(abas) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  abas.forEach(a => {
    const ws = XLSX.utils.aoa_to_sheet(a.linhas);
    const nc = Math.max(...a.linhas.map(l => l.length));
    ws["!cols"] = Array.from({ length: nc }, (_, c) => ({ wch: Math.min(40, Math.max(10, ...a.linhas.map(l => String(l[c] == null ? "" : l[c]).length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, a.nome.slice(0, 31));
  });
  XLSX.writeFile(wb, `HBier_Novos_Clientes_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// mapa dos clientes novos por cidade (calor pelo faturamento acumulado ou pelo nº de clientes)
function MapaNovos({ novos, gasUrl }) {
  const [cid, setCid] = useState(() => cidadesEmCache());
  const [erro, setErro] = useState("");
  const [medida, setMedida] = useState("fat");
  useEffect(() => {
    let vivo = true;
    carregarCidades(gasUrl).then(c => { if (vivo) setCid(c); }).catch(e => { if (vivo && !cidadesEmCache()) setErro(String(e.message || e)); });
    return () => { vivo = false; };
  }, [gasUrl]);
  const pontos = useMemo(() => {
    if (!cid) return [];
    const m = {};
    novos.forEach(n => {
      const c = cid[String(n.cod)]; if (!c) return;
      const k = c[0] + "|" + c[1] + "|" + (c[2] || "");
      const o = m[k] || (m[k] = { cidade: c[0], uf: c[1], bairro: c[2] || "", valor: 0, clientes: 0 });
      o.clientes += 1; o.valor += medida === "fat" ? n.fatTotal : 1;
    });
    return Object.values(m);
  }, [cid, novos, medida]);
  const semCidade = cid ? novos.filter(n => !cid[String(n.cod)]).length : 0;
  const fmt = useMemo(() => (medida === "fat" ? fmtMoeda : v => `${Number(v).toLocaleString("pt-BR")} novo${v > 1 ? "s" : ""}`), [medida]);
  const pill = on => ({ background: on ? "#C99700" : "transparent", color: on ? "#0E1510" : "#bbb", border: `1px solid ${on ? "#C99700" : "#444"}`, borderRadius: 16, padding: "4px 12px", fontSize: 12, cursor: "pointer", fontWeight: 700 });
  return (
    <Secao titulo="Mapa dos clientes novos" sub="Cidade do cliente (cadastro do ERP). Calor pelo faturamento acumulado dos clientes novos do período, ou pelo número de cadastros novos.">
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <button style={pill(medida === "fat")} onClick={() => setMedida("fat")}>Pelo faturamento</button>
        <button style={pill(medida === "qtd")} onClick={() => setMedida("qtd")}>Pelo nº de clientes novos</button>
      </div>
      {erro ? <div style={{ color: "#ffb4a8", fontSize: 13 }}>⚠️ {/desconhecida/i.test(erro) ? "O Apps Script ainda não tem a localização dos clientes (Code.gs v4.5)." : erro}</div>
        : !cid ? <div style={{ color: "#aaa", padding: 12 }}>Carregando localização dos clientes…</div>
        : (
          <Suspense fallback={<div style={{ color: "#aaa", padding: 20 }}>Carregando mapa…</div>}>
            <MapaCalor pontos={pontos} fmt={fmt} medidaRotulo={medida === "fat" ? "Faturamento" : "Clientes novos"} vazio="Nenhum cliente novo com cidade e venda neste filtro." />
            {semCidade > 0 && <div style={{ color: "#8a948d", fontSize: 12, marginTop: 6 }}>{semCidade} cliente(s) novo(s) sem cidade conhecida (ainda não compraram, por isso o ERP não trouxe o endereço).</div>}
          </Suspense>
        )}
    </Secao>
  );
}

export default function NovosClientesTab({ contexto, chaveMesAtual, gasUrl }) {
  const { dados, nomes, periodos, grupoDoCliente, labelDoCliente, dataCriacaoDoCliente } = contexto;

  const ultimoFechado = useMemo(() => {
    const ult = periodos[periodos.length - 1];
    return ult === chaveMesAtual ? periodos[periodos.length - 2] : ult;
  }, [periodos, chaveMesAtual]);
  const emAndamento = periodos[periodos.length - 1] === chaveMesAtual ? chaveMesAtual : null;

  const [fim, setFim] = useState(ultimoFechado);
  const [ini, setIni] = useState(somaMeses(ultimoFechado, -11));
  const [fams, setFams] = useState(PADRAO_FAM);
  const [mostrarTodos, setMostrarTodos] = useState(false);
  const [soSemCompra, setSoSemCompra] = useState(false);
  const [vendPorCli, setVendPorCli] = useState(() => { const d = diarioEmCache(); return d ? vendedorPorCliente(d) : null; });
  useEffect(() => {
    let vivo = true;
    if (gasUrl) carregarDiario(gasUrl).then(j => { if (vivo) setVendPorCli(vendedorPorCliente(j)); }).catch(() => {});
    return () => { vivo = false; };
  }, [gasUrl]);
  const vendDe = n => (vendPorCli ? vendPorCli[String(n.cod)] || "" : "");

  const temCriacao = Object.keys(dataCriacaoDoCliente || {}).length > 0;
  const mesesOpcoes = useMemo(() => {
    if (!periodos.length) return [];
    const primeiro = periodos[0]; const out = []; let c = primeiro;
    while (c <= ultimoFechado) { out.push(c); c = somaMeses(c, 1); }
    return out;
  }, [periodos, ultimoFechado]);

  const A = useMemo(() => {
    if (!temCriacao || !ini || !fim || ini > fim) return null;
    const ult3 = [0, 1, 2].map(k => somaMeses(ultimoFechado, -k));
    const ult12 = Array.from({ length: 12 }, (_, k) => somaMeses(ultimoFechado, -k));
    const famOk = new Set(fams);

    const info = {};   // por cliente do filtro
    const novos = [];
    const base = [];
    nomes.forEach(cod => {
      const f = famDoGrupo(grupoDoCliente[cod]);
      if (!famOk.has(f)) return;
      const rows = dados[cod] || [];
      const mapa = {}; rows.forEach(r => { mapa[r.chave] = r.faturamento; });
      const criac = (dataCriacaoDoCliente[cod] || "").slice(0, 7);
      const comVenda = rows.filter(r => r.faturamento > 0 && r.chave <= ultimoFechado);
      const prim = comVenda.length ? comVenda[0].chave : null;
      const fatTotal = rows.filter(r => r.chave <= ultimoFechado).reduce((s, r) => s + r.faturamento, 0);
      const fatLitros = rows.filter(r => r.chave <= ultimoFechado).reduce((s, r) => s + r.litros, 0);
      const fat3 = ult3.reduce((s, c) => s + (mapa[c] || 0), 0);
      const o = { cod, nome: labelDoCliente[cod] || cod, grupo: grupoDoCliente[cod] || "", fam: f, criac, prim, lag: prim && criac ? Math.max(0, difMeses(criac, prim)) : null, mapa, fatTotal, fatLitros, fat3, ativo: fat3 > 0, mesesCompra: comVenda.length };
      info[cod] = o;
      if (criac && criac >= ini && criac <= fim) novos.push(o); else base.push(o);
    });

    const novosSet = new Set(novos.map(n => n.cod));
    // série mensal: novos x base, só meses fechados a partir do início da janela
    const meses = mesesOpcoes.filter(m => m >= ini);
    const serie = meses.map(m => {
      let fn = 0, fb = 0;
      Object.values(info).forEach(o => { const v = o.mapa[m] || 0; if (novosSet.has(o.cod)) fn += v; else fb += v; });
      return { chave: m, mes: labelMes(m), Novos: Math.round(fn), "Base antiga": Math.round(fb), share: fn + fb > 0 ? fn / (fn + fb) : null };
    });
    // empresa inteira (todos os grupos) nos últimos 12 meses fechados
    let empresa12 = 0, novos12 = 0;
    nomes.forEach(cod => { (dados[cod] || []).forEach(r => { if (ult12.includes(r.chave)) { empresa12 += r.faturamento; if (novosSet.has(cod)) novos12 += r.faturamento; } }); });
    const ultMesFilt = serie.length ? serie[serie.length - 1] : null;

    // coortes por mês de cadastro
    const coortes = [];
    for (let m = ini; m <= fim; m = somaMeses(m, 1)) {
      const g = novos.filter(n => n.criac === m);
      const ativ = g.filter(n => n.fatTotal > 0).length;
      const ret = [0, 1, 2, 3, 4, 5, 6].map(k => {
        const alvo = somaMeses(m, k);
        if (alvo > ultimoFechado || !g.length) return null;
        return g.filter(n => (n.mapa[alvo] || 0) > 0).length / g.length;
      });
      coortes.push({
        mes: m, qtd: g.length, ativ, pctAtiv: g.length ? ativ / g.length : null,
        fat: g.reduce((s, n) => s + n.fatTotal, 0), ativos3: g.filter(n => n.ativo).length, ret,
      });
    }

    const comCompra = novos.filter(n => n.fatTotal > 0);
    const fatNovos = novos.reduce((s, n) => s + n.fatTotal, 0);
    const lags = comCompra.filter(n => n.lag != null).map(n => n.lag).sort((a, b) => a - b);
    const lagMed = lags.length ? lags[Math.floor(lags.length / 2)] : null;
    const ativosNovos = novos.filter(n => n.ativo);
    const ativosBase = base.filter(n => n.ativo);
    const ticketNovos = ativosNovos.length ? ativosNovos.reduce((s, n) => s + n.fat3, 0) / 3 / ativosNovos.length : null;
    const ticketBase = ativosBase.length ? ativosBase.reduce((s, n) => s + n.fat3, 0) / 3 / ativosBase.length : null;
    const fat3Novos = novos.reduce((s, n) => s + n.fat3, 0), fat3Base = base.reduce((s, n) => s + n.fat3, 0);

    // por tipo de cliente
    const porFam = FAMILIAS.filter(f => famOk.has(f.id)).map(f => {
      const g = novos.filter(n => n.fam === f.id);
      return { id: f.id, nome: f.nome, qtd: g.length, ativ: g.filter(n => n.fatTotal > 0).length, fat: g.reduce((s, n) => s + n.fatTotal, 0), ativos3: g.filter(n => n.ativo).length, fat3: g.reduce((s, n) => s + n.fat3, 0) };
    }).filter(x => x.qtd > 0);

    return { novos, base, serie, empresa12, novos12, coortes, comCompra, fatNovos, lagMed, ativosNovos, ticketNovos, ticketBase, fat3Novos, fat3Base, porFam, ultMesFilt, ult3 };
  }, [temCriacao, ini, fim, fams, nomes, dados, grupoDoCliente, labelDoCliente, dataCriacaoDoCliente, ultimoFechado, mesesOpcoes]);

  if (!temCriacao) return <div style={{ ...painel, color: "#aaa" }}>Não há data de cadastro dos clientes na base. Atualize o relatório de clientes na planilha para usar esta aba.</div>;

  const toggleFam = id => setFams(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  const filtros = (
    <div style={{ ...painel, display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
      <span style={{ color: "#888", fontSize: 12 }}>Clientes cadastrados de</span>
      <select style={sel} value={ini} onChange={e => setIni(e.target.value)}>{mesesOpcoes.map(m => <option key={m} value={m}>{labelMes(m)}</option>)}</select>
      <span style={{ color: "#888", fontSize: 12 }}>até</span>
      <select style={sel} value={fim} onChange={e => setFim(e.target.value)}>{mesesOpcoes.map(m => <option key={m} value={m}>{labelMes(m)}</option>)}</select>
      <span style={{ color: "#555" }}>|</span>
      {FAMILIAS.map(f => (
        <label key={f.id} style={{ color: "#ddd", fontSize: 13, display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
          <input type="checkbox" checked={fams.includes(f.id)} onChange={() => toggleFam(f.id)} style={{ accentColor: "#025F1D" }} /> {f.nome}
        </label>
      ))}
    </div>
  );

  if (!A) return <div>{filtros}<div style={{ ...painel, color: "#aaa" }}>Escolha um período válido (início antes do fim).</div></div>;

  const { novos, base, serie, empresa12, novos12, coortes, comCompra, fatNovos, lagMed, ativosNovos, ticketNovos, ticketBase, fat3Novos, fat3Base, porFam, ultMesFilt, ult3 } = A;
  const pctAtiv = novos.length ? comCompra.length / novos.length : null;
  const pctAtivos3 = novos.length ? ativosNovos.length / novos.length : null;
  const shareEmpresa = empresa12 ? novos12 / empresa12 : null;
  const share3 = fat3Novos + fat3Base > 0 ? fat3Novos / (fat3Novos + fat3Base) : null;
  const semCompra = novos.filter(n => n.fatTotal <= 0);
  const parou = novos.filter(n => n.fatTotal > 0 && !n.ativo);
  const fatParou = parou.reduce((s, n) => s + n.fatTotal, 0);
  const top5 = [...novos].sort((a, b) => b.fatTotal - a.fatTotal).slice(0, 5);
  const concTop5 = fatNovos ? top5.reduce((s, n) => s + n.fatTotal, 0) / fatNovos : null;

  let listaBase = [...novos].sort((a, b) => b.fatTotal - a.fatTotal);
  if (soSemCompra) listaBase = listaBase.filter(n => n.fatTotal <= 0);
  const lista = mostrarTodos ? listaBase : listaBase.slice(0, 30);
  const status = n => (n.fatTotal <= 0 ? ["Sem compra", VERMELHO] : n.ativo ? ["Ativo", VERDE] : ["Parou", OURO]);

  // textos de leitura
  const insights = [];
  if (novos.length) {
    insights.push(`${novos.length} clientes cadastrados entre ${labelMes(ini)} e ${labelMes(fim)}: ${fmtPct(pctAtiv)} já compraram e ${fmtPct(pctAtivos3)} compraram nos últimos 3 meses.`);
    if (shareEmpresa != null) insights.push(`Nos últimos 12 meses fechados, esses clientes geraram ${fmtMoeda(novos12)}, ou ${fmtPct(shareEmpresa, 1)} do faturamento da empresa.`);
    if (ticketNovos != null && ticketBase != null) insights.push(`Cada novo cliente ativo compra em média ${fmtMoeda(ticketNovos)}/mês, contra ${fmtMoeda(ticketBase)}/mês da base mais antiga (${fmtPct(ticketNovos / ticketBase)} do ticket).`);
    if (semCompra.length) insights.push(`${semCompra.length} cadastros (${fmtPct(semCompra.length / novos.length)}) não têm nenhuma compra registrada: são oportunidade direta de visita ou contato.`);
    if (parou.length) insights.push(`${parou.length} clientes compraram mas pararam nos últimos 3 meses; juntos já somavam ${fmtMoeda(fatParou)}. Vale reativar.`);
    if (concTop5 != null && novos.length > 5) insights.push(`Os 5 maiores respondem por ${fmtPct(concTop5)} do faturamento dos novos: ${top5.map(n => n.nome).join(", ")}.`);
    if (lagMed != null) insights.push(`Entre o cadastro e a primeira compra passam, tipicamente, ${lagMed === 0 ? "menos de 1 mês" : `${lagMed} mês(es)`}.`);
  }

  function exportar() {
    baixarExcel([
      { nome: "Resumo", linhas: [["Indicador", "Valor"], ["Período de cadastro", `${labelMes(ini)} a ${labelMes(fim)}`], ["Clientes novos", novos.length], ["Já compraram", comCompra.length], ["Ativos nos últimos 3 meses", ativosNovos.length], ["Faturamento acumulado dos novos", n2(fatNovos)], ["Faturamento 12m dos novos", n2(novos12)], ["Faturamento 12m da empresa", n2(empresa12)], ["% da empresa (12m)", n2(shareEmpresa)], ["Ticket mensal novo ativo", n2(ticketNovos)], ["Ticket mensal base antiga ativo", n2(ticketBase)]] },
      { nome: "Impacto mensal", linhas: [["Mês", "Novos", "Base antiga", "% novos"], ...serie.map(s => [s.mes, s.Novos, s["Base antiga"], n2(s.share)])] },
      { nome: "Turmas", linhas: [["Mês de cadastro", "Clientes", "Já compraram", "% ativação", "Fat. acumulado", "Ativos 3m", "M0", "M1", "M2", "M3", "M4", "M5", "M6"], ...coortes.map(c => [labelMes(c.mes), c.qtd, c.ativ, n2(c.pctAtiv), n2(c.fat), c.ativos3, ...c.ret.map(n2)])] },
      { nome: "Por tipo", linhas: [["Tipo", "Novos", "Já compraram", "Fat. acumulado", "Ativos 3m", "Fat. últimos 3m"], ...porFam.map(f => [f.nome, f.qtd, f.ativ, n2(f.fat), f.ativos3, n2(f.fat3)])] },
      { nome: "Clientes novos", linhas: [["Cliente", "Grupo", "Vendedor", "Cadastro", "1ª compra", "Meses até 1ª compra", "Fat. acumulado", "Fat. últimos 3m", "Situação"], ...[...novos].sort((a, b) => b.fatTotal - a.fatTotal).map(n => [n.nome, n.grupo, vendDe(n), labelMes(n.criac), labelMes(n.prim), n.lag == null ? "" : n.lag, n2(n.fatTotal), n2(n.fat3), status(n)[0]])] },
    ]);
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <div style={{ color: "#8a948d", fontSize: 12 }}>
          Impacto dos clientes novos nas vendas · meses fechados até {labelMes(ultimoFechado)}{emAndamento ? ` (${labelMes(emAndamento)} em andamento não entra)` : ""}
        </div>
        <button style={btn} onClick={exportar}>📊 Exportar Excel</button>
      </div>
      {filtros}

      {!novos.length ? <div style={{ ...painel, color: "#aaa" }}>Nenhum cliente cadastrado nesse período e nesses grupos.</div> : (
        <>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
            <Cartao rotulo="Clientes novos" valor={String(novos.length)} nota={`${labelMes(ini)} a ${labelMes(fim)}`} />
            <Cartao rotulo="% do total de cadastros" valor={fmtPct(novos.length + base.length ? novos.length / (novos.length + base.length) : null, 1)} nota={`Total cadastrado: ${(novos.length + base.length).toLocaleString("pt-BR")} clientes`} />
            <Cartao rotulo="Já compraram" valor={fmtPct(pctAtiv)} nota={`${comCompra.length} de ${novos.length}`} cor={pctAtiv >= 0.7 ? VERDE : pctAtiv >= 0.5 ? OURO : VERMELHO} />
            <Cartao rotulo="Ativos (3 meses)" valor={fmtPct(pctAtivos3)} nota={`${ativosNovos.length} compraram em ${labelMes(ult3[2])}–${labelMes(ult3[0])}`} />
            <Cartao rotulo="Faturamento acumulado" valor={fmtMoeda(fatNovos)} nota="desde o cadastro" />
            <Cartao rotulo="% da empresa (12 meses)" valor={fmtPct(shareEmpresa, 1)} nota={`${fmtMoeda(novos12)} de ${fmtMoeda(empresa12)}`} />
            <Cartao rotulo="Ticket mensal do novo ativo" valor={fmtMoeda(ticketNovos)} nota={`Base antiga: ${fmtMoeda(ticketBase)}/mês`} />
          </div>

          <Secao titulo="Leitura rápida">
            <ul style={{ margin: 0, paddingLeft: 18, color: "#ddd", fontSize: 14, lineHeight: 1.7 }}>
              {insights.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          </Secao>

          <Secao titulo="Quanto os novos pesam no faturamento" sub="Barras: faturamento mensal dos clientes novos (cadastrados no período) e da base antiga, dos grupos selecionados. Linha: % que os novos representam.">
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={serie} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2E3831" />
                <XAxis dataKey="mes" tick={{ fill: "#fff", fontSize: 12 }} />
                <YAxis yAxisId="v" tick={{ fill: "#ccc", fontSize: 12 }} tickFormatter={fmtK} />
                <YAxis yAxisId="p" orientation="right" tick={{ fill: "#ccc", fontSize: 12 }} tickFormatter={v => `${v}%`} />
                <Tooltip contentStyle={{ background: "#15201A", border: "1px solid #333" }} formatter={(v, n) => (n === "% novos" ? `${v}%` : fmtMoeda(v))} />
                <Legend />
                <Bar yAxisId="v" stackId="a" dataKey="Base antiga" fill="#025F1D" />
                <Bar yAxisId="v" stackId="a" dataKey="Novos" fill={OURO} radius={[3, 3, 0, 0]} />
                <Line yAxisId="p" type="monotone" name="% novos" dataKey={d => (d.share == null ? null : Math.round(d.share * 1000) / 10)} stroke="#fff" strokeWidth={2} dot={{ r: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
            <div style={{ color: "#8a948d", fontSize: 12, marginTop: 6 }}>
              Nos últimos 3 meses os novos responderam por {fmtPct(share3, 1)} do faturamento dos grupos selecionados{ultMesFilt ? ` (em ${ultMesFilt.mes}: ${fmtPct(ultMesFilt.share, 1)})` : ""}.
            </div>
          </Secao>

          <Secao titulo="Turmas por mês de cadastro" sub="Para cada mês de cadastro: quantos clientes entraram, quantos compraram e quanto geraram. M0 = mês do cadastro, M1 = mês seguinte etc.: % da turma que comprou naquele mês (verde ≥ 60%, amarelo 30–59%, vermelho < 30%).">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={coortes.map(c => ({ mes: labelMes(c.mes), Cadastrados: c.qtd, "Já compraram": c.ativ, "Ativos 3m": c.ativos3 }))} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2E3831" />
                <XAxis dataKey="mes" tick={{ fill: "#fff", fontSize: 12 }} />
                <YAxis tick={{ fill: "#ccc", fontSize: 12 }} allowDecimals={false} />
                <Tooltip contentStyle={{ background: "#15201A", border: "1px solid #333" }} />
                <Legend />
                <Bar dataKey="Cadastrados" fill="#6b7a70" />
                <Bar dataKey="Já compraram" fill={OURO} />
                <Bar dataKey="Ativos 3m" fill="#025F1D" />
              </BarChart>
            </ResponsiveContainer>
            <div style={{ height: 10 }} />
            <Tabela>
              <thead><tr><th style={{ ...th, textAlign: "left" }}>Cadastro</th><th style={th}>Clientes</th><th style={th}>Já compraram</th><th style={th}>Fat. acumulado</th><th style={th}>Fat./cliente</th><th style={th}>Ativos 3m</th>{[0, 1, 2, 3, 4, 5, 6].map(k => <th key={k} style={th}>M{k}</th>)}</tr></thead>
              <tbody>
                {coortes.map(c => (
                  <tr key={c.mes}>
                    <td style={tdL}>{labelMes(c.mes)}</td><td style={td}>{c.qtd}</td>
                    <td style={td}>{c.qtd ? `${c.ativ} (${fmtPct(c.pctAtiv)})` : "—"}</td>
                    <td style={td}>{fmtMoeda(c.fat)}</td><td style={td}>{c.qtd ? fmtMoeda(c.fat / c.qtd) : "—"}</td>
                    <td style={td}>{c.qtd ? `${c.ativos3} (${fmtPct(c.ativos3 / c.qtd)})` : "—"}</td>
                    {c.ret.map((p, k) => <td key={k} style={{ ...td, background: corCalor(p) }}>{p == null ? "" : fmtPct(p)}</td>)}
                  </tr>
                ))}
              </tbody>
            </Tabela>
          </Secao>

          <Secao titulo="Por tipo de cliente">
            <Tabela>
              <thead><tr><th style={{ ...th, textAlign: "left" }}>Tipo</th><th style={th}>Novos</th><th style={th}>Já compraram</th><th style={th}>Ativos 3m</th><th style={th}>Fat. acumulado</th><th style={th}>Fat./cliente</th><th style={th}>Últimos 3 meses</th></tr></thead>
              <tbody>
                {porFam.map(f => (
                  <tr key={f.id}><td style={tdL}>{f.nome}</td><td style={td}>{f.qtd}</td><td style={td}>{f.ativ} ({fmtPct(f.ativ / f.qtd)})</td><td style={td}>{f.ativos3} ({fmtPct(f.ativos3 / f.qtd)})</td>
                    <td style={td}>{fmtMoeda(f.fat)}</td><td style={td}>{fmtMoeda(f.fat / f.qtd)}</td><td style={td}>{fmtMoeda(f.fat3)}</td></tr>
                ))}
              </tbody>
            </Tabela>
          </Secao>

          <Secao titulo="Por vendedor" sub="Vendedor = quem mais faturou com o cliente nos últimos 24 meses do ERP (clientes sem venda registrada ficam em 'Sem vendedor'). Mostra quem está convertendo os cadastros novos em compra.">
            {!vendPorCli ? <div style={{ color: "#8a948d", fontSize: 13 }}>Carregando vendedores do ERP…</div> : (() => {
              const mapa = {};
              novos.forEach(n => {
                const v = vendDe(n) || "Sem vendedor";
                const o = mapa[v] || (mapa[v] = { v, qtd: 0, ativ: 0, ativos3: 0, fat: 0, fat3: 0, sem: 0 });
                o.qtd++; if (n.fatTotal > 0) o.ativ++; else o.sem++; if (n.ativo) o.ativos3++; o.fat += n.fatTotal; o.fat3 += n.fat3;
              });
              const linhasV = Object.values(mapa).sort((a, b) => b.fat - a.fat);
              return (
                <Tabela>
                  <thead><tr><th style={{ ...th, textAlign: "left" }}>Vendedor</th><th style={th}>Novos</th><th style={th}>Já compraram</th><th style={th}>Sem compra</th><th style={th}>Ativos 3m</th><th style={th}>Fat. acumulado</th><th style={th}>Fat./cliente</th><th style={th}>Últimos 3 meses</th></tr></thead>
                  <tbody>
                    {linhasV.map(o => (
                      <tr key={o.v}><td style={tdL}>{o.v}</td><td style={td}>{o.qtd}</td><td style={td}>{o.ativ} ({fmtPct(o.ativ / o.qtd)})</td><td style={{ ...td, color: o.sem ? VERMELHO : "#ddd" }}>{o.sem}</td>
                        <td style={td}>{o.ativos3} ({fmtPct(o.ativos3 / o.qtd)})</td><td style={td}>{fmtMoeda(o.fat)}</td><td style={td}>{fmtMoeda(o.fat / o.qtd)}</td><td style={td}>{fmtMoeda(o.fat3)}</td></tr>
                    ))}
                  </tbody>
                </Tabela>
              );
            })()}
          </Secao>

          <MapaNovos novos={novos} gasUrl={gasUrl} />

          <Secao titulo="Clientes novos, um a um" sub="Ordenados pelo faturamento acumulado. Situação: Ativo (comprou nos últimos 3 meses), Parou (já comprou, mas não nos últimos 3 meses) ou Sem compra (cadastro sem faturamento registrado).">
            <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
              <label style={{ color: "#ddd", fontSize: 13, display: "flex", alignItems: "center", gap: 5 }}>
                <input type="checkbox" checked={soSemCompra} onChange={e => setSoSemCompra(e.target.checked)} style={{ accentColor: "#025F1D" }} /> Só cadastros sem compra ({semCompra.length})
              </label>
              <span style={{ color: "#8a948d", fontSize: 12 }}>{lista.length} de {listaBase.length}</span>
            </div>
            <Tabela>
              <thead><tr><th style={{ ...th, textAlign: "left" }}>Cliente</th><th style={{ ...th, textAlign: "left" }}>Grupo</th><th style={{ ...th, textAlign: "left" }}>Vendedor</th><th style={th}>Cadastro</th><th style={th}>1ª compra</th><th style={th}>Fat. acumulado</th><th style={th}>Últimos 3m</th><th style={{ ...th, textAlign: "left" }}>Situação</th></tr></thead>
              <tbody>
                {lista.map(n => { const [txt, cor] = status(n); return (
                  <tr key={n.cod}><td style={{ ...tdL, color: "#fff" }}>{n.nome}</td><td style={{ ...tdL, color: "#9aa59d" }}>{n.grupo}</td><td style={{ ...tdL, color: "#9aa59d" }}>{vendDe(n) || "—"}</td><td style={td}>{labelMes(n.criac)}</td><td style={td}>{labelMes(n.prim)}</td>
                    <td style={td}>{fmtMoeda(n.fatTotal)}</td><td style={td}>{fmtMoeda(n.fat3)}</td><td style={{ ...tdL, color: cor, fontWeight: 700 }}>{txt}</td></tr>); })}
              </tbody>
            </Tabela>
            {listaBase.length > 30 && <div style={{ marginTop: 10 }}><button style={btn} onClick={() => setMostrarTodos(v => !v)}>{mostrarTodos ? "Mostrar só os 30 primeiros" : `Mostrar todos (${listaBase.length})`}</button></div>}
          </Secao>
        </>
      )}
    </div>
  );
}
