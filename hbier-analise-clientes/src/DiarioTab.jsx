import React, { useEffect, useMemo, useState, lazy, Suspense } from "react";
import { carregarDiario, diarioEmCache, carregarModelos, gravarModelos, modelosLocais } from "./diarioData.js";
import { acompanharPlano } from "./projecaoModelo.js";
import AcompanhamentoPlano from "./AcompanhamentoPlano.jsx";
const addMesStr = (m, k) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1)); return d.toISOString().slice(0, 7); };
import { carregarClimaDiario, climaDiarioEmCache, resumoClima } from "./climaData.js";
const MapaCalor = lazy(() => import("./MapaCalor.jsx"));
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";

/*
  Aba DIÁRIO / SEMANAL — vendas por dia, semana ou mês direto do ERP (saídas, valor cobrado), com busca por cliente.
  Fonte: doGet?diario=1 (Code.gs v4.1). Semana = ISO (segunda a domingo), numerada como no ERP (ex.: 36/2026).
*/
const fmtN = (v, d = 1) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
function fimDoBucket(ch, agr) { if (agr === "dia") return ch; if (agr === "semana") return addDias(ch, 6); const [a, m] = ch.split("-").map(Number); return `${ch}-${String(new Date(a, m, 0).getDate()).padStart(2, "0")}`; }
function iniDoBucket(ch, agr) { return agr === "mes" ? `${ch}-01` : ch; }
function LinhaClima({ clima, chave, agr }) {
  if (!clima || !chave) return null;
  const r = resumoClima(clima, iniDoBucket(chave, agr), fimDoBucket(chave, agr));
  if (!r) return <div style={{ color: "#8a948d", fontSize: 11.5 }}>🌡️ sem dados de clima neste período</div>;
  const parcial = r.n < r.total;
  return (
    <div style={{ color: "#b9c2bb", fontSize: 11.5, marginTop: 1 }}>
      🌡️ máx {fmtN(r.tmax)} °C · mín {fmtN(r.tmin)} °C · média {fmtN(r.tmed)} °C
      {agr !== "dia" && <> · {r.calor} dia{r.calor === 1 ? "" : "s"} de calor</>}
      {" "}· chuva {agr === "dia" ? `${fmtN(r.prec)} mm` : `${fmtN(r.prec, 0)} mm (${fmtN(r.prec / r.n)} mm/dia · ${r.chuvaD} dia${r.chuvaD === 1 ? "" : "s"} de chuva)`}
      {parcial ? ` · ${r.n} de ${r.total} dias` : ""}
    </div>
  );
}
function TooltipDiario({ refNome, active, payload, label, fmtMed, comparar, agr, clima }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div style={{ background: "#0E1510", border: "1px solid #2E3831", color: "#fff", borderRadius: 6, padding: "8px 12px", fontSize: 13, maxWidth: 520 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{label}{row.rotAnt && comparar ? ` (${refNome}: ${row.rotAnt})` : ""}</div>
      {payload.map(p => {
        const ant = p.dataKey === "ant";
        return (
          <div key={p.dataKey} style={{ marginBottom: 3 }}>
            <div style={{ color: p.color || p.stroke || p.fill || "#fff", fontWeight: 600 }}>{p.name}: {p.value == null ? "—" : fmtMed(p.value)}</div>
            {clima && <LinhaClima clima={clima} chave={ant ? row.chaveAnt : row.chave} agr={agr} />}
          </div>
        );
      })}
      {comparar && row.ant != null && row.v != null && (
        <div style={{ marginTop: 4, fontWeight: 700, color: row.ant > 0 ? (row.v >= row.ant ? "#3FAE5F" : "#E10600") : "#8a948d" }}>
          Variação: {row.ant > 0 ? fmtPct(row.v / row.ant - 1) : `sem base no ${refNome}`}
        </div>
      )}
    </div>
  );
}
const OURO = "#C99700", VERDE = "#3FAE5F", VERMELHO = "#E10600";
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
// mesmas faixas de categoria da aba Global
const FAMILIAS = [
  { id: "c12", nome: "Categoria 1 e 2" }, { id: "c3", nome: "Categoria 3" }, { id: "c4", nome: "Categoria 4" },
  { id: "c56", nome: "Categoria 5, 6 e Venda Online" }, { id: "?", nome: "Sem grupo" },
];
const EMBAL = [{ id: "chope", nome: "🍺 Chope" }, { id: "pet", nome: "🧴 Pet" }, { id: "outros", nome: "📦 Outros" }];

const pad2 = n => String(n).padStart(2, "0");
const fmtMoeda = v => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }));
const fmtNum = (v, d = 0) => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: d }));
const fmtPct = v => (v == null || !isFinite(v) ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const semAcento = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function famDoGrupo(g) {
  const n = String(g || "").trim().toUpperCase();
  if (!n) return "?";
  if (n.includes("ONLINE")) return "c56";
  const m = n.match(/^([1-6])(?![0-9])/);
  if (!m) return "?";
  return m[1] === "1" || m[1] === "2" ? "c12" : m[1] === "3" ? "c3" : m[1] === "4" ? "c4" : "c56";
}
function embalagem(p) { const n = String(p || "").toUpperCase(); return n.includes("CHOPE") ? "chope" : /\bPET\b/.test(n) ? "pet" : "outros"; }
function litrosPorUnidade(nome) {
  const n = (nome || "").toUpperCase();
  if (/500\s*ML/.test(n)) return 0.5;
  if (/\b2\s*L\b/.test(n)) return 2;
  if (/\b1\s*L\b/.test(n)) return 1;
  return null;
}
// datas como UTC puro (sem fuso)
const toD = iso => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const toISO = d => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const addDias = (iso, n) => { const d = toD(iso); d.setUTCDate(d.getUTCDate() + n); return toISO(d); };
const inicioSemana = iso => { const d = toD(iso); const w = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - w); return toISO(d); };
function semanaISO(iso) { // número da semana ISO e ano
  const d = toD(inicioSemana(iso)); d.setUTCDate(d.getUTCDate() + 3); // quinta
  const ano = d.getUTCFullYear(); const j1 = Date.UTC(ano, 0, 1);
  return { ano, sem: Math.floor((d.getTime() - j1) / 864e5 / 7) + 1 };
}
const dataBR = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const diaMesBR = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
function chaveBucket(iso, agr) { return agr === "dia" ? iso : agr === "semana" ? inicioSemana(iso) : iso.slice(0, 7); }
function proximoBucket(ch, agr) {
  if (agr === "dia") return addDias(ch, 1);
  if (agr === "semana") return addDias(ch, 7);
  const [a, m] = ch.split("-").map(Number); const t = a * 12 + m; return `${Math.floor(t / 12)}-${pad2((t % 12) + 1)}`;
}
function rotuloBucket(ch, agr) {
  if (agr === "dia") return `${diaMesBR(ch)} ${DIAS[toD(ch).getUTCDay()]}`;
  if (agr === "semana") { const s = semanaISO(ch); return `${pad2(s.sem)}/${s.ano}`; }
  return `${MESES[+ch.slice(5, 7) - 1]}/${ch.slice(2, 4)}`;
}
function listaBuckets(ini, fim, agr) {
  const out = []; let c = chaveBucket(ini, agr); const ultimo = chaveBucket(fim, agr); let g = 0;
  while (c <= ultimo && g++ < 2000) { out.push(c); c = proximoBucket(c, agr); }
  return out;
}
function deslocaAno(iso, agr) { // mesmo período do ano anterior (alinhado por dia da semana quando dia/semana)
  if (agr === "mes") { return `${+iso.slice(0, 4) - 1}${iso.slice(4)}`; }
  return addDias(iso, -364);
}

