import { SUPABASE_URL, SUPABASE_KEY as ANON } from "../supabaseConfig";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useIdioma, SeletorIdioma, localeAtual, traduzirSalvo, localeSalvo } from "../i18n";
import { ehContaDemo, limiteTitularesValido, camisaNormalizada, dataParede, montarDataHoraUTC, cabecalhoImportacaoValido, celulaPlanilhaSegura, erroArquivoPlanilha, planoPaginacao, caminhoPagina, criarErroBanco, ehErroRede, chaveErroAuth, linkWhatsApp, chaveErroContato } from "../regras";
import { useModalAcessivel } from "../modalAcessivel";
import { abrirAbaContato, navegarAbaContato, fecharAbaContato } from "../contato";

export const localeNerd = localeSalvo; // idioma DESTA aba (não vaza entre abas)
export const APP_VERSION = process.env.REACT_APP_VERSION || "1.113.0";
if (typeof window !== "undefined") window.__NDC_VERSAO = APP_VERSION; // usado pelo monitor de erros (index.js)
export const UFS_BR = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

// Paleta de cores do sistema — declarada no topo para evitar "Cannot access 'C' before initialization"
// Conta pública de demonstração — divulgada no login, no /conheca e no app público.
export const DEMO_EMAIL = "vemtestar@nerddocampo.com.br";
export const DEMO_SENHA = "teste2026";

export const C = {
  bg:      "#0B3D2E", surface: "#103D2A", surf2: "#14422E",
  border:  "#1F5C3E", gold: "#E8A020",    cream: "#F0E8D0",
  // v1.69 contraste AA (≥4,5:1) também sobre surf2, o fundo mais claro:
  // dim 5,2:1 · win 4,9:1 · loss 4,9:1 · gold 5,5:1 (bg/surface).
  dim:     "#A8C3B2",
  // win/loss são cores de TEXTO. winBg/lossBg são fundos de botão com
  // texto branco (5,1:1 e 5,6:1) — não usar como cor de texto.
  win:     "#81C784", winBg: "#2E7D32",
  loss:    "#FF9E94", lossBg: "#C62828",
  draw:    "#E8A020",
};

// Níveis de força do jogador (para o sorteio de times da turma fechada)
export const NIVEIS_FORCA = { 1:{nome:"Iniciante", estrelas:"⭐"}, 2:{nome:"Mediano", estrelas:"⭐⭐"}, 3:{nome:"Bom", estrelas:"⭐⭐⭐"}, 4:{nome:"Craque", estrelas:"⭐⭐⭐⭐"} };

// Carrega a logo do sistema uma única vez (cache em memória) para uso nos cards.
let _logoCache = undefined; // undefined = não tentou; null = falhou/sem logo; Image = ok
let _logoPromise = null;
let _cardSemFoto = false; // retry de card sem foto externa (se ela contaminar o canvas)
// Getters p/ outros módulos (jogos/encontros): as variáveis são privadas deste
// módulo; acessar _logoCache/_cardSemFoto de fora lança ReferenceError e o
// compartilhar imagem caía em "Não consegui gerar a imagem" (regressão v1.58).
export function logoCacheAtual(){ return _logoCache; }
export function cardSemFotoAtual(){ return _cardSemFoto; }
export function carregarLogo() {
  if (_logoCache !== undefined) return Promise.resolve(_logoCache);
  if (_logoPromise) return _logoPromise;
  _logoPromise = (async () => {
    // Via fetch+blob: a imagem vira blob: da mesma origem e NUNCA contamina
    // (taint) o canvas — mesmo se /logo.webp redirecionar p/ outro domínio.
    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
      const res = await fetch("/logo.webp", ctrl ? { signal: ctrl.signal } : undefined);
      if (timer) clearTimeout(timer);
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0 && String(blob.type || "").startsWith("image/")) {
          const img = await new Promise(resolve => {
            const i = new Image();
            const u = window.URL.createObjectURL(blob);
            i.onload = () => resolve(i);
            i.onerror = () => { window.URL.revokeObjectURL(u); resolve(null); };
            i.src = u;
          });
          if (img) { _logoCache = img; return img; }
        }
      }
    } catch (e) { /* cai para o fallback abaixo */ }
    const img = await new Promise(resolve => {
      const i = new Image();
      i.crossOrigin = "anonymous"; // sem CORS válido, onerror -> sem logo (não contamina)
      const timer = setTimeout(() => resolve(null), 4000);
      i.onload = () => { clearTimeout(timer); resolve(i); };
      i.onerror = () => { clearTimeout(timer); resolve(null); };
      i.src = "/logo.webp";
    });
    _logoCache = img;
    return img;
  })();
  return _logoPromise;
}

// Desenha a logo redonda com borda dourada e sombra no centro (cx,cy), raio r.
// Se a logo não carregou, faz fallback: círculo + emoji (o visual antigo).
export function desenharLogoCard(ctx, logo, cx, cy, r, emojiFallback) {
  const GOLD = "#E8A020", SURF = "#14422E", CREAM = "#F0E8D0";
  ctx.save();
  // sombra
  ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  ctx.fillStyle = SURF; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.fill();
  ctx.restore();
  if (logo) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI*2); ctx.clip();
    ctx.drawImage(logo, cx - (r-4), cy - (r-4), (r-4)*2, (r-4)*2);
    ctx.restore();
  } else {
    ctx.font = (r*0.9) + "px Arial"; ctx.textAlign = "center"; ctx.fillStyle = CREAM;
    ctx.fillText(emojiFallback || "⚽", cx, cy + r*0.32);
  }
  // borda dourada
  ctx.strokeStyle = GOLD; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.stroke();
  ctx.textAlign = "left";
}


// Calcula o esquema tático (ex: "4-4-2") a partir das participações de uma partida.
// Usa a posição cadastrada NA PARTIDA. Considera só titulares (titular = 'S') com posição.
// Resolve o grupo (posição-pai; se plana, a própria); descarta o grupo de menor ordem
// (goleiro); ordena pela ordem do grupo. mapaPos: { id_posicao: {ordem, id_posicao_pai} }
// vindo das posições do tipo do time (para resolver a ordem do pai sem self-join).
export function calcularEsquema(participacoes, mapaPos) {
  const titulares = (participacoes || []).filter(p => p.titular === "S" && p.posicao);
  if (titulares.length === 0) return null;
  const mp = mapaPos || {};
  const grupos = {}; // idGrupo -> { ordem, count }
  titulares.forEach(p => {
    const pos = p.posicao;
    const temPai = !!pos.id_posicao_pai;
    const idGrupo = temPai ? pos.id_posicao_pai : pos.id_posicao;
    // ordem do grupo: se tem pai, a ordem do pai (via mapa); senão, a ordem da própria
    let ordem;
    if (temPai) {
      ordem = (mp[pos.id_posicao_pai]?.ordem != null) ? mp[pos.id_posicao_pai].ordem
            : (pos.pai?.ordem != null ? pos.pai.ordem : 999);
    } else {
      ordem = (pos.ordem != null) ? pos.ordem : 999;
    }
    if (!grupos[idGrupo]) grupos[idGrupo] = { ordem, count: 0 };
    grupos[idGrupo].count++;
  });
  const ordenados = Object.values(grupos).sort((a, b) => a.ordem - b.ordem);
  const semGoleiro = ordenados.slice(1); // descarta o 1º grupo (menor ordem = goleiro)
  if (semGoleiro.length === 0) return null;
  return semGoleiro.map(g => g.count).join("-");
}
// Distância em km entre dois pontos (lat/long) — fórmula de Haversine
export function distanciaKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some(v => v == null || isNaN(Number(v)))) return null;
  const R = 6371; // raio da Terra em km
  const rad = (g) => (Number(g) * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon/2)**2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

// ── Supabase ──────────────────────────────────────────────────
export { SUPABASE_URL, ANON };

let SESSION_TOKEN = sessionStorage.getItem("ndc_token") || null;
let REFRESH_TOKEN = sessionStorage.getItem("ndc_refresh") || null;

// Extrai o e-mail do usuário logado a partir do token JWT (payload base64).
// Usado para registrar quem lançou cada movimento de caixa.
export function emailUsuarioLogado() {
  try {
    if (!SESSION_TOKEN) return null;
    const payload = SESSION_TOKEN.split(".")[1];
    if (!payload) return null;
    const json = JSON.parse(decodeURIComponent(escape(atob(payload.replace(/-/g, "+").replace(/_/g, "/")))));
    return json.email || null;
  } catch { return null; }
}

// v1.80: demo pública somente leitura (decisão do dono). A trava de
// verdade é no banco (pode_modulo); aqui a tentativa de salvar vira
// convite de cadastro em vez de erro seco de permissão.
export function idUsuarioLogado() {
  try {
    if (!SESSION_TOKEN) return null;
    const payload = SESSION_TOKEN.split(".")[1];
    if (!payload) return null;
    const json = JSON.parse(decodeURIComponent(escape(atob(payload.replace(/-/g, "+").replace(/_/g, "/")))));
    return json.sub || null;
  } catch { return null; }
}
export function ehDemoLogado(){ return ehContaDemo(emailUsuarioLogado()); }
// RPCs de LEITURA via POST que a demo pode chamar. v1.81.3: as RPCs sem
// token da vitrine (v1.81.1) ficaram fora da lista e a trava bloqueava a
// própria apuração/resumo no front — ficha com erro persistente e Craque
// zerado mascarado. Toda RPC nova de leitura entra aqui.
export const RPC_LEITURA_DEMO = ["rpc/aniversariantes_time","rpc/listar_usuarios_time","rpc/totais_mensalidade_sistema","rpc/craque_apurar_ref","rpc/link_confirmacao_resumo","rpc/links_confirmacao_eventos","rpc/time_admin","rpc/temporadas_admin"];
export function escritaBloqueadaDemo(path, metodo){
  if (!ehDemoLogado()) return false;
  const m = String(metodo || "GET").toUpperCase();
  if (m === "GET") return false;
  return !RPC_LEITURA_DEMO.includes(String(path || "").split("?")[0]);
}

// Token de link: só fonte criptográfica (nunca Math.random).
export function gerarTokenSeguro() {
  const c = typeof crypto !== "undefined" ? crypto : null;
  if (c?.randomUUID) return c.randomUUID().replace(/-/g, "");
  const b = new Uint8Array(16); c.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, "0")).join("");
}

// fetch com teto de espera: rede pendurada não trava a tela para sempre.
export async function fetchComTimeout(url, opts = {}, ms = 30000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  finally { clearTimeout(timer); }
}

// v1.106: teto cobrindo a leitura do corpo (ver regras.js). O sb()
// abaixo le o corpo com o timer armado.
export async function fetchComTimeoutECorpo(url, opts = {}, ler, ms = 30000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    return await ler(res);
  } finally { clearTimeout(timer); }
}

export async function sbAuth(path, body) {
  // v1.108: corpo com teto.
  return fetchComTimeoutECorpo(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }, async (res) => {
    const dados = await res.json().catch(() => ({}));
    return { ...dados, _status: res.status, _ok: res.ok };
  });
}

// Busca o usuário atual a partir do access_token (usado ao reidratar após refresh da página).
export async function buscarUsuarioAtual() {
  if (!SESSION_TOKEN) return null;
  try {
    return await fetchComTimeoutECorpo(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: ANON, Authorization: `Bearer ${SESSION_TOKEN}` },
    }, async (res) => (res.ok ? res.json() : null)); // { id, email, ... }
  } catch (e) { return null; }
}

// Renova o access_token usando o refresh_token. Retorna true se renovou.
// Single-flight: N respostas 401 ao mesmo tempo disparam UMA renovação só
// (refresh rotativo: renovar em paralelo invalida os outros e desloga).
let _renovacaoEmCurso = null;
export function renovarToken() {
  if (_renovacaoEmCurso) return _renovacaoEmCurso;
  _renovacaoEmCurso = _renovarTokenUmaVez().finally(() => { _renovacaoEmCurso = null; });
  return _renovacaoEmCurso;
}
async function _renovarTokenUmaVez() {
  if (!REFRESH_TOKEN) return false;
  try {
    const res = await sbAuth("token?grant_type=refresh_token", { refresh_token: REFRESH_TOKEN });
    if (res?.access_token) {
      SESSION_TOKEN = res.access_token;
      sessionStorage.setItem("ndc_token", res.access_token);
      if (res.refresh_token) { REFRESH_TOKEN = res.refresh_token; sessionStorage.setItem("ndc_refresh", res.refresh_token); }
      return true;
    }
  } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
  return false;
}

// Limpa a sessão e força relogin (chamado quando o refresh falha).
export function encerrarSessao() {
  SESSION_TOKEN = null; REFRESH_TOKEN = null;
  sessionStorage.removeItem("ndc_token");
  sessionStorage.removeItem("ndc_refresh");
  sessionStorage.removeItem("ndc_id_time");
  window.dispatchEvent(new CustomEvent("ndc-sessao-expirada"));
}

// v1.66: sair revoga a sessão no Auth (refresh token deixa de valer), não só
// limpa o navegador. Best-effort com teto de espera: sair nunca trava a tela.
export async function revogarSessaoAtual() {
  if (!SESSION_TOKEN) return;
  try {
    await Promise.race([
      fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
        method: "POST",
        headers: { apikey: ANON, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
        body: "{}",
      }),
      new Promise(r => setTimeout(r, 2000)),
    ]);
  } catch (e) { /* sem rede: limpeza local acontece de qualquer forma */ }
}

export async function sb(path, opts = {}, _jaTentou = false) {
  if (escritaBloqueadaDemo(path, opts.method)) {
    throw new Error(traduzirSalvo("demo.erro_salvar"));
  }
  // v1.77: lista sem limit (ou limit > 1.000) pagina até acabar — o
  // PostgREST corta em 1.000 sem avisar e a tela concluía que o resto
  // não existia. Escrita, RPC, limit pequeno e página explícita (getAll)
  // seguem numa chamada só.
  const plano = planoPaginacao(path, opts.method);
  if (plano && !_jaTentou) {
    const todos = [];
    for (let offset = 0; ; offset += plano.pagina) {
      const pagina = plano.total === null ? plano.pagina
        : Math.min(plano.pagina, plano.total - todos.length);
      if (pagina <= 0) return todos;
      const lote = await sb(caminhoPagina(path, offset, pagina), opts); // offset na query: sem repaginar, com retry de sessão
      if (!Array.isArray(lote)) return lote;
      todos.push(...lote);
      if (lote.length < pagina) return todos;
    }
  }
  const headers = {
    apikey: ANON,
    Authorization: `Bearer ${SESSION_TOKEN || ANON}`,
    "Content-Type": "application/json",
    Prefer: opts.prefer || "return=representation",
    ...opts.headers,
  };
  let pacote;
  try {
    pacote = await fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers },
      async (res) => ({ status: res.status, ok: res.ok,
        txt: res.status === 401 && !_jaTentou && SESSION_TOKEN ? "" : await res.text() }));
  } catch (e) { throw criarErroBanco(String(e?.message || e), 0, traduzirSalvo); }
  if (pacote.status === 401 && !_jaTentou && SESSION_TOKEN) {
    const renovou = await renovarToken();
    if (renovou) return sb(path, opts, true);
    encerrarSessao();
    throw new Error(traduzirSalvo("shell.sessao_expirou"));
  }
  if (!pacote.ok) throw criarErroBanco(pacote.txt, pacote.status, traduzirSalvo);
  const txt = pacote.txt;
  return txt ? JSON.parse(txt) : null;
}

