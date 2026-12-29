# Banco de dados — snapshot versionável da estrutura

> **Fonte de restauração (desde a v1.74):** [`schema-producao.sql.txt`](schema-producao.sql.txt)
> (fotografia da produção) + [`seed.sql.txt`](seed.sql.txt) + deltas
> `v*.sql.txt` na ordem de [`cadeia.json`](cadeia.json) — **fonte
> única** da cadeia desde a v1.113 (auditoria v1.112, A1: as 3 cópias
> da lista divergiram e o delta v1.112 nunca foi executado no CI).
> Contrato (`validar-contrato.mjs`), ensaio (`ensaiar-sql.sh`, que
> desde a v1.124 reaplica a cadeia inteira sobre dado sujo) e
> conferência banco-vivo leem o
> mesmo arquivo; delta novo entra **só** no `cadeia.json`. O `schema.sql.txt`
> descrito abaixo é a fotografia histórica do **dev** de 2026-12-16 —
> referência de comparação, **não** é a fonte para restaurar produção.

## O que é o snapshot do dev (`schema.sql.txt`)

[`schema.sql.txt`](schema.sql.txt) é a fotografia da **estrutura** do banco do
Nerd do Campo (DDL = comandos que criam tabelas, funções, policies etc.).
Não tem nenhum dado de linha, senha ou token.

- **Origem:** Supabase **DEV**, ref `rvkzzmguvooeqjossjzb`, schema `public`
  mais buckets e policies do schema `storage`.
- **Data da extração:** 2026-12-16 (America/Sao_Paulo), somente leitura,
  direto do catálogo do Postgres (`pg_class`, `pg_proc`, `pg_policies` e as
  funções `pg_get_functiondef` / `pg_get_viewdef` / `pg_get_triggerdef` /
  `pg_get_constraintdef` / `pg_get_indexdef`).
- **Por que `.sql.txt` e não `.sql`:** o `push_dev.py` exclui arquivos `.sql`
  do envio ao GitHub. Com `.txt` o snapshot é versionado de verdade. Para
  executar, copie/renomeie para `.sql` no ambiente de destino.
- **Não é a produção.** É o dev na data acima. Antes de usar para qualquer
  restauração real, regenere a partir do ambiente certo e compare o diff.

## Conteúdo (contagens na extração)

| Item | Quantidade |
| --- | ---: |
| Tabelas (`public`) | 37 |
| Views | 24 |
| Funções (`public`) | 37 |
| Triggers (`public`) | 9 |
| Policies RLS em `public` | 137 |
| Policies RLS em `storage` | 13 |
| Índices (54 avulsos + 48 de PK/unique) | 102 |
| Constraints (37 PK, 11 unique, 45 check, 67 FK) | 160 |
| Sequences (28 de serial/`OWNED BY` + 6 de identidade) | 34 |
| Extensões | 6 |
| Buckets de storage | 4 |
| Grants de coluna | 147 |
| Enums/domínios próprios | 0 |

Inclui ainda: defaults e colunas identity, comentários de coluna, RLS
habilitado nas 37 tabelas (nenhuma com `force`), grants de schema, tabela,
view, coluna, sequence e função para `anon` / `authenticated` /
`service_role` / `public` (com `revoke` antes de cada bloco de grants, para
não sobrar privilégio que os *default privileges* de um projeto Supabase
novo concedem automaticamente), e os *default privileges* do schema
`public` no fim.

Todos os objetos de `public` pertencem ao papel `postgres` no dev; por isso
não há `ALTER ... OWNER TO` no arquivo — restaure conectado como `postgres`.

## Como regenerar

Com a CLI do Supabase (preferido), a partir de uma máquina com acesso ao
projeto — **nunca** grave a connection string nem a senha no repositório:

```bash
supabase db dump --db-url "postgresql://postgres:<SENHA>@db.<PROJECT-REF>.supabase.co:5432/postgres" \
  --schema public --file schema-novo.sql
```

Ou com `pg_dump` direto (somente estrutura, sem dados, sem owner):

```bash
pg_dump -h db.<PROJECT-REF>.supabase.co -U postgres -d postgres \
  --schema-only --schema=public --no-owner --no-privileges \
  -f schema-novo.sql
```

Atenção às diferenças de método:

- `pg_dump`/`supabase db dump` geram o DDL na ordem deles e incluem coisas
  que este snapshot trata à parte (grants, *default privileges*). Com
  `--no-privileges` os grants somem — se regenerar assim, confira os grants
  separadamente, porque aqui eles fazem parte da segurança (ex.: `anon` sem
  `select` de tabela em várias tabelas, só grants de coluna).
- Dump do schema `storage` inteiro traz as tabelas internas gerenciadas pelo
  Supabase; deste snapshot só interessam os **buckets** (configuração) e as
  **policies**. Regenere esses dois itens e compare.
- Depois de regenerar, compare com o arquivo atual (`diff`) e só substitua
  entendendo cada diferença. Atualize a data e as contagens neste README e
  no cabeçalho do arquivo.

## Ordem de restauração

