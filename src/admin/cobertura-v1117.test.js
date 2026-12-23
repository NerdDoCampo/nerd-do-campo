/**
 * v1.117 (auditoria v1.115 cruzamento M4): acompanhar era o modulo
 * mais fraco (74/56/65/82) com a trava congelando a fraqueza.
 * Testes reais dos ramos que faltavam: inicio de turma fechada
 * configurada (proximo/ultimo encontro, checklist recolhido,
 * avaliar), inicio tradicional sem proxima partida e com placar
 * pendente, premiacao de turma fechada (rodizio/lavagem/cavalo),
 * tour, indique (compartilhar/copiar) e dicas da turma.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IdiomaProvider } from "../i18n";
import PT from "../i18n/pt";
import {
  PaginaInicio, PaginaPremiacao, PaginaIndique, PaginaDicas,
  TourBoasVindas, EscolherModoGol,
} from "./acompanhar";
import { assentar, esperarAte } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
const respostaJson = (corpo, ok = true, status = 200) => ({
  ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo,
});
const botaoPorTexto = (c, texto) =>
  [...c.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container);
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const dia = (delta) => {
  const d = new Date(); d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T15:00:00`;
};
const jogadores = (n) => Array.from({ length: n }, (_, i) => ({
  id_jogador: i + 1, nome: `Jogador ${i + 1}`, apelido: null, data_fim: null,
}));
const TEMPORADA = { id_temporada: 1, id_time: 1, nome: "2026", data_inicio: "2026-01-01", data_fim: "2099-12-31" };

describe("v1.117 cobertura acompanhar (M4)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  test("inicio turma fechada configurada: proximo/ultimo encontro, checklist e avaliar", async () => {
    global.fetch = jest.fn(async () => respostaJson([]));
    const onNavegar = jest.fn();
    const dados = {
      carregando: false, erroLeitura: false, cidades: [], campos: [],
      posicoes: [], adversarios: [], jogadores: jogadores(10),
      temporadas: [TEMPORADA], partidas: [], ehTurmaFechada: true,
      timesInternos: [{ id_time_interno: 1 }, { id_time_interno: 2 }],
      encontros: [
        { id_encontro: 1, data: dia(-7), status: "ok" },
        { id_encontro: 2, data: dia(7), status: "ok" },
      ],
    };
    const { container, desmontar } = await montar(
      <PaginaInicio dados={dados} onNavegar={onNavegar} idTime={1}
        time={{ id_time: 1, modo_gol: "detalhado" }} show={() => {}}
        onModoGolDefinido={() => {}} readOnly={false} />);
    expect(container.textContent).toContain(PT["inicio.proximo_encontro"]);
    expect(container.textContent).toContain(PT["inicio.ultimo_encontro"]);
    expect(container.textContent).toContain(PT["inicio.rever_etapas"]);
    await act(async () => { botaoPorTexto(container, PT["inicio.abrir_encontro"]).click(); });
    expect(onNavegar).toHaveBeenCalledWith("partidas");
    await act(async () => { botaoPorTexto(container, PT["inicio.avaliar_app"]).click(); });
    expect(onNavegar).toHaveBeenCalledWith("avaliar");
    desmontar();
  });

  test("inicio turma sem encontro futuro mostra agenda vazia de encontro", async () => {
    global.fetch = jest.fn(async () => respostaJson([]));
    const dados = {
      carregando: false, erroLeitura: false, cidades: [], campos: [],
      posicoes: [], adversarios: [], jogadores: jogadores(10),
      temporadas: [TEMPORADA], partidas: [], ehTurmaFechada: true,
      timesInternos: [{ id_time_interno: 1 }, { id_time_interno: 2 }],
      encontros: [{ id_encontro: 1, data: dia(-7), status: "ok" }],
    };
    const { container, desmontar } = await montar(
      <PaginaInicio dados={dados} onNavegar={() => {}} idTime={1}
        time={{ id_time: 1, modo_gol: "detalhado" }} show={() => {}}
        onModoGolDefinido={() => {}} readOnly={false} />);
    expect(container.textContent).toContain(PT["inicio.nenhum_encontro"]);
    expect(container.textContent).toContain(PT["inicio.registrar_encontro"]);
    desmontar();
  });

  test("inicio tradicional: sem proxima, placar pendente e ultimo resultado empate", async () => {
    const hoje = new Date();
    global.fetch = jest.fn(async (url) => String(url).includes("aniversariantes")
      ? respostaJson([{ id_jogador: 1, nome: "Aniversariante", apelido: "Ani",
          camisa: 9, foto_url: null, dia: hoje.getDate(), mes: hoje.getMonth() + 1 }])
      : respostaJson([]));
    const onNavegar = jest.fn();
    const dados = {
      carregando: false, erroLeitura: false, cidades: [],
      campos: [{ id_campo: 1 }], posicoes: [],
      adversarios: [{ id_adversario: 1 }], jogadores: jogadores(6),
      temporadas: [TEMPORADA], ehTurmaFechada: false, timesInternos: [], encontros: [],
      partidas: [
        { id_partida: 1, data: dia(-14), cancelada: "N", gols_marcados: 2, gols_sofridos: 2, adversario: { nome: "Rival FC" } },
        { id_partida: 2, data: dia(-7), cancelada: "N", gols_marcados: null, gols_sofridos: null, adversario: { nome: "Outro FC" } },
      ],
    };
    const { container, desmontar } = await montar(
      <PaginaInicio dados={dados} onNavegar={onNavegar} idTime={1}
        time={{ id_time: 1, modo_gol: "simples" }} show={() => {}}
        onModoGolDefinido={() => {}} readOnly={false} />);
    await esperarAte(() => container.textContent.includes("Ani"));
    expect(container.textContent).toContain(PT["inicio.nenhuma_partida"]);
    expect(container.textContent).toContain("1 partida sem placar lançado");
    expect(container.textContent).toContain("2 × 2");
    expect(container.textContent).toContain(PT["inicio.empate"]);
    await act(async () => { botaoPorTexto(container, "sem placar").click(); });
    expect(onNavegar).toHaveBeenCalledWith("partidas");
    desmontar();
  });

  test("inicio carregando e erro de leitura nao viram checklist zerado", async () => {
    global.fetch = jest.fn(async () => respostaJson([]));
    const base = { cidades: [], campos: [], posicoes: [], adversarios: [],
      jogadores: [], temporadas: [], partidas: [], ehTurmaFechada: false,
      timesInternos: [], encontros: [] };
    const carregando = await montar(
      <PaginaInicio dados={{ ...base, carregando: true }} onNavegar={() => {}}
        idTime={1} time={null} show={() => {}} onModoGolDefinido={() => {}} readOnly={false} />);
    expect(carregando.container.textContent).not.toContain(PT["menu.jogadores"]);
    carregando.desmontar();
    const onRetry = jest.fn();
    const erro = await montar(
      <PaginaInicio dados={{ ...base, carregando: false, erroLeitura: true, onRetry }}
        onNavegar={() => {}} idTime={1} time={null} show={() => {}}
        onModoGolDefinido={() => {}} readOnly={false} />);
    expect(erro.container.querySelector('[role="alert"]')).toBeTruthy();
    erro.desmontar();
  });

  test("premiacao turma fechada: rodizio, lavagem, cavalo e categoria aberta", async () => {
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      if (u.includes("premiacao_config")) return respostaJson([{
        id_time: 1, peso_craque: 5, peso_artilheiro: 4, peso_garcom: 3,
        peso_assiduidade: 2, peso_fairplay: 1, peso_aproveitamento: 2,
        peso_rodizio: 3, peso_lavagem: 2, minimo_jogos: 2 }]);
      if (u.includes("vw_premiacao_base")) return respostaJson([
        { id_temporada: 1, id_jogador: 1, jogos: 9, gols: 5, cartoes: 6, amarelos: 5,
          vermelhos: 1, vitorias: 4, assistencias: 2, nome: "Ze Craque", apelido: "Ze",
          camisa: 10, foto_url: null, aproveitamento_pct: 70, craque_titulos: 2 },
        { id_temporada: 1, id_jogador: 2, jogos: 8, gols: 1, cartoes: 0, amarelos: 0,
          vermelhos: 0, vitorias: 3, assistencias: 4, nome: "Bia Dois", apelido: null,
          camisa: 5, foto_url: null, aproveitamento_pct: 50, craque_titulos: 0 },
      ]);
      if (u.includes("vw_premiacao_rodizio")) return respostaJson([
        { id_jogador: 1, id_temporada: 1, vitorias_internas: 6, jogos_internos: 9 },
        { id_jogador: 2, id_temporada: 1, vitorias_internas: 2, jogos_internos: 8 }]);
      if (u.includes("vw_premiacao_lavagem")) return respostaJson([
        { id_jogador: 2, id_temporada: 1, lavagens: 4 }]);
      if (u.includes("vw_turma_jogador")) return respostaJson([]);
      return respostaJson([]);
    });
    const { container, desmontar } = await montar(
      <PaginaPremiacao idTime={1} temporada={TEMPORADA} ehTurmaFechada
        show={() => {}} readOnly={false} onPendenteSemSalvar={() => {}} />);
    await esperarAte(() => container.textContent.includes(PT["premio.lenda_titulo"]));
    expect(container.textContent).toContain(PT["premio.rodizio.nome"]);
    expect(container.textContent).toContain(PT["premio.lavagem.nome"]);
    expect(container.textContent).toContain(PT["premio.cavalo_titulo"]);
    // abrir a categoria rodizio mostra o ranking dela
    const cabecalho = [...container.querySelectorAll("button")]
      .filter((b) => b.textContent.includes(PT["premio.rodizio.nome"])).at(-1);
    await act(async () => { cabecalho.click(); });
    await esperarAte(() => container.textContent.includes("vitórias"));
    desmontar();
  });

  test("tour turma: avancar ate o fim e comecar navega", async () => {
    const onFechar = jest.fn(); const onIr = jest.fn();
    const { container, desmontar } = await montar(
      <TourBoasVindas ehTurmaFechada onFechar={onFechar} onIr={onIr} />);
    await act(async () => { botaoPorTexto(container, PT["tour.proximo"]).click(); });
    await act(async () => { botaoPorTexto(container, PT["tour.proximo"]).click(); });
    await act(async () => { botaoPorTexto(container, PT["tour.comecar"]).click(); });
    expect(onFechar).toHaveBeenCalled();
    expect(onIr).toHaveBeenCalledWith("inicio");
    desmontar();
  });

  test("escolher modo gol: hover, definir simples e erro ao salvar", async () => {
    const show = jest.fn(); const onDefinido = jest.fn();
    global.fetch = jest.fn(async (url, opts) =>
      respostaJson([{ id_time: 1 }]));
    const ok = await montar(
      <EscolherModoGol idTime={1} time={{ id_time: 1, modo_gol: null }}
        show={show} onDefinido={onDefinido} readOnly={false} />);
    const opcoes = [...ok.container.querySelectorAll("button")];
    expect(opcoes.length).toBeGreaterThanOrEqual(2);
    await act(async () => {
      opcoes[0].dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      opcoes[0].dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    });
    await act(async () => { opcoes[0].click(); });
    await esperarAte(() => onDefinido.mock.calls.length === 1);
    ok.desmontar();

    global.fetch = jest.fn(async () => respostaJson({ message: "boom" }, false, 500));
    const showErro = jest.fn();
    const erro = await montar(
      <EscolherModoGol idTime={1} time={{ id_time: 1, modo_gol: null }}
        show={showErro} onDefinido={() => {}} readOnly={false} />);
    await act(async () => { erro.container.querySelectorAll("button")[1].click(); });
    await esperarAte(() => showErro.mock.calls.some((c) => c[1] === "error"));
    erro.desmontar();
  });

  test("indique: compartilhar sem share copia o link; com share usa o nativo", async () => {
    const show = jest.fn();
    const writeText = jest.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    const { container, desmontar } = await montar(<PaginaIndique show={show} />);
    await act(async () => { botaoPorTexto(container, "Compartilhar").click(); });
    await esperarAte(() => writeText.mock.calls.length === 1);
    expect(writeText).toHaveBeenCalledWith("https://nerddocampo.com.br");
    expect(show).toHaveBeenCalledWith(PT["indique.link_copiado"], "success");
    desmontar();

    const share = jest.fn(async () => {});
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    const segundo = await montar(<PaginaIndique show={show} />);
    await act(async () => { botaoPorTexto(segundo.container, "Compartilhar").click(); });
    await esperarAte(() => share.mock.calls.length === 1);
    segundo.desmontar();
  });

  test("dicas da turma fechada incluem as dicas proprias", async () => {
    const { container, desmontar } = await montar(<PaginaDicas ehTurmaFechada />);
    expect(container.textContent).toContain(PT["dicas.voce_sabia"]);
    expect(container.textContent.length).toBeGreaterThan(200);
    desmontar();
  });
});