// time ativo atual (atualizado pelo app) — usado para carimbar última atividade
let _idTimeAtivo = null;
export function setIdTimeAtivoGlobal(id) { _idTimeAtivo = id ? Number(id) : null; }
// dispara o carimbo de atividade sem bloquear a operação (fire-and-forget)
export function _carimbarAtividade() {
  if (!_idTimeAtivo || ehDemoLogado()) return;
  try {
    sb("rpc/marcar_atividade_time", { method:"POST", body: JSON.stringify({ p_id_time: _idTimeAtivo }) })
      .catch(()=>{}); // silencioso: não atrapalha a ação principal se falhar
  } catch(e) { /* silencioso */ }
}
export async function _escrita(path, opts, permitirZero) {
  const res = await sb(path, { ...opts, prefer: "return=representation" });
  // Sucesso falso: PATCH/DELETE sem linha atingida (RLS/id errado) é erro,
  // salvo limpeza em massa explicitamente marcada com permitirZero.
  if (!permitirZero) exigirLinhas(res, traduzirSalvo("comum.nada_alterado"));
  return res;
}
export const api = {
  get:    (path)         => sb(path),
  // PostgREST corta em 1.000 linhas sem avisar: pagina até acabar.
  getAll: async (path) => {
    const todos = []; const pagina = 1000;
    for (let offset = 0; ; offset += pagina) {
      const lote = await sb(caminhoPagina(path, offset, pagina));
      if (!Array.isArray(lote)) return lote;
      todos.push(...lote);
      if (lote.length < pagina) return todos;
    }
  },
  post:   (path, body)   => { const r = sb(path, { method: "POST",   body: JSON.stringify(body) }); if (!String(path).startsWith("rpc/marcar_atividade")) _carimbarAtividade(); return r; },
  patch:  (path, body, opts) => { const r = _escrita(path, { method: "PATCH", body: JSON.stringify(body) }, opts?.permitirZero); _carimbarAtividade(); return r; },
  delete: (path, opts)   => { const r = _escrita(path, { method: "DELETE" }, opts?.permitirZero); _carimbarAtividade(); return r; },
};
// v1.86: leitura mascarada por modulo (financeiro/pessoal fora da base).
// v1.86.1: força/contato em tabela privada por módulo; embed volta
// vazio sem módulo e achata aqui para a tela não mudar.
export function achatarPrivado(linhas, chave) {
  return (linhas || []).map(r => {
    const priv = Array.isArray(r[chave]) ? r[chave][0] : r[chave];
    const resto = { ...r }; delete resto[chave];
    return { ...resto, ...(priv || {}) };
  });
}
// v1.102 contato entre admins: revela o telefone do admin do time
// destino via RPC (opt-in + admin logado + teto diario no banco) e
// abre o wa.me com mensagem pronta. Erro vira chave i18n, nunca cru.
export async function chamarAdminNoZap(idTimeDestino, mensagem, t) {
  // v1.104 (auditoria v1.103 A2): aba em branco aberta no clique, antes
  // da RPC que consome o teto diario. Bloqueada pelo navegador = erro
  // visivel e nenhuma chamada ao banco (teto intacto).
  const aba = abrirAbaContato();
  if (!aba) throw new Error(t("contato.erro_popup"));
  let r;
  try {
    r = await api.post("rpc/contato_admin_time", { p_id_time: Number(idTimeDestino) });
  } catch (e) {
    fecharAbaContato(aba);
    throw new Error(t(chaveErroContato(e?.message || e)));
  }
  const link = linkWhatsApp(r?.telefone, mensagem);
  if (!link || !navegarAbaContato(aba, link)) {
    fecharAbaContato(aba);
    throw new Error(t("contato.erro_indisponivel"));
  }
  return true;
}
export const timeAdmin = (idTime) => api.post("rpc/time_admin", { p_id_time: idTime }).then(r => r ? [r] : []);
export const temporadasAdmin = (idTime) => api.post("rpc/temporadas_admin", { p_id_time: idTime });
// v1.98 (M4): campo movido p/ tabela de modulo nao apaga com PATCH null
// (trigger nao distingue "nao mexeu" de "apagou"). Quando o gestor limpa
// um campo que tinha valor, a tela chama a RPC explicita apos salvar.
export async function limparCamposModulo(entidade, id, original, form, campos) {
  const limpos = (campos || []).filter(c =>
    original?.[c] != null && String(original[c]).trim() !== ""
    && (form?.[c] == null || String(form[c]).trim() === ""));
  for (const campo of limpos) {
    await api.post("rpc/limpar_campo_modulo",
      { p_entidade: entidade, p_id: Number(id), p_campo: campo });
  }
  return limpos;
}
// v1.76: RPC transacional — uma chamada, tudo-ou-nada no banco.
// Retorno sem ok:true é erro (nada de sucesso falso).
export async function rpcTransacional(nome, params) {
  const r = await api.post(`rpc/${nome}`, params);
  if (!r || r.ok !== true) throw new Error(traduzirSalvo("comum.nada_alterado"));
  return r;
}
// PostgREST: PATCH/DELETE que não atinge nenhuma linha (RLS, id errado) volta
// 200/204 com [] — sem isto o app mostra "sucesso" e nada muda (botão silencioso).
// ── Financeiro v1.61 fase 4: tipo do sistema por código interno ──
// Renomear/inativar o tipo na tela não quebra a sincronização: a busca é
// pelo código (coluna tipo_movimento.codigo), com fallback pelo nome para
// banco ainda sem o SQL v1.61 / tipo criado por trigger antigo.
export async function obterTipoMovimentoSistema(idTime, codigo, descricao) {
  try {
    const porCodigo = await api.get(`tipo_movimento?id_time=eq.${idTime}&codigo=eq.${codigo}&select=id_tipo_movimento&limit=1`);
    if (porCodigo?.[0]?.id_tipo_movimento) return porCodigo[0].id_tipo_movimento;
  } catch(e) { /* coluna codigo ainda não existe: cai no nome */ }
  try {
    const porNome = await api.get(`tipo_movimento?id_time=eq.${idTime}&natureza=eq.receita&descricao=eq.${encodeURIComponent(descricao)}&select=id_tipo_movimento&limit=1`);
    if (porNome?.[0]?.id_tipo_movimento) return porNome[0].id_tipo_movimento;
  } catch(e) { /* segue para criar */ }
  try {
    const criado = await api.post(`tipo_movimento`, { descricao, natureza:"receita", status:"Ativo", id_time:idTime, codigo });
    return (Array.isArray(criado) ? criado?.[0]?.id_tipo_movimento : criado?.id_tipo_movimento) || null;
  } catch(e) {
    // v1.75: nunca criar tipo do sistema sem codigo (era a origem do
    // tipo Mensalidade órfão). Conflito = outra aba criou: relê.
    try {
      const deNovo = await api.get(`tipo_movimento?id_time=eq.${idTime}&codigo=eq.${codigo}&select=id_tipo_movimento&limit=1`);
      return deNovo?.[0]?.id_tipo_movimento || null;
    } catch(e2) { return null; } // sem categoria não bloqueia a receita
  }
}

// Sincroniza UM movimento por origem (mensalidade/vendedor): a trava é o
// índice único parcial no banco. Dois cliques/abas: o segundo INSERT bate
// no índice (23505) e vira UPDATE do mesmo movimento — nunca duplica.
export async function sincronizarMovimentoUnico(coluna, idOrigem, body) {
  // v1.67: com duplicado pré-existente, atualiza UM movimento (o mais
  // antigo) pelo id — patch pela origem atingia todos e multiplicava valor.
  const existentes = await api.get(`movimento_caixa?${coluna}=eq.${idOrigem}&select=id_movimento&order=id_movimento.asc`);
  if (existentes && existentes.length > 0) {
    await api.patch(`movimento_caixa?id_movimento=eq.${existentes[0].id_movimento}`, body);
    return;
  }
  try {
    await api.post(`movimento_caixa`, body);
  } catch(e) {
    if (/23505|duplicate key|uniq_mov|unique/i.test(e?.detalheCru || e?.message || "")) {
      const deNovo = await api.get(`movimento_caixa?${coluna}=eq.${idOrigem}&select=id_movimento&order=id_movimento.asc`);
      if (deNovo?.[0]?.id_movimento) {
        await api.patch(`movimento_caixa?id_movimento=eq.${deNovo[0].id_movimento}`, body);
        return;
      }
    }
    throw e;
  }
}

export function exigirLinhas(res, msg) {
  if (!Array.isArray(res) || res.length === 0) throw new Error(msg || traduzirSalvo("comum.nada_alterado"));
  return res;
}

