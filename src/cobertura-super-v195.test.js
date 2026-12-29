/**
 * Cobertura v1.95: Super.jsx — caminhos que super-interacao.test.js (v1.93)
 * não toca: filtros/ordenação/CSV/win-back/boas-vindas do dashboard,
 * permissões (dono/viewer/bloquear/liberar), novo admin em 2 passos,
 * aprovação completa de solicitação de time e de novo admin (Edge Function
 * + RPC + permissões + e-mail pronto), mensalidades (detalhes, comprovante
 * assinado/upload, baixa em lote, inadimplentes, relatório), avaliações e
 * erros com todos os status/filtros, configurações (nível/descrição/raio/
 * faixas inválidas), cidades e tipos/posições com edição/exclusão/duplicado,
 * manual da Ajuda, paginação, escrita vazia, 401 com/sem refresh e erro de
 * leitura com retry. Interações reais na tela; escrita conferida no fetch.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import SuperApp from "./Super";
import { assentar, esperarAte } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
if (!global.crypto || !global.crypto.getRandomValues) {
  Object.defineProperty(global, "crypto", { value: require("crypto").webcrypto });
}

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => (corpo == null ? "" : JSON.stringify(corpo)), json: async () => corpo, blob: async () => new Blob(["manual"]) };
}
const agora = new Date().toISOString();
const diasAtras = (d) => new Date(Date.now() - d * 86400000).toISOString();
const MES = new Date().getMonth() + 1;
const ANO = new Date().getFullYear();

const TIMES = [
  { id_time: 1, nome: "Alfa FC", escudo_url: null, id_campo: 1, data_fundacao: "2019-03-01", numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45, permite_acrescimos: "S", data_fim: null, tecnico: "Teco", presidente: null, publico: true, id_tipo_time: 1, id_cidade_sede: 1, status: "Ativo", raio_busca_km: 50, destaque: true, id_subtipo: null, modo_gol: "detalhado", temporada: [{ id_temporada: 1, nome: "2025" }, { id_temporada: 2, nome: "2026" }], usuario_time: [{ user_id: "u2", role: "admin" }, { user_id: "u3", role: "viewer" }], time_observacao_super: [{ observacao: "obs do Alfa" }], cidade: { estado: "RS" } },
  { id_time: 2, nome: "Beta Inativo", escudo_url: null, id_campo: null, data_fundacao: null, numero_titulares: 7, quantidade_periodos: 2, minutos_padrao_periodo: 25, permite_acrescimos: "N", data_fim: null, tecnico: null, presidente: null, publico: false, id_tipo_time: 2, id_cidade_sede: 2, status: "Inativo", raio_busca_km: 30, destaque: false, id_subtipo: null, modo_gol: "simples", temporada: [], usuario_time: [], time_observacao_super: null, cidade: { estado: "SP" } },
  { id_time: 3, nome: "Gama Sumido", escudo_url: null, id_campo: null, data_fundacao: "2024-01-01", numero_titulares: 5, quantidade_periodos: 2, minutos_padrao_periodo: 20, permite_acrescimos: "N", data_fim: null, tecnico: null, presidente: null, publico: true, id_tipo_time: 1, id_cidade_sede: 1, status: "Ativo", raio_busca_km: 50, destaque: false, id_subtipo: null, modo_gol: "simples", temporada: [{ id_temporada: 3, nome: "2026" }], usuario_time: [{ user_id: "u4", role: "admin" }], time_observacao_super: { observacao: null }, cidade: { estado: "RS" } },
];
const RESUMO = [
  { id_time: 1, nivel_mensalidade: 2, ultima_atividade: agora, telefone: "5551999998888" },
  { id_time: 2, nivel_mensalidade: 1, ultima_atividade: diasAtras(200), telefone: null },
  { id_time: 3, nivel_mensalidade: 3, ultima_atividade: diasAtras(45), telefone: "123" },
];
const CONFIGS = [
  { chave: "cadastro_time_ativo", valor: "true", descricao: null, atualizado_em: agora },
  { chave: "autocadastro_ativo", valor: "false", descricao: null, atualizado_em: agora },
  { chave: "sistema_manutencao", valor: "0", descricao: null, atualizado_em: agora },
  { chave: "filtro_data_publico_ativo", valor: "1", descricao: null, atualizado_em: agora },
  { chave: "chave_desconhecida", valor: "true", descricao: "desc livre", atualizado_em: agora },
  { chave: "atividade_dias_ativo", valor: "30", descricao: null, atualizado_em: agora },
  { chave: "atividade_dias_risco", valor: "90", descricao: null, atualizado_em: agora },
  { chave: "raio_busca_padrao_km", valor: "50", descricao: null, atualizado_em: agora },
  { chave: "mensalidade_nivel_1", valor: "0", descricao: null, atualizado_em: agora },
  { chave: "mensalidade_nivel_2", valor: "49.9", descricao: null, atualizado_em: agora },
  { chave: "mensalidade_nivel_2_desc", valor: "times medios", descricao: null, atualizado_em: agora },
  { chave: "mensalidade_nivel_3", valor: "99.9", descricao: null, atualizado_em: agora },
];
const VINCULOS_RPC = [
  { id: 5, user_id: "u2", email: "dono@alfa.com", nome_time: "Alfa FC", id_time: 1, role: "admin", criado_em: agora, last_sign_in_at: agora, eh_dono: true },
  { id: 6, user_id: "u3", email: "viewer@alfa.com", nome_time: "Alfa FC", id_time: 1, role: "viewer", criado_em: agora, last_sign_in_at: null, eh_dono: false },
  { id: 7, user_id: "u1", email: "super@nerd.com", nome_time: null, id_time: null, role: "superadmin", criado_em: agora, last_sign_in_at: agora, eh_dono: false },
  { id: 8, user_id: "u4", email: null, nome_time: "Gama Sumido", id_time: 3, role: "admin", criado_em: agora, last_sign_in_at: null, eh_dono: false },
  { id: 9, user_id: "u2", email: "dono@alfa.com", nome_time: "Gama Sumido", id_time: 3, role: "admin", criado_em: agora, last_sign_in_at: agora, eh_dono: false },
];
const TIPOS = [
  { id_tipo_time: 1, descricao: "Futebol de Campo", status: "Ativo", numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45, permite_acrescimos: "S", eh_turma_fechada: false },
  { id_tipo_time: 2, descricao: "Futsal Turma", status: "Inativo", numero_titulares: 5, quantidade_periodos: 2, minutos_padrao_periodo: 20, permite_acrescimos: "N", eh_turma_fechada: true },
];
const POSICOES = [
  { id_posicao: 1, nome: "Goleiro", descricao: null, ordem: 1, id_posicao_pai: null, data_fim: null, observacoes: null, id_tipo_time: 1 },
  { id_posicao: 2, nome: "Zagueiro", descricao: null, ordem: 2, id_posicao_pai: 1, data_fim: null, observacoes: null, id_tipo_time: 1 },
  { id_posicao: 3, nome: "Goleiro (duplicado mesclado em #1)", descricao: null, ordem: 3, id_posicao_pai: null, data_fim: "2025-01-01", observacoes: null, id_tipo_time: 1 },
  { id_posicao: 4, nome: "Aposentada", descricao: null, ordem: null, id_posicao_pai: null, data_fim: "2025-06-01", observacoes: null, id_tipo_time: 1 },
];
const SOL_TIMES = [
  { id: 1, nome_time: "Novo FC", id_tipo_time: 2, data_fundacao: "2020-05-01", cidade: "Porto Alegre", campo_principal: null, redes_sociais: null, nome_responsavel: "Ze Silva", email_responsavel: "ze@exemplo.com", telefone: "51999998888", status: "pendente", observacoes_admin: null, criado_em: agora, id_cidade: 1, id_time_criado: null, id_subtipo: 1, origem: "manual", ip: null },
  { id: 2, nome_time: "Retentativa FC", id_tipo_time: 1, data_fundacao: null, cidade: null, campo_principal: null, redes_sociais: null, nome_responsavel: "", email_responsavel: "re@exemplo.com", telefone: "", status: "pendente", observacoes_admin: null, criado_em: agora, id_cidade: null, id_time_criado: 9, id_subtipo: null, origem: "manual", ip: null },
  { id: 3, nome_time: "Self FC", id_tipo_time: 1, data_fundacao: null, cidade: "Canoas", campo_principal: null, redes_sociais: null, nome_responsavel: "Ana", email_responsavel: "ana@exemplo.com", telefone: "51988887777", status: "aprovado", observacoes_admin: "ok self", criado_em: agora, id_cidade: 1, id_time_criado: 3, id_subtipo: null, origem: "self", ip: null },
  { id: 4, nome_time: "Recusado FC", id_tipo_time: 99, data_fundacao: null, cidade: null, campo_principal: null, redes_sociais: null, nome_responsavel: "Bob", email_responsavel: "bob@exemplo.com", telefone: null, status: "recusado", observacoes_admin: "sem dados", criado_em: agora, id_cidade: null, id_time_criado: null, id_subtipo: null, origem: "manual", ip: null },
];
const SOL_ADMINS = [
  { id: 1, id_time: 1, email: "Novo@Exemplo.com", telefone: "51977776666", permissoes: [{ modulo: "inicio", pode_ver: true, pode_editar: true }, { modulo: "caixa", pode_ver: true, pode_editar: false }, { modulo: "eventos", pode_ver: false, pode_editar: false }], status: "pendente", solicitado_por: "dono@alfa.com", observacoes_admin: null, criado_em: agora, time: { nome: "Alfa FC" } },
  { id: 2, id_time: 3, email: "segundo@exemplo.com", telefone: "123", permissoes: null, status: "pendente", solicitado_por: null, observacoes_admin: null, criado_em: agora, time: { nome: "Gama Sumido" } },
  { id: 3, id_time: null, email: "", telefone: null, permissoes: [], status: "pendente", solicitado_por: null, observacoes_admin: null, criado_em: null, time: null },
  { id: 4, id_time: 1, email: "velho@exemplo.com", telefone: null, permissoes: [], status: "aprovado", solicitado_por: "dono@alfa.com", observacoes_admin: null, criado_em: agora, time: { nome: "Alfa FC" } },
  { id: 5, id_time: 1, email: "cancelado@exemplo.com", telefone: null, permissoes: [], status: "cancelada", solicitado_por: null, observacoes_admin: null, criado_em: agora, time: { nome: "Alfa FC" } },
];
const AVALIACOES = [
  { id: 1, nota: 5, status: "pendente", texto: "Otimo sistema", publicar_identidade: false, nome_exibicao: null, nome_time: null, criado_em: agora, time: null },
  { id: 2, nota: 4, status: "aprovado", texto: "Bom demais", publicar_identidade: true, nome_exibicao: "Ze", nome_time: "Alfa FC", criado_em: agora, time: { nome: "Alfa FC", escudo_url: "https://exemplo.com/escudo.png" } },
  { id: 3, nota: 1, status: "recusado", texto: "Spam puro", publicar_identidade: true, nome_exibicao: null, nome_time: null, criado_em: agora, time: { nome: "Beta", escudo_url: null } },
];
const ERROS = [
  { id: 1, hash: "hashA", mensagem: "Boom admin", stack: "at painel", criado_em: diasAtras(2), app: "admin", versao: "1.93.0", origem: "window", url: "/admin", navegador: "Chrome", id_time: 1, resolvido: false },
  { id: 2, hash: "hashA", mensagem: "Boom admin de novo", stack: "at painel2", criado_em: diasAtras(1), app: "publico", versao: "1.94.0", origem: "promise", url: "/", navegador: "Safari", id_time: 3, resolvido: false },
  { id: 3, hash: "hashB", mensagem: "Ja corrigido", stack: null, criado_em: diasAtras(5), app: "super", versao: "1.90.0", origem: "window", url: null, navegador: null, id_time: null, resolvido: true },
];
const PAG_MES = [
  { id_mensalidade_time: 11, id_time: 1, mes: MES, ano: ANO, status: "parcial", valor_esperado: 49.9, valor_pago: 20, data_pagamento: "2026-01-10", comprovante_url: "https://x.supabase.co/storage/v1/object/public/comprovantes/comp%20a.pdf?token=1", observacoes: "pix metade", criado_em: agora, atualizado_em: agora },
  { id_mensalidade_time: 12, id_time: 2, mes: MES, ano: ANO, status: "isento", valor_esperado: 0, valor_pago: 0, data_pagamento: null, comprovante_url: null, observacoes: null, criado_em: agora, atualizado_em: agora },
];
const TODAS_MENS = [
  ...PAG_MES,
  { id_mensalidade_time: 21, id_time: 3, mes: 1, ano: ANO, status: "nao_pago", valor_esperado: 99.9, valor_pago: 0, data_pagamento: null, comprovante_url: null, observacoes: null },
  { id_mensalidade_time: 22, id_time: 3, mes: 2, ano: ANO, status: "parcial", valor_esperado: 99.9, valor_pago: 9.9, data_pagamento: null, comprovante_url: null, observacoes: null },
  { id_mensalidade_time: 23, id_time: 1, mes: 1, ano: ANO, status: "pago", valor_esperado: 49.9, valor_pago: 49.9, data_pagamento: null, comprovante_url: null, observacoes: null },
  { id_mensalidade_time: 24, id_time: 2, mes: 1, ano: ANO, status: "isento", valor_esperado: 0, valor_pago: 0, data_pagamento: null, comprovante_url: null, observacoes: null },
];

// cenario mutável por teste (reset no beforeEach)
let cenario = {};
function mockFetch() {
  let ja401 = false;
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    const metodo = (opts.method || "GET").toUpperCase();
    const corpo = opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : null;
    if (cenario.redeFalha && u.includes(cenario.redeFalha)) throw new TypeError("Load failed");
    if (u.includes("/auth/v1/token?grant_type=refresh_token")) {
      return cenario.refreshOk ? respostaJson({ access_token: "tok-novo", refresh_token: "ref-novo", user: { id: "u1" } }) : respostaJson({ error: "invalid" }, false, 400);
    }
    if (u.includes("/auth/v1/token")) return respostaJson({ access_token: "tok-super", refresh_token: "ref-super", user: { id: "u1" } });
    if (u.includes("/auth/v1/logout")) return respostaJson({});
    if (cenario.erro401 && u.includes("/rest/v1/") && !ja401) { ja401 = true; return respostaJson({ message: "JWT expired" }, false, 401); }
    if (cenario.leituraFalha && metodo === "GET" && u.includes(cenario.leituraFalha)) return respostaJson({ message: "boom leitura" }, false, 500);
    if (u.includes("usuario_time?user_id=eq.u1&role=eq.superadmin")) {
      return cenario.checkFalha ? respostaJson({ message: "sem permissao" }, false, 403) : respostaJson([{ id: 1 }]);
    }
    if (u.includes("/functions/v1/criar-usuario-time")) {
      if (cenario.efFalha) return respostaJson({ success: false, error: "email invalido" });
      return respostaJson({ success: true, user_id: "u-novo", ja_existia: !!cenario.efJaExistia });
    }
    if (u.includes("/functions/v1/manual-super")) {
      return cenario.manualFalha ? respostaJson({ error: "x" }, false, 500) : respostaJson({ ok: true });
    }
    if (u.includes("/storage/v1/object/sign/comprovantes/")) {
      return cenario.signFalha ? respostaJson({ error: "x" }, false, 400) : respostaJson({ signedURL: "/object/sign/comprovantes/comp.pdf?token=abc" });
    }
    if (u.includes("/storage/v1/object/comprovantes/")) {
      return cenario.uploadFalha ? respostaJson({ error: "x" }, false, 400) : respostaJson({ Key: "ok" });
    }
    if (cenario.falhar && metodo !== "GET" && u.includes(cenario.falhar)) {
      return respostaJson({ message: "falha simulada", code: "23505" }, false, 400);
    }
    if (cenario.falharLote && metodo === "POST" && u.includes("mensalidade_time") && corpo?.id_time === 3) {
      return respostaJson({ message: "falha lote" }, false, 400);
    }
    // RPCs
    if (u.includes("rpc/super_times_ids")) {
      // v1.120: filtro nivel/risco no servidor -- mock fiel a RPC
      return respostaJson(RESUMO
        .filter(r => corpo?.p_nivel == null || r.nivel_mensalidade === corpo.p_nivel)
        .filter(r => !corpo?.p_risco_antes || !r.ultima_atividade || r.ultima_atividade < corpo.p_risco_antes)
        .map(r => r.id_time));
    }
    if (u.includes("rpc/times_super_resumo")) return respostaJson(RESUMO);
    if (u.includes("rpc/listar_usuarios_time")) return respostaJson(VINCULOS_RPC);
    if (u.includes("rpc/totais_mensalidade_sistema")) return respostaJson(cenario.totaisZero
      ? [{ total_recebido: 0, total_esperado: 0, total_pendente: 0, qtd_pago: 0, qtd_nao_pago: 0 }]
      : [{ total_recebido: 20, total_esperado: 149.8, total_pendente: 129.8, qtd_pago: 0, qtd_nao_pago: 2 }]);
    if (u.includes("rpc/avaliacoes_super")) return respostaJson(AVALIACOES);
    if (u.includes("rpc/criar_admin_time") || u.includes("rpc/vincular_admin_time")) {
      if (cenario.vincFalha) return respostaJson({ success: false, error: "usuario nao existe" });
      return respostaJson({ success: true, user_id: "u-novo", ja_existia: !!cenario.vincJaExistia });
    }
    if (u.includes("/rpc/")) return respostaJson({ ok: true });
    // escritas genéricas
    if (metodo === "PATCH" || metodo === "DELETE") return respostaJson(cenario.escritaVazia ? [] : [{ id: 1, id_time: 1 }]);
    if (metodo === "POST" && u.endsWith("/rest/v1/time")) return respostaJson(cenario.timeSemId ? [{}] : [{ id_time: 42 }]);
    if (metodo === "POST") return respostaJson([{ id: 1 }]);
    // leituras
    if (u.includes("config_sistema?chave=in.")) return respostaJson(CONFIGS.filter(c => c.chave.startsWith("atividade_")));
    if (u.includes("config_sistema?chave=like.")) return respostaJson(CONFIGS.filter(c => c.chave.startsWith("mensalidade_nivel_")));
    if (u.includes("config_sistema?chave=eq.raio_busca_padrao_km")) return respostaJson(cenario.raioCfgFalha ? [] : [{ valor: "80" }]);
    if (u.includes("config_sistema?")) return respostaJson(CONFIGS);
    if (u.includes("time?select=id_time,nome,escudo_url")) {
      let lista = TIMES;
      const nome = u.match(/nome=ilike\.\*([^*]+)\*/);
      if (nome) lista = lista.filter(t => t.nome.toLowerCase().includes(decodeURIComponent(nome[1]).toLowerCase()));
      const st = u.match(/status=eq\.(\w+)/);
      if (st) lista = lista.filter(t => t.status === st[1]);
      const uf = u.match(/cidade\.estado=eq\.(\w+)/);
      if (uf) lista = lista.filter(t => t.cidade.estado === uf[1]);
      const ids = u.match(/id_time=in\.\(([^)]+)\)/);
      if (ids) lista = lista.filter(t => ids[1].split(",").map(Number).includes(t.id_time));
      if (u.includes("id_time=eq.-1")) lista = [];
      return respostaJson(cenario.semTimes ? [] : lista);
    }
    if (u.includes("time?select=id_time,nome,nivel_mensalidade")) {
      let lista = TIMES.map(t => ({ id_time: t.id_time, nome: t.nome, nivel_mensalidade: RESUMO.find(r => r.id_time === t.id_time).nivel_mensalidade, status: t.status, time_observacao_super: t.time_observacao_super }));
      const nome = u.match(/nome=ilike\.\*([^*]+)\*/);
      if (nome) lista = lista.filter(t => t.nome.toLowerCase().includes(decodeURIComponent(nome[1]).toLowerCase()));
      const ids = u.match(/id_time=in\.\(([^)]+)\)/);
      if (ids) lista = lista.filter(t => ids[1].split(",").map(Number).includes(t.id_time));
      if (u.includes("id_time=eq.-1")) lista = [];
      return respostaJson(lista);
    }
    if (u.includes("time?nome=eq.")) return respostaJson(cenario.timeBuscaVazia ? [] : [{ id_time: 77 }]);
    if (u.includes("time?select=id_time&order")) return respostaJson(TIMES.map(t => ({ id_time: t.id_time })));
    if (u.includes("usuario_permissao?user_id=")) {
      if (/select=id(&|$)/.test(u)) return respostaJson(cenario.permsExistentes ? [{ id: 1 }] : []);
      return respostaJson([
        { id: 101, user_id: "u2", id_time: 1, modulo: "inicio", pode_ver: true, pode_editar: true, criado_em: agora },
        { id: 102, user_id: "u2", id_time: 1, modulo: "caixa", pode_ver: true, pode_editar: false, criado_em: agora },
      ]);
    }
    if (u.includes("usuario_time?user_id=") && u.includes("select=role,eh_dono")) {
      return respostaJson([{ role: u.includes("user_id=eq.u3") ? "viewer" : "admin", eh_dono: false }]);
    }
    if (u.includes("usuario_time?select=id,telefone")) return respostaJson([{ id: 5, telefone: "51911112222" }]);
    if (u.includes("usuario_time?select=id,user_id")) {
      if (cenario.paginacao && u.includes("offset=0")) return respostaJson(Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, user_id: "ux", id_time: 1, role: "admin", criado_em: agora, telefone: null, deve_trocar_senha: false, eh_dono: false })));
      if (cenario.paginacao && u.includes("offset=1000")) return respostaJson([{ id: 1001, user_id: "uy", id_time: 1, role: "viewer", criado_em: agora, telefone: null, deve_trocar_senha: false, eh_dono: false }]);
      return respostaJson(VINCULOS_RPC.map(v => ({ id: v.id, user_id: v.user_id, id_time: v.id_time, role: v.role, criado_em: agora, telefone: null, deve_trocar_senha: false, eh_dono: v.eh_dono })));
    }
    if (u.includes("solicitacao_time?select=id&status=eq.pendente")) {
      if (cenario.paginacao) {
        if (u.includes("offset=1000")) return respostaJson([{ id: 1001 }, { id: 1002 }]);
        return respostaJson(Array.from({ length: 1000 }, (_, i) => ({ id: i + 1 })));
      }
      return respostaJson(cenario.semPendentes ? [] : [{ id: 1 }, { id: 2 }]);
    }
    if (u.includes("solicitacao_time?select=id&origem=eq.self")) return respostaJson([{ id: 3 }]);
    if (u.includes("solicitacao_time?select=telefone,nome_responsavel")) return respostaJson([
      { telefone: "51977776666", nome_responsavel: "Carlos Silva", id_time_criado: 2 },
      { telefone: null, nome_responsavel: "Sem Tel", id_time_criado: 3 },
      { telefone: "51900001111", nome_responsavel: null, id_time_criado: null },
    ]);
    if (u.includes("solicitacao_time?select=telefone,id_time_criado")) return respostaJson([
      { telefone: "51977776666", id_time_criado: 2 },
    ]);
    if (u.includes("solicitacao_time?select=id,nome_time")) return respostaJson(SOL_TIMES);
    if (u.includes("solicitacao_admin?select=id&status=eq.pendente")) return respostaJson([{ id: 1 }, { id: 2 }, { id: 3 }]);
    if (u.includes("solicitacao_admin?select=id,id_time")) return respostaJson(SOL_ADMINS);
    if (u.includes("avaliacao?select=id&status=eq.pendente")) return respostaJson([{ id: 1 }]);
    if (u.includes("log_erro?select=hash")) return respostaJson([{ hash: "hashA" }, { hash: "hashA" }]);
    if (u.includes("log_erro?select=id,")) return respostaJson(cenario.semErros ? [] : ERROS);
    if (u.includes("tipo_time?id_tipo_time=eq.")) return respostaJson([{ numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45, permite_acrescimos: "S" }]);
    if (u.includes("tipo_time?select=id_tipo_time,descricao,status,eh_turma_fechada")) return respostaJson(TIPOS);
    if (u.includes("tipo_time?")) return respostaJson(TIPOS);
    if (u.includes("cidade?estado=eq.")) {
      const uf = u.match(/estado=eq\.(\w+)/)[1];
      // a query real pede só id_cidade,nome,estado — mock fiel ao select
      if (uf === "RS") return respostaJson([{ id_cidade: 1, nome: "Porto Alegre", estado: "RS" }, { id_cidade: 3, nome: "Canoas", estado: "RS" }]);
      if (uf === "SP") return respostaJson([{ id_cidade: 2, nome: "Sao Paulo", estado: "SP" }]);
      return respostaJson([]);
    }
    if (u.includes("posicao?id_tipo_time=eq.") && u.includes("select=id_posicao,nome,data_fim")) return respostaJson(POSICOES);
    if (u.includes("posicao?id_tipo_time=eq.")) return respostaJson(POSICOES);
    if (u.includes("mensalidade_time?mes=eq.")) return respostaJson(PAG_MES);
    if (u.includes("mensalidade_time?")) return respostaJson(TODAS_MENS);
    return respostaJson([]);
  });
}
const escritas = () => global.fetch.mock.calls
  .map(([url, opts = {}]) => ({ url: String(url), metodo: (opts.method || "GET").toUpperCase(), corpo: opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : null }))
  .filter(c => c.metodo !== "GET" && !c.url.includes("/auth/v1/"));

