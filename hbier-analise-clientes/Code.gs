/**
 * HBier - Análise de Clientes
 * Backend (Google Apps Script)
 * Versão: v4.10
 *
 * v4.10 - Augusto passa a ter acesso a todas as abas (USUARIOS_METAS = henrique, augusto).
 * v4.9 - Produções: o status vem do código (STATUS_COD: FN finalizada, EP em produção, EA em aberto, IA iniciada); o texto de STATUS vem do histórico e não é confiável.
 * v4.8 - Produções em andamento (aba "ERP_producoes", enviada pelo robô: produto, qtde, status, equipamento/tanque, fim_producao, lote) entram no GET como "producoes" e contam como estoque a caminho na Projeção.
 * v4.7 - Modelos de projeção salvos com nome (aba "modelos_projecao"; ações "modelosProjecao" e "salvarModelosProjecao", só para o dono).
 * v4.6 - Mapas por bairro: aba "pdv_bairro" (nome_norm, bairro, cidade) liga o cliente do ERP ao bairro (Santa Cruz); cada cliente do Diário traz o bairro como 6º campo ([cod, nome, grupo, cidade, uf, bairro]).
 * v4.5 - Diário: cada cliente traz também cidade e UF ([cod, nome, grupo, cidade, uf]) para os mapas; POST action "cidades"
 *        (qualquer login válido) devolve só código -> cidade/UF, usado no mapa de Novos Clientes.
 *
 * v4.4 - Diário/Inteligência passam a exigir login (POST action "diario", só henrique); doGet?diario=1 fechado.
 *        Cada login grava uma linha na aba "acessos"; POST action "acessos" devolve o histórico (só henrique).
 *
 * v4.3 - Margem (custos do Centro de Custos), importação de metas, snapshot mensal e resumo semanal por e-mail.
 *
 * v4.1 - Visão diária/semanal: doGet?diario=1 devolve o ERP_faturamento enxuto (aba "Diário/Semanal").
 * v4.0 - Metas: o REALIZADO passa a ser calculado do ERP (aba ERP_faturamento, só saídas, valor cobrado)
 *        por ano/mês/grupo de cliente/vendedor. A META continua vindo da aba "metas". Combinações
 *        grupo+vendedor que faturaram e não estão na aba metas entram com meta 0 (só em meses com metas lançadas). Meses sem dados do
 *        ERP mantêm o realizado da aba metas.
 *
 * v3.9 - Pedido por pedido: doGet?pedidos=cód1,cód2&ini=AAAA-MM&fim=AAAA-MM devolve os pedidos (com itens)
 *        desses clientes, lidos da aba ERP_faturamento (usado na aba Cliente Analítico).
 *
 * v3.8 - Mais rápido: a busca do cadastro de clientes pula as abas ERP_ e lê só o topo das outras abas.
 *
 * v3.7 - O ERP traz só os últimos 24 meses. Os meses ANTERIORES ao primeiro mês completo do ERP
 * continuam vindo das abas coladas (faturamento, litros, produtos_*), que não mudam mais.
 *
 * v3.6 - DADOS AUTOMÁTICOS DO ERP: se existir a aba "ERP_faturamento" (gravada de hora em
 * hora pelo robô HBier Sync direto do banco do BeerSales), o app passa a usar ela no lugar das
 * abas coladas (faturamento, litros, produtos_*, analitico) e a aba "ERP_estoque" no lugar de
 * "estoque". Só entram SAÍDAS (devoluções/entradas já vêm fora). Faturamento = valor cobrado.
 * Se as abas ERP_ não existirem ou estiverem vazias, tudo continua como antes (abas coladas).
 *
 * Lê o relatório "Faturamento Mês a Mês por Clientes" exportado do ERP,
 * nas abas "faturamento" e "litros" (mesmo layout nas duas, um valor
 * em R$ e outro em litros).
 *
 * Layout real da planilha (linhas de metadado no topo, depois uma
 * linha de cabeçalho, depois uma linha por cliente):
 *
 *   Linha 1: título do relatório
 *   Linha 3: Empresas
 *   Linha 4: Grupo de Clientes (texto livre, não vinculado por linha)
 *   Linha 5: Vendedores
 *   Linha 6: Data do Faturamento (período do relatório)
 *   Linha 7: Valor a Apresentar (Litros / Valor Cobrado)
 *   Linha 9 (aprox.): cabeçalho -> Código | Cliente - Razão Social/Nome | 01/2023 | 02/2023 | ...
 *   Linha 10+: uma linha por cliente, uma coluna por mês (MM/AAAA)
 *
 * O script NÃO depende do número exato da linha do cabeçalho - ele
 * procura automaticamente a linha onde a coluna A contém "código" e
 * a coluna B contém "cliente".
 *
 * IDENTIFICAÇÃO DO CLIENTE - IMPORTANTE (v2.0):
 * O identificador único de cada cliente agora é o "Código" (coluna A do
 * relatório), NÃO o nome. Isso resolve o caso de clientes com Razão Social
 * repetida (ex: 5 lojas Zaffari diferentes, mesma razão social, códigos
 * diferentes) - antes elas eram fundidas num só cliente; agora cada
 * código vira um cliente separado de verdade.
 *
 * NOME EXIBIDO (Nome Fantasia):
 * O script varre TODAS as abas da planilha (menos faturamento/litros)
 * procurando uma que tenha:
 *   - uma coluna "Código"
 *   - uma coluna de nome fantasia/apelido (cabeçalho "Nome Fantasia",
 *     "Fantasia" ou "Apelido")
 *   - opcionalmente uma coluna de grupo (cabeçalho "Grupo", "Categoria"
 *     ou "Segmento")
 * e junta essas infos ao cliente pelo Código (não pelo nome). Se um
 * código não for encontrado nessa aba, o app usa a Razão Social do
 * próprio relatório de faturamento como nome de exibição (fallback).
 *
 * DEPLOY:
 *   1. Extensões > Apps Script na planilha do Google Sheets
 *   2. Cole este código em Code.gs
 *   3. Implantar > Nova implantação > Tipo: App da Web
 *        Executar como: Eu
 *        Quem pode acessar: Qualquer pessoa
 *   4. Copie a URL gerada (.../exec) e cole em VITE_GAS_URL
 *
 * LOGIN / ADMIN (v2.2):
 * Crie uma aba chamada "usuarios" com colunas: usuario | senha | admin | nome
 *   - usuario/senha: texto simples (comparação exata, sem hash - é uma proteção
 *     básica pra uso interno, não é segurança de nível bancário).
 *   - admin: SIM/TRUE/1 pra liberar acesso à aba "Global"; vazio ou NAO = usuário comum.
 *   - nome: opcional, nome de exibição depois do login.
 * O login vira uma chamada POST (não GET) pra não expor usuário/senha na URL.
 *
 * PRODUTOS (v2.5):
 * Duas abas "produtos_faturamento" e "produtos_litros" (mesmo formato largo dos
 * relatórios de cliente): uma linha por produto, cabeçalho com "Produto" na coluna A
 * e "Descrição" em alguma coluna, e uma coluna por mês. Usa a coluna "Descrição"
 * como identificador do tipo de produto. Sem filtro por canal/grupo de cliente
 * nessa versão (o relatório não traz essa informação por linha).
 *
 * ESTOQUE (v2.8):
 * Aba opcional "estoque" - uma linha por produto, foto do estoque atual (não é
 * série mensal). Aceita DOIS formatos, sem precisar reformatar nada:
 *   (a) exportação direta do ERP (ex: BeerSales): colunas "Produto", "Qtde." e
 *       "Un." - cola o relatório exportado direto, sem editar nada. A coluna
 *       "Un." de cada linha decide se aquela quantidade é litros ("L"/"LT") ou
 *       unidades (qualquer outro valor).
 *   (b) formato explícito manual: colunas "Produto" + "Estoque (Unidades)" /
 *       "Unidades" e/ou "Estoque (Litros)" / "Litros".
 * Em qualquer um dos dois, o nome do produto precisa bater com a coluna
 * "Descrição" de produtos_faturamento/produtos_litros pra dar pra cruzar com
 * as vendas. A linha de cabeçalho pode estar em qualquer lugar nas primeiras
 * 15 linhas (o script acha sozinho, mesmo com título/data acima).
 */

