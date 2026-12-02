// Dados diários do ERP (doGet?diario=1), compartilhados entre abas: cache em memória + localStorage (abre na hora, atualiza em segundo plano)
let CACHE = null;
let CRED = null; // { usuario, senha } do login atual (só em memória)
export function definirCredenciais(usuario, senha) {
  CRED = usuario ? { usuario, senha } : null;
  if (!["henrique", "augusto"].includes(usuario)) { CACHE = null; try { localStorage.removeItem(CHAVE); } catch (e) { /* ok */ } } // dados diários só do dono
}
export function limparDiario() { CACHE = null; PROMESSA = null; CRED = null; try { localStorage.removeItem(CHAVE); } catch (e) { /* ok */ } }
export function recarregarDiario() { CACHE = null; PROMESSA = null; try { localStorage.removeItem(CHAVE); } catch (e) { /* ok */ } } // mantém o login
let PROMESSA = null;
const CHAVE = "hbier-diario-v1";
export function diarioEmCache() {
  if (CACHE) return CACHE;
  try { const t = localStorage.getItem(CHAVE); if (t) { const j = JSON.parse(t); if (j && Array.isArray(j.linhas)) { CACHE = j; return j; } } } catch (e) { /* sem cache local */ }
  return null;
}
export function carregarDiario(gasUrl) {
  if (PROMESSA) return PROMESSA;
  if (!CRED) return Promise.reject(new Error("Faça login para ver os dados diários."));
  PROMESSA = fetch(gasUrl, { method: "POST", body: JSON.stringify({ action: "diario", usuario: CRED.usuario, senha: CRED.senha }) }).then(r => r.json()).then(j => {
    if (!j || !j.ok) throw new Error((j && j.erro) || "Não foi possível carregar os dados diários.");
    if (!Array.isArray(j.clientes) || !Array.isArray(j.linhas)) throw new Error("O Apps Script ainda está na versão antiga. Cole o Code.gs v4.4 e publique uma NOVA VERSÃO da implantação.");
    j._carregadoEm = Date.now();
    CACHE = j;
    try { localStorage.setItem(CHAVE, JSON.stringify(j)); } catch (e) { /* cota cheia */ }
    return j;
  }).finally(() => { setTimeout(() => { PROMESSA = null; }, 60000); });
  return PROMESSA;
}
// vendedor dominante (maior faturamento) de cada cliente: { codigo: nome }
export function vendedorPorCliente(j) {
  const soma = {};
  for (const l of j.linhas) { const k = l[1] * 1000 + l[3]; soma[k] = (soma[k] || 0) + l[6]; }
  const melhor = {};
  for (const k of Object.keys(soma)) {
    const ci = Math.floor(k / 1000), vi = k % 1000;
    if (!melhor[ci] || soma[k] > melhor[ci][1]) melhor[ci] = [vi, soma[k]];
  }
  const out = {};
  for (const ci of Object.keys(melhor)) out[String(j.clientes[ci][0])] = j.vendedores[melhor[ci][0]];
  return out;
}

// cidade/UF de cada cliente (código -> [cidade, uf]) — qualquer login válido; só localização, sem valores
let CIDADES = null, PROM_CID = null;
export function cidadesEmCache() {
  if (CIDADES) return CIDADES;
  try { const t = localStorage.getItem("hbier-cidades-v2"); if (t) { CIDADES = JSON.parse(t); return CIDADES; } } catch (e) { /* sem cache */ }
  return null;
}
export function carregarCidades(gasUrl) {
  if (PROM_CID) return PROM_CID;
  if (!CRED) return Promise.reject(new Error("Faça login."));
  PROM_CID = fetch(gasUrl, { method: "POST", body: JSON.stringify({ action: "cidades", usuario: CRED.usuario, senha: CRED.senha }) }).then(r => r.json()).then(j => {
    if (!j || !j.ok) throw new Error((j && j.erro) || "Não foi possível carregar as cidades dos clientes.");
    CIDADES = j.cidades || {};
    try { localStorage.setItem("hbier-cidades-v2", JSON.stringify(CIDADES)); } catch (e) { /* cota */ }
    return CIDADES;
  }).finally(() => { setTimeout(() => { PROM_CID = null; }, 60000); });
  return PROM_CID;
}

// v11.12: modelos de projeção salvos com nome (planilha, só o dono) + cópia local
const CHAVE_MOD = "hbier-modelos-proj-v1";
export function modelosLocais() { try { const t = localStorage.getItem(CHAVE_MOD); return t ? JSON.parse(t) : []; } catch (e) { return []; } }
function gravaLocal(lista) { try { localStorage.setItem(CHAVE_MOD, JSON.stringify(lista)); } catch (e) { /* ok */ } }
export function carregarModelos(gasUrl) {
  if (!CRED) return Promise.reject(new Error("Faça login."));
  return fetch(gasUrl, { method: "POST", body: JSON.stringify({ action: "modelosProjecao", usuario: CRED.usuario, senha: CRED.senha }) }).then(r => r.json()).then(j => {
    if (!j || !j.ok) throw new Error((j && j.erro) || "Não foi possível ler os modelos salvos (publique o Code.gs v4.7).");
    const lista = j.modelos ? JSON.parse(j.modelos) : [];
    gravaLocal(lista); return lista;
  });
}
export function gravarModelos(gasUrl, lista) {
  gravaLocal(lista);
  if (!CRED) return Promise.reject(new Error("Faça login."));
  return fetch(gasUrl, { method: "POST", body: JSON.stringify({ action: "salvarModelosProjecao", usuario: CRED.usuario, senha: CRED.senha, modelos: JSON.stringify(lista) }) }).then(r => r.json()).then(j => {
    if (!j || !j.ok) throw new Error((j && j.erro) || "Não foi possível salvar na planilha (publique o Code.gs v4.7). Ficou salvo só neste aparelho.");
    return true;
  });
}
