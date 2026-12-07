# 0004. Encaminhamento da ocorrência

Registra como o Aciona guarda quem responde por cada ocorrência, as regras que a API e o banco seguem e o porquê de cada escolha.

## Contexto

O síndico precisa assumir uma ocorrência ou delegá-la a alguém do condomínio. O responsável da área ([decisão 0003](0003-responsavel-por-area.md)) é só configuração: ele não encaminha nada. Até aqui, o síndico também podia mudar o `status` direto na tabela, sem deixar registro de quem mudou nem de quando.

## Decisão

1. **Histórico em vez de coluna.** O responsável atual é o do último encaminhamento em `eventos_ocorrencia` (por `criado_em` e, no empate, pelo maior `id`). `ocorrencias` não ganha coluna: `authenticated` lê a tabela inteira, e uma coluna de responsável a mostraria ao morador que registrou. A tabela é só de inserção, com RLS ligada e nenhum acesso direto, e guarda tipo, autor, data e responsável, para o ORB-21 montar a linha do tempo. Hoje o único tipo é `encaminhamento`.
2. **O status só muda por função, junto com o histórico.** A política `ocorrencias: sindico atualiza` e o `GRANT UPDATE (status)` saíram. Encaminhar grava `em_andamento` e o evento na mesma transação.
3. **Sem `CHECK` entre status e responsável.** O Agendar, que ainda não existe, mantém a ocorrência Registrada já com responsável. Também há ocorrência Em atendimento sem encaminhamento nenhum, e ela pode ser encaminhada.
4. **`23505` e `alterado`.** A função trava a ocorrência com `FOR UPDATE`. Pedir a pessoa que já responde não grava nada e devolve `alterado: false`, para o duplo clique, o reenvio e duas abas não virarem erro nem um segundo evento. Pedir outra pessoa, ou encaminhar uma ocorrência resolvida que não é daquela pessoa, é recusado com `23505`: a API responde 409 `responsavel_alterado` **sem reler o estado**, e o front faz o `GET` de novo. Este card não troca o responsável: encaminhar não tem volta. Duas sessões de verdade foram exercitadas em `docs/evidencias/2026-12-07-orb-116-corrida-encaminhamento.txt`.
5. **Usuário nulo significa assumir.** `encaminhar_ocorrencia(numero, usuario)` com o usuário nulo faz de quem chama o responsável. Assim o autor e quem assume saem do token, nunca do corpo do pedido, e assumir não exige área. Na API, `assumir` com `usuario_id` no corpo é recusado: a intenção ambígua não pode virar uma atribuição sem volta.
6. **Delegar é para qualquer elegível do condomínio**, não só da área da ocorrência: vínculo, perfil e ao menos uma área ativa, mesmo com a conta bloqueada. É a regra de `pessoas_elegiveis`, escrita uma vez em `pessoa_elegivel_na_area`, em que a área nula vale por qualquer área. Pessoa de outro condomínio, sem perfil ou inexistente recebe a mesma recusa (`22023`).
7. **Chaves no padrão de `designacoes_responsavel`.** `ocorrencia_id` e `responsavel_id` são `ON DELETE RESTRICT`; `autor_id` é `ON DELETE SET NULL`. Um gatilho barra `DELETE` e qualquer `UPDATE` que não seja o autor virar nulo, para qualquer papel do banco: o histórico não se apaga em cascata nem se reescreve.
8. **Só o síndico vê o responsável.** `encaminhamento_da_ocorrencia` é a única leitura do responsável e do autor, usada pela fila e pela consulta. Como a fila a chama linha a linha, para quem não é síndico do condomínio, ou com a conta bloqueada, ela não devolve nada, em vez de recusar com `42501` e derrubar a consulta inteira. Ela devolve o nome, nunca o telefone, e nenhum acesso novo a `perfis` foi aberto.
9. **Área e papel filtrados no banco, com a ordem explícita.** Em `pessoas-elegiveis`, `area_id` filtra e `area_primeiro` só ordena; os dois juntos são recusados, porque pedem listas diferentes. A API manda `order=atende_area.desc,nome_completo.asc,usuario_id.asc`, para a paginação não depender da ordem interna da função, e o `usuario_id` desempata nomes iguais. Em `meus-condominios`, `papel` filtra antes de paginar, para o `total` e as páginas contarem só o que foi pedido.
10. **Contrato HTTP.** `GET` e `PUT /ocorrencias/{numero}/encaminhamento`, com a tabela de erros em `api/CONTRATOS.md`. Nenhuma falha nova: o encaminhamento reaproveita as de `api/src/http/falhas.mjs` ([decisão 0002](0002-formato-de-erro.md)). Como na classificação, a API lê a ocorrência com o token da pessoa antes de gravar: quem não a enxerga recebe 404.

## Consequências

- Uma ocorrência já encaminhada não se apaga, e quem já recebeu uma ocorrência não se apaga do Auth sem decisão da equipe sobre o histórico. `TRUNCATE` não é coberto pelo gatilho.
- Errou o responsável, não há como trocar por esta rota. A troca fica para um card próprio.
- **Aceito: quem perde a área ou o vínculo depois de receber a ocorrência continua como responsável dela.** A troca não faz parte desta entrega (ORB-20, Escopo: "A primeira entrega cobre a atribuição inicial. A troca de responsável fica para uma próxima etapa."), e a ocorrência não fica presa, porque o síndico pode concluí-la (ORB-21: "o responsável atribuído ou o síndico autorizado conclui").
- A fila ganha `responsavel` só nos itens do síndico, calculado por linha pela função do item 8.
- O front não muda neste card.

## Origem

- ORB-116, o backend de assumir e delegar (esta decisão).
- ORB-57 e [decisão 0003](0003-responsavel-por-area.md), o responsável por área e o padrão do histórico.
- ORB-60, quem é elegível.
- ORB-87, a leitura antes da gravação.
- ORB-21, a linha do tempo, e ORB-20, a sugestão de responsável.
