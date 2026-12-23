// v1.115 (auditoria v1.112 cruzamento M6): cidade nao reproduzia do
// zero -- o seed dizia "importar da base IBGE" sem fonte nem script.
// Este gerador baixa os municipios da API publica do IBGE e emite SQL
// idempotente (where not exists por codigo_ibge; a tabela nao tem
// unique em codigo_ibge, entao on conflict nao serve) + setval.
//
// Uso (restauracao/ambiente novo, DEPOIS da cadeia + seed):
//   node scripts/importar-cidades-ibge.mjs > /tmp/cidades.sql
//   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f /tmp/cidades.sql
// Offline/fixture: --entrada municipios.json (resposta crua da API).
//
// v1.116 (auditoria v1.115 cruzamento B3): contagem esperada
// versionada (5571 municipios, faixa de +-30 p/ municipio novo/
// extinto sem quebrar restauracao) e hash sha256 da lista ordenada
// (codigo|nome|UF) gravado no cabecalho do SQL gerado -- fonte que
// mudar de conteudo sem mudar de tamanho fica visivel no diff do
// cabecalho, e --hash-esperado <hex> trava a restauracao no hash
// conferido. Fixture parcial: --sem-contagem (so o piso de 1000).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

export const URL_IBGE =
  "https://servicodados.ibge.gov.br/api/v1/localidades/municipios";

const esc = (s) => String(s).replace(/'/g, "''");

// UF nas duas formas da API (microrregiao antiga, regiao-imediata nova).
export function ufDoMunicipio(m) {
  return m?.microrregiao?.mesorregiao?.UF?.sigla ||
    m?.["regiao-imediata"]?.["regiao-intermediaria"]?.UF?.sigla ||
    m?.regiao?.sigla || null;
}

export const MUNICIPIOS_ESPERADOS = 5571;
export const TOLERANCIA_MUNICIPIOS = 30;

// Hash estavel da lista (ordenada por codigo): mesmo conteudo, mesmo
// hash, independente da ordem que a API devolver.
export function hashMunicipios(normalizados) {
  const texto = [...normalizados]
    .sort((a, b) => a.codigo - b.codigo)
    .map((m) => `${m.codigo}|${m.nome}|${m.uf}`)
    .join("\n");
  return createHash("sha256").update(texto, "utf8").digest("hex");
}

export function gerarSqlCidades(municipios, opcoes = {}) {
  const {
    contagemEsperada = MUNICIPIOS_ESPERADOS,
    tolerancia = TOLERANCIA_MUNICIPIOS,
    hashEsperado = null,
  } = opcoes;
  if (!Array.isArray(municipios) || municipios.length < 1000)
    throw new Error(
      `lista de municipios suspeita (${municipios?.length}); esperado ~5570`);
  const normalizados = [];
  const vistos = new Set();
  for (const m of municipios) {
    const codigo = Number(m?.id);
    const nome = String(m?.nome || "").trim();
    const uf = ufDoMunicipio(m);
    if (!Number.isInteger(codigo) || !nome || !/^[A-Z]{2}$/.test(uf || ""))
      throw new Error(`municipio invalido na fonte IBGE: ${JSON.stringify(m).slice(0, 120)}`);
    if (vistos.has(codigo)) continue;
    vistos.add(codigo);
    normalizados.push({ codigo, nome, uf });
  }
  if (contagemEsperada != null &&
      Math.abs(normalizados.length - contagemEsperada) > tolerancia)
    throw new Error(
      `contagem de municipios fora do esperado: ${normalizados.length} ` +
      `(esperado ${contagemEsperada} +- ${tolerancia}; fonte IBGE mudou? ` +
      `conferir e atualizar MUNICIPIOS_ESPERADOS, ou --sem-contagem p/ fixture)`);
  const hash = hashMunicipios(normalizados);
  if (hashEsperado && hash !== hashEsperado)
    throw new Error(
      `hash da lista de municipios diverge: ${hash} (esperado ${hashEsperado})`);
  const linhas = normalizados.map(({ codigo, nome, uf }) =>
    `insert into public.cidade (nome, estado, codigo_ibge) ` +
    `select '${esc(nome)}', '${uf}', ${codigo} ` +
    `where not exists (select 1 from public.cidade where codigo_ibge = ${codigo});`);
  return [
    `-- Cidades IBGE (${linhas.length} municipios, sha256 ${hash}) gerado por scripts/importar-cidades-ibge.mjs`,
    "-- Idempotente: rodar de novo nao duplica (where not exists).",
    "begin;",
    ...linhas,
    "select setval('public.cidade_id_cidade_seq',",
    "              greatest(coalesce((select max(id_cidade) from public.cidade), 0), 1),",
    "              coalesce((select max(id_cidade) from public.cidade), 0) >= 1);",
    "commit;",
    "",
  ].join("\n");
}

async function main() {
  const i = process.argv.indexOf("--entrada");
  let municipios;
  if (i >= 0) {
    municipios = JSON.parse(readFileSync(process.argv[i + 1], "utf8"));
  } else {
    const res = await fetch(URL_IBGE);
    if (!res.ok) throw new Error(`IBGE respondeu ${res.status}`);
    municipios = await res.json();
  }
  const j = process.argv.indexOf("--hash-esperado");
  process.stdout.write(gerarSqlCidades(municipios, {
    contagemEsperada: process.argv.includes("--sem-contagem") ? null : undefined,
    hashEsperado: j >= 0 ? process.argv[j + 1] : null,
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => { console.error(e.message); process.exit(1); });
