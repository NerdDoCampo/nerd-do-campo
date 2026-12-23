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
