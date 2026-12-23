// v1.115 (M6): gerador de cidades IBGE -- forma antiga/nova da API,
// idempotencia no SQL, lista suspeita quebra (nao gera seed vazio).
import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarSqlCidades, ufDoMunicipio } from "./importar-cidades-ibge.mjs";

const municipio = (id, nome, uf) => ({
  id, nome,
  microrregiao: { mesorregiao: { UF: { sigla: uf } } },
});
const lista = (n) => Array.from({ length: n }, (_, i) =>
  municipio(1000000 + i, `Cidade ${i}`, "SP"));

test("UF nas duas formas da API do IBGE", () => {
  assert.equal(ufDoMunicipio(municipio(1, "X", "RJ")), "RJ");
  assert.equal(ufDoMunicipio({ id: 1, nome: "X",
    "regiao-imediata": { "regiao-intermediaria": { UF: { sigla: "MG" } } } }), "MG");
  assert.equal(ufDoMunicipio({ id: 1, nome: "X" }), null);
});

test("SQL idempotente com setval e escape de apostrofo", () => {
  const sql = gerarSqlCidades([
    ...lista(1000), municipio(3550308, "São Paulo d'Oeste", "SP")]);
  assert.match(sql, /where not exists \(select 1 from public\.cidade where codigo_ibge = 3550308\)/);
  assert.match(sql, /São Paulo d''Oeste/);
  assert.match(sql, /setval\('public\.cidade_id_cidade_seq'/);
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
});

test("lista curta ou municipio invalido quebra", () => {
  assert.throws(() => gerarSqlCidades(lista(10)), /suspeita/);
  assert.throws(() => gerarSqlCidades([...lista(1000), { id: "x", nome: "", }]),
    /invalido/);
});
