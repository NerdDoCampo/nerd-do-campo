/**
 * v1.128 (auditoria rigorosa v1.127, 1a de 3, barata): A1 idioma
 * EN/ES sem tela vazia permanente (fallback PT + aviso + retry,
 * idioma nao carregado nao salva), Md2 media de avaliacoes sem NaN
 * em pt/es, backup legado/sanidade/carimbo, helper ancestralidade,
 * varredura de segredo, baixos de banco B2/B4/B5/B8.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider, useIdioma, carregarIdioma } from "./i18n";
import { BlocoAvaliacoes } from "./App";

// Chunk EN/ES que falha ao baixar (rede ruim / 404 pos-deploy).
jest.mock("./i18n/en", () => { throw new Error("chunk falhou"); });
jest.mock("./i18n/es", () => { throw new Error("chunk falhou"); });

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const respostaJson = (corpo) => ({
  ok: true, status: 200,
  text: async () => JSON.stringify(corpo), json: async () => corpo,
});
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<IdiomaProvider>{elemento}</IdiomaProvider>);
  });
  await act(async () => {});
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}

describe("v1.128 A1 idioma sem tela vazia permanente", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  test("idioma salvo EN com chunk falhando cai no PT com aviso e retry", async () => {
    sessionStorage.setItem("nerd_idioma", "en");
    const { container, desmontar } = await montar(<div>conteudo do app</div>);
    // nao e placeholder vazio: filho renderiza + aviso com retry
    expect(container.textContent).toContain("conteudo do app");
    expect(container.textContent).toContain("Não foi possível carregar o idioma");
    const retry = [...container.querySelectorAll("button")]
      .find((b) => b.textContent.includes("Tentar de novo"));
    expect(retry).toBeTruthy();
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
    // retry com chunk ainda falhando: aviso volta, app segue visivel
    await act(async () => { retry.click(); });
    await act(async () => {});
    expect(container.textContent).toContain("conteudo do app");
    expect(container.textContent).toContain("Tentar de novo");
    desmontar();
  });

  test("trocar p/ idioma que nao carrega nao aplica nem salva", async () => {
    function Sonda() {
      const { idioma, setIdioma } = useIdioma();
      return <button onClick={() => setIdioma("es")}>idioma:{idioma}</button>;
    }
    const { container, desmontar } = await montar(<Sonda />);
    const btn = container.querySelector("button");
    await act(async () => { btn.click(); });
    await act(async () => {});
    expect(container.textContent).toContain("idioma:pt");
    expect(sessionStorage.getItem("nerd_idioma")).not.toBe("es");
    expect(localStorage.getItem("nerd_idioma")).not.toBe("es");
    expect(container.textContent).toContain("Não foi possível carregar o idioma");
    desmontar();
  });

  test("semAvisoFalha renderiza filho sem aviso; falha registrada", async () => {
    sessionStorage.setItem("nerd_idioma", "en");
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<IdiomaProvider semAvisoFalha><div>so filho</div></IdiomaProvider>);
    });
    await act(async () => {});
    expect(container.textContent).toContain("so filho");
    expect(container.textContent).not.toContain("Tentar de novo");
    expect(await carregarIdioma("xx")).toBeTruthy(); // desconhecido cai no PT
    act(() => root.unmount());
    container.remove();
  });

  test("placeholder de carregamento tem role status e prazo", () => {
    const s = ler("src/i18n.js");
    expect(s).toContain('role="status"');
    expect(s).toContain("10000");
    expect(s).toContain("setFalha(idioma)");
  });
});

describe("v1.128 Md2 media de avaliacoes sem NaN", () => {
  test("home pt: media 4,5 com estrelas e aria sem NaN", async () => {
    sessionStorage.clear();
    localStorage.clear();
    const avals = [5, 4, 5, 4].map((nota, i) => ({
      id: i + 1, nota, texto: "bom", publicar_identidade: false,
      nome_exibicao: null, nome_time: null, escudo_url: null,
      criado_em: new Date().toISOString(),
    }));
    global.fetch = jest.fn(async () => respostaJson(avals));
    const { container, desmontar } = await montar(<BlocoAvaliacoes />);
    await act(async () => {});
    expect(container.textContent).toContain("4,5");
    expect(container.textContent).not.toContain("NaN");
    expect(container.textContent).toContain("★★★★★");
    const aria = [...container.querySelectorAll('[role="img"]')]
      .map((e) => e.getAttribute("aria-label")).join(" ");
    expect(aria).not.toContain("NaN");
    desmontar();
  });

  test("conheca usa numero p/ estrela e texto localizado", () => {
    const s = ler("src/Conheca.jsx");
    expect(s).toContain("mediaNum");
    expect(s).not.toContain("Math.round(media)");
    expect(ler("src/App.jsx")).not.toContain("Math.round(media)");
  });
});

describe("v1.128 processo/banco na fonte", () => {
  test("backup: legado so formato antigo, sanidade por tabela, carimbo", () => {
    const b = ler("scripts/backup_semanal.py");
    expect(b).toContain("versao_formato >= 3");
    expect(b).toContain("TABELAS_CRITICAS");
    expect(b).toContain("referencia_semanal");
    expect(b).toContain("conferir_carimbo");
    expect(b).toContain("versao_banco ausente");
    const r = ler("scripts/ensaio-restauracao-completa.py");
    expect(r).toContain("--aceitar-versao-antiga");
    expect(r).toContain("tab < 47");
  });

  test("helper versionado com ancestralidade; CI varre segredo", () => {
    for (const alvo of ["dev", "main"]) {
      const h = ler(`scripts/push_${alvo}.py`);
      expect(h).toContain("arvores_conhecidas");
      expect(h).toContain("--aceitar-divergencia-remota");
    }
    expect(ler(".github/workflows/ci.yml"))
      .toContain("node scripts/varrer-segredos.mjs");
  });

  test("delta v1128: guarda turma, volatile, indices, tetos, carimbo", () => {
    const sql = ler("docs/banco/v1128-barata.sql.txt");
    expect(sql).toContain("t.interno=false");
    expect(sql).toContain("alter function public.confirmacao_dados(text) volatile");
    expect(sql).toContain("idx_voto_craque_votante");
    expect(sql).toContain("ck_v1128_partida_placar_teto");
    expect(sql).toContain("'versao_banco', '1.128.0'");
    expect(ler("docs/banco/cadeia.json")).toContain("v1128-barata.sql.txt");
  });
});
