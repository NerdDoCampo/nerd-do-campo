# Edge Functions — fonte versionada

Fonte extraída em 2026-12-16 via API do Supabase (bundle de produção,
só o `source/index.ts` de cada uma; dependências fora) e mantida aqui
desde a v1.74. Desde a v1.97 o `verify_jwt` de cada função está
versionado em `supabase/config.toml`, espelhando a tabela abaixo
(mudar um, mudar o outro); o comando de deploy da
`notificar-solicitacao` mantém a flag explícita como cinto extra.

| Função | Quem chama | verify_jwt | Secrets |
| --- | --- | --- | --- |
| `criar-time-self` | `src/App.jsx` (autocadastro, com a anon key como Bearer) | **true** (padrão) | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (injetados); `RESEND_API_KEY` opcional (aviso de conta criada, best-effort) |
| `criar-usuario-time` | `src/Super.jsx` (token do superadmin) | **true** (padrão) | injetados |
| `notificar-solicitacao` | trigger `nova-solicitacao` do banco (sem JWT desde a v1.87) | **false** (desde a v1.87) | `NOTIFICACAO_SECRET` (obrigatório, fail-closed), `RESEND_API_KEY`, injetados |
| `manual-super` | `src/Super.jsx` (Ajuda, token do superadmin) | **true** (padrão) | injetados; só superadmin, demo recusada |
| `contato-email` | `src/contato.jsx` (perfil público e buscar adversário, token do admin logado) | **true** (padrão) | `RESEND_API_KEY` (obrigatório, sem secret responde 500 e não envia nem registra), injetados; demo recusada |

## Por que `notificar-solicitacao` é `verify_jwt=false`

Quem chama é o trigger `nova-solicitacao` (INSERT em
`solicitacao_time`), que não tem sessão de usuário. Até a v1.86 o
trigger embutia um `Authorization: Bearer` com a service_role; a v1.87
removeu esse Bearer do trigger e a proteção passou a ser só o segredo
compartilhado: o trigger envia o header `x-notificacao-secret` e a
função compara com o secret `NOTIFICACAO_SECRET`, recusando sem secret
configurado ou com valor divergente (401, não envia). A anon key é
pública, então `verify_jwt=true` não acrescentava proteção — só
exigiria um JWT válido qualquer. As demais funções seguem
`verify_jwt=true`: `criar-time-self` recebe a anon key (JWT válido) do
autocadastro e valida o resto no corpo; `criar-usuario-time` e
`manual-super` recebem o token do superadmin e ainda conferem o papel
no banco via `getUser`.

**Ordem importa:** deploy da `notificar-solicitacao` com
`verify_jwt=false` **antes** do SQL
`docs/banco/v187-porta-entrada.sql.txt` (que tira o Bearer do trigger).
Invertendo, o trigger passa a chamar sem JWT uma função que ainda exige
JWT e a notificação quebra em silêncio (o insert não falha).

## Deploy

```bash
supabase functions deploy criar-time-self
supabase functions deploy criar-usuario-time
supabase functions deploy notificar-solicitacao --no-verify-jwt
supabase functions deploy manual-super
supabase functions deploy contato-email
```

Deploy em produção só com o sim do dono. Sem a flag
`--no-verify-jwt`, um redeploy da `notificar-solicitacao` pode voltar
ao padrão `true` e quebrar o trigger — conferir o `verify_jwt` no
painel depois de qualquer deploy dela.

## Restauração (projeto novo)

Pré-requisito: banco restaurado pela cadeia de `docs/banco/README.md`
(snapshot + deltas da cadeia `docs/banco/cadeia.json` até a versão vigente; conferir o carimbo `config_sistema.versao_banco` no fim) e Auth configurado à parte. As Edge
Functions não moram no banco; numa restauração:

1. **Secrets primeiro** (painel: Edge Functions → Secrets, ou
   `supabase secrets set`): `NOTIFICACAO_SECRET` (valor novo, gerado na
   restauração) e `RESEND_API_KEY` (chave do Resend do projeto novo).
   `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` são
   injetados pelo Supabase, não cadastrar à mão. Nenhum valor mora
   neste repo.
2. **Deploy das 5 funções** com os comandos acima — a
   `notificar-solicitacao` com `--no-verify-jwt`, as demais no padrão
   `true`. Se o banco restaurado ainda estiver antes da v1.87 (trigger
   com Bearer), deployar a `notificar-solicitacao` sem JWT **antes** de
   rodar o delta v1.87, na ordem da seção anterior.
3. **Trigger `nova-solicitacao`**: trocar os placeholders do snapshot
   (`<PROJECT-REF>` na URL e o token) e garantir que o header
   `x-notificacao-secret` do trigger seja exatamente o valor cadastrado
   como `NOTIFICACAO_SECRET` no passo 1 — é o delta
   `docs/banco/v181-seguranca.sql.txt` que grava esse header
   (substituir `__NOTIFICACAO_SECRET__` ao rodá-lo) e o v1.87 que tira
   o Bearer preservando o header. Sem esse casamento, a função recusa
   tudo com 401 e nenhum e-mail sai (fail-closed de propósito).
4. **Smoke**: inserir uma solicitação de teste e conferir o e-mail;
   autocadastro de teste (`criar-time-self`); no Super, criar usuário
   de teste e abrir a Ajuda (`manual-super`); contato por e-mail entre
   dois times de teste com opt-in canal e-mail (`contato-email`, exige o
   delta v1.103 aplicado). Apagar os dados de teste depois.

## Contato por e-mail (v1.103)

`contato-email/index.ts` recebe `{id_time, mensagem}` com o token do
admin logado, valida a mensagem (10–1.000 caracteres), recusa demo e
chama a RPC `registrar_contato_email` com `service_role` (único papel
com execute): é a RPC que valida opt-in canal e-mail, time
público/ativo e os tetos 10/24h + 3/24h por destino no
`contato_admin_log`, devolvendo os e-mails só para a função. O envio
sai de `naoresponda@nerddocampo.com.br` com `reply_to` do chamador; a
resposta HTTP nunca contém o endereço do destino. Ordem de deploy:
delta `docs/banco/v1103-contato-email.sql.txt` **antes** da função e do
código (sem a RPC, a função responde erro genérico; sem a função, o
botão de e-mail falha no envio).

## Chave do Resend (v1.88)

`notificar-solicitacao/index.ts` (e `contato-email/index.ts` desde a
v1.103) lê a chave só do secret
`RESEND_API_KEY`, sem fallback embutido (removido na v1.88; a chave
antiga circulou no bundle, foi rotacionada e apagada — não reintroduzir
valor no código, teste de integridade barra). Sem secret, a função
responde 500 e não envia. A chave `Supabase SMTP` do Resend (e-mails
de login/recuperação do Auth) é outra e não deve ser apagada.

## v1.125 (banco B7)

`notificar-solicitacao`: assunto com `nomeSeguro` (sem quebra de
linha), `RESEND_API_KEY` lida na chamada (rotação pega sem reciclar
o isolate) e fetch com timeout de 15s. `criar-time-self`: o
fallback (kill-switch/limite) grava pela RPC
`registrar_solicitacao_fallback` (tetos 1/3/20 + insert atômicos
com advisory lock, só `service_role`) — **deploy desta Edge depois
do delta `v1125-barata`**; erro do registro histórico agora vai pro
log interno e o aviso de conta criada tem timeout.
