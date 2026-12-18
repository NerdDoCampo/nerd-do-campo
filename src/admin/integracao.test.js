/**
 * Testes de integração (v1.71): hook de leitura + cliente da API com
 * fetch simulado — sucesso, erro com retry e paginação do getAll
 * (PostgREST corta em 1.000 linhas sem avisar).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { api, useQuery, AvisoErroLeitura } from "./compartilhado";
import { IdiomaProvider } from "../i18n";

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
    await expect(api.get("time?select=id_time")).rejects.toThrow("servidor não respondeu"); // v1.87 erro amigavel, nunca cru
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

describe("tela não mente (v1.77)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; });

  test("api.get sem limit pagina além de 1.000 (sem truncar)", async () => {
    const loteCheio = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
    global.fetch = jest.fn()
      .mockResolvedValueOnce(respostaJson(loteCheio))
      .mockResolvedValueOnce(respostaJson([{ id: 1000 }]));
    const todos = await api.get("time?select=id_time&order=id_time.asc");
    expect(todos).toHaveLength(1001);
    expect(global.fetch.mock.calls[1][0]).toContain("offset=1000");
  });

  test("api.get com limit pequeno é uma chamada só", async () => {
    global.fetch = jest.fn().mockResolvedValue(respostaJson([{ id: 1 }]));
    await api.get("time?select=id_time&limit=1");
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test("useQuery: erro de reload mantém dado anterior (não vira vazio)", async () => {
    let chamadas = 0;
    const fetcher = jest.fn(async () => {
      chamadas += 1;
      if (chamadas === 1) return [{ n: 1 }];
      throw new Error("sem rede");
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let atual = null;
    function Sonda() {
      atual = useQuery(fetcher, []);
      return <div>{atual.error ? `erro:${atual.error}` : "ok"}:{JSON.stringify(atual.data)}</div>;
    }
    act(() => { root.render(<Sonda />); });
    await act(async () => {});
    expect(container.textContent).toContain('ok:[{"n":1}]');
    await act(async () => { await atual.reload(); });
    expect(container.textContent).toContain("erro:sem rede");
    expect(container.textContent).toContain('[{"n":1}]');
    act(() => root.unmount()); container.remove();
  });
});

describe("hotfix v1.79.1: banner de leitura não fica preso", () => {
  test("falha com dependência antiga sai do banner quando a nova leitura acerta", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    function Sonda({ idTime }) {
      const q = useQuery(
        () => idTime ? Promise.resolve([{ id: idTime }]) : Promise.reject(new Error("eq.undefined")),
        [idTime]
      );
      return <div>{q.error ? `erro:${q.error}` : `ok:${JSON.stringify(q.data)}`}</div>;
    }
    const tela = (idTime) => (
      <IdiomaProvider><AvisoErroLeitura/><Sonda idTime={idTime}/></IdiomaProvider>
    );
    act(() => { root.render(tela(null)); });
    await act(async () => {});
    expect(container.textContent).toContain("erro:eq.undefined");
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    act(() => { root.render(tela(59)); });
    await act(async () => {});
    expect(container.textContent).toContain('ok:[{"id":59}]');
    expect(container.querySelector('[role="alert"]')).toBeNull();
    act(() => root.unmount()); container.remove();
  });
});

describe("v1.82 useQuery por geração: dado anterior nunca é o atual", () => {
  test("trocar dependência aposenta dado e resposta antiga tardia é descartada", async () => {
    const resolvers = {};
    const fetcherDe = (id) => () => new Promise((res) => { resolvers[id] = () => res([{ id }]); });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    function Sonda({ idTime }) {
      const q = useQuery(fetcherDe(idTime), [idTime]);
      return <div>{q.loading ? "carregando" : "pronto"}:{JSON.stringify(q.data)}</div>;
    }
    act(() => { root.render(<Sonda idTime={1} />); });
    await act(async () => { resolvers[1](); });
    expect(container.textContent).toContain('pronto:[{"id":1}]');
    // troca de time: dado do time 1 some já no render, sem esperar efeito
    act(() => { root.render(<Sonda idTime={2} />); });
    expect(container.textContent).toContain("carregando:null");
    // volta pro 1 antes do 2 responder; resposta do 2 chega depois e
    // NÃO pode sobrescrever a geração atual
    act(() => { root.render(<Sonda idTime={1} />); });
    await act(async () => { resolvers[1](); });
    expect(container.textContent).toContain('pronto:[{"id":1}]');
    await act(async () => { resolvers[2](); });
    expect(container.textContent).toContain('pronto:[{"id":1}]');
    act(() => root.unmount()); container.remove();
  });

  test("reload durante leitura em curso não é ignorado (pós-escrita)", async () => {
    let chamadas = 0;
    const pendentes = [];
    const fetcher = jest.fn(() => new Promise((res) => {
      const n = ++chamadas;
      pendentes.push(() => res([{ n }]));
    }));
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let atual = null;
    function Sonda() {
      atual = useQuery(fetcher, []);
      return <div>{JSON.stringify(atual.data)}</div>;
    }
    act(() => { root.render(<Sonda />); });
    // reload com a primeira leitura ainda em curso: dispara outra
    let promessaReload;
    act(() => { promessaReload = atual.reload(); });
    expect(chamadas).toBe(2);
    await act(async () => { pendentes[1](); await promessaReload; });
    expect(container.textContent).toContain('[{"n":2}]');
    // a primeira, tardia, não sobrescreve
    await act(async () => { pendentes[0](); });
    expect(container.textContent).toContain('[{"n":2}]');
    act(() => root.unmount()); container.remove();
  });
});
