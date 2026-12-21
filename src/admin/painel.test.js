/**
 * Smoke de render do PAINEL (v1.90): jogos, caixa, relatorio,
 * mensalidades e visao publica com fetch mockado (padrao
 * entradas.test.js). Comportamento: lista renderiza dado real,
 * calendario publico abre ficha por teclado e "procurando
 * adversario" so aparece no jogo futuro sem placar.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IdiomaProvider } from "../i18n";
import { ListaPartidas } from "./jogos";
import { CrudCaixa, RelatorioFinanceiro } from "./financeiro";
import { CrudMensalidades } from "./mensalidades";
import { Calendario, VisaoGeral, Gols } from "./publico";
import { assentar } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
const dia = (delta) => {
  const d = new Date(); d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T15:00:00`;
};
const PARTIDAS = [
  { id_partida: 1, id_temporada: 1, id_adversario: null, data: dia(-7), em_casa: "S", cancelada: "N", id_campo: null, observacoes: null, gols_marcados: 2, gols_sofridos: 1, adversario: null, campo: null, participacao: [] },
  { id_partida: 2, id_temporada: 1, id_adversario: null, data: dia(7), em_casa: "N", cancelada: "N", id_campo: null, observacoes: null, gols_marcados: null, gols_sofridos: null, adversario: null, campo: null, participacao: [] },
  { id_partida: 3, id_temporada: 1, id_adversario: 9, data: dia(-14), em_casa: "S", cancelada: "N", id_campo: 1, observacoes: null, gols_marcados: 0, gols_sofridos: 0, adversario: { nome: "Rival FC" }, campo: { nome: "Campo Central" }, participacao: [] },
];
const TIME = { id_time: 1, nome: "Time Real FC", valor_mensalidade: 50, saldo_inicial: 100, cobranca_desde_ano: 2020, cobranca_desde_mes: 1, id_tipo_time: 1, id_subtipo: null, id_campo: 1 };
const MOVS = [
  { id_movimento: 1, id_time: 1, id_tipo_movimento: 1, natureza: "receita", valor: 200, data_movimento: dia(-3).slice(0, 10), observacao: "Mensalidades", origem: "manual", tipo_movimento: { descricao: "Mensalidade" }, evento: null, partida: null, encontro: null },
  { id_movimento: 2, id_time: 1, id_tipo_movimento: 2, natureza: "despesa", valor: 50, data_movimento: dia(-2).slice(0, 10), observacao: "Arbitragem", origem: "manual", tipo_movimento: { descricao: "Arbitragem" }, evento: null, partida: null, encontro: null },
];
function mockFetch() {
  global.fetch = jest.fn(async (url) => {
    const u = String(url);
    if (u.includes("rpc/time_admin")) return respostaJson(TIME);
    if (u.includes("rpc/temporadas_admin")) return respostaJson([{ id_temporada: 1, nome: "2026", data_inicio: "2026-01-01", data_fim: "2026-12-31", id_time: 1 }]);
    if (u.includes("rpc/")) return respostaJson([]);
    if (u.includes("movimento_caixa")) return respostaJson(MOVS);
    if (u.includes("tipo_movimento")) return respostaJson([
      { id_tipo_movimento: 1, id_time: 1, descricao: "Mensalidade", natureza: "receita", status: "Ativo" },
      { id_tipo_movimento: 2, id_time: 1, descricao: "Arbitragem", natureza: "despesa", status: "Ativo" },
    ]);
    if (u.includes("mensalidade_vigencia") || u.includes("jogador_mensalidade_vigencia")) return respostaJson([]);
    if (u.includes("mensalidade?")) return respostaJson([]);
    if (u.includes("jogador?")) return respostaJson([
      { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: null, data_inicio: "2020-01-01", data_fim: null, id_time: 1, id_posicao: 1, posicao: { nome: "Ataque" } },
    ]);
    if (u.includes("vw_") || u.includes("participacao?") || u.includes("encontro")) return respostaJson([]);
    if (u.includes("partida?")) return respostaJson(PARTIDAS);
    if (u.includes("/time?")) return respostaJson([TIME]);
    return respostaJson([]);
  });
}
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const TEMPORADA = { id_temporada: 1, id_time: 1, nome: "2026" };

describe("painel renderiza com dado (v1.90)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => mockFetch());
  afterEach(() => { global.fetch = fetchOriginal; });

  test("jogos: lista partidas e procurando so no futuro", async () => {
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={() => {}} onNova={() => {}} adversarios={[]} campos={[]} show={() => {}} />
    );
    expect(container.textContent).toContain("Pendentes (1)");
    expect(container.textContent).toContain("Procurando adversário");
    desmontar();
  });

  test("caixa: saldo atual soma receita menos despesa mais inicial", async () => {
    const { container, desmontar } = await montar(<CrudCaixa idTime={1} show={() => {}} readOnly={false} />);
    expect(container.textContent).toContain("Saldo Atual");
    expect(container.textContent).toMatch(/250/);
    expect(container.textContent).toContain("Arbitragem");
    desmontar();
  });

  test("relatorio financeiro renderiza totais", async () => {
    const { container, desmontar } = await montar(<RelatorioFinanceiro idTime={1} show={() => {}} />);
    expect(container.textContent).toContain("Relatório Financeiro");
    expect(container.textContent).toMatch(/200/);
    desmontar();
  });

  test("mensalidades: jogador aparece como nao pago do mes", async () => {
    const { container, desmontar } = await montar(<CrudMensalidades idTime={1} show={() => {}} readOnly={false} />);
    expect(container.textContent).toContain("Ze");
    desmontar();
  });

  test("publico calendario: jogado sem adversario nao procura; Enter abre ficha", async () => {
    const { container, desmontar } = await montar(<Calendario temporada={TEMPORADA} />);
    // filtro inicial = pendentes: futuro sem adversario procura
    expect(container.textContent).toContain("Procurando adversário");
    const botoes = [...container.querySelectorAll("button")];
    const jogados = botoes.find(b => /Jogados/.test(b.textContent));
    await act(async () => { jogados.click(); });
    expect(container.textContent).not.toContain("Procurando adversário");
    expect(container.textContent).toContain("Adversário não informado");
    expect(container.textContent).toContain("Rival FC");
    const linha = container.querySelector('tr[role="button"]');
    expect(linha).not.toBeNull();
    expect(linha.getAttribute("tabindex")).toBe("0");
    await act(async () => {
      linha.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await act(async () => {});
    expect(container.textContent).toContain("Voltar");
    desmontar();
  });

  test("publico visao geral e gols renderizam", async () => {
    const a = await montar(<VisaoGeral temporada={TEMPORADA} />);
    expect(a.container.textContent).toContain("Adversário não informado");
    expect(a.container.textContent).toContain("Último Jogo");
    a.desmontar();
    const b = await montar(<Gols temporada={TEMPORADA} />);
    // seletor so tem jogados: sem adversario = nao informado
    expect(b.container.textContent).toContain("Adversário não informado");
    expect(b.container.textContent).not.toContain("A definir");
    b.desmontar();
  });
});