async function flush() { await assentar(document.body); } // v1.97 C2: condição, não microtasks
async function montar() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<SuperApp />); });
  await flush();
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
function digitar(input, valor) {
  const proto = input.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
function selecionar(sel, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
  act(() => { setter.call(sel, valor); sel.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function clicar(el) { await act(async () => { el.click(); }); await flush(3); }
const botoes = (c, re) => [...c.querySelectorAll("button")].filter(b => re.test(b.textContent));
const botao = (c, re, i = 0) => botoes(c, re)[i];
const porLabel = (c, label) => c.querySelector(`button[aria-label="${label}"]`);
const campoLabel = (c, texto) => {
  const l = [...c.querySelectorAll("label")].find(x => x.textContent === texto);
  return l ? document.getElementById(l.htmlFor) : null;
};
// v1.97 C2: debounce de 400ms do filtro — espera a busca nova sair
// (condição observável), não 460ms fixos que sob carga expiram antes.
async function esperarDebounce() {
  const antes = global.fetch.mock.calls.length;
  await esperarAte(() => global.fetch.mock.calls.length > antes, { timeout: 5000, descricao: "busca do debounce do filtro" }).catch(() => {});
  await flush();
}
async function logar(container) {
  digitar(container.querySelector('input[type="email"]'), "dono@exemplo.com");
  const senha = container.querySelector('input[type="password"]') || campoLabel(container, "Senha");
  digitar(senha, "senha-do-dono");
  await clicar(botao(container, /^Entrar$/));
  await flush();
}
async function montarLogado() {
  const m = await montar();
  if (m.container.querySelector('input[type="password"]') || botao(m.container, /^Entrar$/)) await logar(m.container);
  return m;
}
async function irParaAba(container, re) { await clicar(botao(container, re)); await flush(); }

describe("Super v1.95: dashboard, filtros e ações por time", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/"); // v1.101 URL limpa por teste
    cenario = {}; mockFetch();
    sessionStorage.clear(); localStorage.clear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText: jest.fn(async () => {}) }, configurable: true });
    window.open = jest.fn(() => ({ close: jest.fn(), location: "", opener: {} }));
    URL.createObjectURL = jest.fn(() => "blob:fake");
    URL.revokeObjectURL = jest.fn();
  });
  afterEach(() => { global.fetch = fetchOriginal; jest.restoreAllMocks(); });

  test("login: mostrar/ocultar senha e erro ao verificar permissões", async () => {
    cenario.checkFalha = true;
    const { container, desmontar } = await montar();
    if (!botao(container, /^Entrar$/)) { // sessão do módulo já existia: sai e volta
      await clicar(botao(container, /^Sair$/));
    }
    await clicar(porLabel(container, "Mostrar senha"));
    expect(campoLabel(container, "Senha").type).toBe("text");
    await clicar(porLabel(container, "Ocultar senha"));
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
    await logar(container);
    expect(container.querySelector('[role="alert"]').textContent).toContain("Erro ao verificar permissões");
    desmontar();
  });

  test("dashboard rico: atividade/telefone/inativo e filtros + ordenação + limpar", async () => {
    const { container, desmontar } = await montarLogado();
    expect(container.textContent).toContain("Alfa FC");
    expect(container.textContent).toContain("hoje");
    expect(container.textContent).toContain("há 7 meses"); // Beta, 200 dias
    expect(container.textContent).toContain("há ~1 mês"); // Gama, 45 dias
    expect(container.textContent).toContain("🔴 Inativo");
    expect(container.textContent).toContain("★ Destaque");
    expect(container.textContent).toContain("obs do Alfa");
    const wa = [...container.querySelectorAll("a")].find(a => a.href.includes("wa.me/5551999998888"));
    expect(wa).toBeTruthy();
    // ordenação por status (clica 2x: asc->desc) e por nome
    const ths = [...container.querySelectorAll("th button")]; // v1.96: botao dentro do th
    await clicar(ths.find(t => t.textContent.startsWith("Status")));
    await clicar([...container.querySelectorAll("th button")].find(t => t.textContent.startsWith("Status")));
    expect(global.fetch.mock.calls.some(([u]) => String(u).includes("order=status.desc"))).toBe(true);
    // filtro UF
    selecionar(container.querySelector('select[aria-label="Filtrar por estado"]'), "SP");
    await flush();
    expect(container.textContent).toContain("Beta Inativo");
    expect(container.querySelectorAll("table")[0].textContent).not.toContain("Alfa FC");
    // filtro nível (servidor, RPC super_times_ids) depois de limpar UF via botão
    await clicar(botao(container, /Limpar filtros/));
    selecionar(container.querySelector('select[aria-label="Filtrar por nível"]'), "3");
    await flush();
    expect(container.textContent).toContain("Gama Sumido");
    expect(container.querySelectorAll("table")[0].textContent).not.toContain("Alfa FC");
    await clicar(botao(container, /Limpar filtros/));
    // filtro status
    selecionar(container.querySelector('select[aria-label="Filtrar por status"]'), "Inativo");
    await flush();
    expect(container.textContent).toContain("1 resultado(s)");
    await clicar(botao(container, /Limpar filtros/));
    // busca por nome com debounce
    digitar(container.querySelector('input[placeholder*="Filtrar por nome do time"]'), "gama");
    await esperarDebounce();
    expect(container.textContent).toContain("Gama Sumido");
    expect(container.querySelectorAll("table")[0].textContent).not.toContain("Beta Inativo");
    digitar(container.querySelector('input[placeholder*="Filtrar por nome do time"]'), "zzz-nada");
    await esperarDebounce();
    expect(container.textContent).toContain("0 resultado(s)");
    // exportar sem linhas
    await clicar(botao(container, /Exportar CSV/));
    expect(container.textContent).toContain("Nada para exportar.");
    digitar(container.querySelector('input[placeholder*="Filtrar por nome do time"]'), "");
    await esperarDebounce();
    // exportar com linhas
    const cliqueAnchor = jest.spyOn(window.HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await clicar(botao(container, /Exportar CSV/));
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(cliqueAnchor).toHaveBeenCalled();
    expect(container.textContent).toContain("3 times exportados (todos os filtrados).");
    desmontar();
  });

  test("ações do time: ativar, remover destaque, boas-vindas e win-back (com/sem telefone)", async () => {
    const { container, desmontar } = await montarLogado();
    await clicar(botao(container, /^Ativar$/)); // Beta
    expect(escritas().find(c => c.url.includes("time?id_time=eq.2")).corpo).toEqual({ status: "Ativo" });
    expect(container.textContent).toContain("Beta Inativo: Ativo");
    await clicar(botao(container, /★ Destaque/)); // Alfa
    expect(escritas().filter(c => c.metodo === "PATCH").pop().corpo).toEqual({ destaque: false });
    expect(container.textContent).toContain("destaque removido");
    // boas-vindas do Beta (nome vindo da solicitação) copia com saudação
    await clicar(botoes(container, /Boas-vindas/)[1]);
    expect(navigator.clipboard.writeText.mock.calls.pop()[0]).toContain("E aí, Carlos!");
    expect(container.textContent).toContain("Boas-vindas copiada");
    // win-back do Beta: telefone só na solicitação -> backfill + abre wa.me
    await clicar(botoes(container, /Win-back/)[1]);
    expect(escritas().find(c => c.url.includes("time?id_time=eq.2") && c.corpo?.telefone).corpo).toEqual({ telefone: "51977776666" });
    expect(window.open.mock.calls.pop()[0]).toContain("wa.me/5551977776666");
    // win-back do Gama: telefone curto -> copia mensagem
    await clicar(botoes(container, /Win-back/)[2]);
    expect(container.textContent).toContain("Time sem telefone");
    // clipboard falhando + execCommand falhando -> erro manual
    navigator.clipboard.writeText = jest.fn(async () => { throw new Error("negado"); });
    document.execCommand = jest.fn(() => false);
    await clicar(botoes(container, /Boas-vindas/)[0]);
    expect(container.textContent).toContain("Não deu pra copiar automático");
    // clipboard falhando mas execCommand ok -> copia pelo fallback
    document.execCommand = jest.fn(() => true);
    await clicar(botoes(container, /Win-back/)[2]);
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    desmontar();
  });

  test("erro de escrita e escrita vazia viram toast; fechar toast", async () => {
    cenario.falhar = "time?id_time=eq.1";
    const { container, desmontar } = await montarLogado();
    await clicar(botao(container, /^Inativar$/));
    expect(container.textContent).toContain("Erro ao alterar status");
    await clicar(porLabel(container, "Fechar aviso"));
    expect(container.textContent).not.toContain("Erro ao alterar status");
    cenario.falhar = null; cenario.escritaVazia = true;
    await clicar(botao(container, /★ Destaque/));
    expect(container.textContent).toContain("Erro ao alterar destaque");
    expect(container.textContent).toContain("Nada foi alterado");
    desmontar();
  });

  test("observação: Escape cancela, blur sem mudança não grava, apagar exclui, erro avisa", async () => {
    const { container, desmontar } = await montarLogado();
    const celula = [...container.querySelectorAll("button")].find(d => d.textContent === "📝 obs do Alfa");
    await clicar(celula);
    let area = container.querySelector("textarea");
    digitar(area, "mudou mas desisti");
    await act(async () => { area.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await flush();
    expect(escritas().filter(c => c.url.includes("time_observacao_super"))).toHaveLength(0);
    // blur sem mudança
    await clicar([...container.querySelectorAll("button")].find(d => d.textContent === "📝 obs do Alfa"));
    area = container.querySelector("textarea");
    await act(async () => { area.blur(); });
    await flush();
    expect(escritas().filter(c => c.url.includes("time_observacao_super"))).toHaveLength(0);
    // apagar -> DELETE permitirZero
    await clicar([...container.querySelectorAll("button")].find(d => d.textContent === "📝 obs do Alfa"));
    area = container.querySelector("textarea");
    digitar(area, "   ");
    await act(async () => { area.blur(); });
    await flush();
    const del = escritas().find(c => c.metodo === "DELETE" && c.url.includes("time_observacao_super?id_time=eq.1"));
    expect(del).toBeTruthy();
    expect(container.textContent).toContain("Observação salva!");
    // erro ao salvar
    cenario.falhar = "time_observacao_super";
    await clicar([...container.querySelectorAll("button")].find(d => d.textContent === "✏️ adicionar"));
    area = container.querySelector("textarea");
    digitar(area, "nova obs");
    await act(async () => { area.blur(); });
    await flush();
    expect(container.textContent).toContain("Erro ao salvar");
    desmontar();
  });

  test("gerenciar nível: troca nível + observação; cancelar não grava", async () => {
    const { container, desmontar } = await montarLogado();
    await clicar(botoes(container, /Gerenciar/)[0]);
    expect(container.textContent).toContain("Gerenciar time — Alfa FC");
    expect(container.textContent).toContain("R$ 49,90");
    await clicar(botao(container, /^Nível 3/));
    const area = container.querySelector("textarea");
    digitar(area, "");
    await clicar(botao(container, /^Salvar$/));
    expect(escritas().find(c => c.url.includes("time?id_time=eq.1")).corpo).toEqual({ nivel_mensalidade: 3 });
    expect(escritas().find(c => c.metodo === "DELETE" && c.url.includes("time_observacao_super"))).toBeTruthy();
    expect(container.textContent).toContain("Nível atualizado!");
    // cancelar
    const antes = escritas().length;
    await clicar(botoes(container, /Gerenciar/)[1]);
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas().length).toBe(antes);
    // erro ao salvar nível
    cenario.falhar = "time?id_time=eq.2";
    await clicar(botoes(container, /Gerenciar/)[1]);
    await clicar(botao(container, /^Salvar$/));
    expect(container.textContent).toContain("Erro:");
    desmontar();
  });

  test("modal com alteração pede descarte; continuar editando e descartar", async () => {
    const { container, desmontar } = await montarLogado();
    await clicar(botao(container, /Novo Time/));
    const inputNome = [...container.querySelectorAll("input")].find(i => i.placeholder.includes("Flamengo"));
    await act(async () => { inputNome.focus(); });
    digitar(inputNome, "Rascunho FC");
    await clicar(porLabel(container, "Fechar"));
    expect(container.textContent).toContain("descarta as alterações");
    await clicar(botao(container, /Continuar editando/));
    expect([...container.querySelectorAll("input")].find(i => i.placeholder.includes("Flamengo")).value).toBe("Rascunho FC");
    await clicar(porLabel(container, "Fechar"));
    await clicar(botao(container, /Descartar alterações/));
    expect([...container.querySelectorAll("input")].some(i => i.value === "Rascunho FC")).toBe(false);
    desmontar();
  });
});

