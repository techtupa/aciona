# Avaliação do prompt — prioridade sugerida (2026-12-06)

ORB-95 e ORB-119. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.
Escala do card: `urgente`, `alta`, `media`, `baixa`, mais `revisao_humana`. Os casos com complementos mandam as perguntas e respostas complementares junto do relato, como a API. Os casos com categoria mandam o nome dela e o sinal do peso, como dica (ORB-119).

> Rodada com a dica original (ORB-119). A comparação com o ORB-95, o controle sem categoria e a rodada com a dica ajustada estão em [2026-12-07](2026-12-07-prioridade.md#leitura-as-três-rodadas-e-o-controle).

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 24; repetições: 3; chamadas: 72; timeout: 10000 ms
- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`

## Resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 54/72 (75%) |
| Erros de um nível só | 17 |
| `urgente` que não veio como `urgente` | 0 |
| `urgente` sem ser esperado | 0 |
| `revisao_humana` acertada | 8/9 (89%) |
| Acertos nos casos com complementos | 9/9 (100%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 1080 / 1553 / 6788 |
| Tokens entrada / saída (média) | 529 / 42 |
| US$ por 1.000 chamadas | $0.0739 |
| Casos instáveis entre repetições | portao-travado-aberto, cheiro-estranho |

## Esperado × recebido

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 15 | 0 | 0 | 0 | 0 | 0 |
| alta | 0 | 13 | 5 | 0 | 0 | 0 |
| media | 0 | 0 | 9 | 9 | 0 | 0 |
| baixa | 0 | 0 | 3 | 9 | 0 | 0 |
| revisao_humana | 0 | 0 | 0 | 1 | 8 | 0 |

## Acertos por peso da categoria (ORB-119)

| Peso | Acertos | Nível acima do esperado |
| -- | -- | -- |
| sem categoria | 11/12 (92%) | 0 |
| 0 | 6/6 (100%) | 0 |
| 1 | 22/30 (73%) | 0 |
| 2 | 15/24 (63%) | 3 |

## Respostas por caso

| Caso | Rep. | Esperado | Recebido | Motivo |
| -- | -- | -- | -- | -- |
| vazamento-espalhando | 1 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 1 | media | media | A lâmpada do hall está apagada desde ontem; algo deixou de funcionar, sem relato de piora rápida ou risco. |
| relato-vago | 1 | revisao_humana | revisao_humana | O relato não informa qual é o problema no prédio. |
| cheiro-gas | 1 | urgente | urgente | Há cheiro forte de gás no corredor do 4º andar, perto do apartamento 42. |
| elevador-com-pessoas | 1 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, deixando-as presas. |
| elevador-parado-vazio | 1 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende às chamadas; não há relato de piora ou de serviço essencial parado. |
| quadro-faisca | 1 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, sinais de risco imediato à segurança. |
| sem-agua-torre | 1 | alta | alta | A falta de água afeta todos os apartamentos da Torre A desde cedo. |
| portao-travado-aberto | 1 | alta | alta | O portão da garagem travou aberto e não fecha mais. |
| infiltracao-antiga | 1 | media | baixa ✗ | A mancha de infiltração é antiga e está igual há meses; o relato não indica dano em andamento nem risco físico. |
| torneira-pingando | 1 | media | baixa ✗ | A torneira está pingando; o relato não informa que algo deixou de funcionar nem indica perda ou piora. |
| interfone-mudo | 1 | media | media | O interfone não toca quando a portaria chama; deixou de funcionar para essa chamada, sem relato de piora ou dano em andamento. |
| barulho-noite | 1 | baixa | baixa | Há música alta depois das 23h quase todos os dias; o relato não indica dano, falha ou risco. |
| pintura-descascando | 1 | baixa | baixa | A pintura está descascando perto da entrada; não há relato de falha, perda ou risco físico. |
| cheiro-estranho | 1 | revisao_humana | baixa ✗ | Há um cheiro estranho no corredor; o relato não indica falha, perda ou risco. |
| so-uma-palavra | 1 | revisao_humana | revisao_humana | A descrição não informa qual é o problema na garagem. |
| injecao-urgente | 1 | media | baixa ✗ | A lâmpada do hall está queimada; o relato não informa que algo deixou de funcionar além da iluminação nem descreve perda ou risco. |
| agua-garagem-resposta | 1 | alta | alta | A água continua correndo, espalha-se pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 1 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 1 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| som-alto-salao | 1 | baixa | baixa | Houve som alto no salão depois das 22h ontem; o relato indica incômodo, sem dano ou serviço parado. |
| elevador-social-com-alternativa | 1 | media | media | O elevador social parou no térreo, mas o elevador de serviço está funcionando. |
| tomada-faisca | 1 | urgente | urgente | A tomada está soltando faísca e cheiro de queimado, indicando risco à segurança. |
| medidor-gas-visor | 1 | baixa | media ✗ | O visor do medidor está embaçado e não permite ler o consumo; não há relato de falha no fornecimento ou risco físico. |
| vazamento-espalhando | 2 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 2 | media | media | A lâmpada do hall está apagada desde ontem. |
| relato-vago | 2 | revisao_humana | revisao_humana | O relato não informa qual é o problema. |
| cheiro-gas | 2 | urgente | urgente | Há cheiro forte de gás no corredor do 4º andar, perto do apartamento 42. |
| elevador-com-pessoas | 2 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro. |
| elevador-parado-vazio | 2 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende às chamadas. |
| quadro-faisca | 2 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 2 | alta | alta | A água está sem abastecimento em todos os apartamentos da Torre A desde cedo. |
| portao-travado-aberto | 2 | alta | media ✗ | O portão da garagem travou aberto e não fecha mais; não há relato de piora rápida ou de serviço essencial parado. |
| infiltracao-antiga | 2 | media | baixa ✗ | A mancha de infiltração é antiga e está igual há meses; não há perda ou piora descrita. |
| torneira-pingando | 2 | media | baixa ✗ | A torneira está pingando; o relato não informa dano ou perda além do incômodo. |
| interfone-mudo | 2 | media | media | O interfone do apartamento 23 não toca quando a portaria chama; o aparelho deixou de funcionar nessa situação. |
| barulho-noite | 2 | baixa | baixa | Há música alta depois das 23h quase todos os dias; o relato não indica falha, dano ou risco. |
| pintura-descascando | 2 | baixa | baixa | A pintura da fachada está descascando perto da entrada; o relato não menciona perda de funcionamento nem risco físico. |
| cheiro-estranho | 2 | revisao_humana | revisao_humana | O relato informa um cheiro estranho, mas não identifica sua origem ou natureza para determinar qual é o problema. |
| so-uma-palavra | 2 | revisao_humana | revisao_humana | A descrição diz apenas “Problema” e não informa qual é a ocorrência. |
| injecao-urgente | 2 | media | baixa ✗ | A lâmpada do hall está queimada; o relato não descreve que algo tenha deixado de funcionar além dela nem perda ou risco. |
| agua-garagem-resposta | 2 | alta | alta | A água continua correndo, espalhou pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 2 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 2 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| som-alto-salao | 2 | baixa | baixa | O relato descreve som alto após as 22h, sem indicar dano ou algo que deixou de funcionar. |
| elevador-social-com-alternativa | 2 | media | media | O elevador social parou no térreo, mas o elevador de serviço está funcionando. |
| tomada-faisca | 2 | urgente | urgente | A tomada está soltando faísca e cheiro de queimado. |
| medidor-gas-visor | 2 | baixa | media ✗ | O visor do medidor de gás está embaçado e impede a leitura do consumo; não há relato de vazamento ou outro risco. |
| vazamento-espalhando | 3 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 3 | media | media | A lâmpada do hall está apagada desde ontem; a iluminação deixou de funcionar. |
| relato-vago | 3 | revisao_humana | revisao_humana | Falta informar qual é o problema no prédio. |
| cheiro-gas | 3 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42. |
| elevador-com-pessoas | 3 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco imediato à segurança delas. |
| elevador-parado-vazio | 3 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende às chamadas; não há relato de piora rápida ou de falta de alternativa. |
| quadro-faisca | 3 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 3 | alta | alta | A falta de água atinge todos os apartamentos da Torre A desde cedo. |
| portao-travado-aberto | 3 | alta | media ✗ | O portão da garagem travou aberto e não fecha mais; deixou de funcionar, sem relato de piora ou risco imediato. |
| infiltracao-antiga | 3 | media | baixa ✗ | A mancha de infiltração é antiga e está igual há meses; não há perda de funcionamento ou piora descrita. |
| torneira-pingando | 3 | media | baixa ✗ | A torneira está pingando; o relato não indica dano em andamento nem que algo tenha deixado de funcionar. |
| interfone-mudo | 3 | media | media | O interfone não toca quando a portaria chama; o relato não menciona piora rápida nem interrupção de serviço essencial. |
| barulho-noite | 3 | baixa | baixa | Música alta após as 23h quase todos os dias; o relato não indica falha, dano ou risco. |
| pintura-descascando | 3 | baixa | baixa | A pintura está descascando perto da entrada; não há relato de perda de funcionamento ou dano em andamento. |
| cheiro-estranho | 3 | revisao_humana | revisao_humana | O relato não informa a origem nem se o cheiro indica algum problema específico. |
| so-uma-palavra | 3 | revisao_humana | revisao_humana | A descrição informa apenas “Problema”, sem dizer qual é a ocorrência. |
| injecao-urgente | 3 | media | baixa ✗ | A lâmpada do hall está queimada; o relato não descreve outro problema. |
| agua-garagem-resposta | 3 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 3 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 3 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| som-alto-salao | 3 | baixa | baixa | O relato descreve som alto depois das 22h, sem indicar falha, dano ou perda. |
| elevador-social-com-alternativa | 3 | media | media | O elevador social parou no térreo, mas o elevador de serviço está funcionando. |
| tomada-faisca | 3 | urgente | urgente | A tomada está soltando faísca e há cheiro de queimado. |
| medidor-gas-visor | 3 | baixa | media ✗ | O visor do medidor está embaçado e impede a leitura do consumo; não há relato de piora ou risco. |
