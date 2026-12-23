// v1.115 (M6): gerador de cidades IBGE -- forma antiga/nova da API,
// idempotencia no SQL, lista suspeita quebra (nao gera seed vazio).
import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarSqlCidades, ufDoMunicipio, hashMunicipios,
  MUNICIPIOS_ESPERADOS } from "./importar-cidades-ibge.mjs";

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
    ...lista(1000), municipio(3550308, "São Paulo d'Oeste", "SP")],
    { contagemEsperada: null });
  assert.match(sql, /where not exists \(select 1 from public\.cidade where codigo_ibge = 3550308\)/);
  assert.match(sql, /São Paulo d''Oeste/);
  assert.match(sql, /setval\('public\.cidade_id_cidade_seq'/);
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
});

test("lista curta ou municipio invalido quebra", () => {
  assert.throws(() => gerarSqlCidades(lista(10)), /suspeita/);
  assert.throws(() => gerarSqlCidades([...lista(1000), { id: "x", nome: "", }],
    { contagemEsperada: null }), /invalido/);
});

test("v1.116 B3: contagem esperada versionada trava lista fora da faixa", () => {
  assert.equal(MUNICIPIOS_ESPERADOS, 5571);
  assert.match(gerarSqlCidades(lista(5571)), /5571 municipios, sha256 [0-9a-f]{64}/);
  assert.match(gerarSqlCidades(lista(5550)), /5550 municipios/); // dentro da faixa
  assert.throws(() => gerarSqlCidades(lista(1001)), /contagem de municipios fora do esperado: 1001/);
  assert.throws(() => gerarSqlCidades(lista(6000)), /fora do esperado: 6000/);
  // duplicado nao infla a contagem
  assert.match(gerarSqlCidades([...lista(5571), municipio(1000000, "Dup", "SP"),
    ...lista(100)]), /5571 municipios/);
});

test("v1.116 B3: hash estavel por conteudo e --hash-esperado trava", () => {
  const a = [{ codigo: 2, nome: "B", uf: "RJ" }, { codigo: 1, nome: "A", uf: "SP" }];
  assert.equal(hashMunicipios(a), hashMunicipios([...a].reverse()));
  assert.notEqual(hashMunicipios(a),
    hashMunicipios([{ codigo: 1, nome: "A", uf: "SP" }, { codigo: 2, nome: "B2", uf: "RJ" }]));
  const sql = gerarSqlCidades(lista(5571));
  const hash = sql.match(/sha256 ([0-9a-f]{64})/)[1];
  assert.match(gerarSqlCidades(lista(5571), { hashEsperado: hash }), /begin;/);
  assert.throws(() => gerarSqlCidades(lista(5571), { hashEsperado: "0".repeat(64) }),
    /hash da lista de municipios diverge/);
});