// ── Upload de imagem para Supabase Storage ────────────────────
export async function uploadImagem(bucket, file, nomeArquivo) {
  if (ehDemoLogado()) throw new Error(traduzirSalvo("demo.erro_salvar"));
  // v1.73: caminho prefixado pelo time ativo (<id_time>/<arquivo>); a policy
  // do storage só aceita escrita no prefixo de time com permissão de editar.
  if (!_idTimeAtivo) throw new Error(traduzirSalvo("comum.erro_upload_imagem"));
  const ext  = String(file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  // v1.96 (M1): sufixo aleatorio de 128 bits — caminho nao enumeravel
  // (antes jogador_<id>.png/time_<id>.png/uniforme_<n>_<id>.png em bucket
  // publico). URL antiga gravada no banco continua lendo igual; trocar a
  // imagem gera objeto novo (o antigo fica orfao ate faxina manual).
  const base = String(nomeArquivo || "imagem").replace(/[^a-zA-Z0-9_-]/g, "_");
  const nome = `${base}_${gerarTokenSeguro()}`;
  const path = `${_idTimeAtivo}/${nome}.${ext}`;
  const res = await fetchComTimeoutECorpo(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${SESSION_TOKEN}`,
      "Content-Type": file.type,
      "x-upsert": "true",
    },
    body: file,
  }, async (r) => { if (r.text) await r.text().catch(() => ""); return r; });
  if (!res.ok) throw new Error(traduzirSalvo("comum.erro_upload_imagem"));
  // Cache-bust na URL para garantir que o browser carregue a imagem nova
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}?t=${Date.now()}`;
}

// v1.99 (R1): apaga o objeto antigo ao trocar/remover imagem — antes
// ficava orfao acessivel pela URL para sempre. So apaga caminho do
// proprio time ativo (prefixo); legado na raiz e da faxina unica.
// Best-effort: falha aqui nao desfaz a troca ja salva na tela.
export async function apagarObjetoImagem(bucket, url) {
  try {
    if (!url || !_idTimeAtivo || ehDemoLogado()) return false;
    const marca = `/storage/v1/object/public/${bucket}/`;
    const i = String(url).indexOf(marca);
    if (i < 0) return false;
    const path = decodeURIComponent(String(url).slice(i + marca.length).split("?")[0]);
    if (!path.startsWith(`${_idTimeAtivo}/`)) return false;
    return await fetchComTimeoutECorpo(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, {
      method: "DELETE",
      headers: { apikey: ANON, Authorization: `Bearer ${SESSION_TOKEN}` },
    }, async (res) => { if (res.text) await res.text().catch(() => ""); return res.ok; });
  } catch (e) { return false; }
}

// v1.100 (auditoria v1.99 banco M2): NAO apagar a imagem antiga na
// hora da troca/remocao — o formulario pode ser cancelado, o save pode
// falhar, e a URL pode estar herdada (temporada nova herda o escudo
// do time). A antiga entra numa fila local e so e apagada depois de
// IDADE_MIN (save ja confirmado ha tempos) E com zero referencias no
// banco (RPC imagem_referencias, delta v1.100). Se ainda houver
// referencia, sai da fila sem apagar (orfao e inofensivo; quebrar
// imagem referenciada nao e). RPC ausente (SQL ainda nao aplicado)
// mantem a fila p/ tentar depois.
export const IMAGEM_FILA_CHAVE = "ndc_imagens_pendentes_apagar";
export const IMAGEM_FILA_IDADE_MS = 15 * 60 * 1000;

export function enfileirarApagarImagem(lista, bucket, url, agora = Date.now()) {
  const base = Array.isArray(lista) ? lista : [];
  if (!bucket || !url) return base;
  if (base.some((i) => i && i.bucket === bucket && i.url === url)) return base;
  return [...base, { bucket, url, em: agora }];
}

export function pendentesVencidas(lista, agora = Date.now(), idadeMs = IMAGEM_FILA_IDADE_MS) {
  return (Array.isArray(lista) ? lista : []).filter(
    (i) => i && i.bucket && i.url && agora - (i.em || 0) >= idadeMs);
}

function lerFilaImagens() {
  try { return JSON.parse(localStorage.getItem(IMAGEM_FILA_CHAVE) || "[]"); }
  catch (e) { return []; }
}
function gravarFilaImagens(lista) {
  try { localStorage.setItem(IMAGEM_FILA_CHAVE, JSON.stringify(lista)); } catch (e) { /* best-effort */ }
}

export function agendarApagarImagem(bucket, url) {
  if (!bucket || !url) return;
  gravarFilaImagens(enfileirarApagarImagem(lerFilaImagens(), bucket, url));
}

export async function processarFilaImagens(deps = {}) {
  const contarReferencias = deps.contarReferencias || (async (url) => {
    return fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/rpc/imagem_referencias`, {
      method: "POST",
      headers: { apikey: ANON, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_url: url }),
    }, async (res) => {
      if (!res.ok) throw new Error("imagem_referencias indisponivel");
      return res.json();
    });
  });
  const apagar = deps.apagar || apagarObjetoImagem;
  const agora = deps.agora || Date.now();
  const fila = lerFilaImagens();
  const vencidas = pendentesVencidas(fila, agora);
  if (!vencidas.length) return 0;
  let restantes = fila.filter((i) => !vencidas.includes(i));
  let apagadas = 0;
  for (const item of vencidas) {
    try {
      const refs = await contarReferencias(item.url);
      if (Number(refs) === 0) {
        if (await apagar(item.bucket, item.url)) apagadas++;
        else restantes.push(item); // falhou apagar: tenta numa proxima
      }
      // refs > 0: ainda referenciada (herdada/cancelada) — nao apaga
      // e sai da fila; faxina manual resolve se um dia orfanar.
    } catch (e) {
      restantes.push(item); // RPC fora: mantem p/ depois
    }
  }
  gravarFilaImagens(restantes);
  return apagadas;
}

// ── Componente de upload de imagem ────────────────────────────
export function ImageUpload({ label, value, onUpload, bucket, nomeArquivo, readOnly = false }) {
  const { t } = useIdioma();
  const [uploading, setUploading] = useState(false);
  const [erro, setErro] = useState(null); // erro inline: melhor que alert() (não bloqueia a página)
  const inputRef = React.useRef();
  // v1.100 M2: ao abrir uma tela com upload, processa a fila vencida.
  React.useEffect(() => { processarFilaImagens().catch(() => {}); }, []);

  async function handleFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    setErro(null);
    if (!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)) {
      setErro(t("comum.imagem_formato")); return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErro(t("comum.imagem_grande")); return;
    }
    setUploading(true);
    try {
      const antiga = value;
      const url = await uploadImagem(bucket, file, nomeArquivo);
      onUpload(url);
      if (antiga && antiga !== url) agendarApagarImagem(bucket, antiga); // v1.100 M2: fila, nao apaga na hora
    } catch(e) { setErro(t("comum.imagem_erro", { msg: ehErroRede(e) ? t(chaveErroAuth(e.message, 0)) : e.message })); } // v1.92 rede (Safari "Load failed") nunca cru
    finally { setUploading(false); }
  }

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
      {label && <label style={{ fontSize:12, color:"#A8C3B2", textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700 }}>{label}</label>}
      {erro && <div role="alert" style={{ fontSize:13, color:"#FF9E94", background:"#FF9E9418", border:"1px solid #FF9E9455", borderRadius:8, padding:"7px 10px" }}>⚠️ {erro}</div>}
      <div style={{ display:"flex", alignItems:"center", gap:12 }}>
        {value ? (
          <img src={value} alt="" style={{ width:64, height:64, borderRadius:8, objectFit:"cover", border:"2px solid #1F5C3E" }}/>
        ) : (
          <div style={{ width:64, height:64, borderRadius:8, background:"#14422E", border:"2px dashed #1F5C3E", display:"flex", alignItems:"center", justifyContent:"center", fontSize:24 }}>📷</div>
        )}
        {!readOnly && <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
          <button onClick={() => inputRef.current?.click()} disabled={uploading}
            style={{ background:"#14422E", border:"1px solid #1F5C3E", borderRadius:8, padding:"7px 14px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:uploading?"not-allowed":"pointer", textTransform:"uppercase" }}>
            {uploading ? t("comum.enviando") : value ? t("comum.trocar_imagem") : t("comum.escolher_imagem")}
          </button>
          {value && (
            <button onClick={() => { const antiga = value; onUpload(""); agendarApagarImagem(bucket, antiga); }}
              style={{ background:"none", border:"none", color:"#FF9E94", fontSize:13, cursor:"pointer", fontFamily:"inherit", textAlign:"left" }}>
              ✕ {t("comum.remover")}
            </button>
          )}
        </div>}
      </div>
      {!readOnly && <input ref={inputRef} type="file" accept="image/*" onChange={handleFile} style={{ display:"none" }}/>}
    </div>
  );
}

// ── Paleta ────────────────────────────────────────────────────



// ── Helpers v1.42: data local, temporada padrão, validações, compartilhar ──
export function hojeLocalYMD() {
  try { return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()); }
  catch(e){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
}
export function temporadaPadrao(lista) {
  const l=(lista||[]).filter(Boolean); if(!l.length) return null;
  const hoje=hojeLocalYMD();
  const ini=t=>String(t.data_inicio||"").slice(0,10), fim=t=>String(t.data_fim||"").slice(0,10);
  const atual=l.find(t=>t.atual===true||t.atual==="S"||t.eh_atual===true);
  if(atual) return atual;
  // ATUAL = período que contém hoje (mesma regra do selo ATUAL em Temporadas).
  // Se houver sobreposição, vence a de início mais recente — sem depender da
  // ordem em que a query devolveu a lista.
  const contem=l.filter(t=>ini(t)&&ini(t)<=hoje&&(!fim(t)||fim(t)>=hoje))
    .sort((a,b)=>ini(b).localeCompare(ini(a)));
  if(contem.length) return contem[0];
  // Nenhuma contém hoje: a próxima a começar; se todas já acabaram, a mais recente.
  const futuras=l.filter(t=>ini(t)>hoje).sort((a,b)=>ini(a).localeCompare(ini(b)));
  if(futuras.length) return futuras[0];
  return [...l].sort((a,b)=>ini(b).localeCompare(ini(a)))[0];
}
export async function canvasParaBlob(canvas){
  if(!canvas) return null;
  const blob = await new Promise(res=>{ try{ canvas.toBlob(b=>res(b&&b.size?b:null),"image/png"); }catch(e){ res(null); } });
  if(blob) return blob;
  // Fallback: toDataURL -> Blob (navegadores onde toBlob devolve null).
  // Se o canvas estiver contaminado (tainted), toDataURL lança -> null.
  try{
    const dataUrl = canvas.toDataURL("image/png");
    const b64 = dataUrl.split(",")[1];
    if(!b64) return null;
    const bin = atob(b64); const bytes = new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
    const b = new Blob([bytes], { type: "image/png" });
    return b.size ? b : null;
  }catch(e){ return null; }
}
// Gera o blob do card. `desenhar` pode ser o canvas pronto ou uma função que
// desenha. Se a 1ª tentativa falhar (ex.: imagem externa contaminou o canvas),
// redesenha SEM logo e SEM foto externa — a imagem sai mesmo assim.
export async function gerarBlobCard(desenhar){
  const canvas = typeof desenhar === "function" ? await desenhar() : desenhar;
  let blob = await canvasParaBlob(canvas);
  if(!blob && typeof desenhar === "function"){
    const logoSalva = _logoCache;
    _logoCache = null; _cardSemFoto = true;
    try{ blob = await canvasParaBlob(await desenhar()); }
    catch(e){ blob = null; }
    finally{ _logoCache = logoSalva; _cardSemFoto = false; }
  }
  return blob;
}
export function baixarBlob(blob, nomeArquivo){
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nomeArquivo;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>window.URL.revokeObjectURL(url), 4000); // revogar na hora cancela o download em alguns navegadores
  return true;
}
export function podeCompartilharArquivo(arquivo){
  try{ return !!(arquivo && navigator.share && navigator.canShare && navigator.canShare({ files:[arquivo] })); }
  catch(e){ return false; }
}
// Compartilha o arquivo se der; senão baixa. Retorna "share" | "download" | "cancelado" | false.
export async function compartilharArquivo(blob, nomeArquivo, texto){
  let arquivo = null;
  try{ arquivo = new File([blob], nomeArquivo, { type:"image/png" }); }catch(e){ arquivo = null; }
  if(podeCompartilharArquivo(arquivo)){
    try{ await navigator.share(texto ? { files:[arquivo], text:texto } : { files:[arquivo] }); return "share"; }
    catch(e){ if(e && e.name === "AbortError") return "cancelado"; /* outro erro: cai p/ download */ }
  }
  try{ baixarBlob(blob, nomeArquivo); return "download"; }catch(e){ return false; }
}
export async function compartilharCanvas(canvasOuDesenhar, nomeArquivo, texto, show){
  let blob = null;
  try{ blob = await gerarBlobCard(canvasOuDesenhar); }catch(e){ blob = null; }
  if(!blob){ show&&show(traduzirSalvo("link.erro_imagem"),"error"); return false; }
  const r = await compartilharArquivo(blob, nomeArquivo, texto);
  if(r === "download") show&&show(traduzirSalvo("comum.imagem_baixada_anexar"),"success");
  if(!r) show&&show(traduzirSalvo("link.erro_imagem"),"error");
  return r === "share" || r === "download";
}

// ── Limite de titulares (P0-9): vale em TODOS os caminhos ──
// Se o limite não veio pronto (time ainda carregando ou numero_titulares vazio),
// busca do time e, se vazio, da modalidade (tipo_time do subtipo/tipo).
export async function resolverLimiteTitulares(idTime, limiteAtual){
  const pronto = limiteTitularesValido(limiteAtual);
  if(pronto || !idTime) return pronto;
  try{
    const t = (await api.get(`time?id_time=eq.${idTime}&select=numero_titulares,id_tipo_time,id_subtipo&limit=1`))?.[0];
    const doTime = limiteTitularesValido(t?.numero_titulares);
    if(doTime) return doTime;
    const idTipo = t?.id_subtipo || t?.id_tipo_time;
    if(idTipo){
      const tipo = (await api.get(`tipo_time?id_tipo_time=eq.${idTipo}&select=numero_titulares&limit=1`))?.[0];
      return limiteTitularesValido(tipo?.numero_titulares);
    }
  }catch(e){ /* sem limite resolvido: não trava por erro de rede */ }
  return null;
}
// Conta titulares direto no banco (a lista da tela pode estar desatualizada:
// toggle não recarregava e dava para ligar o 12º, 13º... em sequência).
export async function contarTitularesBanco(idPartida, excluirIdParticipacao){
  const rows = await api.get(`participacao?id_partida=eq.${idPartida}&titular=eq.S&id_jogador=gt.0&select=id_participacao`);
  return (rows||[]).filter(r => String(r.id_participacao) !== String(excluirIdParticipacao)).length;
}

// ── REGRA 2: camisa única na partida (jogador real; camisa vazia não bloqueia) ──
// "07", 7 e " 7 " são a mesma camisa. Vazio/null/0? 0 é camisa digitada: só
// vazio de verdade (null/""/espaços) fica fora da unicidade.
// Consulta fresca no banco (a lista da tela pode estar velha). Devolve a
// participação que já usa a camisa, ou null. Erro de rede PROPAGA: quem chama
// não salva sem conferir, senão a regra furava em silêncio.
export async function camisaEmUsoBanco(idPartida, camisa, excluirIdParticipacao){
  const alvo=camisaNormalizada(camisa);
  if(!alvo || !idPartida) return null;
  const rows=await api.get(`participacao?id_partida=eq.${idPartida}&id_jogador=gt.0&select=id_participacao,id_jogador,camisa,jogador(nome,apelido)`);
  return (rows||[]).find(r=>String(r.id_participacao)!==String(excluirIdParticipacao) && camisaNormalizada(r.camisa)===alvo) || null;
}
export function mensagemCamisaDuplicada(camisa, dono, tr){
  const traduz = tr || traduzirSalvo;
  const nome=dono?.jogador?.apelido||dono?.jogador?.nome;
  const por = nome ? traduz("jogos.camisa_duplicada_por", { nome }) : traduz("jogos.camisa_duplicada_outro");
  return traduz("jogos.camisa_duplicada", { camisa: camisaNormalizada(camisa)||camisa, por });
}

// ── REGRA 11: participação do jogador 0 (adversário) garantida ──
// Idempotente: se já existe (trigger no banco, criação manual ou importação),
// devolve a existente; se a criação colidir com o trigger/unicidade, relê.
// Erro de verdade PROPAGA — quem chama avisa, sem perder a partida já criada.
export async function garantirParticipacaoJogadorZero(idPartida){
  if(!idPartida) throw new Error(traduzirSalvo("jogos.jogador_zero_sem_id"));
  const buscar=async()=>(await api.get(`participacao?id_partida=eq.${idPartida}&id_jogador=eq.0&select=id_participacao,id_jogador,id_partida,id_posicao,camisa,titular,capitao,cartao_amarelo,cartao_vermelho,gols_contra,observacoes,gols,assistencias&limit=1`))?.[0]||null;
  const existente=await buscar();
  if(existente) return existente;
  try{
    const nova=await api.post("participacao",{id_partida:idPartida,id_jogador:0,titular:"N"});
    const criada=Array.isArray(nova)?nova[0]:nova;
    if(criada?.id_participacao) return criada;
  }catch(e){
    const depois=await buscar().catch(()=>null);
    if(depois) return depois;
    throw e;
  }
  const relida=await buscar();
  if(relida) return relida;
  throw new Error(traduzirSalvo("jogos.jogador_zero_erro"));
}

// ── REGRA 13: mensalidade coerente com os valores ──
// "Pago devendo metade" não existe: pago com valor_pago < valor_esperado
// vira PARCIAL (ou NÃO PAGO, se pagou zero); parcial que cobre o esperado
// vira PAGO. Vale ao SALVAR (todos os caminhos) e ao LER (registro antigo
// gravado como pago devendo já aparece pendente/inadimplente, sem precisar
// regravar). Isento/não pago não são reclassificados por valor.

// ── REGRA 10: uma partida por data por TIME (todas as temporadas) ──
// Partida não tem id_time direto: o vínculo é via temporada. Cancelada não
// conta (nem como ocupante, nem — quem chama decide — como candidata).
// Devolve a partida que ocupa o dia, ou null. Erro de rede PROPAGA: salvar
// sem conferir furava a regra em silêncio.
export async function partidaMesmaDataDoTime({ idTime, idTemporada, dataDia, excluirIds }){
  if(!dataDia) return null;
  let idT=idTime||null;
  if(!idT && idTemporada){
    const t=(await api.get(`temporada?id_temporada=eq.${idTemporada}&select=id_time&limit=1`))?.[0];
    idT=t?.id_time||null;
  }
  if(!idT) return null;
  const temporadas=await api.get(`temporada?id_time=eq.${idT}&select=id_temporada`);
  const ids=(temporadas||[]).map(t=>t.id_temporada).filter(Boolean);
  if(!ids.length) return null;
  const rows=await api.get(`partida?id_temporada=in.(${ids.join(",")})&data=gte.${dataDia}T00:00:00&data=lte.${dataDia}T23:59:59&or=(cancelada.eq.N,cancelada.is.null)&select=id_partida,data,cancelada,id_temporada`);
  const excluir=new Set((excluirIds||[]).filter(Boolean).map(String));
  return (rows||[]).find(r=>r.cancelada!=="S" && !excluir.has(String(r.id_partida))) || null;
}
export function mensagemPartidaMesmaData(ocupante, idTemporadaAtual, tr){
  const traduz = tr || traduzirSalvo;
  const outra=ocupante && idTemporadaAtual && String(ocupante.id_temporada)!==String(idTemporadaAtual);
  return traduz("jogos.mesma_data", { outra: outra ? traduz("jogos.mesma_data_outra") : "" });
}

// ── Tratamento de DATA/HORA — "hora da parede" (convenção única) ──
// A hora digitada (ex.: 14:00) é a hora exibida em TODO lugar: lista, ficha,
// imagem e link público. Não é um instante com fuso; é texto de relógio.
// Gravação: montarDataHoraUTC monta "YYYY-MM-DDTHH:MM:00.000Z".
// Leitura: NUNCA passar o valor do banco direto para `new Date(...)`.
//   O banco pode devolver sem fuso ("2026-12-20T14:00:00", coluna timestamp)
//   ou com Z/offset ("...T14:00:00+00:00", timestamptz). Sem fuso, o JS
//   interpreta como hora LOCAL do navegador e formatar em UTC somava +3h
//   no Brasil (bug P0-4: admin 17:00, link público 14:00). Por isso a
//   leitura extrai os componentes literais da string (ano/mês/dia/hora/
//   minuto) e ignora o sufixo de fuso: nos dois formatos, os componentes
//   são exatamente a hora da parede gravada. Dado antigo gravado como
//   instante convertido (14h digitado -> 17:00Z) não tem como ser
//   distinguido de um 17h digitado; ele continua exibindo o que está
//   gravado, sem deslocamento novo.
// Date "de mentira" em UTC com os componentes da parede — só para formatar
// (toLocale* com timeZone:"UTC") e comparar; nunca é instante real.
// "Agora" na parede de São Paulo, no mesmo relógio de dataParede (comparações).
export function agoraParede() {
  try {
    const partes = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(new Date());
    const v = {}; partes.forEach(x => { v[x.type] = x.value; });
    return new Date(Date.UTC(+v.year, +v.month-1, +v.day, (+v.hour)%24, +v.minute));
  } catch(e) { return new Date(); }
}
// Monta o timestamp para salvar: data (YYYY-MM-DD) + hora (HH:MM) -> ISO com Z
// Lê a hora (HH:MM) literal, sem conversão de fuso
// Lê a data (YYYY-MM-DD) literal, sem conversão de fuso
export function fmtDataParede(ts, opcoes) {
  const d = dataParede(ts);
  return d ? d.toLocaleDateString(localeNerd(), { ...(opcoes||{}), timeZone:"UTC" }) : "—";
}
export function fmtHoraParede(ts) {
  const d = dataParede(ts);
  return d ? d.toLocaleTimeString(localeNerd(), { hour:"2-digit", minute:"2-digit", timeZone:"UTC" }) : "—";
}
// Funções auxiliares compartilhadas
export function fmtDataP(ts) { return fmtDataParede(ts); }
export function fmtHoraP(ts) { return fmtHoraParede(ts); }
export function resultadoP(p) {
  if (p.cancelada === "S") return { label:traduzirSalvo("jogos.res_cancelado"), cor:C.dim };
  if (p.gols_marcados === null) return { label:traduzirSalvo("jogos.res_aguardando"), cor:C.gold };
  if (p.gols_marcados > p.gols_sofridos) return { label:traduzirSalvo("jogos.res_vitoria"), cor:C.win };
  if (p.gols_marcados < p.gols_sofridos) return { label:traduzirSalvo("jogos.res_derrota"), cor:C.loss };
  return { label:traduzirSalvo("jogos.res_empate"), cor:C.draw };
}
export function BadgeP({ label, cor }) {
  return <span style={{ background:cor+"22", color:cor, border:`1px solid ${cor}55`, borderRadius:6, padding:"2px 8px", fontSize:12, fontWeight:700, textTransform:"uppercase" }}>{label}</span>;
}




// ══════════════════════════════════════════════════════════════
// VISÃO DO APP PÚBLICO — espelhada no admin
// ══════════════════════════════════════════════════════════════

export function fmtDataA(ts) { return fmtDataParede(ts); }
// valida link de localização: aceita vazio, ou texto que CONTENHA uma URL
export function extrairURL(v) {
  if (!v) return null;
  const t = String(v).trim();
  if (!t) return null;
  // procura uma URL http(s) dentro do texto
  const m = t.match(/https?:\/\/[^\s]+/i);
  if (m) return m[0];
  // sem protocolo: procura algo tipo dominio.xx/...
  const m2 = t.match(/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?/i);
  if (m2) return `https://${m2[0]}`;
  return null;
}
export function linkLocalValido(v) {
  if (!v || !String(v).trim()) return true; // vazio é permitido (campo opcional)
  return extrairURL(v) !== null;
}
// normaliza o link para salvar: extrai a URL e garante o https://
export function normalizarLink(v) {
  return extrairURL(v); // retorna a URL pronta, ou null se não achar
}
export function fmtHoraA(ts) { return fmtHoraParede(ts); }
export function resultadoA(p) {
  if (p.cancelada === "S") return { label:traduzirSalvo("jogos.res_cancelado"), cor:C.dim };
  if (p.gols_marcados === null) return { label:traduzirSalvo("jogos.res_aguardando"), cor:C.gold };
  if (p.gols_marcados > p.gols_sofridos) return { label:traduzirSalvo("jogos.res_vitoria"), cor:C.win };
  if (p.gols_marcados < p.gols_sofridos) return { label:traduzirSalvo("jogos.res_derrota"), cor:C.loss };
  return { label:traduzirSalvo("jogos.res_empate"), cor:C.draw };
}
export function BadgeA({ label, cor }) {
  return <span style={{ background:cor+"22", color:cor, border:`1px solid ${cor}55`, borderRadius:6, padding:"2px 8px", fontSize:12, fontWeight:700, textTransform:"uppercase" }}>{label}</span>;
}

export async function carregarTodasCidades() {
  const todas = [];
  let offset = 0;
  const pag = 1000;
  // Limite de segurança: ~6 páginas cobrem os 5570 municípios do Brasil.
  for (let i = 0; i < 8; i++) {
    const lote = await api.get(`cidade?select=id_cidade,nome,estado&order=estado.asc,nome.asc&limit=${pag}&offset=${offset}`);
    if (!lote || lote.length === 0) break;
    todas.push(...lote);
    if (lote.length < pag) break;
    offset += pag;
  }
  return todas;
}

// v1.52: biblioteca de planilha (XLSX) sob demanda. v1.66: empacotada no
// próprio site (chunk lazy do build), sem script de CDN executando no Admin
// logado e sem depender de integridade de terceiro.
let _xlsxPromise = null;
export function carregarXLSX() {
  if (!_xlsxPromise) {
    _xlsxPromise = import("xlsx")
      .then(mod => mod.default || mod)
      .catch(e => { _xlsxPromise = null; throw e; });
  }
  return _xlsxPromise;
}

export async function exportarExcel(dados, colunas, nomeArquivo, instrucoes, abaReferencia) {
  let XLSX;
  try { XLSX = await carregarXLSX(); } catch { try { window.dispatchEvent(new CustomEvent("ndc-aviso", { detail: traduzirSalvo("comum.recarregue_funcao") })); } catch(e) {} return; }
  const wb = XLSX.utils.book_new();
  const header = colunas.map(c => c.label);
  const rows = dados.map(row => colunas.map(c => {
    const val = row[c.key];
    if (val === null || val === undefined) return "";
    // v1.77: texto começando com = + - @ vira fórmula na planilha de quem
    // recebe (CSV/Excel injection); neutraliza também no .xlsx.
    return celulaPlanilhaSegura(c.format ? c.format(val) : val);
  }));
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws["!cols"] = colunas.map(c => ({ wch: c.width || 20 }));
  XLSX.utils.book_append_sheet(wb, ws, traduzirSalvo("comum.aba_dados"));
  if (instrucoes) {
    const wsInst = XLSX.utils.aoa_to_sheet([
      [traduzirSalvo("comum.instrucoes_titulo")], [""],
      ...instrucoes.map(i => [i]), [""], [traduzirSalvo("comum.colunas_titulo")],
      ...colunas.map(c => [`${c.label}: ${c.descricao||""}`]),
    ]);
    wsInst["!cols"] = [{ wch: 80 }];
    XLSX.utils.book_append_sheet(wb, wsInst, traduzirSalvo("comum.aba_instrucoes"));
  }
  // Aba de referência opcional (ex: lista de cidades válidas com UF, para consulta)
  if (abaReferencia && abaReferencia.dados && abaReferencia.dados.length) {
    const wsRef = XLSX.utils.aoa_to_sheet([abaReferencia.colunas, ...abaReferencia.dados]);
    wsRef["!cols"] = (abaReferencia.larguras || abaReferencia.colunas.map(()=>25)).map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, wsRef, abaReferencia.nome || traduzirSalvo("comum.aba_referencia"));
  }
  XLSX.writeFile(wb, `${nomeArquivo}.xlsx`);
}

export async function lerExcel(file) {
  // v1.77: teto de tamanho antes de ler (parser antigo, aba com token).
  if (erroArquivoPlanilha({ tamanho: file?.size }) === "tamanho")
    throw new Error(traduzirSalvo("comum.arquivo_grande"));
  let XLSX;
  try { XLSX = await carregarXLSX(); } catch { throw new Error(traduzirSalvo("comum.excel_indisponivel")); }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: "array", cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: "", raw: false });
        const uteis = (rows||[]).filter(r=>Object.values(r).some(v=>String(v||"").trim()!==""));
        if(!uteis.length) { reject(new Error(traduzirSalvo("comum.arquivo_vazio"))); return; }
        const erroTeto = erroArquivoPlanilha({ linhas: uteis.length, colunas: Object.keys(uteis[0]||{}).length });
        if (erroTeto) { reject(new Error(traduzirSalvo(erroTeto === "linhas" ? "comum.arquivo_linhas" : "comum.arquivo_colunas"))); return; }
        const cabecalhos = Object.keys(uteis[0]||{});
        if(!cabecalhoImportacaoValido(cabecalhos)) { reject(new Error(traduzirSalvo("comum.formato_nao_reconhecido", { cols: cabecalhos.join(", ")||"—" }))); return; }
        uteis.forEach(r=>{ if(r.id!==undefined&&r.id!==""){ ["id_jogador","id_adversario","id_campo","id_temporada","id_partida","id_time_interno","id_evento"].forEach(k=>{ if(r[k]===undefined||r[k]==="") r[k]=r.id; }); } });
        resolve(uteis);
      } catch (err) { reject(err?.message?.includes("importado")||err?.message?.includes("imported")||err?.message?.includes("importó")?err:new Error(traduzirSalvo("comum.arquivo_vazio"))); }
    };
    reader.onerror = () => reject(new Error(traduzirSalvo("comum.erro_ler_arquivo")));
    reader.readAsArrayBuffer(file);
  });
}

