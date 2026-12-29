/**
 * v1.113 parte APP/BANCO (auditoria v1.112):
 * - telas M-T2: modal de contato por e-mail ganha guarda de descarte
 *   (texto alterado pede confirmacao em overlay/Esc/Cancelar; modelo
 *   intacto fecha direto);
 * - telas M-T4: Craque permite trocar a identidade sem recarregar,
 *   com aviso, e aria-pressed e so o voto ("sou eu" no rotulo);
 * - banco M1: delta SQL exige nao-demo e sem senha provisoria em
 *   eh_admin_de_algum_time (zap) e em registrar_contato_email
 *   (e-mail, checagem por p_user_id). Parse real do SQL foi provado
 *   fora do Jest (pglast); aqui trava o conteudo do delta.
 */
import React, { act } from "react";
import fs from "fs";
import path from "path";
import { createRoot } from "react-dom/client";
import { FormularioContatoEmail } from "./contato";
import Craque from "./Craque";
import { IdiomaProvider } from "./i18n";
import { assentar, esperarAte } from "./espera-teste";
import PT from "./i18n/pt";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const botaoPorTexto = (c, texto) =>
  [...c.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
const respostaJson = (corpo, ok = true, status = 200) => ({
  ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo,
});

async function montarFormulario() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const onFechar = jest.fn();
  await act(async () => {
    root.render(
      <IdiomaProvider>
        <FormularioContatoEmail idTimeDestino={7} nomeTime="Time Destino"
          mensagemInicial="Olá! Bora marcar um amistoso?" token="tok"
          onFechar={onFechar} onSucesso={() => {}} />
      </IdiomaProvider>
    );
  });
  await assentar();
  return { container, root, onFechar };
}
async function digitar(container, texto) {
  const ta = container.querySelector("textarea");
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype, "value").set;
  await act(async () => {
    setter.call(ta, texto);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("FormularioContatoEmail guarda de descarte (M-T2)", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  test("modelo intacto: Cancelar fecha direto, sem confirmar", async () => {
    const { container, onFechar } = await montarFormulario();
    await act(async () => { botaoPorTexto(container, PT["comum.cancelar"]).click(); });
    expect(onFechar).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain(PT["contato.descartar_mensagem"]);
  });

  test("texto alterado: Cancelar pede confirmacao; continuar mantem, descartar fecha", async () => {
    const { container, onFechar } = await montarFormulario();
    await digitar(container, "Mensagem editada pelo admin, bem mais longa.");
    await act(async () => { botaoPorTexto(container, PT["comum.cancelar"]).click(); });
    expect(onFechar).not.toHaveBeenCalled();
    expect(container.textContent).toContain(PT["contato.descartar_mensagem"]);
    await act(async () => { botaoPorTexto(container, PT["comum.continuar_editando"]).click(); });
    expect(container.textContent).not.toContain(PT["contato.descartar_mensagem"]);
    expect(container.querySelector("textarea").value)
      .toBe("Mensagem editada pelo admin, bem mais longa.");
    await act(async () => { botaoPorTexto(container, PT["comum.cancelar"]).click(); });
    await act(async () => { botaoPorTexto(container, PT["comum.descartar"]).click(); });
    expect(onFechar).toHaveBeenCalledTimes(1);
  });

  test("texto alterado: Esc e overlay tambem pedem confirmacao", async () => {
    const { container, onFechar } = await montarFormulario();
    await digitar(container, "Outra mensagem editada, nao pode sumir.");
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onFechar).not.toHaveBeenCalled();
    expect(container.textContent).toContain(PT["contato.descartar_mensagem"]);
    await act(async () => { botaoPorTexto(container, PT["comum.continuar_editando"]).click(); });
    const overlay = container.querySelector("textarea").closest("div[style]").parentElement;
    await act(async () => {
      overlay.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onFechar).not.toHaveBeenCalled();
    expect(container.textContent).toContain(PT["contato.descartar_mensagem"]);
  });

  test("voltar ao texto inicial desarma a guarda", async () => {
    const { container, onFechar } = await montarFormulario();
    await digitar(container, "mexi");
    await digitar(container, "Olá! Bora marcar um amistoso?");
    await act(async () => { botaoPorTexto(container, PT["comum.cancelar"]).click(); });
    expect(onFechar).toHaveBeenCalledTimes(1);
  });
});

describe("Craque trocar identidade + aria separado (M-T4)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/craque?t=v1113"); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  test("tocou errado: aviso mostra quem e, trocar zera identidade e voto", async () => {
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      if (u.includes("rpc/craque_dados")) return respostaJson({
        estado: "aberta",
        jogo: { titulo: "Time Real x Rival", data: "2026-12-20", tipo: "partida" },
        elegiveis: [
          { id_jogador: 1, nome: "João Um", apelido: null, camisa: 10, foto_url: null },
          { id_jogador: 2, nome: "João Dois", apelido: null, camisa: 5, foto_url: null },
          { id_jogador: 3, nome: "Caio", apelido: null, camisa: null, foto_url: null },
        ],
      });
      return respostaJson({});
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(<Craque />); });
    await esperarAte(() => botaoPorTexto(container, "João Um"));

    // Identifica como João Um (errado) e vota no Caio.
    await act(async () => { botaoPorTexto(container, "João Um").click(); });
    expect(container.textContent).toContain("João Um");
    expect(container.textContent).toContain(PT["craque.nao_sou_eu"]);
    const eu = botaoPorTexto(container, "João Um");
    expect(eu.getAttribute("aria-disabled")).toBe("true");
    expect(eu.getAttribute("aria-pressed")).toBe("false"); // sou eu != voto
    expect(eu.getAttribute("aria-label")).toContain(PT["craque.voce"].trim());
    await act(async () => { botaoPorTexto(container, "Caio").click(); });
    const caio = botaoPorTexto(container, "Caio");
    expect(caio.getAttribute("aria-pressed")).toBe("true");
    expect(caio.getAttribute("aria-label")).toContain(PT["craque.seu_voto"]);

    // Trocar: identidade e voto zeram, da pra se identificar de novo.
    await act(async () => { botaoPorTexto(container, PT["craque.nao_sou_eu"]).click(); });
    expect(container.textContent).not.toContain(PT["craque.nao_sou_eu"]);
    expect(botaoPorTexto(container, "João Um").getAttribute("aria-disabled")).toBeNull();
    expect(botaoPorTexto(container, "Caio").getAttribute("aria-pressed")).toBeNull(); // v1.129 Md4: etapa sou-eu sem toggle
    await act(async () => { botaoPorTexto(container, "João Dois").click(); });
    expect(botaoPorTexto(container, "João Dois").getAttribute("aria-disabled")).toBe("true");
    expect(botaoPorTexto(container, "João Um").getAttribute("aria-disabled")).toBeNull();
    await act(async () => { root.unmount(); });
  });
});

