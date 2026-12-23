// v1.115 (auditoria v1.112 telas B-T7): chave i18n morta e peso no
// pacote principal (pt vai no main) e ruido de manutencao. Morta =
// nao aparece (literal) em nenhum fonte fora dos dicionarios/testes
// e nao casa prefixo dinamico (t(`menu.hint.${x}`) etc.).
// Uso: node scripts/podar-i18n.mjs           -> lista as mortas
//      node scripts/podar-i18n.mjs --podar   -> remove dos 3 dicionarios
//      node scripts/podar-i18n.mjs --conferir -> exit 1 se houver morta (CI)
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function chavesDoDicionario(texto) {
  return [...texto.matchAll(/^\s*"([a-z0-9_.]+)":/gm)].map((m) => m[1]);
}

export function prefixosDinamicos(fontes) {
  const prefixos = new Set();
  for (const m of fontes.matchAll(/["`]([a-z0-9_]+\.(?:[a-z0-9_]+\.)?)["`]\s*\+/g))
    prefixos.add(m[1]);
  for (const m of fontes.matchAll(/["`]([a-z0-9_.]+\.)\$\{/g))
    prefixos.add(m[1]);
  return [...prefixos];
}

export function chavesMortas(chaves, fontes) {
  const prefixos = prefixosDinamicos(fontes);
  return chaves.filter((k) =>
    !fontes.includes(k) && !prefixos.some((p) => k.startsWith(p)));
}

function lerFontes(dir) {
  let texto = "";
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      if (nome !== "i18n") texto += lerFontes(caminho);
    } else if (/\.(jsx|js)$/.test(nome) && !nome.includes(".test.")) {
      texto += readFileSync(caminho, "utf8") + "\n";
    }
  }
  return texto;
}

function main() {
  const fontes = lerFontes("src");
  const pt = readFileSync("src/i18n/pt.js", "utf8");
  const mortas = chavesMortas(chavesDoDicionario(pt), fontes);
  if (process.argv.includes("--podar")) {
    for (const lang of ["pt", "en", "es"]) {
      const caminho = `src/i18n/${lang}.js`;
      const linhas = readFileSync(caminho, "utf8").split("\n")
        .filter((l) => !mortas.some((k) => l.includes(`"${k}":`)));
      writeFileSync(caminho, linhas.join("\n"));
    }
    console.log(`Podadas ${mortas.length} chaves mortas dos 3 dicionarios.`);
    return;
  }
  if (mortas.length) {
    console.error(`Chaves i18n mortas (${mortas.length}): ${mortas.join(", ")}`);
    if (process.argv.includes("--conferir")) process.exit(1);
  } else {
    console.log("i18n sem chave morta.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
