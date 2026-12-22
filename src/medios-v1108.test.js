/**
 * v1.108 medios da auditoria v1.107 (telas M-1/M-2 + contato):
 * - timeout de corpo em todas as copias (publico, Confirmar, Craque,
 *   Conheca, RecuperarSenha, autocadastro, Super, admin);
 * - trocar canal do contato sem salvar avisa o pai (guarda de
 *   navegacao no Admin usa esse sinal + confirmacao i18n).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { assentar } from "./espera-teste";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("timeout de corpo nas copias restantes (v1.108)", () => {
  const arquivos = [
    "src/App.jsx", "src/Confirmar.jsx", "src/Craque.jsx",
    "src/Conheca.jsx", "src/RecuperarSenha.jsx", "src/Super.jsx",
    "src/admin/compartilhado.jsx",
  ];
  test("nenhuma copia le corpo fora do fetchComTimeoutECorpo", () => {
    for (const arquivo of arquivos) {
      const texto = ler(arquivo);
      expect(texto).toContain("fetchComTimeoutECorpo");
      // fetchComTimeout( so pode ser a definicao do helper (compartilhado)
      const usos = texto.match(/fetchComTimeout\(/g) || [];
      const definicoes = texto.match(/export async function fetchComTimeout\(/g) || [];
      expect(usos.length).toBe(definicoes.length);
    }
  });

  test("guarda de navegacao do contato pendente existe e e i18n", () => {
    const admin = ler("src/Admin.jsx");
    expect(admin).toContain("podeSairSemSalvar"); // v1.109 guarda unica
    expect(admin).toContain('t("contato.sair_sem_salvar")');
    expect(admin).toContain("onPendenteSemSalvar"); // v1.109
    for (const dic of [PT, EN, ES]) {
      expect(dic["contato.sair_sem_salvar"]).toBeTruthy();
    }
  });
});

describe("trocar canal sem salvar avisa o pai (v1.108)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => {
    global.fetch = fetchOriginal;
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  test("zap -> e-mail sem salvar marca pendente (guarda arma)", async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    sessionStorage.setItem("ndc_token",
      `${b64({ alg: "none" })}.${b64({ email: "gestor@time.com", sub: "u-1" })}.assinatura`);
    const respostaJson = (corpo) => ({
      ok: true, status: 200,
      text: async () => JSON.stringify(corpo), json: async () => corpo,
    });
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      if (u.includes("usuario_time?")) {
        return respostaJson([{ role: "admin", telefone: "51999998888",
          aceita_contato: true, canal_contato: "whatsapp" }]);
      }
      return respostaJson([]);
    });
    const { ContatoAdmins } = require("./admin/configuracao");
    const onAlterado = jest.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <IdiomaProvider>
          <ContatoAdmins idTime={7} show={jest.fn()} onAlterado={onAlterado} />
        </IdiomaProvider>);
    });
    await assentar(container);
    const select = container.querySelector("select");
    expect(select).toBeTruthy();
    await act(async () => {
      select.value = "email";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await assentar(container);
    expect(container.textContent).toContain(PT["contato.nao_salvo"]);
    expect(onAlterado).toHaveBeenCalledWith(true);
    act(() => root.unmount());
    container.remove();
  });
});
