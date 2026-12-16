import { destinoTab, elementosFocaveis } from "./modalAcessivel";

// Armadilha de foco do modal (v1.69): o Tab nunca sai do diálogo.
describe("destinoTab (armadilha de foco)", () => {
  test("Tab no último focável volta para o primeiro", () => {
    expect(destinoTab(4, 3, false)).toBe(0);
  });
  test("Shift+Tab no primeiro focável vai para o último", () => {
    expect(destinoTab(4, 0, true)).toBe(3);
  });
  test("foco no container/fora: Tab entra no primeiro, Shift+Tab no último", () => {
    expect(destinoTab(4, -1, false)).toBe(0);
    expect(destinoTab(4, -1, true)).toBe(3);
  });
  test("foco no meio segue o fluxo natural do navegador", () => {
    expect(destinoTab(4, 1, false)).toBeNull();
    expect(destinoTab(4, 2, true)).toBeNull();
  });
  test("sem focáveis não inventa destino", () => {
    expect(destinoTab(0, -1, false)).toBeNull();
  });
  test("um único focável prende o Tab nele", () => {
    expect(destinoTab(1, 0, false)).toBe(0);
    expect(destinoTab(1, 0, true)).toBe(0);
  });
});

describe("elementosFocaveis", () => {
  test("container nulo devolve lista vazia", () => {
    expect(elementosFocaveis(null)).toEqual([]);
    expect(elementosFocaveis(undefined)).toEqual([]);
  });
});
