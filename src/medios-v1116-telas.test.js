/**
 * v1.116 frente TELAS (auditoria v1.115 telas):
 * M-T2 toast de erro do Super, M-T3 steppers da premiacao com nome
 * acessivel i18n, B-T1 C.loss, B-T2 avatar AA, B-T3 vazio
 * Craque/Confirmar, B-T4 foco no passo novo, B-T6 rotulos,
 * B-T7 toque denso sem deformar, B-T8 exigirLinhas nos upserts,
 * B-T9 alterarStatus com try/catch.
 * Fora desta versao (registrado): B-T5 guarda do modal x imagem e
 * B-T10 borda de campo (identidade visual).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";
import Craque from "./Craque";
import Confirmar from "./Confirmar";
import { PaginaPremiacao } from "./admin/acompanhar";
import { _corAvatar } from "./admin/compartilhado";
import { assentar, esperarAte } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const respostaJson = (corpo, ok = true, status = 200) => ({
  ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo,
});
const botaoPorTexto = (c, texto) =>
  [...c.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
async function montar(elemento, comIdioma = true) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(comIdioma ? <IdiomaProvider>{elemento}</IdiomaProvider> : elemento);
  });
  await assentar(container);
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
function contrasteComBranco(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  const lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return 1.05 / (lum + 0.05);
}

describe("v1.116 telas varredura", () => {
  test("M-T2/B-T9: nenhum erro/validacao do Super sem tipo error; alterarStatus trata", () => {
    const super_ = ler("src/Super.jsx");
    const suspeitas = super_.split("\n").filter((l) =>
      /show\(\s*"(Erro[: ]|Informe o nome da posição|Descrição obrigatória|Nada para exportar)/.test(l)
      || /show\(`Já existe/.test(l));
    expect(suspeitas.length).toBeGreaterThan(10);
    for (const linha of suspeitas) expect(linha).toContain('"error"');
    const alterar = super_.slice(super_.indexOf("async function alterarStatus(t)"));
    expect(alterar.slice(0, 400)).toContain("try {");
    expect(alterar.slice(0, 400)).toContain('"error"');
  });

  test("B-T1/B-T2: sem #ff6b66 e todo avatar passa AA com branco", () => {
    const acompanhar = ler("src/admin/acompanhar.jsx");
    expect(acompanhar).not.toContain("#ff6b66");
    expect((acompanhar.match(/color:C\.loss/g) || []).length).toBeGreaterThanOrEqual(3);
    const cores = new Set();
    for (let i = 0; i < 500; i++) cores.add(_corAvatar("Jogador " + i));
    expect(cores.size).toBe(8);
    for (const cor of cores) expect(contrasteComBranco(cor)).toBeGreaterThanOrEqual(4.5);
  });

  test("B-T6/B-T7: aria-pressed, aria-label, htmlFor/id e toque denso", () => {
    expect(ler("src/App.jsx")).toContain("aria-pressed={ativo}");
    expect(ler("src/Super.jsx")).toContain("aria-label={`Selecionar ${t.nome} para dar baixa`}");
    const cadastros = ler("src/admin/cadastros.jsx");
    expect(cadastros).toContain('htmlFor="timesint-cor"');
    expect(cadastros).toContain('id="timesint-cor"');
    const index = ler("public/index.html");
    expect(index).toContain("button.ndc-stepper-btn::after");
    expect(index).toContain("button.ndc-toggle-denso::after");
    expect(ler("src/admin/jogos.jsx")).toContain('className="ndc-toggle-denso"');
  });

  test("B-T8: upserts citados conferem linha atingida com return=representation", () => {
    const casos = [
      ["src/admin/acompanhar.jsx", "premiacao_config?on_conflict=id_time"],
      ["src/admin/cadastros.jsx", "jogador_contato?on_conflict=id_jogador"],
      ["src/admin/cadastros.jsx", "jogador_dados_privados?on_conflict=id_jogador"],
      ["src/admin/cadastros.jsx", "jogador_mensalidade_vigencia?on_conflict="],
      ["src/admin/configuracao.jsx", "mensalidade_vigencia?on_conflict=id_time"],
    ];
    for (const [arquivo, trecho] of casos) {
      const texto = ler(arquivo);
      const i = texto.indexOf(trecho);
      expect(i).toBeGreaterThan(-1);
      const janela = texto.slice(Math.max(0, i - 80), i + 420);
      expect(janela).toContain("exigirLinhas(await sb(");
      expect(janela).toContain("resolution=merge-duplicates,return=representation");
    }
  });

  test("M-T3/B-T3/B-T4: chaves novas com paridade e placeholders nos 3 idiomas", () => {
    const chaves = [
      "premio.diminuir_peso", "premio.aumentar_peso", "premio.valor_peso",
      "premio.diminuir_minimo", "premio.aumentar_minimo", "premio.valor_minimo",
      "craque.sem_elegiveis", "confirmar.sem_jogadores", "confirmar.quem_e_voce",
    ];
    const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const chave of chaves) {
      expect(PT[chave]).toBeTruthy();
      expect(vars(EN[chave])).toEqual(vars(PT[chave]));
      expect(vars(ES[chave])).toEqual(vars(PT[chave]));
    }
  });
});

describe("v1.116 telas renderizado", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; localStorage.clear(); });

  test("M-T3/B-T7/B-T8: steppers rotulados, valor vivo e upsert sem linha vira erro", async () => {
    const show = jest.fn();
    global.fetch = jest.fn(async (url, opts) => {
      const u = String(url);
      if (u.includes("premiacao_config") && opts?.method === "POST") return respostaJson([]);
      if (u.includes("premiacao_config")) return respostaJson([]);
      if (u.includes("vw_premiacao_base")) return respostaJson([
        { id_temporada: 1, id_jogador: 1, jogos: 9, gols: 3, cartoes: 4, amarelos: 4, vermelhos: 0, vitorias: 3, assistencias: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: null, aproveitamento_pct: 60, craque_titulos: 1 },
      ]);
      return respostaJson([]);
    });
    const { container, desmontar } = await montar(
      <PaginaPremiacao idTime={1} temporada={{ id_temporada: 1, nome: "2026" }}
        ehTurmaFechada={false} show={show} readOnly={false} />);
    await esperarAte(() => container.querySelector(".ndc-stepper-btn"));
    const botoes = [...container.querySelectorAll(".ndc-stepper-btn")];
    expect(botoes).toHaveLength(14); // 6 categorias + minimo, pares -/+
    const rotulos = botoes.map((b) => b.getAttribute("aria-label"));
    expect(rotulos.every(Boolean)).toBe(true);
    expect(new Set(rotulos).size).toBe(rotulos.length);
    expect(rotulos.some((r) => r.includes(PT["premio.craque.nome"]))).toBe(true);
    const valores = [...container.querySelectorAll('[role="status"][aria-label]')];
    expect(valores.length).toBeGreaterThanOrEqual(7);
    // Cavalo do Ano na cor da paleta (C.loss #FF9E94)
    const cavalo = [...container.querySelectorAll("div")]
      .find((d) => d.textContent.includes(PT["premio.cavalo_titulo"]) && d.style.color);
    expect(cavalo.style.color).toBe("rgb(255, 158, 148)");
    // Aumentar o peso do Craque atualiza rotulo e valor acessivel.
    const aumentar = botoes.find((b) => b.getAttribute("aria-label").startsWith("Aumentar")
      && b.getAttribute("aria-label").includes(PT["premio.craque.nome"]));
    aumentar.focus();
    await act(async () => { aumentar.click(); });
    expect(aumentar.getAttribute("aria-label")).toContain("6");
    expect(document.activeElement).toBe(aumentar); // nao remonta: foco fica
    // Salvar com zero linhas: erro, nunca "configuracao salva".
    await act(async () => { botaoPorTexto(container, PT["premio.salvar_config"]).click(); });
    await esperarAte(() => show.mock.calls.length > 0);
    expect(show).toHaveBeenCalledWith(PT["premio.erro_salvar"], "error");
    expect(show).not.toHaveBeenCalledWith(PT["premio.config_salva"]);
    desmontar();
  });

  test("B-T3 Craque: elegiveis vazio explica em vez de tela muda", async () => {
    window.history.replaceState(null, "", "/craque?t=v1116");
    global.fetch = jest.fn(async (url) => String(url).includes("rpc/craque_dados")
      ? respostaJson({ estado: "aberta", jogo: { titulo: "Time x Rival", data: "2026-12-20", tipo: "partida" }, elegiveis: [] })
      : respostaJson({}));
    const { container, desmontar } = await montar(<Craque />, false);
    await esperarAte(() => container.textContent.includes(PT["craque.sem_elegiveis"]));
    desmontar();
  });

  test("B-T4 Craque: sucesso recebe o foco", async () => {
    window.history.replaceState(null, "", "/craque?t=v1116b");
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      if (u.includes("rpc/craque_dados")) return respostaJson({
        estado: "aberta",
        jogo: { titulo: "Time x Rival", data: "2026-12-20", tipo: "partida" },
        elegiveis: [
          { id_jogador: 1, nome: "Ana Um", apelido: null, camisa: 10, foto_url: null },
          { id_jogador: 2, nome: "Bia Dois", apelido: null, camisa: 5, foto_url: null },
        ],
      });
      return respostaJson({});
    });
    const { container, desmontar } = await montar(<Craque />, false);
    await esperarAte(() => botaoPorTexto(container, "Ana Um"));
    await act(async () => { botaoPorTexto(container, "Ana Um").click(); });
    await act(async () => { botaoPorTexto(container, "Bia Dois").click(); });
    await act(async () => { botaoPorTexto(container, PT["craque.confirmar_voto"].replace("🏆 ", "")).click(); });
    await esperarAte(() => container.textContent.includes(PT["craque.registrado"]));
    expect(document.activeElement.textContent).toContain(PT["craque.registrado"]);
    desmontar();
  });

  test("B-T3/B-T4 Confirmar: vazio explicado, foco no passo 2, voltar e sucesso", async () => {
    window.history.replaceState(null, "", "/confirmar?t=v1116");
    let jogadores = [];
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      if (u.includes("rpc/confirmacao_dados")) return respostaJson({
        tipo: "partida",
        info: { titulo: "Partida vs Rival", quando: "2999-01-01T15:00:00", nome_time: "Time Real" },
        jogadores, confirmacoes: [],
      });
      return respostaJson({});
    });
    const vazio = await montar(<Confirmar />, false);
    await esperarAte(() => vazio.container.textContent.includes(PT["confirmar.sem_jogadores"]));
    expect(vazio.container.textContent).toContain(PT["confirmar.sou_convidado"].replace("+ ", ""));
    vazio.desmontar();

    jogadores = [{ id_jogador: 1, nome: "Ana Um", apelido: null, data_fim: null }];
    const { container, desmontar } = await montar(<Confirmar />, false);
    await esperarAte(() => botaoPorTexto(container, "Ana Um"));
    await act(async () => { botaoPorTexto(container, "Ana Um").click(); });
    await esperarAte(() => document.activeElement?.textContent === "Ana Um");
    await act(async () => { botaoPorTexto(container, PT["confirmar.voltar"]).click(); });
    await esperarAte(() => document.activeElement?.textContent === PT["confirmar.quem_e_voce"]);
    await act(async () => { botaoPorTexto(container, "Ana Um").click(); });
    await act(async () => { botaoPorTexto(container, PT["confirmar.vou"]).click(); });
    await act(async () => { botaoPorTexto(container, PT["confirmar.confirmar"]).click(); });
    await esperarAte(() => container.textContent.includes(PT["confirmar.registrada"]));
    // v1.129 Md8: foco na confirmacao de sucesso, nao no passo 1
    await esperarAte(() => document.activeElement?.textContent === PT["confirmar.registrada"]);
    desmontar();
  });
});