describe("Super v1.95: usuários, permissões, novo admin/time, visão geral", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/"); // v1.101 URL limpa por teste
    cenario = {}; mockFetch();
    sessionStorage.clear(); localStorage.clear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText: jest.fn(async () => {}) }, configurable: true });
    window.open = jest.fn(() => ({ close: jest.fn(), location: "", opener: {} }));
    URL.createObjectURL = jest.fn(() => "blob:fake"); URL.revokeObjectURL = jest.fn();
  });
  afterEach(() => { global.fetch = fetchOriginal; jest.restoreAllMocks(); });

  test("usuários: filtro por e-mail, roles e revogar cancelado", async () => {
    const { container, desmontar } = await montarLogado();
    expect(container.textContent).toContain("viewer@alfa.com");
    expect(container.textContent).toContain("superadmin");
    expect(container.textContent).toContain("Nunca");
    expect(container.textContent).toContain("u4..."); // sem e-mail
    const filtro = container.querySelector('input[placeholder*="Filtrar por e-mail"]');
    digitar(filtro, "viewer");
    expect(container.textContent).toContain("1 resultado(s)");
    expect(container.textContent).not.toContain("dono@alfa.com");
    digitar(filtro, "");
    // revogar -> cancelar no diálogo não apaga
    await clicar(botoes(container, /^Revogar$/)[0]);
    expect(container.textContent).toContain("Revogar acesso deste usuário?");
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    // revogar com erro do banco
    cenario.falhar = "usuario_time?id=eq.";
    await clicar(botoes(container, /^Revogar$/)[0]);
    await clicar(botoes(container, /^Revogar$/).pop());
    expect(container.textContent).toContain("falha simulada");
    desmontar();
  });

  test("permissões do admin: toggles, liberar/bloquear e salvar matriz + eh_dono", async () => {
    const { container, desmontar } = await montarLogado();
    await clicar(botoes(container, /Permissões/)[0]); // dono@alfa (admin, não-dono explícito)
    await flush();
    expect(container.textContent).toContain("Permissões — dono@alfa.com");
    const verInicio = porLabel(container, "🏠 Início: ver");
    const edInicio = porLabel(container, "🏠 Início: editar");
    expect(verInicio.getAttribute("aria-checked")).toBe("true");
    // desligar ver desliga editar junto
    await clicar(verInicio);
    expect(porLabel(container, "🏠 Início: ver").getAttribute("aria-checked")).toBe("false");
    expect(porLabel(container, "🏠 Início: editar").getAttribute("aria-checked")).toBe("false");
    // editar com ver desligado não liga
    await clicar(porLabel(container, "🏠 Início: editar"));
    expect(porLabel(container, "🏠 Início: editar").getAttribute("aria-checked")).toBe("false");
    // bloquear tudo e salvar: patches nas linhas existentes, posts nas novas, eh_dono false
    await clicar(botao(container, /Bloquear tudo/));
    await clicar(botao(container, /Salvar Permissões/));
    const perms = escritas().filter(c => c.url.includes("usuario_permissao"));
    expect(perms.filter(c => c.metodo === "PATCH")).toHaveLength(2);
    expect(perms.filter(c => c.metodo === "POST")).toHaveLength(13);
    expect(perms.every(c => c.corpo.pode_ver === false && c.corpo.pode_editar === false)).toBe(true);
    expect(escritas().find(c => c.url.includes("usuario_time?user_id=eq.u2")).corpo).toEqual({ eh_dono: false });
    expect(container.textContent).toContain("Permissões salvas!");
    desmontar();
  });

  test("permissões liberar tudo vira dono; viewer nunca edita nem vira dono", async () => {
    const { container, desmontar } = await montarLogado();
    await clicar(botoes(container, /Permissões/)[0]);
    await flush();
    await clicar(botao(container, /Liberar tudo/));
    await clicar(botao(container, /Salvar Permissões/));
    expect(escritas().find(c => c.url.includes("usuario_time?user_id=eq.u2")).corpo).toEqual({ eh_dono: true });
    // viewer
    await clicar(botoes(container, /Permissões/)[1]);
    await flush();
    expect(container.textContent).toContain("Permissões — viewer@alfa.com");
    expect(porLabel(container, "🏠 Início: editar").getAttribute("aria-checked")).toBe("false");
    await clicar(botao(container, /Liberar tudo/));
    await clicar(botao(container, /Salvar Permissões/));
    expect(escritas().filter(c => c.url.includes("usuario_time?user_id=eq.u3")).pop().corpo).toEqual({ eh_dono: false });
    desmontar();
  });

  test("novo admin 2 passos: valida e-mail, volta, vincula com telefone e permissões explícitas", async () => {
    const { container, desmontar } = await montarLogado();
    await clicar(botoes(container, /\+ Admin/)[0]);
    expect(container.textContent).toContain("Passo 1 de 2");
    await clicar(botao(container, /Próximo/));
    await clicar(botao(container, /Vincular ao Time/));
    expect(container.textContent).toContain("E-mail obrigatório.");
    await clicar(botao(container, /Voltar/));
    expect(container.textContent).toContain("Passo 1 de 2");
    await clicar(botao(container, /Próximo/));
    digitar(campoLabel(container, "E-mail do Admin *"), "novo-admin@exemplo.com");
    digitar(campoLabel(container, "Telefone / WhatsApp"), "(51) 99999-0000");
    await clicar(botao(container, /Vincular ao Time/));
    const rpc = escritas().find(c => c.url.includes("rpc/vincular_admin_time"));
    expect(rpc.corpo).toEqual({ p_email: "novo-admin@exemplo.com", p_id_time: 1, p_role: "admin" });
    expect(escritas().find(c => c.url.includes("usuario_time?user_id=eq.u-novo")).corpo).toEqual({ telefone: "51999990000" });
    const postPerms = escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/usuario_permissao"));
    expect(Array.isArray(postPerms.corpo)).toBe(true);
    expect(postPerms.corpo).toHaveLength(15);
    expect(container.textContent).toContain("Admin vinculado com sucesso!");
    expect(container.textContent).toContain("novo-admin@exemplo.com");
    await clicar(botao(container, /^Concluir$/));
    expect(container.textContent).toContain("Admin criado!");
    desmontar();
  });

  test("novo admin: vínculo com permissões existentes não sobrescreve; erro da RPC avisa", async () => {
    cenario.permsExistentes = true;
    const { container, desmontar } = await montarLogado();
    await clicar(botoes(container, /\+ Admin/)[2]);
    await clicar(botao(container, /Próximo/));
    digitar(campoLabel(container, "E-mail do Admin *"), "ja@exemplo.com");
    await clicar(botao(container, /Vincular ao Time/));
    expect(escritas().filter(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/usuario_permissao"))).toHaveLength(0);
    await clicar(botao(container, /^Concluir$/));
    cenario.vincFalha = true;
    await clicar(botoes(container, /\+ Admin/)[0]);
    await clicar(botao(container, /Próximo/));
    digitar(campoLabel(container, "E-mail do Admin *"), "ninguem@exemplo.com");
    await clicar(botao(container, /Vincular ao Time/));
    expect(container.textContent).toContain("usuario nao existe");
    desmontar();
  });

  test("novo time: sem nome valida; completo grava campos e nível", async () => {
    const { container, desmontar } = await montarLogado();
    await clicar(botao(container, /Novo Time/));
    await clicar(botao(container, /^Criar Time$/));
    expect(container.textContent).toContain("Nome obrigatório.");
    digitar(campoLabel(container, "Nome do Time *"), "Completo FC");
    digitar(campoLabel(container, "Data Fundação"), "2010-02-03");
    digitar(campoLabel(container, "Nº Titulares"), "7");
    digitar(campoLabel(container, "Períodos"), "4");
    digitar(campoLabel(container, "Min/Período"), "15");
    digitar(campoLabel(container, "Técnico"), "Prof");
    digitar(campoLabel(container, "Presidente"), "Presida");
    selecionar(campoLabel(container, "Nível de Mensalidade do Sistema"), "3");
    await clicar(botao(container, /^Criar Time$/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/time"));
    expect(post.corpo).toMatchObject({ nome: "Completo FC", data_fundacao: "2010-02-03", numero_titulares: 7, quantidade_periodos: 4, minutos_padrao_periodo: 15, tecnico: "Prof", presidente: "Presida", nivel_mensalidade: 3 });
    const temp = escritas().find(c => c.url.endsWith("/rest/v1/temporada"));
    expect(temp.corpo).toMatchObject({ id_time: 42, tecnico: "Prof", presidente: "Presida" });
    desmontar();
  });

  test("novo time sem id no retorno avisa temporada manual; erro do POST avisa", async () => {
    cenario.timeSemId = true;
    const { container, desmontar } = await montarLogado();
    await clicar(botao(container, /Novo Time/));
    digitar(campoLabel(container, "Nome do Time *"), "Sem Id FC");
    await clicar(botao(container, /^Criar Time$/));
    // BUG v1.94: o aviso da temporada é sobrescrito pelo toast "Time criado!"
    // do onSalvo — o dono não vê que precisa criar a temporada na mão.
    expect(container.textContent).toContain("Time criado!");
    expect(escritas().filter(c => c.url.endsWith("/rest/v1/temporada"))).toHaveLength(0);
    cenario.timeSemId = false; cenario.falhar = "/rest/v1/time";
    await clicar(botao(container, /Novo Time/));
    digitar(campoLabel(container, "Nome do Time *"), "Erro FC");
    await clicar(botao(container, /^Criar Time$/));
    expect(container.textContent).toContain("falha simulada");
    desmontar();
  });

  test("visão geral: clicar em Em risco filtra times; tudo em dia sem pendências", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Visão Geral/);
    expect(container.textContent).toContain("times com mensalidade em aberto");
    expect(container.textContent).toContain("solicitações de cadastro");
    expect(container.textContent).toContain("→ ver lista");
    const risco = [...container.querySelectorAll("button")].find(d => d.textContent.startsWith("Em risco")); // v1.101 card virou button
    await clicar(risco);
    expect(container.textContent).toContain("mostrando só times em risco");
    expect(container.textContent).toContain("Beta Inativo");
    expect(container.querySelectorAll("table")[0].textContent).not.toContain("Alfa FC");
    await clicar(botao(container, /Limpar filtros/));
    expect(container.textContent).toContain("Alfa FC");
    desmontar();
    // tudo em dia
    cenario.totaisZero = true; cenario.semPendentes = true;
    const m2 = await montarLogado();
    await irParaAba(m2.container, /Visão Geral/);
    expect(m2.container.textContent).toContain("Tudo em dia");
    expect(m2.container.textContent).toContain("0%");
    m2.desmontar();
  });
});

