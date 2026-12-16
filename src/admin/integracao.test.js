/**
 * Testes de integração (v1.71): hook de leitura + cliente da API com
 * fetch simulado — sucesso, erro com retry e paginação do getAll
 * (PostgREST corta em 1.000 linhas sem avisar).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { api, useQuery } from "./compartilhado";

global.IS_REACT_ACT_ENVIRONMENT = true;

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo) };
}

describe("api.getAll pagina até acabar", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; });

  test("junta lotes de 1.000 e para no lote parcial", async () => {
    const loteCheio = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
    global.fetch = jest.fn()
      .mockResolvedValueOnce(respostaJson(loteCheio))
      .mockResolvedValueOnce(respostaJson([{ id: 1000 }, { id: 1001 }]));
    const todos = await api.getAll("jogador?select=id");
    expect(todos).toHaveLength(1002);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch.mock.calls[1][0]).toContain("offset=1000");
  });

  test("erro HTTP vira exceção (nada de lista vazia silenciosa)", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false, status: 500, text: async () => "boom",
    });
    await expect(api.get("time?select=id_time")).rejects.toThrow("boom");
  });
});

describe("useQuery: sucesso, erro e reload", () => {
  function montar(fetcher) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let atual = null;
    function Sonda() {
      atual = useQuery(fetcher, []);
      return <div>{atual.loading ? "carregando" : atual.error ? `erro:${atual.error}` : `ok:${JSON.stringify(atual.data)}`}</div>;
    }
    act(() => { root.render(<Sonda />); });
    return { container, root, sonda: () => atual };
  }

  test("entrega dados e reload busca de novo", async () => {
    let chamadas = 0;
    const fetcher = jest.fn(async () => [{ n: ++chamadas }]);
    const { container, root, sonda } = montar(fetcher);
    await act(async () => {});
    expect(container.textContent).toContain('ok:[{"n":1}]');
    await act(async () => { await sonda().reload(); });
    expect(container.textContent).toContain('ok:[{"n":2}]');
    act(() => root.unmount()); container.remove();
  });

  test("falha expõe error em vez de dado vazio", async () => {
    const fetcher = jest.fn(async () => { throw new Error("sem rede"); });
    const { container, root } = montar(fetcher);
    await act(async () => {});
    expect(container.textContent).toContain("erro:sem rede");
    act(() => root.unmount()); container.remove();
  });
});