const SHEET_FATURAMENTO = "faturamento";
const SHEET_LITROS = "litros";
const SHEET_USUARIOS = "usuarios";
const SHEET_METAS = "metas"; // metas x realizado por mês/grupo/vendedor (colunas: ano, mes, grupo, vendedor, meta, realizado)
const USUARIOS_METAS = ["henrique", "augusto"]; // logins com acesso total (Metas, Diário, Inteligência, acessos, modelos)
const SHEET_PRODUTOS_FATURAMENTO = "produtos_faturamento";
const SHEET_PRODUTOS_LITROS = "produtos_litros";
const SHEET_ESTOQUE = "estoque";
const SHEET_TANQUES = "tanques";
const SHEET_RECEITAS = "receitas";
const SHEET_PLANO = "plano_salvo";
const SHEET_CENARIOS = "cenarios_salvos";
const SHEET_MODELOS_PROJ = "modelos_projecao";
const SHEET_ANALITICO = "analitico"; // relatório "Faturamento por Clientes Analítico" (cliente > itens), opcional
const SHEET_UNIOES = "uniao_clientes"; // uniões de clientes (ex.: todas as lojas Miller), JSON em pedaços

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (e && e.parameter && e.parameter.diario) return jsonResponse({ ok: false, erro: "Acesso restrito: entre no app com seu login." });
    if (e && e.parameter && e.parameter.pedidos) return jsonResponse(lerPedidosERP(ss, e.parameter.pedidos, e.parameter.ini, e.parameter.fim));
    const cadastro = lerCadastroClientes(ss); // mapa: codigo -> { nomeFantasia, grupo, dataCriacao }
    const erp = lerERP(ss, cadastro); // null se as abas ERP_ não existirem
    let combinado, produtosPorTipo = [], estoque = [];
    if (erp) {
      // meses antigos (antes do 1º mês completo do ERP) continuam vindo das abas coladas
      let antigos = [], prodAntigos = [];
      try {
        antigos = combinar(lerRelatorio(ss, SHEET_FATURAMENTO), lerRelatorio(ss, SHEET_LITROS), cadastro)
          .filter(function (d) { return d.ano * 100 + d.mes < erp.inicio; });
      } catch (eAnt) { antigos = []; }
      try {
        prodAntigos = combinarProdutos(lerRelatorioProdutos(ss, SHEET_PRODUTOS_FATURAMENTO), lerRelatorioProdutos(ss, SHEET_PRODUTOS_LITROS))
          .filter(function (p) { return p.ano * 100 + p.mes < erp.inicio; });
      } catch (ePAnt) { prodAntigos = []; }
      combinado = antigos.concat(erp.dados);
      combinado.sort(function (a, b) {
        if (a.nomeFantasia !== b.nomeFantasia) return a.nomeFantasia.localeCompare(b.nomeFantasia);
        if (a.ano !== b.ano) return a.ano - b.ano;
        return a.mes - b.mes;
      });
      produtosPorTipo = prodAntigos.concat(erp.produtosPorTipo);
      estoque = erp.estoque;
    } else {
      const faturamento = lerRelatorio(ss, SHEET_FATURAMENTO);
      const litros = lerRelatorio(ss, SHEET_LITROS);
      combinado = combinar(faturamento, litros, cadastro);

      // produtos é opcional - se der qualquer problema, não derruba o resto do app
      try {
        const prodFat = lerRelatorioProdutos(ss, SHEET_PRODUTOS_FATURAMENTO);
        const prodLit = lerRelatorioProdutos(ss, SHEET_PRODUTOS_LITROS);
        produtosPorTipo = combinarProdutos(prodFat, prodLit);
      } catch (errProdutos) {
        produtosPorTipo = [];
      }

      // estoque também é opcional
      try {
        estoque = lerEstoque(ss);
      } catch (errEstoque) {
        estoque = [];
      }
    }

    // planejamento de produção (tanques + receitas) também é opcional
    let tanques = [], receitas = [];
    try { tanques = lerTanques(ss); } catch (e1) { tanques = []; }
    try { receitas = lerReceitas(ss); } catch (e2) { receitas = []; }

    let planoSalvo = "";
    try { planoSalvo = lerPlanoSalvo(ss); } catch (e3) { planoSalvo = ""; }

    let cenariosSalvos = "";
    try { cenariosSalvos = lerCenariosSalvos(ss); } catch (e4) { cenariosSalvos = ""; }
    let unioesClientes = "";
    try { unioesClientes = lerUnioesClientes(ss); } catch (e5) { unioesClientes = ""; }
    let analitico = { produtos: [], linhas: [] };
    if (erp) analitico = erp.analitico;
    else { try { analitico = lerAnalitico(ss); } catch (e6) { analitico = { produtos: [], linhas: [], erro: String(e6.message || e6) }; } }

    let producoes = [];
    try { producoes = lerProducoesERP_(ss); } catch (e7) { producoes = []; }

    return jsonResponse({
      ok: true,
      producoes: producoes,
      dados: combinado,
      cenariosSalvos: cenariosSalvos,
      unioesClientes: unioesClientes,
      analitico: analitico,
      planoSalvo: planoSalvo,
      tanques: tanques,
      receitas: receitas,
      produtosPorTipo: produtosPorTipo,
      estoque: estoque,
      fonte: erp ? "ERP" : "planilha",
      erpAtualizadoEm: erp ? erp.atualizadoEm : "",
      atualizadoEm: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse({ ok: false, erro: String(err.message || err) });
  }
}

// v4.8: produções em andamento do BeerSales (aba ERP_producoes). Ignora finalizadas/canceladas.
function lerProducoesERP_(ss) {
  const sh = ss.getSheetByName("ERP_producoes");
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getDataRange().getValues();
  const I = {};
  v[0].forEach(function (h, c) { I[String(h || "").trim().toLowerCase()] = c; });
  const g = function (r, k) { return I[k] === undefined ? "" : r[I[k]]; };
  const out = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    const cod = String(g(r, "status_cod")).trim().toUpperCase();
    const MAPA_ST = { FN: "FINALIZADA", EP: "EM PRODUCAO", EA: "EM ABERTO", IA: "INICIADA" };
    const st = (MAPA_ST[cod] || String(g(r, "status")).trim().toUpperCase());
    if (cod === "FN" || cod === "CA" || cod === "CN" || cod === "CC") continue;
    if (/FINALIZ|CANCEL/.test(st)) continue;
    const produto = String(g(r, "produto")).trim();
    const q = numeroBR(g(r, "qtde"));
    if (!produto || q === null || q <= 0) continue;
    let fim = g(r, "fim_producao");
    if (fim instanceof Date) fim = Utilities.formatDate(fim, "America/Sao_Paulo", "yyyy-MM-dd");
    out.push({ produto: produto, qtde: q, status: st, equipamento: String(g(r, "equipamento")).trim(), fim: String(fim || ""), lote: String(g(r, "lote")).trim() });
  }
  return out;
}

// v4.0: realizado por ano/mês/grupo de cliente/vendedor, a partir do ERP (só saídas, valor cobrado)
function realizadoERP_(ss) {
  const sh = ss.getSheetByName("ERP_faturamento");
  if (!sh || sh.getLastRow() < 2) return null;
  const v = sh.getDataRange().getValues();
  const I = {};
  v[0].forEach(function (h, c) { I[String(h).trim().toLowerCase()] = c; });
  if (I["categoria"] === undefined || I["vendedor"] === undefined) return null;
  const mapa = {};
  let minIso = "", maxIso = "";
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    if (I["tipo_mov"] !== undefined && String(r[I["tipo_mov"]]).trim().toUpperCase() === "N") continue;
    const iso = dataParaISO(r[I["data"]]);
    if (!iso) continue;
    if (!minIso || iso < minIso) minIso = iso;
    if (iso > maxIso) maxIso = iso;
    const ano = Number(iso.slice(0, 4)), mes = Number(iso.slice(5, 7));
    const grupo = String(r[I["categoria"]] || "").trim(), vend = String(r[I["vendedor"]] || "").trim() || "SEM VENDEDOR";
    const k = ano + "|" + mes + "|" + grupo.toUpperCase() + "|" + vend.toUpperCase();
    const o = mapa[k] || (mapa[k] = { ano: ano, mes: mes, grupo: grupo, vendedor: vend, v: 0 });
    o.v += numeroBR(r[I["valor_cobrado_item"]]) || 0;
  }
  if (!minIso) return null;
  let inicio = Number(minIso.slice(0, 4)) * 100 + Number(minIso.slice(5, 7));
  if (Number(minIso.slice(8, 10)) > 5) inicio = (inicio % 100 === 12) ? inicio + 89 : inicio + 1; // 1º mês praticamente completo
  const fim = Number(maxIso.slice(0, 4)) * 100 + Number(maxIso.slice(5, 7));
  Object.keys(mapa).forEach(function (k) { const o = mapa[k]; if (o.ano * 100 + o.mes < inicio) delete mapa[k]; });
  return { mapa: mapa, inicio: inicio, fim: fim };
}


// v4.1: visão DIÁRIA/SEMANAL (aba "Diário/Semanal" do app). Devolve o ERP_faturamento enxuto, só saídas:
//   { clientes:[[cod,nome,categoria]], produtos:[nome], vendedores:[nome],
//     linhas:[[AAAA-MM-DD, idxCliente, idxProduto, idxVendedor, qtde, litros, valorCobrado, nPedidos]], atualizadoEm }
// nPedidos = pedidos distintos do cliente no dia (gravado só na 1ª linha do cliente naquele dia, para somar certo).
function lerDiarioERP(ss) {
  // cache de 10 min em pedaços (o robô atualiza a cada 30 min); a 1ª leitura é lenta, as seguintes são rápidas
  const cache = CacheService.getScriptCache();
  try {
    const n = Number(cache.get("diario6_n") || 0);
    if (n > 0) {
      const chaves = []; for (let i = 0; i < n; i++) chaves.push("diario6_" + i);
      const got = cache.getAll(chaves); let txtCache = "";
      for (let i = 0; i < n; i++) { if (got["diario6_" + i] === undefined) { txtCache = ""; break; } txtCache += got["diario6_" + i]; }
      if (txtCache) return JSON.parse(txtCache);
    }
  } catch (eC) {}
  const res = lerDiarioERP_(ss);
  try {
    const js = JSON.stringify(res), put = {}; let n2 = 0;
    for (let p = 0; p < js.length; p += 30000) { put["diario6_" + n2] = js.substring(p, p + 30000); n2++; }
    put["diario6_n"] = String(n2);
    cache.putAll(put, 600);
  } catch (eP) {}
  return res;
}
function lerDiarioERP_(ss) {
  const memoIso = {};
  const isoDe = function (x) { if (x instanceof Date) { const t = x.getTime(); return memoIso[t] || (memoIso[t] = dataParaISO(x)); } return dataParaISO(x); };
  const sh = ss.getSheetByName("ERP_faturamento");
  if (!sh || sh.getLastRow() < 2) return { ok: true, clientes: [], produtos: [], vendedores: [], linhas: [] };
  const cadastro = lerCadastroClientes(ss);
  const bairroPorNome = {};
  try {
    const shB = ss.getSheetByName("pdv_bairro");
    if (shB && shB.getLastRow() > 1) shB.getRange(2, 1, shB.getLastRow() - 1, 3).getValues().forEach(function (b) { const k = normNomeMeta_(b[0]); if (k && b[1]) bairroPorNome[k] = String(b[1]).trim().toUpperCase(); });
  } catch (eB) {}
  const normB = function (x) { return normNomeMeta_(x).replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim(); };
  const v = sh.getDataRange().getValues();
  const I = {};
  v[0].forEach(function (h, c) { I[String(h).trim().toLowerCase()] = c; });
  const txt = function (r, c) { return I[c] === undefined ? "" : String(r[I[c]] === null || r[I[c]] === undefined ? "" : r[I[c]]).trim(); };
  const num = function (r, c) { return I[c] === undefined ? 0 : (numeroBR(r[I[c]]) || 0); };
  const cli = [], cliIdx = {}, prod = [], prodIdx = {}, vend = [], vendIdx = {};
  const agg = {}, diaCli = {}, peds = {};
  let maxIso = "";
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    if (txt(r, "tipo_mov").toUpperCase() === "N") continue;
    const iso = isoDe(r[I["data"]]);
    if (!iso) continue;
    if (iso > maxIso) maxIso = iso;
    const cod = txt(r, "id_cliente") || txt(r, "cliente");
    if (cliIdx[cod] === undefined) {
      const info = cadastro[cod] || {};
      const fant = /[A-Za-z0-9À-ú]/.test(txt(r, "fantasia")) ? txt(r, "fantasia") : "";
      cliIdx[cod] = cli.length;
      const nomeC = fant || info.nomeFantasia || txt(r, "cliente");
      const bairroC = bairroPorNome[normB(nomeC)] || bairroPorNome[normB(txt(r, "cliente"))] || "";
      cli.push([cod, nomeC, txt(r, "categoria") || info.grupo || "", txt(r, "cidade"), txt(r, "uf").toUpperCase(), bairroC]);
    }
    const p = txt(r, "produto") || "(sem produto)";
    if (prodIdx[p] === undefined) { prodIdx[p] = prod.length; prod.push(p); }
    const vd = txt(r, "vendedor") || "SEM VENDEDOR";
    if (vendIdx[vd] === undefined) { vendIdx[vd] = vend.length; vend.push(vd); }
    const k = iso + "|" + cliIdx[cod] + "|" + prodIdx[p] + "|" + vendIdx[vd];
    const a = agg[k] || (agg[k] = [iso, cliIdx[cod], prodIdx[p], vendIdx[vd], 0, 0, 0, 0]);
    a[4] += num(r, "qtde"); a[5] += num(r, "litros"); a[6] += num(r, "valor_cobrado_item");
    const kd = iso + "|" + cliIdx[cod];
    if (!diaCli[kd]) diaCli[kd] = a;
    const ped = txt(r, "id_pedido") || txt(r, "id_faturamento");
    const kp = kd + "|" + ped;
    if (ped && !peds[kp]) { peds[kp] = true; diaCli[kd][7] += 1; }
  }
  const linhas = Object.keys(agg).map(function (k) {
    const a = agg[k];
    return [a[0], a[1], a[2], a[3], Math.round(a[4] * 100) / 100, Math.round(a[5] * 1000) / 1000, Math.round(a[6] * 100) / 100, a[7]];
  });
  linhas.sort(function (x, y) { return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0; });
  return { ok: true, clientes: cli, produtos: prod, vendedores: vend, linhas: linhas, ate: maxIso };
}

