# Pendências de operação que dependem do dono

Criado na v1.118.0 (auditoria da v1.115, médio "dependência da máquina
do dono" e médio "defaults futuros"). Nada aqui foi ativado sem
concessão do dono; este arquivo é o registro honesto do que falta e
do que já compensa.

## 1. Proteção da branch `main` no GitHub — NÃO ativada

- O token fino do GitHub usado pela automação tem Contents, Workflows,
  Secrets e Actions (leitura e escrita) só neste repositório.
  **Administration não foi concedido**: a consulta de proteção da
  `main` respondeu 403 "Resource not accessible by personal access
  token" em 2026-12-23.
- Para ativar, um dos dois caminhos, decisão do dono:
  1. Conceder **Administration: Read and write** ao token (mesmo
     caminho dos outros acessos, pelo cartão seguro) e a automação
     configura: exigir o CI verde (`test`) antes de merge/push direto
     na `main`, sem apagar a branch.
  2. Ativar manualmente em Settings → Branches → regra para `main`
     com required status check do workflow CI.
- Enquanto não ativa, a compensação vigente é o fluxo: push só pelos
  scripts com verificação árvore a árvore, CI a cada push, trava de
  deploy aguardando CI verde no commit e vigia de deploy conferindo
  página, bundle, chunks e API. O risco residual é um push direto
  errado na `main` ir ao ar antes do CI reprovar.

## 2. Alarme externo do backup — NÃO existe

- O backup diário (04:41 America/Sao_Paulo, retenção 14, cópia
  externa na caixa do sistema) roda **nesta máquina**. Se ela parar,
  ninguém é avisado de fora: o relatório de falha só sai se a máquina
  estiver viva para mandar.
- Para existir alarme de verdade é preciso um serviço fora da
  máquina (ex.: monitor de "sinal de vida" que avisa quando o backup
  diário não pinga). Isso é conta/serviço novo, decisão e custo do
  dono — não foi contratado nem configurado.
- Compensação vigente: cópia externa diária por e-mail com ensaio de
  restauração; a ausência do e-mail do dia é o sinal manual de que
  algo parou.

## 3. Defaults futuros do banco (M3) — não revogáveis, com travas

- Medido em 2026-12-23 no dev: os defaults do papel `postgres` em
  `public` concedem só a `service_role`. O permissivo é o
  `supabase_admin` (concede tudo a anon/authenticated/service_role
  para objeto futuro criado por esse papel).
- Revogar foi tentado no dev e o Supabase respondeu
  **42501 permission denied to change default privileges** — é
  gerenciado pela plataforma, não dá para revogar com o papel do SQL.
- Travas que compensam, desde a v1.118:
  - `scripts/conferir-banco-vivo.py` reprova tabela `public` sem RLS
    e default de `postgres` concedendo a anon/authenticated/PUBLIC,
    nos dois ambientes e também ao regerar a base (base nova não
    abençoa objeto aberto).
  - `scripts/validar-contrato.mjs` reprova delta que cria tabela
    `public` sem `enable row level security` da mesma tabela no
    mesmo arquivo (roda no CI a cada push).
  - A conferência de conteúdo continua hasheando `default_acl`:
    mudança nos defaults aparece como divergência.
- Objeto criado fora de delta (painel do Supabase) continua coberto
  pela conferência do banco vivo na próxima rodada.
