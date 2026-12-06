# Banco do Aciona: regras para mudanças

Valem para qualquer alteração em `supabase/`. Como rodar e as decisões de modelagem estão no [README.md](README.md).

## Migrações

- Crie com `npx supabase migration new <nome>`, com o nome em português e em `snake_case`, como as que já existem.
- Nunca edite uma migração que já está na `develop`: crie outra (`CREATE OR REPLACE` para trocar uma função).
- Abra a migração com um comentário `-- ORB-nn: o que muda`.

## Acesso

- Toda tabela tem RLS ligada, e a regra de acesso vive no banco, em política ou em função.
- Quem escreve e quem executa o quê se decide por `GRANT` e `REVOKE`, e função `SECURITY DEFINER` só nas condições da [decisão 0001](../docs/decisoes/0001-acesso-ao-banco.md).
- Função `SECURITY DEFINER` nova entra nas listas da [decisão 0001](../docs/decisoes/0001-acesso-ao-banco.md) e do `supabase/README.md` (Conta bloqueada), no mesmo PR.

## Testes

- Cada regra de acesso tem teste pgTAP: o que quem pode faz, e o que quem não pode não faz.
- Um arquivo `.test.sql` por assunto, na próxima numeração de `tests/`, aberto por `-- ORB-nn: assunto` e fechado por `finish()` e `ROLLBACK`.
- `npx supabase test db` roda todos.

## Histórico e concorrência

- `designacoes_responsavel` é histórico: nada se apaga e nada se edita além de fechar uma linha aberta. Teste que precisa de estado limpo desliga o gatilho `trg_designacoes_responsavel_historico` só dentro da transação (`ALTER TABLE ... DISABLE TRIGGER`, o `DELETE` e `ENABLE`), nunca em migração nem no seed.
- Função que grava com a versão que o cliente viu trava a linha com `FOR UPDATE`, confere a versão e recusa com `23505`; um índice único parcial cobre o caso sem linha. Sem `pg_advisory_xact_lock`.
- O pgTAP roda numa sessão só e não prova corrida: registre o roteiro de duas sessões `psql`, com a saída real, em `docs/evidencias/`.

## Dados fictícios

- O `seed.sql` só tem dados fictícios e só vale para o banco local. Nunca coloque dado real nele.
