# Edge Functions — fonte versionada (v1.74)

Extraídas em 2026-12-16 via API do Supabase (bundle ESZIP de produção,
só o `source/index.ts` de cada uma; dependências fora). Dev e produção
tinham o mesmo tamanho de bundle nas três.

| Função | Quem chama | verify_jwt | Secrets |
| --- | --- | --- | --- |
| `criar-time-self` | `src/App.jsx` (autocadastro) | sim | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (injetados) |
| `criar-usuario-time` | `src/Super.jsx` | sim | idem |
| `notificar-solicitacao` | trigger `nova-solicitacao` | sim | `RESEND_API_KEY`, `NOTIFICACAO_SECRET` (v1.81: header `x-notificacao-secret` do trigger) |
| `manual-super` | `src/Super.jsx` (Ajuda) | sim | injetados; só superadmin, demo recusada |

## Mudanças na v1.74 (ainda NÃO deployadas)

- `criar-time-self`: vínculo do criador agora grava `eh_dono: true`
  (fail-closed da v1.72; antes gravava linhas completas de permissão
  sem marca de dono, então módulo novo nasceria negado).
- `notificar-solicitacao`: a chave do Resend estava **embutida no
  código** em produção. Aqui virou `Deno.env.get("RESEND_API_KEY")`.
  Antes de deployar: criar o secret no painel e **rotacionar a chave
  antiga** (ela circulou no bundle). Sem secret, a função não envia.

## Deploy

```bash
supabase functions deploy criar-time-self
supabase functions deploy criar-usuario-time
supabase functions deploy notificar-solicitacao
supabase functions deploy manual-super
```

Deploy em produção só com o sim do dono, junto da rotação da chave.
