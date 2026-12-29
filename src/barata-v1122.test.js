/**
 * v1.122 (auditoria v1.121, 1a de 3, barata): default EXECUTE
 * fechado + invariante, carimbo versao_banco + vigia, diff certo
 * do E2E RLS, rascunho 1x, skeleton Super e baixos P. Renderizado:
 * rascunho nao reverte correcao nem repete toast, login com trim.
 * Fonte: delta/CI/Super amarrados (logica do vigia/diff/invariante
 * tem teste proprio em scripts/*.test.*).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { Login } from "./admin/compartilhado";
import {
  agendarRestauracaoRascunho, restaurarCamposFormulario, mesAnoParede,
} from "./navegacao";
import { assentar } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("v1.122 rascunho restaura 1x, so campo vazio, toast uma vez (M-T3)", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  test("correcao digitada entre tentativas nao e revertida", () => {
    document.body.innerHTML = `
      <main>
        <label for="n1">Nome</label><input id="n1" value="" />
        <label for="c1">Publico</label><input id="c1" type="checkbox" />
      </main>`;
    const campos = [
      { rotulo: "Nome", ocorrencia: 0, tipo: "text", valor: "Rascunho FC" },
      { rotulo: "Publico", ocorrencia: 0, tipo: "checkbox", marcado: true },
      // campo que so monta depois (modulo lazy): mantem tentativa viva
      { rotulo: "Cidade", ocorrencia: 0, tipo: "text", valor: "POA" },
    ];
    const timers = [];
    const aoRestaurar = jest.fn();
    const aoTerminar = jest.fn();
    agendarRestauracaoRascunho(campos, {
      aoRestaurar, aoTerminar,
      agendar: (fn, ms) => timers.push([fn, ms]),
    });
    expect(timers.map(([, ms]) => ms)).toEqual([600]);
    timers.shift()[0](); // 1a tentativa: restaura Nome + Publico
    expect(document.getElementById("n1").value).toBe("Rascunho FC");
    expect(document.getElementById("c1").checked).toBe(true);
    expect(aoRestaurar).toHaveBeenCalledTimes(1);
    // usuario corrige em <3s: nome e checkbox
    document.getElementById("n1").value = "Corrigido FC";
    document.getElementById("c1").click();
    expect(document.getElementById("c1").checked).toBe(false);
    // cidade monta vazia antes da 2a tentativa
    document.querySelector("main").insertAdjacentHTML(
      "beforeend", '<label for="cid1">Cidade</label><input id="cid1" value="" />');
    timers.shift()[0](); // 2a tentativa: so a cidade, sem reverter
    expect(document.getElementById("n1").value).toBe("Corrigido FC");
    expect(document.getElementById("c1").checked).toBe(false);
    expect(document.getElementById("cid1").value).toBe("POA");
    expect(aoRestaurar).toHaveBeenCalledTimes(1); // toast uma vez
    expect(aoTerminar).toHaveBeenCalledTimes(1);
    expect(aoTerminar).toHaveBeenCalledWith(3);
  });

  test("campo ja preenchido pelo servidor nao e sobrescrito", () => {
    document.body.innerHTML = `
      <main><label for="n1">Nome</label><input id="n1" value="Do Servidor" /></main>`;
    const n = restaurarCamposFormulario([
      { rotulo: "Nome", ocorrencia: 0, tipo: "text", valor: "Rascunho Velho" },
    ]);
    expect(n).toBe(0);
    expect(document.getElementById("n1").value).toBe("Do Servidor");
  });
});

describe("v1.122 baixos P de tela", () => {
  test("mesAnoParede segue America/Sao_Paulo na virada (B-T6)", () => {
    // 2027-01-01T02:00Z ainda e 31/12 23:00 em Sao Paulo
    expect(mesAnoParede(new Date("2027-01-01T02:00:00Z")))
      .toEqual({ mes: 12, ano: 2026 });
    expect(mesAnoParede(new Date("2027-01-01T04:00:00Z")))
      .toEqual({ mes: 1, ano: 2027 });
  });

  test("login apara espaco e baixa caixa do e-mail (B-T9)", async () => {
    const corpos = [];
    const fetchOriginal = global.fetch;
    global.fetch = jest.fn(async (url, opts = {}) => {
      corpos.push(JSON.parse(opts.body || "{}"));
      return { ok: false, status: 400,
        text: async () => "{}", json: async () => ({}) };
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<IdiomaProvider><Login onLogin={() => {}} /></IdiomaProvider>);
    });
    await assentar(container);
    const digitar = (input, valor) => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, "value").set;
      act(() => {
        setter.call(input, valor);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    digitar(container.querySelector('input[type="email"]'), "  Gestor@Exemplo.COM ");
    digitar(container.querySelector('input[type="password"]'), "senha-123");
    const entrar = [...container.querySelectorAll("button")]
      .find((b) => /^Entrar$/.test(b.textContent));
    await act(async () => { entrar.click(); });
    await assentar(container);
    expect(corpos.find((c) => c.email)?.email).toBe("gestor@exemplo.com");
    act(() => root.unmount());
    container.remove();
    global.fetch = fetchOriginal;
  });
});

describe("v1.122 delta/CI/Super amarrados", () => {
  const sql = ler("docs/banco/v1122-barata.sql.txt");

  test("delta: default EXECUTE, carimbo, barrier, grants, retencao", () => {
    expect(sql).toContain(
      "alter default privileges for role postgres\n  revoke execute on functions from public");
    expect(sql).toContain(
      "alter default privileges for role postgres in schema public");
    expect(sql).toContain("'versao_banco', '1.122.0'");
    expect(sql).toContain("sel_config_sistema");
    expect((sql.match(/security_barrier = true/g) || []).length).toBe(11);
    expect(sql).toContain("revoke delete on table public.avaliacao");
    expect(sql).toContain("revoke select on table public.voto_craque");
    expect(sql).toContain("tentativa_autocadastro");
    expect(sql).toContain("contato_admin_log");
    const cadeia = JSON.parse(ler("docs/banco/cadeia.json")).cadeia;
    expect(cadeia).toContain("v1122-barata.sql.txt"); // v1.123: nao e mais o ultimo delta
  });

  test("CI: diff before/base + ci.yml gatilho, sem HEAD^ solto", () => {
    const ci = ler(".github/workflows/ci.yml");
    expect(ci).toContain("node scripts/mudanca-banco.mjs");
    expect(ci).toContain("BEFORE_SHA: ${{ github.event.before }}");
    expect(ci).toContain("BASE_SHA: ${{ github.event.pull_request.base.sha }}");
    expect(ci).toContain("fetch-depth: 0");
    expect(ci).not.toContain("git diff --name-only 'HEAD^' HEAD");
    expect(ler("scripts/mudanca-banco.mjs")).toContain("ci\\.yml");
  });

  test("Super: skeleton por card, sem zero/tudo-em-dia transitorio", () => {
    const sup = ler("src/Super.jsx");
    expect(sup).toContain("function SkeletonNumero");
    expect(sup).toContain('data-skeleton="true"');
    expect(sup).toContain("solPendentes === null ? null : solPendentes.length");
    expect(sup).toContain("!atencaoCarregando && qtdNaoPago === 0");
    expect(sup).not.toContain("[600, 1500, 3000]");
    expect(ler("src/Admin.jsx")).not.toContain("[600, 1500, 3000]");
  });

  test("vigia: versao_banco + sonda Edge, compativel com v1.121", () => {
    const vigia = ler("scripts/conferir-deploy.mjs");
    expect(vigia).toContain('VERSAO_BANCO_DESDE = "1.122.0"');
    expect(vigia).toContain("config_sistema?chave=eq.versao_banco");
    expect(vigia).toContain("functions/v1/${nome}"); // v1.125 B2: 5 Edge
    expect(vigia).toContain('"manual-super"');
    const conferencia = ler("scripts/conferir-banco-vivo.py");
    expect(conferencia).toContain("default_acl_global_funcoes");
    expect(conferencia).toContain("funcoes_public_execute");
    expect(conferencia).toContain("definer_sem_search_path");
  });
});
