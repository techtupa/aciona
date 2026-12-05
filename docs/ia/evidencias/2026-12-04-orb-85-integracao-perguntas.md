# ORB-85 — Integração das perguntas complementares no formulário (04/12/2026)

Rodada ponta a ponta executada no navegador contra a API local (`127.0.0.1:3000`), o frontend local (`http://localhost:5173`) e o Supabase local (`127.0.0.1:54321`, dados fictícios do `supabase/seed.sql`), com o modelo `gpt-6-luna` (`reasoning_effort: none`).

Contas fictícias do seed usadas (sem imprimir senhas nem tokens):

- `morador.vista@teste.local` (vínculo `morador` apenas no condomínio `Vista`, `id = 1`)
- `morador.aurora@teste.local` (vínculo `morador` apenas no condomínio `Aurora`, `id = 2`)
- `sindico.aurora@teste.local` (vínculo `sindico` apenas no condomínio `Aurora`, `id = 2`)

> `sindico.vista@teste.local` não foi usado para testes de bloqueio do Aurora porque no `seed.sql` ele também administra o Aurora.

## Resultado dos critérios de aceite

| Cenário | Na tela (`http://localhost:5173`) | Rede / API / Banco (`127.0.0.1`) | Resultado |
| --- | --- | --- | --- |
| 1. Vista — relato vago + pergunta respondida (parcial) | Exibiu 2 perguntas (`maxLength=500`); 1ª respondida, 2ª pulada; botão mudou de `"Enviar como está"` para `"Enviar com respostas"`; protocolo `AC-0414` | `POST /ocorrencias/sugestao-perguntas` `200 com_perguntas`; `ocorrencias.descricao` intacta; `complementos_ocorrencia` com 1 linha (`ordem: 1`) | ok |
| 2. Vista — descartar perguntas ao mudar o texto | Após exibir 2 perguntas e digitar rascunho na 1ª, alterar `Descrição` removeu as perguntas e o rascunho na hora, voltando para `"Enviar ocorrência"` | Nenhuma gravação disparada; estado voltou para edição preservando o `id_solicitacao` | ok |
| 3. Vista — relato vago + pergunta pulada (`"Enviar como está"`) | Recebeu 2 perguntas, rascunho digitado na 1ª e clique no secundário `"Enviar como está"`; protocolo `AC-0415` | `ocorrencias.descricao` intacta; `0` linhas em `complementos_ocorrencia` | ok |
| 4. Vista — relato completo | Submeteu direto sem exibir perguntas complementares; protocolo `AC-0416` | `sugestao-perguntas` `200 sem_perguntas`; `ocorrencias.descricao` intacta; `0` complementos | ok |
| 5. Vista — avaliação lenta + `"Enviar como está"` | Com atraso simulado de 4 s na avaliação, mostrou `"Verificando se alguma informação extra pode ajudar…"`, botão desabilitado `"Verificando relato…"` e `"Enviar como está"`; clique imediato gravou `AC-0417` sem perguntas tardias | Proxy registrou `cliente_abortou: true` em `/ocorrencias/sugestao-perguntas`; `POST /ocorrencias` gravou `201 AC-0417` sem complementos | ok |
| 6. Protocolo único (deduplicação com perda de resposta) | 1ª tentativa (com 1 pergunta respondida) recebeu `503` simulado após gravação no banco; tela manteve relato, pergunta, resposta e botão `"Tentar novamente"`; clique em `"Tentar novamente"` confirmou `AC-0418` | Mesmo `id_solicitacao` (`ca0924a2-78d4-4a86-976f-27162b5283e9`) nos 2 envios, sem nova chamada a `sugestao-perguntas`; 1º retornou `201 AC-0418` (`ja_existia: false`), 2º retornou `200 AC-0418` (`ja_existia: true`); banco com 1 ocorrência e 1 complemento sem duplicação | ok |
| 7. Indisponibilidade da IA | API sem `OPENAI_BASE_URL` e `OPENAI_API_KEY`; relato vago gravou direto sem perguntas e sem mensagem de erro; protocolo `AC-0419` | Log da API registrou `"IA desligada: configure OPENAI_BASE_URL, OPENAI_API_KEY e OPENAI_MODEL para sugerir perguntas."`; `0` complementos no banco | ok |
| 8. Isolamento em relação ao Aurora | `morador.vista` em `/ocorrencias/nova?condominio=2` recebeu `"Sua conta não tem acesso a este condomínio."`; `sindico.aurora` na fila viu apenas as 5 ocorrências do Aurora (`AC-0283`, `AC-0200`, `AC-0124`, `AC-0094`, `AC-0047`) e foi bloqueado em `/ocorrencias/nova?condominio=1` | 6 chamadas cruzadas (`morador.vista` no Aurora; `sindico.aurora` e `morador.aurora` no Vista) em `sugestao-perguntas` e `POST /ocorrencias` responderam `403 sem_acesso` com `0` chamadas à IA; RLS devolveu `[]` para Aurora em `ocorrencias` e `complementos_ocorrencia` | ok |
| 9. Layout responsivo (`390×844`) | Sem transbordo horizontal em `/ocorrencias/nova?condominio=1` (`main` e `banner` com `390 px`, formulário com `358 px`) | — | ok |

