/**
 * Interação/escrita v1.93: Super.jsx (antes 2,6% — só o login renderizava
 * no smoke). Login real com fetch mockado (senha errada, sem superadmin,
 * rede Safari), dashboard com escrita (inativar, destaque, observação,
 * novo time, revogar admin) e as abas gravando: visão geral, mensalidades
 * (marcar pago), avaliações (aprovar), erros (resolver), tipos, cidades
 * e configurações (toggle/faixas). Cada escrita é conferida no fetch.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import SuperApp from "./Super";
import { assentar } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
if (!global.crypto || !global.crypto.getRandomValues) {
  Object.defineProperty(global, "crypto", { value: require("crypto").webcrypto });
}

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
const agora = new Date().toISOString();
const TIME = {
  id_time: 1, nome: "Time Real FC", escudo_url: null, id_campo: 1, data_fundacao: "2020-01-01",
  numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45, permite_acrescimos: "N",
  data_fim: null, tecnico: null, presidente: null, publico: true, id_tipo_time: 1, id_cidade_sede: 1,
  status: "Ativo", raio_busca_km: 50, destaque: false, id_subtipo: null, modo_gol: "detalhado",
  temporada: [{ id_temporada: 1, nome: "2026" }],
  usuario_time: [{ user_id: "u2", role: "admin" }],
  time_observacao_super: { observacao: null },
  cidade: { estado: "RS" },
};
const CONFIGS = [
  { chave: "cadastro_time_ativo", valor: "true", descricao: null, atualizado_em: agora },
  { chave: "autocadastro_ativo", valor: "false", descricao: null, atualizado_em: agora },
  { chave: "atividade_dias_ativo", valor: "30", descricao: null, atualizado_em: agora },
  { chave: "atividade_dias_risco", valor: "90", descricao: null, atualizado_em: agora },
  { chave: "raio_busca_padrao_km", valor: "50", descricao: null, atualizado_em: agora },
  { chave: "mensalidade_nivel_1", valor: "0", descricao: null, atualizado_em: agora },
  { chave: "mensalidade_nivel_2", valor: "49.9", descricao: null, atualizado_em: agora },
];

// cenario: { senhaOk, ehSuper, redeFalha }
function mockFetch(cenario = {}) {
  const { senhaOk = true, ehSuper = true, redeFalha = false } = cenario;
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    const metodo = (opts.method || "GET").toUpperCase();
    if (redeFalha && u.includes("/auth/v1/token")) throw new TypeError("Load failed");
    if (u.includes("/auth/v1/token")) {
      return senhaOk
        ? respostaJson({ access_token: "tok-super", refresh_token: "ref-super", user: { id: "u1" } })
        : respostaJson({ error: "invalid_grant", error_description: "Invalid login credentials" }, false, 400);
    }
    if (u.includes("/auth/v1/logout")) return respostaJson({});
    if (u.includes("usuario_time?user_id=eq.u1&role=eq.superadmin")) return respostaJson(ehSuper ? [{ id: 1 }] : []);
    if (metodo === "PATCH" || metodo === "DELETE") return respostaJson([{ id: 1, id_time: 1 }]);
    if (metodo === "POST" && u.includes("/rest/v1/time") && !u.includes("rpc/")) return respostaJson([{ id_time: 42 }]);
    if (metodo === "POST" && !u.includes("/rpc/")) return respostaJson([{ id: 1 }]);
    if (u.includes("rpc/super_times_ids")) return respostaJson([1]);
    if (u.includes("rpc/times_super_resumo")) return respostaJson([{ id_time: 1, nivel_mensalidade: 2, ultima_atividade: agora, telefone: "51999999999" }]);
    if (u.includes("rpc/listar_usuarios_time")) return respostaJson([{ id: 5, user_id: "u2", email: "admin@exemplo.com", nome_time: "Time Real FC", id_time: 1, role: "admin", criado_em: agora, last_sign_in_at: null, eh_dono: true }]);
    if (u.includes("rpc/totais_mensalidade_sistema")) return respostaJson([{ total_recebido: 100, total_esperado: 200, total_pendente: 100, qtd_pago: 1, qtd_nao_pago: 1 }]);
    if (u.includes("rpc/avaliacoes_super")) return respostaJson([{ id: 3, nota: 5, status: "pendente", texto: "Muito bom o sistema", publicar_identidade: true, nome_exibicao: "Ze", nome_time: "Time Real FC", criado_em: agora, time: { nome: "Time Real FC", escudo_url: null } }]);
    if (u.includes("/rpc/")) return respostaJson({ ok: true });
    if (u.includes("config_sistema?chave=in.")) return respostaJson(CONFIGS.filter(c => c.chave.startsWith("atividade_")));
    if (u.includes("config_sistema?chave=like.")) return respostaJson(CONFIGS.filter(c => c.chave.startsWith("mensalidade_nivel_")));
    if (u.includes("config_sistema?")) return respostaJson(CONFIGS);
    if (u.includes("time?select=id_time,nome,escudo_url")) return respostaJson([TIME]);
    if (u.includes("time?select=id_time,nome,nivel_mensalidade")) return respostaJson([{ id_time: 1, nome: "Time Real FC", nivel_mensalidade: 2, status: "Ativo", time_observacao_super: { observacao: null } }]);
    if (u.includes("time?select=id_time&order")) return respostaJson([{ id_time: 1 }]);
    if (u.includes("usuario_time?select=id,user_id")) return respostaJson([{ id: 5, user_id: "u2", id_time: 1, role: "admin", criado_em: agora, telefone: null, deve_trocar_senha: false, eh_dono: true }]);
    if (u.includes("solicitacao_time?select=id&status=eq.pendente")) return respostaJson([{ id: 1 }]);
    if (u.includes("solicitacao_admin?select=id&status=eq.pendente")) return respostaJson([{ id: 2 }]);
    if (u.includes("avaliacao?select=id&status=eq.pendente")) return respostaJson([{ id: 3 }]);
    if (u.includes("log_erro?select=hash")) return respostaJson([{ hash: "abc123" }]);
    if (u.includes("log_erro?select=id,")) return respostaJson([{ id: 1, hash: "abc123", mensagem: "Boom no painel", stack: "at x", criado_em: agora, app: "admin", versao: "1.92.0", origem: "window", url: "/admin", navegador: "Safari", id_time: 1, resolvido: false }]);
    if (u.includes("solicitacao_time?select=id,nome_time")) return respostaJson([{ id: 1, nome_time: "Novo FC", id_tipo_time: 1, cidade: "Porto Alegre", nome_responsavel: "Ze", email_responsavel: "ze@exemplo.com", telefone: "51999999999", status: "pendente", observacoes_admin: null, criado_em: agora, origem: "self" }]);
    if (u.includes("solicitacao_admin?select=id,id_time")) return respostaJson([{ id: 2, id_time: 1, email: "novo@exemplo.com", telefone: "51988888888", permissoes: {}, status: "pendente", observacoes_admin: null, criado_em: agora, time: { nome: "Time Real FC" } }]);
    if (u.includes("tipo_time?")) return respostaJson([{ id_tipo_time: 1, descricao: "Futebol de Campo", status: "Ativo", numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45, permite_acrescimos: "S", eh_turma_fechada: false }]);
    if (u.includes("cidade?estado=eq.")) return respostaJson([{ id_cidade: 1, nome: "Porto Alegre", estado: "RS", latitude: -30.03, longitude: -51.23 }]);
    if (u.includes("posicao?id_tipo_time=eq.")) return respostaJson([{ id_posicao: 1, nome: "Goleiro", descricao: null, ordem: 1, id_posicao_pai: null, data_fim: null, observacoes: null, id_tipo_time: 1 }]);
    if (u.includes("mensalidade_time?")) return respostaJson([]);
    return respostaJson([]);
  });
}
const escritas = () => global.fetch.mock.calls
  .map(([url, opts = {}]) => ({ url: String(url), metodo: (opts.method || "GET").toUpperCase(), headers: opts.headers || {}, corpo: opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : null }))
  .filter(c => c.metodo !== "GET" && !c.url.includes("/auth/v1/"));

async function montar() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<SuperApp />); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
function digitar(input, valor) {
  const proto = input.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function clicar(el) { await act(async () => { el.click(); }); await act(async () => {}); await act(async () => {}); }
const botao = (container, re) => [...container.querySelectorAll("button")].find(b => re.test(b.textContent));
async function logar(container) {
  digitar(container.querySelector('input[type="email"]'), "dono@exemplo.com");
  digitar(container.querySelector('input[type="password"]'), "senha-do-dono");
  await clicar(botao(container, /^Entrar$/));
  await act(async () => {});
}
// sessao vive no modulo: se caiu no login, loga; se ja esta no painel, segue
async function montarLogado() {
  const m = await montar();
  if (m.container.querySelector('input[type="password"]')) await logar(m.container);
  return m;
}
async function irParaAba(container, re) {
  await clicar(botao(container, re));
  await act(async () => {});
  await act(async () => {});
}

describe("Super: login e dashboard com escrita (v1.93)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/"); /* v1.101 URL limpa por teste */ sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("senha errada: erro claro e continua no login", async () => {
    mockFetch({ senhaOk: false });
    const { container, desmontar } = await montar();
    await logar(container);
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/E-mail ou senha incorretos/);
    expect(container.textContent).not.toContain("Times Cadastrados");
    desmontar();
  });

  test("rede do Safari no login: mensagem amigável, sem travar no loading", async () => {
    mockFetch({ redeFalha: true });
    const { container, desmontar } = await montar();
    await logar(container);
    const alerta = container.querySelector('[role="alert"]').textContent;
    expect(alerta).toMatch(/Sem conexão/);
    expect(alerta).toContain("Load failed"); // detalhe técnico preservado p/ o dono
    expect(botao(container, /^Entrar$/).disabled).toBe(false);
    desmontar();
  });

  test("conta sem superadmin não entra", async () => {
    mockFetch({ ehSuper: false });
    const { container, desmontar } = await montar();
    await logar(container);
    expect(container.textContent).not.toContain("Times Cadastrados");
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
    desmontar();
  });

  test("login ok: dashboard lista time/admin e grava inativar+destaque+observação", async () => {
    mockFetch();
    const { container, desmontar } = await montar();
    await logar(container);
    expect(container.textContent).toContain("Times Cadastrados");
    expect(container.textContent).toContain("Time Real FC");
    expect(container.textContent).toContain("admin@exemplo.com");
    expect(container.textContent).toMatch(/1 solicitação pendente/);
    await clicar(botao(container, /^Inativar$/));
    expect(escritas().find(c => c.metodo === "PATCH" && c.url.includes("time?id_time=eq.1")).corpo)
      .toEqual({ status: "Inativo" });
    await clicar(botao(container, /Destaque/));
    expect(escritas().filter(c => c.metodo === "PATCH")[1].corpo).toEqual({ destaque: true });
    // observação interna: clicar, digitar, sair do campo grava upsert
    const celula = [...container.querySelectorAll("button")].find(d => d.textContent === "✏️ adicionar");
    await clicar(celula);
    const area = container.querySelector("textarea");
    digitar(area, "Time parceiro, cuidar bem");
    await act(async () => { area.blur(); });
    await act(async () => {});
    const upsert = escritas().find(c => c.url.includes("time_observacao_super"));
    expect(upsert.metodo).toBe("POST");
    expect(upsert.corpo).toMatchObject({ id_time: 1, observacao: "Time parceiro, cuidar bem" });
    // v1.96 (C1): upsert com headers proprios nao pode perder auth
    expect(upsert.headers).toHaveProperty("apikey"); // valor vazio no teste (sem env); presenca + Authorization provam o C1
    expect(upsert.headers.Authorization).toBe("Bearer tok-super");
    expect(upsert.headers.Prefer).toContain("resolution=merge-duplicates");
    // v1.96 (A2): ordenar a lista de times por teclado (botao + aria-sort)
    const btnOrdem = [...container.querySelectorAll("button")].find(b => b.getAttribute("aria-label") === "Ordenar por Time");
    expect(btnOrdem).toBeTruthy();
    await clicar(btnOrdem);
    expect(btnOrdem.closest("th").getAttribute("aria-sort")).toMatch(/ascending|descending/);
    desmontar();
  });

  test("novo time: cria time + temporada inicial; revogar admin confirma e apaga", async () => {
    mockFetch();
    const { container, desmontar } = await montarLogado();
    expect(container.textContent).toContain("Times Cadastrados");
    await clicar(botao(container, /Novo Time/));
    const inputNome = [...container.querySelectorAll("input")].find(i => i.placeholder.includes("Flamengo"));
    digitar(inputNome, "Estrela do Bairro FC");
    await clicar(botao(container, /^Criar Time$/));
    const postTime = escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/time"));
    expect(postTime.corpo).toMatchObject({ nome: "Estrela do Bairro FC", numero_titulares: 11 });
    const postTemp = escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/temporada"));
    expect(postTemp.corpo.id_time).toBe(42);
    expect(container.textContent).toContain("Time criado!");
    // revogar acesso do admin (com confirmação)
    await clicar(botao(container, /^Revogar$/));
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await clicar([...container.querySelectorAll("button")].filter(b => b.textContent === "Revogar").pop()); // botão do diálogo (último)
    expect(escritas().find(c => c.metodo === "DELETE").url).toContain("usuario_time?id=eq.5");
    desmontar();
  });
});