describe("delta SQL v1.113 contato x senha provisoria (banco M1)", () => {
  const sql = ler("docs/banco/v1113-contato-senha-provisoria.sql.txt");

  test("eh_admin_de_algum_time exige nao-demo e sem senha provisoria", () => {
    const bloco = sql.slice(sql.indexOf("create or replace function public.eh_admin_de_algum_time"),
      sql.indexOf("grant execute on function public.eh_admin_de_algum_time"));
    expect(bloco).toContain("role = 'admin'");
    expect(bloco).toContain("and not public.eh_conta_demo()");
    expect(bloco).toContain("and not public.senha_provisoria_pendente()");
    expect(sql).toContain(
      "revoke all on function public.eh_admin_de_algum_time() from public, anon;");
  });

  test("registrar_contato_email barra deve_trocar_senha por p_user_id (super fora)", () => {
    expect(sql).toContain("deve_trocar_senha is true");
    expect(sql).toContain("role = 'superadmin'");
    expect(sql).toContain("lower(v_email_chamador) = 'vemtestar@nerddocampo.com.br'");
    expect(sql).toContain(
      "grant execute on function public.registrar_contato_email(uuid, integer, text)");
    expect(sql).toContain("to service_role;");
  });

  test("transacao unica e idempotente (create or replace, sem drop de dados)", () => {
    expect(sql.trim()).toMatch(/^--/);
    expect(sql).toContain("\nbegin;\n");
    expect(sql.trim().endsWith("commit;")).toBe(true);
    expect(sql.toLowerCase()).not.toContain("drop table");
    expect(sql.toLowerCase()).not.toContain("delete from public.usuario_time");
  });
});
