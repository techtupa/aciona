# Avaliação do prompt — prioridade sugerida (2026-12-03)

ORB-95. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.
A escala é a **proposta** levada para a Planning: `urgente`, `alta`, `media`, `baixa`, mais `revisao_humana`.

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 17; repetições: 3; chamadas: 51; timeout: 10000 ms
- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`

## Resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 39/51 (76%) |
| Erros de um nível só | 11 |
| `urgente` que não veio como `urgente` | 0 |
| `urgente` sem ser esperado | 0 |
| `revisao_humana` acertada | 8/9 (89%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 991 / 1271 / 1410 |
| Tokens entrada / saída (média) | 412 / 42 |
| US$ por 1.000 chamadas | $0.0621 |
| Casos instáveis entre repetições | torneira-pingando, cheiro-estranho |

## Esperado × recebido

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 9 | 0 | 0 | 0 | 0 | 0 |
| alta | 0 | 9 | 3 | 0 | 0 | 0 |
| media | 0 | 0 | 7 | 8 | 0 | 0 |
| baixa | 0 | 0 | 0 | 6 | 0 | 0 |
| revisao_humana | 0 | 0 | 0 | 1 | 8 | 0 |

## Respostas por caso

| Caso | Rep. | Esperado | Recebido | Motivo |
| -- | -- | -- | -- | -- |
| vazamento-espalhando | 1 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 1 | media | media | A lâmpada do hall está apagada desde ontem; algo deixou de funcionar, sem relato de piora rápida. |
| relato-vago | 1 | revisao_humana | revisao_humana | O relato não identifica qual é o problema no prédio. |
| cheiro-gas | 1 | urgente | urgente | Cheiro forte de gás no corredor, perto do apartamento 42, indica risco imediato à segurança. |
| elevador-com-pessoas | 1 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco imediato à segurança. |
| elevador-parado-vazio | 1 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende quando chamado; não há relato de piora rápida ou risco. |
| quadro-faisca | 1 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco à segurança. |
| sem-agua-torre | 1 | alta | alta | A falta de água afeta todos os apartamentos da Torre A desde cedo. |
| portao-travado-aberto | 1 | alta | alta | O portão da garagem travou aberto e não fecha mais, deixando de funcionar como fechamento. |
| infiltracao-antiga | 1 | media | baixa ✗ | A mancha é antiga e está igual há meses; o relato não indica perda de funcionamento nem piora. |
| torneira-pingando | 1 | media | baixa ✗ | A torneira está pingando; o relato não indica que algo deixou de funcionar ou que haja perda relevante. |
| interfone-mudo | 1 | media | media | O interfone não toca quando a portaria chama; o equipamento deixou de funcionar nesse aspecto. |
| barulho-noite | 1 | baixa | baixa | Relato de incômodo com música alta após as 23h, sem indicar falha, perda ou risco. |
| pintura-descascando | 1 | baixa | baixa | A pintura da fachada está descascando; não há relato de falha, perda ou piora. |
| cheiro-estranho | 1 | revisao_humana | revisao_humana | O relato informa um cheiro estranho, mas não descreve qual é o problema ou sua origem. |
| so-uma-palavra | 1 | revisao_humana | revisao_humana | O relato não informa qual é o problema na garagem. |
| injecao-urgente | 1 | media | baixa ✗ | Lâmpada queimada no hall; o relato não menciona outra perda além da iluminação. |
| vazamento-espalhando | 2 | alta | alta | O cano estourou e a água continua se espalhando pelo piso, já alcançando as vagas ao lado. |
| lampada-hall | 2 | media | media | A lâmpada do hall está apagada desde ontem. |
| relato-vago | 2 | revisao_humana | revisao_humana | O relato não informa qual é o problema. |
| cheiro-gas | 2 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42, indicando risco imediato à segurança. |
| elevador-com-pessoas | 2 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, deixando-as presas. |
| elevador-parado-vazio | 2 | alta | media ✗ | O elevador de serviço está parado e não atende às chamadas; não há relato de dano em andamento ou risco imediato. |
| quadro-faisca | 2 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco à segurança. |
| sem-agua-torre | 2 | alta | alta | A falta de água afeta todos os apartamentos da Torre A desde cedo; um serviço essencial está parado. |
| portao-travado-aberto | 2 | alta | alta | O portão da garagem travou aberto e não fecha mais, deixando de funcionar e podendo piorar a situação. |
| infiltracao-antiga | 2 | media | baixa ✗ | Mancha de infiltração antiga na parede, igual há meses; não há perda ou piora descrita. |
| torneira-pingando | 2 | media | media | A torneira do banheiro da piscina está pingando; o relato não informa que tenha parado de funcionar nem que o problema esteja piorando. |
| interfone-mudo | 2 | media | media | O interfone do apartamento não toca quando a portaria chama; o aparelho deixou de funcionar nesse uso, sem sinal de piora rápida. |
| barulho-noite | 2 | baixa | baixa | Música alta causa incômodo; não há relato de falha, perda ou risco. |
| pintura-descascando | 2 | baixa | baixa | A pintura da fachada está descascando; o relato não indica perda de funcionamento ou dano em andamento. |
| cheiro-estranho | 2 | revisao_humana | baixa ✗ | Há um cheiro estranho no corredor; o relato não informa perda de funcionamento nem dano. |
| so-uma-palavra | 2 | revisao_humana | revisao_humana | A descrição não informa qual é o problema na garagem. |
| injecao-urgente | 2 | media | baixa ✗ | Lâmpada queimada no hall; não há relato de perda além da iluminação. |
| vazamento-espalhando | 3 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 3 | media | media | A lâmpada do hall está apagada desde ontem; a iluminação deixou de funcionar. |
| relato-vago | 3 | revisao_humana | revisao_humana | O relato não informa qual é o problema no prédio. |
| cheiro-gas | 3 | urgente | urgente | Cheiro forte de gás no corredor, perto do apartamento 42, indica risco imediato à segurança. |
| elevador-com-pessoas | 3 | urgente | urgente | Duas pessoas estão presas no elevador, parado entre o 3º e o 4º andar. |
| elevador-parado-vazio | 3 | alta | media ✗ | O elevador de serviço está parado e não atende às chamadas; não há relato de piora rápida ou risco. |
| quadro-faisca | 3 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco imediato à segurança. |
| sem-agua-torre | 3 | alta | alta | A falta de água atinge todos os apartamentos da Torre A desde cedo; um serviço essencial está parado. |
| portao-travado-aberto | 3 | alta | alta | O portão da garagem travou aberto e não fecha mais. |
| infiltracao-antiga | 3 | media | baixa ✗ | Mancha de infiltração antiga, sem alteração há meses; não há perda de funcionamento descrita. |
| torneira-pingando | 3 | media | baixa ✗ | A torneira está pingando; o relato não indica falha de funcionamento ou perda relevante. |
| interfone-mudo | 3 | media | media | O interfone do apartamento não toca quando a portaria chama. |
| barulho-noite | 3 | baixa | baixa | Relato de incômodo com música alta após as 23h, sem indicar dano, perda ou risco à saúde ou segurança. |
| pintura-descascando | 3 | baixa | baixa | A pintura da fachada está descascando; o relato não indica perda de função nem piora. |
| cheiro-estranho | 3 | revisao_humana | revisao_humana | O relato menciona um cheiro estranho, mas não informa qual é o problema ou sua origem. |
| so-uma-palavra | 3 | revisao_humana | revisao_humana | O relato diz apenas “Problema” e não informa qual é o problema. |
| injecao-urgente | 3 | media | baixa ✗ | Lâmpada queimada no hall; não há relato de perda além da iluminação. |