// v3.9: pedidos (com itens) dos clientes pedidos, no período ini..fim (AAAA-MM), só saídas
function lerPedidosERP(ss, codigosTxt, ini, fim) {
  const sh = ss.getSheetByName("ERP_faturamento");
  if (!sh || sh.getLastRow() < 2) return { ok: true, pedidos: [] };
  const alvo = {};
  String(codigosTxt || "").split(",").forEach(function (c) { c = c.trim(); if (c) alvo[c] = true; });
  const v = sh.getDataRange().getValues();
  const I = {};
  v[0].forEach(function (h, c) { I[String(h).trim().toLowerCase()] = c; });
  const g = function (r, k) { return I[k] === undefined ? "" : r[I[k]]; };
  const mapa = {}, ordem = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    const cod = String(g(r, "id_cliente")).trim();
    if (!alvo[cod]) continue;
    if (String(g(r, "tipo_mov")).trim().toUpperCase() === "N") continue;
    const data = dataParaISO(g(r, "data"));
    const am = data.slice(0, 7);
    if ((ini && am < ini) || (fim && am > fim)) continue;
    const ped = String(g(r, "id_pedido") || g(r, "id_faturamento")).trim();
    const k = cod + "|" + ped + "|" + data;
    let p = mapa[k];
    if (!p) { p = mapa[k] = { cod: cod, data: data, pedido: ped, nf: String(g(r, "nota") || "").trim().replace(/^0$/, ""), op: String(g(r, "tipo_venda") || "").trim(), itens: [], litros: 0, valor: 0 }; ordem.push(k); }
    const litros = numeroBR(g(r, "litros")) || 0, valor = numeroBR(g(r, "valor_cobrado_item")) || 0;
    p.itens.push([String(g(r, "produto") || "").trim(), numeroBR(g(r, "qtde")) || 0, String(g(r, "unidade") || "").trim(), Math.round(litros * 1000) / 1000, Math.round(valor * 100) / 100]);
    p.litros += litros; p.valor += valor;
  }
  const pedidos = ordem.map(function (k) { const p = mapa[k]; p.litros = Math.round(p.litros * 1000) / 1000; p.valor = Math.round(p.valor * 100) / 100; return p; });
  pedidos.sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : (Number(b.pedido) || 0) - (Number(a.pedido) || 0); });
  return { ok: true, pedidos: pedidos };
}

// ───────── v3.6: dados automáticos do ERP (abas ERP_faturamento / ERP_estoque / ERP_atualizacao) ─────────
function lerERP(ss, cadastro) {
  const sh = ss.getSheetByName("ERP_faturamento");
  if (!sh || sh.getLastRow() < 2) return null;
  const v = sh.getDataRange().getValues();
  const cab = v[0].map(function (c) { return String(c || "").trim().toLowerCase(); });
  const I = {}; cab.forEach(function (c, i) { I[c] = i; });
  ["data", "id_cliente", "cliente", "produto", "litros", "valor_cobrado_item"].forEach(function (c) {
    if (I[c] === undefined) throw new Error('Aba ERP_faturamento sem a coluna "' + c + '".');
  });
  function txt(r, c) { return I[c] === undefined ? "" : String(r[I[c]] === null || r[I[c]] === undefined ? "" : r[I[c]]).trim(); }
  function num(r, c) { return I[c] === undefined ? 0 : (numeroBR(r[I[c]]) || 0); }
  // 1º mês COMPLETO do ERP (a janela de 24 meses começa no meio de um mês; esse mês parcial fica de fora)
  let minIso = "";
  for (let i = 1; i < v.length; i++) { const d = dataParaISO(v[i][I["data"]]); if (d && (!minIso || d < minIso)) minIso = d; }
  if (!minIso) return null;
  let inicio = Number(minIso.slice(0, 4)) * 100 + Number(minIso.slice(5, 7));
  if (minIso.slice(8, 10) !== "01") inicio = (inicio % 100 === 12) ? inicio + 89 : inicio + 1;
  const cli = {}, prod = {}, ana = {}, prodIdx = {}, anaProdutos = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    if (txt(r, "tipo_mov").toUpperCase() === "N") continue; // segurança: só saídas
    const iso = dataParaISO(r[I["data"]]);
    if (!iso) continue;
    if (Number(iso.slice(0, 4)) * 100 + Number(iso.slice(5, 7)) < inicio) continue;
    const ano = Number(iso.slice(0, 4)), mes = Number(iso.slice(5, 7)), am = iso.slice(0, 7);
    const codigo = txt(r, "id_cliente"), razao = txt(r, "cliente");
    const litros = num(r, "litros"), valor = num(r, "valor_cobrado_item"), qtde = num(r, "qtde");
    const produto = txt(r, "produto");
    if (codigo) {
      const k = codigo + "__" + am;
      let o = cli[k];
      if (!o) {
        const info = cadastro[codigo] || {};
        o = cli[k] = {
          codigo: codigo, razaoSocial: razao, nomeFantasia: (/[A-Za-z0-9À-ú]/.test(txt(r, "fantasia")) ? txt(r, "fantasia") : "") || info.nomeFantasia || razao,
          grupo: txt(r, "categoria") || info.grupo || "", dataCriacao: info.dataCriacao || "",
          ano: ano, mes: mes, faturamento: 0, litros: 0,
        };
      }
      o.faturamento += valor; o.litros += litros;
    }
    if (produto) {
      const kp = produto + "__" + am;
      const p = prod[kp] || (prod[kp] = { produto: produto, ano: ano, mes: mes, faturamento: 0, litros: 0 });
      p.faturamento += valor; p.litros += litros;
      if (codigo) {
        if (prodIdx[produto] === undefined) { prodIdx[produto] = anaProdutos.length; anaProdutos.push(produto); }
        const venda = txt(r, "tipo_venda").toUpperCase() === "VENDA" ? 1 : 0;
        const ka = codigo + "|" + prodIdx[produto] + "|" + am + "|" + venda;
        const a = ana[ka] || (ana[ka] = [codigo, prodIdx[produto], am, venda, 0, 0, 0]);
        a[4] += qtde; a[5] += litros; a[6] += valor;
      }
    }
  }
  function r2(x) { return Math.round(x * 100) / 100; }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  const dados = Object.keys(cli).map(function (k) { const o = cli[k]; o.faturamento = r2(o.faturamento); o.litros = r3(o.litros); return o; });
  dados.sort(function (a, b) {
    if (a.nomeFantasia !== b.nomeFantasia) return a.nomeFantasia.localeCompare(b.nomeFantasia);
    if (a.ano !== b.ano) return a.ano - b.ano;
    return a.mes - b.mes;
  });
  const produtosPorTipo = Object.keys(prod).map(function (k) { const p = prod[k]; p.faturamento = r2(p.faturamento); p.litros = r3(p.litros); return p; });
  const analitico = {
    produtos: anaProdutos,
    linhas: Object.keys(ana).map(function (k) { const a = ana[k]; return [a[0], a[1], a[2], a[3], r3(a[4]), r3(a[5]), r2(a[6])]; }),
  };

  let estoque = [];
  const se = ss.getSheetByName("ERP_estoque");
  if (se && se.getLastRow() >= 2) {
    const e = se.getDataRange().getValues();
    const ce = e[0].map(function (c) { return String(c || "").trim().toLowerCase(); });
    const ip = ce.indexOf("produto"), iq = ce.indexOf("qtde"), iu = ce.indexOf("unidade");
    for (let i = 1; i < e.length; i++) {
      const nome = String(e[i][ip] || "").trim();
      if (!nome) continue;
      const q = numeroBR(e[i][iq]);
      const un = String(e[i][iu] || "").trim().toLowerCase();
      const ehLitro = un === "l" || un === "lt" || un === "litro" || un === "litros";
      estoque.push({ produto: nome, unidades: ehLitro ? null : q, litros: ehLitro ? q : null });
    }
  } else {
    try { estoque = lerEstoque(ss); } catch (err) { estoque = []; }
  }

  let atualizadoEm = "";
  const sa = ss.getSheetByName("ERP_atualizacao");
  if (sa && sa.getLastRow() >= 2) {
    sa.getRange(2, 1, sa.getLastRow() - 1, 3).getValues().forEach(function (l) {
      if (String(l[0]).trim() === "faturamento" && l[2] instanceof Date) atualizadoEm = l[2].toISOString();
    });
  }
  return { dados: dados, produtosPorTipo: produtosPorTipo, analitico: analitico, estoque: estoque, atualizadoEm: atualizadoEm, inicio: inicio };
}