Pré-requisito: um projeto Supabase novo (schemas `auth`/`storage` e papéis
`anon`/`authenticated`/`service_role` já existem) e conexão como `postgres`.
Num Postgres puro, esses papéis e schemas teriam de ser criados antes, e
funções que usam `auth.uid()` não funcionariam sem o schema `auth`.

O arquivo já está na ordem de execução; rode de cima para baixo:

1. Extensões (seção 1) — algumas são gerenciadas pelo Supabase
   (`supabase_vault`, `pg_net`); se o `create extension` falhar num projeto
   novo, habilite pelo painel (Database → Extensions) e siga.
2. Tipos, sequences e funções (seções 2–4). As funções vêm antes das
   tabelas com `check_function_bodies = false`, porque várias leem tabelas
   que ainda não existem nesse ponto.
3. Tabelas, `OWNED BY`, comentários e constraints (seções 5–7).
4. Índices avulsos (seção 8; os de PK/unique nascem na seção 7).
5. Views em ordem de dependência entre elas (seção 9).
6. Triggers (seção 10) — **antes de rodar**, troque os placeholders do
   trigger de webhook `nova-solicitacao`: `<PROJECT-REF>` pelo ref do
   projeto de destino e `<SUBSTITUIR-TOKEN-NA-RESTAURACAO>` pelo token
   válido daquele projeto. No dev esse trigger guardava a URL do próprio
   projeto e um token Bearer; nenhum dos dois foi gravado aqui.
7. RLS e policies de `public` (seções 11–12).
8. Buckets e policies de storage (seções 13–14).
9. Grants (seções 15–18) e, por último, *default privileges* (seção 19,
   que valem só para objetos criados depois).

**Atualização v1.74 (2026-12-16):** existe agora
[`schema-producao.sql.txt`](schema-producao.sql.txt) — snapshot da
**produção**, sanitizado (URL/token do webhook em placeholder) — e
[`seed.sql.txt`](seed.sql.txt) idempotente (tipo_time, posicao,
config_sistema, jogador 0; cidade IBGE de 5.570 linhas fica fora).
Restauração **ensaiada** no dev em schema descartável `ensaio_v174`
(snapshot de produção + seed): 40 tabelas, 25 views, 50 funções, 150
policies public, seed completo; schema apagado depois. O ensaio pegou
constraint sem schema qualificado no gerador, corrigido antes de valer.
Diff dev×produção em [`diff-dev-prod.md`](diff-dev-prod.md). Edge
Functions versionadas em `supabase/functions/` (ver `supabase/README.md`).

## Ressalvas — o que NÃO está aqui

- **Dados.** Nenhuma linha de nenhuma tabela. Restaurar a estrutura não
  traz times, jogadores, usuários nem nada. Os valores atuais das sequences
  também não estão: depois de carregar dados, ajuste com `setval` para não
  colidir com IDs existentes.
- **Edge Functions.** Não moram no banco; desde a v1.74 a fonte está em
  `supabase/functions/` e precisa ser redeployada à parte numa
  restauração (secrets fora do repo, ver `supabase/README.md`).
- **Auth.** Configuração de autenticação (provedores, Site URL, URLs de
  redirect, templates de e-mail, usuários) não vem do schema `public`.
- **Arquivos do storage.** Só a configuração dos 4 buckets
  (`comprovantes` privado; `escudos`, `jogadores`, `uniformes` públicos,
  com limites de tamanho e tipos de arquivo). Os arquivos em si, não.
- **Schemas gerenciados pelo Supabase** (`auth`, `storage` interno,
  `realtime`, `graphql`, `vault`, `extensions`, `supabase_functions`):
  fora do snapshot, exceto buckets/policies de storage. Os 11 triggers
  internos de `storage` e os 6 event triggers são do Supabase
  (`supabase_storage_admin`/`supabase_admin`) e já vêm num projeto novo.
  A publicação `supabase_realtime` não tinha nenhuma tabela de `public`
  na extração.
- **Segredos e variáveis de ambiente** (chaves do projeto, secrets das Edge
  Functions, token do webhook): nenhum foi gravado, de propósito.

**Atualização v1.83 (2026-12-16):** o SQL da v1.73 (isolamento entre times)
e o hotfix v1.73.1, que faltavam no repo, foram versionados como
[`v173-isolamento.sql.txt`](v173-isolamento.sql.txt) e
[`v1731-hotfix.sql.txt`](v1731-hotfix.sql.txt) (cópias dos SQLs de produção
executados na época). Com isso a cadeia de deltas versionados cobre
v1.73 → v1.73.1 → v1.75 → v1.76 → v1.78 → v1.80 → v1.81 → v1.81.1 → v1.82
sobre o snapshot de produção da v1.74 (a v1.74 foi a própria fotografia;
v1.77/v1.79 foram só front). Conferência somente leitura do catálogo de
**produção** em 2026-12-16: 40 tabelas, 25 views, 77 funções, 150 policies
em `public`, 16 em `storage`, view da v1.82 e `eh_conta_demo()` presentes.
O snapshot continua sendo a fotografia da v1.74 — para reproduzir a
produção atual, snapshot + deltas na ordem acima; regenerar a fotografia
inteira segue o procedimento "Como regenerar" (não foi refeita na v1.83
para não trocar um snapshot ensaiado por um não ensaiado).

