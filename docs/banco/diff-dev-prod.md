# Diff dev × produção — 2026-12-16 (v1.74)

> **Fotografia vencida — regenerar antes de usar** (selo v1.100).
> Para o estado atual, rode `python3 scripts/conferir-banco-vivo.py`
> (somente leitura): ele compara dev × produção × cadeia e rotula o
> legado só-de-produção listado abaixo.

Extração somente leitura dos dois catálogos no mesmo dia. Produção
`nxztffulmvohduvudbhg`, dev `rvkzzmguvooeqjossjzb`.

| Item | Produção | Dev |
| --- | ---: | ---: |
| Tabelas | 40 | 40 |
| Views | 25 | 24 |
| Funções | 50 | 42 |
| Triggers | 34 | 28 |
| Policies (public+storage) | 172 | 165 |
| Índices avulsos | 69 | 56 |
| Constraints | 167 | 168 |
| Sequences | 34 | 34 |
| Buckets | 4 | 4 |
| Grants de coluna | 147 | 147 |

## Só em produção (legado nunca replicado no dev)

- Funções/triggers de validação: `fn_validar_camisa_partida`,
  `fn_validar_data_partida`, `fn_validar_gol_duplicado`,
  `fn_validar_participacao_cancelada`, `fn_validar_periodo_gol`,
  `fn_participacao_jogador_zero`, `fn_log_generico`,
  `user_has_access_to_time` (+ 6 triggers `trg_*` correspondentes).
- View `vw_calendario`.
- Policies antigas de storage (`escudos_auth_upload` etc.) e
  `escrita_autenticado_log` em `log_acao` — conferir se as de storage
  ainda permitem escrita sem prefixo de time (v1.73 fechou no dev;
  produção pode ter policy legada permissiva coexistindo).
- 13 índices FK avulsos e `uniq_mov_vendedor`.
- Unique `tipo_movimento_id_time_descricao_natureza_key`.

## Só no dev

- `ck_temporada_datas`, `uniq_tipo_mov_time_desc`,
  `uq_jogador_camisa_ativo`, `ux_participacao_partida_jogador`.
- Policies storage `public read escudos/jogadores/uniformes`.

## Leitura

Dev não é réplica fiel: produção tem validações legadas que o dev não
testa, e o dev tem travas que produção ainda não recebeu. Antes de
promover qualquer SQL, conferir neste diff se o objeto já existe em
produção com outro nome. Unificar os dois lados é trabalho próprio,
fora da v1.74.
