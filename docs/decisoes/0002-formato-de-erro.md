# 0002. Formato de erro da API

Registra o formato que a API já usa. Não muda nenhuma resposta.

## Contexto

O front precisa saber, de uma resposta de erro, três coisas: o que aconteceu, o que mostrar para a pessoa e se vale tentar de novo. No formulário, cada erro de validação aparece embaixo do campo certo.

## Decisão

1. **Toda resposta é JSON**, com `Content-Type: application/json; charset=utf-8` e `Cache-Control: no-store` (`api/src/http/respostas.mjs:1-8`).
2. **O corpo do erro é `{ "error": "<codigo>" }`**, mais estes campos quando existem:
   - `mensagem`: texto para a pessoa;
   - `campos`: objeto com uma mensagem por campo, na ordem do formulário (`api/src/http/paginacao.mjs:15-18`; `api/src/ocorrencias/servico.mjs:20-37`);
   - `recuperavel: true`: tentar de novo pode funcionar (os 503 e o 500).
3. **Cada falha tem nome, status e corpo num lugar só.** Serviços e repositórios devolvem a falha pelo nome (`{ falha: 'sem_acesso' }`) e a rota chama `responderFalha` (`api/src/http/falhas.mjs:4-17`). Fora dessa tabela ficam: o 401 sem token (`api/src/http/token.mjs:2`), o corpo do pedido (415, 413 e 400 em `api/src/http/corpo.mjs:7, 14, 21`) e o que o roteador responde sozinho (404, 405 e 500 em `api/src/http/roteador.mjs:16, 30, 36`).
4. **O erro do banco é traduzido no serviço**, não na rota (`api/src/ocorrencias/servico.mjs:53-66`): `42501` vira `sem_acesso`; `23503` vira `dados_invalidos` no campo `categoria` ou `condominio_id`; `23514` e `22001` viram `dados_invalidos` com mensagem; qualquer outro código vira `falha_gravacao`, com o erro no log.
5. **Os testes conferem o corpo exato**, inclusive a ordem das chaves (`api/test/apoio/conferir.mjs:16-22`).
6. **O contrato de cada rota fica em `api/CONTRATOS.md`**, com os códigos e as mensagens de cada uma.

## Consequências

- Mudar status, código ou mensagem de uma resposta é mudança de contrato e pede card (`api/AGENTS.md:29`).
- O front trata a resposta pelo status e por `error`. Quando nem chega ao servidor, o `chamarApi` devolve `status: 0` em vez de lançar erro (`web/src/services/api.js:4-5`).
- Os códigos não seguem um idioma só: `not_found` e `method_not_allowed` são do ORB-29, e os demais, em português, vieram com o ORB-26. Padronizar é decisão do time, num card próprio.

## Origem

- ORB-29, base da API, com `not_found` e `method_not_allowed`.
- ORB-26, formato de `dados_invalidos`, `campos`, `recuperavel`, `sessao_invalida` e `nao_autenticado` (PR #7).
- ORB-27, consultas e paginação (PR #10).
- ORB-55, erros da consulta de áreas (PR #26).
- ORB-97, endereço malformado vira 404 `not_found` (PR #28).
- ORB-73, tabela central das falhas, sem mudar nenhuma resposta (PR #33).
