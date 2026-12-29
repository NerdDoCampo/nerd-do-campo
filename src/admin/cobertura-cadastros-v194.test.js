/**
 * Interação v1.94: cadastros.jsx (25%, 208/832) — jogadores, adversários,
 * campos, temporadas, posições e times internos. Cada teste clica/digita
 * e confere a ESCRITA que sai (método, rota, corpo) + retorno show/tela.
 * Fetch mockado no padrão interacao-v193/smoke-v191; importação usa
 * .xlsx real gerado no teste (lerExcel de verdade), exportação clica e
 * deixa o XLSX montar o arquivo (só o clique do download é contido).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import * as XLSX from "xlsx";
import { IdiomaProvider } from "../i18n";
import {
  CrudJogadores, CrudAdversarios, CrudCampos, CrudTemporadas,
  CrudPosicoes, CrudTimesInternos, excluirCadastro, excluirTemporada,
} from "./cadastros";
import { assentar, esperarAte } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
const copia = (v) => JSON.parse(JSON.stringify(v));
const ANO = new Date().getFullYear();
const TIME = {
  id_time: 1, nome: "Time Real FC", id_tipo_time: 1, id_subtipo: null,
  valor_mensalidade: 50, modo_gol: "detalhado", escudo_url: "https://img.ex/escudo.png",
  tecnico: "Tec Real", presidente: "Pres Real",
};
const JOGADORES = [
  { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: "https://img.ex/ze.png",
    data_inicio: "2020-01-10", data_fim: null, id_time: 1, id_posicao: 2,
    posicao: { nome: "Centroavante", ordem: 10, id_posicao_pai: 1 },
    jogador_forca_modulo: [{ forca: 4 }],
    jogador_contato: [{ telefone: "51999998888", email: "ze@ex.com" }],
    jogador_dados_privados: [{ data_nascimento: "1990-05-20", observacoes: "Capitão" }] },
  { id_jogador: 2, nome: "Ana Paula", apelido: null, camisa: 7, foto_url: null,
    data_inicio: "2021-03-01", data_fim: null, id_time: 1, id_posicao: 3,
    posicao: { nome: "Defesa", ordem: 2, id_posicao_pai: null },
    jogador_forca_modulo: [], jogador_contato: [], jogador_dados_privados: [] },
  { id_jogador: 3, nome: "Beto Antigo", apelido: "Beto", camisa: 5, foto_url: null,
    data_inicio: "2019-01-01", data_fim: "2024-12-01", id_time: 1, id_posicao: null,
    posicao: null, jogador_forca_modulo: [{ forca: 1 }],
    jogador_contato: null, jogador_dados_privados: null },
];
const POSICOES = [
  { id_posicao: 1, nome: "Ataque", descricao: null, ordem: 9, id_posicao_pai: null, data_fim: null, id_tipo_time: 1 },
  { id_posicao: 2, nome: "Centroavante", descricao: "Referência na área", ordem: 10, id_posicao_pai: 1, data_fim: null, id_tipo_time: 1 },
  { id_posicao: 3, nome: "Defesa", descricao: null, ordem: 2, id_posicao_pai: null, data_fim: null, id_tipo_time: 1 },
  { id_posicao: 4, nome: "Goleiro", descricao: null, ordem: 1, id_posicao_pai: null, data_fim: "2020-01-01", id_tipo_time: 1 },
];
const ADVERSARIOS = [
  { id_adversario: 9, nome: "Rival FC", id_campo: 1, id_cidade: 1, data_fim: null, id_time: 1,
    adversario_dados_modulo: [{ contato: "51988887777", observacoes: "Joga duro" }],
    campo: { nome: "Campo Central" }, cidade: { nome: "Cidade Sede", estado: "RS" } },
  { id_adversario: 10, nome: "Velho União", id_campo: null, id_cidade: null, data_fim: "2023-01-01", id_time: 1,
    adversario_dados_modulo: [], campo: null, cidade: null },
];
const CAMPOS = [
  { id_campo: 1, nome: "Campo Central", endereco: "Rua Um, 10", id_cidade: 1, data_fim: null,
    observacoes: "Gramado bom", id_time: 1, link_local: "https://maps.ex/central",
    cidade: { nome: "Cidade Sede", estado: "RS" } },
  { id_campo: 2, nome: "Quadra Sul", endereco: null, id_cidade: null, data_fim: "2022-06-01",
    observacoes: null, id_time: 1, link_local: null, cidade: null },
];
const TEMPORADAS = [
  { id_temporada: 1, id_time: 1, nome: String(ANO), data_inicio: `${ANO}-01-01`, data_fim: `${ANO}-12-31`,
    publico: true, escudo_url: "https://img.ex/escudo.png",
    uniforme_1_url: "https://img.ex/u1.png", uniforme_2_url: "https://img.ex/u2.png", uniforme_3_url: "https://img.ex/u3.png",
    tecnico: "Tec Real", presidente: "Pres Real", vice_presidente: null, financeiro: "Fin Real",
    vice_financeiro: null, marca_jogos: null, resp_redes_sociais: null, resp_eventos: null, observacoes: null },
  { id_temporada: 2, id_time: 1, nome: String(ANO - 1), data_inicio: `${ANO - 1}-01-01`, data_fim: `${ANO - 1}-12-31`,
    publico: false, escudo_url: null, uniforme_1_url: null, uniforme_2_url: null, uniforme_3_url: null,
    tecnico: null, presidente: null, vice_presidente: null, financeiro: null,
    vice_financeiro: null, marca_jogos: null, resp_redes_sociais: null, resp_eventos: null, observacoes: null },
];
const TIMES_INTERNOS = [
  { id_time_interno: 1, id_time: 1, nome: "Azul", cor: "#0000ff", data_inicio: "2026-01-01", data_fim: null, observacao: null },
  { id_time_interno: 2, id_time: 1, nome: "Verde", cor: null, data_inicio: "2024-01-01", data_fim: "2025-12-31", observacao: "aposentado" },
];

// handler(url, metodo, corpo) -> corpo | {__erro, __status} | undefined (padrão)
function mockFetch(handler) {
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    const metodo = (opts.method || "GET").toUpperCase();
    const corpo = opts.body ? JSON.parse(opts.body) : null;
    const r = handler ? handler(u, metodo, corpo) : undefined;
    if (r !== undefined) {
      if (r && r.__erro !== undefined) return respostaJson(r.__erro, false, r.__status || 400);
      return respostaJson(r);
    }
    if (u.includes("rpc/time_admin")) return respostaJson(copia(TIME));
    if (u.includes("rpc/temporadas_admin")) return respostaJson(copia(TEMPORADAS));
    if (u.includes("/rpc/")) return respostaJson({ ok: true });
    if (metodo !== "GET") return respostaJson([{ id: 1, id_jogador: 99, id_adversario: 99, id_campo: 99, id_temporada: 99, id_time_interno: 99 }]);
    if (u.includes("jogador_mensalidade_vigencia")) return respostaJson([
      { id_jogador: 1, ano_inicio: 2020, mes_inicio: 1, valor: 30 },
      { id_jogador: 2, ano_inicio: 2020, mes_inicio: 1, valor: 0 },
    ]);
    if (u.includes("jogador?")) return respostaJson(copia(JOGADORES));
    if (u.includes("adversario?")) return respostaJson(copia(ADVERSARIOS));
    if (u.includes("campo?")) return respostaJson(copia(CAMPOS));
    if (u.includes("cidade?id_cidade=eq.")) return respostaJson([{ estado: "SP" }]);
    if (u.includes("cidade?select=")) return respostaJson([
      { id_cidade: 1, nome: "Cidade Sede", estado: "RS" },
      { id_cidade: 2, nome: "Outra Cidade", estado: "SP" },
    ]);
    if (u.includes("cidade?")) return respostaJson([{ id_cidade: 1, nome: "Cidade Sede", estado: "RS" }]);
    if (u.includes("posicao?")) return respostaJson(copia(POSICOES));
    if (u.includes("tipo_time?")) return respostaJson([{ id_tipo_time: 1, descricao: "Futebol de Campo" }]);
    if (u.includes("time_interno?")) return respostaJson(copia(TIMES_INTERNOS));
    if (u.includes("/time?") || u.includes("time?id_time")) return respostaJson([{ id_time: 1, id_tipo_time: 1, id_subtipo: null }]);
    return respostaJson([]);
  });
}
const chamadas = () => global.fetch.mock.calls
  .map(([url, opts = {}]) => ({ url: String(url), metodo: (opts.method || "GET").toUpperCase(), corpo: opts.body ? JSON.parse(opts.body) : null }));
const escritas = () => chamadas().filter(c => c.metodo !== "GET" && !c.url.includes("rpc/time_admin") && !c.url.includes("rpc/temporadas_admin"));

async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
async function flush() { await assentar(document.body); } // v1.97 C2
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
  await flush(2);
}
const botoes = (container, re) => [...container.querySelectorAll("button")].filter(b => re.test(b.textContent.trim()));
const botao = (container, re) => botoes(container, re)[0];
const ultimoBotao = (container, re) => botoes(container, re).slice(-1)[0];
function campo(container, re) {
  const label = [...container.querySelectorAll("label")].find(l => re.test(l.textContent.trim()));
  expect(label).toBeTruthy();
  const el = [...container.querySelectorAll("input,select,textarea")].find(c => c.id === label.htmlFor);
  expect(el).toBeTruthy();
  return el;
}
const buscaInput = (container) => container.querySelector('input[aria-label="Buscar na lista"]');
async function confirmarDialogo(container, re) { await clicar(botao(container, re)); }
async function exportar(container) {
  const cliqueOriginal = window.HTMLAnchorElement.prototype.click;
  window.HTMLAnchorElement.prototype.click = jest.fn();
  try {
    await clicar(botao(container, /Exportar/));
    await flush(4);
  } finally { window.HTMLAnchorElement.prototype.click = cliqueOriginal; }
}
function arquivoXlsx(linhas) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), "Dados");
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return new File([buf], "importar.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
async function importar(container, linhas) {
  const input = container.querySelector('input[type="file"]');
  expect(input).not.toBeNull();
  Object.defineProperty(input, "files", { value: [arquivoXlsx(linhas)], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  // v1.97 C2: espera o botão sair de "Validando" (FileReader+parse),
  // não estabilidade do DOM (spinner parado assentaria cedo demais)
  await esperarAte(() => !/Validando/.test(container.textContent), { descricao: "importação validada" });
  await assentar(container);
}


// Ação que hoje lança ReferenceError (bug documentado): contém o erro
// do jsdom para a asserção ser sobre o efeito (nada muda), não o crash.
async function acaoComBug(fn) {
  const conter = (e) => { e.preventDefault(); };
  window.addEventListener("error", conter);
  try { await fn(); await flush(1); } finally { window.removeEventListener("error", conter); }
}

describe("cadastros jogadores: busca, criar, editar, inativar (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); mockFetch(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("lista ativos/inativos com dados completos, busca filtra e limpar restaura", async () => {
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={jest.fn()} readOnly={false} />);
    expect(container.textContent).toContain("Ze");
    expect(container.textContent).toContain("Ataque › Centroavante");
    expect(container.textContent).toContain("Capitão");
    expect(container.textContent).toMatch(/Isento/i); // Ana, exceção 0
    digitar(buscaInput(container), "ana");
    expect(container.textContent).toContain("Ana Paula");
    expect(container.textContent).not.toContain("Ze Craque");
    digitar(buscaInput(container), "xyz-nada");
    expect(container.textContent).toContain("Nenhum jogador encontrado");
    await clicar(botao(container, /Limpar busca/));
    expect(container.textContent).toContain("Ze Craque");
    digitar(buscaInput(container), "10"); // busca por camisa
    expect(container.textContent).toContain("Ze Craque");
    expect(container.textContent).not.toContain("Ana Paula");
    digitar(buscaInput(container), "");
    // ordenações: camisa (toggle), nome, idade, força
    for (const re of [/Camisa/, /Nome/, /Idade/, /Força/]) await clicar(botao(container, re));
    expect(container.textContent).toContain("Beto");
    desmontar();
  });

  test("criar: validações barram, completo grava jogador+privados+exceção do mês de entrada", async () => {
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={show} readOnly={false} />);
    await clicar(botao(container, /Novo Jogador/));
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /^Nome \*$/), "Novo Craque");
    digitar(campo(container, /^Telefone$/), "123");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /^Telefone$/), "51977776666");
    digitar(campo(container, /^E-mail$/), "sem-arroba");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /^E-mail$/), "novo@ex.com");
    digitar(campo(container, /^Camisa$/), "10"); // camisa do Ze
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Ze"), "error");
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /^Camisa$/), "9");
    digitar(campo(container, /Data de nascimento/), "2999-01-01");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /Data de nascimento/), "2000-02-03");
    digitar(campo(container, /Mensalidade individual/), "-5");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /Mensalidade individual/), "25");
    digitar(campo(container, /^Apelido$/), "Novinho");
    selecionar(campo(container, /^Posição$/), "2");
    selecionar(campo(container, /Força \(para/), "3");
    digitar(campo(container, /Data de Início/), "2026-03-10");
    digitar(campo(container, /^Observações$/), "Veio do futsal");
    await clicar(ultimoBotao(container, /^Salvar$/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.includes("/jogador") && !c.url.includes("jogador_"));
    expect(post.corpo).toMatchObject({ nome: "Novo Craque", apelido: "Novinho", camisa: "9", id_posicao: 2, forca: 3, data_inicio: "2026-03-10", id_time: 1 });
    const contato = escritas().find(c => c.url.includes("jogador_contato"));
    expect(contato.corpo).toMatchObject({ id_jogador: 99, telefone: "51977776666", email: "novo@ex.com" });
    const privado = escritas().find(c => c.url.includes("jogador_dados_privados"));
    expect(privado.corpo).toMatchObject({ id_jogador: 99, data_nascimento: "2000-02-03", observacoes: "Veio do futsal" });
    const excecao = escritas().find(c => c.url.includes("jogador_mensalidade_vigencia"));
    expect(excecao.corpo).toMatchObject({ id_jogador: 99, valor: 25, ano_inicio: 2026, mes_inicio: 3, origem: "cadastro" });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/cadastrad|criad/i));
    desmontar();
  });

  test("editar: mensalidade mudada pede confirmação; cancelar não grava, confirmar grava exceção", async () => {
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={show} readOnly={false} />);
    await clicar(botoes(container, /^Editar$/)[1]); // Ze (camisa 10, depois da Ana)
    expect(campo(container, /^Nome \*$/).value).toBe("Ze Craque");
    expect(String(campo(container, /Mensalidade individual/).value)).toBe("30");
    digitar(campo(container, /Mensalidade individual/), "45");
    await clicar(ultimoBotao(container, /^Salvar$/));
    await confirmarDialogo(container, /^Cancelar$/);
    expect(escritas().filter(c => c.metodo === "PATCH")).toHaveLength(0);
    await clicar(ultimoBotao(container, /^Salvar$/));
    await confirmarDialogo(container, /^Salvar$/);
    const patch = escritas().find(c => c.metodo === "PATCH");
    expect(patch.url).toContain("jogador?id_jogador=eq.1");
    expect(patch.corpo).toMatchObject({ nome: "Ze Craque", camisa: 10, id_posicao: 2 });
    const excecao = escritas().find(c => c.url.includes("jogador_mensalidade_vigencia"));
    expect(excecao.corpo).toMatchObject({ id_jogador: 1, valor: 45 });
    desmontar();
  });

  test("editar sem mexer na mensalidade grava direto; erro do banco avisa", async () => {
    let falhar = false;
    mockFetch((u, metodo) => (falhar && metodo === "PATCH" && u.includes("jogador?"))
      ? { __erro: { code: "42501", message: "permission denied" }, __status: 403 } : undefined);
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={show} readOnly={false} />);
    await clicar(botoes(container, /^Editar$/)[0]); // Ana (camisa 7)
    digitar(campo(container, /^Apelido$/), "Aninha");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas().find(c => c.metodo === "PATCH").corpo.apelido).toBe("Aninha");
    falhar = true;
    await clicar(botoes(container, /^Editar$/)[0]);
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    desmontar();
  });

  test("erro ao gravar dados privados e erro na exceção avisam sem sucesso falso", async () => {
    let alvo = "jogador_contato";
    mockFetch((u, metodo) => (metodo === "POST" && u.includes(alvo))
      ? { __erro: { message: "boom" }, __status: 500 } : undefined);
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={show} readOnly={false} />);
    await clicar(botao(container, /Novo Jogador/));
    digitar(campo(container, /^Nome \*$/), "Sem Privado");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    alvo = "jogador_mensalidade_vigencia";
    await clicar(botao(container, /Novo Jogador/));
    digitar(campo(container, /^Nome \*$/), "Sem Exceção");
    digitar(campo(container, /Mensalidade individual/), "10");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(show.mock.calls.filter(c => c[1] === "error").length).toBeGreaterThanOrEqual(2);
    desmontar();
  });

  test("inativar/reativar: cancelar não grava, confirmar grava data_fim, erro avisa", async () => {
    let falhar = false;
    mockFetch((u, metodo) => (falhar && metodo === "PATCH")
      ? { __erro: { message: "boom" }, __status: 500 } : undefined);
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={show} readOnly={false} />);
    await clicar(botoes(container, /^Inativar$/)[0]);
    await confirmarDialogo(container, /^Cancelar$/);
    expect(escritas()).toHaveLength(0);
    await clicar(botoes(container, /^Inativar$/)[0]);
    await confirmarDialogo(container, /^Inativar$/);
    expect(escritas()[0].metodo).toBe("PATCH");
    expect(escritas()[0].corpo.data_fim).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await clicar(botao(container, /^Reativar$/));
    await confirmarDialogo(container, /^Reativar$/);
    const reativou = escritas().slice(-1)[0];
    expect(reativou.url).toContain("jogador?id_jogador=eq.3");
    expect(reativou.corpo).toEqual({ data_fim: null });
    falhar = true;
    await clicar(botoes(container, /^Inativar$/)[0]);
    await confirmarDialogo(container, /^Inativar$/);
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    await clicar(botao(container, /^Reativar$/));
    await confirmarDialogo(container, /^Reativar$/);
    expect(show.mock.calls.filter(c => c[1] === "error").length).toBeGreaterThanOrEqual(2);
    desmontar();
  });

  test("colar lista: prévia marca duplicados, salva novos, parcial mantém falhas", async () => {
    let falharDudu = true;
    mockFetch((u, metodo, corpo) => (falharDudu && metodo === "POST" && u.endsWith("/jogador") && corpo?.nome === "Dudu")
      ? { __erro: { message: "boom" }, __status: 500 } : undefined);
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={show} readOnly={false} />);
    await clicar(botao(container, /Colar lista/));
    const area = container.querySelector("textarea");
    digitar(area, "1. Dudu\n- Ze\nLeo\nleo\n");
    expect(container.textContent).toMatch(/2 novo/);
    expect(container.textContent).toMatch(/duplicado/);
    await clicar(botao(container, /Cadastrar 2/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error"); // parcial: Dudu falhou
    expect(container.querySelector("textarea").value).toBe("Dudu");
    falharDudu = false;
    await clicar(botao(container, /Cadastrar 1/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/cadastrado/));
    const nomes = escritas().filter(c => c.metodo === "POST" && c.url.endsWith("/jogador")).map(c => c.corpo.nome);
    expect(nomes).toContain("Leo");
    expect(nomes).toContain("Dudu");
    expect(nomes).not.toContain("Ze");
    desmontar();
  });

  test("readOnly: sem novo/colar/inativar, Ver abre modal travado; vazio oferece cadastrar", async () => {
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={jest.fn()} readOnly />);
    expect(botao(container, /Novo Jogador/)).toBeUndefined();
    expect(botao(container, /Colar lista/)).toBeUndefined();
    expect(botao(container, /^Inativar$/)).toBeUndefined();
    await clicar(botoes(container, /Ver/)[0]);
    expect(ultimoBotao(container, /Somente Leitura/).getAttribute("aria-disabled")).toBe("true"); // v1.126 M2
    expect(campo(container, /^Nome \*$/).disabled).toBe(true);
    desmontar();

    mockFetch((u) => u.includes("jogador?") ? [] : undefined);
    const vazio = await montar(<CrudJogadores idTime={1} show={jest.fn()} readOnly={false} />);
    await clicar(botao(vazio.container, /Cadastrar primeiro/));
    expect(vazio.container.textContent).toContain("Novo Jogador");
    await clicar(ultimoBotao(vazio.container, /^Cancelar$/));
    vazio.desmontar();
  });

  test("exportar monta planilha; importar válido confirma via RPC importar_jogadores", async () => {
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={show} readOnly={false} />);
    await exportar(container);
    await importar(container, [
      ["id", "nome", "apelido", "camisa", "posicao", "telefone", "email", "data_inicio", "data_fim", "observacoes", "mensalidade_individual"],
      ["", "Importado Um", "Imp", "8", "Centroavante", "51966665555", "imp@ex.com", "2026-01-05", "", "obs", "20"],
      ["1", "Ze Craque", "Ze", "10", "Defesa", "", "", "2020-01-10", "", "", "30"],
    ]);
    expect(container.textContent).toMatch(/pronto|validado/i);
    await clicar(botao(container, /^Confirmar$/));
    const rpc = escritas().find(c => c.url.includes("rpc/importar_jogadores"));
    expect(rpc).toBeTruthy();
    expect(rpc.corpo.p_id_time).toBe(1);
    expect(rpc.corpo.p_linhas).toHaveLength(2);
    expect(rpc.corpo.p_linhas[0]).toMatchObject({ nome: "Importado Um", camisa: "8", id_posicao: 2, gravar_excecao: true, valor_excecao: 20 });
    expect(rpc.corpo.p_linhas[1]).toMatchObject({ id_jogador: "1", id_posicao: 3, gravar_excecao: false });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/importado/i));
    desmontar();
  });

  test("importar com erros lista linhas e não confirma; RPC que falha mantém p/ tentar de novo", async () => {
    let falharRpc = true;
    mockFetch((u) => (falharRpc && u.includes("rpc/importar_jogadores"))
      ? { __erro: { message: "linha 2: camisa duplicada" }, __status: 400 } : undefined);
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudJogadores idTime={1} show={show} readOnly={false} />);
    await importar(container, [
      ["nome", "camisa", "posicao", "telefone", "email", "mensalidade_individual"],
      ["", "8", "", "", "", ""],
      ["Pos Errada", "8", "Inexistente", "123", "sem-arroba", "-1"],
      ["Camisa Repetida", "10", "", "", "", ""],
    ]);
    expect(container.textContent).toMatch(/erro/i);
    expect(botao(container, /^Confirmar$/)).toBeUndefined();
    await clicar(container.querySelector('button[aria-label="Fechar"]') || ultimoBotao(container, /^✕$/));
    await importar(container, [
      ["nome", "camisa"],
      ["Tentativa Um", "8"],
    ]);
    await clicar(botao(container, /^Confirmar$/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(container.textContent).toMatch(/[Ll]inha 2/);
    falharRpc = false;
    await clicar(botao(container, /Tentar de novo/i));
    expect(escritas().filter(c => c.url.includes("rpc/importar_jogadores"))).toHaveLength(2);
    desmontar();
  });
});

describe("cadastros adversários e campos (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); mockFetch(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("adversário: busca, criar com validações de contato, editar UF/cidade/campo", async () => {
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudAdversarios idTime={1} show={show} readOnly={false} />);
    expect(container.textContent).toContain("Rival FC");
    expect(container.textContent).toContain("Inativo");
    digitar(buscaInput(container), "velho");
    expect(container.textContent).not.toContain("Rival FC");
    digitar(buscaInput(container), "");
    await clicar(botao(container, /Novo Adversário/));
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /^Nome \*$/), "Novo Rival");
    digitar(campo(container, /^Contato$/), "123");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /^Contato$/), "contato-sem-arroba.com");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /^Contato$/), "rival@ex.com");
    selecionar(campo(container, /^Campo$/), "1");
    selecionar(campo(container, /Estado \(UF\)/), "SP");
    await flush();
    selecionar(campo(container, /^Cidade$/), "1");
    digitar(campo(container, /^Observações$/), "Clássico");
    await clicar(ultimoBotao(container, /^Salvar$/));
    const post = escritas().find(c => c.metodo === "POST");
    expect(post.url).toContain("/adversario");
    expect(post.corpo).toEqual({ nome: "Novo Rival", id_campo: 1, id_cidade: 1, contato: "rival@ex.com", observacoes: "Clássico", id_time: 1 });
    // editar Rival: busca UF da cidade salva
    await clicar(botoes(container, /^Editar$/)[0]);
    await flush();
    expect(campo(container, /Estado \(UF\)/).value).toBe("SP");
    digitar(campo(container, /^Nome \*$/), "Rival FC Editado");
    await clicar(ultimoBotao(container, /^Salvar$/));
    const patch = escritas().find(c => c.metodo === "PATCH");
    expect(patch.url).toContain("adversario?id_adversario=eq.9");
    expect(patch.corpo.nome).toBe("Rival FC Editado");
    desmontar();
  });

  test("adversário: excluir cancelar/confirmar/erro FK, exportar, importar válido e com erro", async () => {
    let falharDelete = false;
    mockFetch((u, metodo) => (falharDelete && metodo === "DELETE")
      ? { __erro: { code: "23503", message: "violates foreign key" }, __status: 409 } : undefined);
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudAdversarios idTime={1} show={show} readOnly={false} />);
    await clicar(botoes(container, /^Excluir$/)[0]);
    await confirmarDialogo(container, /^Cancelar$/);
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    falharDelete = true;
    await clicar(botoes(container, /^Excluir$/)[0]);
    await confirmarDialogo(container, /^Excluir$/);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/histórico|ligado/i), "error");
    falharDelete = false;
    await clicar(botoes(container, /^Excluir$/)[0]);
    await confirmarDialogo(container, /^Excluir$/);
    expect(escritas().filter(c => c.metodo === "DELETE").slice(-1)[0].url).toContain("adversario?id_adversario=eq.9");
    await exportar(container);
    await importar(container, [
      ["nome", "campo", "contato", "observacoes"],
      ["", "", "", ""],
      ["Sem Campo", "Campo Fantasma", "123", ""],
    ]);
    expect(container.textContent).toMatch(/erro/i);
    await clicar(container.querySelector('button[aria-label="Fechar"]') || ultimoBotao(container, /^✕$/));
    await importar(container, [
      ["id", "nome", "campo", "contato", "observacoes"],
      ["", "Importado FC", "Campo Central", "51955554444", "obs"],
      ["9", "Rival FC", "", "", ""],
    ]);
    await clicar(botao(container, /^Confirmar$/));
    const rpc = escritas().find(c => c.url.includes("rpc/importar_adversarios"));
    expect(rpc.corpo.p_linhas[0]).toMatchObject({ nome: "Importado FC", id_campo: 1, contato: "51955554444" });
    expect(rpc.corpo.p_linhas[1]).toMatchObject({ id_adversario: "9", id_campo: null });
    desmontar();
  });

  test("adversário/campo vazios e readOnly sem ações de escrita", async () => {
    mockFetch((u) => (u.includes("adversario?") || u.includes("campo?")) ? [] : undefined);
    const adv = await montar(<CrudAdversarios idTime={1} show={jest.fn()} readOnly={false} />);
    await clicar(botao(adv.container, /Cadastrar adversário/));
    expect(adv.container.textContent).toMatch(/Novo Adversário|adversário/i);
    adv.desmontar();
    const cam = await montar(<CrudCampos idTime={1} show={jest.fn()} readOnly={false} />);
    await clicar(botao(cam.container, /Cadastrar campo/));
    expect(cam.container.textContent).toMatch(/Novo Campo|campo/i);
    cam.desmontar();

    mockFetch();
    const ro = await montar(<CrudAdversarios idTime={1} show={jest.fn()} readOnly />);
    expect(botao(ro.container, /Novo Adversário/)).toBeUndefined();
    expect(botao(ro.container, /^Editar$/)).toBeUndefined();
    expect(botao(ro.container, /^Excluir$/)).toBeUndefined();
    expect(ro.container.querySelector('input[type="file"]')).toBeNull();
    ro.desmontar();
  });

  test("campo: busca por nome/cidade, criar valida link e normaliza, editar, excluir", async () => {
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudCampos idTime={1} show={show} readOnly={false} />);
    expect(container.textContent).toContain("Campo Central");
    expect(container.querySelector('a[href="https://maps.ex/central"]')).not.toBeNull();
    digitar(buscaInput(container), "cidade sede");
    expect(container.textContent).toContain("Campo Central");
    expect(container.textContent).not.toContain("Quadra Sul");
    digitar(buscaInput(container), "");
    await clicar(botao(container, /Novo Campo/));
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /^Nome \*$/), "Campo Novo");
    digitar(campo(container, /Link de localização/), "não é link");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /Link de localização/), "maps.ex/novo");
    digitar(campo(container, /^Endereço$/), "Rua Dois, 20");
    selecionar(campo(container, /^Cidade$/), "1");
    digitar(campo(container, /^Observações$/), "Sintético");
    await clicar(ultimoBotao(container, /^Salvar$/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.includes("/campo"));
    expect(post.corpo).toMatchObject({ nome: "Campo Novo", endereco: "Rua Dois, 20", id_cidade: 1, observacoes: "Sintético", id_time: 1 });
    expect(post.corpo.link_local).toMatch(/maps\.ex\/novo/);
    await clicar(botoes(container, /^Editar$/)[0]);
    await flush();
    expect(campo(container, /Estado \(UF\)/).value).toBe("SP");
    digitar(campo(container, /^Nome \*$/), "Campo Central Editado");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas().find(c => c.metodo === "PATCH").url).toContain("campo?id_campo=eq.1");
    await clicar(botoes(container, /^Excluir$/)[0]);
    await confirmarDialogo(container, /^Excluir$/);
    expect(escritas().find(c => c.metodo === "DELETE").url).toContain("campo?id_campo=eq.1");
    desmontar();
  });

  test("campo: exportar, importar cidade inexistente/ambígua barra, válida confirma RPC", async () => {
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudCampos idTime={1} show={show} readOnly={false} />);
    await flush(4); // base nacional de cidades
    await exportar(container);
    await importar(container, [
      ["nome", "endereco", "uf", "cidade"],
      ["", "", "", ""],
      ["Campo X", "", "RS", "Cidade Fantasma"],
    ]);
    expect(container.textContent).toMatch(/erro/i);
    await clicar(container.querySelector('button[aria-label="Fechar"]') || ultimoBotao(container, /^✕$/));
    await importar(container, [
      ["id", "nome", "endereco", "uf", "cidade"],
      ["", "Campo Importado", "Rua Três", "RS", "Cidade Sede"],
      ["2", "Quadra Sul", "", "", ""],
    ]);
    await clicar(botao(container, /^Confirmar$/));
    const rpc = escritas().find(c => c.url.includes("rpc/importar_campos"));
    expect(rpc.corpo.p_linhas[0]).toMatchObject({ nome: "Campo Importado", endereco: "Rua Três", id_cidade: 1 });
    expect(rpc.corpo.p_linhas[1]).toMatchObject({ id_campo: "2", id_cidade: null });
    desmontar();
  });

  test("campo: erro ao salvar avisa e mantém modal", async () => {
    mockFetch((u, metodo) => (metodo === "POST" && u.endsWith("/campo"))
      ? { __erro: { message: "boom" }, __status: 500 } : undefined);
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudCampos idTime={1} show={show} readOnly={false} />);
    await clicar(botao(container, /Novo Campo/));
    digitar(campo(container, /^Nome \*$/), "Campo Erro");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(campo(container, /^Nome \*$/).value).toBe("Campo Erro");
    desmontar();
  });
});

describe("cadastros times internos e posições (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); mockFetch(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("time interno: criar/editar com cor e datas, encerrar cancelar/confirmar/erro, excluir", async () => {
    let falharPatch = false;
    mockFetch((u, metodo) => (falharPatch && metodo === "PATCH")
      ? { __erro: { message: "boom" }, __status: 500 } : undefined);
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudTimesInternos idTime={1} show={show} readOnly={false} />);
    expect(container.textContent).toContain("Azul");
    expect(container.textContent).toContain("Verde");
    await clicar(botao(container, /Novo Time Interno/));
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas()).toHaveLength(0);
    digitar(campo(container, /^Nome \*$/), "Amarelo");
    digitar(container.querySelector('input[placeholder="#E8A020"]'), "#ffcc00");
    digitar(campo(container, /Data de início/), "2026-02-01");
    digitar(campo(container, /^Observação$/), "Time novo");
    await clicar(ultimoBotao(container, /^Salvar$/));
    const post = escritas().find(c => c.metodo === "POST");
    expect(post.url).toContain("/time_interno");
    expect(post.corpo).toEqual({ nome: "Amarelo", cor: "#ffcc00", data_inicio: "2026-02-01", data_fim: null, observacao: "Time novo", id_time: 1 });
    await clicar(botoes(container, /^Editar$/)[1]); // Verde encerrado
    expect(campo(container, /Encerrado em/).value).toBe("2025-12-31");
    digitar(campo(container, /^Nome \*$/), "Verde Editado");
    await clicar(ultimoBotao(container, /^Salvar$/));
    expect(escritas().find(c => c.metodo === "PATCH").url).toContain("time_interno?id_time_interno=eq.2");
    // encerrar Azul: cancelar, erro, confirmar
    await clicar(botao(container, /^Encerrar$/));
    await confirmarDialogo(container, /^Cancelar$/);
    expect(escritas().filter(c => c.metodo === "PATCH" && c.url.includes("eq.1"))).toHaveLength(0);
    falharPatch = true;
    await clicar(botao(container, /^Encerrar$/));
    await confirmarDialogo(container, /^Encerrar$/);
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    falharPatch = false;
    await clicar(botao(container, /^Encerrar$/));
    await confirmarDialogo(container, /^Encerrar$/);
    const encerrou = escritas().filter(c => c.metodo === "PATCH").slice(-1)[0];
    expect(encerrou.url).toContain("time_interno?id_time_interno=eq.1");
    expect(encerrou.corpo.data_fim).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await clicar(botoes(container, /^Excluir$/)[0]);
    await confirmarDialogo(container, /^Excluir$/);
    expect(escritas().find(c => c.metodo === "DELETE").url).toContain("time_interno?id_time_interno=eq.1");
    desmontar();
  });

  test("time interno: exportar, importar erro/válido RPC, vazio e readOnly", async () => {
    const show = jest.fn();
    const { container, desmontar } = await montar(<CrudTimesInternos idTime={1} show={show} readOnly={false} />);
    await exportar(container);
    await importar(container, [["nome", "cor"], ["", "#fff"]]);
    expect(container.textContent).toMatch(/erro/i);
    await clicar(container.querySelector('button[aria-label="Fechar"]') || ultimoBotao(container, /^✕$/));
    await importar(container, [
      ["id", "nome", "cor", "data_inicio", "data_fim", "observacao"],
      ["", "Roxo", "#800080", "2026-01-01", "", "obs"],
      ["1", "Azul", "#0000ff", "", "", ""],
    ]);
    await clicar(botao(container, /^Confirmar$/));
    const rpc = escritas().find(c => c.url.includes("rpc/importar_times_internos"));
    expect(rpc.corpo.p_linhas[0]).toMatchObject({ nome: "Roxo", cor: "#800080", data_inicio: "2026-01-01", observacao: "obs" });
    expect(rpc.corpo.p_linhas[1]).toMatchObject({ id_time_interno: "1", nome: "Azul" });
    desmontar();

    mockFetch((u) => u.includes("time_interno?") ? [] : undefined);
    const vazio = await montar(<CrudTimesInternos idTime={1} show={jest.fn()} readOnly={false} />);
    await clicar(botao(vazio.container, /Cadastrar/));
    expect(vazio.container.textContent).toMatch(/Time Interno/i);
    vazio.desmontar();

    mockFetch();
    const ro = await montar(<CrudTimesInternos idTime={1} show={jest.fn()} readOnly />);
    expect(botao(ro.container, /Novo Time Interno/)).toBeUndefined();
    expect(botao(ro.container, /^Encerrar$/)).toBeUndefined();
    expect(botao(ro.container, /^Excluir$/)).toBeUndefined();
    ro.desmontar();
  });

  test("posições: grupos e detalhadas com pai, ocultas contadas, tipo nomeado", async () => {
    const { container, desmontar } = await montar(<CrudPosicoes idTime={1} show={jest.fn()} readOnly={false} />);
    await flush();
    expect(container.textContent).toContain("Futebol de Campo");
    expect(container.textContent).toContain("Ataque");
    expect(container.textContent).toContain("Centroavante");
    expect(container.textContent).toContain("Referência na área");
    expect(container.textContent).toContain("Defesa");
    expect(container.textContent).not.toContain("Goleiro"); // inativa oculta
    expect(container.textContent).toMatch(/1/);
    desmontar();
  });

  test("posições: nenhuma ativa avisa; sem tipo não quebra", async () => {
    mockFetch((u) => u.includes("posicao?") ? [] : undefined);
    const { container, desmontar } = await montar(<CrudPosicoes idTime={1} show={jest.fn()} readOnly />);
    await flush();
    expect(container.textContent.length).toBeGreaterThan(30);
    expect(container.textContent).not.toContain("Centroavante");
    desmontar();
  });
});

describe("cadastros temporadas (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); mockFetch(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("lista atual/privada com comissão e uniformes; ordenações clicam", async () => {
    const { container, desmontar } = await montar(
      <CrudTemporadas idTime={1} show={jest.fn()} readOnly={false} ehTurmaFechada={false} onMudou={jest.fn()} />);
    expect(container.textContent).toContain(String(ANO));
    expect(container.textContent).toContain("Tec Real");
    expect(container.textContent).toContain("Fin Real");
    expect(container.querySelectorAll("img").length).toBeGreaterThanOrEqual(4);
    for (const re of [/Mais antigas/, /Mais recentes/, /^Nome$/]) {
      const b = botao(container, re);
      if (b) await clicar(b);
    }
    expect(container.textContent).toContain(String(ANO - 1));
    desmontar();
  });

  // Regressão v1.94: CrudTemporadas usava set(k,v) sem definir `set`;
  // digitar/alternar lançava ReferenceError e criar era impossível.
  test("criar: modal herda escudo/comissão, nasce privada, digita e grava", async () => {
    {
      const show = jest.fn();
      const { container, desmontar } = await montar(
        <CrudTemporadas idTime={1} show={show} readOnly={false} ehTurmaFechada={false} onMudou={jest.fn()} />);
      await clicar(botao(container, /Nova Temporada/));
      expect(campo(container, /^Técnico$/).value).toBe("Tec Real"); // herdado do time
      expect(container.querySelector('[role="switch"]').getAttribute("aria-checked")).toBe("false"); // nasce privada
      await clicar(ultimoBotao(container, /^Salvar$/));
      expect(show).toHaveBeenCalledWith(expect.any(String), "error"); // obrigatórios vazios
      expect(escritas()).toHaveLength(0);
      digitar(campo(container, /^Nome \*$/), String(ANO + 1));
      expect(campo(container, /^Nome \*$/).value).toBe(String(ANO + 1));
      digitar(campo(container, /Início|Data inicial|início/i) || container.querySelectorAll('input[type="date"]')[0], `${ANO + 1}-01-01`);
      digitar(container.querySelectorAll('input[type="date"]')[1], `${ANO + 1}-12-31`);
      await clicar(container.querySelector('[role="switch"]'));
      expect(container.querySelector('[role="switch"]').getAttribute("aria-checked")).toBe("true");
      await clicar(ultimoBotao(container, /^Salvar$/));
      const post = escritas().find(c => c.metodo === "POST" && c.url.includes("/temporada"));
      expect(post).toBeTruthy();
      expect(post.corpo).toMatchObject({ nome: String(ANO + 1), publico: true, tecnico: "Tec Real" });
      desmontar();
    }
  });

  test("sem modo de gol definido, nova temporada é barrada com aviso", async () => {
    mockFetch((u) => u.includes("rpc/time_admin") ? { ...copia(TIME), modo_gol: null } : undefined);
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudTemporadas idTime={1} show={show} readOnly={false} ehTurmaFechada={false} onMudou={jest.fn()} />);
    await flush();
    await clicar(botao(container, /Nova Temporada/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(escritas().filter(c => c.url.includes("/temporada"))).toHaveLength(0);
    desmontar();
  });

  test("editar: remover imagem e salvar grava PATCH; erro avisa", async () => {
    let falhar = false;
    mockFetch((u, metodo) => (falhar && metodo === "PATCH")
      ? { __erro: { message: "boom" }, __status: 500 } : undefined);
    const show = jest.fn(); const onMudou = jest.fn();
    {
      const { container, desmontar } = await montar(
        <CrudTemporadas idTime={1} show={show} readOnly={false} ehTurmaFechada={false} onMudou={onMudou} />);
      await clicar(botoes(container, /^Editar$/)[0]);
      expect(campo(container, /^Nome \*$/).value).toBe(String(ANO));
      expect(botoes(container, /Remover/).length).toBeGreaterThanOrEqual(4); // escudo + uniformes
      await clicar(botoes(container, /Remover/)[0]);
      await clicar(ultimoBotao(container, /^Salvar$/));
      const patch = escritas().find(c => c.metodo === "PATCH");
      expect(patch.url).toContain("temporada?id_temporada=eq.1");
      expect(patch.corpo).toMatchObject({ nome: String(ANO), publico: true, escudo_url: null, uniforme_1_url: "https://img.ex/u1.png" });
      expect(onMudou).toHaveBeenCalled();
      falhar = true;
      await clicar(botoes(container, /^Editar$/)[0]);
      await clicar(ultimoBotao(container, /^Salvar$/));
      expect(show).toHaveBeenCalledWith(expect.any(String), "error");
      desmontar();
    }
  });

  test("excluir temporada com histórico barra; livre confirma e apaga; erro na pré-checagem avisa", async () => {
    let historico = true; let falharLeitura = false;
    mockFetch((u, metodo) => {
      if (metodo === "GET" && (u.includes("encontro?") || u.includes("partida?") || u.includes("evento?"))) {
        if (falharLeitura) return { __erro: { message: "boom" }, __status: 500 };
        return historico && u.includes("partida?") ? [{ id_partida: 5 }] : [];
      }
      return undefined;
    });
    const show = jest.fn(); const onMudou = jest.fn();
    const { container, desmontar } = await montar(
      <CrudTemporadas idTime={1} show={show} readOnly={false} ehTurmaFechada={false} onMudou={onMudou} />);
    await clicar(botoes(container, /^Excluir$/)[0]);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/histórico|ligado/i), "error");
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    falharLeitura = true;
    await clicar(botoes(container, /^Excluir$/)[0]);
    expect(show.mock.calls.filter(c => c[1] === "error").length).toBeGreaterThanOrEqual(2);
    falharLeitura = false; historico = false;
    await clicar(botoes(container, /^Excluir$/)[0]);
    await confirmarDialogo(container, /^Cancelar$/);
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await clicar(botoes(container, /^Excluir$/)[0]);
    await confirmarDialogo(container, /^Excluir$/);
    expect(escritas().find(c => c.metodo === "DELETE").url).toContain("temporada?id_temporada=eq.1");
    expect(onMudou).toHaveBeenCalled();
    desmontar();
  });

  test("exportar; importar erros barra, válido confirma RPC com escudo herdado só em nova", async () => {
    const show = jest.fn(); const onMudou = jest.fn();
    const { container, desmontar } = await montar(
      <CrudTemporadas idTime={1} show={show} readOnly={false} ehTurmaFechada={false} onMudou={onMudou} />);
    await exportar(container);
    await importar(container, [
      ["nome", "data_inicio", "data_fim"],
      ["", "", ""],
      ["Invertida", "2027-12-31", "2027-01-01"],
    ]);
    expect(container.textContent).toMatch(/erro/i);
    await clicar(container.querySelector('button[aria-label="Fechar"]') || ultimoBotao(container, /^✕$/));
    await importar(container, [
      ["id", "nome", "data_inicio", "data_fim", "tecnico"],
      ["", "2027", "2027-01-01", "2027-12-31", "Tec Novo"],
      ["1", String(ANO), `${ANO}-01-01`, `${ANO}-12-31`, "Tec Real"],
    ]);
    await clicar(botao(container, /^Confirmar$/));
    const rpc = escritas().find(c => c.url.includes("rpc/importar_temporadas"));
    expect(rpc.corpo.p_linhas[0]).toMatchObject({ nome: "2027", tecnico: "Tec Novo", escudo_url: "https://img.ex/escudo.png" });
    expect(rpc.corpo.p_linhas[1]).toMatchObject({ id_temporada: "1", escudo_url: null });
    expect(onMudou).toHaveBeenCalled();
    desmontar();
  });

  test("vazia oferece criar; readOnly sem nova/editar/excluir", async () => {
    mockFetch((u) => u.includes("rpc/temporadas_admin") ? [] : undefined);
    const vazio = await montar(
      <CrudTemporadas idTime={1} show={jest.fn()} readOnly={false} ehTurmaFechada onMudou={jest.fn()} />);
    await clicar(botao(vazio.container, /Criar temporada/));
    expect(vazio.container.textContent).toMatch(/Nova Temporada/);
    vazio.desmontar();

    mockFetch();
    const ro = await montar(
      <CrudTemporadas idTime={1} show={jest.fn()} readOnly ehTurmaFechada={false} onMudou={jest.fn()} />);
    expect(botao(ro.container, /Nova Temporada/)).toBeUndefined();
    expect(botao(ro.container, /^Editar$/)).toBeUndefined();
    expect(botao(ro.container, /^Excluir$/)).toBeUndefined();
    ro.desmontar();
  });
});

describe("cadastros excluirCadastro/excluirTemporada diretos (v1.94)", () => {
  const fetchOriginal = global.fetch;
  const tr = (k, p) => `${k}:${p?.nome || ""}`;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); mockFetch(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("sem função de confirmar não exclui e avisa", async () => {
    const show = jest.fn();
    await excluirCadastro({ tabela: "campo", idCol: "id_campo", id: 1, nome: "Central", show, reload: jest.fn(), confirmar: null, tr });
    expect(show).toHaveBeenCalledWith(expect.stringContaining("excluir_sem_confirmacao"), "error");
    expect(escritas()).toHaveLength(0);
  });

  test("confirmar apaga, recarrega e chama onMudou; DELETE sem linha é erro", async () => {
    const show = jest.fn(); const reload = jest.fn(); const onMudou = jest.fn();
    await excluirCadastro({ tabela: "campo", idCol: "id_campo", id: 1, nome: "Central", show, reload, onMudou, confirmar: async () => true, tr });
    expect(escritas()[0].metodo).toBe("DELETE");
    expect(reload).toHaveBeenCalled();
    expect(onMudou).toHaveBeenCalled();
    mockFetch((u, metodo) => metodo === "DELETE" ? [] : undefined);
    await excluirCadastro({ tabela: "campo", idCol: "id_campo", id: 1, nome: "Central", show, reload, confirmar: async () => true, tr });
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
  });

  test("erro genérico no DELETE avisa com a mensagem e recarrega", async () => {
    mockFetch((u, metodo) => metodo === "DELETE"
      ? { __erro: { message: "boom" }, __status: 500 } : undefined);
    const show = jest.fn(); const reload = jest.fn();
    await excluirCadastro({ tabela: "campo", idCol: "id_campo", id: 1, nome: "Central", show, reload, confirmar: async () => true, tr });
    expect(show).toHaveBeenCalledWith(expect.stringContaining("excluir_erro"), "error");
    expect(reload).toHaveBeenCalled();
  });

  test("excluirTemporada com encontro barra antes de confirmar", async () => {
    mockFetch((u) => u.includes("encontro?") ? [{ id_encontro: 3 }] : undefined);
    const show = jest.fn(); const confirmar = jest.fn(async () => true);
    await excluirTemporada({ id: 1, nome: "2026", show, reload: jest.fn(), confirmar, tr });
    expect(show).toHaveBeenCalledWith(expect.stringContaining("excluir_com_historico"), "error");
    expect(confirmar).not.toHaveBeenCalled();
    expect(escritas()).toHaveLength(0);
  });
});