**Atualização v1.84 (2026-12-16):** catálogo vivo de produção conferido
somente leitura achou divergência real do snapshot: dois triggers de
jogador 0 em `partida` (o legado `trg_partida_jogador_zero` sem guarda),
sem o índice único `ux_participacao_partida_jogador` e 15 partidas com
jogador 0 duplicado. O delta
[`v184-banco-reproduzivel.sql.txt`](v184-banco-reproduzivel.sql.txt)
deduplica sem perder gol (reaponta `gol`, soma contadores), cria o
índice único, dropa o trigger/função legados e deixa um trigger só,
guardado com `ON CONFLICT`. Cadeia de deltas passa a cobrir até a v1.84.

**Atualização v1.85 (2026-12-16):** delta
[`v185-autocadastro-freio.sql.txt`](v185-autocadastro-freio.sql.txt)
(idempotente) — tabela `tentativa_autocadastro` + RPC atômica e-mail+IP,
insert direto anon em `solicitacao_time` fechado, tetos em `log_erro` e
`avaliacao`, convidado Craque/presença com nome saneado e teto por link.
Cadeia de deltas passa a cobrir até a v1.85.

**Atualização v1.86 (2026-12-16):** delta
[`v186-leitura-modulo.sql.txt`](v186-leitura-modulo.sql.txt) — leitura por
módulo (premiação, avaliação pública mascarada, dados financeiros/pessoais
em tabelas privadas), buckets sem listagem, resíduos demo e integridade
craque/links/token. Cadeia de deltas passa a cobrir até a v1.86.

**Atualização v1.86.1 (2026-12-16):** delta
[`v1861-fechamento-fino.sql.txt`](v1861-fechamento-fino.sql.txt) depois do
v1.86 — FK diferível das tabelas privadas, estatística por módulo
partidas, links por tipo, demo fora do link da vitrine, checks/FKs de
voto e força/contato privados. Cadeia cobre até a v1.86.1.

**Atualização v1.87 (2026-12-18):** delta
[`v187-porta-entrada.sql.txt`](v187-porta-entrada.sql.txt) depois do
v1.86.1 — storage sem listagem nos buckets públicos (derruba policy de
leitura aberta por nome conhecido e por definição; `select` escopada ao
prefixo do time que edita), `solicitacao_admin` só para quem edita o
módulo time (grant anon revogado) e trigger `nova-solicitacao` sem
`Authorization: Bearer` embutido. **Pré-requisito de ordem:** deploy da
Edge `notificar-solicitacao` com `verify_jwt=false` **antes** deste SQL
(a função valida o segredo `x-notificacao-secret`, fail-closed; ver
`supabase/README.md`). Em produção na v1.87.1, listagem anônima vazia
nos 3 buckets conferida. Cadeia cobre até a v1.87.

**Atualização v1.87.1 (2026-12-18):** delta
[`v1871-bateria-dev.sql.txt`](v1871-bateria-dev.sql.txt) depois do v1.87
— `grant execute` de `pode_modulo`/`pode_modulo_temporada` para `anon`
(fail-closed: sem sessão devolve `false`; sem o grant a visão pública
morria com 42501 em vez de filtrar). Não revogar: é parte da leitura
pública. Cadeia cobre até a v1.87.1.

**Atualização v1.88 (2026-12-19):** delta
[`v188-fechamento.sql.txt`](v188-fechamento.sql.txt) depois do v1.87.1 —
defesa em profundidade nos grants do `anon` atrás da RLS: escrita anon
só `insert` em `log_erro` (sai o `insert` em `solicitacao_time` da
v1.78, já barrado pela policy da v1.85), `select` anon revogado nas
tabelas sensíveis que o front anônimo não lê (financeiro, links com
token, solicitações, usuários/permissões, votos, presenças, logs,
tabelas `*_modulo`, views `*_base`/`vw_calendario`/`vw_premiacao_*`),
`usage` de sequence só na do `log_erro`, `execute` revogado em função
de trigger e em `craque_apurar(text)` (só admin autenticado), drop
guardado da legada `user_has_access_to_time` (só dropa sem referência
no ambiente) e `ck_temporada_datas` validada só se não houver temporada
legada invertida (senão segue `NOT VALID` com aviso, sem corrigir dado
no escuro). Leitura pública, `pode_modulo` anon fail-closed e RPCs
públicas por token (`confirmacao_*`, `craque_dados`/`craque_votar`)
preservados e reafirmados. Views wrapper `vw_*` seguem sem
`security_invoker` de propósito: leem as `vw_*_base` (só `service_role`)
como dono e filtram por módulo/público; ligar `security_invoker`
exigiria abrir as `_base`/tabelas-base. Cadeia de deltas versionados:
snapshot v1.74 → v1.75 → v1.76 → v1.78 → v1.80 → v1.81 → v1.81.1 →
v1.82 → v1.84 → v1.85 → v1.86 → v1.86.1 → v1.87 → v1.87.1 → **v1.88**
(v1.73/v1.73.1 anteriores ao snapshot; v1.77/v1.79/v1.83 sem delta de banco).

