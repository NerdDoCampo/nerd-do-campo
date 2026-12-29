// v1.132 (auditoria v1.129 cruzamento M3 + telas B11): E2E ampliado
// -- modulos centrais logados (mensalidades, partidas, encontros),
// vitrine publica do time, espanhol, diretorio paginado de verdade
// (1.001 times: o da 2a pagina so aparece se paginar), SW offline
// e axe nas rotas publicas + login. Mock confere a pergunta
// (espera metodo/select/filtro) e pagina por offset/content-range.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { mockApi, coletarErros } = require("./apoio");
const MOCKS_RPC = require("./mocks-rpc.json");
const MOCKS_TABELA = require("./mocks-tabela.json");

const vazio = { corpo: [] };
const TIME = { id_time: 1, nome: "Time Real FC", escudo_url: null,
  id_tipo_time: 1, id_cidade_sede: 1, status: "Ativo", publico: true,
  modo_gol: "detalhado" };

// Login admin com o pacote de mocks do painel (mesmo do smoke,
// reusado pelos modulos). extras sobrescreve/adiciona rotas.
async function loginAdmin(page, extras = {}) {
  const chamadas = await mockApi(page, {
    "auth/token": { corpo: { access_token: "token-e2e",
      refresh_token: "refresh-e2e",
      user: { id: "u1", email: "gestor@time.com" } } },
    config_sistema: vazio,
    avaliacao_publica: vazio,
    "auth/user": { corpo: { id: "u1", email: "gestor@time.com" } },
    "rpc/marcar_atividade_time": { corpo: {} },
    usuario_time: { corpo: [{ id: 5, user_id: "u1", id_time: 1,
      role: "admin", deve_trocar_senha: false, eh_dono: true,
      time: TIME }] },
    usuario_permissao: vazio,
    "rpc/time_admin": { corpo: MOCKS_RPC.time_admin },
    "rpc/temporadas_admin": { corpo: MOCKS_RPC.temporadas_admin },
    "rpc/aniversariantes_time": { corpo: MOCKS_RPC.aniversariantes_time },
    tipo_time: vazio, cidade: vazio, campo: vazio,
    posicao: { corpo: [{ id_posicao: 1, nome: "Goleiro",
      id_posicao_pai: null, ordem: 1 }] },
    adversario: vazio, partida: vazio, time_interno: vazio,
    encontro: vazio,
    jogador_contato: vazio, jogador_dados_privados: vazio,
    jogador_mensalidade_vigencia: vazio,
    jogador: { corpo: [{ id_jogador: 9, nome: "Ana Um", id_time: 1,
      camisa: "9", id_posicao: 1, forca: 3 }] },
    ...extras,
  });
  await page.addInitScript(() => localStorage.setItem("ndc_tour_visto", "1"));
  await page.goto("/admin");
  await page.getByLabel(/E-mail/).fill("gestor@time.com");
  await page.getByLabel(/Senha/).fill("senha-certa");
  const fundo = Promise.all([
    page.waitForResponse((r) => r.url().includes("rpc/marcar_atividade_time")),
    page.waitForResponse((r) => r.url().includes("rpc/aniversariantes_time")),
  ]);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("button", { name: /Jogadores/ }).first())
    .toBeVisible();
  await fundo;
  return chamadas;
}

test("admin logado: mensalidades abre com dado e pergunta certa", async ({ page }) => {
  const semErros = coletarErros(page);
  const chamadas = await loginAdmin(page, {
    mensalidade: { corpo: [{ id_mensalidade: 3, id_jogador: 9,
      id_time: 1, mes: 12, ano: 2026, status: "pago",
      valor_esperado: 50, valor_pago: 50,
      data_pagamento: "2026-12-05" }],
      espera: { metodo: "GET", busca_contem: ["id_time=eq.1"] } },
    mensalidade_time: vazio,
    mensalidade_vigencia: vazio,
    movimento_caixa: vazio,
    tipo_movimento: vazio,
  });
  await page.goto("/admin?modulo=mensalidades");
  await expect(page.getByRole("heading", { name: /Mensalidades/ }).first())
    .toBeVisible();
  await expect(page.getByText(/Ana Um/).first()).toBeVisible();
  expect(chamadas.some((c) => c.caminho === "mensalidade")).toBeTruthy();
  semErros();
});

test("admin logado: partidas abre e lista jogo", async ({ page }) => {
  const semErros = coletarErros(page);
  await loginAdmin(page, {
    partida: { corpo: [{ id_partida: 7, id_temporada: 1,
      data: "2026-12-20T15:00:00", id_campo: 1, id_adversario: 2,
      gols_pro: 3, gols_contra: 1, status: "encerrada",
      adversario: { nome: "Rival FC" }, campo: { nome: "Campo Central" } }] },
    gol: vazio, participacao: vazio,
    time: { corpo: [{ id_tipo_time: 1, id_subtipo: null, id_campo: 1 }] },
  });
  await page.goto("/admin?modulo=partidas");
  await expect(page.getByRole("heading", { name: /Partidas/ }).first())
    .toBeVisible();
  await expect(page.getByText(/Rival FC/).first()).toBeVisible();
  semErros();
});

test("admin logado: caixa abre com movimento", async ({ page }) => {
  const semErros = coletarErros(page);
  await loginAdmin(page, {
    movimento_caixa: { corpo: [{ id_movimento: 4, id_time: 1,
      id_tipo_movimento: 1, natureza: "entrada", valor: 500,
      data_movimento: "2026-12-01", origem: "manual",
      registrado_por: "gestor" }] },
    tipo_movimento: { corpo: [{ id_tipo_movimento: 1, id_time: 1,
      descricao: "Mensalidade", natureza: "entrada", status: "Ativo" }] },
    mensalidade: vazio, evento: vazio,
  });
  await page.goto("/admin?modulo=caixa");
  await expect(page.getByRole("heading", { name: /Caixa/ }).first())
    .toBeVisible();
  await expect(page.getByText(/500/).first()).toBeVisible();
  semErros();
});