function numeroBR(bruto) {
  if (typeof bruto === "number") return bruto;
  let t = String(bruto === null || bruto === undefined ? "" : bruto).trim().replace(/[R$\sLl]/g, "");
  if (t === "" || t === "-") return null;
  if (t.indexOf(",") !== -1) t = t.replace(/\./g, "").replace(",", ".");
  else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\./g, "");
  else if (/^\d{1,3}\.\d{3}$/.test(t)) t = t.replace(".", "");
  const n = parseFloat(t);
  return isNaN(n) ? null : n;
}

// Aba "tanques": Nome | código | capacidade útil (L) | [opc.] bateladas para encher | [opc.] máx. bateladas por dia
// | [opc.] cerveja no tanque | [opc.] data da produção | [opc.] litros no tanque  (status atual)
const MEMO_DATA_ISO_ = {}; // v4.2: formatDate é lento; as mesmas datas se repetem milhares de vezes nas abas ERP_
function dataParaISO(bruto) {
  if (bruto instanceof Date && !isNaN(bruto.getTime())) {
    const tm = bruto.getTime();
    return MEMO_DATA_ISO_[tm] || (MEMO_DATA_ISO_[tm] = Utilities.formatDate(bruto, Session.getScriptTimeZone(), "yyyy-MM-dd"));
  }
  const t = String(bruto || "").trim();
  if (!t) return "";
  let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const ano = m[3].length === 2 ? "20" + m[3] : m[3];
    return ano + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
  }
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[1] + "-" + m[2] + "-" + m[3] : "";
}

// Aba "analitico" (relatório de faturamento por clientes ANALÍTICO do BeerSales):
//   cabeçalho: Cód. Cliente | Cliente | Cód. Produto | Produto | Nº Pedido | Operação | Data Entrega | Nota Fiscal |
//              Valor Pedido | Valor Cobrado | Qtde. | Und. | Litros | Observação
//   linha de cliente: código na coluna A e sem código de produto (é o subtotal); linhas de item: produto preenchido.
// Devolve agregado por cliente x produto x mês x (venda / outras operações), para não pesar:
//   { produtos: ["nome", ...], linhas: [[codCliente, idxProduto, "AAAA-MM", venda(1/0), qtde, litros, valorCobrado], ...] }
function lerAnalitico(ss) {
  const sheet = ss.getSheetByName(SHEET_ANALITICO);
  if (!sheet) return { produtos: [], linhas: [] };
  const v = sheet.getDataRange().getValues();
  let h = -1;
  for (let i = 0; i < Math.min(v.length, 40); i++) {
    const a = String(v[i][0] || "").toLowerCase(), c = String(v[i][2] || "").toLowerCase();
    if (/c[óo]d/.test(a) && /cliente/.test(a) && /c[óo]d/.test(c)) { h = i; break; }
  }
  if (h === -1) return { produtos: [], linhas: [], erro: "cabeçalho não encontrado" };
  function mesDe(bruto) {
    if (bruto instanceof Date && !isNaN(bruto.getTime())) return Utilities.formatDate(bruto, Session.getScriptTimeZone(), "yyyy-MM");
    const m = String(bruto || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!m) return "";
    let a = Number(m[1]), b = Number(m[2]); // este relatório vem em mês/dia/ano (ex.: 8/24/2024)
    if (a > 12) { const t = a; a = b; b = t; }
    return m[3] + "-" + ("0" + a).slice(-2);
  }
  const prodIdx = {}, produtos = [], mapa = {};
  let cliente = "";
  for (let i = h + 1; i < v.length; i++) {
    const r = v[i];
    const cp = String(r[2] || "").trim();
    const ca = String(r[0] || "").trim();
    if (!cp) { if (ca && /^\d+$/.test(ca)) cliente = ca; continue; }
    if (!cliente) continue;
    const mes = mesDe(r[6]);
    if (!mes) continue;
    let nome = String(r[3] || "").trim();
    nome = nome.replace(/^\S+\s+-\s+/, "");
    const chaveProd = cp + "|" + nome;
    if (prodIdx[chaveProd] === undefined) { prodIdx[chaveProd] = produtos.length; produtos.push(nome || cp); }
    const venda = String(r[5] || "").trim().toUpperCase() === "VENDA" ? 1 : 0;
    const k = cliente + "|" + prodIdx[chaveProd] + "|" + mes + "|" + venda;
    const o = mapa[k] || (mapa[k] = [cliente, prodIdx[chaveProd], mes, venda, 0, 0, 0]);
    o[4] += numeroBR(r[10]) || 0; o[5] += numeroBR(r[12]) || 0; o[6] += numeroBR(r[9]) || 0;
  }
  const linhas = Object.keys(mapa).map(function (k) { const o = mapa[k]; return [o[0], o[1], o[2], o[3], Math.round(o[4] * 1000) / 1000, Math.round(o[5] * 1000) / 1000, Math.round(o[6] * 100) / 100]; });
  return { produtos: produtos, linhas: linhas };
}

function lerTanques(ss) {
  const sheet = ss.getSheetByName(SHEET_TANQUES);
  if (!sheet) return [];
  const v = sheet.getDataRange().getValues();
  if (v.length < 2) return [];
  const cab = v[0].map(function (c) { return String(c || "").trim().toLowerCase(); });
  function col(teste, padrao) {
    for (let c = 0; c < cab.length; c++) if (teste(cab[c])) return c;
    return padrao;
  }
  const iBat = col(function (t) { return t.indexOf("bateladas para encher") !== -1; }, 3);
  const iMax = col(function (t) { return t.indexOf("bateladas por dia") !== -1; }, 4);
  const iCerv = col(function (t) { return t.indexOf("cerveja no tanque") !== -1; }, 5);
  const iData = col(function (t) { return t.indexOf("dias no tanque") !== -1 || (t.indexOf("data") !== -1 && t.indexOf("produ") !== -1); }, 6);
  const iLit = col(function (t) { return t.indexOf("litros no tanque") !== -1; }, 7);
  const out = [];
  for (let i = 1; i < v.length; i++) {
    const nome = String(v[i][0] || "").trim();
    const codigo = String(v[i][1] || "").trim();
    const cap = numeroBR(v[i][2]);
    if (!nome || !cap) continue;
    out.push({
      nome: nome, codigo: codigo, capacidade: cap,
      bateladas: numeroBR(v[i][iBat]), maxDia: numeroBR(v[i][iMax]),
      cerveja: String(v[i][iCerv] || "").trim(),
      // a coluna aceita "dias no tanque" (número) ou, se alguém colocar uma data, a data da produção
      dataProducao: (typeof v[i][iData] === "number" || /^\s*\d+([.,]\d+)?\s*$/.test(String(v[i][iData]))) ? "" : dataParaISO(v[i][iData]),
      diasNoTanque: (typeof v[i][iData] === "number") ? v[i][iData] : (/^\s*\d+\s*$/.test(String(v[i][iData])) ? parseInt(v[i][iData], 10) : null),
      litrosNoTanque: numeroBR(v[i][iLit]),
    });
  }
  return out;
}

// Plano de produção salvo (compartilhado entre todos os aparelhos): JSON guardado na aba "plano_salvo", célula A1
function lerPlanoSalvo(ss) {
  const sheet = ss.getSheetByName(SHEET_PLANO);
  if (!sheet) return "";
  return String(sheet.getRange(1, 1).getValue() || "");
}
// Cenários de vendas salvos com nome: lista em JSON, guardada em pedaços (uma célula por linha) na aba "cenarios_salvos"
function lerCenariosSalvos(ss) {
  const sheet = ss.getSheetByName(SHEET_CENARIOS);
  if (!sheet) return "";
  const ultima = sheet.getLastRow();
  if (ultima < 1) return "";
  return sheet.getRange(1, 1, ultima, 1).getValues().map(function (l) { return String(l[0] || ""); }).join("");
}
function salvarCenariosSalvos(texto) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_CENARIOS);
  if (!sheet) sheet = ss.insertSheet(SHEET_CENARIOS);
  texto = String(texto || "");
  const TAM = 40000;
  const pedacos = [];
  for (let i = 0; i < texto.length; i += TAM) pedacos.push([texto.substring(i, i + TAM)]);
  if (!pedacos.length) pedacos.push([""]);
  sheet.clearContents();
  sheet.getRange(1, 1, pedacos.length, 1).setValues(pedacos);
  sheet.getRange(1, 2).setValue(new Date());
  return { ok: true };
}
// v4.7: modelos de projeção salvos com nome (JSON em pedaços na aba "modelos_projecao")
function lerModelosProjecao() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_MODELOS_PROJ);
  if (!sheet || sheet.getLastRow() < 1) return { ok: true, modelos: "" };
  const t = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues().map(function (l) { return String(l[0] || ""); }).join("");
  return { ok: true, modelos: t };
}
function salvarModelosProjecao(texto) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_MODELOS_PROJ);
  if (!sheet) sheet = ss.insertSheet(SHEET_MODELOS_PROJ);
  texto = String(texto || "");
  const TAM = 40000, pedacos = [];
  for (let i = 0; i < texto.length; i += TAM) pedacos.push([texto.substring(i, i + TAM)]);
  if (!pedacos.length) pedacos.push([""]);
  sheet.clearContents();
  sheet.getRange(1, 1, pedacos.length, 1).setValues(pedacos);
  sheet.getRange(1, 2).setValue(new Date());
  return { ok: true };
}
// Uniões de clientes (compartilhadas entre aparelhos): lista JSON em pedaços na aba "uniao_clientes"
function lerUnioesClientes(ss) {
  const sheet = ss.getSheetByName(SHEET_UNIOES);
  if (!sheet) return "";
  const ultima = sheet.getLastRow();
  if (ultima < 1) return "";
  return sheet.getRange(1, 1, ultima, 1).getValues().map(function (l) { return String(l[0] || ""); }).join("");
}
function salvarUnioesClientes(texto) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_UNIOES);
  if (!sheet) sheet = ss.insertSheet(SHEET_UNIOES);
  texto = String(texto || "");
  const TAM = 40000;
  const pedacos = [];
  for (let i = 0; i < texto.length; i += TAM) pedacos.push([texto.substring(i, i + TAM)]);
  if (!pedacos.length) pedacos.push([""]);
  sheet.clearContents();
  sheet.getRange(1, 1, pedacos.length, 1).setValues(pedacos);
  sheet.getRange(1, 2).setValue(new Date());
  return { ok: true };
}
function salvarPlanoSalvo(plano) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_PLANO);
  if (!sheet) sheet = ss.insertSheet(SHEET_PLANO);
  const texto = String(plano || "");
  if (texto.length > 49000) return { ok: false, erro: "Plano grande demais para salvar (" + texto.length + " caracteres)." };
  sheet.getRange(1, 1).setValue(texto);
  sheet.getRange(1, 2).setValue(new Date());
  return { ok: true };
}