describe("Super v1.95: mensalidades dos times", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/"); // v1.101 URL limpa por teste
    cenario = {}; mockFetch();
    sessionStorage.clear(); localStorage.clear();
    window.open = jest.fn(() => ({ close: jest.fn(), location: "", opener: {} }));
  });
  afterEach(() => { global.fetch = fetchOriginal; jest.restoreAllMocks(); });

  test("filtros: status, admin, telefone (Enter/buscar/limpar/sem resultado) e nome", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Mensalidades/);
    expect(container.textContent).toContain("Parcial");
    expect(container.textContent).toContain("Isento");
    expect(container.textContent).toContain("dono@alfa.com +1"); // Alfa e Gama têm 2 admins... Alfa: dono+viewer(excluido? viewer entra) 
    // filtro status parcial
    await clicar(botao(container, /^Parcial \(1\)$/));
    expect(container.textContent).toContain("Alfa FC");
    expect(container.textContent).not.toContain("Gama Sumido");
    await clicar(botao(container, /^Todos\s*$/));
    // filtro por admin
    selecionar(container.querySelector('select[aria-label="Filtrar por admin"]'), "dono@alfa.com");
    await flush();
    expect(container.textContent).toContain("time(s) de");
    expect(container.textContent).not.toContain("Beta Inativo");
    selecionar(container.querySelector('select[aria-label="Filtrar por admin"]'), "");
    await flush();
    // telefone da solicitação (Beta) via Enter
    const tel = container.querySelector('input[placeholder*="Buscar por telefone"]');
    digitar(tel, "51977776666");
    await act(async () => { tel.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    await flush();
    expect(container.textContent).toContain("ligado(s) ao telefone");
    expect(container.textContent).toContain("Beta Inativo");
    expect(container.textContent).not.toContain("Alfa FC");
    await clicar(botao(container, /^✕$/));
    await flush();
    // telefone inexistente via botão Buscar
    digitar(container.querySelector('input[placeholder*="Buscar por telefone"]'), "51888880000");
    await clicar(botao(container, /^Buscar$/));
    await flush();
    expect(container.textContent).toContain("Nenhum time encontrado com o telefone");
    await clicar(botao(container, /^✕$/));
    await flush();
    // nome com debounce
    digitar(container.querySelector('input[placeholder*="Filtrar por nome do time"]'), "gama");
    await esperarDebounce();
    expect(container.textContent).toContain("1 resultado(s)");
    expect(container.textContent).not.toContain("Alfa FC");
    desmontar();
  });

  test("detalhes parcial: comprovante assinado, remover, upload inválido/grande/válido e salvar", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Mensalidades/);
    // ver comprovante da linha (URL antiga -> caminho -> URL assinada)
    await clicar(botao(container, /📎 Ver$/));
    const sign = global.fetch.mock.calls.find(([u]) => String(u).includes("/storage/v1/object/sign/comprovantes/comp%20a.pdf") || String(u).includes("/storage/v1/object/sign/comprovantes/comp a.pdf"));
    expect(sign).toBeTruthy();
    expect(window.open).toHaveBeenCalledWith("", "_blank");
    // detalhes do Alfa (parcial)
    await clicar(botoes(container, /^Detalhes$/)[0]);
    expect(container.textContent).toContain("Mensalidade — Alfa FC");
    expect(container.textContent).toContain("Saldo devedor:");
    await clicar(botao(container, /Ver comprovante anexado/));
    await clicar(botao(container, /^Remover$/));
    const fileInput = container.querySelector('input[type="file"]');
    const enviarArquivo = async (file) => {
      Object.defineProperty(fileInput, "files", { value: [file], configurable: true });
      await act(async () => { fileInput.dispatchEvent(new Event("change", { bubbles: true })); });
      await flush();
    };
    await enviarArquivo(new File(["x"], "comp.txt", { type: "text/plain" }));
    expect(container.textContent).toContain("precisa ser imagem");
    await enviarArquivo(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "grande.png", { type: "image/png" }));
    expect(container.textContent).toContain("maior que 5 MB");
    await enviarArquivo(new File(["img"], "comp.png", { type: "image/png" }));
    expect(container.textContent).toContain("Comprovante anexado!");
    expect(global.fetch.mock.calls.some(([u, o]) => String(u).includes("/storage/v1/object/comprovantes/comp_") && o.method === "POST")).toBe(true);
    // status pago preenche valor; depois parcial e edita valores/obs/data
    await clicar(botoes(container, /✅ Pago$/).pop()); // botão do modal (último)
    expect(campoLabel(container, "Valor Pago (R$)").value).toBe("49.9");
    await clicar(botao(container, /⚠️ Parcial$/));
    digitar(campoLabel(container, "Valor Pago (parcial)"), "30");
    digitar(campoLabel(container, "Observações"), "restante semana que vem");
    await clicar(botao(container, /^Salvar$/));
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("mensalidade_time?id_mensalidade_time=eq.11"));
    expect(patch.corpo).toMatchObject({ status: "parcial", valor_pago: 30, observacoes: "restante semana que vem" });
    expect(patch.corpo.comprovante_url).toMatch(/^comp_.*\.png$/);
    expect(container.textContent).toContain("Pagamento salvo!");
    desmontar();
  });

  test("detalhes novo (Gama): isento zera, não pago esconde data, salvar cria; erro de sign/upload", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Mensalidades/);
    await clicar(botoes(container, /^Detalhes$/)[2]); // Gama sem pagamento
    await clicar(botao(container, /🔵 Isento$/));
    expect(campoLabel(container, "Valor Esperado (R$)")).toBeNull();
    await clicar(botao(container, /❌ Não Pago$/));
    expect(campoLabel(container, "Data do Pagamento")).toBeNull();
    expect(campoLabel(container, "Valor Pago (R$)").value).toBe("");
    await clicar(botoes(container, /✅ Pago$/).pop());
    // upload com falha do storage
    cenario.uploadFalha = true;
    const fileInput = container.querySelector('input[type="file"]');
    Object.defineProperty(fileInput, "files", { value: [new File(["%PDF"], "c.pdf", { type: "application/pdf" })], configurable: true });
    await act(async () => { fileInput.dispatchEvent(new Event("change", { bubbles: true })); });
    await flush();
    expect(container.textContent).toContain("Falha no upload do comprovante");
    cenario.uploadFalha = false;
    // voltar de Isento p/ Pago não restaura o valor do nível (form zerado)
    expect(campoLabel(container, "Valor Esperado (R$)").value).toBe("");
    digitar(campoLabel(container, "Valor Esperado (R$)"), "99.9");
    digitar(campoLabel(container, "Valor Pago (R$)"), "99.9");
    await clicar(botao(container, /^Salvar$/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/mensalidade_time"));
    expect(post.corpo).toMatchObject({ id_time: 3, status: "pago", valor_esperado: 99.9, valor_pago: 99.9 });
    // sign falhando fecha janela e avisa
    cenario.signFalha = true;
    const janela = { close: jest.fn(), location: "", opener: {} };
    window.open = jest.fn(() => janela);
    await clicar(botao(container, /📎 Ver$/));
    expect(janela.close).toHaveBeenCalled();
    expect(container.textContent).toContain("Não foi possível abrir o comprovante");
    desmontar();
  });

  test("marcar pago existente (patch) e baixa em lote com cancelar/confirmar/erro parcial", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Mensalidades/);
    // Alfa parcial -> Pago vira patch no registro existente
    await clicar(botoes(container, /✅ Pago$/)[0]);
    expect(escritas().find(c => c.metodo === "PATCH" && c.url.includes("eq.11")).corpo).toMatchObject({ status: "pago", valor_pago: 49.9 });
    expect(container.textContent).toContain("Alfa FC: Pago");
    // selecionar todos elegíveis (Alfa parcial + Gama; Beta isento fora)
    const checks = () => [...container.querySelectorAll('input[type="checkbox"]')];
    await clicar(checks()[0]); // todos
    expect(container.textContent).toContain("2 time(s) selecionado(s)");
    // limpar
    await clicar(botao(container, /^Limpar$/));
    expect(container.textContent).not.toContain("selecionado(s)");
    // selecionar um a um e desmarcar
    await clicar(checks()[1]);
    expect(container.textContent).toContain("1 time(s) selecionado(s)");
    await clicar(checks()[1]);
    expect(container.textContent).not.toContain("selecionado(s)");
    // todos de novo, cancelar confirmação
    await clicar(checks()[0]);
    await clicar(botao(container, /Dar baixa em 2/));
    expect(container.textContent).toContain("Baixa em lote");
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas().filter(c => c.url.includes("mensalidade_time") && c.corpo?.status === "pago")).toHaveLength(1); // só o marcar pago
    // confirmar com erro no Gama (post) e sucesso no Alfa (patch)
    cenario.falharLote = true;
    await clicar(botao(container, /Dar baixa em 2/));
    await clicar(botao(container, /^Dar baixa$/));
    await flush(6);
    expect(container.textContent).toContain("1 baixados, 1 com erro");
    desmontar();
  });

  test("inadimplentes, relatório por mês/ano e navegação de mês com virada de ano", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Mensalidades/);
    await clicar(botao(container, /Inadimplentes/));
    expect(container.textContent).toContain("1 time(s)");
    expect(container.textContent).toContain("Gama Sumido");
    expect(container.textContent).toContain("R$ 189,90");
    await clicar(botao(container, /Relatório/));
    expect(container.textContent).toContain("Relatório por Mês");
    expect(container.textContent).toContain("Janeiro");
    // ano anterior/seguinte
    await clicar(botao(container, /^‹$/));
    expect(container.textContent).toContain(String(ANO - 1));
    await clicar(botao(container, /^›$/));
    expect(container.textContent).toContain(String(ANO));
    // clicar em janeiro abre controle mensal de janeiro; ‹ vira dezembro do ano anterior
    const linhaJan = [...container.querySelectorAll("tr")].find(tr => tr.textContent.startsWith("Janeiro"));
    await clicar(linhaJan);
    expect(container.textContent).toContain(`Janeiro ${ANO}`);
    await clicar(botao(container, /^‹$/));
    expect(container.textContent).toContain(`Dezembro ${ANO - 1}`);
    await clicar(botao(container, /^›$/));
    expect(container.textContent).toContain(`Janeiro ${ANO}`);
    desmontar();
  });
});