## Detalhamento dos passos executados

| # | Conta | Relato / Ação na tela | Protocolo / Resultado |
| --- | --- | --- | --- |
| 1 | `morador.vista` | `"Rampa da garagem"` / `"Tem água na rampa da garagem"` → perguntas `"A água continua acumulando na rampa?"` e `"De onde parece vir a água?"` → respondeu só a 1ª (`"Sim, a água continua escorrendo perto do ralo."`) | `AC-0414` (`ordem 1` gravada em `complementos_ocorrencia`) |
| 2 | `morador.vista` | Mesmo relato → recebeu 2 perguntas, digitou `"Rascunho que deve sumir"`, editou `Descrição` | Perguntas e rascunho descartados antes do envio |
| 3 | `morador.vista` | Mesmo relato → recebeu 2 perguntas, digitou rascunho e clicou `"Enviar como está"` | `AC-0415` (`0` complementos no banco) |
| 4 | `morador.vista` | `"Garagem, subsolo 1, perto da vaga 12"` / `"Um cano acima da vaga 12 está pingando água limpa sem parar desde as 8h de hoje, formando uma poça pequena na faixa de circulação."` | `AC-0416` (envio direto sem etapa de perguntas) |
| 5 | `morador.vista` | `"Portão da garagem"` / `"O portão está demorando para fechar"` (proxy com atraso de 4 s em `sugestao-perguntas`) → clicou `"Enviar como está"` durante `"Verificando relato…"` | `AC-0417` (`id_solicitacao: bb528a77-c0f3-4127-8c9b-0847009643c6`, avaliação abortada) |
| 6 | `morador.vista` | `"Hall do bloco B"` / `"A luz do corredor fica piscando"` → pergunta `"A luz continua piscando agora?"` respondida com `"Pisca desde ontem à noite."` → proxy devolveu `503` após `201` no banco → clicou `"Tentar novamente"` | `AC-0418` (`201` no 1º + `200 ja_existia: true` no 2º com o mesmo `id_solicitacao: ca0924a2-78d4-4a86-976f-27162b5283e9`) |
| 7 | `morador.vista` | `"Hall do bloco A"` / `"Tem água no chão do hall"` (API reiniciada sem `OPENAI_BASE_URL` e `OPENAI_API_KEY`) | `AC-0419` (gravado sem perguntas e sem erro na tela) |
| 8 | `morador.vista` / `sindico.aurora` / `morador.aurora` | Acesso cruzado na UI (`?condominio=2` e `?condominio=1`), fila do Aurora, API (`403 sem_acesso`) e RLS no Supabase REST (`[]`) | Isolamento confirmado |

## Telemetria observada nos logs da API

Trecho dos logs da API durante as rodadas com IA ligada (`api-ia.log` e `api-ia-2.log`):

