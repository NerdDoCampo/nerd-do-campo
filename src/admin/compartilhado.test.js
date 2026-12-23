// Regressão v1.58: jogos/encontros liam _logoCache/_cardSemFoto (privados de
// compartilhado.jsx) -> ReferenceError -> "Não consegui gerar a imagem" no
// Resultado/Convocar e no card de times/craque. Acesso é via getters exportados.
import { logoCacheAtual, cardSemFotoAtual, gerarBlobCard, canvasParaBlob, gerarTokenSeguro, hashTokenLink } from "./compartilhado";

describe("compartilhar imagem (regressão v1.58)", () => {
  test("getters exportados não lançam e começam vazios", () => {
    expect(logoCacheAtual()).toBeUndefined();
    expect(cardSemFotoAtual()).toBe(false);
  });

  test("gerarBlobCard desenha usando o getter e devolve blob", async () => {
    const canvasFalso = {
      toBlob: (cb) => cb(new Blob(["png"], { type: "image/png" })),
    };
    const desenhar = async () => {
      // mesmo acesso que jogos.jsx/encontros.jsx fazem ao desenhar o card
      logoCacheAtual();
      cardSemFotoAtual();
      return canvasFalso;
    };
    const blob = await gerarBlobCard(desenhar);
    expect(blob).not.toBeNull();
    expect(blob.size).toBeGreaterThan(0);
  });

  test("retry sem foto: 2ª tentativa enxerga cardSemFotoAtual() true", async () => {
    const vistos = [];
    let tentativas = 0;
    const desenhar = async () => {
      vistos.push(cardSemFotoAtual());
      tentativas += 1;
      // 1ª tentativa: canvas contaminado (toBlob null, toDataURL lança)
      if (tentativas === 1) {
        return { toBlob: (cb) => cb(null), toDataURL: () => { throw new Error("tainted"); } };
      }
      return { toBlob: (cb) => cb(new Blob(["png"], { type: "image/png" })) };
    };
    const blob = await gerarBlobCard(desenhar);
    expect(blob).not.toBeNull();
    expect(vistos).toEqual([false, true]);
    expect(cardSemFotoAtual()).toBe(false); // restaurado ao fim
  });

  test("canvasParaBlob com canvas nulo devolve null sem lançar", async () => {
    await expect(canvasParaBlob(null)).resolves.toBeNull();
  });
});

describe("token de link (v1.73)", () => {
  test("32 hex, unico a cada chamada", () => {
    if (typeof global.crypto === "undefined") global.crypto = require("crypto").webcrypto;
    const a = gerarTokenSeguro(), b = gerarTokenSeguro();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });
});

describe("importação transacional (v1.76)", () => {
  const { resultadoFalhaImportacao } = require("./compartilhado");
  test("falha mantém todas as linhas e nomeia a linha do erro", () => {
    const resultado = { _dados: [{ id_jogador: 1 }, { nome: "Novo" }], erros: [], validos: 2 };
    const r = resultadoFalhaImportacao(resultado, new Error("linha 3: jogador de outro time"));
    expect(r._parcial).toBe(true);
    expect(r._dados).toHaveLength(2);
    expect(r.erros).toEqual([{ linha: 3, mensagem: "linha 3: jogador de outro time" }]);
    expect(r.resumo).toEqual({ upd: 1, new: 1 });
  });
});

describe("hashTokenLink (v1.118)", () => {
  test("sha256 hex confere com o vetor conhecido e com o banco", async () => {
    // encode(sha256(convert_to('abc','UTF8')),'hex') no Postgres
    await expect(hashTokenLink("abc")).resolves.toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