**Atualização v1.89 (2026-12-20):** delta
[`v189-fechamento.sql.txt`](v189-fechamento.sql.txt) depois do v1.88 —
coluna `time.interno` (time de teste fora do diretório público; [DEMO]
segue `interno=false` no toggle), `search_path` fixo nas funções que
faltavam e exceção de sessão `postgres` direta no trigger
`proteger_time_modulo` (migração). Auth: senha mínima 8 e signup direto
fechado (autocadastro só pela Edge `criar-time-self`). Ensaio de
restauração executado no CI (`scripts/ensaiar-sql.sh`).

**Atualização v1.90 (2026-12-20):** delta
[`v190-fechamento.sql.txt`](v190-fechamento.sql.txt) depois do v1.89 —
interno não é público para `anon`: policies públicas e
`temporada_publica`/`participacao_publica` ganham `interno = false` no
ramo anon, `publico=false` nos internos e constraint
`ck_time_interno_nao_publico` (fecha também as views wrapper, cujo ramo
anon filtra `t.publico=true`). [DEMO] é `interno=false` (conferido
dev+produção), visão pública da demo intacta; gestor/super seguem
vendo o próprio time. Auth: complexidade mínima de senha
(`password_required_characters` letras:números, alinhado front+Edge;
vale na criação/troca/reset, senha antiga segue logando). HIBP segue
recurso Pro; segredo do trigger no Vault e rotação da `service_role`
antiga seguem decisão/escopo do dono. Ensaio SQL com asserts que falham
(contagens/RLS/policies) e filtro das views wrapper anon.
Cadeia de deltas versionados: snapshot v1.74 → … → v1.88 → v1.89 →
**v1.90**.

**Atualização v1.91 (2026-12-21):** sem SQL e sem mudança de banco —
fechamento de tela/erro de rede/cobertura (ver manual do Super).
**Decisão do dono registrada, não reabrir:** MFA do dono e rotação da
`service_role`/chave antiga não serão feitos; tetos de plano (HIBP é
recurso Pro) e autocadastro sem posse de e-mail seguem aceitos como
estão (sistema gratuito, risco assumido pelo dono em 2026-12-21).

**Atualização v1.92–v1.97 (2026-12-21):** sem delta SQL novo — a cadeia
segue snapshot v1.74 → … → v1.90. v1.92 contrato tela×banco no CI;
v1.93–v1.95 cobertura; v1.96 acessibilidade/bug do Super/foto privada;
v1.97 processo (trava de deploy, testes estáveis, cobertura dos
arquivos fracos, contrato das Edge Functions + jsonb parcial,
`supabase/config.toml` com `verify_jwt` versionado).

**Atualização v1.98 (2026-12-21):** delta
[`v198-bordas.sql.txt`](v198-bordas.sql.txt) depois do v1.90 (v1.91–v1.97
sem SQL) — estatística pública só de temporada pública
(`vw_estatisticas_jogadores_publica_base` p/ anon, wrappers com
`interno=false`), cota generosa por time (trigger + policy restritiva de
storage), RPC `limpar_campo_modulo` p/ apagar campo de módulo, baixos
B2/B3/B4 (whitelist de papel, dono não vira viewer, senha provisória
fail-closed, checks NOT VALID, redação/retenção de logs, oráculo de
existência fechado). M5 sessões com prazo é recurso Pro
(`402 entitlement_required` na API do dev) e M6 backup segue sem PITR no
plano gratuito — limites documentados no manual do Super. Cadeia de
deltas versionados: snapshot v1.74 → … → v1.90 → **v1.98**.

**Atualização v1.99 (2026-12-21):** delta
[`v199-medios.sql.txt`](v199-medios.sql.txt) depois do v1.98 —
`proteger_time_modulo` libera `service_role` (a faxina de fotos
legadas precisa atualizar `escudo_url` do time; anon/authenticated
seguem barrados). Faxina única dos objetos legados enumeráveis:
`scripts/faxina_fotos_legadas.py` (dry-run padrão; `--aplicar` move
pela API do Storage com sufixo de 128 bits e atualiza as URLs —
renomear a linha em `storage.objects` via SQL quebra o download,
provado no dev). Ordem em produção: delta v1.99 → faxina → código.
Cadeia: snapshot v1.74 → … → v1.90 → v1.98 → **v1.99**.

**Atualização v1.100 (2026-12-21, processo):** delta
[`v1100-processo.sql.txt`](v1100-processo.sql.txt) depois do v1.99 —
teto de tamanho do `log_erro` igual ao front (M4), cota por time nas
tabelas filhas (M3), RPC `imagem_referencias` p/ o front só apagar
imagem antiga sem referência (M2) e exceção de sessão SQL direta de
volta no `proteger_time_modulo` (B2). Cadeia: snapshot v1.74 → … →
v1.90 → v1.98 → v1.99 → **v1.100**.

**Atualização v1.102 (2026-12-21):** delta
[`v1102-contato-admins.sql.txt`](v1102-contato-admins.sql.txt) depois do
v1.100 (v1.101 sem SQL) — contato entre admins, versão 1 do plano:
opt-in por vínculo (`aceita_contato`/`canal_contato` em `usuario_time`,
nasce desligado), RPC `contato_disponivel` (só disponibilidade, sem
telefone), RPC `contato_admin_time` (revela telefone só p/ admin logado
de outro time, time público/ativo, teto 10/dia e 3/dia por destino, log
em `contato_admin_log` sem policy pública) e `definir_contato_admin`
(o próprio admin grava opt-in/canal/telefone). Cadeia: snapshot v1.74 →
… → v1.100 → **v1.102**.