```json
{"evento":"sugestao_perguntas","qtd_perguntas":2,"truncada":false,"modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":442,"tokens_saida":36,"duracao_ms":2120,"resultado":"com_perguntas"}
{"evento":"sugestao_categoria","numero":"AC-0414","modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":442,"tokens_saida":46,"duracao_ms":1611,"resultado":"a_classificar"}
{"evento":"sugestao_perguntas","qtd_perguntas":2,"truncada":false,"modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":442,"tokens_saida":37,"duracao_ms":2413,"resultado":"com_perguntas"}
{"evento":"sugestao_perguntas","qtd_perguntas":2,"truncada":false,"modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":442,"tokens_saida":41,"duracao_ms":1249,"resultado":"com_perguntas"}
{"evento":"sugestao_categoria","numero":"AC-0415","modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":442,"tokens_saida":43,"duracao_ms":1183,"resultado":"a_classificar"}
{"evento":"sugestao_perguntas","qtd_perguntas":0,"truncada":false,"modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":477,"tokens_saida":18,"duracao_ms":1834,"resultado":"sem_perguntas"}
{"evento":"sugestao_categoria","numero":"AC-0416","modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":477,"tokens_saida":43,"duracao_ms":1386,"resultado":"sugerida"}
{"evento":"sugestao_categoria","numero":"AC-0417","modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":443,"tokens_saida":35,"duracao_ms":1410,"resultado":"sugerida"}
{"evento":"sugestao_perguntas","qtd_perguntas":1,"truncada":false,"modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":442,"tokens_saida":26,"duracao_ms":1471,"resultado":"com_perguntas"}
{"evento":"sugestao_categoria","numero":"AC-0418","modelo":"gpt-6-luna","status":"ok","motivo_invalido":null,"tokens_entrada":442,"tokens_saida":28,"duracao_ms":1083,"resultado":"sugerida"}
```

Trecho do log com a IA desligada (`OPENAI_BASE_URL=` e `OPENAI_API_KEY=`):

```text
IA desligada: configure OPENAI_BASE_URL, OPENAI_API_KEY e OPENAI_MODEL para sugerir perguntas.
IA desligada: configure OPENAI_BASE_URL, OPENAI_API_KEY e OPENAI_MODEL para sugerir categorias.
```

Conferência de privacidade nos quatro logs gerados na rodada: `0` ocorrências dos textos dos relatos, perguntas, respostas, tokens JWT (`eyJ...`) ou `OPENAI_API_KEY`, e `0` chamadas à IA nas 6 tentativas cruzadas que retornaram `403`.

## Como reproduzir

1. Subir o Supabase local e garantir o seed e as variáveis em `api/.env` e `web/.env`:
   ```sh
   npx supabase start
   ```
2. Validar o contrato completo do back-end com IA real contra o Supabase local:
   ```sh
   node --env-file=api/.env api/teste-perguntas.mjs
   ```
3. Subir a API e o frontend em terminais separados:
   ```sh
   node --env-file=api/.env api/server.mjs
   npm --prefix web run dev -- --port 5173 --strictPort
   ```
4. No navegador (`http://localhost:5173`), executar os cenários com `morador.vista@teste.local` e `sindico.aurora@teste.local`; para testar a indisponibilidade da IA, reiniciar a API com `OPENAI_BASE_URL= OPENAI_API_KEY= node --env-file=api/.env api/server.mjs`.
5. Conferir as ocorrências e os complementos gravados no Supabase REST local com o token do `morador.vista@teste.local` e verificar que `sindico.aurora@teste.local` recebe `[]` via RLS e `403 sem_acesso` nas rotas cruzadas da API.

## Limites observados

- A proteção contra duplo clique síncrono no envio está coberta pelos testes automatizados de `web/test/fluxo-ocorrencia.test.mjs` e pelo bloqueio via refs/disabled em `NovaOcorrencia.jsx`; na rodada de navegador os envios foram feitos por clique simples.
- A exibição dos complementos gravados na fila do síndico (`GET /ocorrencias`) continua fora de escopo conforme `supabase/README.md`.

## Validações automatizadas

- `web/`: `npm test` (132 passando, 0 falhas; 1 ignorado de espelhamento FTPS por ausência de `lftp`), `npm run lint` (sem erros) e `npm run build` concluído.
- `api/`: `npm test` (699 passando, 0 falhas) e `node --env-file=api/.env api/teste-perguntas.mjs` (todos os 8 casos 0–7 OK).
