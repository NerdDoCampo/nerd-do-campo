/**
 * v1.119 barata (auditoria v1.118): recuperacao dupla, contato
 * enumeravel, imagem_referencias, retencao no cron, mock crypto e
 * baixos de grants/tela.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider, idiomaDoNavegador, idiomaSalvo } from "./i18n";
import { Login, hashTokenLink } from "./admin/compartilhado";
import { assentar, esperarAte } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const respostaJson = (corpo, ok = true, status = 200) => ({
  ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo,
});

describe("v1.119 barata", () => {
  test("mock crypto respeita algoritmo e vetor token->hash confere", async () => {
    // sha256("abc") conhecido; mesmo valor que o SQL produz
    // (encode(sha256(convert_to('abc','UTF8')),'hex')).
    await expect(hashTokenLink("abc")).resolves.toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const dados = Uint8Array.from("abc", (c) => c.charCodeAt(0));
    const sha512 = await crypto.subtle.digest("SHA-512", dados);
    expect(sha512.byteLength).toBe(64);
    await expect(crypto.subtle.digest("MD5", dados)).rejects.toThrow();
  });

  test("idioma do navegador na primeira visita", () => {
    const original = Object.getOwnPropertyDescriptor(window.navigator, "language");
    const definir = (v) => Object.defineProperty(window.navigator, "language",
      { value: v, configurable: true });
    definir("en-US"); expect(idiomaDoNavegador()).toBe("en");
    definir("es-AR"); expect(idiomaDoNavegador()).toBe("es");
    definir("fr-FR"); expect(idiomaDoNavegador()).toBe("pt");
    sessionStorage.clear(); localStorage.clear();
    definir("en-US"); expect(idiomaSalvo()).toBe("en");
    localStorage.setItem("nerd_idioma", "es");
    expect(idiomaSalvo()).toBe("es");
    localStorage.clear();
    const espiao = jest.spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => { throw new Error("sem storage"); });
    expect(idiomaSalvo()).toBe("en");
    espiao.mockRestore();
    if (original) Object.defineProperty(window.navigator, "language", original);
  });

  test("delta SQL: guardas, grants, PUBLIC e barrier", () => {
    const sql = ler("docs/banco/v1119-barata.sql.txt");
    expect(sql).toContain("eh_admin_de_algum_time()");
    expect(sql).toContain("eh_conta_demo()");
    expect(sql).toContain("senha_provisoria_pendente()");
    expect(sql).toContain("revoke insert, delete on table public.config_sistema");
    expect(sql).toContain("revoke insert, update, delete on table public.voto_craque");
    expect(sql).toContain("revoke all on function %s from public");
    expect(sql).toContain("security_barrier = true");
    const cadeia = JSON.parse(ler("docs/banco/cadeia.json")).cadeia;
    expect(cadeia).toContain("v1119-barata.sql.txt"); // v1.120 entrou depois
  });

  test("retencao de logs ligada no cron do backup", () => {
    const py = ler("scripts/backup_semanal.py");
    expect(py).toContain("def limpar_logs():");
    expect(py).toContain("limpar_logs_antigos()");
    expect(py.indexOf("limpar_logs()")).toBeGreaterThan(py.indexOf("podar_externo()"));
  });

  test("baixos de tela: ano literal, hora 00:00, ilike escapado, hash limpo", () => {
    expect(ler("src/App.jsx")).toContain("String(time.data_fundacao).slice(0, 4)");
    expect(ler("src/Super.jsx")).toContain("String(t.data_fundacao).slice(0, 4)");
    expect(ler("src/Confirmar.jsx")).toContain("m[4] !== undefined");
    expect(ler("src/Super.jsx")).toContain('replace(/[%_\\\\]/g');
    expect(ler("src/RecuperarSenha.jsx")).toContain(
      'if (tok) { setToken(tok); window.history.replaceState');
  });

  test("Enter na recuperacao envia um e-mail so", async () => {
    const chamadas = [];
    global.fetch = jest.fn(async (url) => {
      chamadas.push(String(url));
      return respostaJson([]);
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<IdiomaProvider><Login onLogin={() => {}} /></IdiomaProvider>);
    });
    await assentar(container);
    const esqueci = [...container.querySelectorAll("button")]
      .find((b) => /esqueci|forgot|olvid/i.test(b.textContent));
    await act(async () => { esqueci.click(); });
    await assentar(container);
    const campo = [...container.querySelectorAll('input[type="email"]')].pop();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, "value").set;
      setter.call(campo, "admin@time.com");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // Enter: modal em captura clica no primario; sem onKeyDown proprio
    // e com trava de reentrada, so um POST recover sai.
    await act(async () => {
      campo.dispatchEvent(new KeyboardEvent("keydown",
        { key: "Enter", bubbles: true, cancelable: true }));
    });
    await esperarAte(() => chamadas.some((u) => u.includes("recover")));
    await assentar(container);
    expect(chamadas.filter((u) => u.includes("recover"))).toHaveLength(1);
    expect(container.querySelector('[role="status"], [role="alert"]')).toBeTruthy();
    act(() => root.unmount());
    container.remove();
  });
});