**Atualização v1.103 (2026-12-21):** delta
[`v1103-contato-email.sql.txt`](v1103-contato-email.sql.txt) depois do
v1.102 — contato por e-mail pelo sistema, versão 2 do plano:
`contato_admin_log` ganha `canal` (default `'whatsapp'`), RPC
`contato_canal_disponivel` (só o canal `'whatsapp'|'email'|null`, sem
dado pessoal; anon perdeu o acesso depois — hoje só `authenticated`, conferido no catálogo v1.127) e RPC `registrar_contato_email` executável
**só por `service_role`** (a Edge Function `contato-email` valida o
token, a RPC valida admin/demo/membro/opt-in email/time público-ativo,
aplica os mesmos tetos 10/24h e 3/24h por destino no mesmo log e
devolve os e-mails só para a Edge — o endereço do destino nunca chega
ao navegador; responder vai ao chamador via reply-to). Ordem em
produção: delta v1.103 → deploy da Edge `contato-email`
(`verify_jwt=true`, secret `RESEND_API_KEY` já existente) → código.
Cadeia: snapshot v1.74 → … → v1.102 → **v1.103**.

**Atualização v1.104 (2026-12-21):** delta
[`v1104-fechamento-contato.sql.txt`](v1104-fechamento-contato.sql.txt)
depois do v1.103 — fechamento dos altos da auditoria v1.103: teto
anti-abuso do contato atômico (`pg_advisory_xact_lock` por chamador,
mesma chave nos dois canais, antes da contagem em `contato_admin_time`
e `registrar_contato_email`); rajada paralela não fura mais os limites
de 10/24h e 3/24h por destino. Cadeia: snapshot v1.74 → … → v1.103 →
**v1.104**.

**Atualização v1.105 (2026-12-21):** delta
[`v1105-medios-contato.sql.txt`](v1105-medios-contato.sql.txt) depois do
v1.104 — médios do contato da auditoria v1.104: teto de e-mail por
destino (10 recebidos/24h/time, lock `contato-destino:` além do lock do
chamador), log com `estado` pendente/enviado/falhou + `idempotencia`
(falha do Resend estorna via `finalizar_contato_email` só
`service_role`, retry com a mesma chave não duplica), trava antes da
leitura do destino, canal NULL validado, telefone apagável e RPC órfã
`contato_disponivel` removida. Ordem em produção: delta v1.105 →
deploy das Edges `contato-email` + `manual-super` → código. Cadeia:
snapshot v1.74 → … → v1.104 → **v1.105**.

**Atualização v1.108 (2026-12-22):** delta
[`v1108-medios-auditoria.sql.txt`](v1108-medios-auditoria.sql.txt)
depois do v1.105 — médios da auditoria v1.107 no contato: pendente
órfão expira em 15 min (reaper + mesma chave reativa), zap com teto
global por destino (10 revelações/24h/time + lock `contato-destino:`)
e `definir_contato_admin` serializando no lock do destino. Ordem em
produção: delta v1.108 → deploy Edge `contato-email` → código →
regerar a base de conteúdo (abaixo). Cadeia: … → v1.105 → **v1.108**.

**Atualização v1.112 (2026-12-23):** delta
[`v1112-baixos.sql.txt`](v1112-baixos.sql.txt) depois do v1.108 —
`security_invoker` nas 10 views `*_base` seguras + `VALIDATE` de 7
constraints (a 8ª, `ck_temporada_datas`, guardada: produção tem 2
linhas violando). Cadeia: … → v1.108 → **v1.112**.

**Atualização v1.118 (2026-12-23):** delta
[`v1118-token-hash.sql.txt`](v1118-token-hash.sql.txt) depois do
v1.112 — `link_confirmacao`/`link_craque` guardam só `token_hash`
(sha256 hex); a migração hasheia os tokens vivos (link já
compartilhado segue valendo) e as 5 RPCs comparam o hash do token
recebido. Defaults futuros (M3): revogar os de `supabase_admin`
responde 42501 (gerenciado); compensação em
`docs/operacao-pendencias-dono.md` + invariantes na conferência e
trava de RLS no contrato. Ordem em produção: SQL e front na mesma
janela (front velho grava a coluna `token` que some) → regerar a
base de conteúdo. Cadeia: … → v1.112 → **v1.118**.

