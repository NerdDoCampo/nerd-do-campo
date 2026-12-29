/**
 * Cobertura de interação v1.94: eventos.jsx (GestaoVendedores,
 * RelatorioVendas e CrudEventos) — padrão interacao-v193/smoke-v191:
 * fetch mockado, cada teste clica/digita e confere a ESCRITA que sai
 * (método, rota e corpo), o retorno na tela/show e os caminhos de
 * erro, readOnly, encerrado e filtros. PATCH/DELETE devolvem linha
 * (exigirLinhas) e RPC devolve {ok:true} (rpcTransacional).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IdiomaProvider } from "../i18n";
import { GestaoVendedores, RelatorioVendas, CrudEventos } from "./eventos";
import { assentar, esperarAte } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
if (!global.crypto || !global.crypto.getRandomValues) {
  Object.defineProperty(global, "crypto", { value: require("crypto").webcrypto });
}

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
// handler(url, metodo, corpo) -> corpo | {__erro,status} | {__pendente:Promise} | undefined=padrão
function mockFetch(handler) {
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    const metodo = (opts.method || "GET").toUpperCase();
    const corpo = opts.body ? JSON.parse(opts.body) : null;
    let r = handler ? handler(u, metodo, corpo) : undefined;
    if (r && r.__pendente) r = await r.__pendente;
    if (r && r.__erro) return respostaJson({ message: r.__erro }, false, r.status || 500);
    if (r !== undefined) return respostaJson(r);
    if (u.includes("/rpc/")) return respostaJson({ ok: true });
    if (metodo !== "GET") return respostaJson([{ id: 1 }]);
    return respostaJson([]);
  });
}
const chamadas = () => global.fetch.mock.calls
  .map(([url, opts = {}]) => ({ url: String(url), metodo: (opts.method || "GET").toUpperCase(), corpo: opts.body ? JSON.parse(opts.body) : null }));
const escritas = (trecho) => chamadas().filter(c => c.metodo !== "GET" && (!trecho || c.url.includes(trecho)));
const leituras = (trecho) => chamadas().filter(c => c.metodo === "GET" && c.url.includes(trecho));

async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
function digitar(input, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
function selecionar(select, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
  act(() => { setter.call(select, valor); select.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function sairDoCampo(input) {
  act(() => { input.focus(); });
  await act(async () => { input.blur(); });
  await act(async () => {});
}
async function clicar(el) {
  expect(el).toBeTruthy();
  await act(async () => { el.click(); });
  // Btn ocupado só libera no fim da Promise da ação (ex.: após cancelar
  // a confirmação): assenta por condição antes do próximo clique (v1.97 C2).
  await assentar(document.body);
}
const botoes = (container, re) => [...container.querySelectorAll("button")].filter(b => re.test(b.textContent));
const botao = (container, re) => botoes(container, re)[0];
// diálogo de confirmação é o ÚLTIMO botão com o rótulo (o da tela vem antes)
const confirmar = async (container, re) => clicar(botoes(container, re).slice(-1)[0]);
function campoPorLabel(container, re) {
  const label = [...container.querySelectorAll("label")].find(l => re.test(l.textContent));
  expect(label).toBeTruthy();
  return container.querySelector(`[id="${label.htmlFor}"]`);
}
async function abrirMenu(container, reItem) {
  await clicar(container.querySelector('[aria-label="Mais ações"]'));
  const item = [...container.querySelectorAll('[role="menuitem"]')].find(b => reItem.test(b.textContent));
  expect(item).toBeTruthy();
  await clicar(item);
}

// ── massa ────────────────────────────────────────────────────────
const TEMPORADA = { id_temporada: 1, id_time: 1, nome: "2026", data_inicio: "2020-01-01", data_fim: "2099-12-31", atual: true };
const EV = (over = {}) => ({
  id_evento: 10, id_time: 1, id_temporada: 1, nome: "Rifa da Camisa",
  data_evento: "2099-06-15", meta: 1000, modo: "detalhado", resultado_direto: null,
  status: "aberto", resultado_final: null, meta_atingida: null, observacoes: null,
  link_local: null, eh_financeiro: true, controla_venda: true,
  valor_unitario: 10, meta_padrao: 5, reaberto_em: null, reaberto_por: null,
  temporada: { nome: "2026" }, ...over,
});
const VEND = (over = {}) => ({
  id_evento_vendedor: 1, id_evento: 10, id_time: 1, id_jogador: 1, nome_convidado: null,
  meta_unidades: 10, vendidos: 8, complemento: 20, status: "aberto", ...over,
});
const JOGADORES = [
  { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10 },
  { id_jogador: 2, nome: "Beto Silva", apelido: null, camisa: 7 },
  { id_jogador: 3, nome: "Caio Reis", apelido: "Caio", camisa: 3 },
  { id_jogador: 4, nome: "Duda Lima", apelido: null, camisa: null },
];
const VENDEDORES = [
  VEND(), // Ze: 8x10+20=100, meta 100 -> bateu
  VEND({ id_evento_vendedor: 2, id_jogador: null, nome_convidado: "Maria Convidada", vendidos: 2, complemento: 0 }), // 20, faltam 80
  VEND({ id_evento_vendedor: 3, id_jogador: 2, meta_unidades: 0, vendidos: 5, complemento: 5, status: "acertado" }), // 55 sem meta
];
const TIPOS = [
  { id_tipo_movimento: 5, id_time: 1, descricao: "Doação", natureza: "receita", status: "Ativo", codigo: null },
  { id_tipo_movimento: 6, id_time: 1, descricao: "Compra de gelo", natureza: "despesa", status: "Ativo", codigo: null },
];
const MOVS = [
  { id_movimento: 21, id_time: 1, id_evento: 10, natureza: "receita", valor: 300, origem: "evento", observacao: "Pix do patrocinador", tipo_movimento: { descricao: "Doação" } },
  { id_movimento: 22, id_time: 1, id_evento: 10, natureza: "despesa", valor: 50, origem: "evento", observacao: null, tipo_movimento: { descricao: "Compra de gelo" } },
  { id_movimento: 23, id_time: 1, id_evento: 10, natureza: "receita", valor: 100, origem: "venda_evento", observacao: "Venda Ze", id_evento_vendedor: 1, tipo_movimento: { descricao: "Venda de cartões" } },
];

// Roteador padrão das três telas; `extra` intercepta antes (erro/pendente).
function roteador({ eventos = [EV()], movs = MOVS, tipos = TIPOS, links = [], confs = [],
  vendedores = VENDEDORES, jogadores = JOGADORES, abertos = [], acertados = [], extra } = {}) {
  return (u, metodo, corpo) => {
    if (extra) { const r = extra(u, metodo, corpo); if (r !== undefined) return r; }
    if (u.includes("rpc/temporadas_admin")) return [TEMPORADA];
    if (u.includes("rpc/links_confirmacao_eventos")) return links;
    if (u.includes("rpc/encerrar_evento")) return { ok: true, acertados: abertos.length };
    if (u.includes("/rpc/")) return { ok: true };
    if (u.includes("/evento_vendedor")) {
      if (metodo !== "GET") return undefined;
      if (u.includes("status=eq.aberto")) return abertos;
      if (u.includes("status=eq.acertado")) return acertados;
      return vendedores;
    }
    if (u.includes("confirmacao_presenca")) return confs;
    if (u.includes("tipo_movimento?")) return tipos;
    if (u.includes("movimento_caixa")) return metodo === "GET" ? movs : undefined;
    if (u.includes("jogador?id_jogador=eq.")) {
      const id = Number(u.match(/jogador\?id_jogador=eq\.(\d+)/)[1]);
      const j = jogadores.find(x => x.id_jogador === id);
      return j ? [{ nome: j.nome, apelido: j.apelido }] : [];
    }
    if (u.includes("jogador?")) return jogadores;
    if (u.includes("link_confirmacao")) return [];
    if (u.includes("evento?")) return eventos;
    if (u.includes("/time?")) return [{ id_time: 1, nome: "Time Real FC", cidade: { nome: "Cidade Sede", estado: "SP" } }];
    return undefined;
  };
}

describe("GestaoVendedores: totais, adicionar e adicionar todos (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("totais/nomes/meta e validações + POST atleta, convidado e todos", async () => {
    mockFetch(roteador());
    const show = jest.fn(); const onClose = jest.fn();
    const { container, desmontar } = await montar(
      <GestaoVendedores evento={EV()} idTime={1} show={show} readOnly={false} onClose={onClose} />);
    const txt = container.textContent;
    expect(txt).toContain("Vendedores — Rifa da Camisa");
    expect(txt).toContain("Ze"); expect(txt).toContain("Maria Convidada");
    expect(txt).toContain("Beto Silva"); // sem apelido usa o nome
    expect(txt).toContain("convidado"); expect(txt).toContain("acertado");
    expect(txt).toContain("meta ok"); expect(txt).toMatch(/faltam/); expect(txt).toContain("sem meta");
    // totais: 8+2+5=15 un., 100+20+55=175, 1 bateu, 2 em aberto
    expect(txt).toContain("15"); expect(txt).toMatch(/175/);
    expect(txt).toContain("Meta padrão:"); expect(txt).toContain("5 un.");

    // atleta sem escolher: erro, sem escrita
    await clicar(botao(container, /Adicionar vendedor/));
    expect(show).toHaveBeenCalledWith("Escolha um atleta.", "error");
    expect(escritas("evento_vendedor")).toHaveLength(0);
    // seletor só oferece quem não está na lista (Caio/Duda, sem Ze/Beto)
    const select = container.querySelector("select");
    expect([...select.options].map(o => o.textContent).join(" ")).toContain("Caio (#3)");
    expect([...select.options].map(o => o.textContent).join(" ")).not.toContain("Ze");
    selecionar(select, "3");
    const leiturasAntes = leituras("evento_vendedor").length;
    await clicar(botao(container, /Adicionar vendedor/));
    const postAtleta = escritas("evento_vendedor").find(c => c.metodo === "POST");
    expect(postAtleta.corpo).toEqual({
      id_evento: 10, id_time: 1, id_jogador: 3, nome_convidado: null,
      meta_unidades: 5, vendidos: 0, complemento: 0, status: "aberto",
    });
    expect(leituras("evento_vendedor").length).toBeGreaterThan(leiturasAntes); // reload

    // convidado: vazio e duplicado (caixa diferente) barram; novo grava
    await clicar(botao(container, /^Convidado$/));
    await clicar(botao(container, /Adicionar vendedor/));
    expect(show).toHaveBeenCalledWith("Informe o nome do convidado.", "error");
    const inputNome = container.querySelector('input[aria-label="Nome do convidado"]');
    digitar(inputNome, "maria convidada");
    await clicar(botao(container, /Adicionar vendedor/));
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Já existe um convidado"), "error");
    digitar(inputNome, "  Tio Jorge  ");
    await clicar(botao(container, /Adicionar vendedor/));
    const posts = escritas("evento_vendedor").filter(c => c.metodo === "POST");
    expect(posts[1].corpo).toMatchObject({ id_jogador: null, nome_convidado: "Tio Jorge", meta_unidades: 5 });
    expect(inputNome.value).toBe(""); // limpa após salvar

    // voltar pra atleta e adicionar todos: cancelar não grava, confirmar grava lote
    await clicar(botao(container, /^Atleta$/));
    await clicar(botao(container, /Adicionar todos os atletas/));
    expect(container.textContent).toContain("Adicionar 2 atletas ativos");
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas("evento_vendedor").filter(c => Array.isArray(c.corpo))).toHaveLength(0);
    await clicar(botao(container, /Adicionar todos os atletas/));
    await confirmar(container, /^Adicionar todos$/);
    const lote = escritas("evento_vendedor").find(c => Array.isArray(c.corpo));
    expect(lote.corpo.map(v => v.id_jogador)).toEqual([3, 4]); // só os faltantes
    expect(lote.corpo[0]).toMatchObject({ meta_unidades: 5, status: "aberto", nome_convidado: null });
    expect(show).toHaveBeenCalledWith("2 atletas adicionados.");

    await clicar(botao(container, /^Fechar$/));
    expect(onClose).toHaveBeenCalled();
    desmontar();
  });

  test("todos já na lista avisa sem confirmar nem gravar; lista vazia e órfãos", async () => {
    mockFetch(roteador({ vendedores: [VEND(), VEND({ id_evento_vendedor: 2, id_jogador: 2 }),
      VEND({ id_evento_vendedor: 3, id_jogador: 3 }), VEND({ id_evento_vendedor: 4, id_jogador: 4 })] }));
    const show = jest.fn();
    const a = await montar(<GestaoVendedores evento={EV()} idTime={1} show={show} readOnly={false} onClose={jest.fn()} />);
    await clicar(botao(a.container, /Adicionar todos os atletas/));
    expect(show).toHaveBeenCalledWith("Todos os atletas ativos já estão na lista.");
    expect(escritas()).toHaveLength(0);
    a.desmontar();

    // vazio, sem meta padrão e sem valor unitário
    mockFetch(roteador({ vendedores: [], jogadores: [] }));
    const b = await montar(<GestaoVendedores evento={EV({ valor_unitario: 0, meta_padrao: 0 })}
      idTime={1} show={jest.fn()} readOnly={false} onClose={jest.fn()} />);
    expect(b.container.textContent).toContain("Nenhum vendedor ainda");
    expect(b.container.textContent).not.toContain("Meta padrão:");
    b.desmontar();

    // atleta fora da lista de ativos e linha órfã sem jogador nem convidado
    mockFetch(roteador({ vendedores: [
      VEND({ id_evento_vendedor: 8, id_jogador: 99, vendidos: 0, complemento: 0, meta_unidades: 0 }),
      VEND({ id_evento_vendedor: 9, id_jogador: null, nome_convidado: null, vendidos: 0, complemento: 0, meta_unidades: 0 }),
    ] }));
    const c = await montar(<GestaoVendedores evento={EV()} idTime={1} show={jest.fn()} readOnly={false} onClose={jest.fn()} />);
    expect(c.container.textContent).toContain("(vendedor removido)");
    expect(c.container.textContent).toContain("Atleta");
    c.desmontar();
  });
});

describe("GestaoVendedores: campos, acertar, reabrir, remover (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("blur grava vendidos/meta/complemento; mesmo valor não grava", async () => {
    mockFetch(roteador());
    const { container, desmontar } = await montar(
      <GestaoVendedores evento={EV()} idTime={1} show={jest.fn()} readOnly={false} onClose={jest.fn()} />);
    const numeros = () => [...container.querySelectorAll('input[aria-label*=" — "]')]; // v1.127 complemento e texto decimal
    // Ze: vendidos 8 -> 9
    digitar(numeros()[0], "9"); await sairDoCampo(numeros()[0]);
    // Maria: meta 10 -> 4
    digitar(numeros()[4], "4"); await sairDoCampo(numeros()[4]);
    // Maria: complemento 0 -> 12.5
    digitar(numeros()[5], "12.5"); await sairDoCampo(numeros()[5]);
    const patches = escritas("evento_vendedor").filter(c => c.metodo === "PATCH");
    expect(patches).toHaveLength(3);
    expect(patches[0].url).toContain("id_evento_vendedor=eq.1");
    expect(patches[0].corpo.vendidos).toBe(9);
    expect(patches[0].corpo.atualizado_em).toBeTruthy();
    expect(patches[1].url).toContain("id_evento_vendedor=eq.2");
    expect(patches[1].corpo.meta_unidades).toBe(4);
    expect(patches[2].corpo.complemento).toBe(12.5);
    // sair sem mudar (Maria vendidos=2, igual ao banco) não grava de novo
    await sairDoCampo(numeros()[3]);
    expect(escritas("evento_vendedor").filter(c => c.metodo === "PATCH")).toHaveLength(3);
    // acertado (Beto) tem os campos travados
    expect(numeros()[6].readOnly).toBe(true); // v1.129
    expect(numeros()[7].readOnly).toBe(true); // v1.129
    expect(numeros()[8].readOnly).toBe(true); // v1.129
    desmontar();
  });

  test("acertar cancela e confirma (obs com complemento e com faltante); reabrir e remover", async () => {
    mockFetch(roteador());
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <GestaoVendedores evento={EV()} idTime={1} show={show} readOnly={false} onClose={jest.fn()} />);
    // cancelar o acerto do Ze: nenhuma RPC
    await clicar(botoes(container, /^Acertar$/)[0]);
    expect(container.textContent).toContain("Acertar Ze?");
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas("rpc/acertar_vendedor_evento")).toHaveLength(0);
    // confirmar: obs leva cartões + complemento, sem faltante
    await clicar(botoes(container, /^Acertar$/)[0]);
    await confirmar(container, /^Confirmar$/);
    let rpc = escritas("rpc/acertar_vendedor_evento")[0];
    expect(rpc.corpo.p_id_evento_vendedor).toBe(1);
    expect(rpc.corpo.p_observacao).toContain("Rifa da Camisa");
    expect(rpc.corpo.p_observacao).toContain("8 cartões");
    expect(rpc.corpo.p_observacao).toContain("complemento");
    expect(rpc.corpo.p_observacao).not.toContain("faltaram");
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Ze: acertado"));
    // Maria abaixo da meta: diálogo avisa e obs registra o faltante
    await clicar(botoes(container, /^Acertar$/)[1]);
    expect(container.textContent).toMatch(/faltaram/);
    await confirmar(container, /^Confirmar$/);
    rpc = escritas("rpc/acertar_vendedor_evento")[1];
    expect(rpc.corpo.p_id_evento_vendedor).toBe(2);
    expect(rpc.corpo.p_observacao).toContain("Maria Convidada");
    expect(rpc.corpo.p_observacao).toContain("faltaram");
    // reabrir o acertado (Beto)
    await clicar(botao(container, /Reabrir/));
    expect(container.textContent).toContain("Reabrir Beto Silva?");
    await confirmar(container, /^Reabrir$/);
    expect(escritas("rpc/reabrir_vendedor_evento")[0].corpo).toEqual({ p_id_evento_vendedor: 3 });
    expect(show).toHaveBeenCalledWith("Beto Silva: reaberto");
    // remover aberto exige confirmação (cancelar antes)
    await clicar(botoes(container, /^Remover$/)[0]);
    expect(container.textContent).toContain("Remover Ze deste evento?");
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas("rpc/remover_vendedor_evento")).toHaveLength(0);
    await clicar(botoes(container, /^Remover$/)[0]);
    await clicar(botoes(container, /^Remover$/)[0]); // diálogo vem antes da lista no DOM
    expect(escritas("rpc/remover_vendedor_evento")[0].corpo).toEqual({ p_id_evento_vendedor: 1 });
    desmontar();
  });

  test("erros de escrita viram show de erro em cada ação", async () => {
    mockFetch(roteador({ extra: (u, metodo) =>
      metodo !== "GET" ? { __erro: "boom", status: 500 } : undefined }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <GestaoVendedores evento={EV()} idTime={1} show={show} readOnly={false} onClose={jest.fn()} />);
    // adicionar atleta
    selecionar(container.querySelector("select"), "3");
    await clicar(botao(container, /Adicionar vendedor/));
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Erro ao adicionar:"), "error");
    // adicionar todos
    await clicar(botao(container, /Adicionar todos os atletas/));
    await confirmar(container, /^Adicionar todos$/);
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Erro ao adicionar em massa:"), "error");
    // campo no blur
    const numeros = [...container.querySelectorAll('input[type="number"]')];
    digitar(numeros[0], "9"); await sairDoCampo(numeros[0]);
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Erro ao atualizar:"), "error");
    // acertar / reabrir / remover
    await clicar(botoes(container, /^Acertar$/)[0]);
    await confirmar(container, /^Confirmar$/);
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Não foi possível lançar no caixa"), "error");
    await clicar(botao(container, /Reabrir/));
    await confirmar(container, /^Reabrir$/);
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Não foi possível reabrir"), "error");
    await clicar(botoes(container, /^Remover$/)[0]);
    await clicar(botoes(container, /^Remover$/)[0]); // diálogo vem antes da lista no DOM
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Erro ao remover:"), "error");
    desmontar();
  });

  test("readOnly e evento encerrado: sem formulário, sem ações, campos travados", async () => {
    mockFetch(roteador());
    const a = await montar(<GestaoVendedores evento={EV()} idTime={1} show={jest.fn()} readOnly onClose={jest.fn()} />);
    expect(botao(a.container, /Adicionar vendedor/)).toBeUndefined();
    expect(botoes(a.container, /^Acertar$|^Remover$/)).toHaveLength(0);
    expect([...a.container.querySelectorAll('input[type="number"]')].every(i => i.readOnly)).toBe(true);
    expect(a.container.textContent).toContain("Maria Convidada"); // leitura continua
    a.desmontar();
    const b = await montar(<GestaoVendedores evento={EV({ status: "encerrado" })} idTime={1}
      show={jest.fn()} readOnly={false} onClose={jest.fn()} />);
    expect(botao(b.container, /Adicionar vendedor/)).toBeUndefined();
    expect(botoes(b.container, /^Acertar$|^Remover$|Reabrir/)).toHaveLength(0);
    expect([...b.container.querySelectorAll('input[type="number"]')].every(i => i.readOnly)).toBe(true);
    b.desmontar();
  });
});

describe("RelatorioVendas: ordenação, CSV, PDF e vazio (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  const linhasRel = () => [...document.querySelectorAll("tbody tr")]
    .map(tr => tr.querySelector("td").textContent.replace(/convidado|✅ acertado/g, "").trim());

  test("totais, ordena por vendidos/arrecadado/status/nome, exporta CSV e imprime", async () => {
    mockFetch(roteador());
    const onClose = jest.fn();
    const { container, desmontar } = await montar(
      <RelatorioVendas evento={EV()} idTime={1} onClose={onClose} />);
    expect(container.textContent).toContain("Relatório de vendas");
    expect(container.textContent).toContain("Rifa da Camisa");
    expect(container.textContent).toContain("/unidade");
    expect(container.textContent).toContain("Bateram meta");
    expect(container.textContent).toContain("1/2"); // Ze bateu; Maria não; Beto sem meta
    // ordem padrão: nome (Beto, Maria, Ze)
    const nomes = () => [...container.querySelectorAll("tbody tr")]
      .map(tr => tr.querySelector("td").textContent);
    expect(nomes()[0]).toContain("Beto Silva");
    expect(nomes()[1]).toContain("Maria Convidada");
    expect(nomes()[2]).toContain("Ze");
    const th = (re) => [...container.querySelectorAll("th button")].find(t => re.test(t.textContent)); // v1.96: botao dentro do th
    await clicar(th(/^Vendidos/)); // 8, 5, 2
    expect(th(/^Vendidos/).closest("th").getAttribute("aria-sort")).toBe("descending");
    expect(nomes()[0]).toContain("Ze"); expect(nomes()[2]).toContain("Maria");
    await clicar(th(/^Entregue/)); // 100, 55, 20
    expect(nomes()[0]).toContain("Ze"); expect(nomes()[1]).toContain("Beto");
    await clicar(th(/^Status/)); // aberto antes de acertado
    expect(nomes()[2]).toContain("Beto");
    await clicar(th(/^Vendedor/));
    expect(nomes()[0]).toContain("Beto");
    // células: complemento/meta/falta com travessão onde não há
    expect(container.textContent).toContain("—");
    expect(container.textContent).toContain("✅ acertado");
    expect(container.textContent).toContain("aberto");

    // CSV: captura blob e nome do arquivo
    let blobCapturado = null; let download = null;
    const urlOriginal = window.URL.createObjectURL;
    const revokeOriginal = window.URL.revokeObjectURL;
    window.URL.createObjectURL = jest.fn(b => { blobCapturado = b; return "blob:fake"; });
    window.URL.revokeObjectURL = jest.fn();
    const clickOriginal = window.HTMLAnchorElement.prototype.click;
    window.HTMLAnchorElement.prototype.click = function () { download = this.download; };
    try {
      await clicar(botao(container, /CSV/));
    } finally {
      window.HTMLAnchorElement.prototype.click = clickOriginal;
    }
    expect(window.URL.createObjectURL).toHaveBeenCalled();
    expect(download).toBe("vendas-Rifa-da-Camisa.csv");
    const csv = await new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(leitor.result);
      leitor.onerror = reject;
      leitor.readAsText(blobCapturado);
    });
    expect(csv).toContain("Vendedor");
    expect(csv).toContain("Maria Convidada");
    expect(csv).toContain("acertado");
    // revoke agendado (4s) não pode quebrar depois do teste
    await esperarAte(() => window.URL.revokeObjectURL.mock.calls.length > 0, { timeout: 9000, descricao: "revokeObjectURL agendado (4s)" }); // v1.97 C2
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith("blob:fake");
    window.URL.createObjectURL = urlOriginal;
    window.URL.revokeObjectURL = revokeOriginal;

    const printOriginal = window.print;
    window.print = jest.fn();
    await clicar(botao(container, /Imprimir \/ PDF/));
    expect(window.print).toHaveBeenCalled();
    window.print = printOriginal;

    await clicar(botao(container, /^Fechar$/));
    expect(onClose).toHaveBeenCalled();
    desmontar();
  }, 15000);

  test("vazio/sem data/órfão: CSV não gera arquivo", async () => {
    mockFetch(roteador({ vendedores: [], jogadores: [] }));
    const a = await montar(<RelatorioVendas evento={EV({ data_evento: null, nome: "" })}
      idTime={1} onClose={jest.fn()} />);
    expect(a.container.textContent).toContain("Nenhum vendedor neste evento.");
    expect(a.container.textContent).toContain("sem data");
    window.URL.createObjectURL = jest.fn(() => "blob:x");
    await clicar(botao(a.container, /CSV/));
    expect(window.URL.createObjectURL).not.toHaveBeenCalled();
    a.desmontar();

    mockFetch(roteador({ vendedores: [
      VEND({ id_evento_vendedor: 8, id_jogador: 99, vendidos: 1, complemento: 0, meta_unidades: 0 }),
      VEND({ id_evento_vendedor: 9, id_jogador: null, nome_convidado: null, vendidos: 0, complemento: 0, meta_unidades: 0 }),
    ] }));
    const b = await montar(<RelatorioVendas evento={EV()} idTime={1} onClose={jest.fn()} />);
    expect(b.container.textContent).toContain("(removido)");
    expect(b.container.textContent).toContain("Atleta");
    expect(linhasRel().length).toBeGreaterThan(0);
    b.desmontar();
  });
});

describe("CrudEventos: lista, filtros e cards (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  const EVENTOS = [
    EV(), // rifa detalhada com venda, meta 1000, resultado 350 (300-50+100)
    EV({ id_evento: 11, nome: "Festa Junina", modo: "direto", resultado_direto: 600, meta: 500, controla_venda: false }),
    EV({ id_evento: 12, nome: "Janta da Turma", eh_financeiro: false, controla_venda: false, meta: 0 }),
    EV({ id_evento: 14, nome: "Evento Vencido", data_evento: "2020-01-10", meta: 0, controla_venda: false }),
    EV({ id_evento: 15, nome: "Encontro sem Data", data_evento: null, eh_financeiro: false, controla_venda: false, meta: 0, temporada: null }),
    EV({ id_evento: 13, nome: "Churrasco Antigo", status: "encerrado", resultado_final: 800,
      reaberto_em: "2099-01-02T12:00:00", reaberto_por: "gestor@time.com", controla_venda: false }),
  ];
  const LINKS = [{ id_link: 71, id_ref: 12 }, { id_link: 72, id_ref: 999 }];
  const CONFS = [
    { id_link: 71, status: "vou" }, { id_link: 71, status: "vou" },
    { id_link: 71, status: "talvez" }, { id_link: 71, status: "nao_vou" },
    { id_link: 72, status: "vou" }, { id_link: 73, status: "vou" }, // ref desconhecida/órfã ignoradas
  ];

  test("cards mostram meta, presença, vencido, encerrado e movimentos; filtros cortam", async () => {
    mockFetch(roteador({ eventos: EVENTOS, links: LINKS, confs: CONFS }));
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={jest.fn()} readOnly={false} />);
    const txt = () => container.textContent;
    expect(txt()).toContain("Em andamento (5)");
    expect(txt()).toContain("Encerrados (1)");
    expect(txt()).toMatch(/Faltam .* pra bater a meta/); // rifa 350/1000
    expect(txt()).toContain("35%");
    expect(txt()).toMatch(/Meta superada/); // festa 600/500
    expect(txt()).toContain("resultado direto");
    expect(txt()).toContain("detalhado");
    expect(txt()).toContain("2 confirmados");
    expect(txt()).toContain("1 talvez");
    expect(txt()).toContain("Sem confirmações ainda"); // encontro sem data
    expect(txt()).toContain("Vencido — encerre");
    expect(txt()).toContain("sem meta");
    expect(txt()).toContain("Encerrado");
    expect(txt()).toContain("reaberto em");
    expect(txt()).toContain("gestor@time.com");
    expect(txt()).toContain("Sem temporada");
    // movimentos avulsos no card (venda_evento não aparece como linha)
    expect(txt()).toContain("Doação — Pix do patrocinador");
    expect(txt()).toContain("Compra de gelo");
    expect(txt()).not.toContain("Venda Ze");
    // contadores dos chips
    expect(txt()).toContain("Todos (6)");
    expect(txt()).toContain("Arrecadação (4)");
    expect(txt()).toContain("Presença (2)");
    expect(txt()).toContain("Em andamento (5)");
    expect(txt()).toContain("Encerrados (1)");

    // busca sem acento/caixa
    const busca = container.querySelector('input[aria-label="Buscar evento"]');
    digitar(busca, "JUNINA");
    expect(txt()).toContain("Festa Junina");
    expect(txt()).not.toContain("Rifa da Camisa");
    digitar(busca, "nao-existe-xyz");
    expect(txt()).toContain("Nenhum evento com esse filtro.");
    digitar(busca, "");
    // filtro por tipo
    await clicar(botao(container, /Presença \(2\)/));
    expect(txt()).toContain("Janta da Turma");
    expect(txt()).not.toContain("Rifa da Camisa");
    await clicar(botao(container, /Arrecadação \(4\)/));
    expect(txt()).toContain("Rifa da Camisa");
    expect(txt()).not.toContain("Janta da Turma");
    await clicar(botao(container, /Todos \(6\)/));
    // filtro por situação
    await clicar(botao(container, /Encerrados \(1\)/));
    expect(txt()).toContain("Churrasco Antigo");
    expect(txt()).not.toContain("Rifa da Camisa");
    await clicar(botao(container, /Em andamento \(5\)/));
    expect(txt()).toContain("Rifa da Camisa");
    expect(txt()).not.toContain("Churrasco Antigo");
    await clicar(botao(container, /^Todas$/));
    expect(txt()).toContain("Churrasco Antigo");
    desmontar();
  });

  test("vazio com e sem readOnly; readOnly lista sem ações de escrita", async () => {
    mockFetch(roteador({ eventos: [], movs: [] }));
    const a = await montar(<CrudEventos idTime={1} show={jest.fn()} readOnly={false} />);
    expect(a.container.textContent).toContain("Nenhum evento ainda");
    await clicar(botao(a.container, /Criar primeiro evento/));
    expect(a.container.textContent).toContain("Novo Evento");
    await clicar(botao(a.container, /^Cancelar$/));
    expect(a.container.textContent).not.toContain("Nome do Evento");
    a.desmontar();

    const b = await montar(<CrudEventos idTime={1} show={jest.fn()} readOnly />);
    expect(b.container.textContent).toContain("Nenhum evento ainda");
    expect(botao(b.container, /Novo Evento|Criar primeiro/)).toBeUndefined();
    b.desmontar();

    mockFetch(roteador());
    const c = await montar(<CrudEventos idTime={1} show={jest.fn()} readOnly />);
    expect(botao(c.container, /Novo Evento/)).toBeUndefined();
    expect(botao(c.container, /Lançar/)).toBeUndefined();
    expect(c.container.querySelector('[aria-label="Mais ações"]')).toBeNull();
    expect(c.container.querySelector('[aria-label="Remover lançamento"]')).toBeNull();
    // leitura segue: vendedores, relatório e link
    expect(botao(c.container, /Vendedores/)).toBeTruthy();
    expect(botao(c.container, /Relatório/)).toBeTruthy();
    expect(botao(c.container, /Link de confirmação/)).toBeTruthy();
    await clicar(botao(c.container, /Vendedores/));
    expect(c.container.textContent).toContain("Vendedores — Rifa da Camisa");
    expect(botao(c.container, /Adicionar vendedor/)).toBeUndefined(); // readOnly dentro do modal
    await clicar(botao(c.container, /^Fechar$/));
    c.desmontar();
  });

  test("erro de leitura mostra alerta e tentar de novo recarrega; loading mostra spinner", async () => {
    let falhar = true;
    mockFetch(roteador({ extra: (u) =>
      falhar && u.includes("evento?") ? { __erro: "boom", status: 500 } : undefined }));
    const a = await montar(<CrudEventos idTime={1} show={jest.fn()} readOnly={false} />);
    expect(a.container.querySelector('[role="alert"]')).not.toBeNull();
    expect(a.container.textContent).toContain("Não foi possível carregar os dados");
    expect(a.container.textContent).not.toContain("Rifa da Camisa");
    falhar = false;
    await clicar(botao(a.container, /Tentar de novo/));
    await act(async () => {});
    expect(a.container.textContent).toContain("Rifa da Camisa");
    a.desmontar();

    // erro só nos movimentos também barra a lista
    mockFetch(roteador({ extra: (u) =>
      u.includes("movimento_caixa") ? { __erro: "boom", status: 500 } : undefined }));
    const b = await montar(<CrudEventos idTime={1} show={jest.fn()} readOnly={false} />);
    expect(b.container.querySelector('[role="alert"]')).not.toBeNull();
    b.desmontar();

    // leitura pendente: spinner, sem lista vazia mentirosa
    let resolver;
    const pendente = new Promise(r => { resolver = r; });
    mockFetch(roteador({ extra: (u) =>
      u.includes("evento?") ? { __pendente: pendente.then(() => [EV()]) } : undefined }));
    const c = await montar(<CrudEventos idTime={1} show={jest.fn()} readOnly={false} />);
    expect(c.container.querySelector('[role="status"]')).not.toBeNull();
    await act(async () => { resolver(); });
    await act(async () => {});
    expect(c.container.textContent).toContain("Rifa da Camisa");
    c.desmontar();
  });

  test("botões do card abrem vendedores, relatório e link de confirmação", async () => {
    mockFetch(roteador());
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={jest.fn()} readOnly={false} />);
    await clicar(botao(container, /Relatório/));
    expect(container.textContent).toContain("Relatório de vendas");
    await clicar(botao(container, /^Fechar$/));
    expect(container.textContent).not.toContain("Relatório de vendas");
    await clicar(botao(container, /Link de confirmação/));
    expect(container.textContent).toContain("Confirmação de presença — Rifa da Camisa");
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    expect(container.textContent).not.toContain("Confirmação de presença —");
    // pelo menu também abre relatório/link
    await abrirMenu(container, /Relatório de vendas/);
    expect(container.textContent).toContain("Relatório de vendas");
    await clicar(botao(container, /^Fechar$/));
    desmontar();
  });
});

describe("CrudEventos: criar e editar evento (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("novo financeiro direto com venda: valida nome/link e grava corpo completo", async () => {
    mockFetch(roteador({ eventos: [], movs: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={show} readOnly={false} />);
    await clicar(botao(container, /Novo Evento/));
    expect(container.textContent).toContain("Novo Evento");
    // temporada padrão já vem selecionada
    expect(campoPorLabel(container, /^Temporada$/).value).toBe("1");
    await clicar(botao(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith("Informe o nome do evento.", "error");
    expect(escritas("rpc/salvar_evento")).toHaveLength(0);
    digitar(campoPorLabel(container, /Nome do Evento/), "  Bingo Beneficente  ");
    digitar(campoPorLabel(container, /Link de localização/), "abc");
    await clicar(botao(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Link inválido"), "error");
    expect(escritas("rpc/salvar_evento")).toHaveLength(0);
    digitar(campoPorLabel(container, /Link de localização/), "maps.google.com/bingo");
    digitar(campoPorLabel(container, /^Meta \(R\$\)$/), "2000");
    selecionar(campoPorLabel(container, /Modo de apuração/), "direto");
    digitar(campoPorLabel(container, /Resultado Final/), "1500.5");
    // liga controle de venda e preenche unidade/meta padrão
    const checks = [...container.querySelectorAll('input[type="checkbox"]')];
    await clicar(checks[1]);
    digitar(campoPorLabel(container, /Valor por unidade/), "25");
    digitar(campoPorLabel(container, /Meta padrão \(unidades\)/), "8");
    digitar(campoPorLabel(container, /^Observações$/), "Levar troco");
    await clicar(botao(container, /^Salvar$/));
    const rpc = escritas("rpc/salvar_evento")[0];
    expect(rpc.corpo.p_id_time).toBe(1);
    expect(rpc.corpo.p_id_evento).toBeNull();
    expect(rpc.corpo.p_observacoes).toEqual({});
    expect(rpc.corpo.p_dados).toMatchObject({
      nome: "Bingo Beneficente", link_local: "https://maps.google.com/bingo",
      eh_financeiro: true, meta: 2000, modo: "direto", resultado_direto: 1500.5,
      controla_venda: true, valor_unitario: 25, meta_padrao: 8,
      id_temporada: 1, observacoes: "Levar troco", // v1.97: id_time so em p_id_time (contrato jsonb)
    });
    expect(rpc.corpo.p_dados).not.toHaveProperty("id_time");
    expect(rpc.corpo.p_dados.data_evento).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(show).toHaveBeenCalledWith("Evento salvo!");
    expect(container.textContent).not.toContain("Nome do Evento"); // modal fechou
    desmontar();
  });

  test("novo só-presença zera financeiro; desligar venda zera unidade/meta", async () => {
    mockFetch(roteador({ eventos: [], movs: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={show} readOnly={false} />);
    await clicar(botao(container, /Novo Evento/));
    digitar(campoPorLabel(container, /Nome do Evento/), "Janta de Fim de Ano");
    selecionar(campoPorLabel(container, /^Temporada$/), ""); // sem vínculo
    const checks = () => [...container.querySelectorAll('input[type="checkbox"]')];
    await clicar(checks()[0]); // desmarca "controla dinheiro"
    expect(container.textContent).not.toContain("Modo de apuração");
    expect(container.textContent).not.toContain("Controlar venda");
    await clicar(botao(container, /^Salvar$/));
    let rpc = escritas("rpc/salvar_evento")[0];
    expect(rpc.corpo.p_dados).toMatchObject({
      nome: "Janta de Fim de Ano", eh_financeiro: false, meta: 0, modo: "detalhado",
      resultado_direto: null, controla_venda: false, valor_unitario: 0,
      meta_padrao: 0, id_temporada: null, link_local: null, observacoes: null,
    });
    // segundo evento: financeiro detalhado, venda ligada e desligada antes de salvar
    await clicar(botao(container, /Novo Evento/));
    digitar(campoPorLabel(container, /Nome do Evento/), "Rifa Relâmpago");
    await clicar(checks()[1]);
    digitar(campoPorLabel(container, /Valor por unidade/), "10");
    await clicar(checks()[1]); // desliga de novo
    expect(container.textContent).not.toContain("Valor por unidade (R$)");
    selecionar(campoPorLabel(container, /Modo de apuração/), "direto");
    selecionar(campoPorLabel(container, /Modo de apuração/), "detalhado");
    await clicar(botao(container, /^Salvar$/));
    rpc = escritas("rpc/salvar_evento")[1];
    expect(rpc.corpo.p_dados).toMatchObject({
      eh_financeiro: true, modo: "detalhado", resultado_direto: null,
      controla_venda: false, valor_unitario: 0, meta_padrao: 0,
    });
    desmontar();
  });

  test("editar com venda ressincroniza observações dos acertados; erro mantém modal", async () => {
    const acertados = [
      VEND({ status: "acertado" }), // Ze 8 un + 20 comp, meta 10
      VEND({ id_evento_vendedor: 2, id_jogador: null, nome_convidado: "Maria Convidada",
        vendidos: 12, complemento: 0, status: "acertado" }),
      VEND({ id_evento_vendedor: 3, id_jogador: 99, vendidos: 1, complemento: 0,
        meta_unidades: 0, status: "acertado" }), // jogador sumiu: nome genérico
    ];
    let falharSalvar = false;
    mockFetch(roteador({ acertados, extra: (u, metodo) =>
      falharSalvar && u.includes("rpc/salvar_evento") ? { __erro: "boom", status: 500 } : undefined }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={show} readOnly={false} />);
    await abrirMenu(container, /Editar evento/);
    expect(container.textContent).toContain("Editar Evento");
    expect(campoPorLabel(container, /Nome do Evento/).value).toBe("Rifa da Camisa");
    expect(campoPorLabel(container, /Valor por unidade/).value).toBe("10");
    digitar(campoPorLabel(container, /Nome do Evento/), "Rifa Nova");
    digitar(campoPorLabel(container, /Valor por unidade/), "20");
    falharSalvar = true;
    await clicar(botao(container, /^Salvar$/));
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Erro:"), "error");
    expect(container.textContent).toContain("Editar Evento"); // não fecha no erro
    falharSalvar = false;
    await clicar(botao(container, /^Salvar$/));
    const rpc = escritas("rpc/salvar_evento").slice(-1)[0];
    expect(rpc.corpo.p_id_evento).toBe(10);
    expect(rpc.corpo.p_dados).toMatchObject({ nome: "Rifa Nova", valor_unitario: 20, controla_venda: true });
    const obs = rpc.corpo.p_observacoes;
    expect(Object.keys(obs).sort()).toEqual(["1", "2", "3"]);
    expect(obs[1]).toContain("Rifa Nova"); expect(obs[1]).toContain("Ze");
    expect(obs[1]).toContain("complemento"); expect(obs[1]).toContain("faltaram"); // 8x20+20=180 < 200
    expect(obs[2]).toContain("Maria Convidada"); expect(obs[2]).not.toContain("faltaram"); // 240 >= 200
    expect(obs[3]).toContain("Atleta");
    expect(show).toHaveBeenCalledWith("Evento salvo!");
    desmontar();
  });

  test("editar presença e excluir sem lançamentos (cancelar, confirmar, erro)", async () => {
    mockFetch(roteador({ eventos: [EV({ id_evento: 12, nome: "Janta da Turma",
      eh_financeiro: false, controla_venda: false, meta: 0 })], movs: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={show} readOnly={false} />);
    await abrirMenu(container, /Editar evento/);
    expect(container.textContent).not.toContain("Modo de apuração");
    digitar(campoPorLabel(container, /Nome do Evento/), "Janta Nova");
    await clicar(botao(container, /^Salvar$/));
    expect(escritas("rpc/salvar_evento")[0].corpo.p_dados)
      .toMatchObject({ nome: "Janta Nova", eh_financeiro: false });
    // excluir: cancelar não apaga, confirmar apaga
    await abrirMenu(container, /Excluir evento/);
    expect(container.textContent).toContain('Excluir o evento "Janta da Turma"?');
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas("evento?").filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await abrirMenu(container, /Excluir evento/);
    await confirmar(container, /^Excluir$/);
    const del = escritas("evento?").find(c => c.metodo === "DELETE");
    expect(del.url).toContain("evento?id_evento=eq.12");
    expect(show).toHaveBeenCalledWith("Evento excluído.");
    desmontar();

    // erro ao excluir
    mockFetch(roteador({ eventos: [EV({ controla_venda: false })], movs: [],
      extra: (u, metodo) => metodo === "DELETE" ? { __erro: "boom", status: 500 } : undefined }));
    const show2 = jest.fn();
    const b = await montar(<CrudEventos idTime={1} show={show2} readOnly={false} />);
    await abrirMenu(b.container, /Excluir evento/);
    await confirmar(b.container, /^Excluir$/);
    expect(show2).toHaveBeenCalledWith(expect.stringContaining("Erro:"), "error");
    b.desmontar();
  });

  test("com lançamentos o menu não oferece excluir nem editar encerrado", async () => {
    mockFetch(roteador()); // rifa com movimentos
    const a = await montar(<CrudEventos idTime={1} show={jest.fn()} readOnly={false} />);
    await clicar(a.container.querySelector('[aria-label="Mais ações"]'));
    const itens = [...a.container.querySelectorAll('[role="menuitem"]')].map(b => b.textContent);
    expect(itens.join(" ")).toContain("Editar evento");
    expect(itens.join(" ")).toContain("Encerrar evento");
    expect(itens.join(" ")).not.toContain("Excluir evento");
    expect(itens.join(" ")).not.toContain("Reabrir evento");
    a.desmontar();

    mockFetch(roteador({ eventos: [EV({ status: "encerrado", resultado_final: 10, controla_venda: false })], movs: [] }));
    const b = await montar(<CrudEventos idTime={1} show={jest.fn()} readOnly={false} />);
    await clicar(b.container.querySelector('[aria-label="Mais ações"]'));
    const itensB = [...b.container.querySelectorAll('[role="menuitem"]')].map(x => x.textContent);
    expect(itensB.join(" ")).toContain("Reabrir evento");
    expect(itensB.join(" ")).not.toContain("Editar evento");
    expect(itensB.join(" ")).not.toContain("Encerrar evento");
    expect(itensB.join(" ")).not.toContain("Excluir evento");
    b.desmontar();
  });

  test("sem idTime não consulta e ainda cria (temporada vazia)", async () => {
    mockFetch(roteador({ eventos: [], movs: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={null} show={show} readOnly={false} />);
    expect(container.textContent).toContain("Nenhum evento ainda");
    expect(chamadas()).toHaveLength(0);
    await clicar(botao(container, /Novo Evento/));
    digitar(campoPorLabel(container, /Nome do Evento/), "Evento Órfão");
    await clicar(botao(container, /^Salvar$/));
    const rpc = escritas("rpc/salvar_evento")[0];
    expect(rpc.corpo.p_id_time).toBeNull();
    expect(rpc.corpo.p_dados.id_temporada).toBeNull();
    desmontar();
  });
});

describe("CrudEventos: encerrar e reabrir evento (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("encerrar direto sem venda: cancelar não grava, confirmar encerra", async () => {
    mockFetch(roteador({ eventos: [EV({ modo: "direto", resultado_direto: 600, meta: 500, controla_venda: false })], movs: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={show} readOnly={false} />);
    await abrirMenu(container, /Encerrar evento/);
    expect(container.textContent).toContain('Encerrar "Rifa da Camisa"?');
    expect(container.textContent).toContain("Meta atingida");
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas("rpc/encerrar_evento")).toHaveLength(0);
    await abrirMenu(container, /Encerrar evento/);
    await confirmar(container, /^Confirmar$/);
    const rpc = escritas("rpc/encerrar_evento")[0];
    expect(rpc.corpo).toEqual({ p_id_evento: 10, p_observacoes: {} });
    expect(show).toHaveBeenCalledWith("Evento encerrado!");
    desmontar();
  });

  test("encerrar detalhado abaixo da meta com 2 vendedores abertos acerta em lote", async () => {
    const abertos = [
      VEND({ vendidos: 2, complemento: 5 }), // Ze 25, faltam 75
      VEND({ id_evento_vendedor: 2, id_jogador: null, nome_convidado: "Maria Convidada",
        vendidos: 10, complemento: 0 }), // 100, meta ok
    ];
    let resolverRpc;
    const pendente = new Promise(r => { resolverRpc = r; });
    mockFetch(roteador({ abertos, extra: (u) =>
      u.includes("rpc/encerrar_evento") ? { __pendente: pendente.then(() => ({ ok: true, acertados: 2 })) } : undefined }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={show} readOnly={false} />);
    await abrirMenu(container, /Encerrar evento/);
    expect(container.textContent).toContain("Abaixo da meta"); // 350 < 1000
    expect(container.textContent).toContain("2 vendedores ainda em aberto");
    await confirmar(container, /^Confirmar$/);
    // overlay de processamento enquanto a RPC não volta
    expect(container.textContent).toContain("Acertando 2 vendedores e lançando no caixa…");
    await act(async () => { resolverRpc(); });
    await act(async () => {});
    expect(container.textContent).not.toContain("Acertando 2 vendedores");
    const rpc = escritas("rpc/encerrar_evento")[0];
    expect(rpc.corpo.p_id_evento).toBe(10);
    expect(rpc.corpo.p_observacoes[1]).toContain("Ze");
    expect(rpc.corpo.p_observacoes[1]).toContain("complemento");
    expect(rpc.corpo.p_observacoes[1]).toContain("faltaram");
    expect(rpc.corpo.p_observacoes[2]).toContain("Maria Convidada");
    expect(rpc.corpo.p_observacoes[2]).not.toContain("faltaram");
    expect(show).toHaveBeenCalledWith("Evento encerrado! 2 vendedores acertados.");
    desmontar();
  });

  test("encerrar com 1 vendedor aberto usa singular; jogador sumido vira Atleta", async () => {
    const abertos = [VEND({ id_jogador: 99, vendidos: 1, complemento: 0, meta_unidades: 0 })];
    mockFetch(roteador({ abertos }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={show} readOnly={false} />);
    await abrirMenu(container, /Encerrar evento/);
    expect(container.textContent).toContain("1 vendedor ainda em aberto");
    await confirmar(container, /^Confirmar$/);
    expect(escritas("rpc/encerrar_evento")[0].corpo.p_observacoes[1]).toContain("Atleta");
    expect(show).toHaveBeenCalledWith("Evento encerrado! 1 vendedor acertado.");
    desmontar();
  });

  test("erro ao conferir vendedores aborta; erro na RPC de encerrar avisa", async () => {
    mockFetch(roteador({ extra: (u) =>
      u.includes("evento_vendedor") && u.includes("status=eq.aberto")
        ? { __erro: "boom", status: 500 } : undefined }));
    const show = jest.fn();
    const a = await montar(<CrudEventos idTime={1} show={show} readOnly={false} />);
    await abrirMenu(a.container, /Encerrar evento/);
    expect(show).toHaveBeenCalledWith(expect.stringContaining("NÃO foi encerrado"), "error");
    expect(escritas("rpc/encerrar_evento")).toHaveLength(0);
    a.desmontar();

    mockFetch(roteador({ abertos: [VEND()], extra: (u) =>
      u.includes("rpc/encerrar_evento") ? { __erro: "boom", status: 500 } : undefined }));
    const show2 = jest.fn();
    const b = await montar(<CrudEventos idTime={1} show={show2} readOnly={false} />);
    await abrirMenu(b.container, /Encerrar evento/);
    await confirmar(b.container, /^Confirmar$/);
    expect(show2).toHaveBeenCalledWith(expect.stringContaining("Erro ao encerrar:"), "error");
    expect(b.container.textContent).not.toContain("Acertando 1 vendedor");
    b.desmontar();
  });

  test("reabrir encerrado: cancelar, confirmar PATCH e erro", async () => {
    const encerrado = EV({ status: "encerrado", resultado_final: 800, controla_venda: false });
    mockFetch(roteador({ eventos: [encerrado], movs: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={show} readOnly={false} />);
    await abrirMenu(container, /Reabrir evento/);
    expect(container.textContent).toContain('Reabrir "Rifa da Camisa"?');
    expect(container.textContent).toContain("calculado pelos lançamentos");
    await clicar(botao(container, /^Cancelar$/));
    expect(escritas("evento?").filter(c => c.metodo === "PATCH")).toHaveLength(0);
    await abrirMenu(container, /Reabrir evento/);
    await confirmar(container, /^Reabrir$/);
    const patch = escritas("evento?").find(c => c.metodo === "PATCH");
    expect(patch.url).toContain("evento?id_evento=eq.10");
    expect(patch.corpo).toMatchObject({ status: "aberto", resultado_final: null, meta_atingida: null });
    expect(patch.corpo.reaberto_em).toBeTruthy();
    expect(patch.corpo).toHaveProperty("reaberto_por");
    expect(show).toHaveBeenCalledWith("Evento reaberto!");
    desmontar();

    // modo direto: texto do valor digitado + erro no PATCH
    mockFetch(roteador({ eventos: [EV({ status: "encerrado", modo: "direto",
      resultado_direto: 10, controla_venda: false })], movs: [],
      extra: (u, metodo) => metodo === "PATCH" ? { __erro: "boom", status: 500 } : undefined }));
    const show2 = jest.fn();
    const b = await montar(<CrudEventos idTime={1} show={show2} readOnly={false} />);
    await abrirMenu(b.container, /Reabrir evento/);
    expect(b.container.textContent).toContain("o valor digitado");
    await confirmar(b.container, /^Reabrir$/);
    expect(show2).toHaveBeenCalledWith(expect.stringContaining("Erro:"), "error");
    b.desmontar();
  });
});

describe("CrudEventos: movimentos do evento (v1.94)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("lançar valida tipo/valor, grava receita e despesa e limpa o formulário", async () => {
    mockFetch(roteador());
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CrudEventos idTime={1} show={show} readOnly={false} />);
    await clicar(botao(container, /Lançar/));
    expect(container.textContent).toContain("Lançar em — Rifa da Camisa");
    await clicar(botao(container, /^Adicionar$/));
    expect(show).toHaveBeenCalledWith("Selecione o tipo.", "error");
    selecionar(campoPorLabel(container, /Tipo \(receita\/despesa\)/), "5");
    await clicar(botao(container, /^Adicionar$/));
    expect(show).toHaveBeenCalledWith("Informe um valor válido.", "error");
    digitar(campoPorLabel(container, /^Valor \(R\$\)$/), "0");
    await clicar(botao(container, /^Adicionar$/));
    expect(show).toHaveBeenCalledWith("Informe um valor válido.", "error");
    expect(escritas("movimento_caixa").filter(c => c.metodo === "POST")).toHaveLength(0);
    digitar(campoPorLabel(container, /^Valor \(R\$\)$/), "150");
    digitar(campoPorLabel(container, /^Observação$/), "Patrocínio");
    const leiturasAntes = leituras("movimento_caixa").length;
    await clicar(botao(container, /^Adicionar$/));
    let post = escritas("movimento_caixa").filter(c => c.metodo === "POST")[0];
    expect(post.corpo).toMatchObject({
      id_time: 1, id_tipo_movimento: 5, natureza: "receita", valor: 150,
      data_movimento: "2099-06-15", observacao: "Patrocínio", origem: "evento", id_evento: 10,
    });
    expect(post.corpo).toHaveProperty("registrado_por");
    expect(show).toHaveBeenCalledWith("Lançamento adicionado!");
    expect(campoPorLabel(container, /^Valor \(R\$\)$/).value).toBe("");
    expect(campoPorLabel(container, /^Observação$/).value).toBe("");
    expect(leituras("movimento_caixa").length).toBeGreaterThan(leiturasAntes);
    // despesa sem observação
    selecionar(campoPorLabel(container, /Tipo \(receita\/despesa\)/), "6");
    digitar(campoPorLabel(container, /^Valor \(R\$\)$/), "40");
    await clicar(botao(container, /^Adicionar$/));
    post = escritas("movimento_caixa").filter(c => c.metodo === "POST")[1];
    expect(post.corpo).toMatchObject({ id_tipo_movimento: 6, natureza: "despesa", valor: 40, observacao: null });
    await clicar(botao(container, /^Fechar$/));
    expect(container.textContent).not.toContain("Lançar em —");
    desmontar();
  });

  test("remover movimento confirma; erros de lançar/remover avisam", async () => {
    mockFetch(roteador());
    const show = jest.fn();
    const a = await montar(<CrudEventos idTime={1} show={show} readOnly={false} />);
    const x = () => a.container.querySelector('[aria-label="Remover lançamento"]');
    await clicar(x());
    expect(a.container.textContent).toContain("Remover este lançamento?");
    await clicar(botao(a.container, /^Cancelar$/));
    expect(escritas("movimento_caixa").filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await clicar(x());
    await confirmar(a.container, /^Remover$/);
    const del = escritas("movimento_caixa").find(c => c.metodo === "DELETE");
    expect(del.url).toContain("movimento_caixa?id_movimento=eq.21");
    expect(show).toHaveBeenCalledWith("Removido.");
    a.desmontar();

    mockFetch(roteador({ extra: (u, metodo) =>
      u.includes("movimento_caixa") && metodo !== "GET" ? { __erro: "boom", status: 500 } : undefined }));
    const show2 = jest.fn();
    const b = await montar(<CrudEventos idTime={1} show={show2} readOnly={false} />);
    await clicar(botao(b.container, /Lançar/));
    selecionar(campoPorLabel(b.container, /Tipo \(receita\/despesa\)/), "5");
    digitar(campoPorLabel(b.container, /^Valor \(R\$\)$/), "10");
    await clicar(botao(b.container, /^Adicionar$/));
    expect(show2).toHaveBeenCalledWith(expect.stringContaining("Erro:"), "error");
    await clicar(botao(b.container, /^Fechar$/));
    await clicar(b.container.querySelector('[aria-label="Remover lançamento"]'));
    await confirmar(b.container, /^Remover$/);
    expect(show2).toHaveBeenCalledWith(expect.stringContaining("Erro:"), "error");
    b.desmontar();
  });
});
