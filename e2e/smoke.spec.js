// v1.117 (auditoria v1.115 cruzamento M2): smoke de navegador real.
// Fluxo de tela de verdade (roteamento, chunk lazy, clique, rede
// interceptada), nao so API nem Jest simulado. Sem segredo: o build
// do E2E usa host/chave falsos e nada sai da maquina.
const { test, expect } = require("@playwright/test");
const { mockApi, coletarErros } = require("./apoio");

test("conheca abre, service worker registra e demo leva ao login", async ({ page }) => {
  const semErros = coletarErros(page);
  await mockApi(page, { avaliacao_publica: { corpo: [] }, config_sistema: { corpo: [] } });
  await page.goto("/conheca");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("no papel");
  await expect(page).toHaveTitle(/Nerd do Campo/);
  // SW real registrado e cache da versao criado (offline nao e so promessa)
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return false;
    const chaves = await caches.keys();
    return chaves.some((c) => c.startsWith("nerd-do-campo-"));
  }, null, { timeout: 15_000 });
  await page.getByRole("link", { name: /Ver funcionando/ }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText("Painel Admin")).toBeVisible();
  await expect(page.getByLabel(/E-mail/)).toBeVisible();
  semErros();
});

test("rota inexistente mostra 404 com saida p/ conheca", async ({ page }) => {
  const semErros = coletarErros(page);
  await mockApi(page, { avaliacao_publica: { corpo: [] } });
  await page.goto("/rota-que-nao-existe");
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await page.getByRole("link", { name: "Conhecer o Nerd do Campo" }).click();
  await expect(page).toHaveURL(/\/conheca$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("no papel");
  semErros();
});

test("confirmar presenca: escolher nome, vou e registrar", async ({ page }) => {
  const semErros = coletarErros(page);
  const chamadas = await mockApi(page, {
    "rpc/confirmacao_dados": {
      corpo: {
        tipo: "partida",
        info: { titulo: "Partida vs Rival FC", nome_time: "Time Real FC",
          quando: "2099-12-20T14:00:00", local: "Campo Central" },
        jogadores: [
          { id_jogador: 1, nome: "Ana Um", apelido: null, data_fim: null },
          { id_jogador: 2, nome: "Bia Dois", apelido: null, data_fim: null },
        ],
        confirmacoes: [],
      },
    },
    "rpc/confirmacao_responder": { corpo: {} },
  });
  await page.goto("/confirmar?t=token-e2e");
  await page.getByRole("button", { name: /Ana Um/ }).click();
  await page.getByRole("button", { name: /Vou/ }).click();
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByText("Resposta registrada! Obrigado.")).toBeVisible();
  const envio = chamadas.find((c) => c.caminho === "rpc/confirmacao_responder");
  expect(envio).toBeTruthy();
  expect(envio.corpo.p_id_jogador).toBe(1);
  expect(envio.corpo.p_status).toBe("vou");
  semErros();
});

test("confirmar com link invalido explica em vez de tela muda", async ({ page }) => {
  const semErros = coletarErros(page);
  await mockApi(page, {
    "rpc/confirmacao_dados": { corpo: { erro: "link_invalido" } },
  });
  await page.goto("/confirmar?t=token-morto");
  await expect(page.getByRole("alert")).toContainText("Link inválido ou expirado.");
  await expect(page.getByRole("link", { name: "Conhecer o Nerd do Campo" })).toBeVisible();
  semErros();
});

test("craque: tocar no proprio nome, escolher e votar", async ({ page }) => {
  const semErros = coletarErros(page);
  const chamadas = await mockApi(page, {
    "rpc/craque_dados": {
      corpo: {
        estado: "aberta",
        jogo: { titulo: "Time x Rival", data: "2099-12-20", tipo: "partida" },
        elegiveis: [
          { id_jogador: 1, nome: "Ana Um", apelido: null, camisa: 10, foto_url: null },
          { id_jogador: 2, nome: "Bia Dois", apelido: null, camisa: 5, foto_url: null },
        ],
      },
    },
    "rpc/craque_votar": { corpo: {} },
  });
  await page.goto("/craque?t=token-e2e");
  await expect(page.getByText("Primeiro, toque no seu nome.")).toBeVisible();
  await page.getByRole("button", { name: /Ana Um/ }).click();
  await expect(page.getByText("Agora toque em quem brilhou hoje.")).toBeVisible();
  await page.getByRole("button", { name: /Bia Dois/ }).click();
  await page.getByRole("button", { name: /Confirmar meu voto/ }).click();
  await expect(page.getByText(/Voto registrado!/)).toBeVisible();
  const voto = chamadas.find((c) => c.caminho === "rpc/craque_votar");
  expect(voto).toBeTruthy();
  expect(voto.corpo.p_id_votante).toBe(1);
  expect(voto.corpo.p_id_votado).toBe(2);
  semErros();
});