**Atualização v1.113 (processo):** cadeia vira fonte única
([`cadeia.json`](cadeia.json), acima); o ensaio do CI executa e
reaplica o último delta derivado da lista (v1.112 incluso, com
asserts de `security_invoker`/`convalidated`), reaplica o seed e os
pisos de contagem subiram p/ perto do real (tabelas/views/funções/
policies/triggers/buckets/seed/sequences). O seed ganhou `setval`
das sequences dos ids explícitos (`tipo_time`/`posicao`/`jogador`):
restaurar do zero não colide mais nos primeiros inserts. Cidade
(IBGE) segue fora do seed, mas com fonte/script versionados desde a
v1.115: `node scripts/importar-cidades-ibge.mjs > /tmp/cidades.sql`
(API pública do IBGE, 5.571 municípios, SQL idempotente por
`codigo_ibge` + `setval`) e aplicar depois da cadeia+seed — sem ela
o ambiente do zero não é utilizável (cadastro sem lista de cidade).
**v1.115 (restauração completa provada):**
`scripts/ensaio-restauracao-completa.py --backup <arquivo.cms>` num
Postgres vazio aplica a cadeia inteira, carrega os dados do backup
nas tabelas reais, sequences e `auth.users` sem senha, e confere
contagem/hash por tabela + estrutura (tabelas/views/funções/
policies/RLS/buckets). Provado em 2026-12-23 com o backup real do
dia: 47 tabelas, 19.043 linhas, 27 views, 102 funções, 154
policies, 4 buckets, 25 usuários Auth sem senha. Achado da prova:
`temporada.ck_temporada_datas` é violada por linha real de produção
(constraint guardada/não validada desde a v1.112) — o script
rebaixa p/ `NOT VALID` durante a restauração e reporta, igual ao
estado de origem. No CI roda a versão `--sintetico` (round-trip do
banco ensaiado, sem dado real). Limites que seguem: senha de Auth
(usuário redefine), arquivos do Storage (só inventário, assumido),
Edge/envs/Vercel (repo + redeploy). Trava repo×cron do script de
backup: `python3 scripts/backup_semanal.py conferir-copia`.

Processo ao redor do banco (v1.100):
- **Backup diário criptografado** (nome do script segue `backup_semanal.py` por histórico; processo diário desde a v1.111) (`scripts/backup_semanal.py`, cópia
  idêntica à que o cron roda em `~/workspace/nerd-do-campo/`):
  exportação atômica numa instrução SQL só (snapshot único), arquivo
  `.json.gz.cms` (AES-256 + chave pública RSA), manifesto externo
  assinado, permissões 700/600, retenção de 14 podada só depois de
  ensaio verde, ensaio no dev com contagem/hash/FK órfã/sequences e
  schema sempre apagado. **v1.107:** o modo `tudo` também envia a
  cópia criptografada+manifesto+assinatura para a caixa do sistema
  (nerddocampo10@gmail.com, assunto `[BACKUP-NERD]`, retenção de 14 na
  caixa) e ensaia a restauração baixando essa cópia externa antes de
  podar qualquer retenção. A chave privada nunca vai nesse e-mail:
  **a cópia dela já está com o dono, fora da máquina e separada da
  caixa** (2026-12-22); sem ela, o anexo não abre. **v1.108:** o
  ensaio externo baixa o arquivo recém-enviado (nome exato + sha256
  conferido), manifesto/assinatura são obrigatórios (fail-closed;
  backup em claro só com `--permitir-claro`) e há teste automatizado
  (`scripts/backup_semanal.test.py`, no CI). Limites: storage só
  inventário, auth sem senha.
- **Banco vivo × cadeia**: `python3 scripts/conferir-banco-vivo.py`
  (somente leitura, máquina do dono com o conector Supabase) compara
  dev × produção × cadeia e sai com código 2 se houver divergência.
  Roda em cron semanal na máquina do dono; **não bloqueia deploy**.
  **v1.107:** compara também o conteúdo (hash normalizado de funções,
  views, policies e triggers) dev × produção e vivo ×
  `conteudo-conhecido.json` (base versionada). Legado conhecido fica
  rotulado sem alarme; mudança de conteúdo, objeto novo ou sumido
  alarma. **v1.108:** a normalização preserva literal (`'Ativo'` ≠
  `'ativo'`) e o conteúdo cobre também colunas/constraints/índices/
  flag RLS/dono das tabelas, grants (ACL), `permissive` da policy,
  `tgenabled` do trigger e opções da view. Depois de um delta aceito,
  regerar a base com `--gerar-base --confirmar-divergencia-conferida`
  (sem a flag de confirmação, o script só lista o que mudaria e sai
  2 sem gravar) e commitar junto. **v1.110 (cobertura completa):**
  grants de coluna (`attacl`), config dos buckets, `pg_default_acl`,
  event triggers, extensões, publicação realtime, config de Auth
  (segredo fora do hash, só presença) e Edge Functions deployadas ×
  repo (fonte original extraída do sourcemap do bundle, hash ×
  `supabase/functions/`; `verify_jwt` × `supabase/config.toml`).
  ACL nula ≠ vazia e cast fora de literal não é mais mascarado.
  Defasagem conhecida (legado, divergência dev×prod conferida, Edge
  aguardando deploy) fica rotulada na base sem alarme; mudança nova
  alarma. Rodada baixa ~45 MB de bundles Edge (semanal, aceito).
