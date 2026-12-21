/**
 * Telas acessíveis (v1.88, auditoria v1.87.1 itens 1/3/5):
 * 1) miniaturas da vitrine do login operáveis por teclado;
 * 3) badge "somente leitura" do Relatório segue a permissão do Caixa;
 * 5) nenhum <select> cru sem nome acessível (aria-label ou id p/ <label>).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "../i18n";
import { VitrineCaptacao } from "./compartilhado";
import PT from "../i18n/pt";
import EN from "../i18n/en";
import ES from "../i18n/es";

global.IS_REACT_ACT_ENVIRONMENT = true;

function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  return {
    container,
    desmontar: () => { act(() => root.unmount()); container.remove(); },
  };
}

describe("vitrine do login por teclado (item 1)", () => {
  test("miniaturas com imagem focáveis com nome; Enter e Espaço abrem o lightbox (v1.89: card sem captura não é botão)", () => {
    const { container, desmontar } = montar(<VitrineCaptacao />);
    const botoes = container.querySelectorAll('[role="button"]');
    expect(botoes).toHaveLength(3); // presenca, financeiro, privacidade
    botoes.forEach(b => {
      expect(b.tabIndex).toBe(0);
      expect(b.getAttribute("aria-label")).toBeTruthy();
    });

    act(() => {
      botoes[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();

    act(() => { container.querySelector('[role="dialog"]').click(); });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    act(() => {
      botoes[1].dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    desmontar();
  });
});

describe("badge somente leitura do Relatório (item 3)", () => {
  test("usa permDoModulo(menu): Relatório herda a permissão do Caixa", () => {
    const admin = fs.readFileSync(path.join(process.cwd(), "src/Admin.jsx"), "utf8");
    expect(admin).toContain("!canEdit(permDoModulo(menu))");
    expect(admin).not.toContain("!canEdit(menu)");
  });
});

describe("selects com nome acessível (item 5)", () => {
  const arquivosJsx = [];
  (function varrer(dir) {
    for (const nome of fs.readdirSync(dir)) {
      const p = path.join(dir, nome);
      if (fs.statSync(p).isDirectory()) varrer(p);
      else if (nome.endsWith(".jsx")) arquivosJsx.push(p);
    }
  })(path.join(process.cwd(), "src"));

  test("todo <select> cru tem aria-label ou id (ligado a <label>) nas 2 primeiras linhas da tag", () => {
    const semNome = [];
    for (const arq of arquivosJsx) {
      const linhas = fs.readFileSync(arq, "utf8").split("\n");
      linhas.forEach((linha, i) => {
        if (!linha.includes("<select")) return;
        const janela = linhas.slice(i, i + 2).join("\n");
        if (!/aria-label|aria-labelledby|\bid=/.test(janela)) {
          semNome.push(`${path.relative(process.cwd(), arq)}:${i + 1}`);
        }
      });
    }
    expect(semNome).toEqual([]);
  });

  test("todo uso do componente <Select> passa label", () => {
    const semLabel = [];
    for (const arq of arquivosJsx) {
      const linhas = fs.readFileSync(arq, "utf8").split("\n");
      linhas.forEach((linha, i) => {
        if (linha.includes("<Select") && !linha.includes("label=")) {
          semLabel.push(`${path.relative(process.cwd(), arq)}:${i + 1}`);
        }
      });
    }
    expect(semLabel).toEqual([]);
  });

  test("chave nova do filtro de período existe nos 3 idiomas", () => {
    for (const dic of [PT, EN, ES]) {
      expect(dic["relfin.periodo_aria"]).toBeTruthy();
    }
  });
});
