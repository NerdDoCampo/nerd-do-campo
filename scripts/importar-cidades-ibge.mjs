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
import { readFileSync } from "node:fs";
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

export function gerarSqlCidades(municipios) {
  if (!Array.isArray(municipios) || municipios.length < 1000)
    throw new Error(
      `lista de municipios suspeita (${municipios?.length}); esperado ~5570`);
  const linhas = [];
  const vistos = new Set();
  for (const m of municipios) {
    const codigo = Number(m?.id);
    const nome = String(m?.nome || "").trim();
    const uf = ufDoMunicipio(m);
    if (!Number.isInteger(codigo) || !nome || !/^[A-Z]{2}$/.test(uf || ""))
      throw new Error(`municipio invalido na fonte IBGE: ${JSON.stringify(m).slice(0, 120)}`);
    if (vistos.has(codigo)) continue;
    vistos.add(codigo);
    linhas.push(
      `insert into public.cidade (nome, estado, codigo_ibge) ` +
      `select '${esc(nome)}', '${uf}', ${codigo} ` +
      `where not exists (select 1 from public.cidade where codigo_ibge = ${codigo});`);
  }
  return [
    `-- Cidades IBGE (${linhas.length} municipios) gerado por scripts/importar-cidades-ibge.mjs`,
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
  process.stdout.write(gerarSqlCidades(municipios));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => { console.error(e.message); process.exit(1); });
