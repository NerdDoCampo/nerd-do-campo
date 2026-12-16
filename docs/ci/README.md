# CI (integração contínua)

O workflow está pronto em `github-actions-ci.yml.txt`: push em `main`/`dev`
e pull request rodam `npm ci`, testes e build com warning virando erro.

Ele ainda não está ativo porque o token usado pelo assistente para empurrar
código tem só permissão de conteúdo (Contents: Read and write) — o GitHub
exige permissão específica de **Workflows** para criar/alterar arquivos em
`.github/workflows/` e recusou o push com 403.

Para ativar (uma vez só, pelo dono do repositório):
1. No GitHub, criar o arquivo `.github/workflows/ci.yml` colando o conteúdo
   de `github-actions-ci.yml.txt`; ou
2. Conceder a permissão Workflows ao token fino e pedir o push de novo.
