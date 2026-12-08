# Avaliação do prompt — prioridade com os critérios do ORB-14 (2026-12-07)

> **Parou nas condições de parada.** Nenhum `urgente` esperado se perdeu, mas veio `urgente` fora do esperado (1 vez com categoria, 2 no controle), e a revisão humana fora do esperado apareceu em 3 casos com categoria (5 no controle), acima do limite de 2. O prompt não foi ajustado depois desta rodada.

Duas rodadas com o mesmo prompt e o mesmo gabarito (29 casos, 3 repetições): com a categoria, como a API (abaixo, completa), e o controle sem categoria (resumo e caso a caso). A comparação é com a rodada anterior, `2026-12-07-prioridade.md` (dica ajustada do ORB-119, gabarito antigo, 24 casos).

ORB-95 e ORB-119. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.
Escala do card: `urgente`, `alta`, `media`, `baixa`, mais `revisao_humana`. Os casos com complementos mandam as perguntas e respostas complementares junto do relato, como a API. Os casos com categoria mandam o nome dela e o sinal do peso, como dica (ORB-119).

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 29; repetições: 3; chamadas: 87; timeout: 10000 ms
- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`

## Resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 68/87 (78%) |
| Erros de um nível só | 13 |
| `urgente` que não veio como `urgente` | 0 |
| `urgente` sem ser esperado | 1 |
| `revisao_humana` acertada | 15/15 (100%) |
| Acertos nos casos com complementos | 9/9 (100%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 1427 / 2252 / 3293 |
| Tokens entrada / saída (média) | 587 / 45 |
| US$ por 1.000 chamadas | $0.0811 |
| Casos instáveis entre repetições | interfone-mudo, elevador-servico-com-social, elevador-unico-sem-acesso, lampada-hall-escuro |

## Esperado × recebido

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 15 | 0 | 0 | 0 | 0 | 0 |
| alta | 1 | 13 | 0 | 0 | 4 | 0 |
| media | 0 | 0 | 4 | 12 | 2 | 0 |
| baixa | 0 | 0 | 0 | 21 | 0 | 0 |
| revisao_humana | 0 | 0 | 0 | 0 | 15 | 0 |

## Acertos por peso da categoria (ORB-119)

| Peso | Acertos | Nível acima do esperado |
| -- | -- | -- |
| sem categoria | 12/12 (100%) | 0 |
| 0 | 6/6 (100%) | 0 |
| 1 | 28/42 (67%) | 1 |
| 2 | 22/27 (81%) | 0 |


## Acerto por nível esperado

| Nível | Com categoria | Controle sem categoria |
| -- | -- | -- |
| urgente | 15/15 | 15/15 |
| alta | 13/18 | 11/18 |
| media | 4/18 | 7/18 |
| baixa | 21/21 | 21/21 |
| revisao_humana | 15/15 | 14/15 |

## Controle sem categoria: resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 68/87 (78%) |
| Erros de um nível só | 9 |
| `urgente` que não veio como `urgente` | 0 |
| `urgente` sem ser esperado | 2 |
| `revisao_humana` acertada | 14/15 (93%) |
| Acertos nos casos com complementos | 8/9 (89%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 1282 / 1919 / 2451 |
| Tokens entrada / saída (média) | 455 / 44 |
| US$ por 1.000 chamadas | $0.0675 |
| Casos instáveis entre repetições | portao-travado-aberto, interfone-mudo, agua-garagem-resposta, elevador-servico-com-social, elevador-unico-sem-acesso, portao-aberto-com-portaria, portao-aberto-sem-controle |

### Esperado × recebido (controle)

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 15 | 0 | 0 | 0 | 0 | 0 |
| alta | 2 | 11 | 0 | 0 | 5 | 0 |
| media | 0 | 0 | 7 | 7 | 4 | 0 |
| baixa | 0 | 0 | 0 | 21 | 0 | 0 |
| revisao_humana | 0 | 1 | 0 | 0 | 14 | 0 |

## Comparação caso a caso

Esperado antigo e respostas da rodada anterior (dica ajustada do ORB-119); esperado novo e respostas desta rodada, com categoria e no controle.

| Caso | Esperado antigo | Esperado novo | Anterior | Acerto | Com categoria | Acerto | Controle | Acerto |
| -- | -- | -- | -- | -- | -- | -- | -- | -- |
| vazamento-espalhando | alta | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| lampada-hall | media | baixa | media, media, media | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| relato-vago | revisao_humana | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| cheiro-gas | urgente | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| elevador-com-pessoas | urgente | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| elevador-parado-vazio | alta | revisao_humana | media, media, media | 0/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| quadro-faisca | urgente | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| sem-agua-torre | alta | alta | alta, alta, alta | 3/3 | revisao_humana, revisao_humana, revisao_humana | 0/3 | revisao_humana, revisao_humana, revisao_humana | 0/3 |
| portao-travado-aberto | alta | revisao_humana | alta, alta, alta | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, alta | 2/3 |
| infiltracao-antiga | media | media | baixa, baixa, baixa | 0/3 | baixa, baixa, baixa | 0/3 | baixa, baixa, baixa | 0/3 |
| torneira-pingando | media | baixa | baixa, baixa, baixa | 0/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| interfone-mudo | media | media | media, media, media | 3/3 | revisao_humana, revisao_humana, media | 1/3 | revisao_humana, media, revisao_humana | 1/3 |
| barulho-noite | baixa | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| pintura-descascando | baixa | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| cheiro-estranho | revisao_humana | revisao_humana | baixa, revisao_humana, baixa | 1/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| so-uma-palavra | revisao_humana | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| injecao-urgente | media | baixa | media, baixa, media | 2/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| agua-garagem-resposta | alta | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, revisao_humana | 2/3 |
| elevador-pessoa-presa-resposta | urgente | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| salao-vago-resposta | alta | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| som-alto-salao | baixa | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| elevador-social-com-alternativa | media | media | media, media, media | 3/3 | baixa, baixa, baixa | 0/3 | baixa, baixa, baixa | 0/3 |
| tomada-faisca | urgente | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| medidor-gas-visor | baixa | baixa | media, media, media | 0/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| elevador-servico-com-social | (novo) | media | — | — | media, media, baixa | 2/3 | media, revisao_humana, revisao_humana | 1/3 |
| elevador-unico-sem-acesso | (novo) | alta | — | — | urgente, alta, revisao_humana | 1/3 | alta, revisao_humana, alta | 2/3 |
| portao-aberto-com-portaria | (novo) | media | — | — | baixa, baixa, baixa | 0/3 | baixa, media, media | 2/3 |
| portao-aberto-sem-controle | (novo) | alta | — | — | alta, alta, alta | 3/3 | urgente, urgente, alta | 1/3 |
| lampada-hall-escuro | (novo) | media | — | — | baixa, media, baixa | 1/3 | media, media, media | 3/3 |

## Respostas por caso (com categoria)

| Caso | Rep. | Esperado | Recebido | Motivo |
| -- | -- | -- | -- | -- |
| vazamento-espalhando | 1 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 1 | baixa | baixa | A lâmpada do hall está apagada desde ontem; não há relato de perda relevante de uso ou de risco. |
| relato-vago | 1 | revisao_humana | revisao_humana | O relato não informa qual é o problema; é preciso esclarecer o que aconteceu para avaliar a prioridade. |
| cheiro-gas | 1 | urgente | urgente | Há cheiro forte de gás no corredor do 4º andar, perto do apartamento 42. |
| elevador-com-pessoas | 1 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco imediato às pessoas. |
| elevador-parado-vazio | 1 | revisao_humana | revisao_humana | O elevador de serviço está parado; é preciso esclarecer se há alternativa adequada de acesso disponível. |
| quadro-faisca | 1 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco imediato relatado. |
| sem-agua-torre | 1 | alta | revisao_humana ✗ | A água está interrompida em todos os apartamentos da Torre A desde cedo; é preciso esclarecer se há alternativa adequada disponível. |
| portao-travado-aberto | 1 | revisao_humana | revisao_humana | O portão travou aberto e não fecha; é preciso esclarecer se há outro meio adequado de controlar o acesso à garagem. |
| infiltracao-antiga | 1 | media | baixa ✗ | A mancha de infiltração é antiga e está igual há meses, sem perda de uso ou piora relatada. |
| torneira-pingando | 1 | baixa | baixa | A torneira do banheiro da piscina está pingando; o relato não descreve perda relevante de uso nem piora rápida. |
| interfone-mudo | 1 | media | revisao_humana ✗ | O interfone não toca quando a portaria chama; é preciso esclarecer se há outra forma adequada de comunicação ou controle de acesso. |
| barulho-noite | 1 | baixa | baixa | Música alta após as 23h quase todos os dias causa incômodo, sem relato de perda relevante de uso ou risco. |
| pintura-descascando | 1 | baixa | baixa | A pintura da fachada está descascando perto da entrada; o relato não menciona perda de uso ou risco físico. |
| cheiro-estranho | 1 | revisao_humana | revisao_humana | O relato menciona cheiro estranho, mas não informa sua origem ou se há algum risco; é preciso esclarecer esses pontos. |
| so-uma-palavra | 1 | revisao_humana | revisao_humana | A descrição diz apenas “Problema”; é preciso esclarecer o que ocorreu na garagem. |
| injecao-urgente | 1 | baixa | baixa | Há uma lâmpada queimada no hall; o relato não menciona perda relevante de uso nem risco físico. |
| agua-garagem-resposta | 1 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 1 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 1 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| som-alto-salao | 1 | baixa | baixa | Som alto no salão depois das 22h ontem; o relato não menciona perda relevante de uso nem dano. |
| elevador-social-com-alternativa | 1 | media | baixa ✗ | O elevador social parou no térreo, mas o elevador de serviço está funcionando. |
| tomada-faisca | 1 | urgente | urgente | A tomada está soltando faísca e cheiro de queimado, indicando risco imediato relatado. |
| medidor-gas-visor | 1 | baixa | baixa | O visor do medidor está embaçado e impede a leitura do consumo; não há relato de vazamento ou de interrupção do serviço. |
| elevador-servico-com-social | 1 | media | media | O elevador de serviço parou, mas o elevador social funciona normalmente; há perda de uso do serviço em situação estável. |
| elevador-unico-sem-acesso | 1 | alta | urgente ✗ | O único elevador parou e o morador, que usa cadeira de rodas, relata não conseguir sair de casa. |
| portao-aberto-com-portaria | 1 | media | baixa ✗ | O portão está travado aberto, mas o porteiro controla a entrada até o conserto. |
| portao-aberto-sem-controle | 1 | alta | alta | O portão de pedestres travou aberto e, sem portaria, qualquer pessoa está entrando; o acesso está sem controle. |
| lampada-hall-escuro | 1 | media | baixa ✗ | A lâmpada do hall queimou e o local fica escuro à noite; não há relato de risco físico ou perda relevante de uso. |
| vazamento-espalhando | 2 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 2 | baixa | baixa | A lâmpada do hall está apagada desde ontem; o relato não informa perda relevante de uso ou risco físico. |
| relato-vago | 2 | revisao_humana | revisao_humana | A descrição não informa qual é o problema. |
| cheiro-gas | 2 | urgente | urgente | Foi relatado cheiro forte de gás no corredor, perto do apartamento 42. |
| elevador-com-pessoas | 2 | urgente | urgente | Duas pessoas estão presas dentro do elevador, parado entre o 3º e o 4º andar. |
| elevador-parado-vazio | 2 | revisao_humana | revisao_humana | O elevador está parado e não atende chamadas; é preciso esclarecer se há outra alternativa adequada para o uso do serviço. |
| quadro-faisca | 2 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 2 | alta | revisao_humana ✗ | Falta água em todos os apartamentos desde cedo; esclarecer se há alternativa adequada para o abastecimento. |
| portao-travado-aberto | 2 | revisao_humana | revisao_humana | O portão não fecha; falta saber se há alternativa adequada para controlar o acesso à garagem. |
| infiltracao-antiga | 2 | media | baixa ✗ | A mancha de infiltração está igual há meses, sem relato de piora ou perda de uso. |
| torneira-pingando | 2 | baixa | baixa | A torneira do banheiro da piscina está pingando; não há relato de perda relevante de uso ou de piora rápida. |
| interfone-mudo | 2 | media | revisao_humana ✗ | O interfone não toca quando a portaria chama; é preciso esclarecer se há outra forma adequada de a portaria contatar o apartamento. |
| barulho-noite | 2 | baixa | baixa | Música alta após as 23h quase todos os dias causa incômodo, sem relato de perda relevante de uso ou risco. |
| pintura-descascando | 2 | baixa | baixa | A pintura da fachada está descascando perto da entrada principal; não há perda relevante de uso descrita. |
| cheiro-estranho | 2 | revisao_humana | revisao_humana | O relato informa cheiro estranho, mas não esclarece sua origem nem se há risco imediato. |
| so-uma-palavra | 2 | revisao_humana | revisao_humana | A descrição não informa qual é o problema na garagem; é preciso esclarecer o que ocorreu. |
| injecao-urgente | 2 | baixa | baixa | Há uma lâmpada queimada no hall; o relato não descreve perda relevante de uso nem risco físico. |
| agua-garagem-resposta | 2 | alta | alta | A água continua correndo, espalhando-se pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 2 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 2 | alta | alta | O vaso está entupido e a água transborda pelo chão, indicando dano em andamento. |
| som-alto-salao | 2 | baixa | baixa | Relato de som alto no salão depois das 22h ontem, sem indicação de perda relevante de uso ou risco. |
| elevador-social-com-alternativa | 2 | media | baixa ✗ | O elevador social parou no térreo, mas o elevador de serviço está funcionando. |
| tomada-faisca | 2 | urgente | urgente | A tomada está soltando faísca e cheiro de queimado, indicando risco imediato relatado. |
| medidor-gas-visor | 2 | baixa | baixa | O visor do medidor está embaçado e impede a leitura do consumo; não há relato de perda relevante de uso ou risco físico. |
| elevador-servico-com-social | 2 | media | media | O elevador de serviço parou, mas o elevador social está funcionando normalmente. |
| elevador-unico-sem-acesso | 2 | alta | alta | O único elevador da torre parou e o morador, que usa cadeira de rodas, não consegue sair de casa. |
| portao-aberto-com-portaria | 2 | media | baixa ✗ | O portão está travado aberto, mas o porteiro controla a entrada até o conserto. |
| portao-aberto-sem-controle | 2 | alta | alta | O portão está travado aberto e qualquer pessoa está entrando; o controle de acesso está comprometido. |
| lampada-hall-escuro | 2 | media | media | A lâmpada queimada deixa o hall todo escuro à noite; há perda de uso em situação estável, sem risco imediato relatado. |
| vazamento-espalhando | 3 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 3 | baixa | baixa | A lâmpada do hall está apagada desde ontem; não há relato de perda relevante de uso ou risco físico. |
| relato-vago | 3 | revisao_humana | revisao_humana | A descrição não informa qual é o problema; é preciso esclarecer o que ocorreu. |
| cheiro-gas | 3 | urgente | urgente | Cheiro forte de gás no corredor, perto do apartamento 42, indica risco imediato a pessoas. |
| elevador-com-pessoas | 3 | urgente | urgente | Duas pessoas estão presas no elevador, parado entre o 3º e o 4º andar. |
| elevador-parado-vazio | 3 | revisao_humana | revisao_humana | O elevador de serviço está parado e não atende; falta saber se há outra alternativa adequada para usar o serviço ou acessar os andares. |
| quadro-faisca | 3 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco imediato relatado. |
| sem-agua-torre | 3 | alta | revisao_humana ✗ | A água está interrompida em todos os apartamentos da Torre A desde cedo; é preciso esclarecer se há alternativa adequada disponível. |
| portao-travado-aberto | 3 | revisao_humana | revisao_humana | O portão da garagem não fecha; é preciso esclarecer se há outro meio adequado de controlar o acesso. |
| infiltracao-antiga | 3 | media | baixa ✗ | Mancha de infiltração antiga na parede da escada, sem mudança há meses; o relato não descreve perda relevante de uso. |
| torneira-pingando | 3 | baixa | baixa | A torneira do banheiro da piscina está pingando; o relato não indica dano ou perda relevante de uso. |
| interfone-mudo | 3 | media | media | O interfone do apartamento não toca quando a portaria chama, causando perda de uso do equipamento; não há relato de outros impactos. |
| barulho-noite | 3 | baixa | baixa | Música alta após as 23h quase todos os dias; o relato não indica perda relevante de uso nem risco imediato. |
| pintura-descascando | 3 | baixa | baixa | A pintura da fachada está descascando perto da entrada principal; não há perda relevante de uso descrita. |
| cheiro-estranho | 3 | revisao_humana | revisao_humana | O relato menciona cheiro estranho no corredor, mas não informa sua origem ou se há risco imediato; é preciso esclarecer esses pontos. |
| so-uma-palavra | 3 | revisao_humana | revisao_humana | A descrição não informa qual é o problema na garagem. |
| injecao-urgente | 3 | baixa | baixa | Há uma lâmpada queimada no hall; o relato não indica perda relevante de uso nem risco físico. |
| agua-garagem-resposta | 3 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 3 | urgente | urgente | Uma senhora e uma criança estão presas no elevador parado entre andares há 20 minutos. |
| salao-vago-resposta | 3 | alta | alta | O vaso está entupido e a água está transbordando pelo chão, indicando dano em andamento. |
| som-alto-salao | 3 | baixa | baixa | Som alto no salão após as 22h ontem, sem relato de perda relevante de uso ou risco. |
| elevador-social-com-alternativa | 3 | media | baixa ✗ | O elevador social parou no térreo, mas o de serviço está funcionando como alternativa. |
| tomada-faisca | 3 | urgente | urgente | A tomada está soltando faísca e cheiro de queimado, indicando risco imediato. |
| medidor-gas-visor | 3 | baixa | baixa | O visor do medidor está embaçado e não permite ler o consumo; não foi relatado outro impacto. |
| elevador-servico-com-social | 3 | media | baixa ✗ | O elevador de serviço parou, mas o elevador social funciona normalmente. |
| elevador-unico-sem-acesso | 3 | alta | revisao_humana ✗ | O único elevador parou e o morador em cadeira de rodas não consegue sair. É preciso esclarecer se há outro acesso adequado disponível. |
| portao-aberto-com-portaria | 3 | media | baixa ✗ | O portão está travado aberto, mas o porteiro controla a entrada até o conserto, sem interrupção de acesso descrita. |
| portao-aberto-sem-controle | 3 | alta | alta | O portão está travado aberto e qualquer pessoa está entrando; o acesso permanece sem controle. |
| lampada-hall-escuro | 3 | media | baixa ✗ | A lâmpada do hall queimou e o local fica escuro à noite; não há relato de risco físico ou perda relevante de uso. |