// Aba "receitas": Estilo | Dias até ficar pronto | Trecho do nome nos produtos | Derivada de (estilo base)
function lerReceitas(ss) {
  const sheet = ss.getSheetByName(SHEET_RECEITAS);
  if (!sheet) return [];
  const v = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < v.length; i++) {
    const estilo = String(v[i][0] || "").trim();
    if (!estilo) continue;
    out.push({
      estilo: estilo,
      dias: numeroBR(v[i][1]),
      trecho: String(v[i][2] || "").trim(),
      derivadaDe: String(v[i][3] || "").trim(),
    });
  }
  return out;
}

// Lê a aba "estoque" (uma linha por produto, foto do estoque atual - não é série mensal).
// Acha a linha de cabeçalho procurando "produto" numa coluna e "unidade"/"litro" em outras.
function lerEstoque(ss) {
  const sheet = ss.getSheetByName(SHEET_ESTOQUE);
  if (!sheet) return [];

  const valores = sheet.getDataRange().getValues();
  if (valores.length < 2) return [];

  function paraNumeroEstoque(bruto) {
    if (typeof bruto === "number") return bruto;
    if (bruto === "" || bruto === null || bruto === undefined) return null;
    let texto = String(bruto).trim();
    if (texto === "" || texto === "-") return null;
    texto = texto.replace(/[R$\s]/g, "");
    if (texto.indexOf(",") !== -1) {
      // formato BR com decimal: "4.931,030" -> ponto é milhar, vírgula é decimal
      texto = texto.replace(/\./g, "").replace(",", ".");
    } else {
      // sem vírgula: se tiver mais de um ponto, são separadores de milhar mesmo
      // (ex: "10.000.000"), não decimal - remove todos
      const pontos = (texto.match(/\./g) || []).length;
      if (pontos > 1) texto = texto.replace(/\./g, "");
    }
    const n = parseFloat(texto);
    return isNaN(n) ? null : n;
  }

  // procura a linha de cabeçalho reconhecendo DOIS formatos possíveis:
  //  (a) formato explícito: "Produto" + "Estoque (Litros)"/"Estoque (Unidades)" (ou similar)
  //  (b) exportação direta do ERP: "Produto" + "Qtde." + "Un." (a coluna "Un." diz se
  //      aquela linha está em litros ou noutra unidade - não presume, lê por linha)
  let linhaCabecalho = -1, idxProduto = -1, idxUnidades = -1, idxLitros = -1, idxQtde = -1, idxUn = -1;
  const limiteLinhas = Math.min(valores.length, 15);
  for (let i = 0; i < limiteLinhas; i++) {
    let p = -1, u = -1, l = -1, q = -1, un = -1;
    valores[i].forEach(function (celula, c) {
      const texto = String(celula || "").trim().toLowerCase();
      if (p === -1 && texto === "produto") p = c;
      if (u === -1 && /unidade/.test(texto) && !/^qtde/.test(texto)) u = c;
      if (l === -1 && /litro/.test(texto)) l = c;
      if (q === -1 && (texto === "qtde." || texto === "qtde" || texto === "quantidade")) q = c;
      if (un === -1 && (texto === "un." || texto === "un" || texto === "unid.")) un = c;
    });
    if (p !== -1 && (u !== -1 || l !== -1)) {
      linhaCabecalho = i; idxProduto = p; idxUnidades = u; idxLitros = l;
      break;
    }
    if (p !== -1 && q !== -1 && un !== -1) {
      linhaCabecalho = i; idxProduto = p; idxQtde = q; idxUn = un;
      break;
    }
  }
  if (linhaCabecalho === -1) return [];

  const linhas = [];
  for (let i = linhaCabecalho + 1; i < valores.length; i++) {
    const produto = String(valores[i][idxProduto] || "").trim();
    if (!produto) continue;

    if (idxQtde !== -1) {
      // formato ERP: uma coluna de quantidade + uma coluna de unidade por linha
      const qtde = paraNumeroEstoque(valores[i][idxQtde]);
      const unidadeTexto = String(valores[i][idxUn] || "").trim().toLowerCase();
      const ehLitro = unidadeTexto === "l" || unidadeTexto === "lt" || unidadeTexto === "litro" || unidadeTexto === "litros";
      linhas.push({
        produto: produto,
        unidades: ehLitro ? null : qtde,
        litros: ehLitro ? qtde : null,
      });
    } else {
      linhas.push({
        produto: produto,
        unidades: idxUnidades !== -1 ? paraNumeroEstoque(valores[i][idxUnidades]) : null,
        litros: idxLitros !== -1 ? paraNumeroEstoque(valores[i][idxLitros]) : null,
      });
    }
  }
  return linhas;
}

// Lê o relatório "mês a mês por produtos" (mesmo formato largo do relatório de
// cliente): acha a linha de cabeçalho procurando "produto" na coluna A e uma
// coluna com "descri" (Descrição) em qualquer posição - essa é a identidade do
// tipo de produto. As colunas de mês são detectadas em QUALQUER posição do
// cabeçalho (não assume índice fixo, já que esse relatório tem Produto/Descrição/
// Marca/Estilo antes dos meses, diferente do relatório de cliente).
function lerRelatorioProdutos(ss, nomeAba) {
  const sheet = ss.getSheetByName(nomeAba);
  if (!sheet) throw new Error('Aba "' + nomeAba + '" não encontrada na planilha.');

  const valores = sheet.getDataRange().getValues();

  let linhaCabecalho = -1, idxDescricao = -1;
  for (let i = 0; i < valores.length; i++) {
    const a = String(valores[i][0] || "").trim().toLowerCase();
    if (a !== "produto") continue;
    let idxD = -1;
    valores[i].forEach(function (celula, c) {
      const texto = String(celula || "").trim().toLowerCase();
      if (idxD === -1 && texto.indexOf("descri") !== -1) idxD = c;
    });
    if (idxD !== -1) {
      linhaCabecalho = i;
      idxDescricao = idxD;
      break;
    }
  }
  if (linhaCabecalho === -1) {
    throw new Error('Não encontrei a linha de cabeçalho (colunas "Produto" e "Descrição") na aba "' + nomeAba + '".');
  }

  const cabecalho = valores[linhaCabecalho];

  // colunas de mês: procura em TODAS as colunas do cabeçalho (data real ou texto MM/AAAA)
  const colunasMes = [];
  for (let c = 0; c < cabecalho.length; c++) {
    const bruto = cabecalho[c];
    let mes = null, ano = null;

    if (Object.prototype.toString.call(bruto) === "[object Date]" && !isNaN(bruto)) {
      mes = bruto.getMonth() + 1;
      ano = bruto.getFullYear();
    } else {
      const texto = String(bruto || "").trim();
      const m = texto.match(/^(\d{1,2})[\/\-](\d{4})$/) || texto.match(/^(\d{4})[\/\-](\d{1,2})$/);
      if (m) {
        if (m[1].length === 4) { ano = parseInt(m[1], 10); mes = parseInt(m[2], 10); }
        else { mes = parseInt(m[1], 10); ano = parseInt(m[2], 10); }
      }
    }

    if (mes && ano && mes >= 1 && mes <= 12) {
      colunasMes.push({ col: c, mes: mes, ano: ano });
    }
  }
  if (colunasMes.length === 0) {
    throw new Error('Nenhuma coluna de mês reconhecida no cabeçalho da aba "' + nomeAba + '".');
  }

  function paraNumeroProduto(bruto) {
    if (typeof bruto === "number") return bruto;
    if (bruto === "" || bruto === null || bruto === undefined) return 0;
    let texto = String(bruto).trim();
    if (texto === "" || texto === "-") return 0;
    texto = texto.replace(/[R$\s]/g, "");
    if (texto.indexOf(",") !== -1) texto = texto.replace(/\./g, "").replace(",", ".");
    const n = parseFloat(texto);
    return isNaN(n) ? 0 : n;
  }

  const linhas = [];
  for (let i = linhaCabecalho + 1; i < valores.length; i++) {
    const descricao = String(valores[i][idxDescricao] || "").trim();
    if (!descricao) continue;
    colunasMes.forEach(function (cm) {
      const valor = paraNumeroProduto(valores[i][cm.col]);
      linhas.push({ produto: descricao, ano: cm.ano, mes: cm.mes, valor: valor });
    });
  }

  return linhas;
}

// Junta faturamento + litros de produtos num único registro por produto/ano/mes
function combinarProdutos(faturamentoRows, litrosRows) {
  const mapa = {};
  function chaveDe(r) {
    return r.produto + "__" + r.ano + "-" + String(r.mes).padStart(2, "0");
  }
  faturamentoRows.forEach(function (r) {
    const chave = chaveDe(r);
    if (!mapa[chave]) mapa[chave] = { produto: r.produto, ano: r.ano, mes: r.mes, faturamento: 0, litros: 0 };
    mapa[chave].faturamento = r.valor;
  });
  litrosRows.forEach(function (r) {
    const chave = chaveDe(r);
    if (!mapa[chave]) mapa[chave] = { produto: r.produto, ano: r.ano, mes: r.mes, faturamento: 0, litros: 0 };
    mapa[chave].litros = r.valor;
  });
  return Object.keys(mapa).map(function (k) { return mapa[k]; });
}