describe("Super: abas gravando (v1.93)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/"); /* v1.101 URL limpa por teste */ mockFetch(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("visão geral mostra arrecadação e saúde da base", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Visão Geral/);
    expect(container.textContent).toContain("Arrecadação");
    expect(container.textContent).toContain("50%"); // 100 de 200
    expect(container.textContent).toContain("Saúde da base");
    expect(container.textContent).toContain("Times ativos");
    desmontar();
  });

  test("mensalidades: marcar pago grava o valor do nível", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Mensalidades/);
    expect(container.textContent).toContain("Time Real FC");
    await clicar(botao(container, /✅ Pago/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.includes("mensalidade_time"));
    expect(post).toBeTruthy();
    expect(post.corpo).toMatchObject({ id_time: 1, status: "pago", valor_pago: 49.9, valor_esperado: 49.9 });
    desmontar();
  });

  test("avaliações: aprovar publica (PATCH status)", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Avaliações/);
    expect(container.textContent).toContain("Muito bom o sistema");
    await clicar(botao(container, /Aprovar e publicar/));
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("avaliacao?id=eq.3"));
    expect(patch.corpo.status).toBe("aprovado");
    expect(container.textContent).toContain("Avaliação aprovada e publicada!");
    desmontar();
  });

  test("erros: marcar resolvido grava por hash", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Erros/);
    expect(container.textContent).toContain("Boom no painel");
    await clicar(botao(container, /Marcar resolvido/));
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("log_erro?hash=eq.abc123"));
    expect(patch.corpo).toEqual({ resolvido: true });
    desmontar();
  });

  test("tipos de time: novo tipo grava; cidades: nova cidade grava", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Tipos de Time/);
    expect(container.textContent).toContain("Futebol de Campo");
    await clicar(botao(container, /Novo Tipo/));
    const inputDesc = [...container.querySelectorAll("input")].find(i => i.value === "");
    digitar(inputDesc, "Society Teste");
    await clicar(botao(container, /Salvar/));
    const postTipo = escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/tipo_time"));
    expect(postTipo.corpo).toMatchObject({ descricao: "Society Teste" });
    await irParaAba(container, /Cidades/);
    expect(container.textContent).toContain("Porto Alegre");
    await clicar(botao(container, /Nova Cidade/));
    const rotuloNome = [...container.querySelectorAll("label")].find(l => l.textContent === "Nome *");
    const inputCidade = document.getElementById(rotuloNome.htmlFor);
    digitar(inputCidade, "Canoas");
    await clicar(botao(container, /^Salvar$/));
    const postCidade = escritas().find(c => c.metodo === "POST" && c.url.endsWith("/rest/v1/cidade"));
    expect(postCidade.corpo).toMatchObject({ nome: "Canoas", estado: "RS" });
    desmontar();
  });

  test("configurações: toggle desliga cadastro e faixas salvam os dois dias", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Configurações/);
    const sw = container.querySelector('button[role="switch"][aria-label="Cadastro de Times"]');
    expect(sw.getAttribute("aria-checked")).toBe("true");
    await clicar(sw);
    const patchToggle = escritas().find(c => c.url.includes("config_sistema?chave=eq.cadastro_time_ativo"));
    expect(patchToggle.corpo.valor).toBe("false");
    await clicar(botao(container, /Salvar faixas/));
    const faixas = escritas().filter(c => c.url.includes("atividade_dias_"));
    expect(faixas.map(c => c.corpo.valor).sort()).toEqual(["30", "90"]);
    desmontar();
  });

  test("solicitações e novos admins listam pendentes; ajuda renderiza", async () => {
    const { container, desmontar } = await montarLogado();
    await irParaAba(container, /Solicitações/);
    expect(container.textContent).toContain("Novo FC");
    await irParaAba(container, /Novos Admins/);
    expect(container.textContent).toContain("novo@exemplo.com");
    await irParaAba(container, /Ajuda/);
    expect(container.textContent.length).toBeGreaterThan(100);
    desmontar();
  });

  test("sair revoga e volta pro login", async () => {
    const { container, desmontar } = await montarLogado();
    expect(container.textContent).toContain("Times Cadastrados");
    await clicar(botao(container, /^Sair$/));
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
    expect(sessionStorage.getItem("ndc_super_token")).toBeNull();
    desmontar();
  });
});
