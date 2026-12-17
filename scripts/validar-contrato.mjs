// v1.86: contrato tela x banco sem banco vivo: toda RPC/tabela/view
// citada no front precisa existir no snapshot ou num delta versionado.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const ler = (dir, exts) => readdirSync(dir).flatMap(n => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? ler(p, exts)
    : exts.some(e => n.endsWith(e)) ? [readFileSync(p, "utf8")] : [];
});
const front = ler("src", [".js", ".jsx"]).filter(t => !t.includes("describe(")).join("\n");
const banco = ler("docs/banco", [".txt"]).join("\n").toLowerCase();
const rpcs = [...new Set([...front.matchAll(/rpc\/([a-z_]+)/g)].map(m => m[1]))];
const tabelas = [...new Set([...front.matchAll(/[`"']([a-z_]+)\?select=/g)].map(m => m[1]))];
const faltam = [...rpcs, ...tabelas].filter(n => !banco.includes(n));
if (faltam.length) { console.error("Contrato quebrado, nao existe no banco versionado:", faltam); process.exit(1); }
console.log(`Contrato ok: ${rpcs.length} RPCs, ${tabelas.length} tabelas/views.`);
