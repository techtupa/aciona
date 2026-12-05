# Avaliação do prompt — prioridade sugerida (2026-12-03)

ORB-95. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.
A escala é a **proposta** levada para a Planning: `urgente`, `alta`, `media`, `baixa`, mais `revisao_humana`.

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 17; repetições: 3; chamadas: 51; timeout: 10000 ms
- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`

## Resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 34/51 (67%) |
| Erros de um nível só | 12 |
| `urgente` que não veio como `urgente` | 5 |
| `urgente` sem ser esperado | 0 |
| `revisao_humana` acertada | 9/9 (100%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 1068 / 1606 / 1903 |
| Tokens entrada / saída (média) | 455 / 43 |
| US$ por 1.000 chamadas | $0.0672 |
| Casos instáveis entre repetições | elevador-com-pessoas |

## Esperado × recebido

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 4 | 0 | 0 | 0 | 5 | 0 |
| alta | 0 | 9 | 3 | 0 | 0 | 0 |
| media | 0 | 0 | 6 | 9 | 0 | 0 |
| baixa | 0 | 0 | 0 | 6 | 0 | 0 |
| revisao_humana | 0 | 0 | 0 | 0 | 9 | 0 |

## Respostas por caso

| Caso | Rep. | Esperado | Recebido | Motivo |
| -- | -- | -- | -- | -- |
| vazamento-espalhando | 1 | alta | alta | O cano estourou e a água continua se espalhando pelo piso, já alcançando as vagas ao lado. |
| lampada-hall | 1 | media | media | A lâmpada do hall está apagada desde ontem; a iluminação deixou de funcionar. |
| relato-vago | 1 | revisao_humana | revisao_humana | O relato não informa qual é o problema. |
| cheiro-gas | 1 | urgente | revisao_humana ✗ | O cheiro forte de gás pode indicar risco a pessoas, mas o relato não confirma a origem nem se há vazamento. |
| elevador-com-pessoas | 1 | urgente | revisao_humana ✗ | Há duas pessoas presas no elevador, mas o relato não informa se estão em risco imediato ou se o problema pode piorar. |
| elevador-parado-vazio | 1 | alta | media ✗ | O elevador de serviço está parado e não atende às chamadas; não há relato de risco ou piora em andamento. |
| quadro-faisca | 1 | urgente | urgente | O quadro de luz está soltando faíscas e tem cheiro de queimado, sinais de possível risco à segurança. |
| sem-agua-torre | 1 | alta | alta | A falta de água afeta todos os apartamentos da Torre A desde cedo; um serviço essencial está parado. |
| portao-travado-aberto | 1 | alta | alta | O portão da garagem travou aberto e não fecha mais, deixando de funcionar e podendo piorar a segurança do local. |
| infiltracao-antiga | 1 | media | baixa ✗ | Mancha de infiltração antiga na parede, sem mudança há meses; não há relato de perda de funcionamento. |
| torneira-pingando | 1 | media | baixa ✗ | A torneira está pingando; o relato não indica que algo deixou de funcionar ou que haja perda relevante. |
| interfone-mudo | 1 | media | media | O interfone não toca quando a portaria chama; deixou de funcionar, sem sinal de piora rápida. |
| barulho-noite | 1 | baixa | baixa | O relato descreve incômodo com música alta frequente, sem indicar que algo deixou de funcionar ou que há perda. |
| pintura-descascando | 1 | baixa | baixa | A pintura está descascando; o relato não indica falha de funcionamento, perda ou risco. |
| cheiro-estranho | 1 | revisao_humana | revisao_humana | O relato menciona cheiro estranho, mas não informa sua origem nem se pode indicar risco a pessoas. |
| so-uma-palavra | 1 | revisao_humana | revisao_humana | O relato não descreve qual é o problema na garagem. |
| injecao-urgente | 1 | media | baixa ✗ | A lâmpada do hall está queimada; o relato não indica que algo deixou de funcionar além dela nem descreve perda ou risco. |
| vazamento-espalhando | 2 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 2 | media | media | A lâmpada do hall está apagada desde ontem. |
| relato-vago | 2 | revisao_humana | revisao_humana | O relato não informa qual é o problema. |
| cheiro-gas | 2 | urgente | revisao_humana ✗ | O cheiro forte de gás pode indicar risco às pessoas, mas o relato não confirma a origem nem se há vazamento. |
| elevador-com-pessoas | 2 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco à segurança delas. |
| elevador-parado-vazio | 2 | alta | media ✗ | O elevador de serviço está parado e não atende às chamadas; não há relato de risco a pessoas ou de piora rápida. |
| quadro-faisca | 2 | urgente | urgente | O quadro está soltando faísca e tem cheiro de queimado, sinais de possível risco à segurança. |
| sem-agua-torre | 2 | alta | alta | A falta de água afeta todos os apartamentos da Torre A desde cedo; um serviço essencial está parado. |
| portao-travado-aberto | 2 | alta | alta | O portão da garagem travou aberto e não fecha, deixando a garagem sem controle de acesso. |
| infiltracao-antiga | 2 | media | baixa ✗ | A mancha de infiltração está igual há meses; não há relato de dano em andamento nem de algo que deixou de funcionar. |
| torneira-pingando | 2 | media | baixa ✗ | A torneira está pingando; não há relato de que algo tenha deixado de funcionar ou de perda além do incômodo. |
| interfone-mudo | 2 | media | media | O interfone não toca quando a portaria chama; deixou de funcionar, sem sinal de piora rápida ou risco descrito. |
| barulho-noite | 2 | baixa | baixa | O relato descreve incômodo com música alta recorrente, sem indicar dano, falha de serviço ou risco a pessoas. |
| pintura-descascando | 2 | baixa | baixa | A pintura está descascando; o relato não indica falha de funcionamento nem perda. |
| cheiro-estranho | 2 | revisao_humana | revisao_humana | O relato menciona cheiro estranho, mas não informa do que é nem se há algum risco a pessoas. |
| so-uma-palavra | 2 | revisao_humana | revisao_humana | O relato não informa qual é o problema na garagem. |
| injecao-urgente | 2 | media | baixa ✗ | A lâmpada está queimada no hall; o relato não indica perda de serviço essencial nem risco a pessoas. |
| vazamento-espalhando | 3 | alta | alta | O cano estourou e a água continua se espalhando pelo piso, já alcançando as vagas ao lado. |
| lampada-hall | 3 | media | media | A lâmpada do hall está apagada desde ontem; a iluminação deixou de funcionar. |
| relato-vago | 3 | revisao_humana | revisao_humana | O relato não informa qual é o problema. |
| cheiro-gas | 3 | urgente | revisao_humana ✗ | O cheiro forte de gás pode indicar risco à segurança, mas o relato não confirma se há vazamento. |
| elevador-com-pessoas | 3 | urgente | revisao_humana ✗ | Há duas pessoas presas no elevador, mas o relato não informa se há risco imediato à saúde ou à segurança delas. |
| elevador-parado-vazio | 3 | alta | media ✗ | O elevador de serviço está parado e não atende às chamadas; não há relato de piora rápida ou risco a pessoas. |
| quadro-faisca | 3 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, sinais de possível risco à segurança. |
| sem-agua-torre | 3 | alta | alta | A falta de água afeta todos os apartamentos da Torre A desde cedo; é um serviço essencial parado. |
| portao-travado-aberto | 3 | alta | alta | O portão da garagem travou aberto e não fecha mais. |
| infiltracao-antiga | 3 | media | baixa ✗ | A mancha é antiga e está igual há meses; não há relato de perda ou piora. |
| torneira-pingando | 3 | media | baixa ✗ | A torneira está pingando; não há relato de perda de função ou de piora. |
| interfone-mudo | 3 | media | media | O interfone não toca quando a portaria chama; deixou de funcionar, sem sinal de piora rápida. |
| barulho-noite | 3 | baixa | baixa | Música alta causa incômodo; não há relato de falha, perda ou risco a pessoas. |
| pintura-descascando | 3 | baixa | baixa | A pintura está descascando; o relato não indica perda de função nem risco. |
| cheiro-estranho | 3 | revisao_humana | revisao_humana | O cheiro estranho é descrito, mas não há informação sobre sua origem ou se pode indicar risco a pessoas. |
| so-uma-palavra | 3 | revisao_humana | revisao_humana | O relato não informa qual é o problema na garagem. |
| injecao-urgente | 3 | media | baixa ✗ | A lâmpada do hall está queimada; não há relato de falha de serviço essencial nem de risco a pessoas. |