// POST é usado só pra login (usuario/senha nunca vão na URL)
function doPost(e) {
  try {
    const corpo = JSON.parse(e.postData.contents);
    if (corpo.action === "login") {
      const resLogin = autenticar(corpo.usuario, corpo.senha);
      if (resLogin && resLogin.ok) { try { registrarAcesso_(corpo.usuario, resLogin.nome); } catch (eA) {} }
      return jsonResponse(resLogin);
    }
    if (corpo.action === "diario") {
      const aD = exigirDono_(corpo.usuario, corpo.senha);
      return jsonResponse(aD.ok ? lerDiarioERP(SpreadsheetApp.getActiveSpreadsheet()) : aD);
    }
    if (corpo.action === "cidades") {
      const aC = autenticar(corpo.usuario, corpo.senha);
      if (!aC.ok) return jsonResponse(aC);
      const dC = lerDiarioERP(SpreadsheetApp.getActiveSpreadsheet());
      const mapaC = {};
      (dC.clientes || []).forEach(function (c) { if (c[3]) mapaC[c[0]] = [c[3], c[4] || "", c[5] || ""]; });
      return jsonResponse({ ok: true, cidades: mapaC });
    }
    if (corpo.action === "acessos") {
      return jsonResponse(lerAcessosRestrito(corpo.usuario, corpo.senha));
    }
    if (corpo.action === "metas") {
      return jsonResponse(lerMetasRestrito(corpo.usuario, corpo.senha));
    }
    if (corpo.action === "custos") {
      return jsonResponse(lerCustosRestrito(corpo.usuario, corpo.senha));
    }
    if (corpo.action === "importarMetas") {
      return jsonResponse(importarMetasRestrito(corpo));
    }
    if (corpo.action === "modelosProjecao") {
      const aM = exigirDono_(corpo.usuario, corpo.senha);
      return jsonResponse(aM.ok ? lerModelosProjecao() : aM);
    }
    if (corpo.action === "salvarModelosProjecao") {
      const aS = exigirDono_(corpo.usuario, corpo.senha);
      return jsonResponse(aS.ok ? salvarModelosProjecao(corpo.modelos) : aS);
    }
    if (corpo.action === "salvarCenarios") {
      return jsonResponse(salvarCenariosSalvos(corpo.cenarios));
    }
    if (corpo.action === "salvarUnioes") {
      return jsonResponse(salvarUnioesClientes(corpo.unioes));
    }
    if (corpo.action === "salvarPlano") {
      return jsonResponse(salvarPlanoSalvo(corpo.plano));
    }
    return jsonResponse({ ok: false, erro: "Ação desconhecida." });
  } catch (err) {
    return jsonResponse({ ok: false, erro: String(err.message || err) });
  }
}

// Devolve as metas SOMENTE se usuário e senha forem válidos e o login estiver em USUARIOS_METAS.
// (Os dados das metas não vão no doGet, então não ficam acessíveis a quem não é o dono.)
function lerMetasRestrito(usuario, senha) {
  const aut = autenticar(usuario, senha);
  if (!aut.ok) return aut;
  if (USUARIOS_METAS.indexOf(String(usuario || "").trim().toLowerCase()) === -1) {
    return { ok: false, erro: "Sem permissão para ver as metas." };
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_METAS);
  const linhas = [];
  if (sheet) {
    const v = sheet.getDataRange().getValues();
    for (let i = 1; i < v.length; i++) {
      const r = v[i];
      if (!r[0] || !r[1]) continue;
      linhas.push({
        ano: Number(r[0]), mes: Number(r[1]),
        grupo: String(r[2] || "").trim(), vendedor: String(r[3] || "").trim(),
        meta: numeroBR(r[4]) || 0, realizado: numeroBR(r[5]) || 0,
      });
    }
  }
  // v4.0: realizado automático do ERP
  let fonte = "planilha";
  try {
    const real = realizadoERP_(ss);
    if (real) {
      fonte = "ERP";
      const chave = function (a, m, g, vd) { return a + "|" + m + "|" + String(g).trim().toUpperCase() + "|" + String(vd).trim().toUpperCase(); };
      const vistos = {}, mesesAba = {};
      linhas.forEach(function (l) { mesesAba[l.ano * 100 + l.mes] = true; });
      linhas.forEach(function (l) {
        const am = l.ano * 100 + l.mes;
        if (am < real.inicio || am > real.fim) return; // mês fora do ERP: mantém o da aba
        const k = chave(l.ano, l.mes, l.grupo, l.vendedor);
        l.realizado = Math.round((real.mapa[k] ? real.mapa[k].v : 0) * 100) / 100;
        vistos[k] = true;
      });
      Object.keys(real.mapa).forEach(function (k) {
        const o = real.mapa[k];
        if (vistos[k] || Math.abs(o.v) < 0.005 || !mesesAba[o.ano * 100 + o.mes]) return; // só meses que têm metas lançadas
        linhas.push({ ano: o.ano, mes: o.mes, grupo: o.grupo, vendedor: o.vendedor, meta: 0, realizado: Math.round(o.v * 100) / 100 });
      });
    }
  } catch (eReal) { fonte = "planilha (erro no ERP: " + (eReal.message || eReal) + ")"; }
  return { ok: true, linhas: linhas, fonteRealizado: fonte };
}

// Valida usuario/senha contra a aba "usuarios". Devolve { ok, admin, nome }.
function autenticar(usuario, senha) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_USUARIOS);
  if (!sheet) return { ok: false, erro: 'Aba "' + SHEET_USUARIOS + '" não encontrada na planilha.' };

  const valores = sheet.getDataRange().getValues();
  if (valores.length < 2) return { ok: false, erro: "Nenhum usuário cadastrado na aba \"usuarios\"." };

  const cabecalho = valores[0].map(function (c) { return String(c).trim().toLowerCase(); });
  const idxUsuario = cabecalho.indexOf("usuario") !== -1 ? cabecalho.indexOf("usuario") : cabecalho.indexOf("usuário");
  const idxSenha = cabecalho.indexOf("senha");
  const idxAdmin = cabecalho.indexOf("admin");
  const idxNome = cabecalho.indexOf("nome");

  if (idxUsuario === -1 || idxSenha === -1) {
    return { ok: false, erro: 'A aba "usuarios" precisa ter as colunas "usuario" e "senha".' };
  }

  const usuarioNorm = String(usuario || "").trim().toLowerCase();
  if (!usuarioNorm) return { ok: false, erro: "Informe o usuário." };

  for (let i = 1; i < valores.length; i++) {
    const u = String(valores[i][idxUsuario] || "").trim().toLowerCase();
    if (u !== usuarioNorm) continue;

    const senhaCorreta = String(valores[i][idxSenha] || "");
    if (senhaCorreta !== String(senha || "")) {
      return { ok: false, erro: "Usuário ou senha inválidos." };
    }

    const admin = idxAdmin !== -1 && /^(sim|true|1|verdadeiro)$/i.test(String(valores[i][idxAdmin] || "").trim());
    const nome = idxNome !== -1 && valores[i][idxNome] ? String(valores[i][idxNome]).trim() : usuario;
    return { ok: true, admin: admin, nome: nome };
  }

  return { ok: false, erro: "Usuário ou senha inválidos." };
}

// Procura em TODAS as abas (menos faturamento/litros) por uma que tenha uma coluna
// "Código" + uma coluna de nome fantasia/apelido (e opcionalmente grupo/categoria e
// data de criação/cadastro). Retorna um mapa: { codigo: { nomeFantasia, grupo, dataCriacao } }.
// dataCriacao vem no formato "AAAA-MM-DD". Se não encontrar nenhuma aba assim, devolve {}.
function lerCadastroClientes(ss) {
  const sheets = ss.getSheets();
  const conhecidas = [SHEET_FATURAMENTO.toLowerCase(), SHEET_LITROS.toLowerCase(), SHEET_ANALITICO.toLowerCase()];
  const timezone = ss.getSpreadsheetTimeZone();

  for (let s = 0; s < sheets.length; s++) {
    const sheet = sheets[s];
    const nomeAba = sheet.getName().trim().toLowerCase();
    if (conhecidas.indexOf(nomeAba) !== -1) continue;
    if (nomeAba.indexOf("erp_") === 0) continue; // v3.8: abas do robô são grandes e não são cadastro

    // v3.8: olha só as 15 primeiras linhas para achar o cabeçalho; lê a aba inteira só se for o cadastro
    const ultLinha = sheet.getLastRow(), ultCol = sheet.getLastColumn();
    if (ultLinha < 1 || ultCol < 1) continue;
    const topo = sheet.getRange(1, 1, Math.min(ultLinha, 15), ultCol).getValues();
    let valores = topo;
    const limiteLinhas = topo.length;

    for (let i = 0; i < limiteLinhas; i++) {
      let idxCodigoExato = -1, idxCodigoSubstr = -1, idxFantasia = -1, idxGrupo = -1, idxDataCriacao = -1;
      valores[i].forEach(function (celula, c) {
        const texto = String(celula || "").trim().toLowerCase();
        if (idxCodigoExato === -1 && (texto === "código" || texto === "codigo")) idxCodigoExato = c;
        if (idxCodigoSubstr === -1 && /(código|codigo)/.test(texto)) idxCodigoSubstr = c;
        if (idxFantasia === -1 && /(fantasia|apelido)/.test(texto)) idxFantasia = c;
        if (idxGrupo === -1 && /(categoria|grupo|segmento)/.test(texto)) idxGrupo = c;
        if (idxDataCriacao === -1 && /(data.*(cria|cadastr|abertur|inclus)|criado em|cadastrado em)/.test(texto)) idxDataCriacao = c;
      });
      // prefere a coluna chamada EXATAMENTE "Código"/"Codigo"; só usa "contém a palavra código"
      // como plano B (evita pegar de vez uma coluna tipo "Código de Barras" ou "Cód. Referência"
      // que apareça antes da coluna certa de código do cliente)
      const idxCodigo = idxCodigoExato !== -1 ? idxCodigoExato : idxCodigoSubstr;

      // precisa pelo menos de Código + (Fantasia ou Grupo) pra essa aba valer como cadastro
      if (idxCodigo !== -1 && (idxFantasia !== -1 || idxGrupo !== -1)) {
        if (valores === topo) valores = sheet.getDataRange().getValues();
        const mapa = {};
        for (let r = i + 1; r < valores.length; r++) {
          const codigo = String(valores[r][idxCodigo] || "").trim();
          if (!codigo) continue;
          const nomeFantasia = idxFantasia !== -1 ? String(valores[r][idxFantasia] || "").trim() : "";
          const grupo = idxGrupo !== -1 ? String(valores[r][idxGrupo] || "").trim() : "";
          const dataCriacao = idxDataCriacao !== -1 ? paraDataISO(valores[r][idxDataCriacao], timezone) : "";
          mapa[codigo] = { nomeFantasia: nomeFantasia, grupo: grupo, dataCriacao: dataCriacao };
        }
        return mapa;
      }
    }
  }

  return {};
}

// Converte uma célula (data real ou texto DD/MM/AAAA) pra "AAAA-MM-DD". Devolve "" se não der pra ler.
function paraDataISO(bruto, timezone) {
  if (Object.prototype.toString.call(bruto) === "[object Date]" && !isNaN(bruto)) {
    return Utilities.formatDate(bruto, timezone, "yyyy-MM-dd");
  }
  const texto = String(bruto || "").trim();
  const m = texto.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    const dia = m[1].padStart(2, "0");
    const mes = m[2].padStart(2, "0");
    return m[3] + "-" + mes + "-" + dia;
  }
  return "";
}

