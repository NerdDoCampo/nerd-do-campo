// v1.116 (auditoria v1.115 cruzamento M1): nenhum *.sql na raiz do
// repo. SQL versionado mora em docs/banco (*.sql.txt, dentro/fora da
// cadeia declarada em cadeia.json). A promocao por cherry-pick ja
// perdeu a remocao de avaliacoes.sql/sorteio_times.sql da raiz de
// main/dev: copia byte a byte do origem-*.sql.txt com cabecalho
// "rodar em TESTE primeiro, depois producao" -- um psql distraido
// reaplicaria DDL historico por cima da estrutura vigente. Esta trava
// falha se qualquer .sql voltar p/ a raiz, em qualquer branch.
import { readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function errosRaiz(nomes) {
  return nomes
    .filter((n) => /\.sql$/i.test(n))
    .map((n) => `${n} na raiz do repo: SQL versionado mora em docs/banco ` +
      `(*.sql.txt dentro/fora da cadeia de cadeia.json), nunca na raiz`);
}

function main() {
  const erros = errosRaiz(readdirSync("."));
  if (erros.length) {
    console.error(`Raiz QUEBRADA (${erros.length}):`);
    for (const e of erros) console.error(` - ${e}`);
    process.exit(1);
  }
  console.log("Raiz ok: nenhum *.sql na raiz do repo.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
