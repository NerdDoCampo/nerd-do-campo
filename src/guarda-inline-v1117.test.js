/**
 * v1.117 (auditoria v1.115 telas M-T1): guarda de sair sem salvar
 * cobre formulario inline -- pesos da premiacao (com selo de previa
 * nao salva no ranking), cabecalho do encontro (inclusive novo e o
 * Voltar da ficha) e avaliar. Mesma guarda unica do Admin: pendencia
 * sobe pelo onPendenteSemSalvar, beforeunload arma/desarma e salvar
 * limpa. Varredura garante a fiacao no Admin (modulo/time/Voltar/Sair).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";
import { PaginaPremiacao, PaginaAvaliar } from "./admin/acompanhar";
import { FichaEncontro } from "./admin/encontros";
import { assentar, esperarAte } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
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
function digitar(input, valor) {
  const proto = input.tagName === "TEXTAREA"
    ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
const antesDeSair = () => {
  const e = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};
const TEMPORADA = { id_temporada: 1, id_time: 1, nome: "2026" };

describe("v1.117 guarda inline (M-T1)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  test("fiacao: Admin conhece premiacao/encontro/avaliar na guarda unica", () => {
    const admin = ler("src/Admin.jsx");
    for (const trecho of [
      "premiacao: false, encontro: false, avaliar: false",
      't("premio.sair_sem_salvar")',
      't("encontro.sair_sem_salvar")',
      't("avaliar.sair_sem_salvar")',
      "encontro: pend",
      "premiacao: pend",
      "avaliar: pend",
      "pendPop.premiacao || pendPop.encontro || pendPop.avaliar",
    ]) expect(admin).toContain(trecho);
    // chaves novas nos 3 idiomas, sem placeholder divergente
    for (const chave of ["premio.sair_sem_salvar", "encontro.sair_sem_salvar",
      "avaliar.sair_sem_salvar", "premio.previa_nao_salva"]) {
      expect(PT[chave]).toBeTruthy();
      expect(EN[chave]).toBeTruthy();
      expect(ES[chave]).toBeTruthy();
    }
  });

  test("premiacao: peso editado marca pendencia, selo de previa e beforeunload; salvar limpa", async () => {
    const show = jest.fn();
    const pendente = jest.fn();
    let configSalva = [];
    global.fetch = jest.fn(async (url, opts) => {
      const u = String(url);
      if (u.includes("premiacao_config") && opts?.method === "POST") {
        configSalva = [{ id_time: 1, peso_craque: 6, peso_artilheiro: 4, peso_garcom: 3,
          peso_assiduidade: 2, peso_fairplay: 1, peso_aproveitamento: 2,
          peso_rodizio: 0, peso_lavagem: 0, minimo_jogos: 5 }];
        return respostaJson(configSalva);
      }
      if (u.includes("premiacao_config")) return respostaJson(configSalva);
      if (u.includes("vw_premiacao_base")) return respostaJson([
        { id_temporada: 1, id_jogador: 1, jogos: 9, gols: 3, cartoes: 0, amarelos: 0,
          vermelhos: 0, vitorias: 3, assistencias: 1, nome: "Ze Craque", apelido: "Ze",
          camisa: 10, foto_url: null, aproveitamento_pct: 60, craque_titulos: 1 },
      ]);
      return respostaJson([]);
    });
    const { container, desmontar } = await montar(
      <PaginaPremiacao idTime={1} temporada={TEMPORADA} ehTurmaFechada={false}
        show={show} readOnly={false} onPendenteSemSalvar={pendente} />);
    await esperarAte(() => container.querySelector(".ndc-stepper-btn"));
    expect(pendente).toHaveBeenLastCalledWith(false);
    expect(container.textContent).not.toContain(PT["premio.previa_nao_salva"]);
    expect(antesDeSair()).toBe(false);

    const aumentar = [...container.querySelectorAll(".ndc-stepper-btn")]
      .find((b) => b.getAttribute("aria-label").startsWith("Aumentar")
        && b.getAttribute("aria-label").includes(PT["premio.craque.nome"]));
    await act(async () => { aumentar.click(); });
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === true);
    // ranking recalculado com peso nao salvo aparece como previa, nao como fato
    expect(container.textContent).toContain(PT["premio.previa_nao_salva"]);
    expect(container.textContent).toContain(PT["config.alteracoes_nao_salvas"]);
    expect(antesDeSair()).toBe(true);

    // voltar o peso ao salvo limpa a pendencia sem precisar salvar
    const diminuir = [...container.querySelectorAll(".ndc-stepper-btn")]
      .find((b) => b.getAttribute("aria-label").startsWith("Diminuir")
        && b.getAttribute("aria-label").includes(PT["premio.craque.nome"]));
    await act(async () => { diminuir.click(); });
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === false);
    expect(container.textContent).not.toContain(PT["premio.previa_nao_salva"]);

    // editar de novo e salvar: pendencia limpa e selo some
    await act(async () => { aumentar.click(); });
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === true);
    await act(async () => { botaoPorTexto(container, PT["premio.salvar_config"]).click(); });
    await esperarAte(() => show.mock.calls.some((c) => c[0] === PT["premio.config_salva"]));
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === false);
    expect(container.textContent).not.toContain(PT["premio.previa_nao_salva"]);
    expect(antesDeSair()).toBe(false);
    desmontar();
    expect(pendente).toHaveBeenLastCalledWith(false);
  });

  test("premiacao somente leitura nao marca pendencia", async () => {
    const pendente = jest.fn();
    global.fetch = jest.fn(async (url) => String(url).includes("vw_premiacao_base")
      ? respostaJson([]) : respostaJson([]));
    const { container, desmontar } = await montar(
      <PaginaPremiacao idTime={1} temporada={TEMPORADA} ehTurmaFechada={false}
        show={() => {}} readOnly onPendenteSemSalvar={pendente} />);
    await esperarAte(() => container.querySelector(".ndc-stepper-btn"));
    expect(pendente.mock.calls.every((c) => c[0] === false)).toBe(true);
    expect(container.textContent).not.toContain(PT["premio.previa_nao_salva"]);
    desmontar();
  });

  test("encontro novo: digitar marca pendencia, Voltar confirma, salvar limpa", async () => {
    const show = jest.fn();
    const pendente = jest.fn();
    const onVoltar = jest.fn();
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      if (u.includes("rpc/salvar_encontro_transacional")) return respostaJson({ ok: true, id_encontro: 7 });
      if (u.includes("rpc/")) return respostaJson([]);
      if (u.includes("/time?")) return respostaJson([{ id_time: 1, nome: "Turma", id_tipo_time: 1, id_subtipo: null }]);
      return respostaJson([]);
    });
    const { container, desmontar } = await montar(
      <FichaEncontro idTime={1} temporada={TEMPORADA} encontro={null} show={show}
        readOnly={false} onVoltar={onVoltar} onPendenteSemSalvar={pendente} />);
    await esperarAte(() => container.querySelector('input[type="date"]'));
    expect(pendente).toHaveBeenLastCalledWith(false);

    digitar(container.querySelector('input[type="date"]'), "2026-12-30");
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === true);
    expect(container.textContent).toContain(PT["config.alteracoes_nao_salvas"]);
    expect(antesDeSair()).toBe(true);

    // Voltar com pendencia pergunta; continuar editando mantem a ficha
    await act(async () => { botaoPorTexto(container, PT["comum.voltar"]).click(); });
    await esperarAte(() => document.body.textContent.includes(PT["encontro.sair_sem_salvar"]));
    expect(onVoltar).not.toHaveBeenCalled();
    await act(async () => { botaoPorTexto(document.body, PT["comum.cancelar"]).click(); });
    await assentar(container);
    expect(onVoltar).not.toHaveBeenCalled();

    // salvar o cabecalho limpa a pendencia e o Voltar sai direto
    await act(async () => { botaoPorTexto(container, PT["encontro.criar_encontro"]).click(); });
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === false);
    expect(antesDeSair()).toBe(false);
    await act(async () => { botaoPorTexto(container, PT["comum.voltar"]).click(); });
    await esperarAte(() => onVoltar.mock.calls.length === 1);
    desmontar();
  });

  test("encontro existente: editar observacao marca, desfazer limpa, descartar no Voltar sai", async () => {
    const pendente = jest.fn();
    const onVoltar = jest.fn();
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      if (u.includes("/time?")) return respostaJson([{ id_time: 1, nome: "Turma", id_tipo_time: 1, id_subtipo: null }]);
      return respostaJson([]);
    });
    const encontro = { id_encontro: 3, id_temporada: 1, data: "2026-12-20T15:00:00",
      id_campo: null, observacao: "original", id_responsavel_lavagem: null, link_local: null };
    const { container, desmontar } = await montar(
      <FichaEncontro idTime={1} temporada={TEMPORADA} encontro={encontro} show={() => {}}
        readOnly={false} onVoltar={onVoltar} onPendenteSemSalvar={pendente} />);
    const obs = await esperarAte(() =>
      [...container.querySelectorAll("input")].find((i) => i.value === "original"));
    expect(pendente).toHaveBeenLastCalledWith(false);
    digitar(obs, "mudou");
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === true);
    digitar(obs, "original");
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === false);
    digitar(obs, "mudou de novo");
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === true);
    await act(async () => { botaoPorTexto(container, PT["comum.voltar"]).click(); });
    await esperarAte(() => document.body.textContent.includes(PT["encontro.sair_sem_salvar"]));
    await act(async () => { botaoPorTexto(document.body, PT["comum.descartar"]).click(); });
    await esperarAte(() => onVoltar.mock.calls.length === 1);
    desmontar();
    expect(pendente).toHaveBeenLastCalledWith(false);
  });

  test("avaliar: nota/texto sem enviar marca pendencia; enviar limpa", async () => {
    const pendente = jest.fn();
    global.fetch = jest.fn(async () => respostaJson([{ id: 1 }]));
    const { container, desmontar } = await montar(
      <PaginaAvaliar idTime={1} meusTimes={[]} session={{ user: { id: "u1" } }}
        show={() => {}} onEnviado={() => {}} readOnly={false}
        onPendenteSemSalvar={pendente} />);
    await esperarAte(() => container.querySelector("textarea"));
    expect(pendente).toHaveBeenLastCalledWith(false);
    digitar(container.querySelector("textarea"), "muito bom");
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === true);
    expect(container.textContent).toContain(PT["config.alteracoes_nao_salvas"]);
    expect(antesDeSair()).toBe(true);
    const estrela5 = container.querySelector('[data-estrela="5"]');
    await act(async () => { estrela5.click(); });
    await act(async () => { botaoPorTexto(container, PT["avaliar.enviar"]).click(); });
    await esperarAte(() => container.textContent.includes(PT["avaliar.enviada"]));
    await esperarAte(() => pendente.mock.calls.at(-1)?.[0] === false);
    expect(antesDeSair()).toBe(false);
    desmontar();
  });
});
