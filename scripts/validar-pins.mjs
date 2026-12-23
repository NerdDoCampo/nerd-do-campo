// v1.112 (auditoria v1.110 cruzamento B3): trava dos pins que nao sao
// npm/actions -- imagem do Postgres por digest (tag e mutavel), pglast
// com hash (--require-hashes) e xlsx por tarball com integrity no
// lockfile (o npm ci confere o sha512; sem integrity, tarball trocado
// no CDN entraria calado). Regredir qualquer um quebra o CI aqui.
// v1.113 (auditoria v1.112 cruzamento B1): a trava era regex de
// presenca com bypass facil -- "--require-hashes" num comentario
// passava, xlsx voltando p/ npm fazia a checagem sumir em silencio, e
// actions/Deno nao eram conferidos. Agora: linha de comando de verdade
// (comentario nao conta), xlsx OBRIGATORIAMENTE tarball https com
// integrity, todo `uses:` dos workflows por SHA de 40 hex, Deno em
// versao exata e pglast com hashes completos.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Linhas que sao comando de verdade (sem comentario puro).
const linhasDeComando = (texto) =>
  texto.split("\n").filter((l) => !/^\s*#/.test(l));

export function errosDePins({ ciYml, workflows = {}, requirements,
                              requirementsManuais = "", packageJson, packageLock }) {
  const erros = [];
  const comando = linhasDeComando(ciYml).join("\n");

  const imagem = comando.match(/^\s*image:\s*(\S+)/m)?.[1] ?? "";
  if (!/^postgres:[\w.]+@sha256:[0-9a-f]{64}$/.test(imagem))
    erros.push(`imagem do Postgres sem tag+digest sha256 no ci.yml: "${imagem}"`);

  // --require-hashes tem que estar na linha do pip install, nao em
  // comentario nem solto em outro passo.
  const linhaPip = linhasDeComando(ciYml)
    .find((l) => /pip install/.test(l) && /requirements\.txt/.test(l)) ?? "";
  if (!linhaPip.includes("--require-hashes"))
    erros.push("ci.yml instala pglast sem --require-hashes na linha do pip install");
  if (!/^pglast==[\w.]+/m.test(requirements))
    erros.push("scripts/requirements.txt sem pglast==versao-exata");
  const hashes = requirements.match(/--hash=sha256:[0-9a-f]{64}/g) ?? [];
  if (hashes.length < 10)
    erros.push(`scripts/requirements.txt com ${hashes.length} hashes sha256 (esperado >=10, wheels de todas as plataformas)`);
  if (/--hash=sha256:(?![0-9a-f]{64}\b)/.test(requirements))
    erros.push("scripts/requirements.txt com --hash malformado");

  // xlsx: tarball https do CDN e OBRIGATORIO (voltar p/ npm ^0.18.5
  // vulneravel nao pode fazer a checagem sumir em silencio).
  const xlsx = packageJson.dependencies?.xlsx ?? "";
  if (!/^https:\/\/.+\.tgz$/.test(xlsx)) {
    erros.push(`xlsx nao e tarball https no package.json: "${xlsx}" (npm xlsx e vulneravel/sem manutencao)`);
  } else {
    const travado = packageLock.packages?.["node_modules/xlsx"] ?? {};
    if (travado.resolved !== xlsx)
      erros.push(`xlsx: resolved do lockfile (${travado.resolved}) != tarball do package.json (${xlsx})`);
    if (!/^sha512-/.test(travado.integrity ?? ""))
      erros.push("xlsx: lockfile sem integrity sha512 do tarball");
  }

  // Actions por SHA de 40 hex em TODOS os workflows (tag e mutavel).
  for (const [nome, texto] of Object.entries(workflows)) {
    for (const linha of linhasDeComando(texto)) {
      const uso = linha.match(/uses:\s*(\S+)/)?.[1];
      if (uso && !/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/.test(uso))
        erros.push(`${nome}: uses sem SHA de 40 hex: "${uso}"`);
    }
  }

  // Deno em versao exata (faixa/latest muda o check das Edge sozinho).
  const deno = comando.match(/deno-version:\s*(\S+)/)?.[1] ?? "";
  if (!/^v\d+\.\d+\.\d+$/.test(deno))
    erros.push(`deno-version nao exata no ci.yml: "${deno}"`);

  // Gerador de manuais (B3): fpdf2/Pillow pinados exatos, senao PDF
  // regenerado em outra maquina diverge byte a byte do manifest.
  if (requirementsManuais) {
    for (const pacote of ["fpdf2", "Pillow"])
      if (!new RegExp(`^${pacote}==[\\w.]+`, "m").test(requirementsManuais))
        erros.push(`scripts/requirements-manuais.txt sem ${pacote}==versao-exata`);
  }
  return erros;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ler = (p) => readFileSync(p, "utf8");
  const workflows = Object.fromEntries(
    readdirSync(".github/workflows").filter((n) => n.endsWith(".yml"))
      .map((n) => [`.github/workflows/${n}`, ler(`.github/workflows/${n}`)]));
  const erros = errosDePins({
    ciYml: ler(".github/workflows/ci.yml"),
    workflows,
    requirements: ler("scripts/requirements.txt"),
    requirementsManuais: ler("scripts/requirements-manuais.txt"),
    packageJson: JSON.parse(ler("package.json")),
    packageLock: JSON.parse(ler("package-lock.json")),
  });
  if (erros.length) { console.error("Pins frouxos:\n- " + erros.join("\n- ")); process.exit(1); }
  console.log("Pins ok: Postgres por digest, pglast com hashes, xlsx tarball com integrity, actions por SHA, Deno exato, gerador de manuais pinado.");
}
