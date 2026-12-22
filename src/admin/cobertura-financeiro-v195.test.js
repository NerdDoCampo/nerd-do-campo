/**
 * Cobertura v1.95: interação real de financeiro.jsx (CrudTiposMov,
 * CrudCaixa, RelatorioFinanceiro) e mensalidades.jsx
 * (CrudMensalidades). Fetch mockado no padrão v1.93/v1.94; XLSX falso
 * que REGISTRA abas/linhas, download/Blob/popup falsos que registram o
 * conteúdo exportado — asserções sobre valores, corpos de escrita e
 * conteúdo de CSV/Excel/PDF, não só "não quebrou".
 *
 * Datas relativas a hoje (marco = 2 meses atrás, movimentos passados e
 * futuros) para a suíte não quebrar na virada do mês/ano.
 *
 * Bugs caracterizados aqui (comportamento atual, relatados ao dono):
 * 1) Caixa: exportar Excel SEM filtro quebra (const `resumo` local
 *    sombreia o resumo do caixa na própria inicialização -> erro ao
 *    ler resumo.qtdFuturos; nenhum arquivo, nenhum aviso na tela).
 *    Com filtro ativo o Excel sai (curto-circuito esconde o erro).
 * 2) Mensalidades: jogador quitado por crédito anterior abre o modal
 *    como "Pago" com valor_pago 0; salvar sem mexer grava nao_pago.
 * 3) Mensalidades: data_fim dentro do mês (saiu hoje) tira o jogador
 *    da cobrança do próprio mês de saída.
 * 4) Caixa: filtro por temporada exclui venda_evento do evento da
 *    temporada (só origem "evento" entra).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IdiomaProvider } from "../i18n";
import { CrudTiposMov, CrudCaixa, RelatorioFinanceiro } from "./financeiro";
import { CrudMensalidades, STATUS_CFG } from "./mensalidades";
import { assentar } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

// XLSX falso registrável (carregarXLSX faz import("xlsx") dinâmico).
jest.mock("xlsx", () => {
  const utils = {
    book_new: jest.fn(() => ({ SheetNames: [], Sheets: {} })),
    json_to_sheet: jest.fn((linhas) => ({ linhas })),
    aoa_to_sheet: jest.fn((linhas) => ({ linhas })),
    book_append_sheet: jest.fn((wb, ws, nome) => {
      wb.SheetNames.push(nome); wb.Sheets[nome] = ws;
    }),
    sheet_to_json: jest.fn(() => []),
  };
  const api = { utils, writeFile: jest.fn(), read: jest.fn(), write: jest.fn() };
  global.__xlsxFake = api;
  return { __esModule: true, default: api, ...api };
});

// ── Datas relativas ──────────────────────────────────────────────
// v1.102: "hoje" do app e America/Sao_Paulo (hojeLocalYMD); o teste em
// maquina UTC divergia entre 00h-03h UTC e quebrava 4 casos sem bug.
const _hojeSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const HOJE = new Date(_hojeSP + "T12:00:00");
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dia = (delta) => { const d = new Date(HOJE); d.setDate(d.getDate() + delta); return ymd(d); };
const mesOffset = (delta) => {
  const d = new Date(HOJE.getFullYear(), HOJE.getMonth() + delta, 1);
  return { ano: d.getFullYear(), mes: d.getMonth() + 1 };
};
const ymdMes = (delta, diaDoMes = 10) => {
  const { ano, mes } = mesOffset(delta);
  return `${ano}-${String(mes).padStart(2, "0")}-${String(diaDoMes).padStart(2, "0")}`;
};
const M2 = mesOffset(-2), M1 = mesOffset(-1), M0 = mesOffset(0), M1F = mesOffset(1);

// ── Dados ────────────────────────────────────────────────────────
const TIME = {
  id_time: 1, nome: "Time Real FC", valor_mensalidade: 50,
  saldo_inicial: 100, saldo_inicial_data: dia(-70),
  cobranca_desde_ano: M2.ano, cobranca_desde_mes: M2.mes,
  id_tipo_time: 1, id_subtipo: null, id_campo: 1,
};
const TEMPORADAS = [
  { id_temporada: 1, id_time: 1, nome: "Temporada Recente", data_inicio: dia(-45), data_fim: dia(-15) },
  { id_temporada: 2, id_time: 1, nome: "Temporada Aberta", data_inicio: dia(-5), data_fim: dia(30) },
];
const TIPOS = [
  { id_tipo_movimento: 1, id_time: 1, descricao: "Mensalidade", natureza: "receita", status: "Ativo", codigo: "mensalidade" },
  { id_tipo_movimento: 2, id_time: 1, descricao: "Patrocínio local", natureza: "receita", status: "Ativo", codigo: null },
  { id_tipo_movimento: 3, id_time: 1, descricao: "Arbitragem local", natureza: "despesa", status: "Ativo", codigo: null },
  { id_tipo_movimento: 4, id_time: 1, descricao: "Aluguel do campo", natureza: "despesa", status: "Inativo", codigo: null },
  { id_tipo_movimento: 5, id_time: 1, descricao: "Doação local", natureza: "receita", status: "Inativo", codigo: null },
];
const tipo = (id) => TIPOS.find(t => t.id_tipo_movimento === id);
const mov = (id_movimento, delta, natureza, valor, origem, idTipo, extra = {}) => ({
  id_movimento, id_time: 1, id_tipo_movimento: idTipo, natureza, valor,
  data_movimento: dia(delta), observacao: null, origem,
  id_partida: null, id_evento: null, id_mensalidade: null, id_encontro: null,
  registrado_por: "gestor@exemplo.com",
  tipo_movimento: idTipo ? { descricao: tipo(idTipo).descricao } : null,
  evento: null, partida: null, encontro: null, ...extra,
});
// Passado: receitas 845, despesas 200, inicial 100 -> saldo atual 745.
// Futuro: +150/-70 -> previsto 80, projetado 825 (2 lançamentos).
const MOVS = [
  mov(1, -60, "receita", 200, "mensalidade", 1, { observacao: "Mensalidades do mês" }),
  mov(2, -50, "despesa", 50, "partida", 3, { observacao: "Arbitragem do clássico", partida: { data: dia(-50), adversario: { nome: "Rival FC" } } }),
  mov(3, -40, "receita", 300, "evento", 2, { observacao: "=2+2 fórmula", evento: { nome: "Festa do Time", id_temporada: 1 } }),
  mov(4, -30, "despesa", 80, "manual", 4, { observacao: "Aluguel campo nerd" }),
  mov(5, -20, "receita", 120, "venda_evento", 2, { observacao: "Cartões vendidos", evento: { nome: "Festa do Time", id_temporada: 1 } }),
  mov(6, -10, "despesa", 30, "encontro", 3, { encontro: { data: `${dia(-10)}T15:00:00` }, registrado_por: null }),
  mov(14, -6, "receita", 35, "venda_evento", 2, { observacao: "Venda sem evento", evento: null }),
  mov(7, -5, "receita", 90, "manual", 2, { observacao: "Patrocínio <script>alert(1)</script>" }),
  mov(13, -4, "receita", 60, "evento", 2, { observacao: "Evento sem nome", evento: { nome: null, id_temporada: 1 } }),
  mov(10, -3, "despesa", 25, "outra_origem", null, { observacao: "Avulso sem tipo" }),
  mov(11, -2, "receita", 40, "encontro", 2, { observacao: "Encontro sem data", encontro: {} }),
  mov(12, -1, "despesa", 15, "partida", 3, { observacao: "Jogo sem adversário", partida: { data: dia(-1), adversario: null } }),
  mov(8, 10, "despesa", 70, "manual", 3, { observacao: "Arbitragem futura" }),
  mov(9, 15, "receita", 150, "evento", 2, { observacao: "Show futuro", evento: { nome: "Show Beneficente", id_temporada: 2 } }),
];

const JOGADORES = [
  { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: null, data_inicio: "2020-01-01", data_fim: null },
  { id_jogador: 2, nome: "Beto Silva", apelido: null, camisa: 7, foto_url: null, data_inicio: "2020-01-01", data_fim: null },
  { id_jogador: 3, nome: "Caio Reis", apelido: "Caio", camisa: null, foto_url: null, data_inicio: "2020-01-01", data_fim: null },
  { id_jogador: 4, nome: "Duda Lima", apelido: "Duda", camisa: 5, foto_url: null, data_inicio: "2020-01-01", data_fim: null },
  { id_jogador: 5, nome: "Enzo Paz", apelido: "Enzo", camisa: 3, foto_url: null, data_inicio: "2020-01-01", data_fim: null },
  { id_jogador: 6, nome: "Fabio Rua", apelido: "Fabio", camisa: 8, foto_url: null, data_inicio: ymdMes(0, 1), data_fim: null },
  { id_jogador: 7, nome: "Gabi Sol", apelido: "Gabi", camisa: 11, foto_url: null, data_inicio: "2020-01-01", data_fim: dia(40) },
  { id_jogador: 8, nome: "Hugo Mar", apelido: "Hugo", camisa: 9, foto_url: null, data_inicio: "2020-01-01", data_fim: null },
  { id_jogador: 9, nome: "Leo Prado", apelido: "Leo", camisa: 6, foto_url: null, data_inicio: "2020-01-01", data_fim: null },
];
// Vigência do time: 40 no marco/mês anterior, 50 no mês atual.
const VIGENCIAS = [
  { ano_inicio: M2.ano, mes_inicio: M2.mes, valor: 40 },
  { ano_inicio: M0.ano, mes_inicio: M0.mes, valor: 50 },
];
const VIG_JOGADORES = [
  { id_jogador: 4, ano_inicio: M2.ano, mes_inicio: M2.mes, valor: 30 }, // Duda individual
  { id_jogador: 5, ano_inicio: M2.ano, mes_inicio: M2.mes, valor: 0 },  // Enzo isento explícito
];
let _idMens = 100;
const mens = (id_jogador, ref, status, valor_esperado, valor_pago, extra = {}) => ({
  id_mensalidade: ++_idMens, id_jogador, id_time: 1, mes: ref.mes, ano: ref.ano,
  status, valor_esperado, valor_pago,
  data_pagamento: valor_pago > 0 ? ymdMes(ref === M2 ? -2 : ref === M1 ? -1 : 0, 5) : null,
  observacoes: null, ...extra,
});
// Mês atual: pendentes Beto(120) Caio(70) Duda(30) Fabio(50) = 270;
// quitados Ze, Enzo(isento), Gabi(isenta), Hugo(crédito 70), Leo(crédito 10).
// Esperado no mês 330, recebido 80, crédito total 80.
const MENSALIDADES = [
  mens(1, M2, "pago", 40, 40), mens(1, M1, "pago", 40, 40), mens(1, M0, "pago", 50, 50),
  mens(2, M2, "nao_pago", 40, 0), mens(2, M1, "parcial", 40, 10),
  mens(3, M2, "pago", 40, 40), mens(3, M1, "nao_pago", 40, 0), mens(3, M0, "parcial", 50, 20),
  mens(4, M2, "pago", 30, 30), mens(4, M1, "pago", 30, 30),
  mens(7, M2, "isento", 40, 0), mens(7, M1, "pago", 40, 40), mens(7, M0, "isento", 50, 0),
  mens(8, M2, "pago", 40, 200),
  mens(9, M2, "pago", 40, 90), mens(9, M1, "pago", 40, 40), mens(9, M0, "parcial", 50, 10),
];

// ── Fetch mockado ────────────────────────────────────────────────
function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
// dados: sobrescreve coleções. extra(u, metodo, corpo): retorno !=
// undefined vence o padrão; {__erro, status} vira erro HTTP; Promise
// é aguardada (loading).
function mockFetch(dados = {}, extra) {
  const d = {
    time: TIME, temporadas: TEMPORADAS, tipos: TIPOS, movs: MOVS,
    jogadores: JOGADORES, mensalidades: MENSALIDADES,
    vigencias: VIGENCIAS, vigJogadores: VIG_JOGADORES, ...dados,
  };
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    const metodo = (opts.method || "GET").toUpperCase();
    const corpo = opts.body ? JSON.parse(opts.body) : null;
    if (u.includes("logo.webp")) return respostaJson({});
    if (extra) {
      const r = extra(u, metodo, corpo);
      if (r !== undefined) {
        if (r && r.__erro) return respostaJson({ message: r.__erro }, false, r.status || 400);
        return respostaJson(await r);
      }
    }
    if (u.includes("rpc/time_admin")) return respostaJson(d.time);
    if (u.includes("rpc/temporadas_admin")) return respostaJson(d.temporadas);
    if (u.includes("rpc/salvar_mensalidade_caixa")) return respostaJson({ id_mensalidade: 999 });
    if (u.includes("/rpc/")) return respostaJson({ ok: true });
    if (metodo === "GET" && u.includes("tipo_movimento?")) {
      if (u.includes("codigo=eq.")) {
        const cod = u.split("codigo=eq.")[1].split("&")[0];
        return respostaJson(d.tipos.filter(t => t.codigo === cod));
      }
      if (u.includes("descricao=eq.")) {
        const desc = decodeURIComponent(u.split("descricao=eq.")[1].split("&")[0]);
        return respostaJson(d.tipos.filter(t => t.descricao === desc));
      }
      if (u.includes("status=eq.Ativo")) return respostaJson(d.tipos.filter(t => t.status === "Ativo"));
      return respostaJson(d.tipos);
    }
    if (metodo === "GET" && u.includes("movimento_caixa?")) {
      // sincronizarMovimentoUnico: procura movimento da origem
      if (u.includes("select=id_movimento&")) return respostaJson([]);
      return respostaJson(d.movs);
    }
    if (metodo === "GET" && u.includes("jogador_mensalidade_vigencia?")) return respostaJson(d.vigJogadores);
    if (metodo === "GET" && u.includes("mensalidade_vigencia?")) return respostaJson(d.vigencias);
    if (metodo === "GET" && u.includes("mensalidade?")) return respostaJson(d.mensalidades);
    if (metodo === "GET" && u.includes("jogador?")) return respostaJson(d.jogadores);
    if (metodo === "GET" && u.includes("/time?")) return respostaJson(d.time ? [d.time] : []);
    if (metodo === "POST" && u.includes("tipo_movimento")) return respostaJson([{ id_tipo_movimento: 99, ...corpo }]);
    if (metodo === "PATCH" && u.includes("tipo_movimento?")) return respostaJson([{ ...corpo }]);
    if (metodo === "POST" && u.includes("movimento_caixa")) return respostaJson([{ id_movimento: 901, ...corpo }]);
    if (metodo === "PATCH" && u.includes("movimento_caixa?")) return respostaJson([{ id_movimento: 1, ...corpo }]);
    if (metodo === "DELETE" && u.includes("movimento_caixa?")) return respostaJson([{ id_movimento: 1 }]);
    if (metodo === "POST" && u.includes("mensalidade?on_conflict")) return respostaJson([{ id_mensalidade: 555, ...corpo }]);
    if (metodo === "POST" && u.includes("mensalidade")) return respostaJson([{ id_mensalidade: 556, ...corpo }]);
    if (metodo === "PATCH" && u.includes("mensalidade?")) return respostaJson([{ id_mensalidade: 1, ...corpo }]);
    if (metodo === "PATCH" && u.includes("/time?")) return respostaJson([{ id_time: 1, ...corpo }]);
    if (metodo !== "GET") return respostaJson([{ id: 1 }]);
    return respostaJson([]);
  });
}
const chamadas = () => global.fetch.mock.calls.map(([url, opts = {}]) => ({
  url: String(url), metodo: (opts.method || "GET").toUpperCase(),
  corpo: opts.body ? JSON.parse(opts.body) : null,
}));
const escritas = () => chamadas().filter(c => c.metodo !== "GET"
  && !c.url.includes("rpc/time_admin") && !c.url.includes("rpc/temporadas_admin")
  && !c.url.includes("marcar_atividade"));
const rpcMensalidade = () => escritas().filter(c => c.url.includes("rpc/salvar_mensalidade_caixa"));

// ── Download/Blob/popup falsos registráveis ──────────────────────
let blobs = [];
let downloads = [];
beforeAll(() => {
  window.URL.createObjectURL = jest.fn((b) => { blobs.push(b); return `blob:falso-${blobs.length}`; });
  window.URL.revokeObjectURL = jest.fn();
  HTMLAnchorElement.prototype.click = function () {
    downloads.push({ href: this.href, download: this.download });
  };
});
const fetchOriginal = global.fetch;
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear();
  blobs = []; downloads = [];
  // CRA reseta implementações de mock entre testes: reimplementar.
  window.URL.createObjectURL.mockImplementation((b) => { blobs.push(b); return `blob:falso-${blobs.length}`; });
  window.URL.revokeObjectURL.mockImplementation(() => {});
  const x = global.__xlsxFake;
  if (x) {
    x.utils.book_new.mockImplementation(() => ({ SheetNames: [], Sheets: {} }));
    x.utils.json_to_sheet.mockImplementation((linhas) => ({ linhas }));
    x.utils.aoa_to_sheet.mockImplementation((linhas) => ({ linhas }));
    x.utils.book_append_sheet.mockImplementation((wb, ws, nome) => {
      wb.SheetNames.push(nome); wb.Sheets[nome] = ws;
    });
  }
  window.open = jest.fn(() => ({ print: jest.fn() }));
  window.print = jest.fn();
});
afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; jest.useRealTimers(); });
async function lerBlob(blob) {
  if (blob.text) return blob.text();
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsText(blob);
  });
}

// ── Montagem/interação ───────────────────────────────────────────
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const montarTipos = (props = {}, dados, extra) => {
  mockFetch(dados, extra);
  const show = jest.fn();
  return montar(<CrudTiposMov idTime={1} show={show} readOnly={false} {...props} />)
    .then(r => ({ ...r, show }));
};
const montarCaixa = (props = {}, dados, extra) => {
  mockFetch(dados, extra);
  const show = jest.fn();
  return montar(<CrudCaixa idTime={1} show={show} readOnly={false} {...props} />)
    .then(r => ({ ...r, show }));
};
const montarRelatorio = (props = {}, dados, extra) => {
  mockFetch(dados, extra);
  const show = jest.fn();
  return montar(<RelatorioFinanceiro idTime={1} show={show} {...props} />)
    .then(r => ({ ...r, show }));
};
const montarMensal = (props = {}, dados, extra) => {
  mockFetch(dados, extra);
  const show = jest.fn();
  return montar(<CrudMensalidades idTime={1} show={show} readOnly={false} {...props} />)
    .then(r => ({ ...r, show }));
};
function digitar(input, valor) {
  const proto = input.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
function selecionar(select, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
  act(() => { setter.call(select, valor); select.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function clicar(el) {
  expect(el).toBeTruthy();
  await act(async () => { el.click(); });
  await act(async () => {});
  await act(async () => {});
}
const botoes = (c, re) => [...c.querySelectorAll("button")].filter(b => re.test(b.textContent));
const botao = (c, re) => botoes(c, re)[0];
const botaoUltimo = (c, re) => botoes(c, re).slice(-1)[0];
const linha = (c, re) => [...c.querySelectorAll("tr")].find(tr => re.test(tr.textContent));
const botaoNaLinha = (c, reLinha, reBotao) => {
  const tr = linha(c, reLinha);
  expect(tr).toBeTruthy();
  return [...tr.querySelectorAll("button")].find(b => reBotao.test(b.textContent));
};
function campoPorRotulo(c, re) {
  const l = [...c.querySelectorAll("label")].find(x => re.test(x.textContent));
  expect(l).toBeTruthy();
  return document.getElementById(l.htmlFor);
}
const porAria = (c, re) => [...c.querySelectorAll("[aria-label]")]
  .find(el => re.test(el.getAttribute("aria-label")));
async function responderConfirmacao(c, re) {
  const dialogos = [...c.querySelectorAll('[role="dialog"]')];
  const conf = dialogos.find(d => /Confirmar/.test(d.textContent)) || dialogos[dialogos.length - 1];
  expect(conf).toBeTruthy();
  await clicar([...conf.querySelectorAll("button")].find(b => re.test(b.textContent)));
}
const texto = (c) => c.textContent.replace(/\u00a0/g, " ");

// ══ CrudTiposMov ═════════════════════════════════════════════════
describe("CrudTiposMov (v1.95)", () => {
  test("lista receitas/despesas com contagem, inativo marcado e ações", async () => {
    const { container, desmontar } = await montarTipos();
    expect(texto(container)).toContain("Receitas (3)");
    expect(texto(container)).toContain("Despesas (2)");
    expect(linha(container, /Doação local/).textContent).toContain("(inativo)");
    expect(botaoNaLinha(container, /Mensalidade/, /Inativar/)).toBeTruthy();
    expect(botaoNaLinha(container, /Aluguel campo/, /Ativar/)).toBeTruthy();
    expect(botao(container, /Novo Tipo/)).toBeTruthy();
    desmontar();
  });

  test("somente leitura: sem novo/editar/ativar; vazio mostra nenhum nas duas listas", async () => {
    const a = await montarTipos({ readOnly: true });
    expect(botoes(a.container, /Novo Tipo|Editar|Inativar|Ativar/)).toHaveLength(0);
    expect(texto(a.container)).toContain("Mensalidade");
    a.desmontar();
    const b = await montarTipos({}, { tipos: [] });
    expect(texto(b.container).match(/Nenhum tipo cadastrado\./g)).toHaveLength(2);
    expect(texto(b.container)).toContain("Receitas (0)");
    b.desmontar();
  });

  test("idTime nulo não busca e mostra listas vazias; loading mostra spinner", async () => {
    const a = await montarTipos({ idTime: null });
    expect(texto(a.container)).toContain("Receitas (0)");
    expect(chamadas().filter(c => c.url.includes("tipo_movimento"))).toHaveLength(0);
    a.desmontar();
    const b = await montarTipos({}, {}, (u, metodo) =>
      metodo === "GET" && u.includes("tipo_movimento?") ? new Promise(() => {}) : undefined);
    expect(b.container.querySelector('[role="status"]')).toBeTruthy();
    b.desmontar();
  });

  test("novo: descrição vazia e duplicado na mesma natureza não salvam", async () => {
    const { container, show, desmontar } = await montarTipos();
    await clicar(botao(container, /Novo Tipo/));
    expect(texto(container)).toContain("Novo Tipo de Movimento");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith("Informe a descrição.", "error");
    digitar(campoPorRotulo(container, /^Descrição$/), "  arbitragem LOCAL ");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Já existe um tipo .*\(Despesa\)/), "error");
    expect(escritas()).toHaveLength(0);
    // mesmo nome em outra natureza é permitido
    selecionar(campoPorRotulo(container, /^Natureza$/), "receita");
    await clicar(botaoUltimo(container, /^Salvar$/));
    const post = escritas().find(c => c.metodo === "POST");
    expect(post.corpo).toEqual({ descricao: "arbitragem LOCAL", natureza: "receita", status: "Ativo", id_time: 1 });
    expect(show).toHaveBeenCalledWith("Tipo salvo!");
    expect(texto(container)).not.toContain("Novo Tipo de Movimento");
    desmontar();
  });

  test("novo despesa salva com trim; cancelar fecha sem escrever", async () => {
    const { container, show, desmontar } = await montarTipos();
    await clicar(botao(container, /Novo Tipo/));
    digitar(campoPorRotulo(container, /^Descrição$/), "  Transporte local  ");
    await clicar(botaoUltimo(container, /^Cancelar$/));
    expect(escritas()).toHaveLength(0);
    await clicar(botao(container, /Novo Tipo/));
    digitar(campoPorRotulo(container, /^Descrição$/), "  Transporte local  ");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(escritas()[0].corpo).toEqual({ descricao: "Transporte local", natureza: "despesa", status: "Ativo", id_time: 1 });
    expect(show).toHaveBeenCalledWith("Tipo salvo!");
    desmontar();
  });

  test("editar: muda descrição/natureza/status e PATCHa; próprio nome não é duplicado", async () => {
    const { container, show, desmontar } = await montarTipos();
    await clicar(botaoNaLinha(container, /Patrocínio local/, /Editar/));
    expect(texto(container)).toContain("Editar Tipo");
    expect(campoPorRotulo(container, /^Descrição$/).value).toBe("Patrocínio local");
    await clicar(botaoUltimo(container, /^Salvar$/)); // sem mexer: não acusa duplicado de si
    expect(escritas()[0].metodo).toBe("PATCH");
    expect(escritas()[0].url).toContain("tipo_movimento?id_tipo_movimento=eq.2");
    await clicar(botaoNaLinha(container, /Patrocínio local/, /Editar/));
    digitar(campoPorRotulo(container, /^Descrição$/), "Patrocínio master");
    selecionar(campoPorRotulo(container, /^Natureza$/), "despesa");
    selecionar(campoPorRotulo(container, /^Status$/), "Inativo");
    await clicar(botaoUltimo(container, /^Salvar$/));
    const patch = escritas().slice(-1)[0];
    expect(patch.corpo).toEqual({ descricao: "Patrocínio master", natureza: "despesa", status: "Inativo", id_time: 1 });
    expect(show).toHaveBeenCalledWith("Tipo salvo!");
    desmontar();
  });

  test("editar para nome de outro tipo da mesma natureza é barrado", async () => {
    const { container, show, desmontar } = await montarTipos();
    await clicar(botaoNaLinha(container, /Doação local/, /Editar/));
    digitar(campoPorRotulo(container, /^Descrição$/), "Mensalidade");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Já existe um tipo/), "error");
    expect(escritas()).toHaveLength(0);
    desmontar();
  });

  test("erro ao salvar mantém modal aberto e avisa", async () => {
    const { container, show, desmontar } = await montarTipos({}, {}, (u, metodo) =>
      metodo === "POST" && u.includes("tipo_movimento") ? { __erro: "duplicate key" } : undefined);
    await clicar(botao(container, /Novo Tipo/));
    digitar(campoPorRotulo(container, /^Descrição$/), "Rifa local");
    selecionar(campoPorRotulo(container, /^Natureza$/), "receita");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith("Não consegui salvar o tipo. Ele pode já existir com esse nome.", "error");
    expect(texto(container)).toContain("Novo Tipo de Movimento");
    desmontar();
  });

  test("inativar e ativar PATCHam status e avisam com nome/status", async () => {
    const { container, show, desmontar } = await montarTipos();
    await clicar(botaoNaLinha(container, /Mensalidade/, /Inativar/));
    expect(escritas()[0].url).toContain("id_tipo_movimento=eq.1");
    expect(escritas()[0].corpo).toEqual({ status: "Inativo" });
    expect(show).toHaveBeenCalledWith("Mensalidade: Inativo");
    await clicar(botaoNaLinha(container, /Aluguel campo/, /Ativar/));
    expect(escritas()[1].corpo).toEqual({ status: "Ativo" });
    expect(show).toHaveBeenCalledWith("Aluguel campo: Ativo");
    desmontar();
  });

  test("erro ao alternar status mostra prefixo com a mensagem", async () => {
    const { container, show, desmontar } = await montarTipos({}, {}, (u, metodo) =>
      metodo === "PATCH" && u.includes("tipo_movimento") ? { __erro: "sem permissão xyz" } : undefined);
    await clicar(botaoNaLinha(container, /Mensalidade/, /Inativar/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/^Erro: /), "error");
    desmontar();
  });
});

// ══ CrudCaixa: saldo, extrato e filtros ══════════════════════════
describe("CrudCaixa saldo e extrato (v1.95)", () => {
  test("cards: inicial, receitas/despesas realizadas, atual, previsto e projetado", async () => {
    const { container, desmontar } = await montarCaixa();
    const t = texto(container);
    expect(t).toContain("Saldo Inicial");
    expect(t).toMatch(/R\$\s100,00/);
    expect(t).toMatch(/R\$\s845,00/); // receitas até hoje (futuro fora)
    expect(t).toMatch(/R\$\s200,00/); // despesas até hoje
    expect(t).toContain("Saldo Atual");
    expect(t).toMatch(/R\$\s745,00/);
    expect(t).toContain("Previsto futuro");
    expect(t).toMatch(/R\$\s80,00/);
    expect(t).toContain("Saldo Projetado");
    expect(t).toMatch(/R\$\s825,00/);
    expect(t).toMatch(/2 lançamento\(s\) futuro\(s\) fora do saldo atual/);
    expect(t).toContain("14 mov.");
    // acumulado fecha no projetado e futuro leva tag
    expect(linha(container, /Show Beneficente/).textContent).toMatch(/825,00/);
    expect(linha(container, /Arbitragem futura/).textContent).toContain("previsto");
    expect(linha(container, /Mensalidades do mês/).textContent).toMatch(/300,00/); // 100+200
    desmontar();
  });

  test("origens exibidas: mensalidade, evento, venda, partida, encontro, manual e outra", async () => {
    const { container, desmontar } = await montarCaixa();
    const t = texto(container);
    expect(t).toContain("💰 Mensalidade");
    expect(t).toContain("🎉 Festa do Time");
    expect(t).toContain("🎟️ Festa do Time");
    expect(t).toContain("📅 vs Rival FC");
    expect(t).toContain("📅 vs Adversário"); // partida sem adversário
    expect(t).toContain("🤝 Encontro");
    expect(t).toContain("✏️ Manual");
    expect(t).toContain("outra_origem");
    expect(t).toContain("🎉 Eventos"); // evento sem nome cai no rótulo do menu
    expect(t).toContain("🎟️ Venda de cartões"); // venda sem evento
    expect(linha(container, /Avulso sem tipo/).textContent).toContain("—");
    desmontar();
  });

  test("filtro por origem alterna a lista e os totais da seleção", async () => {
    const { container, desmontar } = await montarCaixa();
    await clicar(botao(container, /Partidas/));
    expect(texto(container)).toContain("2 mov.");
    expect(texto(container)).toContain("Rival FC");
    expect(texto(container)).not.toContain("Festa do Time");
    expect(texto(container)).toContain("Acum. (seleção)");
    expect(texto(container)).toMatch(/filtros ativos/);
    await clicar(botao(container, /Eventos/));
    expect(texto(container)).toContain("3 mov.");
    await clicar(botao(container, /Mensalidades/));
    expect(texto(container)).toContain("1 mov.");
    await clicar(botao(container, /Encontros/));
    expect(texto(container)).toContain("2 mov.");
    await clicar(botao(container, /Manuais/));
    expect(texto(container)).toContain("3 mov.");
    await clicar(botao(container, /^Todos$/));
    expect(texto(container)).toContain("14 mov.");
    expect(texto(container)).not.toContain("Acum. (seleção)");
    desmontar();
  });

  test("busca exige todas as palavras; sem match esvazia; limpar restaura", async () => {
    const { container, desmontar } = await montarCaixa();
    const busca = porAria(container, /Buscar na observação/);
    digitar(busca, "campo nerd");
    await act(async () => {});
    expect(texto(container)).toContain("1 mov.");
    expect(texto(container)).toContain("Aluguel campo nerd");
    expect(texto(container)).toMatch(/1 ativo/);
    digitar(busca, "campo inexistente");
    await act(async () => {});
    expect(texto(container)).toContain("0 mov.");
    expect(texto(container)).toContain("Nenhum movimento registrado.");
    await clicar(botao(container, /^Limpar$/));
    expect(texto(container)).toContain("14 mov.");
    expect(porAria(container, /Buscar na observação/).value).toBe("");
    desmontar();
  });

  test("natureza filtra e restringe tipos; tipo filtra; trocar natureza zera tipo", async () => {
    const { container, desmontar } = await montarCaixa();
    const selNatureza = porAria(container, /^Receita\/Despesa$/);
    const selTipo = porAria(container, /^Tipo de movimento$/);
    selecionar(selNatureza, "receita");
    await act(async () => {});
    expect(texto(container)).toContain("8 mov.");
    const opcoes = [...porAria(container, /^Tipo de movimento$/).options].map(o => o.textContent);
    expect(opcoes).toContain("Patrocínio local");
    expect(opcoes).not.toContain("Arbitragem local");
    selecionar(porAria(container, /^Tipo de movimento$/), "2");
    await act(async () => {});
    expect(texto(container)).toContain("7 mov.");
    selecionar(porAria(container, /^Receita\/Despesa$/), "despesa");
    await act(async () => {});
    expect(porAria(container, /^Tipo de movimento$/).value).toBe("todos");
    expect(texto(container)).toContain("6 mov.");
    selecionar(porAria(container, /^Tipo de movimento$/), "3");
    await act(async () => {});
    expect(texto(container)).toContain("4 mov.");
    expect(selNatureza).toBeTruthy(); expect(selTipo).toBeTruthy();
    desmontar();
  });

  test("temporada filtra só eventos dela (venda do evento fica fora — bug 4)", async () => {
    const { container, desmontar } = await montarCaixa();
    selecionar(porAria(container, /Temporada \(eventos\)/), "1");
    await act(async () => {});
    // Festa (evento) + evento sem nome; a venda de cartões da mesma
    // festa/temporada NÃO entra porque origem !== "evento".
    expect(texto(container)).toContain("2 mov.");
    expect(texto(container)).not.toContain("Cartões vendidos");
    selecionar(porAria(container, /Temporada \(eventos\)/), "2");
    await act(async () => {});
    expect(texto(container)).toContain("1 mov.");
    expect(texto(container)).toContain("Show Beneficente");
    desmontar();
  });

  test("intervalo de datas: abertura real, acumulado do período e contador de filtros", async () => {
    const { container, desmontar } = await montarCaixa();
    digitar(porAria(container, /^De \(/), dia(-20));
    await act(async () => {});
    digitar(porAria(container, /^Até \(/), dia(-5));
    await act(async () => {});
    expect(texto(container)).toContain("4 mov."); // -20, -10, -6, -5
    expect(texto(container)).toMatch(/2 ativos/);
    // abertura 470 (100+200-50+300-80); +120-30+35+90 fecha 685
    expect(linha(container, /Cartões vendidos/).textContent).toMatch(/590,00/);
    expect(linha(container, /alert\(1\)/).textContent).toMatch(/685,00/);
    await clicar(botao(container, /^Limpar$/));
    expect(texto(container)).toContain("14 mov.");
    desmontar();
  });

  test("saldo negativo pinta atual/projetado e extrato vazio é honesto", async () => {
    const { container, desmontar } = await montarCaixa({}, {
      time: { ...TIME, saldo_inicial: 0, saldo_inicial_data: null },
      movs: [mov(1, -1, "despesa", 500, "manual", 3, { observacao: "Prejuízo" })],
    });
    expect(texto(container)).toMatch(/-R\$\s500,00|-500,00/);
    desmontar();
    const b = await montarCaixa({}, { movs: [] });
    expect(texto(b.container)).toContain("Nenhum movimento registrado.");
    expect(texto(b.container)).toContain("0 mov.");
    expect(texto(b.container)).not.toMatch(/lançamento\(s\) futuro/);
    b.desmontar();
  });

  test("erro de leitura mostra tentar de novo e recupera; loading é spinner", async () => {
    let falhar = true;
    const { container, desmontar } = await montarCaixa({}, {}, (u, metodo) => {
      if (metodo === "GET" && u.includes("movimento_caixa?") && u.includes("select=id_movimento,id_time")) {
        if (falhar) { falhar = false; return { __erro: "rede caiu" }; }
      }
      return undefined;
    });
    expect(texto(container)).toMatch(/Não foi possível carregar/);
    await clicar(botao(container, /Tentar de novo/));
    expect(texto(container)).toContain("Saldo Atual");
    desmontar();
    const b = await montarCaixa({}, {}, (u, metodo) =>
      metodo === "GET" && u.includes("movimento_caixa?") ? new Promise(() => {}) : undefined);
    expect(b.container.querySelector('[role="status"]')).toBeTruthy();
    b.desmontar();
  });

  test("somente leitura: sem lançamento manual nem editar/excluir, filtros seguem", async () => {
    const { container, desmontar } = await montarCaixa({ readOnly: true });
    expect(botoes(container, /Lançamento manual|^Editar$|^Excluir$/)).toHaveLength(0);
    await clicar(botao(container, /Manuais/));
    expect(texto(container)).toContain("3 mov.");
    desmontar();
  });

  test("idTime nulo: caixa zerado sem buscar movimentos", async () => {
    const { container, desmontar } = await montarCaixa({ idTime: null });
    expect(texto(container)).toContain("Nenhum movimento registrado.");
    expect(chamadas().filter(c => c.url.includes("movimento_caixa"))).toHaveLength(0);
    desmontar();
  });
});

// ══ CrudCaixa: lançamento manual ═════════════════════════════════
describe("CrudCaixa lançamento manual (v1.95)", () => {
  test("validações em ordem: tipo, valor maior que zero, data", async () => {
    const { container, show, desmontar } = await montarCaixa();
    await clicar(botao(container, /Lançamento manual/));
    expect(texto(container)).toContain("Novo lançamento manual");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith("Escolha o tipo do lançamento.", "error");
    expect(container.querySelector('[role="alert"]').textContent).toContain("Escolha o tipo");
    selecionar(campoPorRotulo(container, /^Tipo$/), "3");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/valor maior que zero/), "error");
    digitar(campoPorRotulo(container, /Valor \(R\$\)/), "0,00");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/valor maior que zero/), "error");
    digitar(campoPorRotulo(container, /Valor \(R\$\)/), "abc");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/valor maior que zero/), "error");
    digitar(campoPorRotulo(container, /Valor \(R\$\)/), "50,00");
    digitar(campoPorRotulo(container, /^Data/), "");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith("Informe a data do lançamento.", "error");
    expect(escritas()).toHaveLength(0);
    desmontar();
  });

  test("novo despesa aceita 1.234,56, POSTa corpo completo e limpa filtros", async () => {
    const { container, show, desmontar } = await montarCaixa();
    await clicar(botao(container, /Partidas/)); // filtro ativo antes
    expect(texto(container)).toContain("2 mov.");
    await clicar(botao(container, /Lançamento manual/));
    selecionar(campoPorRotulo(container, /^Tipo$/), "3");
    digitar(campoPorRotulo(container, /Valor \(R\$\)/), "1.234,56");
    digitar(campoPorRotulo(container, /^Data/), dia(-1));
    digitar(campoPorRotulo(container, /^Observação$/), "Juiz do clássico");
    await clicar(botaoUltimo(container, /^Salvar$/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.includes("movimento_caixa"));
    expect(post.corpo).toMatchObject({
      id_time: 1, id_tipo_movimento: 3, natureza: "despesa", valor: 1234.56,
      data_movimento: dia(-1), observacao: "Juiz do clássico", origem: "manual",
    });
    expect(show).toHaveBeenCalledWith("Lançamento salvo!");
    expect(texto(container)).not.toContain("Novo lançamento manual");
    expect(texto(container)).toContain("14 mov."); // filtros limpos
    desmontar();
  });

  test("novo receita: natureza vem do tipo escolhido; valor com ponto também vale", async () => {
    const { container, desmontar } = await montarCaixa();
    await clicar(botao(container, /Lançamento manual/));
    selecionar(campoPorRotulo(container, /^Tipo$/), "2");
    digitar(campoPorRotulo(container, /Valor \(R\$\)/), "75.50");
    await clicar(botaoUltimo(container, /^Salvar$/));
    const post = escritas().find(c => c.metodo === "POST");
    expect(post.corpo).toMatchObject({ natureza: "receita", valor: 75.5, observacao: null });
    expect(post.corpo.data_movimento).toBe(dia(0));
    desmontar();
  });

  test("editar manual PATCHa o id; cancelar não escreve", async () => {
    const { container, show, desmontar } = await montarCaixa();
    await clicar(botaoNaLinha(container, /Aluguel campo nerd/, /Editar/));
    expect(texto(container)).toContain("Editar lançamento manual");
    expect(campoPorRotulo(container, /Valor \(R\$\)/).value).toBe("80");
    digitar(campoPorRotulo(container, /Valor \(R\$\)/), "85,00");
    await clicar(botaoUltimo(container, /^Cancelar$/));
    expect(escritas()).toHaveLength(0);
    await clicar(botaoNaLinha(container, /Aluguel campo nerd/, /Editar/));
    selecionar(campoPorRotulo(container, /^Tipo$/), "3");
    digitar(campoPorRotulo(container, /Valor \(R\$\)/), "85,00");
    digitar(campoPorRotulo(container, /^Observação$/), "Campo reajustado");
    await clicar(botaoUltimo(container, /^Salvar$/));
    const patch = escritas().find(c => c.metodo === "PATCH");
    expect(patch.url).toContain("movimento_caixa?id_movimento=eq.4");
    expect(patch.corpo).toMatchObject({ id_tipo_movimento: 3, natureza: "despesa", valor: 85, observacao: "Campo reajustado" });
    expect(show).toHaveBeenCalledWith("Lançamento salvo!");
    desmontar();
  });

  test("só manual tem editar/excluir (origem automática não)", async () => {
    const { container, desmontar } = await montarCaixa();
    expect([...linha(container, /Mensalidades do mês/).querySelectorAll("button")]).toHaveLength(0);
    expect(botaoNaLinha(container, /Aluguel campo nerd/, /Excluir/)).toBeTruthy();
    desmontar();
  });

  test("excluir: cancelar confirmação não deleta; confirmar DELETEa e avisa", async () => {
    const { container, show, desmontar } = await montarCaixa();
    await clicar(botaoNaLinha(container, /Aluguel campo nerd/, /Excluir/));
    expect(texto(container)).toContain("Excluir este lançamento manual?");
    await responderConfirmacao(container, /^Cancelar$/);
    expect(escritas()).toHaveLength(0);
    await clicar(botaoNaLinha(container, /Aluguel campo nerd/, /Excluir/));
    await responderConfirmacao(container, /^Excluir$/);
    const del = escritas().find(c => c.metodo === "DELETE");
    expect(del.url).toContain("movimento_caixa?id_movimento=eq.4");
    expect(show).toHaveBeenCalledWith("Lançamento excluído.");
    desmontar();
  });

  test("excluir sem linha atingida vira erro amigável, nunca sucesso", async () => {
    const { container, show, desmontar } = await montarCaixa({}, {}, (u, metodo) =>
      metodo === "DELETE" && u.includes("movimento_caixa") ? [] : undefined);
    await clicar(botaoNaLinha(container, /Aluguel campo nerd/, /Excluir/));
    await responderConfirmacao(container, /^Excluir$/);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Não consegui salvar o lançamento/), "error");
    expect(show).not.toHaveBeenCalledWith("Lançamento excluído.");
    desmontar();
  });

  test("erro de permissão ao salvar manual é traduzido; modal fica aberto", async () => {
    const { container, show, desmontar } = await montarCaixa({}, {}, (u, metodo) =>
      metodo === "POST" && u.includes("movimento_caixa")
        ? { __erro: "42501 permission denied for table movimento_caixa" } : undefined);
    await clicar(botao(container, /Lançamento manual/));
    selecionar(campoPorRotulo(container, /^Tipo$/), "3");
    digitar(campoPorRotulo(container, /Valor \(R\$\)/), "10,00");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Sem permissão para lançar/), "error");
    expect(texto(container)).toContain("Novo lançamento manual");
    desmontar();
  });

  test("sem tipo ativo: aviso no modal e validação específica", async () => {
    const { container, show, desmontar } = await montarCaixa({}, { tipos: TIPOS.filter(t => t.status !== "Ativo") });
    await clicar(botao(container, /Lançamento manual/));
    expect(texto(container)).toMatch(/Nenhum tipo de movimento ativo neste time/);
    digitar(campoPorRotulo(container, /Valor \(R\$\)/), "10,00");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/cadastre um em Financeiro/), "error");
    desmontar();
  });
});

// ══ CrudCaixa: exportações ═══════════════════════════════════════
describe("CrudCaixa exportações (v1.95)", () => {
  // BUG 1 (falha até corrigir o fonte; depois passa sem mexer no
  // teste): sem filtro, exportarExcel quebra com
  // "Cannot access 'resumo' before initialization" (const local
  // sombreia o resumo do caixa) e nenhum arquivo/aviso sai.
  test("BUG 1: Excel sem filtro deveria gerar arquivo com previsto/projetado", async () => {
    const { container, desmontar } = await montarCaixa();
    await clicar(botao(container, /Excel/));
    const x = global.__xlsxFake;
    expect(x.writeFile).toHaveBeenCalledTimes(1);
    const resumo = Object.fromEntries(
      x.writeFile.mock.calls[0][0].Sheets.Resumo.linhas.map(l => [l.Campo, l.Valor]));
    expect(resumo["Previsto futuro"]).toBe(80);
    expect(resumo["Saldo Projetado"]).toBe(825);
    desmontar();
  });

  test("Excel com filtro gera Extrato+Resumo com abertura/fechamento da seleção", async () => {
    const { container, desmontar } = await montarCaixa();
    await clicar(botao(container, /Manuais/));
    await clicar(botao(container, /Excel/));
    const x = global.__xlsxFake;
    expect(x.writeFile).toHaveBeenCalledTimes(1);
    const [wb, nome] = x.writeFile.mock.calls[0];
    expect(nome).toBe("extrato_caixa_Time_Real_FC.xlsx");
    expect(wb.SheetNames).toEqual(["Extrato", "Resumo"]);
    const linhas = wb.Sheets.Extrato.linhas;
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toMatchObject({ Descrição: "Aluguel campo", Origem: "Manual", Tipo: "Despesa", Valor: 80, Saldo: -80 });
    expect(linhas[1].Observação).toBe("Patrocínio <script>alert(1)</script>");
    const resumo = Object.fromEntries(wb.Sheets.Resumo.linhas.map(l => [l.Campo, l.Valor]));
    expect(resumo).toEqual({
      "Saldo de Abertura": 0, Entradas: 90, Saídas: 150, "Saldo de Fechamento": -60,
    });
    desmontar();
  });

  test("Excel neutraliza célula que viraria fórmula", async () => {
    const { container, desmontar } = await montarCaixa();
    await clicar(botao(container, /Eventos/));
    await clicar(botao(container, /Excel/));
    const linhas = global.__xlsxFake.writeFile.mock.calls[0][0].Sheets.Extrato.linhas;
    const festa = linhas.find(l => l.Origem === "Evento: Festa do Time");
    expect(String(festa.Observação)).not.toMatch(/^=/);
    expect(String(festa.Observação)).toContain("2+2");
    desmontar();
  });

  test("CSV baixa extrato com abertura/fechamento, origens em texto e fórmula neutralizada", async () => {
    const { container, desmontar } = await montarCaixa();
    jest.useFakeTimers();
    await clicar(botao(container, /CSV/));
    expect(downloads).toHaveLength(1);
    expect(downloads[0].download).toBe("extrato_caixa_Time_Real_FC.csv");
    const csv = await lerBlob(blobs[0]);
    expect(csv).toContain("Saldo de Abertura");
    expect(csv).toContain("Saldo de Fechamento");
    expect(csv).toContain("Evento: Festa do Time");
    expect(csv).toContain("Venda de cartões: Festa do Time");
    expect(csv).toContain("Partida vs Rival FC");
    expect(csv).toContain("Encontro de");
    expect(csv).toContain("Manual");
    expect(csv).not.toMatch(/;=2\+2/);
    expect(csv).toMatch(/825/); // fechamento com futuro
    act(() => { jest.advanceTimersByTime(4000); });
    expect(window.URL.revokeObjectURL).toHaveBeenCalled();
    desmontar();
  });

  test("CSV sem movimento na seleção avisa e não baixa", async () => {
    const { container, show, desmontar } = await montarCaixa();
    digitar(porAria(container, /Buscar na observação/), "nada-aqui-xyz");
    await act(async () => {});
    await clicar(botao(container, /CSV/));
    expect(show).toHaveBeenCalledWith("Nenhum movimento para exportar.", "error");
    expect(downloads).toHaveLength(0);
    desmontar();
  });

  test("PDF abre janela com extrato escapado, imprime e revoga URL", async () => {
    const janela = { print: jest.fn() };
    window.open = jest.fn(() => janela);
    const { container, desmontar } = await montarCaixa();
    jest.useFakeTimers();
    await clicar(botao(container, /Imprimir \/ PDF/));
    expect(window.open).toHaveBeenCalledWith(expect.stringMatching(/^blob:/), "_blank");
    const html = await lerBlob(blobs[0]);
    expect(html).toContain("Extrato de Caixa");
    expect(html).toContain("Time Real FC");
    expect(html).toContain("Período: completo");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("Saldo de Abertura");
    act(() => { jest.advanceTimersByTime(600); });
    expect(janela.print).toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(60000); });
    expect(window.URL.revokeObjectURL).toHaveBeenCalled();
    desmontar();
  });

  test("PDF com intervalo mostra período; popup bloqueado avisa", async () => {
    const { container, show, desmontar } = await montarCaixa();
    digitar(porAria(container, /^De \(/), dia(-20));
    await act(async () => {});
    window.open = jest.fn(() => null);
    await clicar(botao(container, /Imprimir \/ PDF/));
    expect(show).toHaveBeenCalledWith("Permita pop-ups para gerar o PDF.", "error");
    expect(window.URL.revokeObjectURL).toHaveBeenCalled();
    window.open = jest.fn(() => ({ print: jest.fn() }));
    jest.useFakeTimers();
    await clicar(botao(container, /Imprimir \/ PDF/));
    const html = await lerBlob(blobs[blobs.length - 1]);
    expect(html).toMatch(/Período: .* a Hoje/);
    act(() => { jest.advanceTimersByTime(61000); });
    desmontar();
  });

  test("PDF vazio mostra nenhum movimento; print que lança não quebra a tela", async () => {
    const janela = { print: jest.fn(() => { throw new Error("sem impressora"); }) };
    window.open = jest.fn(() => janela);
    const { container, desmontar } = await montarCaixa({}, { movs: [] });
    jest.useFakeTimers();
    await clicar(botao(container, /Imprimir \/ PDF/));
    const html = await lerBlob(blobs[0]);
    expect(html).toContain("Nenhum movimento.");
    act(() => { jest.advanceTimersByTime(61000); });
    expect(janela.print).toHaveBeenCalled();
    expect(texto(container)).toContain("Saldo Atual");
    desmontar();
  });
});

// ══ RelatorioFinanceiro ══════════════════════════════════════════
describe("RelatorioFinanceiro (v1.95)", () => {
  test("todo histórico: abertura, entradas, saídas, fechamento, futuro e categorias", async () => {
    const { container, desmontar } = await montarRelatorio();
    const t = texto(container);
    expect(t).toContain("Relatório Financeiro");
    expect(t).toContain("Time Real FC · Todo o histórico");
    expect(t).toMatch(/Saldo de abertura\s*R\$\s100,00/);
    expect(t).toMatch(/Entradas\s*R\$\s995,00/); // inclui futuro
    expect(t).toMatch(/Saídas\s*R\$\s270,00/);
    expect(t).toMatch(/Saldo de fechamento\s*R\$\s825,00/);
    expect(t).toMatch(/Saldo do período: R\$\s725,00/);
    expect(t).toMatch(/previsto líquido de R\$\s80,00/);
    expect(t).toMatch(/saldo atual \(até hoje\) é R\$\s745,00/);
    expect(t).toContain("Movimentação mês a mês");
    expect(t).toContain("Receitas por categoria");
    expect(t).toMatch(/Patrocínio local\s*R\$\s795,00/);
    expect(t).toMatch(/Mensalidade\s*R\$\s200,00/);
    expect(t).toContain("Despesas por categoria");
    expect(t).toMatch(/Arbitragem local\s*R\$\s165,00/);
    expect(t).toMatch(/Aluguel campo\s*R\$\s80,00/);
    expect(t).toMatch(/Sem categoria\s*R\$\s25,00/);
    // barras mês a mês com tooltip de receita/despesa
    const tooltips = [...container.querySelectorAll("[title]")].map(el => el.title);
    expect(tooltips.some(x => /Receita: R\$/.test(x))).toBe(true);
    expect(tooltips.some(x => /Despesa: R\$/.test(x))).toBe(true);
    desmontar();
  });

  test("por temporada: sem selecionar mostra tudo; selecionada fecha abertura/fechamento", async () => {
    const { container, desmontar } = await montarRelatorio();
    selecionar(porAria(container, /Período do relatório/), "temporada");
    await act(async () => {});
    expect(texto(container)).toContain("Selecione a temporada");
    expect(texto(container)).toMatch(/Entradas\s*R\$\s995,00/);
    selecionar(porAria(container, /Selecione a temporada/), "1");
    await act(async () => {});
    const t = texto(container);
    expect(t).toContain("Time Real FC · Temporada Recente");
    expect(t).toMatch(/Saldo de abertura\s*R\$\s250,00/); // 100+200-50
    expect(t).toMatch(/Entradas\s*R\$\s420,00/);
    expect(t).toMatch(/Saídas\s*R\$\s80,00/);
    expect(t).toMatch(/Saldo de fechamento\s*R\$\s590,00/);
    selecionar(porAria(container, /Selecione a temporada/), "2");
    await act(async () => {});
    expect(texto(container)).toMatch(/Saldo de abertura\s*R\$\s595,00/);
    expect(texto(container)).toMatch(/Saldo de fechamento\s*R\$\s825,00/);
    desmontar();
  });

  test("temporada sem data_fim usa só o início como limite", async () => {
    const temporadas = [{ id_temporada: 7, id_time: 1, nome: "Sem Fim", data_inicio: dia(-20), data_fim: null }];
    const { container, desmontar } = await montarRelatorio({}, { temporadas });
    selecionar(porAria(container, /Período do relatório/), "temporada");
    await act(async () => {});
    selecionar(porAria(container, /Selecione a temporada/), "7");
    await act(async () => {});
    expect(texto(container)).toContain("Sem Fim");
    expect(texto(container)).toMatch(/Saldo de fechamento\s*R\$\s825,00/);
    desmontar();
  });

  test("intervalo de datas: de/até, só de, só até e rótulo do período", async () => {
    const { container, desmontar } = await montarRelatorio();
    selecionar(porAria(container, /Período do relatório/), "intervalo");
    await act(async () => {});
    digitar(porAria(container, /^De \(/), dia(-20));
    await act(async () => {});
    digitar(porAria(container, /^Até \(/), dia(-5));
    await act(async () => {});
    let t = texto(container);
    expect(t).toMatch(/Saldo de abertura\s*R\$\s470,00/);
    expect(t).toMatch(/Entradas\s*R\$\s245,00/);
    expect(t).toMatch(/Saídas\s*R\$\s30,00/);
    expect(t).toMatch(/Saldo de fechamento\s*R\$\s685,00/);
    digitar(porAria(container, /^Até \(/), "");
    await act(async () => {});
    t = texto(container);
    expect(t).toMatch(/até hoje/);
    expect(t).toMatch(/Saldo de fechamento\s*R\$\s825,00/);
    digitar(porAria(container, /^De \(/), "");
    await act(async () => {});
    digitar(porAria(container, /^Até \(/), dia(-50));
    await act(async () => {});
    t = texto(container);
    expect(t).toMatch(/início até/);
    expect(t).toMatch(/Entradas\s*R\$\s200,00/);
    expect(t).toMatch(/Saldo de fechamento\s*R\$\s250,00/);
    selecionar(porAria(container, /Período do relatório/), "tudo");
    await act(async () => {});
    expect(texto(container)).toContain("Todo o histórico");
    desmontar();
  });

  test("sem lançamentos: mês a mês e categorias vazios, CSV avisa nada", async () => {
    const { container, show, desmontar } = await montarRelatorio({}, { movs: [] });
    const t = texto(container);
    expect(t).toContain("Sem lançamentos no período.");
    expect(t).toContain("Nenhuma receita.");
    expect(t).toContain("Nenhuma despesa.");
    await clicar(botao(container, /CSV/));
    expect(show).toHaveBeenCalledWith("Nada para exportar no período.");
    expect(downloads).toHaveLength(0);
    desmontar();
  });

  test("CSV exporta com abertura/fechamento e conta lançamentos (plural e singular)", async () => {
    const { container, show, desmontar } = await montarRelatorio();
    jest.useFakeTimers();
    await clicar(botao(container, /CSV/));
    expect(show).toHaveBeenCalledWith("14 lançamentos exportados.");
    expect(downloads[0].download).toMatch(/^relatorio-Time-Real-FC-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = await lerBlob(blobs[0]);
    expect(csv).toContain("Saldo de abertura");
    expect(csv).toContain("Saldo de fechamento");
    expect(csv).toContain("Festa do Time");
    expect(csv).toContain("Partida Rival FC");
    act(() => { jest.advanceTimersByTime(4000); });
    desmontar();
    const b = await montarRelatorio({}, { movs: [MOVS[0]] });
    jest.useFakeTimers();
    await clicar(botao(b.container, /CSV/));
    expect(b.show).toHaveBeenCalledWith("1 lançamento exportado.");
    act(() => { jest.advanceTimersByTime(4000); });
    b.desmontar();
  });

  test("imprimir/PDF chama window.print", async () => {
    const { container, desmontar } = await montarRelatorio();
    await clicar(botao(container, /Imprimir \/ PDF/));
    expect(window.print).toHaveBeenCalled();
    desmontar();
  });

  test("loading, erro com retry e idTime nulo", async () => {
    const a = await montarRelatorio({}, {}, (u, metodo) =>
      metodo === "GET" && u.includes("movimento_caixa?") ? new Promise(() => {}) : undefined);
    expect(texto(a.container)).toContain("Carregando relatório…");
    a.desmontar();
    let falhar = true;
    const b = await montarRelatorio({}, {}, (u, metodo) => {
      if (metodo === "GET" && u.includes("movimento_caixa?") && falhar) {
        falhar = false; return { __erro: "rede caiu" };
      }
      return undefined;
    });
    expect(texto(b.container)).toMatch(/Não foi possível carregar/);
    await clicar(botao(b.container, /Tentar de novo/));
    expect(texto(b.container)).toContain("Relatório Financeiro");
    b.desmontar();
    const c = await montarRelatorio({ idTime: null });
    expect(texto(c.container)).toContain("Time · Todo o histórico");
    expect(texto(c.container)).toContain("Sem lançamentos no período.");
    c.desmontar();
  });

  test("fechamento negativo e movimento sem data não somem do relatório", async () => {
    const movs = [
      { ...mov(1, -1, "despesa", 500, "manual", 3), data_movimento: null, observacao: "Sem data" },
    ];
    const { container, show, desmontar } = await montarRelatorio({}, {
      time: { ...TIME, saldo_inicial: 0 }, movs,
    });
    expect(texto(container)).toMatch(/Saldo de fechamento\s*-R\$\s500,00/);
    expect(texto(container)).toContain("Sem lançamentos no período."); // sem mês p/ agrupar
    jest.useFakeTimers();
    await clicar(botao(container, /CSV/));
    expect(show).toHaveBeenCalledWith("1 lançamento exportado.");
    act(() => { jest.advanceTimersByTime(4000); });
    desmontar();
  });
});

// ══ CrudMensalidades: mês, filtros, abas ═════════════════════════
describe("CrudMensalidades controle mensal (v1.95)", () => {
  test("STATUS_CFG cobre os quatro status", () => {
    expect(Object.keys(STATUS_CFG).sort()).toEqual(["isento", "nao_pago", "pago", "parcial"]);
  });

  test("mês atual: totais, pendentes x quitados, individual, isento e crédito", async () => {
    const { container, desmontar } = await montarMensal();
    const t = texto(container);
    expect(t).toMatch(/Mensalidade deste mês: R\$\s50,00/);
    expect(t).toMatch(/Cobrando desde \w+\/\d{4}/);
    expect(t).toMatch(/R\$\s330,00\s*Esperado no mês/);
    expect(t).toMatch(/R\$\s80,00\s*Recebido no mês/);
    expect(t).toMatch(/R\$\s270,00\s*Pendente acumulado/);
    expect(t).toMatch(/R\$\s80,00\s*Crédito dos jogadores/);
    expect(t).toContain("Pendentes (não pagos e parciais) (4)");
    expect(t).toContain("Pagos e isentos (5)");
    // Beto deve o acumulado (marco+anterior+atual), não só o mês
    expect(linha(container, /Beto Silva/).textContent).toMatch(/Não Pago/);
    expect(linha(container, /Beto Silva/).textContent).toMatch(/-R\$\s120,00/);
    expect(linha(container, /Caio/).textContent).toMatch(/Parcial/);
    expect(linha(container, /Caio/).textContent).toMatch(/-R\$\s70,00/);
    expect(linha(container, /Duda/).textContent).toContain("individual");
    expect(linha(container, /Duda/).textContent).toMatch(/R\$\s30,00/);
    expect(linha(container, /Enzo/).textContent).toMatch(/Isento/);
    expect(linha(container, /Gabi/).textContent).toMatch(/Isento/);
    expect(linha(container, /Hugo/).textContent).toMatch(/Pago/);
    expect(linha(container, /Hugo/).textContent).toMatch(/crédito R\$\s70,00/);
    expect(linha(container, /Leo/).textContent).toMatch(/crédito R\$\s10,00/);
    expect(linha(container, /Ze/).textContent).toContain("✓");
    // Fabio entrou neste mês: só deve o mês atual
    expect(linha(container, /Fabio/).textContent).toMatch(/-R\$\s50,00/);
    desmontar();
  });

  test("filtro por status mostra uma tabela só com contagens", async () => {
    const { container, desmontar } = await montarMensal();
    expect(botao(container, /^Pago \(3\)$/)).toBeTruthy();
    expect(botao(container, /^Parcial \(1\)$/)).toBeTruthy();
    expect(botao(container, /^Não Pago \(3\)$/)).toBeTruthy();
    expect(botao(container, /^Isento \(2\)$/)).toBeTruthy();
    await clicar(botao(container, /^Parcial \(1\)$/));
    expect(texto(container)).toContain("Jogadores (1)");
    expect(texto(container)).toContain("Caio");
    expect(texto(container)).not.toContain("Beto Silva");
    await clicar(botao(container, /^Isento \(2\)$/));
    expect(texto(container)).toContain("Jogadores (2)");
    await clicar(botao(container, /^Todos\s*$/));
    expect(texto(container)).toContain("Pendentes (não pagos e parciais) (4)");
    desmontar();
  });

  test("navegação de mês: anterior, próximo, hoje e antes do marco sem cobrança", async () => {
    const { container, desmontar } = await montarMensal();
    await clicar(porAria(container, /Mês anterior/));
    let t = texto(container);
    expect(t).toMatch(/Mensalidade deste mês: R\$\s40,00/); // vigência antiga
    expect(botao(container, /^Hoje$/)).toBeTruthy();
    // mês anterior: Beto parcial, Caio não pago; Fabio ainda não entrou
    expect(t).not.toContain("Fabio");
    await clicar(porAria(container, /Mês anterior/)); // marco
    expect(texto(container)).toContain("Pendentes (não pagos e parciais) (1)");
    await clicar(porAria(container, /Mês anterior/)); // antes do marco
    t = texto(container);
    expect(t).toContain("Pendentes (não pagos e parciais) (0)");
    expect(t).toContain("Pagos e isentos (0)");
    expect(t.match(/Nenhum jogador nesta situação\./g)).toHaveLength(2);
    await clicar(botao(container, /^Hoje$/));
    expect(texto(container)).toContain("Pendentes (não pagos e parciais) (4)");
    await clicar(porAria(container, /Próximo mês/));
    expect(texto(container)).toMatch(/Mensalidade deste mês: R\$\s50,00/);
    await clicar(botao(container, /^Hoje$/));
    expect(texto(container)).toContain("Pendentes (não pagos e parciais) (4)");
    desmontar();
  });

  test("virada de ano na navegação de mês (anterior e próximo)", async () => {
    const { container, desmontar } = await montarMensal();
    // mesAtual cliques para trás = dezembro do ano anterior
    for (let i = 0; i < M0.mes; i++) {
      await clicar(porAria(container, /Mês anterior/));
    }
    expect(texto(container)).toMatch(new RegExp(`Dezembro ${M0.ano - 1}`));
    await clicar(porAria(container, /Próximo mês/));
    expect(texto(container)).toMatch(new RegExp(`Janeiro ${M0.ano}`));
    desmontar();
  });

  test("aba inadimplentes: ordenado por débito, meses abertos e total", async () => {
    const { container, desmontar } = await montarMensal();
    await clicar(botao(container, /Inadimplentes/));
    const t = texto(container);
    expect(t).toContain("4 jogadores");
    const linhas = [...container.querySelectorAll("tbody tr")].map(tr => tr.textContent);
    expect(linhas[0]).toContain("Beto Silva");
    expect(linhas[0]).toMatch(/R\$\s120,00/);
    expect(linhas[0]).toMatch(/3 meses/);
    expect(linhas[1]).toContain("Caio");
    expect(linhas[1]).toMatch(/R\$\s70,00/);
    expect(linhas[2]).toContain("Fabio");
    expect(linhas[3]).toContain("Duda");
    expect(linhas[3]).toMatch(/1 mês/);
    expect(t).not.toContain("Hugo"); // crédito não é inadimplência
    await clicar(botao(container, /Controle Mensal/));
    expect(texto(container)).toContain("Pendentes (não pagos e parciais) (4)");
    desmontar();
  });

  test("aba inadimplentes vazia e sem jogadores: todos em dia", async () => {
    const a = await montarMensal({}, {
      jogadores: [JOGADORES[0]],
      mensalidades: MENSALIDADES.filter(m => m.id_jogador === 1),
      vigJogadores: [],
    });
    await clicar(botao(a.container, /Inadimplentes/));
    expect(texto(a.container)).toContain("Nenhum inadimplente! Todos em dia.");
    expect(texto(a.container)).toContain("0 jogadores");
    a.desmontar();
    const b = await montarMensal({}, { jogadores: [], mensalidades: [], vigJogadores: [] });
    expect(texto(b.container)).toContain("Pendentes (não pagos e parciais) (0)");
    await clicar(botao(b.container, /Inadimplentes/));
    expect(texto(b.container)).toContain("Nenhum inadimplente");
    b.desmontar();
  });

  test("um inadimplente usa singular", async () => {
    const { container, desmontar } = await montarMensal({}, {
      jogadores: [JOGADORES[1]],
      mensalidades: MENSALIDADES.filter(m => m.id_jogador === 2),
      vigJogadores: [],
    });
    await clicar(botao(container, /Inadimplentes/));
    expect(texto(container)).toContain("1 jogador");
    expect(texto(container)).not.toContain("1 jogadores");
    desmontar();
  });

  test("aba relatório: 12 meses, ano anterior/próximo, clique e teclado abrem o mês", async () => {
    const { container, desmontar } = await montarMensal();
    await clicar(botao(container, /^📊 Relatório$/));
    let t = texto(container);
    expect(t).toContain(`Relatório por Mês — ${M0.ano}`);
    expect(container.querySelectorAll('tbody tr[role="button"]')).toHaveLength(12);
    expect(t).toContain("← atual");
    await clicar(porAria(container, /Ano anterior/));
    expect(texto(container)).toContain(`Relatório por Mês — ${M0.ano - 1}`);
    await clicar(porAria(container, /Próximo ano/));
    await clicar(porAria(container, /Próximo ano/));
    expect(texto(container)).toContain(`Relatório por Mês — ${M0.ano + 1}`);
    await clicar(porAria(container, /Ano anterior/));
    // clique numa linha volta ao controle mensal daquele mês
    const linhas = [...container.querySelectorAll('tbody tr[role="button"]')];
    await clicar(linhas[M0.mes - 1]);
    expect(texto(container)).toContain("Pendentes (não pagos e parciais) (4)");
    // teclado: Enter e Espaço abrem; outra tecla não
    await clicar(botao(container, /^📊 Relatório$/));
    const linhas2 = [...container.querySelectorAll('tbody tr[role="button"]')];
    await act(async () => {
      linhas2[0].dispatchEvent(new window.KeyboardEvent("keydown", { key: "x", bubbles: true }));
    });
    expect(texto(container)).toContain("Relatório por Mês");
    await act(async () => {
      linhas2[M0.mes - 1].dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await act(async () => {});
    expect(texto(container)).toContain("Pendentes (não pagos e parciais) (4)");
    await clicar(botao(container, /^📊 Relatório$/));
    const linhas3 = [...container.querySelectorAll('tbody tr[role="button"]')];
    await act(async () => {
      linhas3[M0.mes - 1].dispatchEvent(new window.KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });
    await act(async () => {});
    expect(texto(container)).toContain("Pendentes (não pagos e parciais) (4)");
    desmontar();
  });

  test("elegibilidade: entrou no mês, sai no futuro, saiu hoje some (bug 3), entra depois some", async () => {
    const jogadores = [
      { id_jogador: 1, nome: "Entrou Agora", apelido: null, camisa: 1, data_inicio: ymdMes(0, 1), data_fim: null },
      { id_jogador: 2, nome: "Sai Depois", apelido: null, camisa: 2, data_inicio: "2020-01-01", data_fim: dia(40) },
      { id_jogador: 3, nome: "Saiu Hoje", apelido: null, camisa: 3, data_inicio: "2020-01-01", data_fim: dia(0) },
      { id_jogador: 4, nome: "Entra Depois", apelido: null, camisa: 4, data_inicio: ymdMes(1, 1), data_fim: null },
      { id_jogador: 5, nome: "Saiu Antes", apelido: null, camisa: 5, data_inicio: "2020-01-01", data_fim: ymdMes(-1, 15) },
    ];
    const { container, desmontar } = await montarMensal({}, {
      jogadores, mensalidades: [], vigJogadores: [],
      time: { ...TIME, cobranca_desde_ano: M0.ano, cobranca_desde_mes: M0.mes },
    });
    const t = texto(container);
    expect(t).toContain("Entrou Agora");
    expect(t).toContain("Sai Depois");
    // BUG 3: data_fim dentro do mês exclui a cobrança do mês de saída
    expect(t).not.toContain("Saiu Hoje");
    expect(t).not.toContain("Entra Depois");
    expect(t).not.toContain("Saiu Antes");
    desmontar();
  });

  test("sem marco explícito deduz do registro mais antigo e não oferece editar", async () => {
    const { container, desmontar } = await montarMensal({}, {
      time: { ...TIME, cobranca_desde_ano: null, cobranca_desde_mes: null },
    });
    expect(texto(container)).toMatch(/Cobrando desde \w+\/\d{4}/);
    expect(texto(container)).toContain("Pendentes (não pagos e parciais) (4)");
    expect(botoes(container, /^Editar$/)).toHaveLength(0);
    desmontar();
  });

  test("sem vigências usa valor atual do time em todos os meses", async () => {
    const { container, desmontar } = await montarMensal({}, { vigencias: [], vigJogadores: [] });
    expect(texto(container)).toMatch(/Mensalidade deste mês: R\$\s50,00/);
    await clicar(porAria(container, /Mês anterior/));
    expect(texto(container)).toMatch(/Mensalidade deste mês: R\$\s50,00/);
    desmontar();
  });

  test("exceção individual encerrada (valor null) volta ao valor do time", async () => {
    const vigJogadores = [
      { id_jogador: 4, ano_inicio: M2.ano, mes_inicio: M2.mes, valor: 30 },
      { id_jogador: 4, ano_inicio: M0.ano, mes_inicio: M0.mes, valor: null },
    ];
    const { container, desmontar } = await montarMensal({}, { vigJogadores });
    expect(linha(container, /Duda/).textContent).toMatch(/R\$\s50,00/);
    expect(linha(container, /Duda/).textContent).not.toContain("individual");
    desmontar();
  });

  test("erro de leitura (pagamentos/todas/base) bloqueia com retry que recupera", async () => {
    for (const rota of ["mensalidade?"]) {
      let falhar = true;
      const { container, desmontar } = await montarMensal({}, {}, (u, metodo) => {
        if (metodo === "GET" && u.includes(rota) && falhar) { falhar = false; return { __erro: "rede" }; }
        return undefined;
      });
      expect(texto(container)).toMatch(/Não foi possível carregar/);
      await clicar(botao(container, /Tentar de novo/));
      expect(texto(container)).toContain("Pendentes");
      desmontar();
    }
    let falharBase = true;
    const b = await montarMensal({}, {}, (u, metodo) => {
      if (metodo === "GET" && u.includes("mensalidade_vigencia?") && falharBase) {
        falharBase = false; return { __erro: "rede" };
      }
      return undefined;
    });
    expect(texto(b.container)).toMatch(/Não foi possível carregar/);
    await clicar(botao(b.container, /Tentar de novo/));
    expect(texto(b.container)).toContain("Pendentes");
    b.desmontar();
  });

  test("loading é spinner e idTime nulo fica no spinner (sem time)", async () => {
    const a = await montarMensal({}, {}, (u, metodo) =>
      metodo === "GET" && u.includes("jogador?") ? new Promise(() => {}) : undefined);
    expect(a.container.querySelector('[role="status"]')).toBeTruthy();
    a.desmontar();
    const b = await montarMensal({ idTime: null });
    expect(b.container.querySelector('[role="status"]')).toBeTruthy();
    b.desmontar();
  });

  test("somente leitura: sem Pago/marcar todos/editar marco; modal é Ver travado", async () => {
    const { container, desmontar } = await montarMensal({ readOnly: true });
    expect(botoes(container, /Marcar todos como pagos|^✅ Pago$|^Editar$/)).toHaveLength(0);
    await clicar(botaoNaLinha(container, /Beto Silva/, /Ver/));
    expect(texto(container)).toContain("Mensalidade — Beto Silva");
    expect(botoes(container, /^Salvar$/)).toHaveLength(0);
    expect(campoPorRotulo(container, /Valor Esperado/).disabled).toBe(true);
    expect(botao(container, /✅ Pago/).disabled).toBe(true);
    await clicar(botaoUltimo(container, /^Fechar$/));
    expect(texto(container)).not.toContain("Mensalidade — Beto Silva");
    desmontar();
  });
});

// ══ CrudMensalidades: modal de pagamento ═════════════════════════
describe("CrudMensalidades modal de pagamento (v1.95)", () => {
  const abrirDetalhes = async (container, reLinha) =>
    clicar(botaoNaLinha(container, reLinha, /Detalhes/));

  test("abrir não pago mostra saldo anterior/falta; Pago preenche valor e data; salva via RPC", async () => {
    const { container, show, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Beto Silva/);
    let t = texto(container);
    expect(t).toContain("Mensalidade — Beto Silva");
    expect(t).toMatch(/Saldo anterior \(parcial\/crédito\):\s*-R\$\s70,00/);
    expect(t).toMatch(/Falta para quitar tudo:\s*R\$\s120,00/);
    expect(campoPorRotulo(container, /Valor Esperado/).value).toBe("50");
    await clicar(botaoUltimo(container, /^✅ Pago$/));
    expect(campoPorRotulo(container, /Valor Pago/).value).toBe("50");
    expect(campoPorRotulo(container, /Data do Pagamento/).value).toBe(dia(0));
    digitar(campoPorRotulo(container, /^Observações$/), "Pix do Beto");
    await clicar(botaoUltimo(container, /^Salvar$/));
    const rpc = rpcMensalidade()[0];
    expect(rpc.corpo).toMatchObject({
      p_id_time: 1, p_id_jogador: 2, p_mes: M0.mes, p_ano: M0.ano,
      p_status: "pago", p_valor_esperado: 50, p_valor_pago: 50,
      p_data_pagamento: dia(0), p_observacoes: "Pix do Beto", p_nome_jogador: "Beto Silva",
    });
    expect(show).toHaveBeenCalledWith("Pagamento salvo!");
    expect(texto(container)).not.toContain("Mensalidade — Beto Silva");
    desmontar();
  });

  test("parcial com valor menor salva parcial e avisa quanto falta", async () => {
    const { container, show, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Caio/);
    expect(campoPorRotulo(container, /Valor Pago/).value).toBe("20");
    digitar(campoPorRotulo(container, /Valor Pago/), "35");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(rpcMensalidade()[0].corpo).toMatchObject({ p_status: "parcial", p_valor_pago: 35 });
    expect(show).toHaveBeenCalledWith("Pagamento salvo!");
    desmontar();
    // status Pago com valor menor vira parcial normalizado + aviso
    const b = await montarMensal();
    await abrirDetalhes(b.container, /Ze/);
    digitar(campoPorRotulo(b.container, /Valor Pago/), "20");
    await clicar(botaoUltimo(b.container, /^Salvar$/));
    expect(rpcMensalidade()[0].corpo).toMatchObject({ p_status: "parcial", p_valor_pago: 20 });
    expect(b.show).toHaveBeenCalledWith(expect.stringMatching(/Salvo como PARCIAL: pagou R\$\s20,00 de R\$\s50,00 — faltam R\$\s30,00/));
    b.desmontar();
  });

  test("parcial que cobre o esperado vira pago com aviso; parcial sem valor é barrado", async () => {
    const { container, show, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Caio/);
    digitar(campoPorRotulo(container, /Valor Pago/), "50");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(rpcMensalidade()[0].corpo.p_status).toBe("pago");
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/salvo como PAGO/));
    desmontar();
    const b = await montarMensal();
    await abrirDetalhes(b.container, /Beto Silva/);
    await clicar(botao(b.container, /^⚠️ Parcial$/));
    await clicar(botaoUltimo(b.container, /^Salvar$/));
    expect(b.show).toHaveBeenCalledWith(expect.stringMatching(/Pagamento parcial precisa de valor maior que zero/), "error");
    expect(rpcMensalidade()).toHaveLength(0);
    b.desmontar();
  });

  test("valores negativos são barrados sem escrever", async () => {
    const { container, show, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Beto Silva/);
    digitar(campoPorRotulo(container, /Valor Esperado/), "-5");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith("Valores não podem ser negativos.", "error");
    digitar(campoPorRotulo(container, /Valor Esperado/), "50");
    await clicar(botao(container, /^⚠️ Parcial$/));
    digitar(campoPorRotulo(container, /Valor Pago/), "-1");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith("Valores não podem ser negativos.", "error");
    expect(escritas()).toHaveLength(0);
    desmontar();
  });

  test("não pago zera valor/data; isento esconde valores e salva isento", async () => {
    const { container, show, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Ze/);
    await clicar(botao(container, /^❌ Não Pago$/));
    expect(campoPorRotulo(container, /Valor Pago/).value).toBe("");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(rpcMensalidade()[0].corpo).toMatchObject({
      p_status: "nao_pago", p_valor_pago: 0, p_data_pagamento: null,
    });
    expect(show).toHaveBeenCalledWith("Pagamento salvo!");
    desmontar();
    const b = await montarMensal();
    await abrirDetalhes(b.container, /Beto Silva/);
    await clicar(botao(b.container, /^🔵 Isento$/));
    expect(texto(b.container)).not.toContain("Valor Esperado (R$)");
    expect(texto(b.container)).not.toContain("Falta para quitar tudo");
    await clicar(botaoUltimo(b.container, /^Salvar$/));
    expect(rpcMensalidade()[0].corpo).toMatchObject({
      p_status: "isento", p_valor_pago: 0, p_data_pagamento: null,
    });
    b.desmontar();
  });

  test("pago com valor zero vira não pago normalizado com aviso", async () => {
    const { container, show, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Ze/);
    digitar(campoPorRotulo(container, /Valor Pago/), "0");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(rpcMensalidade()[0].corpo).toMatchObject({ p_status: "nao_pago", p_valor_pago: 0 });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Salvo como NÃO PAGO/));
    desmontar();
  });

  test("individual e isento explícito: aviso no modal e esperado próprio", async () => {
    const { container, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Duda/);
    expect(texto(container)).toMatch(/mensalidade individual de R\$\s30,00/);
    expect(campoPorRotulo(container, /Valor Esperado/).value).toBe("30");
    await clicar(botaoUltimo(container, /^Fechar$/));
    await abrirDetalhes(container, /Enzo/);
    expect(texto(container)).toMatch(/mensalidade individual de R\$\s0,00/);
    expect(texto(container)).not.toContain("Valor Esperado (R$)");
    await clicar(botaoUltimo(container, /^Fechar$/));
    desmontar();
  });

  test("BUG 2: quitado por crédito abre Pago/0 e salvar sem mexer grava nao_pago", async () => {
    const { container, show, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Hugo/);
    const t = texto(container);
    expect(t).toMatch(/Saldo anterior \(parcial\/crédito\):\s*crédito R\$\s120,00/);
    expect(t).toMatch(/Falta para quitar tudo:\s*crédito R\$\s70,00/);
    await clicar(botaoUltimo(container, /^Salvar$/));
    // comportamento atual: normaliza pago+0 para nao_pago
    expect(rpcMensalidade()[0].corpo).toMatchObject({ p_status: "nao_pago", p_valor_pago: 0 });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Salvo como NÃO PAGO/));
    desmontar();
  });

  test("data de pagamento editável e observações vão para a RPC", async () => {
    const { container, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Caio/);
    digitar(campoPorRotulo(container, /Data do Pagamento/), dia(-3));
    digitar(campoPorRotulo(container, /^Observações$/), "Metade no Pix");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(rpcMensalidade()[0].corpo).toMatchObject({
      p_data_pagamento: dia(-3), p_observacoes: "Metade no Pix",
    });
    desmontar();
  });

  test("erro genérico da RPC avisa e mantém modal aberto", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, (u) =>
      u.includes("rpc/salvar_mensalidade_caixa") ? { __erro: "permission denied" } : undefined);
    await abrirDetalhes(container, /Beto Silva/);
    await clicar(botaoUltimo(container, /^✅ Pago$/));
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Não consegui salvar o pagamento/), "error");
    expect(texto(container)).toContain("Mensalidade — Beto Silva");
    desmontar();
  });

  test("fechar com alteração pede descarte; continuar editando mantém, descartar fecha", async () => {
    const { container, desmontar } = await montarMensal();
    await abrirDetalhes(container, /Beto Silva/);
    const campo = campoPorRotulo(container, /^Observações$/);
    act(() => { campo.focus(); });
    digitar(campo, "mexi aqui");
    await clicar(botao(container, /^✕$/) || porAria(container, /^Fechar$/));
    expect(texto(container)).toMatch(/descarta as alterações/);
    await clicar(botao(container, /Continuar editando/));
    expect(texto(container)).toContain("Mensalidade — Beto Silva");
    await clicar(porAria(container, /^Fechar$/));
    await clicar(botao(container, /Descartar alterações/));
    expect(texto(container)).not.toContain("Mensalidade — Beto Silva");
    expect(escritas()).toHaveLength(0);
    desmontar();
  });
});

// ══ CrudMensalidades: marcar pago / todos / marco ════════════════
describe("CrudMensalidades marcar pago e marco (v1.95)", () => {
  test("Pago individual quita o acumulado inteiro (não só o mês)", async () => {
    const { container, show, desmontar } = await montarMensal();
    await clicar(botaoNaLinha(container, /Beto Silva/, /✅ Pago/));
    expect(rpcMensalidade()[0].corpo).toMatchObject({
      p_id_jogador: 2, p_status: "pago", p_valor_esperado: 50,
      p_valor_pago: 120, p_data_pagamento: dia(0),
    });
    expect(show).toHaveBeenCalledWith("Beto Silva: Pago ✅");
    await clicar(botaoNaLinha(container, /Caio/, /✅ Pago/));
    // já pagou 20 no mês, falta 70 do acumulado -> grava 90
    expect(rpcMensalidade()[1].corpo).toMatchObject({ p_id_jogador: 3, p_valor_pago: 90 });
    expect(show).toHaveBeenCalledWith("Caio: Pago ✅");
    desmontar();
  });

  test("erro ao marcar pago avisa com a mensagem", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, (u) =>
      u.includes("rpc/salvar_mensalidade_caixa") ? { __erro: "falha xyz" } : undefined);
    await clicar(botaoNaLinha(container, /Beto Silva/, /✅ Pago/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Não consegui marcar como pago/), "error");
    desmontar();
  });

  test("marcar todos: cancelar não escreve; confirmar marca os 4 pendentes", async () => {
    const { container, show, desmontar } = await montarMensal();
    await clicar(botao(container, /Marcar todos como pagos/));
    expect(texto(container)).toContain("Marcar 4 jogadores como pagos neste mês?");
    await responderConfirmacao(container, /^Cancelar$/);
    expect(rpcMensalidade()).toHaveLength(0);
    await clicar(botao(container, /Marcar todos como pagos/));
    await responderConfirmacao(container, /^Marcar todos$/);
    expect(rpcMensalidade()).toHaveLength(4);
    expect(rpcMensalidade().map(c => c.corpo.p_id_jogador).sort()).toEqual([2, 3, 4, 6]);
    expect(show).toHaveBeenCalledWith("4 jogadores marcados como pagos!", "success");
    desmontar();
  });

  test("marcar todos com 1 pendente usa singular (mês do marco)", async () => {
    const { container, show, desmontar } = await montarMensal();
    await clicar(porAria(container, /Mês anterior/));
    await clicar(porAria(container, /Mês anterior/));
    await clicar(botao(container, /Marcar todos como pagos/));
    expect(texto(container)).toContain("Marcar 1 jogador como pago neste mês?");
    await responderConfirmacao(container, /^Marcar todos$/);
    expect(rpcMensalidade()).toHaveLength(1);
    expect(rpcMensalidade()[0].corpo).toMatchObject({
      p_id_jogador: 2, p_mes: M2.mes, p_ano: M2.ano, p_valor_esperado: 40, p_valor_pago: 40,
    });
    expect(show).toHaveBeenCalledWith("1 jogador marcado como pago!", "success");
    desmontar();
  });

  test("marcar todos com falha parcial nomeia quem falhou", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, (u, metodo, corpo) =>
      u.includes("rpc/salvar_mensalidade_caixa") && corpo.p_id_jogador === 3
        ? { __erro: "falha no Caio" } : undefined);
    await clicar(botao(container, /Marcar todos como pagos/));
    await responderConfirmacao(container, /^Marcar todos$/);
    expect(show).toHaveBeenCalledWith("3 marcados. Falhou: Caio", "error");
    desmontar();
  });

  test("ninguém pendente (antes do marco) avisa sem confirmação", async () => {
    const { container, show, desmontar } = await montarMensal();
    await clicar(porAria(container, /Mês anterior/));
    await clicar(porAria(container, /Mês anterior/));
    await clicar(porAria(container, /Mês anterior/));
    await clicar(botao(container, /Marcar todos como pagos/));
    expect(show).toHaveBeenCalledWith("Ninguém pendente neste mês.", "success");
    expect(rpcMensalidade()).toHaveLength(0);
    desmontar();
  });

  test("marco: inválido e futuro são barrados", async () => {
    const { container, show, desmontar } = await montarMensal();
    await clicar(botao(container, /^Editar$/));
    expect(texto(container)).toContain("Marco de cobrança");
    expect(campoPorRotulo(container, /^Mês$/).value).toBe(String(M2.mes));
    expect(campoPorRotulo(container, /^Ano$/).value).toBe(String(M2.ano));
    digitar(campoPorRotulo(container, /^Mês$/), "13");
    await clicar(botaoUltimo(container, /Salvar marco/));
    expect(show).toHaveBeenCalledWith("Mês/ano do marco inválido.", "error");
    digitar(campoPorRotulo(container, /^Mês$/), String(M1F.mes));
    digitar(campoPorRotulo(container, /^Ano$/), String(M1F.ano));
    await clicar(botaoUltimo(container, /Salvar marco/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/marco não pode ficar no futuro/), "error");
    expect(escritas()).toHaveLength(0);
    await clicar(botaoUltimo(container, /^Cancelar$/));
    expect(texto(container)).not.toContain("Marco de cobrança");
    desmontar();
  });

  test("marco: confirmação mostra impacto; cancelar não grava, confirmar PATCHa o time", async () => {
    const { container, show, desmontar } = await montarMensal();
    await clicar(botao(container, /^Editar$/));
    digitar(campoPorRotulo(container, /^Mês$/), String(M1.mes));
    digitar(campoPorRotulo(container, /^Ano$/), String(M1.ano));
    await clicar(botaoUltimo(container, /Salvar marco/));
    // aviso de impacto com dívida/crédito antes -> depois
    expect(texto(container)).toMatch(/Cobrar a partir de \w+\/\d{4}\?/);
    expect(texto(container)).toMatch(/Dívida total: R\$\s270,00 →/);
    expect(texto(container)).toMatch(/Crédito total: R\$\s80,00 →/);
    await responderConfirmacao(container, /^Cancelar$/);
    expect(escritas()).toHaveLength(0);
    await clicar(botaoUltimo(container, /Salvar marco/));
    await responderConfirmacao(container, /Salvar marco/);
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("/time?"));
    expect(patch.url).toContain("time?id_time=eq.1");
    expect(patch.corpo).toEqual({ cobranca_desde_ano: M1.ano, cobranca_desde_mes: M1.mes });
    expect(show).toHaveBeenCalledWith("Marco de cobrança atualizado!");
    expect(texto(container)).not.toContain("Marco de cobrança");
    desmontar();
  });

  test("marco: erro ao gravar avisa e mantém modal", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, (u, metodo) =>
      metodo === "PATCH" && u.includes("/time?") ? { __erro: "sem permissão" } : undefined);
    await clicar(botao(container, /^Editar$/));
    await clicar(botaoUltimo(container, /Salvar marco/));
    await responderConfirmacao(container, /Salvar marco/);
    expect(show).toHaveBeenCalledWith("Não consegui salvar o marco. Tente de novo.", "error");
    expect(texto(container)).toContain("Marco de cobrança");
    desmontar();
  });
});

// ══ CrudMensalidades: fallback sem RPC (upsert + caixa) ══════════
describe("CrudMensalidades fallback sem RPC (v1.95)", () => {
  const semRpc = (extra) => (u, metodo, corpo) => {
    if (u.includes("rpc/salvar_mensalidade_caixa")) {
      return { __erro: "PGRST202 Could not find the function salvar_mensalidade_caixa in the schema cache" };
    }
    return extra ? extra(u, metodo, corpo) : undefined;
  };

  test("sem RPC: upsert + cria movimento de caixa da mensalidade", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, semRpc());
    await clicar(botaoNaLinha(container, /Beto Silva/, /✅ Pago/));
    const upsert = escritas().find(c => c.url.includes("mensalidade?on_conflict=id_jogador,mes,ano"));
    expect(upsert).toBeTruthy();
    expect(upsert.corpo).toMatchObject({ id_jogador: 2, status: "pago", valor_pago: 120 });
    const movPost = escritas().find(c => c.metodo === "POST" && c.url.includes("movimento_caixa"));
    expect(movPost.corpo).toMatchObject({
      id_time: 1, id_tipo_movimento: 1, natureza: "receita", valor: 120,
      origem: "mensalidade", id_mensalidade: 555,
    });
    expect(movPost.corpo.observacao).toContain("Beto Silva");
    expect(show).toHaveBeenCalledWith("Beto Silva: Pago ✅");
    desmontar();
  });

  test("sem RPC e movimento já existente: atualiza o mesmo movimento", async () => {
    const { container, desmontar } = await montarMensal({}, {}, semRpc((u, metodo) =>
      metodo === "GET" && u.includes("movimento_caixa?") && u.includes("select=id_movimento&")
        ? [{ id_movimento: 88 }] : undefined));
    await clicar(botaoNaLinha(container, /Caio/, /✅ Pago/));
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("movimento_caixa?id_movimento=eq.88"));
    expect(patch).toBeTruthy();
    expect(patch.corpo).toMatchObject({ valor: 90, origem: "mensalidade" });
    expect(escritas().filter(c => c.metodo === "POST" && c.url.includes("movimento_caixa"))).toHaveLength(0);
    desmontar();
  });

  test("sem RPC e upsert em conflito com registro existente: PATCH na mensalidade", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, semRpc((u, metodo) =>
      metodo === "POST" && u.includes("on_conflict")
        ? { __erro: "duplicate key value violates unique constraint" } : undefined));
    await clicar(botaoNaLinha(container, /Caio/, /✅ Pago/)); // Caio tem registro no mês
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("mensalidade?id_mensalidade=eq."));
    expect(patch).toBeTruthy();
    expect(patch.corpo).toMatchObject({ status: "pago", valor_pago: 90 });
    expect(show).toHaveBeenCalledWith("Caio: Pago ✅");
    desmontar();
  });

  test("sem RPC, conflito sem registro e status não pago: cria e apaga movimento", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, semRpc((u, metodo) =>
      metodo === "POST" && u.includes("on_conflict")
        ? { __erro: "on_conflict target missing unique" } : undefined));
    await clicar(botaoNaLinha(container, /Beto Silva/, /Detalhes/));
    await clicar(botaoUltimo(container, /^Salvar$/)); // nao_pago, sem valor
    const post = escritas().find(c => c.metodo === "POST" && /\/mensalidade(\?|$)/.test(c.url) && !c.url.includes("on_conflict"));
    expect(post).toBeTruthy();
    expect(post.corpo).toMatchObject({ id_jogador: 2, status: "nao_pago", valor_pago: 0 });
    const del = escritas().find(c => c.metodo === "DELETE" && c.url.includes("movimento_caixa?id_mensalidade=eq.556"));
    expect(del).toBeTruthy();
    expect(show).toHaveBeenCalledWith("Pagamento salvo!");
    desmontar();
  });

  test("sem RPC e caixa falha ao sincronizar: erro específico, sem sucesso falso", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, semRpc((u, metodo) =>
      metodo === "POST" && u.includes("movimento_caixa") ? { __erro: "caixa fora" } : undefined));
    await clicar(botaoNaLinha(container, /Beto Silva/, /✅ Pago/));
    expect(show).toHaveBeenCalledWith(
      "Mensalidade salva, mas o lançamento no caixa não pôde ser atualizado. Verifique o financeiro.",
      "error");
    desmontar();
  });

  test("sem RPC e upsert sem id: sincronização acusa mensalidade sem id", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, semRpc((u, metodo) =>
      metodo === "POST" && u.includes("on_conflict") ? [{}] : undefined));
    await clicar(botaoNaLinha(container, /Beto Silva/, /Detalhes/));
    await clicar(botaoUltimo(container, /^✅ Pago$/));
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/lançamento no caixa não pôde/), "error");
    desmontar();
  });

  test("sem RPC e erro não relacionado no upsert propaga como erro de salvar", async () => {
    const { container, show, desmontar } = await montarMensal({}, {}, semRpc((u, metodo) =>
      metodo === "POST" && u.includes("on_conflict") ? { __erro: "permission denied" } : undefined));
    await clicar(botaoNaLinha(container, /Beto Silva/, /Detalhes/));
    await clicar(botaoUltimo(container, /^✅ Pago$/));
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Não consegui salvar o pagamento/), "error");
    desmontar();
  });

  test("sem RPC e tipo do sistema ausente: cria tipo Mensalidade e lança", async () => {
    const tipos = TIPOS.filter(t => t.codigo !== "mensalidade" && t.descricao !== "Mensalidade");
    const { container, show, desmontar } = await montarMensal({}, { tipos }, semRpc());
    await clicar(botaoNaLinha(container, /Beto Silva/, /✅ Pago/));
    const tipoPost = escritas().find(c => c.metodo === "POST" && c.url.includes("tipo_movimento"));
    expect(tipoPost.corpo).toMatchObject({ descricao: "Mensalidade", natureza: "receita", codigo: "mensalidade" });
    const movPost = escritas().find(c => c.metodo === "POST" && c.url.includes("movimento_caixa"));
    expect(movPost.corpo.id_tipo_movimento).toBe(99);
    expect(show).toHaveBeenCalledWith("Beto Silva: Pago ✅");
    desmontar();
  });
});

// ══ Fechamentos de modal (X) e registro duplicado ════════════════
describe("fechar modais pelo X e duplicado de mensalidade (v1.95)", () => {
  test("X fecha modal de tipo, de lançamento manual e de marco sem escrever", async () => {
    const a = await montarTipos();
    await clicar(botao(a.container, /Novo Tipo/));
    await clicar(porAria(a.container, /^Fechar$/));
    expect(texto(a.container)).not.toContain("Novo Tipo de Movimento");
    a.desmontar();
    const b = await montarCaixa();
    await clicar(botao(b.container, /Lançamento manual/));
    await clicar(porAria(b.container, /^Fechar$/));
    expect(texto(b.container)).not.toContain("Novo lançamento manual");
    b.desmontar();
    const c = await montarMensal();
    await clicar(botao(c.container, /^Editar$/));
    await clicar(porAria(c.container, /^Fechar$/));
    expect(texto(c.container)).not.toContain("Marco de cobrança");
    expect(escritas()).toHaveLength(0);
    c.desmontar();
  });

  test("registro duplicado do mesmo mês: vale o de maior id", async () => {
    const mensalidades = [
      { id_mensalidade: 200, id_jogador: 1, id_time: 1, mes: M0.mes, ano: M0.ano, status: "pago", valor_esperado: 50, valor_pago: 50, data_pagamento: dia(-1), observacoes: null },
      { id_mensalidade: 201, id_jogador: 1, id_time: 1, mes: M0.mes, ano: M0.ano, status: "nao_pago", valor_esperado: 50, valor_pago: 0, data_pagamento: null, observacoes: null },
    ];
    const { container, desmontar } = await montarMensal({}, {
      jogadores: [JOGADORES[0]], mensalidades, vigJogadores: [],
      time: { ...TIME, cobranca_desde_ano: M0.ano, cobranca_desde_mes: M0.mes },
    });
    expect(linha(container, /Ze/).textContent).toMatch(/Não Pago/);
    desmontar();
  });
});
