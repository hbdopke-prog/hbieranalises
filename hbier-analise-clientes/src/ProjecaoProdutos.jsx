import React, { useEffect, useMemo, useState } from "react";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { carregarDiario, diarioEmCache, carregarModelos, gravarModelos, modelosLocais } from "./diarioData.js";
import { calcularProjecao, acompanharPlano } from "./projecaoModelo.js";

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
const acerto = w => (w == null ? "—" : `${(Math.max(0, 1 - w) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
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

const dataSP = iso => (iso ? new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) : "");
const dBR = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const corRitmo = x => (x == null ? CINZA : x >= 1 ? VERDE : x >= 0.9 ? OURO : VERMELHO);

function AcompanhamentoPlano({ dados, modelo, medida, fmt, onRecongelar }) {
  const c = modelo.config || {};
  const dataPlano = c.dataPlano || dataSP(modelo.atualizadoEm || modelo.criadoEm);
  const ac = useMemo(() => (dados && dataPlano ? acompanharPlano({ dados, medida, nMeses: c.nMeses || 3, K: c.K || 4, dataPlano, hoje: hojeSP() }) : null), [dados, medida, c.nMeses, c.K, dataPlano]);
  const [mesSel, setMesSel] = useState("");
  const [abertos, setAbertos] = useState({});
  if (!ac) return null;
  const pm = ac.porMes.find(x => x.mes === mesSel) || ac.porMes.find(x => x.status === "atual") || ac.porMes[0];
  const t = pm.total;
  const linha = (x, nivel, chave) => (
    <tr key={chave} style={{ background: nivel === 0 ? "#1B2820" : nivel === 1 ? "#18231C" : "transparent", cursor: nivel === 1 ? "pointer" : "default" }} onClick={nivel === 1 ? () => setAbertos(a => ({ ...a, [x.nome]: !a[x.nome] })) : undefined}>
      <td style={{ ...tdL, fontWeight: nivel < 2 ? 700 : 400, paddingLeft: 8 + nivel * 14 }}>{nivel === 1 ? (abertos[x.nome] ? "▾ " : "▸ ") : ""}{x.nome}</td>
      <td style={td}>{fmt(x.plano)}</td>
      <td style={td}>{fmt(x.real)}</td>
      <td style={td}>{pm.status === "futuro" ? "—" : fmt(x.esperado)}</td>
      <td style={{ ...td, color: corRitmo(x.ritmo), fontWeight: 700 }}>{x.pct == null ? "—" : `${fmtNum(x.pct * 100, 0)}%`}</td>
      <td style={td}>{fmt(x.falta)}</td>
      <td style={{ ...td, color: "#fff", fontWeight: 700 }}>{x.porDia == null ? "—" : fmt(x.porDia)}</td>
    </tr>
  );
  return (
    <div style={{ ...painel, borderColor: "#3A5A44" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <div style={{ color: "#fff", fontFamily: "'HB Titulo','Barlow Condensed',sans-serif", fontSize: 20, letterSpacing: 0.6, textTransform: "uppercase" }}>📈 Acompanhamento do plano · {modelo.nome}</div>
          <div style={{ color: CINZA, fontSize: 12 }}>Plano congelado em {dBR(ac.dataPlano)} (projeção Sugerida daquele dia, {c.nMeses || 3} {(c.nMeses || 3) === 1 ? "mês" : "meses"}) · realizado até {dBR(ac.cutoff)} · "necessário por dia" em dias úteis (seg a sex) restantes.</div>
        </div>
        <button style={pill(false, "#6EA8FE")} onClick={onRecongelar} title="Recalcula o plano com as vendas até hoje e fixa a partir de hoje">🔒 Recongelar plano hoje</button>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
        {ac.porMes.map(x => <button key={x.mes} style={pill(x.mes === pm.mes)} onClick={() => setMesSel(x.mes)}>{rotMes(x.mes)}{x.status === "atual" ? " (atual)" : x.status === "fechado" ? " ✓" : ""}</button>)}
      </div>
      <div style={{ color: "#ddd", fontSize: 13, marginBottom: 10 }}>
        {pm.status === "futuro" ? <>Mês ainda não começou. Plano: <b>{fmt(t.plano)}</b> · {pm.diasRest} dias úteis → <b>{fmt(t.porDia)}</b> por dia.</>
          : <>Realizado <b style={{ color: corRitmo(t.ritmo) }}>{t.pct == null ? "—" : fmtNum(t.pct * 100, 0) + "%"}</b> do plano
            {pm.status === "atual" ? <> · esperado até aqui {fmtNum(pm.share * 100, 0)}% ({fmt(t.esperado)}){t.ritmo == null ? "" : t.ritmo >= 1 ? <> · <span style={{ color: VERDE }}>à frente do ritmo</span></> : <> · <span style={{ color: corRitmo(t.ritmo) }}>atrás do ritmo em {fmt(t.esperado - t.real)}</span></>} · faltam <b>{fmt(t.falta)}</b> em {pm.diasRest} dias úteis → <b>{fmt(t.porDia)}</b> por dia</> : <> · mês fechado{t.falta > 0 ? ` · ficou faltando ${fmt(t.falta)}` : " · plano atingido"}</>}
          </>}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr>
            <th style={{ ...th, textAlign: "left" }}>Embalagem / produto</th><th style={th}>Plano</th><th style={th}>Realizado</th><th style={th} title="Quanto do plano já deveria ter saído, pelo ritmo do mesmo mês do ano anterior">Esperado até ontem</th><th style={th}>% do plano</th><th style={th}>Falta vender</th><th style={th}>Necessário / dia útil</th>
          </tr></thead>
          <tbody>
            {pm.grupos.map(g => [linha(g, 1, g.nome), ...(abertos[g.nome] ? g.prods.map(x => linha(x, 2, g.nome + x.nome)) : [])])}
            {linha(t, 0, "total")}
          </tbody>
        </table>
      </div>
      <div style={{ color: CINZA, fontSize: 11, marginTop: 6 }}>Clique na embalagem para ver os produtos. Cor do %: verde = no ritmo ou à frente; amarelo = até 10% atrás; vermelho = mais de 10% atrás do esperado.</div>
    </div>
  );
}

function Item({ t, children }) { return <div style={{ marginBottom: 10 }}><div style={{ color: "#fff", fontWeight: 700 }}>{t}</div><div>{children}</div></div>; }

export default function ProjecaoProdutos({ gasUrl, estoquePorProduto, producoes }) {
  const [dados, setDados] = useState(() => diarioEmCache());
  const [erro, setErro] = useState("");
  const [medida, setMedida] = useState("litros");
  const [nMeses, setNMeses] = useState(3);
  const [verTodos, setVerTodos] = useState(false);
  const [ajuda, setAjuda] = useState(false);
  const [K, setK] = useState(4);
  const [usarEstoque, setUsarEstoque] = useState(false);
  const [usarProd, setUsarProd] = useState(true);
  const [chopePet, setChopePet] = useState(false);
  const prodMap = useMemo(() => { const m = {}; (producoes || []).forEach(x => { const k = String(x.produto).toUpperCase().replace(/\s+/g, " ").trim(); m[k] = (m[k] || 0) + x.qtde; }); return m; }, [producoes]);
  // modelos salvos
  const [modelos, setModelos] = useState(() => modelosLocais());
  const [nomeMod, setNomeMod] = useState("");
  const [abertoId, setAbertoId] = useState("");
  const [msgModelo, setMsgModelo] = useState("");
  const [confirmaExcluir, setConfirmaExcluir] = useState(false);
  useEffect(() => { carregarModelos(gasUrl).then(setModelos).catch(e => setMsgModelo(e.message)); }, [gasUrl]);
  const cfgAtual = () => ({ nMeses, medida, K, usarEstoque, dataPlano: hojeSP() }); // salvar = congela o plano no dia
  const persistir = lista => { setModelos(lista); gravarModelos(gasUrl, lista).then(() => setMsgModelo("✔ Salvo na planilha (disponível em qualquer aparelho).")).catch(e => setMsgModelo("⚠️ " + e.message)); };
  function salvarModelo() {
    const nome = nomeMod.trim(); if (!nome) { setMsgModelo("Dê um nome ao modelo."); return; }
    const agora = new Date().toISOString();
    const ex = modelos.find(m => m.id === abertoId) || modelos.find(m => m.nome.toLowerCase() === nome.toLowerCase());
    if (ex) { persistir(modelos.map(m => (m.id === ex.id ? { ...m, nome, config: cfgAtual(), atualizadoEm: agora } : m))); setAbertoId(ex.id); }
    else { const id = String(Date.now()); persistir([...modelos, { id, nome, config: cfgAtual(), criadoEm: agora, atualizadoEm: agora }]); setAbertoId(id); }
  }
  function abrirModelo(id) {
    const m = modelos.find(x => x.id === id); if (!m) return;
    const c = m.config || {};
    setNMeses(c.nMeses || 3); setMedida(c.medida || "litros"); setK(c.K || 4); setUsarEstoque(!!c.usarEstoque);
    setNomeMod(m.nome); setAbertoId(id); setConfirmaExcluir(false); setMsgModelo(`Modelo "${m.nome}" aberto. Altere os controles e clique em Salvar para atualizar.`);
  }
  function excluirModelo() {
    if (!abertoId) return;
    if (!confirmaExcluir) { setConfirmaExcluir(true); return; }
    persistir(modelos.filter(m => m.id !== abertoId)); setAbertoId(""); setNomeMod(""); setConfirmaExcluir(false);
  }
  function recongelar() {
    if (!abertoId) return;
    persistir(modelos.map(m => (m.id === abertoId ? { ...m, config: { ...(m.config || {}), dataPlano: hojeSP() }, atualizadoEm: new Date().toISOString() } : m)));
    setMsgModelo("Plano recongelado com a projeção de hoje.");
  }
  const modeloAberto = modelos.find(m => m.id === abertoId);
  const estMap = useMemo(() => { const m = {}; Object.keys(estoquePorProduto || {}).forEach(k => { m[String(k).toUpperCase().replace(/\s+/g, " ").trim()] = estoquePorProduto[k]; }); return m; }, [estoquePorProduto]);
  useEffect(() => {
    let vivo = true;
    carregarDiario(gasUrl).then(j => { if (vivo) { setDados(j); setErro(""); } }).catch(e => { if (vivo && !dados) setErro(e.message); });
    return () => { vivo = false; };
  }, [gasUrl]);

  const r = useMemo(() => (dados ? calcularProjecao({ dados, medida, nMeses, hoje: hojeSP(), K, estoque: usarEstoque ? estMap : null, producao: usarEstoque && usarProd ? prodMap : null, chopeViraPet: usarEstoque && chopePet }) : null), [dados, medida, nMeses, K, usarEstoque, estMap, usarProd, prodMap, chopePet]);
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
      <td style={td} title={`erro ${pctE(x.wapeA)} · desvio ±${pctE(x.dpA)}`}>{acerto(x.wapeA)}</td>
      <td style={td} title={`erro ${pctE(x.wapeB)} · desvio ±${pctE(x.dpB)}`}>{acerto(x.wapeB)}</td>
      <td style={td}>{x.lo == null ? "—" : `${fmt(x.lo)} a ${fmt(x.hi)}`}</td>
      {usarEstoque && <><td style={td}>{x.est == null ? "—" : fmt(x.est)}{x.cedeParaPet > 0 && <div style={{ color: "#F0883E", fontSize: 10 }}>→ {fmtNum(x.cedeParaPet)} L viram PET</div>}{x.recebeDoChope > 0 && <div style={{ color: "#F0883E", fontSize: 10 }}>+ {fmtNum(x.recebeDoChope)} L do chope</div>}</td><td style={{ ...td, color: x.falta > 0 ? "#F0883E" : VERDE, fontWeight: 700 }}>{x.falta == null ? "—" : fmt(x.falta)}</td></>}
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
          <span style={{ color: CINZA, fontSize: 12, marginLeft: 8 }} title="Quantos meses passados entram no teste de acerto">Teste dos últimos</span>
          {[4, 6, 12].map(n => <button key={n} style={pill(K === n, "#6EA8FE")} onClick={() => setK(n)}>{n} meses</button>)}
          <button style={{ ...pill(usarEstoque, "#F0883E"), marginLeft: 8 }} onClick={() => setUsarEstoque(v => !v)} title="Desconta o estoque atual (aba Estoque) da previsão para mostrar quanto falta produzir">📦 {usarEstoque ? "Estoque descontado" : "Descontar estoque"}</button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12, paddingTop: 12, borderTop: "1px solid #2E3831" }}>
          <span style={{ color: CINZA, fontSize: 12 }}>💾 Modelos</span>
          <select value={abertoId} onChange={e => (e.target.value ? abrirModelo(e.target.value) : (setAbertoId(""), setNomeMod("")))} style={{ background: "#0E1510", color: "#fff", border: "1px solid #2E3831", borderRadius: 6, padding: "5px 8px", fontSize: 13, maxWidth: 220 }}>
            <option value="">{modelos.length ? "Abrir modelo salvo…" : "Nenhum modelo salvo"}</option>
            {modelos.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
          <input value={nomeMod} onChange={e => setNomeMod(e.target.value)} placeholder="Nome do modelo" style={{ background: "#0E1510", color: "#fff", border: "1px solid #2E3831", borderRadius: 6, padding: "5px 8px", fontSize: 13, width: 180 }} />
          <button style={pill(false, "#7CCB92")} onClick={salvarModelo}>{abertoId ? "Salvar alterações" : "Salvar"}</button>
          {abertoId && <button style={pill(confirmaExcluir, VERMELHO)} onClick={excluirModelo}>{confirmaExcluir ? "Confirmar exclusão" : "Excluir"}</button>}
        </div>
        {msgModelo && <div style={{ color: msgModelo.startsWith("⚠️") ? "#f5a" : CINZA, fontSize: 12, marginTop: 6 }}>{msgModelo}</div>}
        {usarEstoque && (
          <div style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button style={pill(usarProd, "#F0883E")} onClick={() => setUsarProd(v => !v)}>🛢️ Produção nos tanques {usarProd ? "somada" : "não somada"}</button>
            <span style={{ color: CINZA, fontSize: 12 }}>{(producoes || []).length ? `${producoes.length} produção(ões) em andamento no BeerSales${usarProd ? " (somadas abaixo)" : " (não somadas)"}` : "Nenhuma produção em andamento chegou do ERP (aba ERP_producoes ainda não existe ou está vazia)."}</span>
          </div>
        )}
        {usarEstoque && (
          <div style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button style={pill(chopePet, "#F0883E")} onClick={() => setChopePet(v => !v)}>🍺→🥤 Excedente do Chope Helles vira PET (Helles/Redefort): {chopePet ? "simulando" : "desligado"}</button>
            {chopePet && r.petSim && (
              <span style={{ color: "#ddd", fontSize: 12 }}>
                {r.petSim.excedenteL <= 0 ? "Chope Helles não tem excedente: estoque + tanques não passam da previsão." : `Excedente de Chope Helles: ${fmtNum(r.petSim.excedenteL)} L · falta nos PET Helles: ${fmtNum(r.petSim.faltaPetL)} L · convertido: ${fmtNum(r.petSim.usadoL)} L${r.petSim.sobraL > 0 ? ` · sobra de chope: ${fmtNum(r.petSim.sobraL)} L` : ""}${r.petSim.destinos.length ? " (" + r.petSim.destinos.map(d => `${d.produto} ${fmtNum(d.litros)} L`).join("; ") + ")" : ""}`}
              </span>
            )}
          </div>
        )}
        {usarEstoque && usarProd && (producoes || []).length > 0 && (() => {
          const lista = [...producoes].sort((a, b) => String(a.fim || "9").localeCompare(String(b.fim || "9")));
          const ehChope = x => /^CHOPE/i.test(String(x.produto));
          const totL = lista.filter(ehChope).reduce((t, x) => t + x.qtde, 0);
          const dtBR = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? `${m[3]}/${m[2]}` : "—"; };
          const th = { textAlign: "left", padding: "4px 8px", color: CINZA, fontWeight: 600, whiteSpace: "nowrap" };
          const td = { padding: "4px 8px", whiteSpace: "nowrap" };
          return (
            <div style={{ marginTop: 10, overflowX: "auto" }}>
              <div style={{ color: "#F0883E", fontSize: 13, fontWeight: 700, marginBottom: 4 }}>🛢️ O que está nos tanques / em produção (BeerSales){totL ? ` — ${fmtNum(totL)} L de chope` : ""}</div>
              <table style={{ borderCollapse: "collapse", fontSize: 12, color: "#ddd", minWidth: 520 }}>
                <thead><tr><th style={th}>Tanque</th><th style={th}>Produto</th><th style={th}>Lote</th><th style={{ ...th, textAlign: "right" }}>Volume</th><th style={th}>Situação</th><th style={th}>Previsão fim</th></tr></thead>
                <tbody>{lista.map((x, n) => (
                  <tr key={n} style={{ borderTop: "1px solid #2a2f2b" }}>
                    <td style={td}>{x.equipamento || "—"}</td><td style={td}>{x.produto}</td><td style={td}>{x.lote || "—"}</td>
                    <td style={{ ...td, textAlign: "right" }}>{fmtNum(x.qtde)}{ehChope(x) ? " L" : " un"}</td><td style={td}>{x.status}</td><td style={td}>{dtBR(x.fim)}</td>
                  </tr>))}</tbody>
              </table>
              <div style={{ color: CINZA, fontSize: 11, marginTop: 4 }}>Volumes do chope em litros; embalados em unidades (convertidos em litros pelo litro médio da embalagem). Só ordens não finalizadas/canceladas.</div>
            </div>
          );
        })()}
        {usarEstoque && r.estInfo && (
          <div style={{ color: CINZA, fontSize: 12, marginTop: 8 }}>
            Falta produzir = previsão Sugerida do período − estoque atual da aba Estoque (para cada produto, nunca negativo). Estoque encontrado para {r.estInfo.comEstoque} produtos{r.estInfo.semEstoque > 0 ? `; ${r.estInfo.semEstoque} produtos com previsão não têm estoque cadastrado e ficam de fora do cálculo (aparecem com "—")` : ""}. {usarProd ? "Soma também as produções em andamento (tabela acima)." : "Não considera lotes já em produção nos tanques."}
          </div>
        )}
        <div style={{ color: "#ddd", fontSize: 13, marginTop: 10 }}>
          Início: <b>{rotMes(meta.mesAtual)}</b> (em andamento). Já passaram <b>{meta.dPass}</b> de {meta.diasMes} dias (dados completos até {meta.cutoff.split("-").reverse().join("/")}); no ano passado esses dias foram <b>{fmtNum(meta.share * 100, 1)}%</b> do mês. O realizado do mês ({fmt(meta.realizado)}) é somado ao que falta vender (previsão × {fmtNum((1 - meta.share) * 100, 1)}%).
        </div>
      </div>

      <div style={painel}>
        <button style={{ ...pill(ajuda, "#6EA8FE"), marginBottom: ajuda ? 12 : 0 }} onClick={() => setAjuda(a => !a)}>ℹ️ {ajuda ? "Fechar explicação" : "Como ler esta página"}</button>
        {ajuda && (
          <div style={{ color: "#ddd", fontSize: 13, lineHeight: 1.55 }}>
            <Item t="O que a página faz">Estima quanto a HBier vai vender nos próximos meses, produto por produto. Ela pega o que cada produto vendeu no mesmo mês do ano passado (a "base") e multiplica por um fator de crescimento. No mês em andamento, soma o que já foi vendido com o que ainda falta vender.</Item>
            <Item t="Ano até agora">Crescimento acumulado do ano: tudo o que o produto vendeu de janeiro até o último mês fechado, dividido pelo mesmo período do ano anterior. Ex.: +50% quer dizer que, em média, o produto vende 1,5× o que vendia no mesmo período de 2025. É estável, mas demora a reagir a mudanças recentes.</Item>
            <Item t="Últimos 3 meses">Mesma conta, só com os 3 últimos meses fechados contra os mesmos 3 meses do ano anterior. Reage rápido a mudanças, mas oscila mais (um mês fora do normal pesa bastante).</Item>
            <Item t="Sugerida">Entre os dois cálculos, é o que teria errado menos nos últimos {meta.K} meses. Aparece com "(ano)" ou "(3m)" para dizer qual foi escolhido. Cada produto, embalagem e o total têm a sua própria escolha.</Item>
            <Item t="O que é o erro histórico (Erro ano / Erro 3m)">
              É um teste de "e se eu tivesse feito essa previsão no passado?". Para cada um dos últimos {meta.K} meses fechados, o modelo faz de conta que não sabia o resultado, prevê o mês usando só o que existia até o mês anterior e compara com o que realmente vendeu. O erro é a soma das diferenças (sem sinal) dividida pelo total vendido nesses meses. Ex.: erro de 8% = em média a previsão errou 8% do volume, para mais ou para menos. <b>Menor = mais fiel.</b> "—" significa que o produto não tem histórico suficiente (precisa de pelo menos 2 meses comparáveis com o ano anterior).
            </Item>
            <Item t="Acerto, desvio padrão, viés e faixa">
              <b>Acerto</b> = 100% − erro (ex.: erro 8% → acerto 92%). <b>Desvio padrão (±)</b> mede o quanto o erro varia de um mês para outro: se o desvio é ±6%, em geral a previsão ficou dentro de 6 pontos percentuais do real em cerca de 2 a cada 3 meses. É a <b>margem de erro</b> usada na <b>Faixa</b> (Sugerida ± desvio). <b>Viés</b> mostra a tendência: viés +5% = o cálculo costuma prever 5% acima do real; negativo = costuma prever abaixo. Com poucos meses de teste o desvio é pouco confiável, por isso dá para testar os últimos 4, 6 ou 12 meses (12 é o mais robusto, desde que haja histórico).
            </Item>
            <Item t="Como usar o erro">Se Erro ano é 5% e Erro 3m é 12%, o crescimento do ano vem acertando mais, então a Sugerida usa o ano. Se os dois erros forem altos (acima de uns 20%), o produto é irregular (sazonal, de evento ou pequeno) e a previsão vale pouco: olhe a faixa entre as duas previsões. Se as duas previsões forem parecidas, a incerteza é menor.</Item>
            <Item t="Dias que já passaram">Hoje já passaram {meta.dPass} de {meta.diasMes} dias do mês. O app olha quanto do mês do ano passado já tinha acontecido nesses mesmos dias ({fmtNum(meta.share * 100, 1)}%) e só projeta o restante. Fechamento = realizado + previsão × {fmtNum((1 - meta.share) * 100, 1)}%. Só entram dias completos (o dia de hoje fica de fora porque ainda está vendendo).</Item>
            <Item t="Limites">Não enxerga promoções, eventos, clima, clientes novos ou perdidos em específico. Produto sem base no ano anterior usa a média dos últimos 3 meses. Crescimento limitado entre -80% e +200%. É uma estimativa para apoiar a decisão, não uma garantia.</Item>
            {total.detalhe && total.detalhe.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div style={{ color: OURO, fontWeight: 700, marginBottom: 6 }}>Exemplo real: o teste do total ({total.detalhe.length === 1 ? "último mês" : `últimos ${total.detalhe.length} meses`})</div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr><th style={{ ...th, textAlign: "left" }}>Mês</th><th style={th}>Vendeu de fato</th><th style={th}>Previsto (ano)</th><th style={th}>Diferença</th><th style={th}>Previsto (3m)</th><th style={th}>Diferença</th></tr></thead>
                    <tbody>{total.detalhe.map(d => (
                      <tr key={d.m}>
                        <td style={tdL}>{rotMes(d.m)}</td><td style={td}>{fmt(d.real)}</td>
                        <td style={td}>{fmt(d.pA)}</td><td style={{ ...td, color: d.pA >= d.real ? VERMELHO : VERDE }}>{d.real > 0 ? pctG(d.pA / d.real) : "—"}</td>
                        <td style={td}>{fmt(d.pB)}</td><td style={{ ...td, color: d.pB >= d.real ? VERMELHO : VERDE }}>{d.real > 0 ? pctG(d.pB / d.real) : "—"}</td>
                      </tr>))}
                    </tbody>
                  </table>
                </div>
                <div style={{ color: CINZA, fontSize: 12, marginTop: 6 }}>Diferença positiva = a previsão ficou acima do que vendeu; negativa = ficou abaixo. Erro ano = {pctE(total.wapeA)} · Erro 3m = {pctE(total.wapeB)}.</div>
              </div>
            )}
          </div>
        )}
      </div>

      {modeloAberto && <AcompanhamentoPlano dados={dados} modelo={modeloAberto} medida={medida} fmt={fmt} onRecongelar={recongelar} />}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
        <Cartao rotulo={`Sugerida · ${nomeModelo(total.usa)}`} valor={fmt(total.S)} cor={VERDE} nota={`${vsBase(total.S)}${total.lo != null ? ` · faixa ${fmt(total.lo)} a ${fmt(total.hi)} (±${fmtNum(total.dpS * 100, 1)}%)` : ""}`} />
        <Cartao rotulo="Ano até agora" valor={fmt(total.A)} nota={`crescimento ${pctG(total.gA)} (acumulado do ano vs mesmo período do ano anterior) · acerto ${acerto(total.wapeA)} · desvio ±${pctE(total.dpA)} · viés ${pctG(total.viesA == null ? null : 1 + total.viesA)}`} />
        <Cartao rotulo="Últimos 3 meses" valor={fmt(total.B)} nota={`crescimento ${pctG(total.gB)} (3 últimos meses fechados vs mesmos meses do ano anterior) · acerto ${acerto(total.wapeB)} · desvio ±${pctE(total.dpB)} · viés ${pctG(total.viesB == null ? null : 1 + total.viesB)}`} />
        {usarEstoque && <Cartao rotulo="Falta produzir" valor={fmt(total.falta)} cor="#F0883E" nota={`Sugerida ${fmt(total.S)} − estoque ${fmt(total.est)}`} />}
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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ color: "#fff", fontFamily: "'HB Titulo','Barlow Condensed',sans-serif", fontSize: 20, textTransform: "uppercase" }}>Por embalagem e por produto</div>
          <button style={pill(usarEstoque, "#F0883E")} onClick={() => setUsarEstoque(v => !v)} title="Liga/desliga as colunas Estoque e Falta produzir (puxa a aba Estoque)">📦 Falta produzir {usarEstoque ? "ligado" : "desligado"}</button>
        </div>
        <div style={{ color: CINZA, fontSize: 12, margin: "4px 0 8px" }}>Soma do período projetado. "Acerto" = 100% − erro que cada cálculo teve nos últimos {meta.K} meses (maior = mais fiel; passe o mouse para ver erro e desvio). "Faixa" = Sugerida ± 1 desvio padrão do erro. Produtos sem base no ano anterior usam a média dos últimos 3 meses.</div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>
              <th style={{ ...th, textAlign: "left" }}>Produto</th><th style={th}>Base ano ant.</th><th style={th} title="Acumulado do ano vs mesmo período do ano anterior">Cresc. ano vs ano ant.</th><th style={th} title="Últimos 3 meses fechados vs os mesmos 3 meses do ano anterior">Cresc. 3m vs ano ant.</th>
              <th style={th}>Prev. ano</th><th style={th}>Prev. 3m</th><th style={th}>Sugerida</th><th style={th}>Acerto ano</th><th style={th}>Acerto 3m</th><th style={th}>Faixa (sugerida)</th>{usarEstoque && <><th style={th}>Estoque</th><th style={th}>Falta produzir</th></>}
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
