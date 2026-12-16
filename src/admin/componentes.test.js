/**
 * Testes de componente (v1.71) sem biblioteca nova: React DOM + act,
 * renderizando os componentes-base reais do painel no jsdom.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IdiomaProvider } from "../i18n";
import { Btn, EstadoVazio, Input, ErroLeitura } from "./compartilhado";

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

describe("componentes-base do painel", () => {
  test("Btn dispara onClick e respeita disabled", () => {
    const onClick = jest.fn();
    const { container, desmontar } = montar(
      <><Btn onClick={onClick}>Salvar</Btn><Btn onClick={onClick} disabled>Apagar</Btn></>
    );
    const [salvar, apagar] = container.querySelectorAll("button");
    act(() => { salvar.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(apagar.disabled).toBe(true);
    act(() => { apagar.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("EstadoVazio mostra título/texto e ação clicável", () => {
    const onAcao = jest.fn();
    const { container, desmontar } = montar(
      <EstadoVazio icone="⚽" titulo="Nenhum jogador" texto="Cadastre o elenco." acaoLabel="Cadastrar" onAcao={onAcao} />
    );
    expect(container.textContent).toContain("Nenhum jogador");
    expect(container.textContent).toContain("Cadastre o elenco.");
    act(() => { container.querySelector("button").click(); });
    expect(onAcao).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("Input liga label ao campo e anuncia erro (aria-invalid + alert)", () => {
    const { container, desmontar } = montar(
      <Input label="Nome do jogador" error="Informe o nome" defaultValue="" />
    );
    const input = container.querySelector("input");
    const label = container.querySelector("label");
    expect(label.htmlFor).toBe(input.id);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const erro = container.querySelector('[role="alert"]');
    expect(erro.textContent).toBe("Informe o nome");
    expect(input.getAttribute("aria-describedby")).toBe(erro.id);
    desmontar();
  });

  test("ErroLeitura oferece tentar de novo (sem sucesso falso silencioso)", () => {
    const onRetry = jest.fn();
    const { container, desmontar } = montar(<ErroLeitura onRetry={onRetry} />);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    act(() => { container.querySelector("button").click(); });
    expect(onRetry).toHaveBeenCalledTimes(1);
    desmontar();
  });
});