- **E2E real de RLS no dev (v1.110)**: `scripts/e2e-rls-dev.py`
  prova comportamento anon/authenticated/demo via REST/Auth contra o
  banco dev (leitura pública, escrita anon barrada, isolamento entre
  times, demo somente leitura; 23 cenários). Desde a v1.121 roda
  **no push** quando o banco muda (job `e2e-rls-dev` do `ci.yml`,
  na trava de deploy; v1.122 diff contra `before`/base + `ci.yml`
  nos gatilhos) e segue no workflow `.github/workflows/e2e-dev.yml`
  agendado semanal + manual (v1.111) como rede de fundo, com secrets
  só do dev (`E2E_*`) ou local; o script recusa o ref de produção.
  Desde a v1.113 SKIP de cenário obrigatório **falha** a rodada
  (exit 1): demo fora do ar não deixa mais o workflow verde sem prova.
- **Carimbo `versao_banco` (v1.122)**: todo delta a partir do
  `v1122-barata` grava `config_sistema.versao_banco` com a versão
  dele (chave pública de leitura na policy `sel_config_sistema`);
  desde a v1.125 o vigia de deploy exige carimbo **igual** à versão
  servida e sonda as 5 Edge, e o E2E RLS da trava exige carimbo do
  dev igual ao `package.json` do commit. Delta novo atualiza o
  carimbo junto.
  Invariantes da conferência (v1.118 + v1.122): tabela public sem
  RLS, `default_acl` de postgres/public permissivo, default
  **global** de EXECUTE ausente/permissivo (função nova nasce
  executável por PUBLIC), função em public via PUBLIC e SECURITY
  DEFINER sem `search_path` reprovam mesmo regerando a base.
- **Deploy que pula não é mais silencioso**: trava com poll de 30s,
  espera de 22min, token opcional `GITHUB_TOKEN_READONLY` nas envs da
  Vercel e ALERTA destacado no log; workflow `conferir-deploy.yml`
  confere pós-CI se o domínio serve a versão do commit e falha
  (e-mail do GitHub) se não servir em ~25min. Desde a v1.113 o vigia
  (`scripts/conferir-deploy.mjs`) baixa **todos** os chunks do
  asset-manifest e chama a API pública do Supabase do ambiente com a
  anon extraída do bundle (ou secret de leitura por ambiente). Atenção: workflow de
  `workflow_run` só passa a rodar depois que o arquivo estiver na
  branch padrão (`main`).

- **Ensaio cadeia inteira + dado sujo (v1.124, auditoria v1.121
  cruzamento M5)**: `scripts/ensaiar-sql.sh` semeia linhas sujas
  plausíveis de produção (`scripts/ensaio-dado-sujo.sql.txt`:
  temporada com datas invertidas, craque de outro time, link de
  token curto, telefone/valor nas colunas velhas) antes dos deltas
  e **reaplica todos os deltas** (não só o último); asserts e
  fixture de resposta rodam sobre o estado final. Guardas
  acrescentadas aos deltas v1.86 (limpeza por `token` puro só se a
  coluna existir — pós-v1.118 ela some) e v1.87 (Bearer vazio do
  placeholder) p/ reaplicação não quebrar; banco vivo não muda
  (delta antigo não é reaplicado em produção). O dado sujo achou
  craque de outro time não anulado — o delta `v1124-processo`
  anula (partida e encontro) + carimbo `versao_banco = 1.124.0`.
  Limite: dado sujo sintético não prova o dado real de produção.

- **Barata processo+abuso (v1.125, auditoria rigorosa v1.124)**:
  delta `v1125-barata` — freio do `log_erro` com `criado_em` do
  servidor + lock global + policy de 5 minutos (retroagir não fura
  mais os tetos 10/h e 1000/dia) e avaliação idem com lock por
  usuário; `log_redigir` com `token_hash`/contato/comprovante e
  `valor` só de `config_sistema`; `link_craque` único por
  `(tipo, id_ref)` garantido na cadeia (o índice já existia no
  banco vivo), lock explícito do teto de convidados e votado
  >0/ativo; `registrar_solicitacao_fallback` atômico só
  `service_role` (tetos 1/3/20 do fallback do autocadastro, Edge
  `criar-time-self` deploya **depois** do delta); mensagens de
  tenant/importação genéricas e cast inválido como
  `dados_invalidos`; carimbo `versao_banco = 1.125.0`. Pisos do
  ensaio SQL = contagem real (47/154/104/27/77).
- **Telas/acessibilidade + cotas (v1.126, auditoria rigorosa
  v1.124)**: delta `v1126-telas-cotas` — teto de bytes do storage
  por bucket/prefixo de time (200 MB, soma de `metadata->>'size'`
  com advisory lock, trigger em INSERT **e** UPDATE nos buckets
  `escudos`/`jogadores`/`uniformes`; contagem de 1000 objetos no
  mesmo trigger; service/superadmin fora, `comprovantes` fora) e
  58 checks de comprimento do texto livre (observações 5000,
  URL/link 2048, nome 100–200, e-mail 254, telefone 20), guardados
  NOT VALID → VALIDATE se o dado couber; carimbo
  `versao_banco = 1.126.0`. Pisos do ensaio: 47/154/105/27/77
  (+1 trigger no storage). Sem Edge nova nesta versão.