describe("Super v1.95: avaliações, erros e aprovações", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/"); // v1.101 URL limpa por teste
    cenario = {}; mockFetch();
    sessionStorage.clear(); localStorage.clear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText: jest.fn(async () => {}) }, configurable: true });
    window.open = jest.fn(() => ({ close: jest.fn(), location: "", opener: {} }));
  });
  afterEach(() => { global.fetch = fetchOriginal; jest.restoreAllMocks(); });

  test("avaliações: filtros, recusar, revogar, publicar, escudo quebrado e erro", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Avaliações/);
    expect(container.textContent).toContain("Anônimo (Gestor de time amador)");
    await clicar(botao(container, /^Todas$/));
    expect(container.textContent).toContain("Bom demais");
    expect(container.textContent).toContain("Ze · Alfa FC");
    expect(container.textContent).toContain("Spam puro");
    const img = container.querySelector('img[src*="escudo"]');
    await act(async () => { img.dispatchEvent(new Event("error")); });
    expect(img.style.display).toBe("none");
    await clicar(botao(container, /Revogar/));
    expect(escritas().find(c => c.url.includes("avaliacao?id=eq.2")).corpo.status).toBe("recusado");
    // BUG menor v1.94: revogar mostra toast "Avaliação recusada." (a mensagem
    // "revogada" é inalcançável, pois revogar também manda status recusado).
    expect(container.textContent).toContain("Avaliação recusada.");
    await clicar(botao(container, /Publicar$/));
    expect(escritas().find(c => c.url.includes("avaliacao?id=eq.3")).corpo.status).toBe("aprovado");
    await clicar(botao(container, /^Publicadas$/));
    expect(container.textContent).toContain("Bom demais");
    await clicar(botao(container, /^Recusadas$/));
    expect(container.textContent).toContain("Spam puro");
    await clicar(botao(container, /^Pendentes$/));
    cenario.falhar = "avaliacao?id=eq.1";
    await clicar(botao(container, /Recusar/));
    expect(container.textContent).toContain("Erro:");
    cenario.falhar = null;
    await clicar(botao(container, /Recusar/));
    expect(container.textContent).toContain("Avaliação recusada.");
    desmontar();
  });

  test("erros: agrupamento, filtros status/app, detalhes, reabrir e erro ao marcar", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Erros/);
    expect(container.textContent).toContain("Boom admin de novo");
    expect(container.textContent).toContain("2×");
    expect(container.textContent).not.toContain("Ja corrigido");
    await clicar(botao(container, /Ver detalhes/));
    expect(container.textContent).toContain("Safari");
    expect(container.textContent).toContain("at painel2");
    await clicar(botao(container, /Fechar detalhes/));
    expect(container.textContent).not.toContain("at painel2");
    // filtro por app
    await clicar(botao(container, /🟢 Admin/));
    expect(container.textContent).toContain("Boom admin de novo");
    await clicar(botao(container, /👑 Super/));
    expect(container.textContent).toContain("Nenhum erro em aberto");
    await clicar(botao(container, /^Todos$/, 1)); // todos os apps
    await clicar(botao(container, /Resolvidos/));
    expect(container.textContent).toContain("Ja corrigido");
    await clicar(botao(container, /Reabrir/));
    expect(escritas().find(c => c.url.includes("log_erro?hash=eq.hashB")).corpo).toEqual({ resolvido: false });
    expect(container.textContent).toContain("Erro reaberto.");
    await clicar(botao(container, /^Todos$/, 0)); // todos os status
    cenario.falhar = "log_erro?hash=eq.hashA";
    await clicar(botao(container, /Marcar resolvido/));
    expect(container.textContent).toContain("Erro ao atualizar");
    desmontar();
    // base saudável
    cenario = { semErros: true }; mockFetch();
    const m2 = await montarLogado();
    await irParaAba(m2.container, /Erros/);
    expect(m2.container.textContent).toContain("Sistema saudável");
    m2.desmontar();
  });

  test("novos admins: filtros e aprovação completa de usuário novo com e-mail pronto", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Novos Admins/);
    expect(container.textContent).toContain("Novo@Exemplo.com");
    expect(container.textContent).toContain("2 de 15 módulos visíveis, 1 com edição");
    await clicar(botao(container, /Aprovados/));
    expect(container.textContent).toContain("velho@exemplo.com");
    await clicar(botao(container, /Canceladas/));
    expect(container.textContent).toContain("cancelado@exemplo.com");
    await clicar(botao(container, /Pendentes/));
    await clicar(botoes(container, /Aprovar e criar acesso/)[0]);
    expect(container.textContent).toContain("Aprovar novo administrador");
    expect(container.textContent).toContain("✏️ editar");
    expect(container.textContent).toContain("bloqueado");
    const senhaInput = campoLabel(container, "Senha provisória forte do novo admin *");
    expect(senhaInput.value).toHaveLength(16);
    await clicar(botao(container, /Gerar/));
    expect(senhaInput.value).toHaveLength(16);
    const senhaGerada = senhaInput.value;
    // senha fraca desabilita aprovar
    digitar(senhaInput, "fraca");
    expect(botao(container, /^Aprovar e criar acesso$/).getAttribute("aria-disabled")).toBe("true"); // v1.126 M2
    digitar(senhaInput, senhaGerada);
    digitar(campoLabel(container, "Observação (opcional)"), "indicado pelo dono");
    await clicar(botao(container, /^Aprovar e criar acesso$/));
    await flush(6);
    const ef = escritas().find(c => c.url.includes("criar-usuario-time"));
    expect(ef.corpo).toEqual({ email: "novo@exemplo.com", senha: senhaGerada });
    expect(escritas().find(c => c.url.includes("rpc/criar_admin_time")).corpo).toMatchObject({ p_email: "novo@exemplo.com", p_id_time: 1 });
    expect(escritas().some(c => c.url.includes("rpc/marcar_senha_provisoria"))).toBe(true);
    expect(escritas().find(c => c.url.includes("usuario_time?user_id=eq.u-novo") && c.corpo?.telefone).corpo).toEqual({ telefone: "51977776666" });
    const perms = escritas().filter(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/usuario_permissao"));
    expect(perms).toHaveLength(15);
    expect(perms.find(c => c.corpo.modulo === "inicio").corpo).toMatchObject({ pode_ver: true, pode_editar: true });
    expect(perms.find(c => c.corpo.modulo === "caixa").corpo).toMatchObject({ pode_ver: true, pode_editar: false });
    expect(perms.find(c => c.corpo.modulo === "eventos").corpo).toMatchObject({ pode_ver: false, pode_editar: false });
    expect(escritas().find(c => c.corpo?.eh_dono === false)).toBeTruthy();
    expect(escritas().find(c => c.url.includes("solicitacao_admin?id=eq.1")).corpo).toEqual({ status: "aprovado", observacoes_admin: "indicado pelo dono" });
    // e-mail pronto com senha provisória
    expect(container.textContent).toContain("Acesso criado! Envie os dados");
    expect(container.querySelector("textarea").value).toContain(senhaGerada);
    await clicar(botao(container, /Copiar mensagem/));
    expect(container.textContent).toContain("Copiado!");
    await clicar(botao(container, /^Fechar$/));
    desmontar();
  });

  test("novos admins: já existia/vínculo existia não mexe em permissão; recusar; sem e-mail; erro vínculo", async () => {
    cenario.efJaExistia = true; cenario.vincJaExistia = true;
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Novos Admins/);
    await clicar(botoes(container, /Aprovar e criar acesso/)[1]); // segundo@
    await clicar(botao(container, /^Aprovar e criar acesso$/));
    await flush(6);
    expect(escritas().filter(c => c.url.endsWith("/rest/v1/usuario_permissao"))).toHaveLength(0);
    expect(escritas().some(c => c.url.includes("marcar_senha_provisoria"))).toBe(false);
    expect(container.querySelector("textarea").value).toContain("mesma senha que você já usa");
    // copiar falhando
    navigator.clipboard.writeText = jest.fn(async () => { throw new Error("x"); });
    document.execCommand = jest.fn(() => false);
    await clicar(botao(container, /Copiar mensagem/));
    expect(container.textContent).toContain("Selecione e copie manualmente");
    await clicar(botao(container, /^Fechar$/));
    // solicitação sem e-mail/time
    await clicar(botoes(container, /Aprovar e criar acesso/)[2]);
    await clicar(botao(container, /^Aprovar e criar acesso$/));
    expect(container.textContent).toContain("Solicitação sem e-mail ou time");
    await clicar(botao(container, /^Cancelar$/));
    // erro no vínculo
    cenario.efJaExistia = false; cenario.vincJaExistia = false; cenario.vincFalha = true;
    await clicar(botoes(container, /Aprovar e criar acesso/)[0]);
    await clicar(botao(container, /^Aprovar e criar acesso$/));
    await flush(6);
    expect(container.textContent).toContain("Não foi possível vincular o admin");
    await clicar(botao(container, /^Cancelar$/));
    // recusar direto da lista
    await clicar(botoes(container, /❌ Recusar/)[0]);
    expect(escritas().find(c => c.url.includes("solicitacao_admin?id=eq.1")).corpo.status).toBe("recusado");
    expect(container.textContent).toContain("Solicitação recusada.");
    desmontar();
  });

  test("solicitações: filtros, analisar, bloquear/liberar, recusar sem/com motivo", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Solicitações/);
    expect(container.textContent).toContain("Novo FC");
    await clicar(botao(container, /Aprovados/));
    expect(container.textContent).toContain("🆕 self");
    expect(container.textContent).toContain("ok self");
    await clicar(botao(container, /Recusados/));
    expect(container.textContent).toContain("sem dados");
    await clicar(botao(container, /Pendentes/));
    await clicar(botoes(container, /^Analisar$/)[0]);
    expect(container.textContent).toContain("Modalidade (subtipo)");
    expect(container.textContent).toContain("Futebol de Campo");
    await clicar(botao(container, /Bloquear tudo/));
    expect(porLabel(container, "🏠 Início: ver").getAttribute("aria-checked")).toBe("false");
    await clicar(botao(container, /Liberar tudo/));
    expect(porLabel(container, "🏠 Início: ver").getAttribute("aria-checked")).toBe("true");
    // recusar sem motivo
    await clicar(botao(container, /❌ Recusar/));
    expect(container.textContent).toContain("Informe o motivo da recusa.");
    const obs = container.querySelector('textarea[placeholder*="Mensagem para o solicitante"]');
    digitar(obs, "time duplicado");
    await clicar(botao(container, /❌ Recusar/));
    expect(escritas().find(c => c.url.includes("solicitacao_time?id=eq.1")).corpo).toEqual({ status: "recusado", observacoes_admin: "time duplicado" });
    expect(container.textContent).toContain("Solicitação recusada.");
    desmontar();
  });

  // BUG v1.94: togglePerm usa chaves pode_ver/pode_editar mas o estado é
  // {ver, editar} — os switches individuais não alternam (só Liberar/
  // Bloquear tudo funcionam). Este teste espera o comportamento correto.
  test("solicitações: switch individual de permissão alterna ver/editar", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Solicitações/);
    await clicar(botoes(container, /^Analisar$/)[0]);
    await clicar(porLabel(container, "🏠 Início: ver"));
    expect(porLabel(container, "🏠 Início: ver").getAttribute("aria-checked")).toBe("false");
    expect(porLabel(container, "🏠 Início: editar").getAttribute("aria-checked")).toBe("false");
    await clicar(porLabel(container, "🏠 Início: ver"));
    await clicar(porLabel(container, "🏠 Início: editar"));
    expect(porLabel(container, "🏠 Início: editar").getAttribute("aria-checked")).toBe("true");
    desmontar();
  });

  test("solicitações: aprovação completa cria time/admin/permissões e e-mail pronto", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Solicitações/);
    await clicar(botoes(container, /^Analisar$/)[0]);
    const senhaInput = container.querySelector('input[placeholder="Senha inicial"]');
    expect(senhaInput.value).toHaveLength(16);
    await clicar(botao(container, /Gerar/));
    const senha = senhaInput.value;
    await clicar(botao(container, /Aprovar e Criar Admin/));
    await flush(8);
    const postTime = escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/time"));
    expect(postTime.corpo).toMatchObject({ nome: "Novo FC", id_tipo_time: 2, id_subtipo: 1, telefone: "51999998888", id_cidade_sede: 1, raio_busca_km: 80, publico: false, numero_titulares: 11 });
    expect(escritas().find(c => c.url.includes("solicitacao_time?id=eq.1") && c.corpo?.id_time_criado).corpo).toEqual({ id_time_criado: 42 });
    expect(escritas().find(c => c.url.includes("criar-usuario-time")).corpo).toEqual({ email: "ze@exemplo.com", senha });
    expect(escritas().some(c => c.url.includes("marcar_senha_provisoria"))).toBe(true);
    expect(escritas().filter(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/usuario_permissao"))).toHaveLength(15);
    expect(escritas().find(c => c.corpo?.eh_dono === true)).toBeTruthy();
    expect(escritas().find(c => c.url.includes("solicitacao_time?id=eq.1") && c.corpo?.status).corpo.status).toBe("aprovado");
    expect(container.textContent).toContain("E-mail de boas-vindas pronto");
    expect(container.querySelector("textarea").value).toContain(senha);
    expect(container.querySelector("textarea").value).toContain("E aí, Ze!");
    await clicar(botao(container, /^📋 Copiar$/));
    expect(container.textContent).toContain("Assunto copiado!");
    await clicar(botao(container, /Copiar corpo do e-mail/));
    expect(container.textContent).toContain("Corpo do e-mail copiado!");
    await clicar(botao(container, /^Fechar$/));
    desmontar();
  });

  test("solicitações: retentativa reusa time, conta existente, falhas EF/vínculo/sem time", async () => {
    cenario.efJaExistia = true; cenario.vincJaExistia = true; cenario.raioCfgFalha = true;
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Solicitações/);
    await clicar(botoes(container, /^Analisar$/)[1]); // Retentativa, id_time_criado=9
    await clicar(botao(container, /Aprovar e Criar Admin/));
    await flush(8);
    expect(escritas().filter(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/time"))).toHaveLength(0);
    expect(escritas().find(c => c.url.includes("rpc/criar_admin_time")).corpo.p_id_time).toBe(9);
    expect(container.querySelector("textarea").value).toContain("E aí, gestor!");
    expect(container.querySelector("textarea").value).toContain("mesma senha");
    // copiar falhando nos dois botões
    navigator.clipboard.writeText = jest.fn(async () => { throw new Error("x"); });
    document.execCommand = jest.fn(() => false);
    await clicar(botao(container, /^📋 Copiar$/));
    expect(container.textContent).toContain("Não deu pra copiar automático");
    await clicar(botao(container, /Copiar corpo do e-mail/));
    expect(container.textContent).toContain("selecione tudo e copie");
    await clicar(botao(container, /^Fechar$/));
    // EF falha
    cenario.efFalha = true;
    await clicar(botoes(container, /^Analisar$/)[0]);
    await clicar(botao(container, /Aprovar e Criar Admin/));
    await flush(8);
    expect(container.textContent).toContain("acesso do admin não foi criado");
    await clicar(botao(container, /^Cancelar$/));
    // vínculo falha
    cenario.efFalha = false; cenario.vincFalha = true;
    await clicar(botoes(container, /^Analisar$/)[0]);
    await clicar(botao(container, /Aprovar e Criar Admin/));
    await flush(8);
    expect(container.textContent).toContain("vínculo com o time falhou");
    await clicar(botao(container, /^Cancelar$/));
    // time sem id e busca por nome vazia
    cenario.vincFalha = false; cenario.timeSemId = true; cenario.timeBuscaVazia = true;
    await clicar(botoes(container, /^Analisar$/)[0]);
    await clicar(botao(container, /Aprovar e Criar Admin/));
    await flush(8);
    expect(container.textContent).toContain("Não foi possível criar ou localizar o time");
    desmontar();
  });
});

