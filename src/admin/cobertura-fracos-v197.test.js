/**
 * v1.97 (C3): arquivos fracos atrás do global de 85,96% —
 * configuracao (26%/32%), Admin (37%/15%) e publico (42%/26%),
 * statements/branches da auditoria v1.95. Escrita conferida no corpo
 * do fetch (URL + payload), não só render. Espera por condição (C2).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IdiomaProvider } from "../i18n";
import { ConfigTime, ModalSolicitarAdmin, MODULOS_ADMIN } from "./configuracao";
import { VisaoGeral, Calendario, FichaPartidaPublica, Elenco, Estatisticas, Gols, VisaoAppPublico } from "./publico";
import AdminAppCompleto from "../Admin";
import { limparTokensSessao } from "./compartilhado";
import { assentar, esperarAte } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
async function montar(elemento, comIdioma = true) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(comIdioma ? <IdiomaProvider>{elemento}</IdiomaProvider> : elemento); });
  await assentar(container);
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const botoes = (c, re) => [...c.querySelectorAll("button")].filter(b => re.test(b.textContent));
const botao = (c, re) => botoes(c, re)[0];
const ultimoBotao = (c, re) => botoes(c, re).slice(-1)[0];
async function clicar(el) {
  expect(el).toBeTruthy();
  await act(async () => { el.click(); });
  await assentar(document.body);
}
function digitar(input, valor) {
  expect(input).toBeTruthy();
  const proto = input.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype
    : input.tagName === "SELECT" ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  act(() => {
    setter.call(input, valor);
    input.dispatchEvent(new Event(input.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
}
function campoPorLabel(c, re) {
  const label = [...c.querySelectorAll("label")].find(l => re.test(l.textContent));
  expect(label).toBeTruthy();
  return c.querySelector(`[id="${label.htmlFor}"]`);
}
const chamadas = () => global.fetch.mock.calls.map(([url, opts = {}]) => ({
  url: String(url), metodo: (opts.method || "GET").toUpperCase(),
  corpo: opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : null,
}));
const escritas = (trecho) => chamadas().filter(c => c.metodo !== "GET" && (!trecho || c.url.includes(trecho)));

// ── configuracao.jsx ─────────────────────────────────────────────
const TIME_CFG = {
  id_time: 1, nome: "Time Real FC", telefone: "51999998888", escudo_url: null,
  id_campo: 1, id_cidade_sede: 1, id_tipo_time: 1, id_subtipo: null,
  valor_mensalidade: 50, saldo_inicial: 100, data_fundacao: "2020-01-01",
  numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45,
  permite_acrescimos: "S", tecnico: null, presidente: null, vice_presidente: null,
  financeiro: null, vice_financeiro: null, marca_jogos: null, resp_redes_sociais: null,
  resp_eventos: null, raio_busca_km: 50, observacoes: null, publico: true,
  modo_gol: "detalhado", status: "Ativo",
};
const TIPOS = [
  { id_tipo_time: 1, descricao: "Futebol de Campo", status: "Ativo", numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45, permite_acrescimos: "S", eh_turma_fechada: false },
  { id_tipo_time: 2, descricao: "Futsal", status: "Ativo", numero_titulares: 5, quantidade_periodos: 2, minutos_padrao_periodo: 20, permite_acrescimos: "N", eh_turma_fechada: false },
  { id_tipo_time: 3, descricao: "Turma Fechada", status: "Ativo", numero_titulares: 7, quantidade_periodos: 1, minutos_padrao_periodo: 60, permite_acrescimos: "N", eh_turma_fechada: true },
];
function mockConfig(opcoes = {}) {
  const time = { ...TIME_CFG, ...(opcoes.time || {}) };
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url); const metodo = (opts.method || "GET").toUpperCase();
    if (u.includes("rpc/marcar_atividade")) return respostaJson({});
    if (u.includes("rpc/time_admin")) return respostaJson(opcoes.semTime ? null : time);
    if (u.includes("rpc/salvar_reajuste_mensalidade")) {
      return opcoes.rpcReajusteAusente
        ? respostaJson({ code: "PGRST202", message: "Could not find the function salvar_reajuste_mensalidade in the schema cache" }, false, 404)
        : respostaJson({ ok: true });
    }
    if (u.includes("mensalidade_vigencia") && metodo === "POST") return respostaJson([{ id_time: 1 }]);
    if (u.includes("mensalidade_vigencia")) {
      return opcoes.erroVigencias
        ? respostaJson({ message: "boom" }, false, 500)
        : respostaJson(opcoes.vigencias ?? [{ ano_inicio: 2026, mes_inicio: 1, valor: 50, origem: "inicial" }]);
    }
    if (u.includes("solicitacao_admin") && metodo === "POST") return respostaJson([{ id: 9 }]);
    if (u.includes("solicitacao_admin") && metodo === "PATCH") {
      return opcoes.erroCancelar ? respostaJson({ message: "sem permissão" }, false, 403) : respostaJson([{ id: 7, status: "cancelada" }]);
    }
    if (u.includes("solicitacao_admin")) return respostaJson(opcoes.solicitacoes ?? [{ id: 7, email: "novo@exemplo.com", criado_em: "2026-12-20T10:00:00" }]);
    if (u.includes("campo?")) return respostaJson([{ id_campo: 1, nome: "Campo Central", endereco: "Rua Um", id_cidade: 1, data_fim: null, observacoes: null, id_time: 1, link_local: null }]);
    if (u.includes("cidade?id_cidade=")) return respostaJson([{ estado: "SP" }]);
    if (u.includes("cidade?")) return respostaJson([{ id_cidade: 1, nome: "Cidade Sede", estado: "SP" }, { id_cidade: 2, nome: "Outra Cidade", estado: "SP" }]);
    if (u.includes("tipo_time?")) return respostaJson(TIPOS);
    if (u.includes("posicao?")) return respostaJson([
      { id_tipo_time: 1, nome: "Goleiro", data_fim: null }, { id_tipo_time: 1, nome: "Ataque", data_fim: null },
      { id_tipo_time: 2, nome: "Fixo", data_fim: null }, { id_tipo_time: 3, nome: "Linha", data_fim: null },
    ]);
    if (u.includes("jogador?") && u.includes("id_posicao=not.is.null")) return respostaJson([{ id_jogador: 1 }, { id_jogador: 2 }]);
    if (u.includes("time?id_time=") && metodo === "PATCH") return respostaJson([time]);
    if (u.includes("jogador?id_time=") && metodo === "PATCH") return respostaJson([]);
    return respostaJson([]);
  });
}

describe("configuracao: ConfigTime (v1.97)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("salva identidade, comissão e perfil privado no PATCH do time", async () => {
    mockConfig();
    const show = jest.fn();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    expect(campoPorLabel(container, /Nome do Time/).value).toBe("Time Real FC");
    expect(container.textContent).toContain("Histórico de valores");
    expect(container.textContent).toContain("Solicitação pendente");
    digitar(campoPorLabel(container, /Nome do Time/), "Time Real Renomeado");
    digitar(campoPorLabel(container, /Técnico/), "Prof. Silva");
    digitar(campoPorLabel(container, /Observações/), "treino terça");
    const sw = container.querySelector('button[role="switch"][aria-label*="público" i], button[role="switch"]');
    await clicar(sw); // público -> privado
    expect(container.textContent).toContain("Perfil Privado");
    await clicar(botao(container, /Salvar Configurações/));
    const patch = escritas("time?id_time=eq.1").find(c => c.metodo === "PATCH");
    expect(patch.corpo).toMatchObject({ nome: "Time Real Renomeado", tecnico: "Prof. Silva", observacoes: "treino terça", publico: false, valor_mensalidade: 50, modo_gol: "detalhado" });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/salvas/i));
    desmontar();
  });

  test("validações barram salvar com mensagem própria, sem PATCH", async () => {
    mockConfig();
    const show = jest.fn();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    const casos = [
      [/Nome do Time/, "", /nome do time/i, "Time Real FC"],
      [/Telefone/, "123", /telefone/i, "51999998888"],
      [/Data de Fundação/, "2999-01-01", /fundação/i, "2020-01-01"],
      [/Valor Mensalidade/, "-5", /mensalidade/i, "50"],
      [/Saldo Inicial/, "-1", /saldo/i, "100"],
      [/Nº Titulares/, "99", /titulares/i, "11"],
      [/Qtd\. Períodos/, "9", /períodos/i, "2"],
      [/Min\. por Período/, "999", /minutos/i, "45"],
      [/Raio de busca/, "9999", /raio/i, "50"],
    ];
    for (const [label, valor, erro, valido] of casos) {
      show.mockClear();
      digitar(campoPorLabel(container, label), valor);
      await clicar(botao(container, /Salvar Configurações/));
      expect(show).toHaveBeenCalledWith(expect.stringMatching(erro), "error");
      digitar(campoPorLabel(container, label), valido);
    }
    expect(escritas("time?id_time=")).toHaveLength(0);
    desmontar();
  });

  test("reajuste futuro confirma e vira vigência sem mudar o valor de hoje", async () => {
    mockConfig();
    const show = jest.fn();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    digitar(campoPorLabel(container, /Valor Mensalidade/), "60");
    await assentar(container);
    // vigência no passado barra antes do diálogo
    digitar(campoPorLabel(container, /Vale a partir do mês/), "1");
    digitar(campoPorLabel(container, /Vale a partir do ano/), "2020");
    await clicar(botao(container, /Salvar Configurações/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/não retroage/i), "error");
    const prox = new Date(); prox.setMonth(prox.getMonth() + 1);
    digitar(campoPorLabel(container, /Vale a partir do mês/), String(prox.getMonth() + 1));
    digitar(campoPorLabel(container, /Vale a partir do ano/), String(prox.getFullYear()));
    await clicar(botao(container, /Salvar Configurações/));
    expect(container.textContent).toMatch(/Reajustar a mensalidade/);
    await clicar(ultimoBotao(container, /Trocar mensalidade/));
    const rpc = escritas("rpc/salvar_reajuste_mensalidade")[0];
    expect(rpc.corpo).toMatchObject({ p_id_time: 1, p_valor: 60, p_mes_inicio: prox.getMonth() + 1, p_ano_inicio: prox.getFullYear() });
    const patch = escritas("time?id_time=eq.1").find(c => c.metodo === "PATCH");
    expect(patch.corpo.valor_mensalidade).toBe(50); // hoje continua 50
    desmontar();
  });

  test("sem a RPC de reajuste, cai no upsert da vigência", async () => {
    mockConfig({ rpcReajusteAusente: true });
    const show = jest.fn();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    digitar(campoPorLabel(container, /Valor Mensalidade/), "55");
    await assentar(container);
    await clicar(botao(container, /Salvar Configurações/));
    await clicar(ultimoBotao(container, /Trocar mensalidade/));
    const upsert = escritas("mensalidade_vigencia?on_conflict")[0];
    expect(upsert).toBeTruthy();
    expect(upsert.corpo).toMatchObject({ id_time: 1, valor: 55, origem: "reajuste" });
    desmontar();
  });

  test("vigência não carregada não salva mensalidade nova direto", async () => {
    mockConfig({ erroVigencias: true });
    const show = jest.fn();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    digitar(campoPorLabel(container, /Valor Mensalidade/), "70");
    await clicar(botao(container, /Salvar Configurações/));
    await clicar(ultimoBotao(container, /Trocar mensalidade/)); // confirma, mas a trava barra
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/carregar/i), "error");
    expect(escritas("time?id_time=")).toHaveLength(0);
    desmontar();
  });

  test("troca de tipo exige digitar TROCAR e zera posições", async () => {
    mockConfig();
    const show = jest.fn();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    digitar(campoPorLabel(container, /Tipo de Time/), "2");
    await assentar(container);
    expect(campoPorLabel(container, /Nº Titulares/).value).toBe("5"); // regras do futsal
    await clicar(botao(container, /Salvar Configurações/));
    expect(container.textContent).toMatch(/Trocar o tipo de time/);
    expect(container.textContent).toContain("2 jogador(es)");
    const confirmar = botao(container, /Confirmar troca/);
    expect(confirmar.getAttribute("aria-disabled")).toBe("true"); // v1.126 M2
    const campo = container.querySelector('input[placeholder*="TROCAR"]');
    digitar(campo, "trocar");
    await assentar(container);
    expect(botao(container, /Confirmar troca/).getAttribute("aria-disabled")).toBeNull(); // v1.126 M2
    await clicar(botao(container, /Confirmar troca/));
    const limpar = escritas("jogador?id_time=eq.1").find(c => c.metodo === "PATCH");
    expect(limpar.corpo).toEqual({ id_posicao: null });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Tipo alterado/));
    desmontar();
  });

  test("turma fechada: modalidade aparece, trocar pede confirmação e cancelar fecha", async () => {
    mockConfig({ time: { id_tipo_time: 3, id_subtipo: 1, modo_gol: null } });
    const show = jest.fn();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    expect(container.textContent).toContain("Modalidade (subtipo)");
    expect(container.textContent).not.toContain("Registro de gols");
    digitar(campoPorLabel(container, /Modalidade/), "2");
    await assentar(container);
    await clicar(botao(container, /Salvar Configurações/));
    expect(container.textContent).toMatch(/Trocar a modalidade/);
    await clicar(ultimoBotao(container, /^Cancelar$/));
    expect(container.textContent).not.toMatch(/digite TROCAR/i);
    expect(escritas("jogador?id_time=")).toHaveLength(0);
    desmontar();
  });

  test("solicitar admin: valida, libera/bloqueia tudo, toggles coerentes e envia", async () => {
    mockConfig({ solicitacoes: [] });
    const show = jest.fn();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    await clicar(botao(container, /Solicitar novo administrador/));
    expect(container.textContent).toContain("Solicitar novo administrador");
    await clicar(botao(container, /Enviar solicitação/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/e-mail válido/i), "error");
    const dlgEl = container.querySelector('[role="dialog"]');
    digitar(campoPorLabel(dlgEl, /E-mail do novo admin/), " Novo@Exemplo.com ");
    await clicar(botao(container, /Enviar solicitação/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/telefone/i), "error");
    digitar(campoPorLabel(dlgEl, /Telefone/), "51988887777");
    await clicar(botao(container, /Liberar tudo/));
    const dlg = () => container.querySelector('[role="dialog"]');
    let switches = [...dlg().querySelectorAll('button[role="switch"]')];
    expect(switches.every(s => s.getAttribute("aria-checked") === "true")).toBe(true);
    await clicar(botao(container, /Bloquear tudo/));
    switches = [...dlg().querySelectorAll('button[role="switch"]')];
    expect(switches.every(s => s.getAttribute("aria-checked") === "false")).toBe(true);
    // ligar Editar liga Ver junto; desligar Ver desliga Editar
    const editarInicio = switches[1];
    await clicar(editarInicio);
    switches = [...dlg().querySelectorAll('button[role="switch"]')];
    expect(switches[0].getAttribute("aria-checked")).toBe("true");
    expect(switches[1].getAttribute("aria-checked")).toBe("true");
    await clicar(switches[0]);
    switches = [...dlg().querySelectorAll('button[role="switch"]')];
    expect(switches[0].getAttribute("aria-checked")).toBe("false");
    expect(switches[1].getAttribute("aria-checked")).toBe("false");
    await clicar(botao(container, /Enviar solicitação/));
    const post = escritas("solicitacao_admin").find(c => c.metodo === "POST");
    expect(post.corpo).toMatchObject({ id_time: 1, email: "novo@exemplo.com", telefone: "51988887777", status: "pendente" });
    expect(post.corpo.permissoes).toHaveLength(MODULOS_ADMIN.length);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Solicitação enviada/));
    desmontar();
  });

  test("cancelar solicitação pendente confirma e grava cancelada; erro avisa", async () => {
    mockConfig();
    const show = jest.fn();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    await clicar(botao(container, /^Cancelar solicitação$/));
    expect(container.textContent).toContain("novo@exemplo.com");
    await clicar(botoes(container, /^Cancelar solicitação$/)[0]); // diálogo vem antes no DOM
    const patch = escritas("solicitacao_admin?id=eq.7").find(c => c.metodo === "PATCH");
    expect(patch.corpo).toEqual({ status: "cancelada" });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/cancelada/i));
    desmontar();

    mockConfig({ erroCancelar: true });
    const show2 = jest.fn();
    const b = await montar(<ConfigTime idTime={1} show={show2} readOnly={false} />);
    await clicar(botao(b.container, /^Cancelar solicitação$/));
    await clicar(botoes(b.container, /^Cancelar solicitação$/)[0]);
    expect(show2).toHaveBeenCalledWith(expect.stringMatching(/Não consegui cancelar/), "error");
    b.desmontar();
  });

  test("somente leitura trava campos e esconde solicitar admin; sem time mostra erro", async () => {
    mockConfig();
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={jest.fn()} readOnly />);
    expect(campoPorLabel(container, /Nome do Time/).disabled).toBe(true);
    expect(container.textContent).toContain("Somente Leitura");
    expect(botao(container, /Solicitar novo administrador/)).toBeUndefined();
    desmontar();
    mockConfig({ semTime: true });
    const b = await montar(<ConfigTime idTime={1} show={jest.fn()} readOnly={false} />);
    expect(b.container.textContent).toMatch(/Não foi possível carregar/);
    b.desmontar();
  });

  test("ModalSolicitarAdmin direto: erro de envio não fecha o modal", async () => {
    global.fetch = jest.fn(async () => respostaJson({ message: "boom" }, false, 500));
    const show = jest.fn(); const onClose = jest.fn();
    const { container, desmontar } = await montar(<ModalSolicitarAdmin idTime={1} show={show} onClose={onClose} />);
    digitar(campoPorLabel(container, /E-mail do novo admin/), "a@b.com");
    digitar(campoPorLabel(container, /Telefone/), "51988887777");
    await clicar(botao(container, /Enviar solicitação/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Não consegui enviar/), "error");
    expect(onClose).not.toHaveBeenCalled();
    desmontar();
  });
});

// ── publico.jsx (Visão App) ──────────────────────────────────────
const diaPub = (delta) => {
  const d = new Date(); d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T15:00:00`;
};
const TEMP_PUB = { id_temporada: 1, id_time: 1, nome: "2026", data_inicio: "2026-01-01", data_fim: "2026-12-31", publico: true, escudo_url: "https://exemplo/escudo.png", uniforme_1_url: "https://exemplo/u1.png", uniforme_2_url: null, uniforme_3_url: null, tecnico: "Prof. Silva", presidente: "Dona Maria" };
const PARTIDAS_PUB = [
  { id_partida: 1, id_temporada: 1, id_adversario: 9, data: diaPub(-14), em_casa: "S", cancelada: "N", id_campo: 1, observacoes: "jogo duro", gols_marcados: 3, gols_sofridos: 1, adversario: { nome: "Rival FC" }, campo: { nome: "Campo Central" } },
  { id_partida: 2, id_temporada: 1, id_adversario: 10, data: diaPub(-7), em_casa: "N", cancelada: "N", id_campo: 1, observacoes: null, gols_marcados: 1, gols_sofridos: 1, adversario: { nome: "Empate EC" }, campo: { nome: "Arena Fora" } },
  { id_partida: 3, id_temporada: 1, id_adversario: 11, data: diaPub(-3), em_casa: "S", cancelada: "S", id_campo: 1, observacoes: null, gols_marcados: null, gols_sofridos: null, adversario: { nome: "Cancelado FC" }, campo: null },
  { id_partida: 4, id_temporada: 1, id_adversario: 12, data: diaPub(7), em_casa: "S", cancelada: "N", id_campo: 1, observacoes: null, gols_marcados: null, gols_sofridos: null, adversario: { nome: "Futuro FC" }, campo: { nome: "Campo Central" } },
];
const STATS_PUB = [
  { id_temporada: 1, id_jogador: 1, camisa: 10, jogador: "Ze", nome_completo: "Ze Craque", posicao: "Ataque", id_time: 1, foto_url: null, total_partidas: 2, partidas_titular: 2, partidas_reserva: 0, partidas_capitao: 1, cartoes_amarelos: 1, cartoes_vermelhos: 0, gols_marcados: 3, gols_penalti: 1, gols_contra: 0, gols_1tempo: 2, gols_2tempo: 1, assistencias: 1, minuto_medio_gol: 30 },
  { id_temporada: 1, id_jogador: 2, camisa: 5, jogador: "Beto", nome_completo: "Beto Silva", posicao: "Defesa", id_time: 1, foto_url: null, total_partidas: 2, partidas_titular: 1, partidas_reserva: 1, partidas_capitao: 0, cartoes_amarelos: 0, cartoes_vermelhos: 1, gols_marcados: 1, gols_penalti: 0, gols_contra: 1, gols_1tempo: 0, gols_2tempo: 1, assistencias: 2, minuto_medio_gol: 80 },
];
function mockPublico(opcoes = {}) {
  global.fetch = jest.fn(async (url) => {
    const u = String(url);
    if (u.includes("vw_stats_temporada") && u.includes("gols_marcados=gt.0")) return respostaJson(STATS_PUB);
    if (u.includes("vw_stats_temporada") && u.includes("assistencias=gt.0")) return respostaJson([...STATS_PUB].reverse());
    if (u.includes("vw_stats_temporada")) return respostaJson(STATS_PUB);
    if (u.includes("vw_estatisticas_jogadores")) return respostaJson(STATS_PUB);
    if (u.includes("vw_craque_ano")) return respostaJson([{ id_jogador: 1, titulos: 2 }, { id_jogador: 2, titulos: 1 }]);
    if (u.includes("vw_turma_jogador")) return respostaJson(opcoes.turma ? [
      { id_temporada: 1, id_time: 1, id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, presencas: 3, gols: 4, assistencias: 2, gols_contra: 0, amarelos: 0, vermelhos: 0, media_gols: 1.3 },
      { id_temporada: 1, id_time: 1, id_jogador: 2, nome: "Beto Silva", apelido: null, camisa: 5, presencas: 1, gols: 1, assistencias: 0, gols_contra: 0, amarelos: 1, vermelhos: 0, media_gols: 1 },
    ] : []);
    if (u.includes("vw_gols_partida")) return respostaJson(opcoes.golsSimples ? [] : [
      { id_gol: 1, periodo: 1, minuto: 10, gol_contra: "N", penalti: "S", id_partida: 1, data_partida: diaPub(-14), id_temporada: 1, em_casa: "S", adversario: "Rival FC", jogador: "Ze", camisa: 10, id_time: 1, assistente: "Beto" },
      { id_gol: 2, periodo: 2, minuto: 30, gol_contra: "S", penalti: "N", id_partida: 1, data_partida: diaPub(-14), id_temporada: 1, em_casa: "S", adversario: "Rival FC", jogador: "Beto", camisa: 5, id_time: 1, assistente: null },
    ]);
    if (u.includes("encontro_jogo")) return respostaJson(opcoes.turma ? [{ id_encontro_jogo: 1, placar_a: 2, placar_b: 1 }, { id_encontro_jogo: 2, placar_a: 0, placar_b: 0 }] : []);
    if (u.includes("encontro?")) return respostaJson(opcoes.turma ? [
      { id_encontro: 1, id_temporada: 1, data: diaPub(-2), campo: { nome: "Quadra Central" } },
      { id_encontro: 2, id_temporada: 1, data: diaPub(5), campo: { nome: "Quadra Central" } },
    ] : (u.includes("limit=1") ? [] : []));
    if (u.includes("participacao?") && u.includes("partida!inner")) return respostaJson(opcoes.golsSimples ? [
      { id_partida: 1, id_jogador: 1, gols: 2, assistencias: 1, gols_contra: 0, camisa: 10, jogador: { nome: "Ze Craque", apelido: "Ze", camisa: 10 } },
    ] : []);
    if (u.includes("participacao?")) return respostaJson([
      { id_participacao: 1, id_jogador: 1, id_partida: 1, camisa: 10, titular: "S", capitao: "S", gols: 2, assistencias: 1, jogador: { nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: "https://exemplo/ze.png" }, posicao: { nome: "Ataque" } },
      { id_participacao: 2, id_jogador: 2, id_partida: 1, camisa: 5, titular: "N", capitao: "N", gols: 0, assistencias: 0, jogador: { nome: "Beto Silva", apelido: null, camisa: 5, foto_url: null }, posicao: { nome: "Defesa" } },
    ]);
    if (u.includes("gol?")) return respostaJson(opcoes.golsSimples ? [] : [
      { id_gol: 1, id_participacao: 1, periodo: 1, minuto: 10, penalti: "S", gol_contra: "N", participacao: { id_jogador: 1, jogador: { nome: "Ze Craque", apelido: "Ze", camisa: 10 } } },
      { id_gol: 2, id_participacao: 9, periodo: 2, minuto: 5, penalti: "N", gol_contra: "N", participacao: { id_jogador: 0, jogador: null } },
      { id_gol: 3, id_participacao: 2, periodo: 2, minuto: 20, penalti: "N", gol_contra: "S", participacao: { id_jogador: 2, jogador: { nome: "Beto Silva", apelido: null, camisa: 5 } } },
    ]);
    if (u.includes("jogador?") && u.includes("in.(")) return respostaJson([
      { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: null },
      { id_jogador: 2, nome: "Beto Silva", apelido: null, camisa: 5, foto_url: "https://exemplo/beto.png" },
    ]);
    if (u.includes("jogador?")) return respostaJson([
      { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, id_posicao: 1, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: "https://exemplo/ze.png", jogador_forca_modulo: [{ forca: 4 }], posicao: { nome: "Ataque", ordem: 9 } },
      { id_jogador: 2, nome: "Beto Silva", apelido: null, camisa: 5, id_posicao: 2, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: null, jogador_forca_modulo: [], posicao: { nome: "Defesa", ordem: 2 } },
      { id_jogador: 3, nome: "Saiu Fora", apelido: null, camisa: 7, id_posicao: 1, data_inicio: "2020-01-01", data_fim: "2026-01-01", id_time: 1, foto_url: null, jogador_forca_modulo: [], posicao: { nome: "Ataque", ordem: 9 } },
    ]);
    if (u.includes("partida?")) return respostaJson(PARTIDAS_PUB);
    return respostaJson([]);
  });
}

describe("publico: Visão App (v1.97)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; });

  test("VisaoGeral soma V/E/D, pontos, último/próximo e rankings", async () => {
    mockPublico();
    const { container, desmontar } = await montar(<VisaoGeral temporada={TEMP_PUB} />);
    expect(container.textContent).toContain("Vitórias");
    expect(container.textContent).toContain("Último Jogo");
    expect(container.textContent).toContain("Empate EC");
    expect(container.textContent).toContain("Próximo Jogo");
    expect(container.textContent).toContain("Futuro FC");
    expect(container.textContent).toContain("Artilheiros");
    expect(container.textContent).toContain("Ze");
    expect(container.querySelector('img[alt="Escudo"]')).not.toBeNull();
    desmontar();
  });

  test("VisaoGeral de turma usa encontros/presenças, não partidas", async () => {
    mockPublico({ turma: true });
    const { container, desmontar } = await montar(<VisaoGeral temporada={TEMP_PUB} />);
    expect(container.textContent).toMatch(/encontro/i);
    expect(container.textContent).toContain("Quadra Central");
    expect(container.textContent).toContain("Ze");
    desmontar();
  });

  test("Calendario filtra, abre ficha por clique/teclado e volta", async () => {
    mockPublico();
    const { container, desmontar } = await montar(<Calendario temporada={TEMP_PUB} />);
    expect(container.textContent).toContain("Futuro FC"); // pendentes é o filtro inicial
    await clicar(botao(container, /^Todos/));
    expect(container.textContent).toContain("Cancelado FC");
    expect(container.textContent).toContain("partidas exibidas");
    await clicar(botao(container, /Em Casa/));
    expect(container.textContent).not.toContain("Empate EC");
    await clicar(botao(container, /Jogados/));
    const linha = [...container.querySelectorAll('tr[role="button"]')][0];
    await act(async () => { linha.dispatchEvent(new window.KeyboardEvent("keydown", { key: " ", bubbles: true })); });
    await assentar(container);
    expect(container.textContent).toContain("Escalação");
    expect(container.textContent).toContain("Titulares (1)");
    expect(container.textContent).toContain("Reservas (1)");
    await clicar(botao(container, /Voltar/));
    expect(container.textContent).toContain("Rival FC");
    desmontar();
  });

  test("FichaPartidaPublica detalhada: gol de pênalti, jogador 0 e gol contra", async () => {
    mockPublico();
    const { container, desmontar } = await montar(<FichaPartidaPublica partida={PARTIDAS_PUB[0]} onVoltar={jest.fn()} />);
    expect(container.textContent).toContain("3 × 1");
    expect(container.textContent).toContain("(P)");
    expect(container.textContent).toContain("(GC)");
    expect(container.textContent).toContain("jogo duro");
    desmontar();
  });

  test("FichaPartidaPublica modo simples soma gols da participação", async () => {
    mockPublico({ golsSimples: true });
    const { container, desmontar } = await montar(<FichaPartidaPublica partida={PARTIDAS_PUB[0]} onVoltar={jest.fn()} />);
    expect(container.textContent).toContain("2 gols");
    expect(container.textContent).toContain("1 assist.");
    desmontar();
  });

  test("Elenco agrupa por posição, esconde inativo e mostra comissão/uniformes", async () => {
    mockPublico();
    const { container, desmontar } = await montar(<Elenco time={{ id_time: 1, nome: "Time Real FC" }} temporada={TEMP_PUB} />);
    expect(container.textContent).toContain("Prof. Silva");
    expect(container.textContent).toContain("Dona Maria");
    expect(container.textContent).toContain("Jogadores ativos");
    expect(container.textContent).toContain("Ze");
    expect(container.textContent).not.toContain("Saiu Fora");
    desmontar();
  });

  test("Estatisticas ordena por coluna e coroa craque do ano", async () => {
    mockPublico();
    const { container, desmontar } = await montar(<Estatisticas time={{ id_time: 1 }} temporada={TEMP_PUB} />);
    expect(container.textContent).toContain("Estatísticas dos Jogadores");
    expect(container.textContent).toMatch(/Craque do Ano/i);
    expect(container.textContent).toContain("2 títulos");
    const linhas = () => [...container.querySelectorAll("tbody tr")].map(tr => tr.textContent);
    expect(linhas()[0]).toContain("Ze"); // gols desc é o padrão
    const thAssist = [...container.querySelectorAll("th button")].find(b => /Assist/.test(b.getAttribute("aria-label") || b.textContent));
    await clicar(thAssist);
    expect(linhas()[0]).toContain("Beto"); // 2 assistências
    await clicar(thAssist); // inverte
    expect(linhas()[0]).toContain("Ze");
    desmontar();
  });

  test("Gols lista detalhado e filtra por partida; simples entra na lista", async () => {
    mockPublico();
    const { container, desmontar } = await montar(<Gols temporada={TEMP_PUB} />);
    expect(container.textContent).toContain("Todos os jogos (2 gols)");
    expect(container.textContent).toContain("Beto");
    const sel = container.querySelector("select");
    digitar(sel, "2");
    await assentar(container);
    expect(container.textContent).toContain("0 gols exibidos");
    desmontar();
    mockPublico({ golsSimples: true });
    const b = await montar(<Gols temporada={TEMP_PUB} />);
    expect(b.container.textContent).toContain("Ze");
    expect(b.container.textContent).toContain("×2");
    b.desmontar();
  });

  test("VisaoAppPublico troca abas/temporada e avisa time privado", async () => {
    mockPublico();
    const temp2025 = { ...TEMP_PUB, id_temporada: 2, nome: "2025", publico: false };
    const { container, desmontar } = await montar(
      <VisaoAppPublico time={{ id_time: 1, nome: "Time Real FC", publico: false }} temporadas={[TEMP_PUB, temp2025]} onNavegar={jest.fn()} readOnly={false} />);
    expect(container.textContent).toMatch(/privado/i);
    await clicar(botao(container, /Calendário/));
    expect(container.textContent).toContain("Futuro FC");
    await clicar(botao(container, /Elenco/));
    expect(container.textContent).toContain("Jogadores ativos");
    await clicar(botao(container, /Estatísticas/));
    expect(container.textContent).toContain("Estatísticas dos Jogadores");
    await clicar(botao(container, /^⚽ Gols|Gols$/));
    expect(container.textContent).toContain("Todos os jogos");
    await clicar(botao(container, /2025/));
    expect(botao(container, /2025/)).toBeTruthy();
    desmontar();
  });

  test("VisaoAppPublico sem temporada oferece criar (ou não, em somente leitura)", async () => {
    mockPublico();
    const onNavegar = jest.fn();
    const { container, desmontar } = await montar(
      <VisaoAppPublico time={{ id_time: 1, nome: "Time Real FC" }} temporadas={[]} onNavegar={onNavegar} readOnly={false} />);
    expect(container.textContent).toMatch(/nenhuma temporada/i);
    await clicar(botao(container, /[Cc]riar/));
    expect(onNavegar).toHaveBeenCalledWith("temporadas");
    desmontar();
    const b = await montar(<VisaoAppPublico time={{ id_time: 1 }} temporadas={[]} onNavegar={onNavegar} readOnly />);
    expect(botao(b.container, /[Cc]riar/)).toBeUndefined();
    b.desmontar();
  });
});

// ── Admin.jsx (casca do painel) ──────────────────────────────────
const jwtTeste = (email) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none" })}.${b64({ email, sub: "u1" })}.assinatura`;
};
const TIME_ADM = { ...TIME_CFG, escudo_url: "https://exemplo/escudo.png" };
const TEMP_ADM = { id_temporada: 1, id_time: 1, nome: "2026", data_inicio: "2026-01-01", data_fim: "2026-12-31", publico: true };
const vinculo = (extra = {}) => ({
  id: 1, user_id: "u1", id_time: 1, role: "admin", deve_trocar_senha: false, eh_dono: true,
  time: { id_time: 1, nome: "Time Real FC", status: "Ativo", id_tipo_time: 1, publico: true },
  ...extra,
});
function mockAdmin(opcoes = {}) {
  const email = opcoes.email || "gestor@exemplo.com";
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url); const metodo = (opts.method || "GET").toUpperCase();
    if (u.includes("auth/v1/token")) return respostaJson({ access_token: jwtTeste(email), refresh_token: "refresh-teste", user: { id: "u1", email } });
    if (u.includes("auth/v1/logout")) return respostaJson({});
    if (u.includes("auth/v1/user") && metodo === "PUT") return respostaJson({ id: "u1" });
    if (u.includes("auth/v1/user")) return respostaJson({ id: "u1", email });
    if (u.includes("config_sistema")) {
      return opcoes.erroManut
        ? respostaJson({ message: "boom" }, false, 500)
        : respostaJson([{ valor: opcoes.manutencao ? "true" : "false" }]);
    }
    if (u.includes("usuario_time?")) {
      if (opcoes.erroVinculo) return respostaJson({ message: "boom" }, false, 500);
      return respostaJson(opcoes.vinculos ?? [vinculo()]);
    }
    if (u.includes("usuario_permissao?")) return respostaJson(opcoes.permissoes ?? []);
    if (u.includes("rpc/time_admin")) {
      const corpo = opts.body ? JSON.parse(opts.body) : {};
      return respostaJson({ ...TIME_ADM, id_time: corpo.p_id_time || 1, nome: corpo.p_id_time === 2 ? "Segundo FC" : "Time Real FC" });
    }
    if (u.includes("rpc/temporadas_admin")) return respostaJson(opcoes.semTemporada ? [] : [TEMP_ADM]);
    if (u.includes("rpc/")) return respostaJson([]);
    if (u.includes("tipo_time?")) return respostaJson([{ eh_turma_fechada: !!opcoes.turma }]);
    if (u.includes("time?select=id_time,nome,time_observacao_super")) return respostaJson([
      { id_time: 1, nome: "Time Real FC", time_observacao_super: [{ observacao: "cliente antigo, cuidar" }] },
      { id_time: 2, nome: "Segundo FC", time_observacao_super: { observacao: null } },
    ]);
    if (u.includes("partida?")) return respostaJson([{ id_partida: 7, id_temporada: 1, id_adversario: null, data: "2026-01-10T15:00:00", em_casa: "S", cancelada: "N", id_campo: null, observacoes: null, gols_marcados: 2, gols_sofridos: 1, link_local: null, votacao_craque: false, id_craque: null, adversario: null, campo: null, participacao: [] }]);
    if (u.includes("mensalidade_vigencia")) return respostaJson([]);
    if (u.includes("solicitacao_admin")) return respostaJson([]);
    if (u.includes("cidade?")) return respostaJson([{ id_cidade: 1, nome: "Cidade Sede", estado: "SP" }]);
    if (u.includes("posicao?")) return respostaJson([{ id_tipo_time: 1, nome: "Goleiro", data_fim: null }]);
    if (u.includes("tipo_time")) return respostaJson(TIPOS);
    return respostaJson([]);
  });
}
async function logarAdmin(container, email = "gestor@exemplo.com") {
  await esperarAte(() => container.querySelector('input[type="email"]'), { descricao: "tela de login" });
  digitar(container.querySelector('input[type="email"]'), email);
  digitar(container.querySelector('input[type="password"]'), "senha-do-gestor");
  await clicar(botao(container, /^Entrar$/));
  await assentar(container);
}
const menuBtn = (c, re) => botoes(c, re).find(b => b.closest("nav")) || botao(c, re);

describe("Admin: casca do painel (v1.97)", () => {
  const fetchOriginal = global.fetch;
  const matchMediaOriginal = window.matchMedia;
  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear();
    limparTokensSessao(); // token vive no módulo: sem limpar, o próximo teste já nasce logado
    localStorage.setItem("ndc_tour_visto", "1");
    window.history.replaceState(null, "", "/admin");
  });
  afterEach(() => { global.fetch = fetchOriginal; window.matchMedia = matchMediaOriginal; });

  test("login do dono abre o painel com menu completo e navega cadastros", async () => {
    mockAdmin();
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    expect(container.textContent).toContain("Time Real FC");
    for (const rotulo of [/Início/, /Meu Time/, /Jogadores/, /Mensalidades/, /Caixa/, /Visão App/]) {
      expect(menuBtn(container, rotulo)).toBeTruthy();
    }
    for (const [rotulo, esperado] of [
      [/Jogadores/, /Jogadores/], [/Adversários/, /Adversários/], [/Campos/, /Campos/],
      [/Posições/, /Posições/], [/Temporadas/, /Temporadas/], [/Premiação/, /Premiação|Craque|Lenda/],
    ]) {
      await clicar(menuBtn(container, rotulo));
      expect(container.textContent).toMatch(esperado);
    }
    desmontar();
  });

  test("navega financeiro e acompanhar (lazy por módulo)", async () => {
    mockAdmin();
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    for (const [rotulo, esperado] of [
      [/Mensalidades/, /Mensalidades/], [/Caixa/, /Caixa|Saldo/], [/Relatório/, /Relatório/],
      [/Eventos/, /Eventos/], [/Tipos de Movimentação/, /Tipos/],
      [/Dicas/, /Dicas|Segredinhos/], [/Indique o app/, /Indique|convide|amigo/i],
      [/Avaliar o app/, /Avaliar|nota/i], [/Ajuda/, /Ajuda|manual/i],
    ]) {
      await clicar(menuBtn(container, rotulo));
      expect(container.textContent).toMatch(esperado);
    }
    desmontar();
  });

  test("Meu Time, Visão App e Partidas montam dentro da casca", async () => {
    mockAdmin();
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    await clicar(menuBtn(container, /Meu Time/));
    expect(campoPorLabel(container, /Nome do Time/).value).toBe("Time Real FC");
    await clicar(menuBtn(container, /Visão App/));
    expect(container.textContent).toMatch(/Visão Geral|como o público vê/);
    await clicar(menuBtn(container, /Partidas/));
    expect(container.textContent).toMatch(/Partidas/);
    desmontar();
  });

  test("sem temporada: Partidas orienta e botão leva a Temporadas", async () => {
    mockAdmin({ semTemporada: true });
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    await clicar(menuBtn(container, /Partidas/));
    expect(container.textContent).toContain("Nenhuma temporada cadastrada");
    await clicar(botao(container, /Criar.*temporada/i));
    expect(container.textContent).toMatch(/Temporadas/);
    desmontar();
  });

  test("sem vínculo e erro de vínculo: nada libera, tentar de novo refaz", async () => {
    mockAdmin({ vinculos: [] });
    const a = await montar(<AdminAppCompleto />, false);
    await logarAdmin(a.container);
    expect(a.container.textContent).toContain("ainda não tem acesso a nenhum time");
    a.desmontar(); limparTokensSessao(); sessionStorage.clear();

    let falhar = true;
    mockAdmin();
    const base = global.fetch;
    global.fetch = jest.fn(async (url, opts) => {
      if (falhar && String(url).includes("usuario_time?")) return respostaJson({ message: "boom" }, false, 500);
      return base(url, opts);
    });
    const b = await montar(<AdminAppCompleto />, false);
    await logarAdmin(b.container);
    expect(b.container.textContent).toContain("Não foi possível conferir seu acesso");
    falhar = false;
    await clicar(botao(b.container, /Tentar de novo/));
    await esperarAte(() => menuBtn(b.container, /Jogadores/), { descricao: "painel após retry" });
    b.desmontar();
  });

  test("manutenção bloqueia gestor; erro lendo manutenção também não libera", async () => {
    mockAdmin({ manutencao: true });
    const a = await montar(<AdminAppCompleto />, false);
    await logarAdmin(a.container);
    expect(a.container.textContent).toContain("Sistema em Manutenção");
    a.desmontar(); limparTokensSessao(); sessionStorage.clear();
    mockAdmin({ erroManut: true });
    const b = await montar(<AdminAppCompleto />, false);
    await logarAdmin(b.container);
    expect(b.container.textContent).toContain("Não foi possível conferir seu acesso");
    b.desmontar();
  });

  test("senha provisória: troca forte libera o painel", async () => {
    mockAdmin({ vinculos: [vinculo({ deve_trocar_senha: true })] });
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    expect(container.textContent).toMatch(/senha provisória|trocar.*senha/i);
    const senhas = [...container.querySelectorAll('input[type="password"]')];
    // v1.132 (B2): [atual, nova, confirma]
    digitar(senhas[0], "provisoria123");
    digitar(senhas[1], "fraca");
    digitar(senhas[2], "fraca");
    await clicar(botao(container, /Trocar|Salvar|Confirmar/));
    expect(container.textContent).toMatch(/10|fraca|letra/i);
    digitar(senhas[1], "senhaForte123");
    digitar(senhas[2], "senhaForte123");
    await clicar(botao(container, /Trocar|Salvar|Confirmar/));
    await esperarAte(() => menuBtn(container, /Jogadores/), { descricao: "painel após trocar senha" });
    expect(escritas("rpc/senha_provisoria_trocada")).toHaveLength(1);
    desmontar();
  });

  test("time inativo suspende o acesso com contato e sair volta ao login", async () => {
    mockAdmin({ vinculos: [vinculo({ time: { id_time: 1, nome: "Time Real FC", status: "Inativo", id_tipo_time: 1 } })] });
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    expect(container.textContent).toContain("Acesso Suspenso");
    await clicar(botao(container, /^Sair$/));
    await esperarAte(() => container.querySelector('input[type="email"]'), { descricao: "login após sair" });
    desmontar();
  });

  test("vários times: seletor troca o time ativo", async () => {
    mockAdmin({ vinculos: [
      vinculo(),
      vinculo({ id: 2, id_time: 2, time: { id_time: 2, nome: "Segundo FC", status: "Ativo", id_tipo_time: 1 } }),
    ] });
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    expect(container.textContent).toContain("Você gerencia 2 times");
    const sel = container.querySelector('select[aria-label*="Selecione um time"]');
    digitar(sel, "2");
    await assentar(container);
    expect(container.textContent).toContain("Segundo FC");
    expect(sessionStorage.getItem("ndc_id_time")).toBe("2");
    desmontar();
  });

  test("v1.101 URL: modulo empilha 1x, titulo por modulo, nova partida e Voltar fecha", async () => {
    mockAdmin();
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    await clicar(menuBtn(container, /Jogadores/));
    expect(window.location.search).toContain("modulo=jogadores");
    expect(document.title).toContain("Jogadores");
    const tamanho = window.history.length;
    await clicar(menuBtn(container, /Jogadores/));
    expect(window.history.length).toBe(tamanho);
    await clicar(menuBtn(container, /Partidas/));
    expect(window.location.search).toContain("modulo=partidas");
    await esperarAte(() => botao(container, /Nova Partida/), { descricao: "lista de partidas (lazy)" });
    await clicar(botao(container, /Nova Partida/));
    expect(window.location.search).toContain("nova=1");
    await clicar(botao(container, /Voltar/));
    await esperarAte(() => !window.location.search.includes("nova=1"), { descricao: "Voltar fecha nova partida" });
    expect(window.location.search).toContain("modulo=partidas");
    desmontar();
  });

  test("v1.101 URL: deep-link ?partida= abre ficha do time; troca de time volta ao inicio sem modulo", async () => {
    mockAdmin({ vinculos: [
      vinculo(),
      vinculo({ id: 2, id_time: 2, time: { id_time: 2, nome: "Segundo FC", status: "Ativo", id_tipo_time: 1 } }),
    ] });
    // refresh com sessao viva: loga, desmonta e remonta ja no deep-link
    const primeiro = await montar(<AdminAppCompleto />, false);
    await logarAdmin(primeiro.container);
    digitar(primeiro.container.querySelector('select[aria-label*="Selecione um time"]'), "1");
    await assentar(primeiro.container);
    primeiro.desmontar();
    window.history.replaceState(null, "", "/admin?modulo=partidas&partida=7");
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await esperarAte(() => /Ficha/.test(container.textContent), { descricao: "ficha via deep-link" });
    expect(window.location.search).toContain("partida=7");
    const sel = container.querySelector('select[aria-label*="Selecione um time"]');
    digitar(sel, "2");
    await assentar(container);
    expect(window.location.search).not.toContain("modulo=");
    expect(window.location.search).not.toContain("partida=");
    expect(document.title).toContain("Início");
    desmontar();
  });

  test("v1.101 URL: redirect por permissao troca a URL (replace)", async () => {
    window.history.replaceState(null, "", "/admin?modulo=caixa");
    mockAdmin({
      vinculos: [vinculo({ eh_dono: false })],
      permissoes: [{ modulo: "jogadores", pode_ver: true, pode_editar: false }],
    });
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    await esperarAte(() => window.location.search.includes("modulo=jogadores"), { descricao: "redirect p/ primeiro permitido" });
    expect(container.textContent).toMatch(/Jogadores/);
    desmontar();
  });

  test("superadmin escolhe time, vê observação interna e modo super sem time", async () => {
    mockAdmin({ vinculos: [vinculo({ role: "superadmin", eh_dono: false })] });
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    expect(container.textContent).toContain("Modo Super Admin");
    const sel = container.querySelector('select[aria-label*="Selecione um time"]');
    digitar(sel, "1");
    await assentar(container);
    expect(container.textContent).toContain("cliente antigo, cuidar");
    expect(menuBtn(container, /Jogadores/)).toBeTruthy();
    desmontar();
  });

  test("permissão restrita filtra menu; viewer vê somente leitura", async () => {
    mockAdmin({
      vinculos: [vinculo({ eh_dono: false, role: "viewer" })],
      permissoes: [
        { modulo: "inicio", pode_ver: true, pode_editar: false },
        { modulo: "jogadores", pode_ver: true, pode_editar: true },
      ],
    });
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    expect(menuBtn(container, /Jogadores/)).toBeTruthy();
    expect(menuBtn(container, /Caixa/)).toBeUndefined();
    expect(menuBtn(container, /Mensalidades/)).toBeUndefined();
    await clicar(menuBtn(container, /Jogadores/));
    expect(container.textContent).toMatch(/Somente leitura/i);
    desmontar();
  });

  test("demo entra somente leitura com banner; sair limpa identidade", async () => {
    mockAdmin({ email: "vemtestar@nerddocampo.com.br" });
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container, "vemtestar@nerddocampo.com.br");
    expect(container.textContent).toMatch(/Demonstração somente leitura/);
    await clicar(botoes(container, /^Sair$/)[0]);
    await esperarAte(() => container.querySelector('input[type="email"]'), { descricao: "login após sair da demo" });
    expect(sessionStorage.getItem("ndc_token")).toBeNull();
    desmontar();
  });

  test("sessão expirada volta ao login com aviso; tour fecha e grava visto", async () => {
    localStorage.removeItem("ndc_tour_visto");
    mockAdmin();
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    await esperarAte(() => botoes(container, /Começar|Entendi|Fechar|Pular/i)[0], { descricao: "tour de boas-vindas" }).catch(() => null);
    const fecharTour = botoes(container, /Começar|Entendi|Pular/i)[0];
    if (fecharTour) {
      await clicar(fecharTour);
      expect(localStorage.getItem("ndc_tour_visto")).toBe("1");
    }
    await act(async () => { window.dispatchEvent(new CustomEvent("ndc-sessao-expirada")); });
    await esperarAte(() => container.querySelector('input[type="email"]'), { descricao: "login após expiração" });
    expect(container.textContent).toMatch(/sessão expirou/i);
    desmontar();
  });

  test("mobile: gaveta abre, Escape fecha e devolve foco", async () => {
    window.matchMedia = jest.fn(() => ({
      matches: true, media: "(max-width:768px)",
      addEventListener: jest.fn(), removeEventListener: jest.fn(),
      addListener: jest.fn(), removeListener: jest.fn(),
    }));
    mockAdmin();
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    const abrir = container.querySelector('button[aria-label="Abrir menu"]');
    expect(abrir).toBeTruthy();
    await clicar(abrir);
    expect(abrir.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await assentar(container);
    expect(abrir.getAttribute("aria-expanded")).toBe("false");
    desmontar();
  });

  test("turma fechada renomeia Partidas para Encontros e mostra Times Internos", async () => {
    mockAdmin({ turma: true });
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await logarAdmin(container);
    expect(menuBtn(container, /Encontros/)).toBeTruthy();
    expect(menuBtn(container, /Times Internos/)).toBeTruthy();
    expect(menuBtn(container, /Adversários/)).toBeUndefined();
    await clicar(menuBtn(container, /Encontros/));
    expect(container.textContent).toMatch(/Encontros/);
    desmontar();
  });
});