export function BotoesImportExport({ onExportar, onImportar, loadingImport, readOnly = false }) {
  const { t } = useIdioma();
  const inputRef = React.useRef();
  const [exportando, setExportando] = useState(false);
  const exportarUmaVez = async () => {
    if (exportando || loadingImport) return;
    setExportando(true);
    try { await onExportar(); } finally { setExportando(false); }
  };
  return (
    <div style={{ display:"flex", gap:8 }}>
      <button onClick={exportarUmaVez} disabled={exportando || loadingImport} aria-busy={exportando || undefined} style={{ background:"#14422E", border:"1px solid #1F5C3E", borderRadius:8, padding:"7px 14px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:(exportando||loadingImport)?"not-allowed":"pointer", textTransform:"uppercase" }}>
        📥 {t("comum.exportar")} / {t("comum.modelo")}
      </button>
      {!readOnly && <button onClick={() => inputRef.current?.click()} disabled={loadingImport} style={{ background:"#14422E", border:"1px solid #1F5C3E", borderRadius:8, padding:"7px 14px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:loadingImport?"not-allowed":"pointer", textTransform:"uppercase" }}>
        📤 {loadingImport?t("comum.validando"):t("comum.importar")}
      </button>}
      {!readOnly && <input ref={inputRef} type="file" accept=".xlsx,.xls" onChange={e => { if(e.target.files[0]) onImportar(e.target.files[0]); e.target.value=""; }} style={{ display:"none" }}/>}
      {!readOnly && <span style={{ fontSize:12, color:"#A8C3B2", alignSelf:"center" }}>{t("comum.importar_dica")}</span>}
    </div>
  );
}

// Importação parcial sem duplicar: cada linha é independente; as que
// gravam saem da lista (e ganham o id criado), as que falham ficam para
// corrigir e confirmar de novo sem recriar as que já entraram.
// v1.76: importação transacional falhou = NADA foi importado (tudo-ou-nada,
// como a dica da tela promete). Todas as linhas ficam p/ corrigir e tentar
// de novo; o erro da RPC nomeia a linha ("linha X: ...").
export function resultadoFalhaImportacao(resultado, e) {
  const dados = resultado?._dados || [];
  const mensagem = String(e?.message || e || "");
  const linha = Number((mensagem.match(/linha (\d+):/) || [])[1]) || dados[0]?._linha || 2;
  return { ...resultado, _parcial: true, _dados: dados,
    erros: [{ linha, mensagem }], validos: dados.length,
    resumo: { upd: dados.filter(r => r.id_partida || r.id_jogador || r.id_adversario || r.id_campo || r.id || r.id_posicao || r.id_temporada).length,
              new: dados.filter(r => !(r.id_partida || r.id_jogador || r.id_adversario || r.id_campo || r.id || r.id_posicao || r.id_temporada)).length } };
}
export function ModalImportacao({ resultado, onClose, onConfirmar, salvando, readOnly = false }) {
  const { t } = useIdioma();
  const refModal = React.useRef(null);
  const tituloId = React.useId();
  // v1.77: importação em curso não fecha (fechar e reimportar duplicava)
  // e confirmar é uma vez só, mesmo se o pai esquecer o estado salvando.
  const [confirmando, setConfirmando] = useState(false);
  const ocupado = !!salvando || confirmando;
  const fechar = () => { if (!ocupado) onClose(); };
  const confirmarUmaVez = async () => {
    if (ocupado) return;
    setConfirmando(true);
    try { await onConfirmar(); } finally { setConfirmando(false); }
  };
  useModalAcessivel(refModal, fechar, !!resultado);
  if (!resultado || readOnly) return null;
  const { erros, validos, mensagem, resumo } = resultado;
  const temErros = (erros && erros.length > 0) || !validos;
  return (
    <div style={{ position:"fixed", inset:0, background:"#00000088", display:"flex", alignItems:"center", justifyContent:"center", zIndex:600, padding:24 }}>
      <div ref={refModal} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={tituloId} style={{ background:"#103D2A", borderRadius:12, border:"1px solid #1F5C3E", width:"100%", maxWidth:600, maxHeight:"80vh", display:"flex", flexDirection:"column", outline:"none" }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"16px 20px", borderBottom:"1px solid #1F5C3E" }}>
          <span id={tituloId} style={{ fontWeight:700, fontSize:16, textTransform:"uppercase", color:temErros?"#FF9E94":"#81C784" }}>
            {temErros?t("comum.nada_importar"):`✅ ${t("comum.pronto_importar")}`}
          </span>
          <button onClick={fechar} disabled={ocupado} aria-label={t("comum.fechar")} style={{ background:"none", border:"none", color:"#A8C3B2", fontSize:20, cursor:ocupado?"not-allowed":"pointer", minWidth:44, minHeight:44 }}>✕</button>
        </div>
        <div style={{ padding:20, overflowY:"auto", display:"flex", flexDirection:"column", gap:16 }}>
          {temErros ? (
            <>
              <div style={{ background:"#E5393522", border:"1px solid #E5393555", borderRadius:8, padding:"12px 16px" }}>
                <div style={{ color:"#FF9E94", fontWeight:700, marginBottom:4 }}>⚠️ {t(erros.length!==1?"comum.import_erro_plur":"comum.import_erro_sing", { n: erros.length })}</div>
                <div style={{ fontSize:13, color:"#A8C3B2" }}>{t("comum.corrija_planilha")}</div>
              </div>
              {resultado._parcial && validos > 0 && (
                <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
                  <button onClick={fechar} disabled={ocupado} style={{ background:"#14422E", border:"1px solid #1F5C3E", borderRadius:8, padding:"9px 18px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:ocupado?"not-allowed":"pointer", textTransform:"uppercase" }}>{t("comum.cancelar")}</button>
                  <button onClick={confirmarUmaVez} disabled={ocupado} aria-busy={ocupado || undefined} style={{ background:"#E8A020", border:"none", borderRadius:8, padding:"9px 18px", color:"#0B3D2E", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:ocupado?"not-allowed":"pointer", textTransform:"uppercase" }}>
                    {ocupado?t("comum.importando"):t("link.tentar_novo")}
                  </button>
                </div>
              )}
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                {erros.map((e,i) => (
                  <div key={i} style={{ background:"#14422E", borderRadius:6, padding:"8px 12px", fontSize:13 }}>
                    <span style={{ color:"#E8A020", fontWeight:700 }}>{t("comum.linha_n", { n: e.linha })}</span>{" "}
                    <span style={{ color:"#F0E8D0" }}>{e.mensagem}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div style={{ background:"#4CAF5022", border:"1px solid #4CAF5055", borderRadius:8, padding:"12px 16px" }}>
                <div style={{ color:"#81C784", fontWeight:700, marginBottom:4 }}>✅ {t(validos!==1?"comum.import_validado_plur":"comum.import_validado_sing", { n: validos })}</div>
                <div style={{ fontSize:13, color:"#A8C3B2" }}>{resumo ? t("comum.resumo_upd_new", resumo) : mensagem}</div>
              </div>
              <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
                <button onClick={fechar} disabled={ocupado} style={{ background:"#14422E", border:"1px solid #1F5C3E", borderRadius:8, padding:"9px 18px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:ocupado?"not-allowed":"pointer", textTransform:"uppercase" }}>{t("comum.cancelar")}</button>
                <button onClick={confirmarUmaVez} disabled={ocupado} aria-busy={ocupado || undefined} style={{ background:"#E8A020", border:"none", borderRadius:8, padding:"9px 18px", color:"#0B3D2E", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:ocupado?"not-allowed":"pointer", textTransform:"uppercase" }}>
                  {ocupado?t("comum.importando"):t("comum.confirmar")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════

// ── Ordenação — função utilitária pura (sem hooks) ───────────
// Calcula a idade (anos completos) a partir da data de nascimento até hoje.
export function calcularIdade(dataNasc) {
  if (!dataNasc) return null;
  const nasc = new Date(String(dataNasc).slice(0,10) + "T00:00:00");
  if (isNaN(nasc.getTime())) return null;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade >= 0 && idade < 130 ? idade : null;
}

export function sortData(dados, sortKey, asc) {
  if (!sortKey) return [...(dados||[])];
  return [...(dados||[])].sort((a, b) => {
    function getVal(obj, key) {
      if (!key) return "";
      const parts = key.split(".");
      let v = obj;
      for (const p of parts) v = v?.[p];
      return v ?? "";
    }
    const rawA = getVal(a, sortKey);
    const rawB = getVal(b, sortKey);
    // Comparação numérica quando ambos são números (ex: camisa, ordem)
    const numA = Number(rawA), numB = Number(rawB);
    const ambosNum = rawA !== "" && rawB !== "" && !isNaN(numA) && !isNaN(numB);
    if (ambosNum) {
      if (numA < numB) return asc ? -1 : 1;
      if (numA > numB) return asc ? 1 : -1;
      return 0;
    }
    // Vazios sempre por último
    if (rawA === "" && rawB !== "") return 1;
    if (rawA !== "" && rawB === "") return -1;
    const va = String(rawA).toLowerCase();
    const vb = String(rawB).toLowerCase();
    if (va < vb) return asc ? -1 : 1;
    if (va > vb) return asc ? 1 : -1;
    return 0;
  });
}

// v1.78: ThSortable removido (codigo morto; tabelas ordenaveis reais
// ja tem scope/aria-sort/botao). Nao recriar th onClick.




// ── Atoms ─────────────────────────────────────────────────────
export const f = (tag, base) => ({ children, style: s = {}, ...p }) =>
  { const T = tag; return <T style={{ ...base, ...s }} {...p}>{children}</T>; };

export function Card({ children, style: s = {}, className }) {
  return <div className={className} style={{ background: C.surface, borderRadius: 12, border: `1px solid ${C.border}`, ...s }}>{children}</div>;
}
// Estado vazio reutilizável: ícone + título + texto orientativo + ação opcional
export function EstadoVazio({ icone, titulo, texto, acaoLabel, onAcao }) {
  return (
    <Card style={{ padding:"40px 24px", textAlign:"center" }}>
      <div style={{ fontSize:48, marginBottom:12 }}>{icone}</div>
      <div style={{ fontSize:17, fontWeight:700, color:C.cream, marginBottom:6 }}>{titulo}</div>
      <div style={{ fontSize:14, color:C.dim, marginBottom: acaoLabel?20:0, maxWidth:400, marginLeft:"auto", marginRight:"auto", lineHeight:1.5 }}>{texto}</div>
      {acaoLabel && onAcao && <Btn onClick={onAcao}>{acaoLabel}</Btn>}
    </Card>
  );
}
export function Btn({ children, variant = "primary", onClick, disabled, style: s = {}, type = "button" }) {
  // v1.77: trava de reentrada desde o primeiro clique — ação assíncrona
  // desabilita o próprio botão até terminar (duplo clique não duplica
  // escrita nem dispara confirmação concorrente).
  const [ocupado, setOcupado] = useState(false);
  const travado = disabled || ocupado;
  const bg = travado ? C.surf2 : variant === "primary" ? C.gold : variant === "danger" ? C.lossBg : C.surf2;
  const color = travado ? C.dim : variant === "primary" ? "#0B3D2E" : variant === "danger" ? "#FFFFFF" : C.cream;
  const clicar = async (e) => {
    if (travado || !onClick) return;
    const r = onClick(e);
    if (r && typeof r.then === "function") {
      setOcupado(true);
      try { await r; } finally { setOcupado(false); }
    }
  };
  return (
    <button type={type} data-variant={variant} onClick={clicar} disabled={travado} aria-busy={ocupado || undefined} style={{ background: bg, color, border: "none", borderRadius: 8, padding: "9px 18px", minHeight: 44, fontFamily: "inherit", fontWeight: 700, fontSize: 13, cursor: travado ? "not-allowed" : "pointer", textTransform: "uppercase", letterSpacing: "0.06em", transition: "opacity 0.15s", ...s }}>
      {children}
    </button>
  );
}
export function Input({ label, error, style: s = {}, maxLength, ...p }) {
  const { t: trInput, idioma: idiomaInput } = useIdioma();
  const id = React.useId();
  const errId = `${id}-err`;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0, ...s }}>
      {label && <label htmlFor={id} style={{ fontSize: 12, color: C.dim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700 }}>{label}</label>}
      <input id={id} maxLength={maxLength ?? ((p.type === undefined || p.type === "text" || p.type === "search") ? 500 : undefined)} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined}
        {...(p.type === "date" ? { lang: localeAtual(idiomaInput), title: p.title || trInput("comum.mostrar_seletor_datas"), "aria-label": p["aria-label"] || (label ? `${label} (${trInput("comum.data_dia_mes_ano")})` : trInput("comum.data_dia_mes_ano")) }
          : p.type === "time" ? { lang: localeAtual(idiomaInput), title: p.title || trInput("comum.mostrar_seletor_horas"), "aria-label": p["aria-label"] || (label ? `${label} (${trInput("comum.hora_minuto")})` : trInput("comum.hora_minuto")) } : {})}
        {...p} style={{ background: C.surf2, border: `1px solid ${error ? C.loss : C.border}`, borderRadius: 8, padding: "9px 12px", minHeight: 44, color: C.cream, fontFamily: "inherit", fontSize: 14, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
      {error && <span id={errId} role="alert" style={{ color: C.loss, fontSize: 13 }}>{error}</span>}
    </div>
  );
}
export function Select({ label, children, error, style: s = {}, ...p }) {
  const id = React.useId();
  const errId = `${id}-err`;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0, ...s }}>
      {label && <label htmlFor={id} style={{ fontSize: 12, color: C.dim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700 }}>{label}</label>}
      <select id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined}
        {...p} style={{ background: C.surf2, border: `1px solid ${error ? C.loss : C.border}`, borderRadius: 8, padding: "9px 12px", minHeight: 44, color: C.cream, fontFamily: "inherit", fontSize: 14, width: "100%", minWidth: 0, boxSizing: "border-box" }}>
        {children}
      </select>
      {error && <span id={errId} role="alert" style={{ color: C.loss, fontSize: 13 }}>{error}</span>}
    </div>
  );
}
export function Spinner() {
  const { t } = useIdioma();
  return (
    <div role="status" aria-label={t("geral.carregando")} style={{ display: "flex", justifyContent: "center", alignItems: "center", padding: 60 }}>
      <div style={{ width: 36, height: 36, border: `3px solid ${C.border}`, borderTop: `3px solid ${C.gold}`, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
export function Toast({ msg, type, onClose }) {
  const { t } = useIdioma();
  if (!msg) return null;
  const cor = type === "error" ? C.loss : C.win;
  return (
    <div role={type === "error" ? "alert" : "status"} aria-live={type === "error" ? "assertive" : "polite"} className="ndc-toast"
      style={{ position: "fixed", bottom: "calc(24px + env(safe-area-inset-bottom))", right: 16, left: 16, margin: "0 0 0 auto", maxWidth: 480, width: "fit-content",
        background: C.surf2, border: `1px solid ${cor}`, borderRadius: 10, padding: "12px 16px", color: cor,
        fontWeight: 700, fontSize: 14, zIndex: 9999, boxShadow: "0 4px 20px #00000088",
        display: "flex", alignItems: "center", gap: 12 }}>
      <style>{`@media (max-width:768px), (max-height:600px) and (orientation:landscape){.ndc-toast{bottom:calc(88px + env(safe-area-inset-bottom)) !important;}}`}</style>
      <span>{type === "error" ? "❌" : "✅"} {msg}</span>
      {onClose && (
        <button onClick={onClose} aria-label={t("comum.fechar_aviso")}
          style={{ background: "none", border: "none", color: C.dim, fontSize: 16, cursor: "pointer", padding: 4, lineHeight: 1, flexShrink: 0, minWidth: 44, minHeight: 44 }}>
          ✕
        </button>
      )}
    </div>
  );
}
export function Modal({ title, children, onClose, size = "md", bloqueado = false }) {
  const { t } = useIdioma();
  const ref = React.useRef(null);
  const titleId = React.useId();
  const larguras = { sm: 420, md: 560, lg: 760 };
  // v1.77: fechar não perde alteração em silêncio. Campo mexido e
  // diferente do valor ao focar pela 1ª vez = sujo; fechar pede
  // confirmação dentro do próprio modal. bloqueado (salvando) nem fecha.
  const fotoRef = React.useRef(null);
  const mexeuRef = React.useRef(false);
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  // v1.111: switch role=switch entra no snapshot (aria-checked);
  // antes mexer em permissao e fechar descartava sem perguntar.
  // v1.112 (B-T6): snapshot por chave estavel do campo; campo que
  // aparece depois (async/condicional) nao gera descarte falso.
  const lerCampos = () => Object.fromEntries([...(ref.current?.querySelectorAll("input, select, textarea, [role=\"switch\"]") || [])]
    .filter(el => el.type !== "search" && !el.dataset.semGuarda)
    .map((el, i) => [el.name || el.id || el.getAttribute("aria-label") || `campo-${i}`,
      el.getAttribute("role") === "switch" ? String(el.getAttribute("aria-checked"))
      : el.type === "checkbox" || el.type === "radio" ? String(el.checked) : String(el.value ?? "")]));
  const mudouDesdeFoto = () => {
    if (!fotoRef.current) return false;
    const agora = lerCampos();
    if (!Object.keys(fotoRef.current).length) return Object.keys(agora).length > 0;
    return Object.entries(fotoRef.current).some(([k, v]) => k in agora && agora[k] !== v);
  };
  // v1.112 (B-T5): Enter num campo submete pelo botao primario do
  // modal (nunca danger/secundario, nunca em textarea/select).
  const enterSubmete = (e) => {
    if (e.key !== "Enter" || bloqueado || confirmarDescarte) return;
    const alvo = e.target;
    if (!alvo || alvo.tagName !== "INPUT" || ["checkbox","radio","file","search"].includes(alvo.type)) return;
    const botoes = [...(ref.current?.querySelectorAll('button[data-variant="primary"]:not([disabled])') || [])];
    if (!botoes.length) return;
    e.preventDefault();
    botoes[botoes.length - 1].click();
  };
  const tentarFechar = () => {
    if (bloqueado) return;
    if (mexeuRef.current && mudouDesdeFoto()) {
      setConfirmarDescarte(true);
      return;
    }
    onClose();
  };
  // v1.69: foco inicial, armadilha de Tab, Escape e devolução de foco.
  useModalAcessivel(ref, tentarFechar);

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) tentarFechar(); }} className="ndc-modal-overlay"
      style={{ position: "fixed", inset: 0, background: "#00000088", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 500, padding: 24 }}>
      <style>{`
        @media(max-width:768px){
          .ndc-modal-card{ max-width:92vw !important; width:100% !important; max-height:90dvh !important; }
          .ndc-modal-overlay{ padding:12px !important; }
          .ndc-modal-fechar{min-width:44px; min-height:44px;}
        }
      `}</style>
      <Card className="ndc-modal-card" style={{ width: "100%", maxWidth: larguras[size] || 560, maxHeight: "90vh", overflowY: "auto" }}>
        <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} style={{ outline: "none" }} className="ndc-modal-card-inner"
          onFocusCapture={() => { if (!fotoRef.current) fotoRef.current = lerCampos(); }}
          onClickCapture={(e) => { if (e.target.closest?.('[role="switch"]') || (e.target.type === "checkbox" || e.target.type === "radio")) mexeuRef.current = true; }}
          onKeyDownCapture={enterSubmete}
          onInputCapture={() => { mexeuRef.current = true; }}
          onChangeCapture={() => { mexeuRef.current = true; }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: `1px solid ${C.border}` }}>
            <span id={titleId} style={{ fontWeight: 700, fontSize: 16, textTransform: "uppercase", letterSpacing: "0.06em" }}>{title}</span>
            <button className="ndc-modal-fechar" onClick={tentarFechar} disabled={bloqueado} aria-label={t("comum.fechar")} style={{ background: "none", border: "none", color: C.dim, fontSize: 20, cursor: bloqueado ? "not-allowed" : "pointer", lineHeight: 1, padding: 8, margin: -8 }}>✕</button>
          </div>
          <div style={{ padding: 20 }}>
            {confirmarDescarte && (
              <div role="alert" style={{ background: "#E5393522", border: "1px solid #E5393555", borderRadius: 8, padding: "12px 16px", marginBottom: 16 }}>
                <div style={{ color: "#FF9E94", fontWeight: 700, marginBottom: 10 }}>⚠️ {t("comum.descartar_alteracoes")}</div>
                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
                  <Btn variant="secondary" onClick={() => setConfirmarDescarte(false)}>{t("comum.continuar_editando")}</Btn>
                  <Btn variant="danger" onClick={() => { setConfirmarDescarte(false); onClose(); }}>{t("comum.descartar")}</Btn>
                </div>
              </div>
            )}
            {children}
          </div>
        </div>
      </Card>
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState(null);
  const timerRef = React.useRef(null);
  const close = () => { if (timerRef.current) clearTimeout(timerRef.current); setToast(null); };
  const show = (msg, type = "success") => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ msg, type });
    // Erros ficam mais tempo; mensagens longas ganham tempo proporcional à leitura.
    const base = type === "error" ? 7000 : 4000;
    const leitura = String(msg || "").length * 60;
    const dur = Math.min(base + leitura, type === "error" ? 16000 : 9000);
    timerRef.current = setTimeout(() => setToast(null), dur);
  };
  return { toast, show, close };
}

// ── Confirmação estilizada: substitui o window.confirm() nativo ──
// Uso: const { confirmar, dialogo } = useConfirm();  →  renderize {dialogo} no JSX
//      if (!(await confirmar("Remover?", { perigoso:true, textoOk:"Remover" }))) return;
export function useConfirm() {
  const { t } = useIdioma();
  const [estado, setEstado] = useState(null); // { msg, resolve, titulo?, perigoso?, textoOk? }
  const estadoRef = React.useRef(null);
  // v1.77: segunda confirmação resolve a anterior com false — nenhuma
  // Promise fica pendurada esperando um diálogo que já foi trocado.
  const confirmar = (msg, opts = {}) => new Promise((resolve) => {
    estadoRef.current?.resolve(false);
    const novo = { msg, resolve, ...opts };
    estadoRef.current = novo;
    setEstado(novo);
  });
  const responder = (ok) => {
    const e = estadoRef.current;
    estadoRef.current = null;
    setEstado(null);
    e?.resolve(ok);
  };
  React.useEffect(() => () => { estadoRef.current?.resolve(false); estadoRef.current = null; }, []);

  const dialogo = estado ? (
    <Modal title={estado.titulo || t("comum.confirmar")} onClose={() => responder(false)} size="sm">
      <div style={{ fontSize: 14, color: C.cream, whiteSpace: "pre-line", marginBottom: 20, lineHeight: 1.5 }}>
        {estado.msg}
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="secondary" onClick={() => responder(false)}>{t("comum.cancelar")}</Btn>
        <Btn variant={estado.perigoso ? "danger" : "primary"} onClick={() => responder(true)}>
          {estado.textoOk || t("comum.confirmar")}
        </Btn>
      </div>
    </Modal>
  ) : null;
  return { confirmar, dialogo };
}

// ── Menu "⋯" para ações secundárias (evita fileiras com 8 botões) ──
export function MenuAcoes({ acoes }) {
  const { t } = useIdioma();
  const [aberto, setAberto] = useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!aberto) return;
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    const esc = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const itens = (acoes || []).filter(Boolean);
  if (!itens.length) return null;
  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button onClick={() => setAberto(v => !v)} aria-label={t("comum.mais_acoes")} aria-expanded={aberto} aria-haspopup="menu"
        style={{ background: aberto ? C.surf2 : "none", border: `1px solid ${C.border}`, borderRadius: 8, color: C.cream,
          fontFamily: "inherit", fontSize: 16, fontWeight: 800, padding: "5px 12px", cursor: "pointer", lineHeight: 1 }}>
        ⋯
      </button>
      {aberto && (
        <div role="menu" style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", background: C.surf2,
          border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: "0 8px 24px #00000088", zIndex: 200,
          minWidth: 190, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          {itens.map((a, i) => (
            <button key={i} role="menuitem" onClick={() => { setAberto(false); a.onClick(); }}
              style={{ background: "none", border: "none", borderTop: i > 0 ? `1px solid ${C.border}55` : "none",
                color: a.perigoso ? C.loss : C.cream, fontFamily: "inherit", fontSize: 13, fontWeight: 700,
                padding: "11px 16px", cursor: "pointer", textAlign: "left", whiteSpace: "nowrap" }}>
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const _leiturasFalhadas = new Set();
export function _avisarLeitura() { try { window.dispatchEvent(new CustomEvent("ndc-erro-leitura")); } catch(e) {} }
export function useQuery(fetcher, deps = []) {
  // v1.82: dado carrega a geração (identidade do load = dependências)
  // que o produziu. Trocar time/temporada/mês aposenta o dado anterior
  // já no render — ele nunca aparece como se fosse do novo — e reload
  // durante leitura em curso NÃO é ignorado: dispara leitura nova e
  // só a última geração escreve (resposta antiga que chega depois é
  // descartada pelo _seq). Erro de reload não zera dado da MESMA
  // geração (erro nunca vira vazio/zerado).
  const [estado, setEstado]   = useState({ chave: null, data: null });
  const [loading, setLoading] = useState(true);
  const [erroEstado, setErroEstado] = useState({ chave: null, msg: null });
  const _seq = useRef(0);
  const load = useCallback(() => {
    const seq = ++_seq.current;
    setLoading(true); setErroEstado({ chave: load, msg: null });
    return (async () => {
      try {
        const r = await fetcher();
        if (_seq.current === seq) { setEstado({ chave: load, data: r }); _leiturasFalhadas.delete(load); _avisarLeitura(); }
        return r;
      } catch (e) {
        if (_seq.current === seq) {
          // geração concluiu com erro: dado da MESMA geração fica,
          // de geração anterior não ressuscita como atual
          setEstado(prev => ({ chave: load, data: prev.chave === load ? prev.data : null }));
          setErroEstado({ chave: load, msg: e.message }); _leiturasFalhadas.add(load); _avisarLeitura();
        }
        return null;
      } finally {
        if (_seq.current === seq) setLoading(false);
      }
    })();
  }, deps);
  const data = estado.chave === load ? estado.data : null;
  const carregando = loading || estado.chave !== load;
  const error = erroEstado.chave === load ? erroEstado.msg : null;
  // Troca de dependência (ex.: outro time) limpa: dado do anterior não
  // pode aparecer como se fosse do novo.
  useEffect(() => { load(); }, [load]);
  // Troca de dependência aposenta a leitura anterior: se ela tinha
  // falhado, sai do banner global — senão o aviso fica preso para
  // sempre e o "tentar de novo" repete a consulta velha (v1.80.0).
  useEffect(() => () => { if (_leiturasFalhadas.delete(load)) _avisarLeitura(); }, [load]);
  useEffect(() => () => { _leiturasFalhadas.delete(load); }, [load]);
  return { data, loading: carregando, refreshing: carregando && data !== null, error, reload: load };
}
export function ErroLeitura({ onRetry }) {
  const { t } = useIdioma();
  return (
    <div role="alert" style={{ background:"#E5393522", border:"1px solid #E5393555", borderRadius:12, padding:"18px 20px", display:"flex", flexDirection:"column", gap:12, alignItems:"flex-start" }}>
      <div style={{ color:"#FF9E94", fontWeight:700 }}>⚠️ {t("comum.erro_leitura")}</div>
      {onRetry && <Btn onClick={onRetry}>{t("link.tentar_novo")}</Btn>}
    </div>
  );
}
export function AvisoErroLeitura() {
  const { t } = useIdioma();
  const [, setTick] = useState(0);
  useEffect(() => {
    const h = () => setTick(x => x + 1);
    window.addEventListener("ndc-erro-leitura", h);
    return () => window.removeEventListener("ndc-erro-leitura", h);
  }, []);
  if (_leiturasFalhadas.size === 0) return null;
  return (
    <div role="alert" style={{ position:"fixed", top:12, left:12, right:12, zIndex:10000, margin:"0 auto", maxWidth:720,
      background:"#3D1414", border:"1px solid #E53935", borderRadius:12, padding:"12px 16px",
      display:"flex", gap:12, alignItems:"center", justifyContent:"space-between", boxShadow:"0 8px 30px #00000088" }}>
      <span style={{ color:"#FFCDD2", fontSize:13, fontWeight:700 }}>⚠️ {t("comum.erro_leitura")}</span>
      <Btn onClick={() => { [..._leiturasFalhadas].forEach(fn => fn()); }} style={{ flexShrink:0 }}>{t("link.tentar_novo")}</Btn>
    </div>
  );
}

export const _semAcento = (s) => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Nome comparável: sem acento/caixa/espaço repetido ("Futebol  de Campo" = "futebol de campo").
export const nomeNormalizado = (s) => _semAcento(s).trim().replace(/\s+/g, " ");
// Tipos sem duplicar por nome normalizado (+ turma fechada é outro tipo).
// Entre duplicados, fica o que TEM posições (o órfão sem posições era o que
// aparecia primeiro no cadastro e deixava o time sem posição nenhuma);
// empate: mais posições, depois menor id. qtdPosicoes: {id_tipo_time: n}.
export function tiposSemDuplicar(tipos, qtdPosicoes) {
  const porChave = new Map();
  (tipos||[]).forEach(tp => {
    const chave = nomeNormalizado(tp.descricao) + "|" + (tp.eh_turma_fechada ? "turma" : "normal");
    const atual = porChave.get(chave);
    const qtd = (qtdPosicoes||{})[tp.id_tipo_time] || 0;
    const qtdAtual = atual ? ((qtdPosicoes||{})[atual.id_tipo_time] || 0) : -1;
    if (!atual || qtd > qtdAtual || (qtd === qtdAtual && tp.id_tipo_time < atual.id_tipo_time)) porChave.set(chave, tp);
  });
  return [...porChave.values()].sort((a,b) => String(a.descricao).localeCompare(String(b.descricao), "pt-BR"));
}

// Posições: a mesclagem de duplicadas (SQL v1.42.1) inativa a duplicada e
// renomeia para "Goleiro (duplicada mesclada em #1)". Nenhuma lista de seleção
// pode mostrar isso: só posição ativa, nome limpo e uma por nome. Se o grupo
// só tiver mescladas (canônica sumiu/inativou), entra UMA representante com o
// nome limpo para a posição não desaparecer da tela até o SQL da v1.42.2
// reativar a canônica e migrar as referências.
export const RE_POSICAO_MESCLADA = /\s*\(duplicad[ao] mesclad[ao] em #\d+\)\s*$/i;
export function nomePosicaoLimpo(nome) {
  let n = String(nome || "").trim();
  while (RE_POSICAO_MESCLADA.test(n)) n = n.replace(RE_POSICAO_MESCLADA, "").trim();
  return n;
}
export function posicaoMesclada(pos) { return RE_POSICAO_MESCLADA.test(String(pos?.nome || "")); }
// Nome padrão conhecido (banco em PT) -> chave; exibição traduzida, dado intacto.
export const POSICAO_NOME_KEY = {
  "goleiro":"posicao.goleiro", "defesa":"posicao.defesa", "meio":"posicao.meio",
  "meio-campo":"posicao.meio_campo", "meio campo":"posicao.meio_campo", "ataque":"posicao.ataque",
  "lateral direito":"posicao.lateral_direito", "lateral esquerdo":"posicao.lateral_esquerdo",
  "zagueiro":"posicao.zagueiro", "volante":"posicao.volante", "meia":"posicao.meia",
  "meia central":"posicao.meia_central", "meia direito":"posicao.meia_direito",
  "meia esquerdo":"posicao.meia_esquerdo", "meia atacante":"posicao.meia_atacante",
  "ponta direita":"posicao.ponta_direita", "ponta esquerda":"posicao.ponta_esquerda",
  "centroavante":"posicao.centroavante", "atacante":"posicao.atacante",
  "fixo":"posicao.fixo", "ala":"posicao.ala", "ala direita":"posicao.ala_direita",
  "ala esquerda":"posicao.ala_esquerda", "pivo":"posicao.pivo",
};
export function nomePosicaoExibicao(t, nome) {
  const limpo = nomePosicaoLimpo(nome);
  const chave = POSICAO_NOME_KEY[nomeNormalizado(limpo)];
  return chave ? t(chave) : limpo;
}
// Descrição do grupo (linha do gol/defensiva/meio/ofensiva) e sigla padrão
// conhecida (GOL, ZAG, VOL...) -> exibição traduzida, dado do banco intacto.
export const POSICAO_DESCRICAO_KEY = {
  "linha do gol":"posicao.grupo_gol", "linha defensiva":"posicao.grupo_defensiva",
  "linha de meio":"posicao.grupo_meio", "linha do meio":"posicao.grupo_meio",
  "linha de meio-campo":"posicao.grupo_meio", "linha ofensiva":"posicao.grupo_ofensiva",
  "gol":"posicao.sigla_goleiro", "ld":"posicao.sigla_lateral_direito",
  "le":"posicao.sigla_lateral_esquerdo", "zag":"posicao.sigla_zagueiro",
  "vol":"posicao.sigla_volante", "mc":"posicao.sigla_meia_central",
  "md":"posicao.sigla_meia_direito", "me":"posicao.sigla_meia_esquerdo",
  "mei":"posicao.sigla_meia_atacante", "pd":"posicao.sigla_ponta_direita",
  "pe":"posicao.sigla_ponta_esquerda", "ca":"posicao.sigla_centroavante",
  "ata":"posicao.sigla_atacante", "fix":"posicao.sigla_fixo",
  "ala":"posicao.sigla_ala", "ald":"posicao.sigla_ala_direita",
  "ale":"posicao.sigla_ala_esquerda", "piv":"posicao.sigla_pivo",
  "def":"posicao.sigla_defesa", "ataque":"posicao.sigla_ataque",
};
export function descricaoPosicaoExibicao(t, descricao) {
  const limpa = String(descricao || "").trim();
  const chave = POSICAO_DESCRICAO_KEY[nomeNormalizado(limpa)];
  return chave ? t(chave) : limpa;
}
// Tipo de movimento padrão conhecido (criado pelo sistema) -> exibição
// traduzida; nome customizado do time continua como está no banco.
export const TIPO_MOV_NOME_KEY = {
  "mensalidade":"fin.tipo_mensalidade", "venda de cartoes":"fin.tipo_venda_cartoes",
  "doacao":"fin.tipo_doacao", "patrocinio":"fin.tipo_patrocinio", "rifa":"fin.tipo_rifa",
  "venda alimentos/bebidas":"fin.tipo_venda_alimentos_bebidas",
  "venda de alimentos/bebidas":"fin.tipo_venda_alimentos_bebidas",
  "venda alimentos e bebidas":"fin.tipo_venda_alimentos_bebidas",
  "venda de alimentos e bebidas":"fin.tipo_venda_alimentos_bebidas",
  "aluguel campo":"fin.tipo_aluguel_campo", "aluguel do campo":"fin.tipo_aluguel_campo",
  "aluguel de campo":"fin.tipo_aluguel_campo", "aluguel quadra":"fin.tipo_aluguel_campo",
  "aluguel onibus":"fin.tipo_aluguel_onibus", "aluguel de onibus":"fin.tipo_aluguel_onibus",
  "aluguel do onibus":"fin.tipo_aluguel_onibus",
  "gasolina/transporte":"fin.tipo_gasolina_transporte", "gasolina":"fin.tipo_gasolina_transporte",
  "transporte":"fin.tipo_gasolina_transporte", "gasolina e transporte":"fin.tipo_gasolina_transporte",
  "transporte/gasolina":"fin.tipo_gasolina_transporte", "combustivel":"fin.tipo_gasolina_transporte",
  "combustivel/transporte":"fin.tipo_gasolina_transporte", "transporte/combustivel":"fin.tipo_gasolina_transporte",
  "gasolina/combustivel":"fin.tipo_gasolina_transporte",
  "lavagem uniforme":"fin.tipo_lavagem_uniforme", "lavagem de uniforme":"fin.tipo_lavagem_uniforme",
  "lavagem dos uniformes":"fin.tipo_lavagem_uniforme", "lavagem coletes":"fin.tipo_lavagem_uniforme",
  "lavagem de coletes":"fin.tipo_lavagem_uniforme",
  "material esportivo":"fin.tipo_material_esportivo",
  "pagamento juiz":"fin.tipo_pagamento_juiz", "pagamento do juiz":"fin.tipo_pagamento_juiz",
  "pagamento de juiz":"fin.tipo_pagamento_juiz", "pagamento arbitro":"fin.tipo_pagamento_juiz",
  "pagamento do arbitro":"fin.tipo_pagamento_juiz", "arbitragem":"fin.tipo_pagamento_juiz",
  "premiacao":"fin.tipo_premiacao",
};
export function nomeTipoMovExibicao(t, nome) {
  if (!nome) return nome;
  const chave = TIPO_MOV_NOME_KEY[nomeNormalizado(nome).replace(/\s*\/\s*/g, "/")];
  return chave ? t(chave) : nome;
}
// Nome do mês no idioma atual (longo ou curto), sem mudar a data.
export function nomeMes(idioma, mes, formato) {
  try {
    const txt = new Intl.DateTimeFormat(localeAtual(idioma), { month: formato || "long", timeZone: "UTC" })
      .format(new Date(Date.UTC(2024, mes - 1, 1)));
    return (txt.charAt(0).toUpperCase() + txt.slice(1)).replace(/\.$/, "");
  } catch (e) { return String(mes); }
}
export function posicoesSelecionaveis(lista) {
  const todas = (lista || []).filter(pos => pos && nomePosicaoLimpo(pos.nome));
  const idsPai = new Set(todas.filter(pos => pos.id_posicao_pai).map(pos => pos.id_posicao_pai));
  const grupos = new Map();
  todas.forEach(pos => {
    const chave = nomeNormalizado(nomePosicaoLimpo(pos.nome));
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(pos);
  });
  const escolhidas = [];
  grupos.forEach(grupo => {
    const ordenado = [...grupo].sort((a, b) => {
      const nota = (x) => (!x.data_fim && !posicaoMesclada(x)) ? 0 : (!posicaoMesclada(x) ? 1 : 2);
      if (nota(a) !== nota(b)) return nota(a) - nota(b);
      const paiA = idsPai.has(a.id_posicao) ? 0 : 1, paiB = idsPai.has(b.id_posicao) ? 0 : 1;
      if (paiA !== paiB) return paiA - paiB;
      const ordA = a.ordem ?? 999, ordB = b.ordem ?? 999;
      if (ordA !== ordB) return ordA - ordB;
      return (a.id_posicao || 0) - (b.id_posicao || 0);
    });
    const esc = ordenado[0];
    // Inativa comum (sem mescla no grupo) não é selecionável.
    if (esc.data_fim && !grupo.some(posicaoMesclada)) return;
    escolhidas.push({ ...esc, nome: nomePosicaoLimpo(esc.nome) });
  });
  // Filha cujo pai era a duplicada mesclada passa a apontar para a representante.
  const porId = new Map(todas.map(pos => [pos.id_posicao, pos]));
  const repPorChave = new Map(escolhidas.map(pos => [nomeNormalizado(pos.nome), pos]));
  return escolhidas.map(pos => {
    if (!pos.id_posicao_pai || escolhidas.some(x => x.id_posicao === pos.id_posicao_pai)) return pos;
    const pai = porId.get(pos.id_posicao_pai);
    const rep = pai ? repPorChave.get(nomeNormalizado(nomePosicaoLimpo(pai.nome))) : null;
    return { ...pos, id_posicao_pai: rep && rep.id_posicao !== pos.id_posicao ? rep.id_posicao : null };
  }).sort((a, b) => ((a.ordem ?? 999) - (b.ordem ?? 999)) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
}
// Tela de consulta: só ativas de verdade (mesclada/inativa nem como representante).
export function posicoesSomenteAtivas(lista) { return posicoesSelecionaveis(lista).filter(pos => !pos.data_fim); }
// Erro do caixa em português claro, sem código/constraint crus para o gestor.
export function erroCaixaAmigavel(e, t) {
  const m = String(e?.detalheCru || e?.message || e || "");
  if (/23514|movimento_caixa_origem_check/.test(m)) return t("fin.erro_caixa_sql");
  if (/23503|foreign key/i.test(m)) return t("fin.erro_caixa_tipo");
  if (/row-level security|42501|permission denied/i.test(m)) return t("fin.erro_caixa_permissao");
  return t("fin.erro_caixa_generico");
}
export function fmtData(ts) { return fmtDataParede(ts); }
export function fmtHora(ts) { return fmtHoraParede(ts); }
export function resultado(p) {
  if (p.cancelada === "S")      return { label: traduzirSalvo("jogos.res_cancelado"), cor: C.dim };
  if (p.gols_marcados === null || p.gols_marcados === undefined) return { label: traduzirSalvo("jogos.res_pendente"),  cor: C.dim };
  if (p.gols_marcados > p.gols_sofridos) return { label: traduzirSalvo("jogos.res_vitoria"), cor: C.win };
  if (p.gols_marcados < p.gols_sofridos) return { label: traduzirSalvo("jogos.res_derrota"), cor: C.loss };
  return { label: traduzirSalvo("jogos.res_empate"), cor: C.draw };
}
export function Badge({ label, cor }) {
  return <span style={{ background: cor+"22", color: cor, border:`1px solid ${cor}55`, borderRadius:6, padding:"2px 8px", fontSize:12, fontWeight:700, textTransform:"uppercase" }}>{label}</span>;
}

// ── LOGIN ─────────────────────────────────────────────────────
// Bloco de avaliações no login do admin (mesmo conceito do público).
// Só aparece com 3+ aprovadas. Reutiliza o padrão de exibição.
export function BlocoAvaliacoesLogin() {
  const { t, idioma } = useIdioma();
  const { data: avals, error: erroAvals, reload: reloadAvals } = useQuery(
    () => api.get(`avaliacao_publica?select=id,nota,texto,publicar_identidade,nome_exibicao,nome_time,escudo_url,criado_em&order=criado_em.desc,id.desc`),
    []
  );
  const [verTodas, setVerTodas] = useState(false);
  const lista = avals || [];
  if (erroAvals && lista.length < 3) return (
    <div role="alert" style={{ width:"100%", maxWidth:760, margin:"26px auto 0", textAlign:"center", color:C.dim, fontSize:13 }}>
      {t("aval.erro_carregar")}{" "}
      <button onClick={() => reloadAvals && reloadAvals()} style={{ background:"none", border:"none", color:C.gold, fontFamily:"inherit", fontWeight:800, cursor:"pointer", textDecoration:"underline" }}>{t("shell.tentar_de_novo")}</button>
    </div>
  );
  if (lista.length < 3) return null;

  const mediaNum = lista.reduce((s, a) => s + a.nota, 0) / lista.length;
  const media = mediaNum.toLocaleString(localeAtual(idioma), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const mostrar = verTodas ? lista.slice(0, 30) : lista.slice(0, 3);
  const estrelas = (n) => "★".repeat(n) + "☆".repeat(5 - n);
  function tempoRel(iso) {
    const d = new Date(iso), dias = Math.floor((new Date() - d) / 86400000);
    if (dias === 0) return t("aval.hoje");
    if (dias === 1) return t("aval.ha_1_dia");
    if (dias < 30) return t("aval.ha_dias", { n: dias });
    return d.toLocaleDateString(localeNerd(), { month: "short", year: "numeric" });
  }

  return (
    <div style={{ width:"100%", maxWidth:760, margin:"26px auto 0", background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.border}`, borderRadius:16, padding:"28px 24px" }}>
      <div style={{ fontSize:21, fontWeight:800, color:C.cream, textAlign:"center", marginBottom:18 }}>{t("aval.titulo")} 💬</div>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:16, marginBottom:22, paddingBottom:18, borderBottom:`1px solid ${C.border}` }}>
        <div style={{ fontSize:52, fontWeight:900, color:C.gold, lineHeight:1 }}>{media}</div>
        <div>
          <div role="img" aria-label={t("avaliar.nota_aria", { n: Math.round(mediaNum) })} style={{ fontSize:24, color:C.gold, letterSpacing:2 }}>{estrelas(Math.round(mediaNum))}</div>
          <div style={{ fontSize:13, color:C.dim, marginTop:3 }}>{lista.length} {t("aval.count")}</div>
        </div>
      </div>
      {mostrar.map(av => {
        const escudo = av.escudo_url;
        return (
          <div key={av.id} style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 18px", marginBottom:12 }}>
            <div role="img" aria-label={t("avaliar.nota_aria", { n: av.nota })} style={{ fontSize:16, color:C.gold, letterSpacing:1, marginBottom:9 }}>{estrelas(av.nota)}</div>
            <div style={{ fontSize:14, color:C.cream, lineHeight:1.55, marginBottom:12 }}>"{av.texto}"</div>
            <div style={{ display:"flex", alignItems:"center", gap:11 }}>
              {av.publicar_identidade && escudo
                ? <img src={escudo} alt="" style={{ width:40, height:40, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}`, flexShrink:0 }} onError={e=>{e.currentTarget.style.display="none";}}/>
                : <div style={{ width:40, height:40, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.dim}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, fontWeight:900, color:C.cream, flexShrink:0 }}>{av.publicar_identidade ? (av.nome_time?.[0]||"?").toUpperCase() : "?"}</div>}
              <div style={{ flex:1 }}>
                <div style={{ fontSize:14, fontWeight:800, color:C.cream }}>{av.publicar_identidade ? (av.nome_exibicao || t("aval.gestor")) : t("aval.gestor_amador")}</div>
                <div style={{ fontSize:13, color:C.dim }}>{av.publicar_identidade ? (av.nome_time || "") : t("aval.identidade_oculta")}</div>
              </div>
              <div style={{ fontSize:13, color:C.dim, whiteSpace:"nowrap" }}>{tempoRel(av.criado_em)}</div>
            </div>
          </div>
        );
      })}
      {lista.length > 3 && !verTodas && (
        <div style={{ textAlign:"center", marginTop:8 }}>
          <button onClick={() => setVerTodas(true)}
            style={{ background:"none", border:`1px solid ${C.gold}`, color:C.gold, borderRadius:10, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"12px 28px", cursor:"pointer" }}>
            {t("aval.ver_todas")} {lista.length} {t("aval.count")}
          </button>
        </div>
      )}
    </div>
  );
}

// Vitrine de captação — CÓPIA FIEL da seção do app público (mesmos 5 recursos
// com miniaturas clicáveis, lightbox, preço e botões). Usada na tela de login
// do admin, para quem cai no /admin sem ter visto o público.
export function VitrineCaptacao() {
  const { t } = useIdioma();
  const [imgAmpliada, setImgAmpliada] = useState(null);
  const refLightbox = React.useRef(null);
  useModalAcessivel(refLightbox, () => setImgAmpliada(null), !!imgAmpliada);
  return (
    <div style={{ width:"100%", maxWidth:820, margin:"32px auto 0" }}>
      <div style={{ marginBottom:24, background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.border}`, borderRadius:16, padding:"32px 28px", textAlign:"center" }}>
        <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:10, lineHeight:1.3 }}>
          {t("home.hero.titulo")}
        </div>
        <div style={{ fontSize:14, color:C.dim, marginBottom:28, maxWidth:560, margin:"0 auto 28px", lineHeight:1.6 }}>
          {t("login.vitrine_desc")}
        </div>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(125px, 1fr))", gap:14, marginBottom:30, maxWidth:760, marginLeft:"auto", marginRight:"auto" }}>
          {[
            ["📅", t("home.hero.item1_tit"), t("home.hero.item1_desc"), null],
            ["📋", t("home.hero.item2_tit"), t("home.hero.item2_desc"), "/recurso-presenca.webp"],
            ["💰", t("home.hero.item3_tit"), t("home.hero.item3_desc"), "/recurso-financeiro.webp"],
            ["🎟️", t("home.hero.item4_tit"), t("home.hero.item4_desc"), null],
            ["🔒", t("home.hero.item5_tit"), t("home.hero.item5_desc"), "/recurso-privacidade.webp"],
          ].map(([ic, tit, desc, img]) => (
            <div key={tit} style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:12, padding:"18px 16px", textAlign:"left", display:"flex", flexDirection:"column", height:"100%" }}>
              <div style={{ fontSize:26, marginBottom:8 }}>{ic}</div>
              <div style={{ fontSize:14, fontWeight:800, color:C.gold, marginBottom:6 }}>{tit}</div>
              <div style={{ fontSize:13, color:C.dim, lineHeight:1.5, marginBottom:12, flex:1 }}>{desc}</div>
              <div role={img ? "button" : undefined} tabIndex={img ? 0 : undefined} aria-label={img ? `${tit} — ${t("home.hero.ampliar")}` : undefined}
                onClick={() => { if (img) setImgAmpliada({ src: img, titulo: tit }); }}
                onKeyDown={e => { if (img && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setImgAmpliada({ src: img, titulo: tit }); } }}
                onFocus={e => { e.currentTarget.style.outline = `2px solid ${C.gold}`; e.currentTarget.style.outlineOffset = "2px"; }}
                onBlur={e => { e.currentTarget.style.outline = "none"; }}
                style={{ position:"relative", borderRadius:8, overflow:"hidden", cursor: img ? "pointer" : "default", border:`1px solid ${C.border}`, aspectRatio:"16/10", background:C.surf2 }}>
                {img ? <img src={img} alt={tit} loading="lazy" decoding="async"
                  onError={e => { e.currentTarget.style.display="none"; e.currentTarget.nextSibling.style.display="flex"; }}
                  style={{ width:"100%", height:"100%", objectFit:"cover", display:"block" }}/> : null}
                <div style={{ display: img ? "none" : "flex", width:"100%", height:"100%", alignItems:"center", justifyContent:"center", flexDirection:"column", gap:4, color:C.dim, fontSize:12, textAlign:"center", padding:8 }}>
                  <span style={{ fontSize:22, opacity:0.6 }}>{ic}</span>
                  <span>{t("home.hero.img_em_breve")}</span>
                </div>
                {img && <div style={{ position:"absolute", bottom:6, right:6, background:"#000000aa", color:C.cream, fontSize:12, padding:"2px 7px", borderRadius:6 }}>{t("home.hero.ampliar")}</div>}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:5, marginBottom:8, flexWrap:"wrap" }}>
          <span style={{ fontSize:15, color:C.dim, marginRight:6 }}>{t("home.preco.pergunta")}</span>
          <span style={{ fontSize:30, fontWeight:900, color:C.cream }}>R$</span>
          <span style={{ fontSize:38, lineHeight:1 }} role="img" aria-label={t("login.zero")}>⚽</span>
          <span style={{ fontSize:30, fontWeight:900, color:C.cream }}>,00</span>
          <span style={{ fontSize:15, color:C.gold, fontWeight:800, marginLeft:6 }}>{t("home.preco.zero")}</span>
        </div>
        <div style={{ fontSize:13, color:C.dim, marginBottom:24 }}>{t("home.preco.legenda")}</div>

        <div style={{ display:"flex", gap:12, justifyContent:"center", flexWrap:"wrap" }}>
          <a href="/?cadastro=1" style={{ background:C.gold, border:"none", borderRadius:10, color:"#0B3D2E", fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"13px 28px", cursor:"pointer", textTransform:"uppercase", letterSpacing:"0.06em", boxShadow:`0 6px 20px ${C.gold}44`, textDecoration:"none", display:"inline-block" }}>
            {t("home.cta.principal")}
          </a>
          <a href="/conheca" style={{ background:"none", border:`1px solid ${C.gold}`, borderRadius:10, color:C.gold, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"13px 28px", cursor:"pointer", textTransform:"uppercase", letterSpacing:"0.06em", textDecoration:"none", display:"inline-block" }}>
            {t("home.cta.ver_tudo")}
          </a>
        </div>
      </div>

      {imgAmpliada && (
        <div ref={refLightbox} tabIndex={-1} role="dialog" aria-modal="true" aria-label={imgAmpliada.titulo} onClick={() => setImgAmpliada(null)}
          style={{ position:"fixed", inset:0, background:"#000000dd", zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", padding:20, cursor:"zoom-out", outline:"none" }}>
          <div style={{ maxWidth:"100%", maxHeight:"100%", textAlign:"center" }}>
            <div style={{ color:C.gold, fontSize:15, fontWeight:800, marginBottom:10 }}>{imgAmpliada.titulo}</div>
            <img src={imgAmpliada.src} alt={imgAmpliada.titulo} style={{ maxWidth:"100%", maxHeight:"80vh", borderRadius:10, border:`2px solid ${C.gold}` }}/>
            <div style={{ color:C.dim, fontSize:13, marginTop:10 }}>{t("login.toque_fechar")}</div>
            <button type="button" aria-label={t("comum.fechar")} onClick={() => setImgAmpliada(null)}
              style={{ marginTop:12, minWidth:44, minHeight:44, borderRadius:8, border:`1px solid ${C.gold}`, background:"none", color:C.gold, fontFamily:"inherit", fontWeight:800, cursor:"pointer" }}>✕</button>
          </div>
        </div>
      )}
    </div>
  );
}


// v1.55: admin criado com senha provisória só entra no painel depois de
// trocar a senha. A marca fica no vínculo (usuario_time.deve_trocar_senha)
// e só é baixada pela RPC depois que o Auth aceita a nova senha.
export function TrocarSenhaProvisoria({ onDone, onSair }) {
  const { t } = useIdioma();
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [senhaAceita, setSenhaAceita] = useState(false); // Auth ok, falta baixar a marca

  async function salvar() {
    setErro("");
    if (!senhaAceita) {
      if (nova.length < 10 || !/[A-Za-z]/.test(nova) || !/\d/.test(nova)) { setErro(t("login.troca_fraca")); return; }
      if (nova !== confirma) { setErro(t("login.troca_nao_coincidem")); return; }
    }
    setSalvando(true);
    let aceita = senhaAceita;
    try {
      if (!aceita) {
        const okTroca = await fetchComTimeoutECorpo(`${SUPABASE_URL}/auth/v1/user`, {
          method: "PUT",
          headers: { apikey: ANON, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({ password: nova }),
        }, async (r) => { if (r.text) await r.text().catch(() => ""); return r.ok; });
        if (!okTroca) throw new Error(t("login.troca_erro"));
        aceita = true; setSenhaAceita(true);
      }
      await api.post("rpc/senha_provisoria_trocada", {});
      onDone();
    } catch (e) {
      setErro(aceita ? t("login.troca_marca_erro") : ehErroRede(e) ? t(chaveErroAuth(e.message, 0)) : (e.message || t("login.troca_erro"))); // v1.92 idem upload
    } finally { setSalvando(false); }
  }

  return (
    <main id="conteudo" style={{ minHeight:"100dvh", background:C.bg, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"flex-start", padding:16, paddingTop:48, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
      <style>{`@media(max-width:768px){button{min-height:44px;} input{min-height:44px;box-sizing:border-box;}}`}</style>
      <div style={{ width:"100%", maxWidth:380, display:"flex", justifyContent:"flex-end", marginBottom:10 }}>
        <SeletorIdioma C={C}/>
      </div>
      <Card style={{ width:"100%", maxWidth:380, padding:"32px 24px" }}>
        <div style={{ textAlign:"center", marginBottom:20 }}>
          <div style={{ fontSize:40, marginBottom:10 }}>🔑</div>
          <div style={{ fontSize:21, fontWeight:800, color:C.cream, textTransform:"uppercase", letterSpacing:"0.06em" }}>{t("login.troca_titulo")}</div>
          <div style={{ fontSize:13, color:C.dim, marginTop:10, lineHeight:1.6 }}>{t("login.troca_texto")}</div>
        </div>
        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
          <Input label={t("login.troca_nova")} type="password" value={nova} onChange={e => setNova(e.target.value)} placeholder={t("login.troca_minimo")} autoComplete="new-password" disabled={senhaAceita} />
          <Input label={t("login.troca_confirmar")} type="password" value={confirma} onChange={e => setConfirma(e.target.value)} placeholder={t("login.troca_repita")} autoComplete="new-password" disabled={senhaAceita}
            onKeyDown={e => e.key === "Enter" && salvar()} />
          {erro && <div role="alert" style={{ color:C.loss, fontSize:13, textAlign:"center", lineHeight:1.5 }}>{erro}</div>}
          <Btn onClick={salvar} disabled={salvando} style={{ marginTop:4, padding:"12px" }}>
            {salvando ? t("comum.salvando") : senhaAceita ? t("login.troca_tentar_novo") : t("login.troca_botao")}
          </Btn>
          <button onClick={onSair} style={{ background:"none", border:"none", color:C.dim, fontSize:13, cursor:"pointer", fontFamily:"inherit", textDecoration:"underline" }}>
            {t("login.troca_sair")}
          </button>
        </div>
      </Card>
    </main>
  );
}

export function Login({ onLogin, aviso }) {
  const { t } = useIdioma();
  const [email, setEmail]   = useState("");
  const [senha, setSenha]   = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro]     = useState(aviso || "");
  const [loading, setLoading] = useState(false);
  const [modalRecuperar, setModalRecuperar] = useState(false);
  const [emailRec, setEmailRec] = useState("");
  const [enviandoRec, setEnviandoRec] = useState(false);
  const [msgRec, setMsgRec] = useState(null);

  async function handleLogin(emailArg, senhaArg) {
    const mail = typeof emailArg === "string" ? emailArg : email;
    const pass = typeof senhaArg === "string" ? senhaArg : senha;
    setErro(""); setLoading(true);
    let res;
    try {
      res = await sbAuth("token?grant_type=password", { email: mail, password: pass });
    } catch (e) {
      setErro(t("login.erro_servidor"));
      return;
    } finally {
      setLoading(false);
    }
    if (res.access_token) {
      SESSION_TOKEN = res.access_token;
      sessionStorage.setItem("ndc_token", res.access_token);
      if (res.refresh_token) { REFRESH_TOKEN = res.refresh_token; sessionStorage.setItem("ndc_refresh", res.refresh_token); }
      onLogin(res);
    }
    else setErro([400,401,422].includes(res._status) ? t("login.erro_credenciais") : t("login.erro_servidor"));
  }

  async function enviarRecuperacao() {
    setMsgRec(null);
    if (!emailRec || !emailRec.includes("@")) { setMsgRec({ tipo:"error", txt:t("login.email_invalido") }); return; }
    setEnviandoRec(true);
    try {
      // Dispara o e-mail de recuperação. O redirect_to leva o usuário de volta
      // à raiz do app, onde a tela de redefinição de senha assume.
      const resRec = await sbAuth("recover", { email: emailRec.trim().toLowerCase(), redirect_to: window.location.origin });
      if (!resRec._ok) throw new Error("recover");
      // O Supabase responde OK mesmo se o e-mail não existir (por segurança). Mensagem genérica.
      setMsgRec({ tipo:"ok", txt:t("login.recuperacao_enviada") });
    } catch (e) {
      setMsgRec({ tipo:"error", txt:t("login.recuperacao_erro") });
    } finally {
      setEnviandoRec(false);
    }
  }

  return (
    <main id="conteudo" style={{ minHeight: "100dvh", background: C.bg, display: "flex", flexDirection:"column", alignItems: "center", justifyContent: "flex-start", padding: 16, paddingTop:48, fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif" }}>
      <style>{`html,body{overflow-x:clip;max-width:100vw;} @media(max-width:768px){button{min-height:44px;} input,select,textarea{min-height:44px;max-width:100%;box-sizing:border-box;}}`}</style>
      <style>{`:focus-visible{outline:2px solid ${C.gold} !important;outline-offset:2px;border-radius:8px;}`}</style>
      <div style={{ width:"100%", maxWidth:380, display:"flex", justifyContent:"flex-end", marginBottom:10 }}>
        <SeletorIdioma C={C}/>
      </div>
      <Card style={{ width: "100%", maxWidth: 380, padding: "32px 24px" }}>
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ display:"inline-block", position:"relative", marginBottom:16 }}>
            <div style={{ position:"absolute", inset:-10, borderRadius:"50%",
              background:`radial-gradient(circle, ${C.gold}33 0%, transparent 70%)`,
              filter:"blur(8px)" }}/>
            <img src="/logo.webp" alt="Nerd do Campo"
              style={{ width:88, height:88, borderRadius:"50%", objectFit:"cover",
                border:`3px solid ${C.gold}`, position:"relative",
                boxShadow:`0 8px 28px ${C.gold}44` }}/>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: C.cream, textTransform: "uppercase", letterSpacing: "0.08em" }}>Nerd do Campo</div>
          <div style={{ fontSize: 13, color: C.gold, marginTop: 4, textTransform: "uppercase", letterSpacing: "0.12em" }}>{t("login.painel_admin")}</div>
        </div>
        <form onSubmit={e => { e.preventDefault(); handleLogin(); }} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Input label={t("login.email")} type="email" name="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@seutime.com" />
          <div style={{ position:"relative" }}>
            <Input label={t("login.senha")} type={mostrarSenha ? "text" : "password"} name="senha" autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)} placeholder="••••••••"
              style={{ width:"100%" }} />
            <button type="button" onClick={() => setMostrarSenha(v => !v)}
              aria-label={mostrarSenha ? t("login.ocultar_senha") : t("login.mostrar_senha")} title={mostrarSenha ? t("login.ocultar_senha") : t("login.mostrar_senha")}
              style={{ position:"absolute", right:2, bottom:0, background:"none", border:"none", cursor:"pointer", fontSize:17, padding:4, minWidth:44, minHeight:44, lineHeight:1, color:C.dim }}>
              {mostrarSenha ? "🧤" : "⚽"}
            </button>
          </div>
          {erro && <div role="alert" style={{ color: C.loss, fontSize: 13, textAlign: "center" }}>{erro}</div>}
          <Btn type="submit" disabled={loading} style={{ marginTop: 8, padding: "12px" }}>
            {loading ? t("login.entrando") : t("login.entrar")}
          </Btn>
          <button type="button" onClick={() => { setModalRecuperar(true); setEmailRec(email); setMsgRec(null); }}
            style={{ background:"none", border:"none", color:C.dim, fontSize:13, cursor:"pointer", fontFamily:"inherit", marginTop:4, textDecoration:"underline" }}>
            {t("login.esqueci_senha")}
          </button>
        </form>
        <div style={{ textAlign:"center", marginTop:24, fontSize:12, color:C.dim, letterSpacing:"0.08em" }}>
          ⚽ Designed by Caxpa Augsten
        </div>
      </Card>

      {/* Conta de demonstração: entra com um toque, sem digitar nada */}
      <div style={{ width:"100%", maxWidth:380, marginTop:14, border:`1px dashed ${C.gold}`, background:`${C.gold}12`, borderRadius:12, padding:"14px 16px" }}>
        <div style={{ fontSize:13, fontWeight:800, color:C.gold, marginBottom:5 }}>{t("login.demo_titulo")}</div>
        <div style={{ fontSize:13, color:C.cream, lineHeight:1.5, marginBottom:10 }}>
          {t("login.demo_texto")}
        </div>
        <div style={{fontSize:13,color:C.dim,lineHeight:1.5,marginBottom:10}}>{t("login.demo_um_toque")}</div>
        <button onClick={() => { setEmail(DEMO_EMAIL); setSenha(DEMO_SENHA); handleLogin(DEMO_EMAIL, DEMO_SENHA); }} disabled={loading}
          style={{ width:"100%", background:C.gold, color:"#0B3D2E", border:"none", borderRadius:7, padding:"10px 8px", fontSize:12.5, fontWeight:700, cursor:loading?"default":"pointer", fontFamily:"inherit" }}>
          {loading ? t("login.entrando") : t("login.demo_botao")}
        </button>
        <div style={{ fontSize:12, color:C.dim, marginTop:8, fontStyle:"italic", lineHeight:1.4 }}>
          {t("login.demo_aviso")}
        </div>
      </div>

      <VitrineCaptacao />
      <BlocoAvaliacoesLogin />
      <div style={{ textAlign:"center", marginTop:20, marginBottom:8 }}>
        <a href="/" style={{ color:C.gold, textDecoration:"none", fontWeight:700, fontSize:14, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 22px", display:"inline-block" }}>{t("login.ver_times_publico")}</a>
      </div>

      {modalRecuperar && (
        <Modal title={t("login.recuperar_senha")} onClose={() => setModalRecuperar(false)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div style={{ fontSize:13, color:C.dim }}>
              {t("login.recuperar_instrucao")}
            </div>
            <Input label={t("login.email")} type="email" value={emailRec} onChange={e => setEmailRec(e.target.value)} placeholder={t("comum.email_ph")}
              onKeyDown={e => e.key === "Enter" && enviarRecuperacao()} />
            {msgRec && (
              <div style={{ fontSize:13, borderRadius:8, padding:"10px 14px",
                background: msgRec.tipo === "ok" ? `${C.win}22` : `${C.loss}22`,
                border: `1px solid ${msgRec.tipo === "ok" ? C.win : C.loss}55`,
                color: msgRec.tipo === "ok" ? C.win : C.loss }}>
                {msgRec.txt}
              </div>
            )}
            <div style={{fontSize:13,color:C.dim,lineHeight:1.5}}>{t("login.recuperar_whats_antes")}<a href="https://wa.me/5551994418950?text=Oi!%20N%C3%A3o%20consigo%20recuperar%20minha%20senha%20do%20Nerd%20do%20Campo." target="_blank" rel="noopener noreferrer" style={{color:C.win,fontWeight:700}}>(51) 99441-8950</a>{t("login.recuperar_whats_depois")}</div>

            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:4 }}>
              <Btn variant="secondary" onClick={() => setModalRecuperar(false)}>{t("login.fechar")}</Btn>
              <Btn onClick={enviarRecuperacao} disabled={enviandoRec}>{enviandoRec ? t("login.enviando") : t("login.enviar_link")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </main>
  );
}

// ── LISTA DE PARTIDAS ─────────────────────────────────────────
export function fmtMoeda(v, idioma) {
  if (v == null) return "—";
  const loc = idioma ? localeAtual(idioma) : localeNerd();
  return new Intl.NumberFormat(loc, { style: "currency", currency: "BRL" }).format(Number(v));
}
// Número decimal para CSV/exportação, separador conforme o idioma.
export function fmtNumeroExport(v, idioma) {
  const txt = Number(v || 0).toFixed(2);
  const loc = idioma ? localeAtual(idioma) : localeNerd();
  return loc.startsWith("en") ? txt : txt.replace(".", ",");
}

export function _corAvatar(txt) {
  const cores = ["#c0392b","#2c3e50","#27ae60","#8e44ad","#d35400","#16a085","#2980b9","#b03a5b"];
  let h = 0; for (const c of String(txt||"?")) h = (h*31 + c.charCodeAt(0)) >>> 0;
  return cores[h % cores.length];
}
export function _iniciais(nome) {
  const p = String(nome||"?").trim().split(/\s+/);
  return ((p[0]?.[0]||"") + (p[1]?.[0]||"")).toUpperCase() || "?";
}
// Seletor de temporada usado dentro das telas que dependem dela (Partidas/Encontros).
// Regra: até 4 temporadas mostra pílulas; acima disso, dropdown compacto.
export function SeletorTemporada({ temporadas, temporadaSel, onSelect }) {
  const { t: tr } = useIdioma();
  const lista = temporadas || [];
  if (lista.length === 0) return null;
  if (lista.length <= 4) {
    return (
      <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", marginBottom:16 }}>
        <span style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, marginRight:2 }}>{tr("comum.temporada")}:</span>
        {lista.map(tp => {
          const on = temporadaSel?.id_temporada === tp.id_temporada;
          return (
            <button key={tp.id_temporada} onClick={() => onSelect(tp)} aria-current={on ? "true" : undefined}
              style={{ background: on?C.gold:C.surf2, color: on?"#0B3D2E":C.cream, border:`1px solid ${on?C.gold:C.border}`, borderRadius:20, padding:"7px 16px", fontFamily:"inherit", fontSize:13, fontWeight:700, cursor:"pointer", display:"flex", alignItems:"center", gap:6 }}>
              {tp.publico !== false ? "🌐" : "🔒"} {tp.nome}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16, flexWrap:"wrap" }}>
      <span style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{tr("comum.temporada")}:</span>
      <select value={temporadaSel?.id_temporada||""} onChange={e => onSelect(lista.find(t=>t.id_temporada===Number(e.target.value)))} aria-label={tr("comum.selecionar_temporada")}
        style={{ background:C.surf2, color:C.cream, border:`1px solid ${C.gold}`, borderRadius:10, padding:"8px 14px", fontFamily:"inherit", fontSize:14, fontWeight:700 }}>
        {lista.map(tp => <option key={tp.id_temporada} value={tp.id_temporada}>{tp.nome}</option>)}
      </select>
    </div>
  );
}

export function obterSessionToken() { return SESSION_TOKEN; }
export function limparTokensSessao() { SESSION_TOKEN = null; REFRESH_TOKEN = null; }