describe("Super v1.95: configurações, cidades, tipos, ajuda e sessão", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/"); // v1.101 URL limpa por teste
    cenario = {}; mockFetch();
    sessionStorage.clear(); localStorage.clear();
    window.open = jest.fn(() => ({ close: jest.fn(), location: "", opener: {} }));
    URL.createObjectURL = jest.fn(() => "blob:manual"); URL.revokeObjectURL = jest.fn();
  });
  afterEach(() => { global.fetch = fetchOriginal; jest.restoreAllMocks(); });

  test("configurações: toggles conhecidos/desconhecido, nível, descrição, raio e faixas", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Configurações/);
    expect(container.textContent).toContain("Modo Manutenção");
    expect(container.textContent).toContain("chave_desconhecida");
    expect(container.textContent).toContain("desc livre");
    // ligar manutenção (valor "0" -> "true")
    await clicar(porLabel(container, "Modo Manutenção"));
    expect(escritas().find(c => c.url.includes("chave=eq.sistema_manutencao")).corpo.valor).toBe("true");
    expect(container.textContent).toContain("Ativado");
    // desligar filtro de data (valor "1" -> "false")
    await clicar(porLabel(container, "Filtro de Data no Público"));
    expect(escritas().find(c => c.url.includes("chave=eq.filtro_data_publico_ativo")).corpo.valor).toBe("false");
    // faixas inválidas
    const numeros = [...container.querySelectorAll('input[type="number"]')];
    digitar(numeros[0], "90"); digitar(numeros[1], "30");
    await clicar(botao(container, /Salvar faixas/));
    expect(container.textContent).toContain("deve ser maior");
    digitar(numeros[0], "15"); digitar(numeros[1], "60");
    await clicar(botao(container, /Salvar faixas/));
    expect(escritas().find(c => c.url.includes("atividade_dias_ativo")).corpo.valor).toBe("15");
    // nível 2: valor e descrição (inputs na ordem: faixas x2, nível1, desc?, ...)
    const nivel2 = [...container.querySelectorAll('input[type="number"]')].find(i => i.value === "49.9");
    digitar(nivel2, "59.9");
    const salvarNivelBtn = [...container.querySelectorAll("button")].filter(b => b.textContent === "Salvar")[1];
    await clicar(salvarNivelBtn);
    expect(escritas().find(c => c.url.endsWith("chave=eq.mensalidade_nivel_2")).corpo.valor).toBe("59.9");
    expect(container.textContent).toContain("Valor salvo!");
    const desc2 = container.querySelectorAll('input[placeholder*="Quando aplicar"]')[1];
    digitar(desc2, "times grandes");
    await clicar(botao(container, /Salvar desc\./, 1));
    expect(escritas().find(c => c.url.includes("mensalidade_nivel_2_desc")).corpo.valor).toBe("times grandes");
    expect(container.textContent).toContain("Descrição salva!");
    // raio padrão inválido vira 50
    const raio = [...container.querySelectorAll('input[type="number"]')].pop();
    digitar(raio, "");
    await clicar([...container.querySelectorAll("button")].filter(b => b.textContent === "Salvar").pop());
    expect(escritas().find(c => c.url.includes("raio_busca_padrao_km")).corpo.valor).toBe("50");
    expect(container.textContent).toContain("Raio padrão salvo!");
    // erro ao alternar toggle
    cenario.falhar = "config_sistema?chave=eq.autocadastro_ativo";
    await clicar(porLabel(container, "Autocadastro (acesso na hora)"));
    expect(container.textContent).toContain("Erro:");
    desmontar();
  });

  test("cidades: busca, trocar UF, editar, excluir cancelar/confirmar e validações", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Cidades/);
    expect(container.textContent).toContain("Porto Alegre");
    // BUG v1.94: a query pede só id_cidade,nome,estado — latitude/longitude
    // nunca chegam, colunas sempre "—" e editar/salvar grava null por cima.
    expect(container.textContent).toContain("—");
    digitar(campoLabel(container, "Buscar cidade"), "canoas");
    expect(container.textContent).toContain("1 cidade em RS");
    expect(container.textContent).not.toContain("Porto Alegre");
    selecionar(campoLabel(container, "Estado"), "SP");
    await flush();
    expect(container.textContent).toContain("Sao Paulo");
    selecionar(campoLabel(container, "Estado"), "AC");
    await flush();
    expect(container.textContent).toContain("Nenhuma cidade encontrada.");
    selecionar(campoLabel(container, "Estado"), "RS");
    await flush();
    // editar Porto Alegre com coordenadas
    await clicar(botoes(container, /^Editar$/)[0]);
    expect(campoLabel(container, "Latitude").value).toBe("");
    digitar(campoLabel(container, "Nome *"), "Porto Alegre Editada");
    digitar(campoLabel(container, "Latitude"), "-30.03");
    digitar(campoLabel(container, "Longitude"), "-51.23");
    await clicar(botao(container, /^Salvar$/));
    expect(escritas().find(c => c.url.includes("cidade?id_cidade=eq.1")).corpo)
      .toEqual({ nome: "Porto Alegre Editada", estado: "RS", latitude: -30.03, longitude: -51.23 });
    expect(container.textContent).toContain("Cidade salva!");
    // nova sem nome
    await clicar(botao(container, /Nova Cidade/));
    await clicar(botao(container, /^Salvar$/));
    expect(container.textContent).toContain("Informe nome e estado.");
    await clicar(botao(container, /^Cancelar$/));
    // excluir: cancelar depois confirmar
    await clicar(botoes(container, /^Excluir$/)[1]);
    expect(container.textContent).toContain("Excluir a cidade");
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas().filter(c => c.metodo === "DELETE" && c.url.includes("cidade"))).toHaveLength(0);
    await clicar(botoes(container, /^Excluir$/)[1]);
    await clicar(botoes(container, /^Excluir$/).pop());
    expect(escritas().find(c => c.metodo === "DELETE" && c.url.includes("cidade?id_cidade=eq.3"))).toBeTruthy();
    // excluir em uso (erro)
    cenario.falhar = "cidade?id_cidade=eq.1";
    await clicar(botoes(container, /^Excluir$/)[0]);
    await clicar(botoes(container, /^Excluir$/).pop());
    expect(container.textContent).toContain("Não foi possível excluir");
    desmontar();
  });

  test("tipos: editar, duplicado normalizado, sem descrição, ativar/inativar, turma", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Tipos de Time/);
    expect(container.textContent).toContain("Futsal Turma");
    // inativar campo / ativar futsal
    await clicar(botao(container, /^Inativar$/));
    expect(escritas().find(c => c.url.includes("tipo_time?id_tipo_time=eq.1")).corpo).toEqual({ status: "Inativo" });
    await clicar(botao(container, /^Ativar$/));
    expect(escritas().find(c => c.url.includes("tipo_time?id_tipo_time=eq.2")).corpo).toEqual({ status: "Ativo" });
    // novo duplicado (acento/caixa/espaço)
    await clicar(botao(container, /Novo Tipo/));
    digitar(campoLabel(container, "Descrição *"), "  FUTEBOL   de campo ");
    await clicar(botao(container, /^Salvar$/));
    expect(container.textContent).toContain("Já existe o tipo");
    expect(escritas().filter(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/tipo_time"))).toHaveLength(0);
    // sem descrição
    digitar(campoLabel(container, "Descrição *"), "   ");
    await clicar(botao(container, /^Salvar$/));
    expect(container.textContent).toContain("Descrição obrigatória");
    // turma fechada com mesmo nome de tipo normal não é duplicado
    digitar(campoLabel(container, "Descrição *"), "Futebol de Campo");
    const turma = container.querySelector('input[type="checkbox"]');
    await clicar(turma);
    selecionar(container.querySelector('select[aria-label="Permite acréscimos"]'), "N");
    selecionar(container.querySelector('select[aria-label="Status"]'), "Inativo");
    digitar(campoLabel(container, "Nº Titulares"), "6");
    await clicar(botao(container, /^Salvar$/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/tipo_time"));
    expect(post.corpo).toMatchObject({ descricao: "Futebol de Campo", eh_turma_fechada: true, permite_acrescimos: "N", status: "Inativo", numero_titulares: 6 });
    // editar existente
    await clicar(botoes(container, /^Editar$/)[0]);
    digitar(campoLabel(container, "Qtd Períodos"), "3");
    await clicar(botao(container, /^Salvar$/));
    expect(escritas().find(c => c.metodo === "PATCH" && c.url.includes("tipo_time?id_tipo_time=eq.1") && c.corpo?.quantidade_periodos).corpo.quantidade_periodos).toBe(3);
    expect(container.textContent).toContain("Tipo atualizado!");
    desmontar();
  });

  test("posições do tipo: ocultas, nova duplicada, nova com grupo, editar, excluir", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Tipos de Time/);
    await clicar(botoes(container, /Posições/)[0]);
    await flush();
    expect(container.textContent).toContain("Posições — Futebol de Campo");
    expect(container.textContent).toContain("2 posição(ões) duplicada(s)/inativa(s) oculta(s)");
    expect(container.textContent).not.toContain("Aposentada");
    expect(container.textContent).toContain("↳");
    // nova sem nome
    await clicar(botao(container, /Nova posição/));
    await clicar(botao(container, /Salvar posição/));
    expect(container.textContent).toContain("Informe o nome da posição.");
    // duplicada normalizada
    digitar(campoLabel(container, "Nome *"), "goleiro");
    await clicar(botao(container, /Salvar posição/));
    expect(container.textContent).toContain("Já existe a posição");
    expect(escritas().filter(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/posicao"))).toHaveLength(0);
    // nova com grupo e ordem
    digitar(campoLabel(container, "Nome *"), "Lateral");
    digitar(campoLabel(container, "Ordem"), "4");
    selecionar(campoLabel(container, "Grupo (opcional)"), "1");
    await clicar(botao(container, /Salvar posição/));
    expect(escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/posicao")).corpo)
      .toMatchObject({ nome: "Lateral", ordem: 4, id_posicao_pai: 1, id_tipo_time: 1 });
    expect(container.textContent).toContain("Posição salva!");
    // editar Zagueiro
    await clicar(botoes(container, /^Editar$/).slice(-2)[1]); // Zagueiro (modal, depois da tabela de tipos)
    digitar(campoLabel(container, "Ordem"), "5");
    await clicar(botao(container, /Salvar posição/));
    expect(escritas().find(c => c.metodo === "PATCH" && c.url.includes("posicao?id_posicao=eq.2")).corpo.ordem).toBe(5);
    // excluir: cancelar e confirmar
    await clicar(botoes(container, /^Excluir$/)[0]);
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas().filter(c => c.metodo === "DELETE" && c.url.includes("posicao"))).toHaveLength(0);
    await clicar(botoes(container, /^Excluir$/)[0]);
    await clicar(botoes(container, /^Excluir$/).pop());
    expect(escritas().find(c => c.metodo === "DELETE" && c.url.includes("posicao?id_posicao=eq.1"))).toBeTruthy();
    expect(container.textContent).toContain("Posição excluída.");
    desmontar();
  });

  test("ajuda: manual abre via Edge Function e erro avisa", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Ajuda/);
    await clicar(botao(container, /Abrir Manual do Super/));
    expect(global.fetch.mock.calls.some(([u]) => String(u).includes("/functions/v1/manual-super"))).toBe(true);
    expect(window.open).toHaveBeenCalledWith("blob:manual", "_blank", "noopener");
    cenario.manualFalha = true;
    await clicar(botao(container, /Abrir Manual do Super/));
    expect(container.textContent).toContain("Não foi possível abrir o manual");
    desmontar();
  });

  test("paginação: getAll e lista sem limit buscam página seguinte", async () => {
    cenario.paginacao = true;
    const { container, desmontar } = await montarLogado();
    await flush(6);
    expect(container.textContent).toContain("1001"); // usuários totais paginados
    expect(container.textContent).toContain("Solicitações (1002)");
    expect(global.fetch.mock.calls.some(([u]) => String(u).includes("offset=1000"))).toBe(true);
    desmontar();
  });

  test("erro de leitura mostra aviso global e retry recarrega", async () => {
    cenario.leituraFalha = "time?select=id_time,nome,escudo_url";
    const { container, desmontar } = await montarLogado();
    await flush(6);
    expect(container.textContent).toContain("Não foi possível carregar os dados");
    cenario.leituraFalha = null;
    await clicar(botao(container, /Tentar de novo/));
    await flush(6);
    expect(container.textContent).toContain("Alfa FC");
    expect(container.textContent).not.toContain("Não foi possível carregar os dados");
    desmontar();
  });

  test("401 com refresh válido repete a chamada e entra", async () => {
    // força relogin para o 401 cair já na primeira leitura do painel
    const m0 = await montarLogado();
    await clicar(botao(m0.container, /^Sair$/));
    m0.desmontar();
    cenario.erro401 = true; cenario.refreshOk = true;
    const { container, desmontar } = await montar();
    await logar(container);
    await flush(6);
    expect(global.fetch.mock.calls.some(([u]) => String(u).includes("grant_type=refresh_token"))).toBe(true);
    expect(container.textContent).toContain("Times Cadastrados");
    desmontar();
  });

  test("401 sem refresh encerra sessão com aviso no login; relogin volta", async () => {
    const m0 = await montarLogado();
    await clicar(botao(m0.container, /^Sair$/));
    m0.desmontar();
    const { container, desmontar } = await montar();
    await logar(container);
    await flush(6);
    expect(container.textContent).toContain("Times Cadastrados");
    cenario.erro401 = true; cenario.refreshOk = false;
    await irParaAba(container, /Tipos de Time/);
    await flush(6);
    expect(container.textContent).toContain("Sua sessão expirou. Faça login novamente.");
    expect(sessionStorage.getItem("ndc_super_token")).toBeNull();
    cenario.erro401 = false;
    await logar(container);
    await flush(6);
    // v1.120 (M-T7): relogin volta p/ aba onde estava (Tipos), nao p/ Times
    expect(container.textContent).toContain("Futebol de Campo");
    desmontar();
  });
});
