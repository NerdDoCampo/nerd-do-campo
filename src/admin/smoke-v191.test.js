/**
 * Smoke de render v1.91: cadastros, acompanhar, configuracao, eventos,
 * encontros, login Admin/Super e FichaPartida com fetch mockado.
 * Comportamento: cada tela renderiza dado real (nao so "nao quebra") e
 * jogo jogado sem adversario nao diz "procurando" na lista nem na ficha,
 * mantendo o botao de definir adversario.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IdiomaProvider } from "../i18n";
import { CrudJogadores, CrudAdversarios, CrudCampos, CrudTemporadas, CrudPosicoes, CrudTimesInternos } from "./cadastros";
import { PaginaInicio, PaginaPremiacao, PaginaAjuda, PaginaIndique } from "./acompanhar";
import { ConfigTime } from "./configuracao";
import { CrudEventos } from "./eventos";
import { ListaEncontros } from "./encontros";
import { ListaPartidas, FichaPartida } from "./jogos";
import AdminAppCompleto from "../Admin";
import SuperApp from "../Super";
import { assentar } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
const dia = (delta) => {
  const d = new Date(); d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T15:00:00`;
};
const TIME = {
  id_time: 1, nome: "Time Real FC", escudo_url: null, id_campo: 1, id_cidade_sede: 1,
  id_tipo_time: 1, id_subtipo: null, valor_mensalidade: 50, saldo_inicial: 0,
  cobranca_desde_ano: 2020, cobranca_desde_mes: 1, publico: true, status: "Ativo",
  cidade: { nome: "Cidade Sede", estado: "SP", latitude: -23.5, longitude: -46.6 },
  modo_gol: "detalhado", raio_busca_km: 50, numero_titulares: 11,
};
const TEMPORADA = { id_temporada: 1, id_time: 1, nome: "2026", data_inicio: "2026-01-01", data_fim: "2026-12-31" };
const JOGADOR = { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: null, data_inicio: "2020-01-01", data_fim: null, id_time: 1, id_posicao: 1, posicao: { nome: "Ataque", ordem: 9, id_posicao_pai: null } };
const PARTIDA_JOGADA = { id_partida: 1, id_temporada: 1, id_adversario: null, data: dia(-7), em_casa: "S", cancelada: "N", id_campo: 1, observacoes: null, gols_marcados: 2, gols_sofridos: 1, adversario: null, campo: { nome: "Campo Central" }, participacao: [] };
const PARTIDA_FUTURA = { id_partida: 2, id_temporada: 1, id_adversario: null, data: dia(7), em_casa: "N", cancelada: "N", id_campo: null, observacoes: null, gols_marcados: null, gols_sofridos: null, adversario: null, campo: null, participacao: [] };

function mockFetch() {
  global.fetch = jest.fn(async (url) => {
    const u = String(url);
    if (u.includes("rpc/time_admin")) return respostaJson(TIME);
    if (u.includes("rpc/temporadas_admin")) return respostaJson([TEMPORADA]);
    if (u.includes("rpc/links_confirmacao")) return respostaJson([]);
    if (u.includes("rpc/")) return respostaJson([]);
    if (u.includes("config_sistema")) return respostaJson([{ valor: "true" }]);
    if (u.includes("jogador_mensalidade_vigencia") || u.includes("mensalidade_vigencia")) return respostaJson([]);
    if (u.includes("jogador?")) return respostaJson([JOGADOR]);
    if (u.includes("adversario?")) return respostaJson([{ id_adversario: 9, nome: "Rival FC", id_campo: 1, id_cidade: 1, data_fim: null, id_time: 1, campo: { nome: "Campo Central" }, cidade: { nome: "Cidade Sede", estado: "SP" } }]);
    if (u.includes("campo?")) return respostaJson([{ id_campo: 1, nome: "Campo Central", endereco: "Rua Um, 10", id_cidade: 1, data_fim: null, observacoes: null, id_time: 1, link_local: null, cidade: { nome: "Cidade Sede", estado: "SP" } }]);
    if (u.includes("cidade?")) return respostaJson([{ id_cidade: 1, nome: "Cidade Sede", estado: "SP" }]);
    if (u.includes("posicao?")) return respostaJson([{ id_posicao: 1, nome: "Ataque", descricao: null, ordem: 9, id_posicao_pai: null, data_fim: null, observacoes: null, id_tipo_time: 1 }]);
    if (u.includes("tipo_time?")) return respostaJson([{ id_tipo_time: 1, descricao: "Futebol de Campo", status: "Ativo", numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45, permite_acrescimos: true, eh_turma_fechada: false }]);
    if (u.includes("time_interno?")) return respostaJson([{ id_time_interno: 1, id_time: 1, nome: "Azul", cor: "#00f", data_inicio: "2026-01-01", data_fim: null, observacao: null }]);
    if (u.includes("evento_vendedor")) return respostaJson([]);
    if (u.includes("evento?")) return respostaJson([{ id_evento: 1, id_time: 1, id_temporada: 1, nome: "Rifa da Camisa", data_evento: dia(10).slice(0, 10), meta: 1000, modo: "venda", status: "aberto", eh_financeiro: true, controla_venda: true, valor_unitario: 10, temporada: { nome: "2026" } }]);
    if (u.includes("encontro?")) return respostaJson([{ id_encontro: 1, id_temporada: 1, data: dia(-3), id_campo: 1, status: "ok", observacao: null, campo: { nome: "Campo Central" }, encontro_jogo: [{ count: 2 }] }]);
    if (u.includes("premiacao_config")) return respostaJson([]);
    if (u.includes("vw_premiacao_base")) return respostaJson([{ id_temporada: 1, id_jogador: 1, jogos: 5, gols: 3, cartoes: 0, amarelos: 0, vermelhos: 0, vitorias: 3, assistencias: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: null, aproveitamento_pct: 60, craque_titulos: 1 }]);
    if (u.includes("partida?")) return respostaJson([PARTIDA_JOGADA, PARTIDA_FUTURA]);
    if (u.includes("participacao?") || u.includes("gol?") || u.includes("vw_")) return respostaJson([]);
    if (u.includes("/time?")) return respostaJson([TIME]);
    return respostaJson([]);
  });
}
async function montar(elemento, comIdioma = true) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(comIdioma ? <IdiomaProvider>{elemento}</IdiomaProvider> : elemento); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const show = () => {};

describe("smoke v1.91 modulos do painel", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/"); /* v1.101 URL limpa por teste */ mockFetch(); sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("cadastros: jogadores, adversarios, campos, temporadas, posicoes, times internos", async () => {
    const casos = [
      [<CrudJogadores idTime={1} show={show} readOnly={false} />, "Ze"],
      [<CrudAdversarios idTime={1} show={show} readOnly={false} />, "Rival FC"],
      [<CrudCampos idTime={1} show={show} readOnly={false} />, "Campo Central"],
      [<CrudTemporadas idTime={1} show={show} readOnly={false} ehTurmaFechada={false} onMudou={show} />, "2026"],
      [<CrudPosicoes idTime={1} show={show} readOnly={false} />, "Ataque"],
      [<CrudTimesInternos idTime={1} show={show} readOnly={false} />, "Azul"],
    ];
    for (const [el, esperado] of casos) {
      const { container, desmontar } = await montar(el);
      expect(container.textContent).toContain(esperado);
      desmontar();
    }
  });

  test("acompanhar: inicio, premiacao, ajuda e indique", async () => {
    const dados = {
      carregando: false, erroLeitura: false, cidades: [], campos: [{ id_campo: 1 }],
      posicoes: [], adversarios: [], jogadores: [JOGADOR], temporadas: [TEMPORADA],
      partidas: [PARTIDA_FUTURA], ehTurmaFechada: false, timesInternos: [], encontros: [],
    };
    const inicio = await montar(<PaginaInicio dados={dados} onNavegar={show} idTime={1} time={TIME} show={show} onModoGolDefinido={show} readOnly={false} />);
    expect(inicio.container.textContent.length).toBeGreaterThan(50);
    inicio.desmontar();
    const premio = await montar(<PaginaPremiacao idTime={1} temporada={TEMPORADA} ehTurmaFechada={false} show={show} readOnly={false} />);
    expect(premio.container.textContent).toContain("Ze");
    premio.desmontar();
    const ajuda = await montar(<PaginaAjuda />);
    expect(ajuda.container.textContent).toMatch(/manual/i);
    ajuda.desmontar();
    const indique = await montar(<PaginaIndique show={show} />);
    expect(indique.container.textContent.length).toBeGreaterThan(30);
    indique.desmontar();
  });

  test("configuracao do time renderiza com o nome do time", async () => {
    const { container, desmontar } = await montar(<ConfigTime idTime={1} show={show} readOnly={false} />);
    const inputs = [...container.querySelectorAll("input")].map(i => i.value);
    expect(inputs.join(" ")).toContain("Time Real FC");
    desmontar();
  });

  test("eventos e encontros listam dado real", async () => {
    const ev = await montar(<CrudEventos idTime={1} show={show} readOnly={false} />);
    expect(ev.container.textContent).toContain("Rifa da Camisa");
    ev.desmontar();
    const en = await montar(<ListaEncontros idTime={1} temporada={TEMPORADA} show={show} readOnly={false} />);
    expect(en.container.textContent).toContain("Campo Central");
    en.desmontar();
  });

  test("login Admin e login Super renderizam sem sessao", async () => {
    const adm = await montar(<AdminAppCompleto />, false);
    expect(adm.container.querySelector('input[type="password"], input[type="email"]')).not.toBeNull();
    adm.desmontar();
    const sup = await montar(<SuperApp />, false);
    expect(sup.container.textContent).toMatch(/Super/i);
    expect(sup.container.querySelector('input[type="password"]')).not.toBeNull();
    sup.desmontar();
  });

  test("jogos lista: filtro Jogados sem procurando, aria com nao informado (v1.91)", async () => {
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={show} onNova={show} adversarios={[]} campos={[]} show={show} />
    );
    expect(container.textContent).toContain("Procurando adversário"); // futuro pendente
    const jogados = [...container.querySelectorAll("button")].find(b => /Jogados/.test(b.textContent));
    await act(async () => { jogados.click(); });
    expect(container.textContent).not.toContain("Procurando adversário");
    expect(container.textContent).toContain("Adversário não informado");
    const linha = container.querySelector('[role="button"][aria-label]');
    expect(linha.getAttribute("aria-label")).toContain("Adversário não informado");
    desmontar();
  });

  test("FichaPartida jogada sem adversario: nao informado + botao definir (v1.91)", async () => {
    const { container, desmontar } = await montar(
      <FichaPartida partida={PARTIDA_JOGADA} onVoltar={show} readOnly={false} idTime={1} temporada={TEMPORADA} />
    );
    expect(container.textContent).toContain("Adversário não informado");
    expect(container.textContent).not.toContain("Procurando adversário");
    const definir = [...container.querySelectorAll("button")].find(b => /Definir adversário/i.test(b.textContent));
    expect(definir).toBeTruthy();
    desmontar();
  });

  test("FichaPartida futura sem adversario segue procurando + definir", async () => {
    const { container, desmontar } = await montar(
      <FichaPartida partida={PARTIDA_FUTURA} onVoltar={show} readOnly={false} idTime={1} temporada={TEMPORADA} />
    );
    expect(container.textContent).toContain("Procurando adversário");
    desmontar();
  });
});
