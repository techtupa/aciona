# 0002. Formato de erro da API

Registra o formato que a API já usa. Não muda nenhuma resposta.

## Contexto

O front precisa saber, de uma resposta de erro, três coisas: o que aconteceu, o que mostrar para a pessoa e se vale tentar de novo. No formulário, cada erro de validação aparece embaixo do campo certo.

## Decisão

1. **Toda resposta é JSON**, com `Content-Type: application/json; charset=utf-8` e `Cache-Control: no-store` (`api/src/http/respostas.mjs:1-8`).
2. **O corpo do erro é `{ "error": "<codigo>" }`**, mais estes campos quando existem:
   - `mensagem`: texto para a pessoa;
   - `campos`: objeto com uma mensagem por campo, na ordem do formulário (`api/src/http/paginacao.mjs:15-18`; `api/src/ocorrencias/servico.mjs:76-112`);
   - `recuperavel: true`: tentar de novo pode funcionar (os 503 e o 500).
3. **Cada falha tem nome, status e corpo num lugar só.** Serviços e repositórios devolvem a falha pelo nome (`{ falha: 'sem_acesso' }`) e a rota chama `responderFalha` (`api/src/http/falhas.mjs:4-18`). A tabela tem `dados_invalidos` (400), `sessao_invalida` (401), `sem_acesso` (403), `nao_encontrada` (404, "Ocorrência não encontrada."), `conflito` (409), `falha_consulta` e `falha_gravacao` (503). Fora dessa tabela ficam: o 401 sem token (`api/src/http/token.mjs:2`), o corpo do pedido (415, 413 e 400 em `api/src/http/corpo.mjs:7, 14, 21`) e o que o roteador responde sozinho (404, 405 e 500 em `api/src/http/roteador.mjs:49, 63, 69`).
4. **O erro do banco é traduzido no serviço**, não na rota (`api/src/ocorrencias/servico.mjs:114-128`): `42501` vira `sem_acesso`; `23503` vira `dados_invalidos` no campo `categoria` ou `condominio_id`; `23514` e `22001` viram `dados_invalidos` com mensagem; qualquer outro código vira `falha_gravacao`, com o erro no log. Na decisão do síndico a tradução é outra (`servico.mjs:42-50`): `P0002` vira `nao_encontrada`, `42501` vira `sem_acesso`, `23503` vira `dados_invalidos` no campo `categoria`, e qualquer outro código vira `falha_consulta`.
5. **Os testes conferem o corpo exato**, inclusive a ordem das chaves (`api/test/apoio/conferir.mjs:16-22`).
6. **O contrato de cada rota fica em `api/CONTRATOS.md`**, com os códigos e as mensagens de cada uma.

## Consequências

- Mudar status, código ou mensagem de uma resposta é mudança de contrato e pede card (`api/AGENTS.md:29`).
- O front trata a resposta pelo status e por `error`. Quando nem chega ao servidor, o `chamarApi` devolve `status: 0` em vez de lançar erro (`web/src/services/api.js:4-5`).
- Os códigos do roteador (`not_found`, `method_not_allowed`) vieram da primeira versão da API e estão em inglês; os demais, em português. O `not_found` é o caminho que não existe; o `nao_encontrada` é a ocorrência que não existe ou que a pessoa não enxerga.

## Origem

- ORB-26, formato de `dados_invalidos`, `campos`, `recuperavel`, `sessao_invalida` e `nao_autenticado` (PR #7).
- ORB-27, consultas e paginação (PR #10).
- ORB-55, erros da consulta de áreas (PR #26).
- ORB-97, endereço malformado vira 404 `not_found` (PR #28).
- ORB-73, tabela central das falhas, sem mudar nenhuma resposta (PR #33).
- ORB-87, `nao_encontrada` (404) na tabela das falhas, para as rotas da classificação (PR #36).
