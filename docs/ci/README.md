# CI (integração contínua)

Ativo em `.github/workflows/ci.yml` desde 2026-12-16: push em `main`/`dev`
e pull request rodam `npm ci`, testes e build com warning virando erro.
Push novo cancela a rodada anterior da mesma branch/PR.
