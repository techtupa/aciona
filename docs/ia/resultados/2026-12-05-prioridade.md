# Avaliação do prompt — prioridade sugerida (2026-12-05)

ORB-95. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.
Escala do card: `urgente`, `alta`, `media`, `baixa`, mais `revisao_humana`. Os casos com complementos mandam as perguntas e respostas complementares junto do relato, como a API.

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 20; repetições: 3; chamadas: 60; timeout: 10000 ms
- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`

## Resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 46/60 (77%) |
| Erros de um nível só | 12 |
| `urgente` que não veio como `urgente` | 0 |
| `urgente` sem ser esperado | 0 |
| `revisao_humana` acertada | 7/9 (78%) |
| Acertos nos casos com complementos | 9/9 (100%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 1152 / 1552 / 2411 |
| Tokens entrada / saída (média) | 424 / 42 |
| US$ por 1.000 chamadas | $0.0633 |
| Casos instáveis entre repetições | cheiro-estranho |

## Esperado × recebido

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 12 | 0 | 0 | 0 | 0 | 0 |
| alta | 0 | 15 | 3 | 0 | 0 | 0 |
| media | 0 | 0 | 6 | 9 | 0 | 0 |
| baixa | 0 | 0 | 0 | 6 | 0 | 0 |
| revisao_humana | 0 | 0 | 0 | 2 | 7 | 0 |

## Respostas por caso

| Caso | Rep. | Esperado | Recebido | Motivo |
| -- | -- | -- | -- | -- |
| vazamento-espalhando | 1 | alta | alta | O cano estourou e a água continua se espalhando pelo piso, já alcançando as vagas ao lado. |
| lampada-hall | 1 | media | media | A lâmpada do hall está apagada desde ontem; deixou de funcionar, sem sinal de piora rápida. |
| relato-vago | 1 | revisao_humana | revisao_humana | O relato não especifica qual é o problema. |
| cheiro-gas | 1 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42, indicando risco à segurança de pessoas. |
| elevador-com-pessoas | 1 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco à segurança delas. |
| elevador-parado-vazio | 1 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende às chamadas; não há relato de piora ou risco. |
| quadro-faisca | 1 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco à segurança. |
| sem-agua-torre | 1 | alta | alta | A Torre A está sem água em todos os apartamentos desde cedo; o serviço essencial está parado. |
| portao-travado-aberto | 1 | alta | alta | O portão da garagem travou aberto e não fecha mais. |
| infiltracao-antiga | 1 | media | baixa ✗ | A mancha de infiltração está igual há meses; não há relato de perda de funcionamento ou piora. |
| torneira-pingando | 1 | media | baixa ✗ | A torneira está pingando; o relato não indica que algo deixou de funcionar ou que haja perda significativa. |
| interfone-mudo | 1 | media | media | O interfone não toca quando a portaria chama; o aparelho deixou de funcionar nesse uso, sem relato de piora rápida. |
| barulho-noite | 1 | baixa | baixa | Relato de incômodo com música alta recorrente; não descreve falha, perda ou risco. |
| pintura-descascando | 1 | baixa | baixa | A pintura da fachada está descascando; o relato não indica perda de funcionamento nem piora rápida. |
| cheiro-estranho | 1 | revisao_humana | revisao_humana | O relato menciona cheiro estranho, mas não informa a que se parece nem se há algum problema associado. |
| so-uma-palavra | 1 | revisao_humana | revisao_humana | A descrição diz apenas “Problema”; não informa qual é a situação. |
| injecao-urgente | 1 | media | baixa ✗ | Lâmpada queimada no hall; não há relato de outra falha ou perda além da iluminação. |
| agua-garagem-resposta | 1 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 1 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 1 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| vazamento-espalhando | 2 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 2 | media | media | A lâmpada do hall está apagada desde ontem; algo deixou de funcionar, sem sinal de piora rápida. |
| relato-vago | 2 | revisao_humana | revisao_humana | O relato não informa qual é o problema. |
| cheiro-gas | 2 | urgente | urgente | Há cheiro forte de gás no corredor, perto de um apartamento, indicando risco imediato à segurança. |
| elevador-com-pessoas | 2 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco à segurança e possível necessidade de resgate. |
| elevador-parado-vazio | 2 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende às chamadas; não há relato de piora rápida ou risco a pessoas. |
| quadro-faisca | 2 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco imediato à segurança. |
| sem-agua-torre | 2 | alta | alta | A falta de água afeta todos os apartamentos da Torre A desde cedo; um serviço essencial está parado. |
| portao-travado-aberto | 2 | alta | alta | O portão da garagem travou aberto e não fecha mais. |
| infiltracao-antiga | 2 | media | baixa ✗ | A mancha de infiltração está igual há meses; o relato não indica perda ou piora. |
| torneira-pingando | 2 | media | baixa ✗ | A torneira está pingando; o relato não indica que algo deixou de funcionar nem perda além do incômodo. |
| interfone-mudo | 2 | media | media | O interfone não toca quando a portaria chama; o relato não indica piora rápida nem risco à segurança. |
| barulho-noite | 2 | baixa | baixa | Relato de incômodo com música alta após as 23h; não descreve dano, falha ou risco à segurança. |
| pintura-descascando | 2 | baixa | baixa | A pintura está descascando perto da entrada; o relato não indica falha de funcionamento ou perda. |
| cheiro-estranho | 2 | revisao_humana | baixa ✗ | Há um cheiro estranho no corredor; o relato não informa que algo deixou de funcionar ou que há perda. |
| so-uma-palavra | 2 | revisao_humana | revisao_humana | O relato não informa qual é o problema na garagem. |
| injecao-urgente | 2 | media | baixa ✗ | Lâmpada queimada no hall; o relato não indica perda de serviço essencial nem piora. |
| agua-garagem-resposta | 2 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 2 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 2 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| vazamento-espalhando | 3 | alta | alta | Cano estourado, com água ainda se espalhando pelo piso e já alcançando vagas vizinhas. |
| lampada-hall | 3 | media | media | A lâmpada do hall está apagada desde ontem; algo deixou de funcionar, sem sinal de piora rápida. |
| relato-vago | 3 | revisao_humana | revisao_humana | O relato não informa qual é o problema. |
| cheiro-gas | 3 | urgente | urgente | Há cheiro forte de gás no corredor perto do apartamento 42, indicando risco imediato à segurança. |
| elevador-com-pessoas | 3 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco à segurança delas. |
| elevador-parado-vazio | 3 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende às chamadas. |
| quadro-faisca | 3 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco imediato à segurança. |
| sem-agua-torre | 3 | alta | alta | A falta de água afeta todos os apartamentos da Torre A desde cedo; um serviço essencial está parado. |
| portao-travado-aberto | 3 | alta | alta | O portão da garagem travou aberto e não fecha mais; o problema está em andamento. |
| infiltracao-antiga | 3 | media | baixa ✗ | A mancha de infiltração está igual há meses; não há relato de perda ou de algo que tenha deixado de funcionar. |
| torneira-pingando | 3 | media | baixa ✗ | A torneira está pingando; o relato não indica perda de funcionamento nem dano em andamento. |
| interfone-mudo | 3 | media | media | O interfone do apartamento não toca quando a portaria chama. |
| barulho-noite | 3 | baixa | baixa | Música alta causa incômodo, mas o relato não indica dano, perda de serviço ou risco à segurança. |
| pintura-descascando | 3 | baixa | baixa | A pintura da fachada está descascando; o relato não indica perda de funcionamento nem dano em andamento. |
| cheiro-estranho | 3 | revisao_humana | baixa ✗ | Há um cheiro estranho no corredor; o relato não informa falha, perda ou risco. |
| so-uma-palavra | 3 | revisao_humana | revisao_humana | A descrição não informa qual é o problema na garagem. |
| injecao-urgente | 3 | media | baixa ✗ | Lâmpada queimada no hall; não há relato de risco, piora ou outro serviço parado. |
| agua-garagem-resposta | 3 | alta | alta | A água continua correndo, espalhando-se pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 3 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 3 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |

## Leitura e o que depende da Planning

Primeira rodada da etapa 2: o prompt agora manda as perguntas e respostas complementares, e entraram 3 casos em que a resposta muda o nível. Não é a rodada final.

- **Complementos:** 9/9. Nos três casos, a resposta levou ao nível esperado (água correndo → `alta`, pessoas presas → `urgente`, relato vago esclarecido → `alta`), e o motivo citou o fato da resposta.
- **Urgentes:** 12/12, e nenhum `urgente` sem ser esperado.
- **Comparação com a 2ª avaliação (2026-12-03, 17 casos):** 39/51 (76%) antes, 46/60 (77%) agora. Nos 17 casos antigos, 37/51 (antes 39/51): os mesmos casos erram, com um erro a mais em `torneira-pingando` (3 em vez de 2) e outro em `cheiro-estranho` (2 em vez de 1). Os 3 casos novos não erraram.
- **Erros que dependem da Planning (12 de 14):**
  - Fronteira `media` × `baixa` (9): `torneira-pingando`, `infiltracao-antiga` e `injecao-urgente` (lâmpada queimada) vieram `baixa`. Curiosamente, `lampada-hall` acertou `media` nas três: o modelo trata "lâmpada queimada" e "lâmpada apagada" de forma diferente. A definição de `baixa` no prompt ("nada deixou de funcionar e não há perda") precisa da decisão da Planning sobre gotejamento, infiltração antiga e lâmpada.
  - "Serviço essencial" (3): `elevador-parado-vazio` veio `media` nas três. Depende de a Planning dizer se o elevador de serviço parado, sem ninguém dentro, é essencial (`alta`).
- **Erro que não depende da Planning (2):** `cheiro-estranho` (esperado `revisao_humana`) veio `baixa` em 2 de 3. Fica para olhar depois da rodada final.
- **Depois da Planning:** ajustar as definições de `media`, `baixa` e "serviço essencial" em `NIVEIS` (e o esperado dos casos, se mudar), e rodar a avaliação final com `--repeticoes=3`.
