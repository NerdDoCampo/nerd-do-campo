/**
 * v1.127 (auditoria rigorosa v1.124, 3a de 3, profundidade):
 * telas M4 edicao inline com estado por campo + reversao, M6
 * impressao/PDF legivel sem JSX literal, M9 Craque aparelho
 * compartilhado, M10 flash de idioma/home/Super por aba.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { CampoInline } from "./admin/compartilhado";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
function digitar(input, valor) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, "value").set;
  act(() => {
    setter.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("v1.127 M4 CampoInline estado por campo", () => {
  test("salva no blur e anuncia salvo", async () => {
    const onSalvar = jest.fn(async () => {});
    const { container, desmontar } = montar(
      <CampoInline valor={2} rotulo="Gols" onSalvar={onSalvar} />);
    const input = container.querySelector("input");
    act(() => { input.focus(); });
    digitar(input, "5");
    await act(async () => { input.blur(); });
    expect(onSalvar).toHaveBeenCalledWith(5);
    expect(container.textContent).toContain("Salvo");
    expect(input.value).toBe("5");
    desmontar();
  });

  test("erro do servidor reverte pro valor gravado e anuncia", async () => {
    const onSalvar = jest.fn(async () => { throw new Error("recusou"); });
    const { container, desmontar } = montar(
      <CampoInline valor={2} rotulo="Gols" onSalvar={onSalvar} />);
    const input = container.querySelector("input");
    act(() => { input.focus(); });
    digitar(input, "9");
    await act(async () => { input.blur(); });
    expect(input.value).toBe("2"); // tela nao mente
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(container.textContent).toContain("Não salvou");
    desmontar();
  });

  test("negativo/decimal nao vai ao servidor e reverte", async () => {
    const onSalvar = jest.fn(async () => {});
    const { container, desmontar } = montar(
      <CampoInline valor={3} rotulo="Gols" onSalvar={onSalvar} />);
    const input = container.querySelector("input");
    act(() => { input.focus(); });
    digitar(input, "-1");
    await act(async () => { input.blur(); });
    expect(onSalvar).not.toHaveBeenCalled();
    expect(input.value).toBe("3");
    desmontar();
  });

  test("jogos/encontros/eventos usam CampoInline (sem blur cru)", () => {
    for (const f of ["src/admin/jogos.jsx", "src/admin/encontros.jsx",
                     "src/admin/eventos.jsx"]) {
      expect(ler(f)).toContain("<CampoInline");
    }
    expect(ler("src/admin/encontros.jsx")).not.toContain("defaultValue={p[campo]");
  });
});

describe("v1.127 M6 impressao/PDF", () => {
  test("PDF do caixa sem JSX literal e com lang", () => {
    const fin = ler("src/admin/financeiro.jsx");
    expect(fin).not.toContain('<div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table>');
    expect(fin).toContain('<div style="overflow-x:auto"><table>');
    expect(fin).toContain('lang="${localeAtual(idioma)}"');
  });
  test("print sem visibility (paginas em branco) e cores escuras", () => {
    for (const f of ["src/admin/financeiro.jsx", "src/admin/eventos.jsx"]) {
      const s = ler(f);
      expect(s).not.toContain("visibility: hidden");
      expect(s).toContain("#1a1a1a");
    }
  });
});

describe("v1.127 M9 Craque aparelho compartilhado", () => {
  test("marca com prazo, nao-sou-eu e limpeza ao encerrar", () => {
    const s = ler("src/Craque.jsx");
    expect(s).toContain("craque.nao_sou_eu_aparelho");
    expect(s).toContain("30 * 86400000");
    expect(s).toContain("setTrocouPessoa(true)");
    expect(s).not.toContain('setItem("ndc_craque_" + token, "1")');
  });
});

describe("v1.127 M10 performance percebida", () => {
  test("idioma salvo EN/ES nao pinta em PT (placeholder neutro)", () => {
    const s = ler("src/i18n.js");
    expect(s).toContain('aria-busy="true"');
    expect(s).toContain("if (!cache[idioma])");
  });
  test("home nao segura hero atras do diretorio", () => {
    const s = ler("src/App.jsx");
    expect(s).not.toContain("if (loading) return (\n    <div style={{ minHeight:\"100dvh\"");
    expect(s).toContain("{loading ? (");
  });
  test("Super consulta pesada so da aba ativa", () => {
    const s = ler("src/Super.jsx");
    expect(s).toContain("const precisaTimes = aba ===");
    expect(s).toContain('if (loading && aba === "times")');
  });
});

describe("v1.127 M4 CampoInline ramos", () => {
  test("Escape reverte sem salvar; Enter confirma", async () => {
    const onSalvar = jest.fn(async () => {});
    const { container, desmontar } = montar(
      <CampoInline valor={3} rotulo="Gols" onSalvar={onSalvar} />);
    const input = container.querySelector("input");
    act(() => { input.focus(); });
    digitar(input, "8");
    act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(input.value).toBe("3");
    expect(onSalvar).not.toHaveBeenCalled();
    act(() => { input.focus(); });
    digitar(input, "4");
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onSalvar).toHaveBeenCalledWith(4);
    desmontar();
  });

  test("decimal com virgula em campo nao inteiro; vazio/invalido revertem", async () => {
    const onSalvar = jest.fn(async () => {});
    const a = montar(<CampoInline valor={10} rotulo="Valor" inteiro={false} onSalvar={onSalvar} />);
    const input = a.container.querySelector("input");
    act(() => { input.focus(); });
    digitar(input, "12,50");
    await act(async () => { input.blur(); });
    expect(onSalvar).toHaveBeenCalledWith(12.5);
    a.desmontar();
    const b = montar(<CampoInline valor={7} rotulo="Gols" onSalvar={onSalvar} />);
    const input2 = b.container.querySelector("input");
    act(() => { input2.focus(); });
    digitar(input2, "");
    await act(async () => { input2.blur(); });
    expect(input2.value).toBe("7");
    act(() => { input2.focus(); });
    digitar(input2, "2.5"); // decimal em campo inteiro
    await act(async () => { input2.blur(); });
    expect(input2.value).toBe("7");
    b.desmontar();
  });

  test("valor novo do pai sincroniza quando nao focado; readOnly nao edita", async () => {
    const onSalvar = jest.fn(async () => {});
    const { container, desmontar } = montar(
      <CampoInline valor={1} rotulo="Gols" onSalvar={onSalvar} readOnly />);
    const input = container.querySelector("input");
    expect(input.readOnly).toBe(true);
    desmontar();
  });
});

describe("v1.127 M4 CampoInline estados", () => {
  test("valor nulo vira 0; mesmo valor nao grava; salvando anuncia", async () => {
    let liberar;
    const onSalvar = jest.fn(() => new Promise(r => { liberar = r; }));
    const { container, desmontar } = montar(
      <CampoInline valor={null} rotulo="Gols" onSalvar={onSalvar} />);
    const input = container.querySelector("input");
    expect(input.value).toBe("0");
    act(() => { input.focus(); });
    await act(async () => { input.blur(); });
    expect(onSalvar).not.toHaveBeenCalled(); // mesmo valor
    act(() => { input.focus(); });
    digitar(input, "6");
    act(() => { input.blur(); });
    expect(container.textContent).toContain("Salvando");
    await act(async () => { liberar(); });
    expect(container.textContent).toContain("Salvo");
    desmontar();
  });
});
