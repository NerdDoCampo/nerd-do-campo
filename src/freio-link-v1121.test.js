/**
 * v1.121 (auditoria v1.118, 3a de 3): freio de rajada por link,
 * token_hash sem SELECT (B6), contrato de resposta e E2E RLS na
 * trava. Renderizado: erro muitas_respostas vira mensagem nos
 * dois links. Fonte: delta/front/CI amarrados.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import Confirmar from "./Confirmar";
import Craque from "./Craque";
import { assentar } from "./espera-teste";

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
  await act(async () => { root.render(elemento); });
  await assentar(container);
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const botao = (c, re) => [...c.querySelectorAll("button")]
  .find((b) => re.test(b.textContent));
async function clicar(el) {
  expect(el).toBeTruthy();
  await act(async () => { el.click(); });
  await assentar(document.body);
}

describe("v1.121 freio de link + B6 + contrato de resposta + trava RLS", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; });

  test("Confirmar: muitas_respostas pede aguardar um minuto", async () => {
    window.history.replaceState(null, "", "/confirmar?t=tok121");
    localStorage.clear();
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      if (u.includes("rpc/confirmacao_dados")) return respostaJson({
        tipo: "partida",
        info: { titulo: "Partida", nome_time: "Time", quando: "2099-12-20T14:00:00", local: null, descricao: null },
        jogadores: [{ id_jogador: 1, nome: "Ze", apelido: "Ze" }],
        confirmacoes: [],
      });
      if (u.includes("rpc/confirmacao_responder")) {
        return respostaJson({ erro: "muitas_respostas" });
      }
      return respostaJson([]);
    });
    const { container, desmontar } = await montar(<Confirmar />);
    await clicar(botao(container, /Ze/));
    await clicar(botao(container, /Vou/));
    await clicar(botao(container, /^Confirmar$/));
    expect(container.textContent).toContain("Aguarde um minuto");
    desmontar();
  });

  test("Craque: muitas_respostas pede aguardar um minuto", async () => {
    window.history.replaceState(null, "", "/craque?t=tok121");
    localStorage.clear();
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      if (u.includes("rpc/craque_dados")) return respostaJson({
        tipo: "partida", estado: "aberta", id_craque: null,
        jogo: { tipo: "partida", data: "2099-12-20", titulo: "Partida" },
        elegiveis: [
          { id_jogador: 1, nome: "Ze", apelido: "Ze", camisa: "1", foto_url: null },
          { id_jogador: 2, nome: "Beto", apelido: "Beto", camisa: "2", foto_url: null },
        ],
      });
      if (u.includes("rpc/craque_votar")) {
        return respostaJson({ erro: "muitas_respostas" });
      }
      return respostaJson([]);
    });
    const { container, desmontar } = await montar(<Craque />);
    await clicar(botao(container, /Ze/));
    await clicar(botao(container, /Beto/));
    await clicar(botao(container, /Confirmar meu voto/i));
    expect(container.textContent).toContain("Aguarde um minuto");
    desmontar();
  });

  test("delta: freio 60/min nas RPCs e token_hash sem SELECT", () => {
    const sql = ler("docs/banco/v1121-freio-link-token-hash.sql.txt");
    expect(sql).toContain("freio_contador");
    expect(sql.split("muitas_respostas").length - 1).toBeGreaterThanOrEqual(2);
    expect(sql).toContain("revoke select (token_hash) on public.link_confirmacao");
    expect(sql).toContain("revoke select (token_hash) on public.link_craque");
    expect(sql).toContain("grant select (id_link, tipo, id_ref, id_time, expira_em, criado_em)");
    expect(sql).not.toContain("grant select (token_hash)");
    const cadeia = JSON.parse(ler("docs/banco/cadeia.json")).cadeia;
    expect(cadeia).toContain("v1121-freio-link-token-hash.sql.txt"); // v1.122 entrou depois
  });

  test("front grava link so com select=id_link (nunca le token_hash)", () => {
    const jogos = ler("src/admin/jogos.jsx");
    const escritas = jogos.split("\n").filter((l) =>
      /api\.(post|patch|delete)\(`?"?link_(confirmacao|craque)/.test(l)
      || l.includes("api.delete(`link_"));
    expect(escritas.length).toBeGreaterThanOrEqual(8);
    for (const linha of escritas) {
      expect(linha).toContain("select=id_link");
    }
    expect(jogos).not.toContain("select=token_hash");
  });

  test("contrato de resposta e trava RLS ligados no CI", () => {
    const ci = ler(".github/workflows/ci.yml");
    expect(ci).toContain("validar-resposta.test.py");
    expect(ci).toContain("e2e-rls-dev:");
    expect(ci).toContain("scripts/e2e-rls-dev.py");
    expect(ler("scripts/ensaiar-sql.sh")).toContain("fixture-resposta.sql.txt");
    expect(ler("scripts/ensaiar-sql.sh")).toContain("validar-resposta.py");
    expect(ler("scripts/trava-deploy.mjs")).toContain('"e2e-rls-dev"');
    const contrato = JSON.parse(ler("scripts/contrato-resposta.json"));
    expect(Object.keys(contrato)).toContain("confirmacao_dados");
    expect(Object.keys(contrato)).toContain("craque_dados");
  });
});
