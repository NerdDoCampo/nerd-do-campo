// v1.112 (auditoria v1.110 cruzamento B3): trava dos pins que nao sao
// npm/actions -- imagem do Postgres por digest (tag e mutavel), pglast
// com hash (--require-hashes) e xlsx por tarball com integrity no
// lockfile (o npm ci confere o sha512; sem integrity, tarball trocado
// no CDN entraria calado). Regredir qualquer um quebra o CI aqui.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function errosDePins({ ciYml, requirements, packageJson, packageLock }) {
  const erros = [];
  const imagem = ciYml.match(/image:\s*(\S+)/)?.[1] ?? "";
  if (!/^postgres:[\w.]+@sha256:[0-9a-f]{64}$/.test(imagem))
    erros.push(`imagem do Postgres sem tag+digest sha256 no ci.yml: "${imagem}"`);
  if (!ciYml.includes("--require-hashes"))
    erros.push("ci.yml instala pglast sem --require-hashes");
  if (!/^pglast==[\w.]+/m.test(requirements) || !/--hash=sha256:[0-9a-f]{64}/.test(requirements))
    erros.push("scripts/requirements.txt sem pglast pinado com --hash=sha256");
  const xlsx = packageJson.dependencies?.xlsx ?? "";
  if (/^https:\/\//.test(xlsx)) {
    const travado = packageLock.packages?.["node_modules/xlsx"] ?? {};
    if (travado.resolved !== xlsx)
      erros.push(`xlsx: resolved do lockfile (${travado.resolved}) != tarball do package.json (${xlsx})`);
    if (!/^sha512-/.test(travado.integrity ?? ""))
      erros.push("xlsx: lockfile sem integrity sha512 do tarball");
  }
  return erros;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ler = (p) => readFileSync(p, "utf8");
  const erros = errosDePins({
    ciYml: ler(".github/workflows/ci.yml"),
    requirements: ler("scripts/requirements.txt"),
    packageJson: JSON.parse(ler("package.json")),
    packageLock: JSON.parse(ler("package-lock.json")),
  });
  if (erros.length) { console.error("Pins frouxos:\n- " + erros.join("\n- ")); process.exit(1); }
  console.log("Pins ok: Postgres por digest, pglast com hash, xlsx com integrity.");
}