const REFS = { ano: "ano anterior", mes: "mês anterior", periodo: "período anterior" };
function shiftMes(iso) { const [a, m, d] = iso.split("-").map(Number); const u = new Date(Date.UTC(a, m - 2, 1)); const max = new Date(Date.UTC(u.getUTCFullYear(), u.getUTCMonth() + 1, 0)).getUTCDate(); return toISO(new Date(Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), Math.min(d, max)))); }
function faixaRef(ini, fim, agr, ref) { // período de referência da comparação
  const n = Math.round((toD(fim) - toD(ini)) / 86400000);
  if (ref === "mes") { const i2 = shiftMes(ini); return agr === "mes" ? [i2, shiftMes(fim)] : [i2, addDias(i2, n)]; }
  if (ref === "periodo") return [addDias(ini, -(n + 1)), addDias(ini, -1)];
  return [deslocaAno(ini, agr), deslocaAno(fim, agr)];
}

const painel = { background: "#15201A", border: "1px solid #2E3831", borderRadius: 10, padding: "14px 16px", marginBottom: 18 };
const th = { textAlign: "right", padding: "7px 8px", color: OURO, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.3, borderBottom: "1px solid #2E3831", whiteSpace: "nowrap", background: "#111812", position: "sticky", top: 0 };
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
      {sub ? <div style={{ color: "#8a948d", fontSize: 12, margin: "2px 0 12px" }}>{sub}</div> : <div style={{ height: 10 }} />}
      {children}
    </div>
  );
}
function Cartao({ rotulo, valor, nota, cor }) {
  return (
    <div style={{ background: "#15201A", borderRadius: 10, padding: "14px 16px", flex: "1 1 160px", minWidth: 160, border: "1px solid #2E3831" }}>
      <div style={{ color: OURO, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>{rotulo}</div>
      <div style={{ color: cor || "#fff", fontSize: 24, fontWeight: 800 }}>{valor}</div>
      {nota && <div style={{ color: "#8a948d", fontSize: 12, marginTop: 4 }}>{nota}</div>}
    </div>
  );
}

async function baixarExcel(abas) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  abas.forEach(a => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a.linhas), a.nome.slice(0, 31)));
  XLSX.writeFile(wb, `HBier_Diario_Semanal_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export default function DiarioTab({ gasUrl }) {
  const [dados, setDados] = useState(() => diarioEmCache());
  const [erro, setErro] = useState("");
  const [agr, setAgr] = useState("dia");
  const [atalhoSel, setAtalhoSel] = useState("hoje");
  // projeção salva para acompanhar (v11.21)
  const [modelos, setModelos] = useState(() => modelosLocais());
  const [planoId, setPlanoId] = useState(() => { try { return localStorage.getItem("hbier_diario_plano") || ""; } catch (e) { return ""; } });
  const [msgPlano, setMsgPlano] = useState("");
  useEffect(() => { carregarModelos(gasUrl).then(setModelos).catch(() => {}); }, [gasUrl]);
  useEffect(() => { try { localStorage.setItem("hbier_diario_plano", planoId); } catch (e) { /* ok */ } }, [planoId]);
  const [medida, setMedida] = useState("valor");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [fams, setFams] = useState(FAMILIAS.map(f => f.id));
  const [embs, setEmbs] = useState(["chope", "pet", "outros"]);
  const [vendSel, setVendSel] = useState("");
  const [clientesSel, setClientesSel] = useState([]); // índices
  const [busca, setBusca] = useState("");
  const [comparar, setComparar] = useState(true);
  const [ref, setRef] = useState("ano"); // referência da comparação: ano | mes | periodo
  const refNome = REFS[ref];
  const [mostraClima, setMostraClima] = useState(false);
  const [climaDia, setClimaDia] = useState(() => climaDiarioEmCache());
  const [erroClima, setErroClima] = useState("");
  useEffect(() => {
    if (!mostraClima || climaDia) return;
    let vivo = true;
    carregarClimaDiario().then(d => { if (vivo) { setClimaDia(d); setErroClima(""); } }).catch(() => { if (vivo) setErroClima("Não foi possível buscar o clima agora (Open-Meteo)."); });
    return () => { vivo = false; };
  }, [mostraClima, climaDia]);

  useEffect(() => {
    let vivo = true;
    const aplicar = (j, manterFiltros) => {
      setDados(j);
      if (manterFiltros) return;
      const d0 = new Date(); const hj = `${d0.getFullYear()}-${pad2(d0.getMonth() + 1)}-${pad2(d0.getDate())}`;
      setIni(hj); setFim(hj); setAgr("dia"); setAtalhoSel("hoje"); // abre em Dia + Hoje
    };
    const local = diarioEmCache();
    if (local) aplicar(local, false);
    carregarDiario(gasUrl).then(j => { if (vivo) aplicar(j, !!local); })
      .catch(e => { if (vivo && !local) setErro(e.message || "Falha ao buscar os dados diários. Tente recarregar o app."); });
    return () => { vivo = false; };
  }, [gasUrl]);

  const meta = useMemo(() => {
    if (!dados) return null;
    return {
      fam: dados.clientes.map(c => famDoGrupo(c[2])),
      emb: dados.produtos.map(embalagem),
      lpu: dados.produtos.map(litrosPorUnidade),
      min: dados.linhas.length ? dados.linhas[0][0] : "",
    };
  }, [dados]);

  const sugestoes = useMemo(() => {
    if (!dados || busca.trim().length < 2) return [];
    const q = semAcento(busca);
    return dados.clientes.map((c, i) => [c, i]).filter(([c, i]) => !clientesSel.includes(i) && (semAcento(c[1]).includes(q) || String(c[0]).includes(q))).slice(0, 8);
  }, [dados, busca, clientesSel]);

  // linhas filtradas (sem filtro de data) e função que calcula as séries para qualquer janela
  const passa = useMemo(() => {
    if (!dados) return () => false;
    const vendIdx = vendSel === "" ? null : Number(vendSel);
    const cs = clientesSel.length ? new Set(clientesSel) : null;
    return l => {
      if (!fams.includes(meta.fam[l[1]])) return false;
      if (!embs.includes(meta.emb[l[2]])) return false;
      if (vendIdx !== null && l[3] !== vendIdx) return false;
      if (cs && !cs.has(l[1])) return false;
      return true;
    };
  }, [dados, meta, fams, embs, vendSel, clientesSel]);

  const valorMed = l => (medida === "valor" ? l[6] : medida === "litros" ? l[5] : (meta.lpu[l[2]] ? l[5] / meta.lpu[l[2]] : 0));

  function serie(i, f) {
    const buckets = listaBuckets(i, f, agr);
    const mapa = {}; buckets.forEach(b => (mapa[b] = { valor: 0, litros: 0, un: 0, ped: 0, cli: new Set() }));
    for (const l of dados.linhas) {
      if (l[0] < i || l[0] > f || !passa(l)) continue;
      const o = mapa[chaveBucket(l[0], agr)]; if (!o) continue;
      o.valor += l[6]; o.litros += l[5]; o.ped += l[7]; o.cli.add(l[1]);
      if (meta.lpu[l[2]]) o.un += l[5] / meta.lpu[l[2]];
    }
    return buckets.map(b => ({ chave: b, rotulo: rotuloBucket(b, agr), valor: mapa[b].valor, litros: mapa[b].litros, un: mapa[b].un, ped: mapa[b].ped, clientes: mapa[b].cli.size }));
  }

  const calc = useMemo(() => {
    if (!dados || !ini || !fim || ini > fim) return null;
    const atual = serie(ini, fim);
    const ant = comparar ? serie(...faixaRef(ini, fim, agr, ref)) : [];
    const pick = o => (medida === "valor" ? o.valor : medida === "litros" ? o.litros : o.un);
    const grafico = atual.map((o, k) => ({ ...o, v: pick(o), ant: ant[k] ? pick(ant[k]) : null, rotAnt: ant[k] ? ant[k].rotulo : "", chaveAnt: ant[k] ? ant[k].chave : null }));
    // totais do período (clientes distintos de verdade)
    const cli = {}; let valor = 0, litros = 0, un = 0, ped = 0; const porCli = {}; const detalhe = {};
    for (const l of dados.linhas) {
      if (l[0] < ini || l[0] > fim || !passa(l)) continue;
      valor += l[6]; litros += l[5]; ped += l[7]; cli[l[1]] = 1;
      if (meta.lpu[l[2]]) un += l[5] / meta.lpu[l[2]];
      const c = porCli[l[1]] || (porCli[l[1]] = { i: l[1], valor: 0, litros: 0, ped: 0, ultima: "", dias: new Set() });
      c.valor += l[6]; c.litros += l[5]; c.ped += l[7]; c.dias.add(l[0]); if (l[0] > c.ultima) c.ultima = l[0];
      const kd = l[0] + "|" + l[1];
      const d = detalhe[kd] || (detalhe[kd] = { iso: l[0], i: l[1], valor: 0, litros: 0, ped: 0, itens: [], vend: new Set() });
      d.valor += l[6]; d.litros += l[5]; d.ped += l[7]; d.vend.add(dados.vendedores[l[3]]);
      d.itens.push([dados.produtos[l[2]], l[4], l[5], l[6]]);
    }
    // por categoria (mesma medida escolhida) e por cidade (para o mapa)
    const faixas = {}, cidades = {}; let temCidade = false;
    const medidaDe = l => (medida === "valor" ? l[6] : medida === "litros" ? l[5] : (meta.lpu[l[2]] ? l[5] / meta.lpu[l[2]] : 0));
    for (const l of dados.linhas) {
      if (l[0] < ini || l[0] > fim || !passa(l)) continue;
      const fx = meta.fam[l[1]];
      const o = faixas[fx] || (faixas[fx] = { v: 0, ant: 0, valor: 0, ped: 0, cli: new Set() });
      o.v += medidaDe(l); o.valor += l[6]; o.ped += l[7]; o.cli.add(l[1]);
      const c = dados.clientes[l[1]];
      if (c[3]) {
        temCidade = true;
        const kc = c[3] + "|" + (c[4] || "") + "|" + (c[5] || "");
        const oc = cidades[kc] || (cidades[kc] = { cidade: c[3], uf: c[4] || "", bairro: c[5] || "", valor: 0, cli: new Set() });
        oc.valor += medidaDe(l); oc.cli.add(l[1]);
      }
    }
    if (comparar) {
      const [i2, f2] = faixaRef(ini, fim, agr, ref);
      for (const l of dados.linhas) {
        if (l[0] < i2 || l[0] > f2 || !passa(l)) continue;
        const fx = meta.fam[l[1]];
        const o = faixas[fx] || (faixas[fx] = { v: 0, ant: 0, valor: 0, ped: 0, cli: new Set() });
        o.ant += medidaDe(l);
      }
    }
    const porFaixa = FAMILIAS.filter(f => faixas[f.id]).map(f => ({ id: f.id, nome: f.nome, v: faixas[f.id].v, ant: faixas[f.id].ant, ped: faixas[f.id].ped, nCli: faixas[f.id].cli.size }));
    const pontosMapa = Object.values(cidades).map(o => ({ cidade: o.cidade, uf: o.uf, bairro: o.bairro, valor: o.valor, clientes: o.cli.size }));
    const rank = Object.values(porCli).sort((a, b) => b.valor - a.valor);
    const det = Object.values(detalhe).sort((a, b) => (a.iso < b.iso ? 1 : a.iso > b.iso ? -1 : b.valor - a.valor));
    const comValor = atual.filter(o => o.valor > 0);
    // período em andamento (último bucket pode estar incompleto): destaca só melhor/pior dos anteriores
    const completos = atual.length > 1 ? atual.slice(0, -1).filter(o => o.valor > 0) : comValor;
    const melhor = completos.length ? completos.reduce((a, b) => (pick(b) > pick(a) ? b : a)) : null;
    const pior = completos.length ? completos.reduce((a, b) => (pick(b) < pick(a) ? b : a)) : null;
    let valorAnt = null, litrosAnt = null;
    if (comparar && ant.length) { valorAnt = ant.reduce((s, o) => s + pick(o), 0); litrosAnt = ant.reduce((s, o) => s + o.litros, 0); }
    const total = medida === "valor" ? valor : medida === "litros" ? litros : un;
    return { grafico, tabela: atual, porFaixa, pontosMapa, temCidade, rank, det, valor, litros, un, ped, nCli: Object.keys(cli).length, melhor, pior, pick, total, valorAnt, litrosAnt };
  }, [dados, ini, fim, agr, medida, comparar, ref, passa, meta]);

  const modeloPlano = modelos.find(m => m.id === planoId) || null;
  const dataPlanoDe = m => { const c = m.config || {}; if (c.dataPlano) return c.dataPlano; const t = m.atualizadoEm || m.criadoEm; return t ? new Date(t).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) : ""; };
  // v11.28: o mês acompanhado segue a data "até" do filtro. Mês fora do plano congelado = plano retroativo
  // (o mesmo modelo aplicado no dia 1 daquele mês, só com as vendas anteriores a ele).
  const hojeIso = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const mesFoco = (fim || hojeIso).slice(0, 7);
  const medida2 = medida === "valor" ? "litros" : "valor"; // a outra medida, mostrada junto (volume ↔ faturamento)
  const montarAc = (med) => {
    if (!dados || !modeloPlano || medida === "unidades") return null;
    const c = modeloPlano.config || {};
    const base = { dados, medida: med, K: c.K || 4, hoje: hojeIso, embs, ...(c.atipicos ? { atipicos: c.atipicos } : {}) };
    try {
      const congelado = acompanharPlano({ ...base, nMeses: c.nMeses || 3, dataPlano: dataPlanoDe(modeloPlano) });
      if (congelado.meses.includes(mesFoco)) return { ...congelado, retro: false };
      const mesHoje = hojeIso.slice(0, 7);
      if (mesFoco <= mesHoje) return { ...acompanharPlano({ ...base, nMeses: 1, dataPlano: `${mesFoco}-01` }), retro: true };
      let n = 1; for (let m = mesHoje; m < mesFoco; m = addMesStr(m, 1)) n++;
      return { ...acompanharPlano({ ...base, nMeses: n, dataPlano: hojeIso }), retro: true };
    } catch (e) { return null; }
  };
  const ac = useMemo(() => montarAc(medida), [dados, modeloPlano, medida, embs, mesFoco]);
  const ac2 = useMemo(() => montarAc(medida2), [dados, modeloPlano, medida, medida2, embs, mesFoco]);
  function irParaMes(m) {
    const ult = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
    const f = `${m}-${String(ult).padStart(2, "0")}`;
    setIni(`${m}-01`); setFim(f > hojeIso ? hojeIso : f); setAtalhoSel("");
  }
  const graficoPlano = useMemo(() => {
    if (!calc) return [];
    if (!ac) return calc.grafico;
    return calc.grafico.map(o => {
      const de = iniDoBucket(o.chave, agr), ate = fimDoBucket(o.chave, agr);
      let soma = 0, tem = false;
      for (let d = de; d <= ate; d = addDias(d, 1)) { const v = ac.metaDia(d); if (v != null) { soma += v; tem = true; } }
      return { ...o, meta: tem && (agr !== "dia" || soma > 0) ? soma : null }; // no dia a dia, fim de semana fica sem meta
    });
  }, [calc, ac, agr]);
  function recongelarPlano() {
    if (!modeloPlano) return;
    const hj = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const lista = modelos.map(m => (m.id === modeloPlano.id ? { ...m, config: { ...(m.config || {}), dataPlano: hj }, atualizadoEm: new Date().toISOString() } : m));
    setModelos(lista); setMsgPlano("Salvando…");
    gravarModelos(gasUrl, lista).then(() => setMsgPlano("✔ Plano recongelado com a projeção de hoje.")).catch(e => setMsgPlano("⚠️ " + e.message));
  }

  const unid = medida === "valor" ? "R$" : medida === "litros" ? "L" : "un";
  const fmtMed = v => (medida === "valor" ? fmtMoeda(v) : medida === "litros" ? `${fmtNum(v)} L` : `${fmtNum(v)} un`);
  const fmtEixo = v => (medida === "valor" ? `R$${fmtNum(v / 1000)}k` : v >= 1000 ? `${fmtNum(v / 1000, 1)}k` : fmtNum(v));
  const tituloAgr = agr === "dia" ? "Dia a dia" : agr === "semana" ? "Semana a semana" : "Mês a mês";

  function atalho(tipo) {
    if (!dados) return;
    setAtalhoSel(tipo);
    const d0 = new Date(); const hoje = `${d0.getFullYear()}-${pad2(d0.getMonth() + 1)}-${pad2(d0.getDate())}`;
    if (tipo === "hoje" || tipo === "ontem") {
      const dia = tipo === "hoje" ? hoje : addDias(hoje, -1);
      setIni(dia); setFim(dia); setAgr("dia"); return;
    }
    const f = dados.ate || fim; let i;
    if (tipo === "semana") { const dt = new Date(f + "T12:00:00"); const dow = (dt.getDay() + 6) % 7; i = addDias(f, -dow); } // segunda-feira da semana de f
    else if (tipo === "15") i = addDias(f, -14);
    else if (tipo === "30") i = addDias(f, -29);
    else if (tipo === "90") i = addDias(f, -83);
    else if (tipo === "mes") i = `${f.slice(0, 7)}-01`;
    else if (tipo === "ano") i = `${f.slice(0, 4)}-01-01`;
    else i = meta.min;
    setIni(i); setFim(f);
    if ((tipo === "30" || tipo === "15" || tipo === "semana") && (agr === "mes" || (tipo !== "30" && agr === "semana"))) setAgr("dia");
  }
  const alterna = (lista, setLista, id) => setLista(lista.includes(id) ? lista.filter(x => x !== id) : [...lista, id]);

  function exportar() {
    if (!calc) return;
    baixarExcel([
      { nome: "Resumo", linhas: [["Período", `${dataBR(ini)} a ${dataBR(fim)}`], ["Agrupar por", agr], ["Faturamento (R$)", calc.valor], ["Litros", calc.litros], ["Unidades (PET)", calc.un], ["Pedidos", calc.ped], ["Clientes ativos", calc.nCli], ["Ticket médio por pedido (R$)", calc.ped ? calc.valor / calc.ped : ""], ["Filtro de clientes", clientesSel.map(i => dados.clientes[i][1]).join("; ") || "todos"]] },
      { nome: tituloAgr, linhas: [["Período", "Faturamento (R$)", "Litros", "Unidades", "Pedidos", "Clientes ativos"], ...calc.tabela.map(o => [agr === "semana" ? `${o.rotulo} (${dataBR(o.chave)})` : o.rotulo, o.valor, o.litros, o.un, o.ped, o.clientes])] },
      { nome: "Clientes", linhas: [["Cliente", "Grupo", "Faturamento (R$)", "Litros", "Pedidos", "Dias com compra", "Última compra"], ...calc.rank.map(c => [dados.clientes[c.i][1], dados.clientes[c.i][2], c.valor, c.litros, c.ped, c.dias.size, dataBR(c.ultima)])] },
      { nome: "Pedidos", linhas: [["Data", "Cliente", "Vendedor", "Itens", "Litros", "Valor (R$)"], ...calc.det.map(d => [dataBR(d.iso), dados.clientes[d.i][1], [...d.vend].join(", "), d.itens.map(t => `${fmtNum(t[1], 2)}x ${t[0]}`).join(" | "), d.litros, d.valor])] },
    ]);
  }

  if (erro) return <div style={{ ...painel, color: "#ffb4a8" }}>⚠️ {erro}</div>;
  if (!dados) return <div style={{ color: "#aaa", padding: 20 }}>Carregando vendas diárias do ERP… (a primeira vez pode levar até ~30 segundos; depois fica guardado enquanto o app estiver aberto)</div>;
  if (!dados.linhas.length) return <div style={{ ...painel, color: "#ddd" }}>Ainda não há dados do ERP (aba ERP_faturamento) para a visão diária.</div>;

  const vendOrd = dados.vendedores.map((v, i) => [v, i]).sort((a, b) => a[0].localeCompare(b[0]));
  const limiteDet = 300;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 12 }}>
        <button style={btn} onClick={exportar}>📊 Exportar Excel</button>
      </div>

      <Secao titulo="Filtros" sub={`Dados do ERP de ${dataBR(meta.min)} até ${dataBR(dados.ate || fim)} (só saídas, valor cobrado). Semana ISO: segunda a domingo, numerada como no ERP.`}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", marginBottom: 12 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}><span style={{ color: "#8a948d", fontSize: 12 }}>Agrupar</span>
            {[["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"]].map(([id, n]) => <button key={id} style={pill(agr === id)} onClick={() => setAgr(id)}>{n}</button>)}</div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}><span style={{ color: "#8a948d", fontSize: 12 }}>Exibir</span>
            {[["valor", "Valor"], ["litros", "Litros"], ["un", "Unidades"]].map(([id, n]) => <button key={id} style={pill(medida === id, "#7CCB92")} onClick={() => setMedida(id)}>{n}</button>)}</div>
          <label style={{ color: "#ddd", fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
            <input type="checkbox" checked={comparar} onChange={e => setComparar(e.target.checked)} /> Comparar com
          </label>
          {comparar && <select value={ref} onChange={e => setRef(e.target.value)} style={{ background: "#0E1510", color: "#fff", border: "1px solid #2E3831", borderRadius: 6, padding: "4px 8px", fontSize: 13 }}>
            <option value="ano">Ano anterior</option><option value="mes">Mês anterior</option><option value="periodo">Período anterior</option>
          </select>}
          <label style={{ color: "#ddd", fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }} title="Mostra o clima de Santa Cruz do Sul no dia ou na semana ao passar o mouse nos gráficos">
            <input type="checkbox" checked={mostraClima} onChange={e => setMostraClima(e.target.checked)} /> 🌡️ Clima no gráfico{mostraClima && !climaDia && !erroClima ? " (carregando…)" : ""}
          </label>
          {erroClima && <span style={{ color: "#ffb4a8", fontSize: 12 }}>⚠️ {erroClima}</span>}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
          <span style={{ color: "#8a948d", fontSize: 12 }}>De</span><input type="date" style={inp} value={ini} min={meta.min} onChange={e => { setIni(e.target.value); setAtalhoSel(""); }} />
          <span style={{ color: "#8a948d", fontSize: 12 }}>até</span><input type="date" style={inp} value={fim} min={ini} onChange={e => { setFim(e.target.value); setAtalhoSel(""); }} />
          {[["hoje", "Hoje"], ["ontem", "Ontem"], ["semana", "Semana atual"], ["15", "Últimos 15 dias"], ["30", "Últimos 30 dias"], ["90", "12 semanas"], ["mes", "Mês atual"], ["ano", "Ano atual"], ["tudo", "Tudo"]].map(([id, n]) => <button key={id} style={{ ...btn, fontSize: 11, padding: "4px 10px", ...(atalhoSel === id ? { background: "#C99700", color: "#111", borderColor: "#C99700" } : {}) }} onClick={() => atalho(id)}>{n}</button>)}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
          <span style={{ color: "#8a948d", fontSize: 12 }}>📈 Acompanhar projeção</span>
          <select style={inp} value={planoId} onChange={e => { setPlanoId(e.target.value); setMsgPlano(""); }}>
            <option value="">{modelos.length ? "Nenhuma" : "Nenhuma projeção salva"}</option>
            {modelos.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
          {modeloPlano && medida === "unidades" && <span style={{ color: "#ffb4a8", fontSize: 12 }}>O plano é em R$ ou Litros — troque o Exibir para ver o acompanhamento.</span>}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 10 }}>
          <span style={{ color: "#8a948d", fontSize: 12, marginRight: 4 }}>Grupo</span>
          {FAMILIAS.map(f => <button key={f.id} style={pill(fams.includes(f.id), VERDE)} onClick={() => alterna(fams, setFams, f.id)}>{f.nome}</button>)}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 12 }}>
          <span style={{ color: "#8a948d", fontSize: 12, marginRight: 4 }}>Embalagem</span>
          {EMBAL.map(f => <button key={f.id} style={pill(embs.includes(f.id), VERDE)} onClick={() => alterna(embs, setEmbs, f.id)}>{f.nome}</button>)}
          <span style={{ color: "#8a948d", fontSize: 12, margin: "0 4px 0 12px" }}>Vendedor</span>
          <select style={inp} value={vendSel} onChange={e => setVendSel(e.target.value)}>
            <option value="">Todos</option>
            {vendOrd.map(([v, i]) => <option key={i} value={i}>{v}</option>)}
          </select>
        </div>
        <div style={{ position: "relative" }}>
          <input style={{ ...inp, width: "100%", boxSizing: "border-box" }} placeholder="🔎 Buscar cliente pelo nome ou código (pode adicionar vários)…" value={busca} onChange={e => setBusca(e.target.value)} />
          {sugestoes.length > 0 && (
            <div style={{ position: "absolute", zIndex: 5, left: 0, right: 0, background: "#0E1510", border: "1px solid #444", borderRadius: 6, marginTop: 2, maxHeight: 260, overflowY: "auto" }}>
              {sugestoes.map(([c, i]) => (
                <div key={i} onClick={() => { setClientesSel([...clientesSel, i]); setBusca(""); }} style={{ padding: "7px 10px", cursor: "pointer", color: "#ddd", fontSize: 13, borderBottom: "1px solid #232D26" }}>
                  {c[1]} <span style={{ color: "#8a948d", fontSize: 11 }}>· {c[0]} · {c[2] || "sem grupo"}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        {clientesSel.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10, alignItems: "center" }}>
            {clientesSel.map(i => <button key={i} style={pill(true, VERDE)} onClick={() => setClientesSel(clientesSel.filter(x => x !== i))}>{dados.clientes[i][1]} ✕</button>)}
            <button style={{ ...btn, fontSize: 11, padding: "3px 10px" }} onClick={() => setClientesSel([])}>Limpar clientes</button>
          </div>
        )}
      </Secao>

      {!calc ? <div style={{ ...painel, color: "#ddd" }}>Escolha um período válido.</div> : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
            <Cartao rotulo={medida === "valor" ? "Faturamento" : medida === "litros" ? "Litros" : "Unidades (PET)"} valor={fmtMed(calc.total)} cor={VERDE}
              nota={calc.valorAnt != null ? (calc.valorAnt > 0 ? `${fmtPct(calc.total / calc.valorAnt - 1)} vs ${ref === "ano" ? "mesmo período do ano anterior" : refNome}` : `sem dados no ${refNome}`) : `${dataBR(ini)} a ${dataBR(fim)}`} />
            {medida !== "litros" && <Cartao rotulo="Litros" valor={`${fmtNum(calc.litros)} L`} cor={VERDE}
              nota={calc.litrosAnt != null ? (calc.litrosAnt > 0 ? `${fmtPct(calc.litros / calc.litrosAnt - 1)} vs ${ref === "ano" ? "mesmo período do ano anterior" : refNome}` : `sem dados no ${refNome}`) : `${dataBR(ini)} a ${dataBR(fim)}`} />}
            <Cartao rotulo="Pedidos" valor={fmtNum(calc.ped)} nota={`${fmtNum(calc.nCli)} clientes ativos`} />
            <Cartao rotulo="Ticket médio / pedido" valor={calc.ped ? fmtMoeda(calc.valor / calc.ped) : "—"} nota={calc.ped ? `${fmtNum(calc.litros / calc.ped, 0)} L por pedido` : ""} />
            <Cartao rotulo={`Melhor ${agr === "dia" ? "dia" : agr === "semana" ? "semana" : "mês"}`} valor={calc.melhor ? fmtMed(calc.pick(calc.melhor)) : "—"} nota={calc.melhor ? `${calc.melhor.rotulo}${medida !== "litros" ? ` · ${fmtNum(calc.melhor.litros)} L` : ""}` : "(exclui o período em andamento)"} />
            <Cartao rotulo={`Pior ${agr === "dia" ? "dia" : agr === "semana" ? "semana" : "mês"}`} valor={calc.pior ? fmtMed(calc.pick(calc.pior)) : "—"} nota={calc.pior ? `${calc.pior.rotulo}${medida !== "litros" ? ` · ${fmtNum(calc.pior.litros)} L` : ""}` : ""} cor={VERMELHO} />
          </div>

          {ac && <AcompanhamentoPlano ac={ac} ac2={ac2} mesFoco={mesFoco} onMes={irParaMes} hoje={hojeIso} fmt2={v => (medida2 === "valor" ? fmtMoeda(v) : `${fmtNum(v)} L`)} nome={modeloPlano.nome} nMeses={(modeloPlano.config || {}).nMeses || 3} fmt={fmtMed} onRecongelar={recongelarPlano} msg={msgPlano} />}

          <Secao titulo={`${tituloAgr} · ${medida === "valor" ? "Valor cobrado" : medida === "litros" ? "Litros" : "Unidades"}`}
            direita={<div style={{ display: "flex", gap: 6 }}>{[["valor", "R$"], ["litros", "Litros"]].map(([id, n]) => <button key={id} style={pill(medida === id, "#7CCB92")} onClick={() => setMedida(id)}>{n}</button>)}</div>}
            sub={agr !== "mes" ? "O último período pode estar incompleto (em andamento). " + (!comparar ? "" : ref === "ano" ? "Ano anterior alinhado pelo mesmo dia da semana (364 dias antes)." : ref === "mes" ? "Mês anterior: mesmas datas um mês antes." : "Período anterior: mesmo número de dias imediatamente antes.") : "O último mês pode estar incompleto (em andamento)."}>
            <div style={{ width: "100%", height: 360 }}>
              <ResponsiveContainer>
                <ComposedChart data={graficoPlano} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid stroke="#2E3831" strokeDasharray="3 3" />
                  <XAxis dataKey="rotulo" stroke="#8a948d" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={14} />
                  <YAxis stroke="#8a948d" tick={{ fontSize: 11 }} tickFormatter={fmtEixo} width={64} />
                  <Tooltip content={<TooltipDiario refNome={refNome} fmtMed={fmtMed} comparar={comparar} agr={agr} clima={mostraClima ? climaDia : null} />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="v" name="Período" fill={VERDE} radius={[3, 3, 0, 0]} />
                  {ac && <Line dataKey="meta" name="Meta do plano" stroke="#6EA8FE" strokeWidth={2} strokeDasharray="2 3" dot={false} connectNulls={false} />}
                  {comparar && <Line dataKey="ant" name={refNome[0].toUpperCase() + refNome.slice(1)} stroke={OURO} strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls />}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Secao>

          <Secao titulo="Por categoria" sub="Mesmas faixas da aba Global, respeitando os filtros e o período escolhidos.">
            <div style={{ overflow: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>{["Categoria", unid === "R$" ? "Valor" : unid === "L" ? "Litros" : "Unidades", "% do total", comparar ? `Δ vs ${refNome}` : null, "Pedidos", "Clientes"].filter(Boolean).map((h, i) => <th key={h} style={{ textAlign: i === 0 ? "left" : "right", padding: "7px 8px", color: OURO, fontSize: 11, textTransform: "uppercase", borderBottom: "1px solid #2E3831" }}>{h}</th>)}</tr></thead>
                <tbody>
                  {calc.porFaixa.map(f => {
                    const tot = calc.porFaixa.reduce((a, x) => a + x.v, 0) || 1;
                    const d = comparar && f.ant > 0 ? f.v / f.ant - 1 : null;
                    const td = { padding: "6px 8px", color: "#ddd", fontSize: 13, textAlign: "right", borderBottom: "1px solid #232D26" };
                    return (
                      <tr key={f.id}>
                        <td style={{ ...td, textAlign: "left" }}>{f.nome}</td><td style={td}>{fmtMed(f.v)}</td><td style={td}>{fmtNum((f.v / tot) * 100, 1)}%</td>
                        {comparar && <td style={{ ...td, color: d == null ? "#ddd" : d >= 0 ? VERDE : VERMELHO }}>{d == null ? "—" : fmtPct(d)}</td>}
                        <td style={td}>{fmtNum(f.ped)}</td><td style={td}>{fmtNum(f.nCli)}</td>
                      </tr>
                    );
                  })}
                  {!calc.porFaixa.length && <tr><td colSpan={6} style={{ padding: 10, color: "#8a948d" }}>Sem vendas no período.</td></tr>}
                </tbody>
              </table>
            </div>
          </Secao>

          <Secao titulo="Onde estão as compras" sub="Por cidade do cliente, na mesma medida e filtros acima (período, categoria, embalagem, vendedor e clientes).">
            {!calc.temCidade ? (
              <div style={{ color: "#ffb4a8", fontSize: 13 }}>⚠️ Os dados ainda não trazem a cidade dos clientes. Publique o Code.gs v4.5 (nova versão da implantação) e recarregue.</div>
            ) : (
              <Suspense fallback={<div style={{ color: "#aaa", padding: 20 }}>Carregando mapa…</div>}>
                <MapaCalor pontos={calc.pontosMapa} fmt={fmtMed} medidaRotulo={medida === "valor" ? "Faturamento" : medida === "litros" ? "Litros" : "Unidades"} />
              </Suspense>
            )}
          </Secao>

          <Secao titulo={`Tabela · ${tituloAgr.toLowerCase()}`}>
            <div style={{ maxHeight: 420, overflow: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>
                  <th style={{ ...th, textAlign: "left" }}>{agr === "semana" ? "Semana" : agr === "dia" ? "Dia" : "Mês"}</th>
                  <th style={th}>Faturamento</th><th style={th}>Litros</th><th style={th}>Unid. PET</th><th style={th}>Pedidos</th><th style={th}>Clientes</th><th style={th}>vs anterior</th>
                </tr></thead>
                <tbody>
                  {calc.tabela.map((o, k) => {
                    const p = k > 0 ? calc.pick(calc.tabela[k - 1]) : 0; const a = calc.pick(o); const v = p > 0 ? a / p - 1 : null;
                    return (
                      <tr key={o.chave}>
                        <td style={tdL}>{o.rotulo}{agr === "semana" && <span style={{ color: "#8a948d", fontSize: 11 }}> · {diaMesBR(o.chave)} a {diaMesBR(addDias(o.chave, 6))}</span>}</td>
                        <td style={td}>{fmtMoeda(o.valor)}</td><td style={td}>{fmtNum(o.litros)}</td><td style={td}>{fmtNum(o.un)}</td><td style={td}>{fmtNum(o.ped)}</td><td style={td}>{fmtNum(o.clientes)}</td>
                        <td style={{ ...td, color: v == null ? "#777" : v >= 0 ? VERDE : VERMELHO }}>{fmtPct(v)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Secao>

          <Secao titulo="Clientes no período" sub="Clique em um cliente para filtrar só nele.">
            <div style={{ maxHeight: 420, overflow: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr><th style={{ ...th, textAlign: "left" }}>Cliente</th><th style={{ ...th, textAlign: "left" }}>Grupo</th><th style={th}>Faturamento</th><th style={th}>Litros</th><th style={th}>Pedidos</th><th style={th}>Dias c/ compra</th><th style={th}>Última compra</th></tr></thead>
                <tbody>
                  {calc.rank.slice(0, 200).map(c => (
                    <tr key={c.i} onClick={() => !clientesSel.includes(c.i) && setClientesSel([...clientesSel, c.i])} style={{ cursor: "pointer" }}>
                      <td style={tdL}>{dados.clientes[c.i][1]}</td><td style={{ ...tdL, color: "#8a948d", fontSize: 12 }}>{dados.clientes[c.i][2] || "—"}</td>
                      <td style={td}>{fmtMoeda(c.valor)}</td><td style={td}>{fmtNum(c.litros)}</td><td style={td}>{fmtNum(c.ped)}</td><td style={td}>{c.dias.size}</td><td style={td}>{dataBR(c.ultima)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {calc.rank.length > 200 && <div style={{ color: "#8a948d", fontSize: 12, marginTop: 6 }}>Mostrando 200 de {calc.rank.length} clientes (o Excel leva todos).</div>}
          </Secao>

          <Secao titulo="Pedidos do período" sub={`${fmtNum(calc.det.length)} entregas (cliente × dia)${calc.det.length > limiteDet ? ` · mostrando as ${limiteDet} mais recentes (o Excel leva todas)` : ""}`}>
            <div style={{ maxHeight: 480, overflow: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr><th style={{ ...th, textAlign: "left" }}>Data</th><th style={{ ...th, textAlign: "left" }}>Cliente</th><th style={{ ...th, textAlign: "left" }}>Itens</th><th style={th}>Litros</th><th style={th}>Valor</th></tr></thead>
                <tbody>
                  {calc.det.slice(0, limiteDet).map(d => (
                    <tr key={d.iso + d.i}>
                      <td style={tdL}>{dataBR(d.iso)} <span style={{ color: "#8a948d", fontSize: 11 }}>{DIAS[toD(d.iso).getUTCDay()]}</span></td>
                      <td style={tdL}>{dados.clientes[d.i][1]}<div style={{ color: "#8a948d", fontSize: 11 }}>{[...d.vend].join(", ")}</div></td>
                      <td style={{ ...tdL, whiteSpace: "normal", fontSize: 12 }}>{d.itens.map((t, k) => <div key={k}>{fmtNum(t[1], 2)}× {t[0]}</div>)}</td>
                      <td style={td}>{fmtNum(d.litros)}</td><td style={td}>{fmtMoeda(d.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Secao>
        </>
      )}
    </div>
  );
}
