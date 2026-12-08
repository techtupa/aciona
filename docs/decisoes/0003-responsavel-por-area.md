# 0003. Responsável por área e condomínio

Registra como o Aciona guarda quem é o responsável de cada área num condomínio, e as regras que a API e o banco seguem. Cada regra diz de qual card vem.

## Contexto

O síndico precisa de uma configuração clara: para cada área do condomínio, quem atende. Ela é só configuração: não reatribui nenhuma ocorrência já encaminhada, e a sugestão de responsável para uma ocorrência é de outro card. O que vale hoje para "quem pode atender uma área" é a associação da pessoa à área no vínculo com o condomínio (`vinculos_areas`, ORB-60). Faltava dizer quem **é** o responsável, com histórico e sem duas pessoas na mesma área.

## Decisão

1. **Uma linha por período, em `designacoes_responsavel`.** Condomínio, área, pessoa, início, quem designou e, ao terminar, fim, motivo (`substituida`, `desassociada` ou `perdeu_area`) e quem encerrou. Trocar fecha a linha e abre outra; desassociar só fecha. Um gatilho barra `DELETE` e qualquer `UPDATE` que não seja fechar uma linha aberta, para qualquer papel do banco. Cada mudança guarda autor e data (ORB-19, estados e exceções) e o histórico se preserva (ORB-54). A tabela não tem chave para `vinculos` nem `vinculos_areas`, porque o `CASCADE` levaria o histórico junto.
2. **Um responsável por área e condomínio.** Um índice único parcial (`condominio_id`, `area_id` onde `fim_em` é nulo) garante, sem sobrescrita silenciosa nem duplicidade (ORB-19). A mesma pessoa pode responder por várias áreas.
3. **Concorrência sem `pg_advisory_xact_lock`.** O pedido traz a designação que o cliente viu (`null` se a área estava sem responsável). A função trava a linha aberta com `FOR UPDATE` e a confere com ela. Se mudou, ou se duas sessões abriram a área juntas (o índice único), o banco recusa com `23505`, e a API responde 409 `responsavel_alterado`, **sem reler a lista**: o front faz o `GET` de novo. Repetir o mesmo pedido não muda nada e devolve `alterado: false`. Duas sessões de verdade foram exercitadas em `docs/evidencias/2026-12-02-orb-57-corrida-de-duas-sessoes.txt`.
4. **Elegível para aquela área**, não só "no condomínio". A pessoa precisa ter a área ativa no vínculo daquele condomínio e ter perfil, em qualquer papel e mesmo com a conta bloqueada (a designação não concede acesso). É a regra de `pessoas_elegiveis` (ORB-60), escrita uma vez em `pessoa_elegivel_na_area`. Pessoa de outro condomínio, sem perfil ou inexistente recebe a mesma recusa (`22023`, 400 `dados_invalidos` no campo `usuario_id`), para ninguém descobrir quem existe em outro condomínio (ORB-19: quem PODE é uma coisa, quem É é outra).
5. **Perdeu a área, deixa de ser responsável, e não volta sozinha.** Um gatilho em `vinculos_areas` fecha a designação com `perdeu_area` quando a área é apagada (inclusive pelo `CASCADE` do vínculo) ou quando pessoa, condomínio ou área da linha mudam. Recuperar a área não reabre a designação: uma designação sem autor e sem data contraria o ORB-19, e o histórico se preserva (ORB-54). O síndico designa de novo, se quiser.
6. **Área inativa não recebe responsável novo, mas nada se perde.** O `PUT` é recusado (`23514`, 400 `dados_invalidos` no campo `area_id`); a designação aberta não se fecha nem se apaga; o síndico ainda pode desassociá-la; a listagem omite a área, como o `GET /areas`, e a designação volta à lista se a área for reativada (ORB-54: impede novas associações e preserva o histórico; ORB-58: a tela mostra só áreas ativas).
7. **A listagem mostra a designação aberta como está no banco.** Quem ficou sem perfil continua responsável, com `nome_completo: null`; esconder essa pessoa travaria a troca em `23505`, porque a versão `null` não é a aberta (ORB-58 decide como o front mostra o nome ausente).
8. **E-mail nunca sai, o telefone só na consulta de pessoas elegíveis, e o histórico fica só no banco.** Nenhuma rota devolve o histórico, porque o ORB-58 não pede tela de histórico e só pede o contato "quando disponibilizado pelo contrato". *Atualização de 04/12 (ORB-65), decisão do PO:* o telefone passa a vir **só** em `GET /condominios/{id}/pessoas-elegiveis`, que só o síndico daquele condomínio acessa (`pessoas_elegiveis` devolve `perfis.telefone`, nulo quando não há). A tela o mostra apenas junto da pessoa selecionada na configuração. A lista de responsáveis e a sugestão continuam sem telefone, e o e-mail continua nunca vindo.
9. **Sugestão de responsável por ocorrência fica para o ORB-20.** O ORB-58 e o ORB-65 apontam o ORB-20 para ela. Esta decisão só entrega a configuração; nenhuma função toca em `ocorrencias`.
10. **Só o síndico do condomínio, com a conta ativa.** A tabela tem RLS ligada e nenhum acesso direto. As funções `SECURITY DEFINER` (`definir_responsavel`, `desassociar_responsavel`, `listar_responsaveis`) usam `search_path` vazio, conferem o síndico daquele condomínio e depois `conta_ativa()`, e só `authenticated` as executa (decisão 0001). A API continua só com o token da pessoa.
11. **Contrato HTTP.** `GET /condominios/{id}/responsaveis`, `PUT` e `DELETE /condominios/{id}/areas/{area_id}/responsavel`, com a tabela de erros em `api/CONTRATOS.md`. O `designacao_atual_id` do `PUT` é obrigatório, com `null` explícito. Há uma falha nova na tabela central (`api/src/http/falhas.mjs`): `responsavel_alterado` (409, sem mensagem). Todo o resto reaproveita as falhas existentes (decisão 0002).

## Consequências

- O front lê `designacao_id` na lista e o devolve no `PUT` e no `DELETE`. No 409, refaz o `GET` e mostra o que mudou.
- `TRUNCATE` não é coberto pelo gatilho do histórico, e `usuario_id` aponta para o Auth com `RESTRICT` (quem já foi designado não se apaga do Auth sem decisão da equipe sobre o histórico). Os dois ficam como risco conhecido, sem tratamento neste card.
- O seed local traz dois responsáveis no Vista e nenhum no Aurora. O cenário Vista × Aurora do ORB-19 só entra no seed se o ORB-65 pedir.
- Ocorrências já encaminhadas nunca mudam por causa desta configuração.

## Origem

- ORB-57, o backend dos responsáveis (esta decisão).
- ORB-19, as regras de produto: um responsável por área e condomínio, autor e data, histórico, sem duplicidade nem sobrescrita silenciosa, sem configuração visível.
- ORB-54, área inativa: impede associações novas e preserva o histórico.
- ORB-58, a tela: só áreas ativas, sem tela de histórico, contato só quando o contrato disponibilizar.
- ORB-60, quem é elegível (`vinculos_areas` e `pessoas_elegiveis`).
- ORB-20, a sugestão de responsável por ocorrência.
- ORB-65, o seed de demonstração.