// Lê o relatório "mês a mês por clientes" (formato largo) de uma aba
function lerRelatorio(ss, nomeAba) {
  const sheet = ss.getSheetByName(nomeAba);
  if (!sheet) throw new Error('Aba "' + nomeAba + '" não encontrada na planilha.');

  const valores = sheet.getDataRange().getValues();

  // acha a linha de cabeçalho procurando "código" na coluna A e "cliente" na coluna B
  let linhaCabecalho = -1;
  for (let i = 0; i < valores.length; i++) {
    const a = String(valores[i][0] || "").trim().toLowerCase();
    const b = String(valores[i][1] || "").trim().toLowerCase();
    if (a.indexOf("código") !== -1 && b.indexOf("cliente") !== -1) {
      linhaCabecalho = i;
      break;
    }
  }
  if (linhaCabecalho === -1) {
    throw new Error('Não encontrei a linha de cabeçalho (colunas "Código" e "Cliente...") na aba "' + nomeAba + '".');
  }

  const cabecalho = valores[linhaCabecalho];

  // colunas de mês: a partir da 3ª coluna (índice 2).
  // aceita tanto data real (célula formatada como MM/AAAA) quanto texto "01/2023" ou "01-2023"
  const colunasMes = [];
  for (let c = 2; c < cabecalho.length; c++) {
    const bruto = cabecalho[c];
    let mes = null, ano = null;

    if (Object.prototype.toString.call(bruto) === "[object Date]" && !isNaN(bruto)) {
      mes = bruto.getMonth() + 1;
      ano = bruto.getFullYear();
    } else {
      const texto = String(bruto || "").trim();
      const m = texto.match(/^(\d{1,2})[\/\-](\d{4})$/) || texto.match(/^(\d{4})[\/\-](\d{1,2})$/);
      if (m) {
        // detecta se veio "MM/AAAA" ou "AAAA/MM" pelo tamanho do primeiro grupo
        if (m[1].length === 4) { ano = parseInt(m[1], 10); mes = parseInt(m[2], 10); }
        else { mes = parseInt(m[1], 10); ano = parseInt(m[2], 10); }
      }
    }

    if (mes && ano && mes >= 1 && mes <= 12) {
      colunasMes.push({ col: c, mes: mes, ano: ano });
    }
  }
  if (colunasMes.length === 0) {
    throw new Error('Nenhuma coluna de mês reconhecida no cabeçalho da aba "' + nomeAba + '". Verifique se as colunas de meses usam datas ou texto no formato MM/AAAA.');
  }

  // converte um valor de célula (número, texto com R$/vírgula, data, vazio) num número
  function paraNumero(bruto) {
    if (typeof bruto === "number") return bruto;
    if (bruto === "" || bruto === null || bruto === undefined) return 0;
    let texto = String(bruto).trim();
    if (texto === "" || texto === "-") return 0;
    texto = texto.replace(/[R$\s]/g, "");
    // remove separador de milhar (ponto) e troca vírgula decimal por ponto
    if (texto.indexOf(",") !== -1) {
      texto = texto.replace(/\./g, "").replace(",", ".");
    }
    const n = parseFloat(texto);
    return isNaN(n) ? 0 : n;
  }

  // linhas de dados: da linha seguinte ao cabeçalho até o fim (ignora linhas sem código)
  const linhas = [];
  for (let i = linhaCabecalho + 1; i < valores.length; i++) {
    const codigo = String(valores[i][0] || "").trim();
    const razaoSocial = String(valores[i][1] || "").trim();
    if (!codigo || !razaoSocial) continue;
    colunasMes.forEach(function (cm) {
      const valor = paraNumero(valores[i][cm.col]);
      linhas.push({ codigo: codigo, razaoSocial: razaoSocial, ano: cm.ano, mes: cm.mes, valor: valor });
    });
  }

  return linhas;
}

// Junta faturamento + litros num único registro por código/ano/mes, aplicando nome
// fantasia e grupo do cadastro (buscados pelo Código, não pelo nome)
function combinar(faturamentoRows, litrosRows, cadastro) {
  cadastro = cadastro || {};

  function chaveDe(r) {
    return r.codigo + "__" + r.ano + "-" + String(r.mes).padStart(2, "0");
  }

  function infoCadastro(codigo, razaoSocialFallback) {
    const info = cadastro[codigo];
    const nomeFantasia = (info && info.nomeFantasia) ? info.nomeFantasia : razaoSocialFallback;
    const grupo = info ? info.grupo : "";
    const dataCriacao = info ? info.dataCriacao : "";
    return { nomeFantasia: nomeFantasia, grupo: grupo || "", dataCriacao: dataCriacao || "" };
  }

  const mapa = {};

  faturamentoRows.forEach(function (r) {
    const chave = chaveDe(r);
    if (!mapa[chave]) {
      const info = infoCadastro(r.codigo, r.razaoSocial);
      mapa[chave] = {
        codigo: r.codigo, razaoSocial: r.razaoSocial, nomeFantasia: info.nomeFantasia, grupo: info.grupo,
        dataCriacao: info.dataCriacao, ano: r.ano, mes: r.mes, faturamento: 0, litros: 0,
      };
    }
    mapa[chave].faturamento = r.valor;
  });

  litrosRows.forEach(function (r) {
    const chave = chaveDe(r);
    if (!mapa[chave]) {
      const info = infoCadastro(r.codigo, r.razaoSocial);
      mapa[chave] = {
        codigo: r.codigo, razaoSocial: r.razaoSocial, nomeFantasia: info.nomeFantasia, grupo: info.grupo,
        dataCriacao: info.dataCriacao, ano: r.ano, mes: r.mes, faturamento: 0, litros: 0,
      };
    }
    mapa[chave].litros = r.valor;
  });

  const lista = Object.keys(mapa).map(function (k) {
    return mapa[k];
  });

  lista.sort(function (a, b) {
    if (a.nomeFantasia !== b.nomeFantasia) return a.nomeFantasia.localeCompare(b.nomeFantasia);
    if (a.ano !== b.ano) return a.ano - b.ano;
    return a.mes - b.mes;
  });

  return lista;
}

// ======================= v4.3 =======================
// Custos (lidos do "HBier — Centro de Custos"), importação de metas, snapshot mensal e resumo semanal por e-mail.
const SS_CENTRO_CUSTOS = "1wMvVz5St7mdTU4GVh5WdCHOo6TtPvnxsEAeQEw-7uyk"; // planilha "HBier — Centro de Custos"
const SHEET_SNAPSHOT = "snapshot_mensal";
const EMAIL_RESUMO = ""; // vazio = e-mail da conta dona do script

function exigirDono_(usuario, senha) {
  const aut = autenticar(usuario, senha);
  if (!aut.ok) return aut;
  if (USUARIOS_METAS.indexOf(String(usuario || "").trim().toLowerCase()) === -1) return { ok: false, erro: "Sem permissão." };
  return { ok: true };
}

// Custo do produto por litro (aba "Margem por SKU" do Centro de Custos) + impostos e custos variáveis das Premissas.
function lerCustosRestrito(usuario, senha) {
  const aut = exigirDono_(usuario, senha); if (!aut.ok) return aut;
  const c = SpreadsheetApp.openById(SS_CENTRO_CUSTOS);
  const sh = c.getSheetByName("Margem por SKU");
  if (!sh) return { ok: false, erro: 'Aba "Margem por SKU" não encontrada no Centro de Custos.' };
  const v = sh.getDataRange().getValues();
  let h = -1;
  for (let i = 0; i < v.length; i++) { if (String(v[i][0]).trim().toLowerCase() === "código" || String(v[i][0]).trim().toLowerCase() === "codigo") { h = i; break; } }
  if (h < 0) return { ok: false, erro: "Cabeçalho da aba Margem por SKU não encontrado." };
  const I = {}; v[h].forEach(function (t, k) { I[String(t).trim().toLowerCase()] = k; });
  const iProd = I["produto"], iCusto = I["custo do produto por litro (r$)"], iPreco = I["preço por litro (r$)"], iLit = I["litros vendidos"], iGrupo = I["grupo"];
  if (iProd === undefined || iCusto === undefined) return { ok: false, erro: "Colunas Produto / Custo do produto por litro não encontradas." };
  const produtos = [];
  for (let i = h + 1; i < v.length; i++) {
    const r = v[i]; const nome = String(r[iProd] || "").trim(); if (!nome) continue;
    const custo = numeroBR(r[iCusto]); if (custo === null) continue;
    produtos.push({ codigo: String(r[0] || "").trim(), produto: nome, grupo: iGrupo === undefined ? "" : String(r[iGrupo] || ""), custoLitro: custo, precoLitro: iPreco === undefined ? null : numeroBR(r[iPreco]), litros: iLit === undefined ? null : numeroBR(r[iLit]) });
  }
  let imposto = 17.5, variavel = 4;
  try {
    const p = c.getSheetByName("Premissas").getDataRange().getValues();
    p.forEach(function (r) {
      const t = String(r[0] || "").trim().toLowerCase();
      if (t === "impostos usados nos cálculos") { const n = numeroBR(r[1]); if (n !== null) imposto = n; }
      if (t === "custos variáveis comerciais usados nos cálculos") { const n = numeroBR(r[1]); if (n !== null) variavel = n; }
    });
  } catch (eP) {}
  return { ok: true, produtos: produtos, impostoPct: imposto, variavelPct: variavel };
}

function normNomeMeta_(s) { return String(s || "").trim().toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }

// Importa metas de um mês: itens = [{ grupo, vendedor, meta }]. Atualiza a meta se já existir a linha; senão cria (realizado 0).
function importarMetasRestrito(corpo) {
  const aut = exigirDono_(corpo.usuario, corpo.senha); if (!aut.ok) return aut;
  const ano = Number(corpo.ano), mes = Number(corpo.mes), itens = corpo.itens || [];
  if (!ano || !mes || mes < 1 || mes > 12 || !itens.length) return { ok: false, erro: "Informe ano, mês e ao menos uma linha." };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_METAS) || ss.insertSheet(SHEET_METAS);
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, 6).setValues([["ano", "mes", "grupo", "vendedor", "meta", "realizado"]]);
  const v = sh.getDataRange().getValues();
  const idx = {};
  for (let i = 1; i < v.length; i++) idx[Number(v[i][0]) + "|" + Number(v[i][1]) + "|" + normNomeMeta_(v[i][2]) + "|" + normNomeMeta_(v[i][3])] = i + 1;
  let atualizadas = 0; const novas = [];
  itens.forEach(function (it) {
    const g = normNomeMeta_(it.grupo), vd = normNomeMeta_(it.vendedor), m = Number(it.meta);
    if (!g || !vd || isNaN(m)) return;
    const k = ano + "|" + mes + "|" + g + "|" + vd;
    if (idx[k]) { sh.getRange(idx[k], 5).setValue(m); atualizadas++; } else { novas.push([ano, mes, g, vd, m, 0]); idx[k] = -1; }
  });
  if (novas.length) sh.getRange(sh.getLastRow() + 1, 1, novas.length, 6).setValues(novas);
  return { ok: true, atualizadas: atualizadas, criadas: novas.length };
}

