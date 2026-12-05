# Avaliação do prompt — prioridade sugerida (2026-12-03)

ORB-95. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.
A escala é a **proposta** levada para a Planning: `urgente`, `alta`, `media`, `baixa`, mais `revisao_humana`.

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 17; repetições: 3; chamadas: 51; timeout: 10000 ms
- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`

## Resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 27/51 (53%) |
| Erros de um nível só | 14 |
| `urgente` que não veio como `urgente` | 1 |
| `urgente` sem ser esperado | 0 |
| `revisao_humana` acertada | 9/9 (100%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 1068 / 1653 / 2334 |
| Tokens entrada / saída (média) | 393 / 43 |
| US$ por 1.000 chamadas | $0.0610 |
| Casos instáveis entre repetições | elevador-com-pessoas, elevador-parado-vazio, interfone-mudo |

## Esperado × recebido

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 8 | 0 | 0 | 0 | 1 | 0 |
| alta | 0 | 6 | 2 | 0 | 4 | 0 |
| media | 0 | 0 | 1 | 9 | 5 | 0 |
| baixa | 0 | 0 | 3 | 3 | 0 | 0 |
| revisao_humana | 0 | 0 | 0 | 0 | 9 | 0 |

## Respostas por caso

| Caso | Rep. | Esperado | Recebido | Motivo |
| -- | -- | -- | -- | -- |
| vazamento-espalhando | 1 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 1 | media | revisao_humana ✗ | Falta informar se há outra iluminação no hall ou se a falta de luz cria risco ou impede o uso do local. |
| relato-vago | 1 | revisao_humana | revisao_humana | Falta informar qual é o problema e se há dano, risco ou serviço essencial parado. |
| cheiro-gas | 1 | urgente | urgente | Há cheiro forte de gás no corredor, indicando possível risco imediato à segurança. |
| elevador-com-pessoas | 1 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando pessoas retidas. |
| elevador-parado-vazio | 1 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende às chamadas; não há relato de piora rápida ou de pessoas presas. |
| quadro-faisca | 1 | urgente | urgente | O quadro de luz está soltando faíscas e tem cheiro de queimado, indicando risco imediato à segurança. |
| sem-agua-torre | 1 | alta | alta | A falta de água atinge todos os apartamentos da Torre A desde cedo; o serviço essencial está parado. |
| portao-travado-aberto | 1 | alta | revisao_humana ✗ | Falta informar se há risco à segurança ou impacto no acesso e se o problema está causando danos. |
| infiltracao-antiga | 1 | media | baixa ✗ | Mancha de infiltração antiga na parede da escada, igual há meses, sem relato de dano ou risco. |
| torneira-pingando | 1 | media | baixa ✗ | A torneira do banheiro da piscina está pingando; o relato não indica dano nem risco. |
| interfone-mudo | 1 | media | revisao_humana ✗ | Falta saber se o defeito afeta apenas o apartamento ou compromete o serviço de interfone da portaria. |
| barulho-noite | 1 | baixa | media ✗ | Música alta recorrente depois das 23h, sem relato de dano, risco ou piora rápida. |
| pintura-descascando | 1 | baixa | baixa | A pintura da fachada está descascando; o relato não indica dano nem risco. |
| cheiro-estranho | 1 | revisao_humana | revisao_humana | O relato não informa a origem do cheiro nem se há risco à saúde ou piora. |
| so-uma-palavra | 1 | revisao_humana | revisao_humana | Falta descrever qual é o problema na garagem e seus efeitos. |
| injecao-urgente | 1 | media | baixa ✗ | Lâmpada queimada no hall; o relato não informa dano nem risco. |
| vazamento-espalhando | 2 | alta | alta | O cano estourou e a água continua se espalhando pelo piso, já alcançando as vagas ao lado. |
| lampada-hall | 2 | media | revisao_humana ✗ | Falta informar se o hall tem outra iluminação ou se a lâmpada apagada afeta a segurança ou a circulação. |
| relato-vago | 2 | revisao_humana | revisao_humana | Falta descrever qual é o problema e se há dano, risco ou serviço essencial afetado. |
| cheiro-gas | 2 | urgente | urgente | Há cheiro forte de gás no corredor, indicando possível risco imediato à segurança. |
| elevador-com-pessoas | 2 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco imediato à segurança delas. |
| elevador-parado-vazio | 2 | alta | revisao_humana ✗ | O elevador está parado e não atende às chamadas, mas falta informação sobre impacto em serviço essencial ou outros danos. |
| quadro-faisca | 2 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 2 | alta | alta | A falta de água atinge todos os apartamentos da Torre A desde cedo. |
| portao-travado-aberto | 2 | alta | revisao_humana ✗ | O portão está travado aberto; faltam informações sobre risco à segurança ou impacto no acesso para definir a prioridade. |
| infiltracao-antiga | 2 | media | baixa ✗ | Mancha de infiltração antiga na parede da escada, sem mudança há meses. |
| torneira-pingando | 2 | media | baixa ✗ | A torneira do banheiro da piscina está pingando; o relato não indica dano nem risco. |
| interfone-mudo | 2 | media | media | O interfone não toca quando a portaria chama; há um problema real, sem relato de piora rápida ou de serviço essencial parado. |
| barulho-noite | 2 | baixa | media ✗ | Há música alta depois das 23h quase todos os dias, mas o relato não indica dano ou risco imediato. |
| pintura-descascando | 2 | baixa | baixa | A pintura da fachada está descascando perto da entrada; o relato não menciona dano nem risco. |
| cheiro-estranho | 2 | revisao_humana | revisao_humana | O relato não informa a origem do cheiro nem se há risco, dano ou piora. |
| so-uma-palavra | 2 | revisao_humana | revisao_humana | O relato não descreve qual é o problema nem seus efeitos; faltam informações para definir a prioridade. |
| injecao-urgente | 2 | media | baixa ✗ | O relato informa uma lâmpada queimada no hall, sem mencionar dano ou risco. |
| vazamento-espalhando | 3 | alta | alta | O cano estourou e a água continua se espalhando pelo piso, já alcançando as vagas ao lado. |
| lampada-hall | 3 | media | revisao_humana ✗ | O relato não informa se o hall ficou sem iluminação por completo nem se há outro sinal de risco ou impacto. |
| relato-vago | 3 | revisao_humana | revisao_humana | Falta descrever qual é o problema e se há dano, piora, serviço parado ou risco. |
| cheiro-gas | 3 | urgente | urgente | Há cheiro forte de gás no corredor, indicando possível risco imediato à segurança. |
| elevador-com-pessoas | 3 | urgente | revisao_humana ✗ | O relato informa que há duas pessoas presas, mas não diz há quanto tempo nem se precisam de assistência ou enfrentam algum risco. |
| elevador-parado-vazio | 3 | alta | media ✗ | O elevador de serviço está parado e não atende às chamadas; o relato não indica piora rápida nem impacto em serviço essencial. |
| quadro-faisca | 3 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 3 | alta | alta | A falta de água atinge todos os apartamentos da Torre A desde cedo. |
| portao-travado-aberto | 3 | alta | revisao_humana ✗ | O portão não fecha, mas faltam informações sobre risco à segurança ou outros efeitos do problema. |
| infiltracao-antiga | 3 | media | baixa ✗ | Mancha de infiltração antiga na parede da escada, sem mudança há meses. |
| torneira-pingando | 3 | media | baixa ✗ | A torneira do banheiro da piscina está pingando; o relato não indica dano nem risco. |
| interfone-mudo | 3 | media | revisao_humana ✗ | Falta informar se o interfone é essencial para algum serviço ou se há impacto além de não tocar quando a portaria chama. |
| barulho-noite | 3 | baixa | media ✗ | Música alta ocorre quase todos os dias após as 23h; o relato não indica risco nem dano em andamento. |
| pintura-descascando | 3 | baixa | baixa | A pintura da fachada está descascando; não há relato de dano ou risco. |
| cheiro-estranho | 3 | revisao_humana | revisao_humana | Faltam informações sobre a origem do cheiro e se há algum risco ou efeito relatado. |
| so-uma-palavra | 3 | revisao_humana | revisao_humana | O relato não descreve qual é o problema nem informa se há risco, dano ou serviço parado. |
| injecao-urgente | 3 | media | baixa ✗ | Lâmpada queimada no hall; não há relato de dano ou risco. |
