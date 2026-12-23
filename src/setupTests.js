// v1.97 (C2): teto por teste folgado para máquina disputada/CI lento.
// O padrão do Jest (5s) transformava lentidão em falha intermitente
// (ex.: espera real de revoke de 4s + montagem sob cobertura). A espera
// continua por condição (src/espera-teste.js); isto só evita que o
// relógio do Jest corte um teste que estava progredindo.
jest.setTimeout(30000);

// v1.114 (auditoria v1.112 cruzamento M1): jsdom nao implementa
// scrollTo e cada chamada virava "console.error: Not implemented"
// repetido na saida -- erro de verdade passava despercebido no ruido.
if (typeof window !== "undefined" && !window.scrollTo?.__ndcMock) {
  const mock = () => {};
  mock.__ndcMock = true;
  window.scrollTo = mock;
  if (typeof Element !== "undefined") Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || mock;
}

// v1.118: hashTokenLink usa crypto.subtle (jsdom nao traz). Digest
// do webcrypto do Node resolve em threadpool (macrotask tardia que
// vazava p/ o teste seguinte); aqui resolve em microtask com o
// mesmo sha256 via createHash. Producao usa o WebCrypto real.
{
  const nodeCrypto = require("crypto");
  const base = global.crypto?.getRandomValues
    ? global.crypto : nodeCrypto.webcrypto;
  Object.defineProperty(global, "crypto", {
    configurable: true,
    value: {
      getRandomValues: base.getRandomValues?.bind(base),
      randomUUID: base.randomUUID?.bind(base),
      subtle: {
        digest: async (alg, data) => {
          const nome = String(typeof alg === "string" ? alg : alg?.name || "")
            .toLowerCase().replace("-", "");
          if (!["sha1", "sha256", "sha384", "sha512"].includes(nome))
            throw new Error(`digest nao suportado no mock: ${alg}`);
          const buf = nodeCrypto.createHash(nome)
            .update(Buffer.from(data)).digest();
          return buf.buffer.slice(buf.byteOffset,
            buf.byteOffset + buf.byteLength);
        },
      },
    },
  });
}

// v1.119: primeira visita usa idioma do navegador (jsdom = en-US);
// a suite assume PT salvo quando o teste escolhe outro idioma.
try {
  Object.defineProperty(window.navigator, "language",
    { value: "pt-BR", configurable: true });
} catch (e) { /* segue */ }