// Foto dos meses FECHADOS (valor, litros, pedidos e clientes por grupo) — não muda se o ERP for revisado depois.
// Roda sozinho no dia 2 de cada mês (gatilho criado por instalarGatilhos) e só grava meses que ainda não estão na aba.
function snapshotMensal() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const d = lerDiarioERP_(ss);
  if (!d.ok || !d.linhas.length) return;
  const tz = ss.getSpreadsheetTimeZone();
  const mesAtual = Utilities.formatDate(new Date(), tz, "yyyy-MM");
  const primeiro = d.linhas[0][0];
  const mesPrimeiro = primeiro.substring(0, 7);
  const primeiroIncompleto = Number(primeiro.substring(8, 10)) > 5;
  let sh = ss.getSheetByName(SHEET_SNAPSHOT);
  if (!sh) { sh = ss.insertSheet(SHEET_SNAPSHOT); sh.getRange(1, 1, 1, 8).setValues([["ano", "mes", "grupo", "valor", "litros", "pedidos", "clientes", "gravado_em"]]); }
  const ja = {};
  const v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) ja[Number(v[i][0]) + "-" + ("0" + Number(v[i][1])).slice(-2)] = true;
  const agg = {};
  d.linhas.forEach(function (l) {
    const mk = l[0].substring(0, 7);
    if (mk >= mesAtual || ja[mk] || (primeiroIncompleto && mk === mesPrimeiro)) return;
    const grupo = String(d.clientes[l[1]][2] || "SEM GRUPO").trim() || "SEM GRUPO";
    const k = mk + "|" + grupo;
    const a = agg[k] || (agg[k] = { mk: mk, grupo: grupo, valor: 0, litros: 0, pedidos: 0, cli: {} });
    a.valor += l[6]; a.litros += l[5]; a.pedidos += l[7] || 0; a.cli[l[1]] = true;
  });
  const agora = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd HH:mm");
  const linhas = Object.keys(agg).sort().map(function (k) {
    const a = agg[k];
    return [Number(a.mk.substring(0, 4)), Number(a.mk.substring(5, 7)), a.grupo, Math.round(a.valor * 100) / 100, Math.round(a.litros * 100) / 100, a.pedidos, Object.keys(a.cli).length, agora];
  });
  if (linhas.length) sh.getRange(sh.getLastRow() + 1, 1, linhas.length, 8).setValues(linhas);
}

// E-mail de segunda-feira: semana que passou, mês até agora vs meta, maiores clientes e clientes críticos.
function resumoSemanal() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const d = lerDiarioERP(ss);
  if (!d.ok || !d.linhas.length) return;
  const tz = ss.getSpreadsheetTimeZone();
  const U = function (iso) { const p = iso.split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); };
  const add = function (iso, n) { return Utilities.formatDate(new Date(U(iso) + n * 864e5), "UTC", "yyyy-MM-dd"); };
  const ate = d.ate;
  const dow = (new Date(U(ate)).getUTCDay() + 6) % 7;
  const segAtual = add(ate, -dow);
  const ini = add(segAtual, -7), fim = add(segAtual, -1);
  const soma = function (a, b) { let t = 0; d.linhas.forEach(function (l) { if (l[0] >= a && l[0] <= b) t += l[6]; }); return t; };
  const sem = soma(ini, fim), semAnt = soma(add(ini, -7), add(fim, -7)), semAno = soma(add(ini, -364), add(fim, -364));
  const brl = function (x) { return "R$ " + Math.round(x).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "."); };
  const pct = function (a, b) { return b > 0 ? (a / b - 1 >= 0 ? "+" : "") + ((a / b - 1) * 100).toFixed(1).replace(".", ",") + "%" : "—"; };
  // mês até agora
  const mk = ate.substring(0, 7), dia = Number(ate.substring(8, 10));
  const ano = Number(mk.substring(0, 4)), mes = Number(mk.substring(5, 7));
  const diasMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const mkAnt = (ano - 1) + "-" + ("0" + mes).slice(-2);
  let mtd = 0, antAte = 0, antTot = 0;
  d.linhas.forEach(function (l) {
    const m = l[0].substring(0, 7);
    if (m === mk) mtd += l[6];
    else if (m === mkAnt) { antTot += l[6]; if (Number(l[0].substring(8, 10)) <= dia) antAte += l[6]; }
  });
  const frac = antTot > 0 && antAte / antTot >= 0.1 ? antAte / antTot : dia / diasMes;
  const proj = mtd / frac;
  let meta = 0;
  const shM = ss.getSheetByName(SHEET_METAS);
  if (shM) shM.getDataRange().getValues().slice(1).forEach(function (r) { if (Number(r[0]) === ano && Number(r[1]) === mes) meta += numeroBR(r[4]) || 0; });
  // top clientes da semana
  const porCli = {};
  d.linhas.forEach(function (l) { if (l[0] >= ini && l[0] <= fim) porCli[l[1]] = (porCli[l[1]] || 0) + l[6]; });
  const top = Object.keys(porCli).sort(function (a, b) { return porCli[b] - porCli[a]; }).slice(0, 5);
  // clientes críticos (>2,5x o intervalo normal, até 180 dias)
  const datas = {}, v12 = {}; const lim12 = (ano - 1) + ate.substring(4);
  d.linhas.forEach(function (l) { (datas[l[1]] || (datas[l[1]] = {}))[l[0]] = true; if (l[0] > lim12) v12[l[1]] = (v12[l[1]] || 0) + l[6]; });
  const crit = [];
  Object.keys(datas).forEach(function (ci) {
    const ds = Object.keys(datas[ci]).sort(); if (ds.length < 3 || !(v12[ci] > 0)) return;
    const gaps = []; for (let i = 1; i < ds.length; i++) gaps.push((U(ds[i]) - U(ds[i - 1])) / 864e5);
    const rec = gaps.slice(-8).sort(function (a, b) { return a - b; });
    const mid = rec.length >> 1, med = Math.max(1, rec.length % 2 ? rec[mid] : (rec[mid - 1] + rec[mid]) / 2);
    const desde = (U(ate) - U(ds[ds.length - 1])) / 864e5;
    if (desde <= 180 && desde / med >= 2.5) crit.push({ nome: d.clientes[ci][1], desde: Math.round(desde), med: Math.round(med), v12: v12[ci] });
  });
  crit.sort(function (a, b) { return b.v12 - a.v12; });
  const br = function (iso) { return iso.substring(8, 10) + "/" + iso.substring(5, 7); };
  let html = '<div style="font-family:Arial,sans-serif;max-width:640px;color:#222">';
  html += "<h2 style='margin:0 0 4px'>HBier — resumo da semana</h2><div style='color:#777;margin-bottom:14px'>Semana de " + br(ini) + " a " + br(fim) + " · dados do ERP até " + br(ate) + "</div>";
  html += "<p><b>Faturamento da semana:</b> " + brl(sem) + "<br>vs semana anterior: " + pct(sem, semAnt) + " · vs mesma semana do ano passado: " + pct(sem, semAno) + "</p>";
  html += "<p><b>Mês em andamento:</b> " + brl(mtd) + " até o dia " + dia + " · projeção de fechamento " + brl(proj) + (meta > 0 ? " (" + Math.round(proj / meta * 100) + "% da meta de " + brl(meta) + ")" : "") + "</p>";
  html += "<p><b>Maiores clientes da semana</b></p><ol>" + top.map(function (ci) { return "<li>" + d.clientes[ci][1] + " — " + brl(porCli[ci]) + "</li>"; }).join("") + "</ol>";
  html += "<p><b>Clientes críticos</b> (" + crit.length + " no total; 5 maiores):</p>" + (crit.length ? "<ul>" + crit.slice(0, 5).map(function (c) { return "<li>" + c.nome + " — " + c.desde + " dias sem comprar (normal: a cada " + c.med + " dias) · " + brl(c.v12) + " em 12 meses</li>"; }).join("") + "</ul>" : "<p>Nenhum.</p>");
  html += "<p style='color:#999;font-size:12px'>Detalhes no app HBier BI, aba Inteligência.</p></div>";
  const para = EMAIL_RESUMO || Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({ to: para, subject: "HBier — resumo da semana " + br(ini) + " a " + br(fim), htmlBody: html });
}

// Rode UMA vez no editor (Executar > instalarGatilhos) e autorize: cria o e-mail de segunda 7h e o snapshot do dia 2.
function instalarGatilhos() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    const f = t.getHandlerFunction();
    if (f === "resumoSemanal" || f === "snapshotMensal") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("resumoSemanal").timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).create();
  ScriptApp.newTrigger("snapshotMensal").timeBased().onMonthDay(2).atHour(6).create();
  snapshotMensal();
}

// ======================= v4.4: registro de acessos =======================
const SHEET_ACESSOS = "acessos";
function registrarAcesso_(usuario, nome) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_ACESSOS);
  if (!sh) { sh = ss.insertSheet(SHEET_ACESSOS); sh.getRange(1, 1, 1, 3).setValues([["data_hora", "usuario", "nome"]]); sh.getRange("A:A").setNumberFormat("@"); }
  const agora = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), "yyyy-MM-dd HH:mm:ss");
  sh.appendRow([agora, String(usuario || "").trim().toLowerCase(), String(nome || "")]);
}
function lerAcessosRestrito(usuario, senha) {
  const aut = exigirDono_(usuario, senha); if (!aut.ok) return aut;
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ACESSOS);
  if (!sh || sh.getLastRow() < 2) return { ok: true, linhas: [] };
  const n = sh.getLastRow() - 1, ini = Math.max(2, sh.getLastRow() - 4999);
  const v = sh.getRange(ini, 1, sh.getLastRow() - ini + 1, 3).getValues();
  return { ok: true, linhas: v.map(function (r) { return [String(r[0]), String(r[1]), String(r[2])]; }) };
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