- **Profundidade (v1.127, auditoria rigorosa v1.124)**: delta
  `v1127-profundidade` — `vw_gols_partida` otimizada sem abrir
  superfície (base sem `security_invoker` e sem grant direto;
  wrapper com ramo anon separado por `auth.role()`, sem chamar
  `pode_modulo` p/ anon; guarda idêntica: anon só temporada+time
  públicos, logado superadmin/módulo partidas); carimbo
  `versao_banco = 1.127.0`. Fora do schema: contrato de resposta
  semântico + contrato Edge, E2E navegador/RLS ampliados, ratchet
  de cobertura, backup com gerações/sanidade/carimbo DDL/chave de
  assinatura separada, telas M4/M6/M9/M10. Edge `manual-super`
  redeployada só pelo manual novo.
- **Barata (v1.128, auditoria rigorosa v1.127)**: delta
  `v1128-barata` — baixos baratos de banco: guarda anon das 4 views
  de turma alinhada com `time.interno=false` (B5);
  `confirmacao_dados`/`craque_apurar` VOLATILE, fora de GET com
  token na URL (B2); índices nas FKs `voto_craque` votante/votado
  (B4); tetos generosos de placar/gols/assistências (999) e valor de
  vigência (≤ 999999.99, 2 casas), guardados NOT VALID → VALIDATE
  (B8); carimbo `versao_banco = 1.128.0`. Fora do schema: idioma
  EN/ES com fallback e tentar de novo (alto A1), média de avaliações
  sem NaN, backup com assinatura legada só p/ formato antigo,
  sanidade por tabela/semanal e carimbo conferido na restauração,
  helper de push versionado com ancestralidade e varredura de
  segredo no CI. Decisão registrada (B6): senha provisória não barra
  superadmin por anti-lockout (a conta do dono não pode ficar presa
  fora do sistema); admin de time segue barrado. Edge
  `manual-super` redeployada só pelo manual novo.
- **Telas+banco (v1.129, auditoria rigorosa v1.127)**: delta
  `v1129-telas-banco` — banco M2: função `times_com_modulo(modulo,
  acao)` (conjunto de times do usuário, semântica idêntica a
  `pode_modulo`, superadmin vê todos, senha provisória não vê) e as
  11 views wrapper de estatística/turma/premiação sem função por
  linha (`id_time IN (select times_com_modulo(...))`); ramo anon
  público inalterado (`interno=false`), premiação segue sem SELECT
  para anon; carimbo `versao_banco = 1.129.0`. Banco M1 fora do
  schema: invariantes novas na conferência (objeto em `public` com
  dono ≠ postgres e policy permissiva fora das tabelas de
  referência reprovam mesmo regerando a base) e os helpers de push
  rodam `conferir-banco-vivo.py --invariantes` antes de empurrar —
  conferência vira bloqueio de deploy. Telas Md1/Md3–Md6/Md8 no
  front. Edge `manual-super` redeployada só pelo manual novo.
- **Barata (v1.130, auditoria geral v1.129)**: delta `v1130-barata`
  só de carimbo `versao_banco = 1.130.0`, sem schema. Fora do
  schema: telas M1/M2/M4/M5/M8 + XS, backup com assinatura legada só
  com `--aceitar-legado` explícito e cruzamento manifesto×pacote
  (rodada real formato 3 provada), bypass `NDC_REPO_ROOT` do push
  fechado. Edge `manual-super` redeployada só pelo manual novo.
- **Telas+banco (v1.131, auditoria geral v1.129)**: delta
  `v1131-telas-banco` — banco M2 cota residual: `solicitacao_admin`
  500, `time_interno` 200, `tipo_movimento` 500 e `encontro_jogo`
  20.000 ganham `zz_trg_cota_time` (ramo novo via encontro);
  tetos de linhas em ordem do uso real (partida/encontro 2.000,
  participacao/encontro_participacao 60.000, gol/mensalidade/
  movimento_caixa/confirmacao_presenca 30.000, voto_craque/
  evento_vendedor 20.000); storage por bucket jogadores
  100 MB/500 objetos, escudos/uniformes 20 MB/200 (600→140 MB por
  time); teto de 20 times como dono por conta
  (`cota_times_dono`); carimbo `versao_banco = 1.131.0`. Banco M1
  fora do schema: invariantes novas bloqueiam o push — policy
  ampla sem literal `true`, grant amplo e objeto vivo fora da base
  conhecida e da cadeia. Telas M3/M6/M7 no front. Edge
  `manual-super` redeployada só pelo manual novo.
- **Profundidade (v1.132, auditoria geral v1.129)**: delta
  `v1132-profundidade` — baixos de banco: B6 checks declarativos
  guardados (encontro/tipo_time status, origem das vigências/caixa/
  solicitação, idempotência do contato, hash_marcado), B9 ramo
  público das views também p/ logado sem vínculo (interno=false
  mantido, sem duplicar dono), B1 retenção de dado pessoal
  (solicitação decidida >365d apaga; nome de convidado antigo
  anonimiza), B7 freio do log_erro com lock por hash + try-lock
  global, B8 `log_redigir` por allowlist de colunas por tabela
  auditada, B4 anti-lockout do super documentado no comentário da
  função; carimbo `versao_banco = 1.132.0`. Fora do schema:
  contrato semântico completo, E2E ampliado com sentinela, axe no
  CI, dependências high com prazo, bordas de Edge e reautenticação
  na troca de senha. Edges redeployadas: `manual-super`,
  `criar-time-self`, `notificar-solicitacao`.
