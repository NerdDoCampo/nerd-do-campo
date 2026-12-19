// v1.88: contrato tela x banco endurecido. Toda tabela/view/RPC citada
// no front (sb(`tabela?...`), "tabela?on_conflict", rpc/nome, embed
// tabela!inner / alias:tabela(...)) precisa ter DEFINICAO real no banco
// versionado (create table/view/function), nao so substring solta.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const lerArquivos = (dir, exts) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return lerArquivos(p, exts);
  return exts.some((e) => n.endsWith(e)) && !n.endsWith(".test.js")
    ? [readFileSync(p, "utf8")] : [];
});
const front = lerArquivos("src", [".js", ".jsx"]).join("\n");
const banco = lerArquivos("docs/banco", [".txt"]).join("\n").toLowerCase();
const definidos = (regex) => new Set([...banco.matchAll(regex)].map((m) => m[1]));
const tabelasBanco = definidos(/create table (?:if not exists )?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/g);
const viewsBanco = definidos(/create (?:or replace )?view (?:public\.)?"?([a-z_][a-z0-9_]*)"?/g);
const funcoesBanco = definidos(/create (?:or replace )?function (?:public\.)?"?([a-z_][a-z0-9_]*)"?/g);
const alterados = definidos(/alter table (?:if exists )?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/g);
const rpcs = [...new Set([
  ...[...front.matchAll(/(?<!startsWith\(")rpc\/([a-z_][a-z0-9_]*)(?=["`?])/g)].map((m) => m[1]),
  // helper rpc("nome") de Confirmar/Craque (monta /rest/v1/rpc/${fn})
  ...[...front.matchAll(/\brpc\("([a-z_][a-z0-9_]*)"/g)].map((m) => m[1]),
])];
const tabelas = [...new Set([
  ...[...front.matchAll(/[`"']([a-z_][a-z0-9_]*)\?(?:select=|on_conflict=|[a-z_]+=(?:eq|neq|gt|gte|lt|lte|in|is)\.)/g)].map((m) => m[1]),
  ...[...front.matchAll(/[,=]([a-z_][a-z0-9_]*)!inner/g)].map((m) => m[1]),
])].filter((n) => n !== "rpc");
const faltamRpc = rpcs.filter((n) => !funcoesBanco.has(n));
const faltamTabela = tabelas.filter(
  (n) => !tabelasBanco.has(n) && !viewsBanco.has(n) && !alterados.has(n));
if (faltamRpc.length || faltamTabela.length) {
  if (faltamRpc.length) console.error("RPC sem create function no banco versionado:", faltamRpc);
  if (faltamTabela.length) console.error("Tabela/view sem create no banco versionado:", faltamTabela);
  process.exit(1);
}
console.log(`Contrato ok: ${rpcs.length} RPCs, ${tabelas.length} tabelas/views citadas, todas com definicao versionada.`);