test("admin: login com credencial errada mostra erro e nao entra", async ({ page }) => {
  const semErros = coletarErros(page);
  const chamadas = await mockApi(page, {
    "auth/token": { status: 400, corpo: { error: "invalid_grant" } },
    config_sistema: { corpo: [] },
  });
  await page.goto("/admin");
  await page.getByLabel(/E-mail/).fill("gestor@time.com");
  await page.getByLabel(/Senha/).fill("senha-errada");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "E-mail ou senha incorretos." })).toBeVisible();
  await expect(page).toHaveURL(/\/admin$/);
  const login = chamadas.find((c) => c.caminho === "auth/token");
  expect(login).toBeTruthy();
  expect(login.busca).toContain("grant_type=password");
  expect(login.corpo.email).toBe("gestor@time.com");
  semErros();
});

// v1.120 (auditoria v1.118 cruzamento M2): fluxo AUTENTICADO em
// navegador real -- login certo abre o painel, modulo lazy
// (Jogadores) carrega e salvar escreve no servidor com o corpo
// certo. Antes o E2E so tinha publico/login errado; o coracao
// logado so era provado em jsdom.
test("admin logado: painel abre, jogadores (lazy) e salvar jogador escreve", async ({ page }) => {
  const semErros = coletarErros(page);
  const time = { id_time: 1, nome: "Time Real FC", escudo_url: null, id_tipo_time: 1,
    id_cidade_sede: 1, status: "Ativo", publico: true, modo_gol: "detalhado" };
  const vazio = { corpo: [] };
  const chamadas = await mockApi(page, {
    "auth/token": { corpo: { access_token: "token-e2e", refresh_token: "refresh-e2e",
      user: { id: "u1", email: "gestor@time.com" } } },
    config_sistema: vazio,
    avaliacao_publica: vazio,
    "auth/user": { corpo: { id: "u1", email: "gestor@time.com" } },
    "rpc/marcar_atividade_time": { corpo: {} },
    usuario_time: { corpo: [{ id: 5, user_id: "u1", id_time: 1, role: "admin",
      deve_trocar_senha: false, eh_dono: true, time }] },
    usuario_permissao: vazio,
    "rpc/time_admin": { corpo: time },
    "rpc/temporadas_admin": { corpo: [{ id_temporada: 1, nome: "2026",
      data_inicio: "2026-01-01", data_fim: "2026-12-31", atual: true }] },
    "rpc/aniversariantes_time": vazio,
    tipo_time: vazio,
    cidade: vazio,
    campo: vazio,
    posicao: { corpo: [{ id_posicao: 1, nome: "Goleiro", id_posicao_pai: null, ordem: 1 }] },
    adversario: vazio,
    partida: vazio,
    time_interno: vazio,
    encontro: vazio,
    jogador_contato: { corpo: [{ id_jogador: 9 }] },
    jogador_dados_privados: { corpo: [{ id_jogador: 9 }] },
    jogador_mensalidade_vigencia: vazio,
    jogador: ({ metodo }) => metodo === "POST"
      ? { corpo: [{ id_jogador: 9, nome: "Ana Um", id_time: 1 }] }
      : { corpo: [] },
  });
  await page.addInitScript(() => localStorage.setItem("ndc_tour_visto", "1"));
  await page.goto("/admin");
  await page.getByLabel(/E-mail/).fill("gestor@time.com");
  await page.getByLabel(/Senha/).fill("senha-certa");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  // painel logado: menu lateral com os modulos
  await expect(page.getByRole("button", { name: /Jogadores/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Jogadores/ }).first().click();
  await expect(page).toHaveURL(/modulo=jogadores/);
  await page.getByRole("button", { name: "+ Novo Jogador" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Nome *", { exact: false }).first().fill("Ana Um");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Jogador criado!")).toBeVisible();
  const escrita = chamadas.find((c) => c.caminho === "jogador" && c.metodo === "POST");
  expect(escrita).toBeTruthy();
  expect(escrita.corpo.nome).toBe("Ana Um");
  expect(escrita.corpo.id_time).toBe(1);
  semErros();
});