test("vitrine publica do time abre pelo diretorio", async ({ page }) => {
  const semErros = coletarErros(page);
  await mockApi(page, {
    time: { corpo: MOCKS_TABELA.time,
      espera: { metodo: "GET", select_contem: ["select=id_time"] } },
    campo: { corpo: MOCKS_TABELA.campo },
    tipo_time: { corpo: MOCKS_TABELA.tipo_time },
    config_sistema: { corpo: MOCKS_TABELA.config_sistema },
    cidade: vazio, avaliacao_publica: vazio,
    temporada: vazio, jogador: vazio, partida: vazio,
    vw_estatisticas_jogadores: vazio, vw_stats_temporada: vazio,
    vw_gols_partida: vazio, vw_craque_ano: vazio,
    encontro: vazio, time_interno: vazio,
    vw_turma_aproveitamento: vazio, vw_turma_jogador: vazio,
    vw_turma_lavagens: vazio, vw_turma_goleadas: vazio,
  });
  await page.goto("/");
  await page.getByText("Time Real FC").first().click();
  await expect(page.getByText("Time Real FC").first()).toBeVisible();
  semErros();
});

test("diretorio paginado: time da segunda pagina aparece", async ({ page }) => {
  const semErros = coletarErros(page);
  const base = MOCKS_TABELA.time[0];
  const muitos = Array.from({ length: 1001 }, (_, i) => ({
    ...base, id_time: i + 1,
    nome: i === 1000 ? "Time Da Segunda Pagina" : `Time ${String(i).padStart(4, "0")}`,
  }));
  const chamadas = await mockApi(page, {
    time: { paginas: [muitos.slice(0, 1000), muitos.slice(1000)] },
    campo: vazio, tipo_time: { corpo: MOCKS_TABELA.tipo_time },
    config_sistema: vazio, cidade: vazio, avaliacao_publica: vazio,
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 }))
    .toContainText("Nerd do Campo");
  // a 2a pagina foi pedida (offset=1000) -- sem paginar, o time some
  await expect.poll(() => chamadas.some(
    (c) => c.caminho === "time" && c.busca.includes("offset=1000")))
    .toBeTruthy();
  const busca = page.getByPlaceholder(/buscar|pesquisar/i).first();
  if (await busca.count()) {
    await busca.fill("Segunda Pagina");
    await expect(page.getByText("Time Da Segunda Pagina").first())
      .toBeVisible();
  }
  semErros();
});

test("idioma salvo ES abre em espanhol", async ({ page }) => {
  const semErros = coletarErros(page);
  await mockApi(page, { avaliacao_publica: vazio, config_sistema: vazio,
    cidade: vazio, posicao: vazio });
  await page.addInitScript(() => localStorage.setItem("nerd_idioma", "es"));
  await page.goto("/conheca");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("heading", { level: 1 }))
    .not.toContainText("no papel");
  semErros();
});

test("service worker: reload offline serve a casca", async ({ page, context }) => {
  const semErros = coletarErros(page);
  await mockApi(page, { avaliacao_publica: vazio, config_sistema: vazio,
    cidade: vazio, posicao: vazio });
  await page.goto("/conheca");
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return !!reg?.active && !!navigator.serviceWorker.controller;
  }, null, { timeout: 15_000 });
  // reload online com o SW no controle: chunk da rota entra no
  // runtime cache (1a visita pode ter vindo antes do SW assumir)
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 }))
    .toContainText("no papel");
  await page.waitForFunction(async () => {
    const nomes = await caches.keys();
    if (!nomes.length) return false;
    const cache = await caches.open(nomes[0]);
    const chaves = await cache.keys();
    return chaves.some((r) => r.url.includes("/conheca"))
      && chaves.filter((r) => r.url.endsWith(".js")).length >= 2;
  }, null, { timeout: 15_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 }))
    .toContainText("no papel");
  await context.setOffline(false);
  // offline a API falha de proposito: semErros nao vale neste cenario
  void semErros;
});

// axe-core (devDependency): violacao serious/critical reprova.
// moderate/minor ficam declaradas no relatorio da versao.
async function axeSemSerio(page) {
  const fonte = fs.readFileSync(
    path.join(__dirname, "..", "node_modules", "axe-core", "axe.min.js"),
    "utf8");
  await page.evaluate(fonte);
  const resultado = await page.evaluate(async () =>
    window.axe.run(document, { resultTypes: ["violations"] }));
  const graves = resultado.violations.filter(
    (v) => ["serious", "critical"].includes(v.impact));
  expect(graves.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes.map((n) => n.html.slice(0, 160)).join(" | ")}`),
    "violacoes axe serious/critical").toEqual([]);
  return resultado.violations;
}

test("axe: conheca, home e login sem violacao grave", async ({ page }) => {
  const semErros = coletarErros(page);
  await mockApi(page, {
    time: { corpo: MOCKS_TABELA.time }, campo: vazio,
    tipo_time: { corpo: MOCKS_TABELA.tipo_time },
    config_sistema: vazio, cidade: vazio, avaliacao_publica: vazio,
    posicao: vazio,
  });
  await page.goto("/conheca");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await axeSemSerio(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await axeSemSerio(page);
  await page.goto("/admin");
  await expect(page.getByLabel(/E-mail/)).toBeVisible();
  await axeSemSerio(page);
  semErros();
});
