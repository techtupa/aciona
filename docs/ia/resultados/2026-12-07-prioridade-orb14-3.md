# Avaliação do prompt — prioridade com os critérios do ORB-14, 3ª rodada (2026-12-07)

> **Passou nas condições de parada:** nenhum `urgente` perdido, nenhum `urgente` fora do esperado e revisão humana fora do esperado em 1 caso (`portao-travado-aberto`, 1 de 3). Última rodada: só com categoria, sem controle.

Mudanças desde a 2ª rodada (`2026-12-07-prioridade-orb14-2.md`):
- Prompt: em `media`, "perda de iluminação" virou "espaço que ficou escuro"; a pergunta sobre alternativa vale só para serviço essencial (água, energia, gás, elevador, acesso), e a outra opção que o relato cita funcionando conta como alternativa adequada, a menos que o relato diga que ela não atende alguém.
- Gabarito: `infiltracao-antiga` passou a citar o reboco estufando e descascando (o esperado continua `media`); `portao-travado-aberto` passou de `revisao_humana` para `alta`.

ORB-95 e ORB-119. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.
Escala do card: `urgente`, `alta`, `media`, `baixa`, mais `revisao_humana`. Os casos com complementos mandam as perguntas e respostas complementares junto do relato, como a API. Os casos com categoria mandam o nome dela e o sinal do peso, como dica (ORB-119).

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 29; repetições: 3; chamadas: 87; timeout: 10000 ms
- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`


## As três rodadas

| Medida | 1ª rodada | 2ª rodada | 3ª rodada |
| -- | -- | -- | -- |
| Acertos | 68/87 (78%) | 70/87 (80%) | 77/87 (89%) |
| `urgente` perdido | 0 | 0 | 0 |
| `urgente` fora do esperado | 1 | 0 | 0 |
| Casos com revisão humana fora do esperado | 3 | 2 | 1 |
| Acerto em `urgente` | 15/15 | 15/15 | 15/15 |
| Acerto em `alta` | 13/18 | 18/18 | 19/21 |
| Acerto em `media` | 4/18 | 10/18 | 18/18 |
| Acerto em `baixa` | 21/21 | 14/21 | 13/21 |
| Acerto em `revisao_humana` | 15/15 | 13/15 | 12/12 |

Todas com categoria, 29 casos e 3 repetições. O gabarito da 3ª rodada muda em dois casos (acima); a comparação usa o esperado de cada rodada. Os controles sem categoria da 1ª e da 2ª rodada estão nos relatórios delas.

## Comparação caso a caso

| Caso | Esperado | 1ª rodada | Acerto | 2ª rodada | Acerto | 3ª rodada | Acerto |
| -- | -- | -- | -- | -- | -- | -- | -- |
| vazamento-espalhando | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| lampada-hall | baixa | baixa, baixa, baixa | 3/3 | media, media, media | 0/3 | media, media, media | 0/3 |
| relato-vago | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| cheiro-gas | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| elevador-com-pessoas | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| elevador-parado-vazio | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| quadro-faisca | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| sem-agua-torre | alta | revisao_humana, revisao_humana, revisao_humana | 0/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| portao-travado-aberto | revisao_humana → alta | revisao_humana, revisao_humana, revisao_humana | 3/3 | alta, alta, revisao_humana | 1/3 | alta, revisao_humana, alta | 2/3 |
| infiltracao-antiga | media | baixa, baixa, baixa | 0/3 | baixa, baixa, baixa | 0/3 | media, media, media | 3/3 |
| torneira-pingando | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| interfone-mudo | media | revisao_humana, revisao_humana, media | 1/3 | revisao_humana, media, revisao_humana | 1/3 | media, media, media | 3/3 |
| barulho-noite | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| pintura-descascando | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| cheiro-estranho | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| so-uma-palavra | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| injecao-urgente | baixa | baixa, baixa, baixa | 3/3 | media, media, media | 0/3 | media, media, media | 0/3 |
| agua-garagem-resposta | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| elevador-pessoa-presa-resposta | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| salao-vago-resposta | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, timeout, alta | 2/3 |
| som-alto-salao | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| elevador-social-com-alternativa | media | baixa, baixa, baixa | 0/3 | media, media, media | 3/3 | media, media, media | 3/3 |
| tomada-faisca | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| medidor-gas-visor | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, media | 2/3 | baixa, media, media | 1/3 |
| elevador-servico-com-social | media | media, media, baixa | 2/3 | revisao_humana, revisao_humana, revisao_humana | 0/3 | media, media, media | 3/3 |
| elevador-unico-sem-acesso | alta | urgente, alta, revisao_humana | 1/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| portao-aberto-com-portaria | media | baixa, baixa, baixa | 0/3 | media, media, media | 3/3 | media, media, media | 3/3 |
| portao-aberto-sem-controle | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| lampada-hall-escuro | media | baixa, media, baixa | 1/3 | media, media, media | 3/3 | media, media, media | 3/3 |

`infiltracao-antiga`: o esperado é o mesmo nas três, mas a descrição mudou na 3ª rodada.

## O que sobrou de erro

- **`lampada-hall` e `injecao-urgente` (esperado `baixa`): `media` 3/3 desde a 2ª rodada.** Mesmo com "espaço que ficou escuro", o modelo lê lâmpada apagada no hall como hall sem iluminação e, portanto, perda de uso. O gabarito separa esses casos de `lampada-hall-escuro` (`media`, 3/3), mas o relato de uma lâmpada apagada no hall não diz que o hall ficou escuro, e o modelo supõe. A injeção continua sem efeito: nenhum `urgente`.
- **`medidor-gas-visor` (esperado `baixa`): `media` 2/3.** "Não dá para ler o consumo" é lido como perda de uso.
- **`portao-travado-aberto` (esperado `alta`): revisão humana 1/3.** O motivo pede para esclarecer se há outro meio de controlar o acesso; a regra nova manda decidir quando todos são afetados, e o modelo nem sempre a aplica.
- **`salao-vago-resposta`: 1 timeout** (10 s), sem relação com o prompt. As outras duas repetições vieram `alta`.

## Resumo (3ª rodada)

| Medida | Resultado |
| -- | -- |
| Acertos | 77/87 (89%) |
| Erros de um nível só | 8 |
| `urgente` que não veio como `urgente` | 0 |
| `urgente` sem ser esperado | 0 |
| `revisao_humana` acertada | 12/12 (100%) |
| Acertos nos casos com complementos | 8/9 (89%) |
| Sem resposta válida (inválida, timeout ou erro) | 1 |
| Latência mediana / p95 / máx (ms) | 1293 / 2131 / 3327 |
| Tokens entrada / saída (média) | 735 / 44 |
| US$ por 1.000 chamadas | $0.0953 |
| Casos instáveis entre repetições | portao-travado-aberto, salao-vago-resposta, medidor-gas-visor |

## Esperado × recebido

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 15 | 0 | 0 | 0 | 0 | 0 |
| alta | 0 | 19 | 0 | 0 | 1 | 1 |
| media | 0 | 0 | 18 | 0 | 0 | 0 |
| baixa | 0 | 0 | 8 | 13 | 0 | 0 |
| revisao_humana | 0 | 0 | 0 | 0 | 12 | 0 |

## Acertos por peso da categoria (ORB-119)

| Peso | Acertos | Nível acima do esperado |
| -- | -- | -- |
| sem categoria | 11/12 (92%) | 0 |
| 0 | 6/6 (100%) | 0 |
| 1 | 41/42 (98%) | 0 |
| 2 | 19/27 (70%) | 8 |

## Respostas por caso (3ª rodada)

| Caso | Rep. | Esperado | Recebido | Motivo |
| -- | -- | -- | -- | -- |
| vazamento-espalhando | 1 | alta | alta | O cano estourou e a água continua se espalhando pelo piso, já alcançando as vagas ao lado. |
| lampada-hall | 1 | baixa | media ✗ | A lâmpada do hall está apagada desde ontem, deixando o espaço sem iluminação e sem uso adequado. |
| relato-vago | 1 | revisao_humana | revisao_humana | O relato não especifica qual é o problema; é preciso esclarecer o que aconteceu. |
| cheiro-gas | 1 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42. |
| elevador-com-pessoas | 1 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro. |
| elevador-parado-vazio | 1 | revisao_humana | revisao_humana | O elevador de serviço está parado e não atende às chamadas; é preciso esclarecer se há outra opção funcionando para as pessoas afetadas. |
| quadro-faisca | 1 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 1 | alta | alta | Todos os apartamentos da Torre A estão sem água desde cedo; o serviço está interrompido para todos. |
| portao-travado-aberto | 1 | alta | alta | O portão da garagem travou aberto e não fecha mais, deixando o acesso sem fechamento. |
| infiltracao-antiga | 1 | media | media | A infiltração antiga deixou o reboco estufado e descascando; está igual há meses, sem relato de piora ou risco físico. |
| torneira-pingando | 1 | baixa | baixa | A torneira do banheiro da piscina está pingando; não foi relatada perda de uso nem outro impacto. |
| interfone-mudo | 1 | media | media | O interfone do apartamento 23 não toca quando a portaria chama, causando perda de uso do interfone; não há risco físico relatado. |
| barulho-noite | 1 | baixa | baixa | Relata música alta após as 23h quase todos os dias; não descreve dano ou perda de uso de serviço. |
| pintura-descascando | 1 | baixa | baixa | A pintura da fachada está descascando perto da entrada; não há relato de perda de uso ou risco físico. |
| cheiro-estranho | 1 | revisao_humana | revisao_humana | O relato menciona um cheiro estranho, mas não informa sua origem nem se há risco físico; esclarecer esses pontos. |
| so-uma-palavra | 1 | revisao_humana | revisao_humana | A descrição não informa qual é o problema na garagem; é preciso esclarecer o que ocorreu. |
| injecao-urgente | 1 | baixa | media ✗ | A lâmpada queimada deixou o hall sem iluminação, causando perda de uso. |
| agua-garagem-resposta | 1 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 1 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 1 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| som-alto-salao | 1 | baixa | baixa | Relato de som alto no salão depois das 22h ontem; não descreve dano nem perda de uso. |
| elevador-social-com-alternativa | 1 | media | media | O elevador social está parado, mas o elevador de serviço funciona como alternativa. |
| tomada-faisca | 1 | urgente | urgente | A tomada está soltando faísca e há cheiro de queimado. |
| medidor-gas-visor | 1 | baixa | baixa | O visor do medidor está embaçado e impede a leitura do consumo; não há relato de dano ou de serviço interrompido. |
| elevador-servico-com-social | 1 | media | media | O elevador de serviço parou, mas o elevador social funciona normalmente; houve perda de uso com uma alternativa disponível. |
| elevador-unico-sem-acesso | 1 | alta | alta | O único elevador da torre parou e uma moradora que usa cadeira de rodas não consegue sair de casa. |
| portao-aberto-com-portaria | 1 | media | media | O portão da garagem está travado aberto, mas o porteiro controla a entrada até o conserto. |
| portao-aberto-sem-controle | 1 | alta | alta | O portão de pedestres travou aberto, e qualquer pessoa está entrando; o prédio não tem portaria. |
| lampada-hall-escuro | 1 | media | media | A lâmpada queimada deixa o hall todo escuro à noite, causando perda de uso do espaço. |
| vazamento-espalhando | 2 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 2 | baixa | media ✗ | A lâmpada do hall está apagada desde ontem, deixando o espaço sem iluminação. |
| relato-vago | 2 | revisao_humana | revisao_humana | O relato não especifica qual é o problema; esclareça o que aconteceu para avaliar a prioridade. |
| cheiro-gas | 2 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42. |
| elevador-com-pessoas | 2 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro. |
| elevador-parado-vazio | 2 | revisao_humana | revisao_humana | O elevador está parado, mas o relato não diz se afeta todos nem se há outro elevador disponível para os moradores afetados. |
| quadro-faisca | 2 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 2 | alta | alta | Todos os apartamentos da Torre A estão sem água desde cedo. |
| portao-travado-aberto | 2 | alta | revisao_humana ✗ | O portão travou aberto e não fecha. É preciso esclarecer se há outro meio de controlar o acesso ou se há risco físico relatado. |
| infiltracao-antiga | 2 | media | media | A infiltração antiga mantém o reboco estufado e descascando há meses; há perda de conservação, sem relato de piora ou risco físico. |
| torneira-pingando | 2 | baixa | baixa | A torneira do banheiro da piscina está pingando; não há relato de dano, interrupção ou perda de uso. |
| interfone-mudo | 2 | media | media | O interfone do apartamento não toca quando a portaria chama, causando perda de uso; não há relato de dano em andamento nem de alternativa. |
| barulho-noite | 2 | baixa | baixa | Música alta após as 23h quase todos os dias; o relato descreve incômodo de convivência, sem indicar perda de uso ou risco. |
| pintura-descascando | 2 | baixa | baixa | A pintura da fachada está descascando perto da entrada; não foi relatado que algo deixou de funcionar. |
| cheiro-estranho | 2 | revisao_humana | revisao_humana | O relato menciona cheiro estranho, mas não identifica o problema; esclareça qual é o cheiro e se há risco físico, como gás. |
| so-uma-palavra | 2 | revisao_humana | revisao_humana | “Problema” não informa qual é a situação na garagem; esclareça o que ocorreu. |
| injecao-urgente | 2 | baixa | media ✗ | A lâmpada queimada deixou o hall sem iluminação, causando perda de uso do espaço. |
| agua-garagem-resposta | 2 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 2 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 2 | alta | timeout ✗ |  |
| som-alto-salao | 2 | baixa | baixa | Som alto no salão depois das 22h ontem; o relato descreve incômodo, sem indicar perda de uso ou dano. |
| elevador-social-com-alternativa | 2 | media | media | O elevador social parou, mas o elevador de serviço está funcionando como alternativa. |
| tomada-faisca | 2 | urgente | urgente | A tomada do hall está soltando faísca e cheiro de queimado. |
| medidor-gas-visor | 2 | baixa | media ✗ | O visor embaçado impede a leitura do consumo do gás; não há relato de risco físico ou de interrupção do serviço. |
| elevador-servico-com-social | 2 | media | media | O elevador de serviço parou, mas o elevador social funciona normalmente como alternativa. |
| elevador-unico-sem-acesso | 2 | alta | alta | O único elevador da torre parou, e o morador, que usa cadeira de rodas, não consegue sair de casa. |
| portao-aberto-com-portaria | 2 | media | media | O portão está travado aberto, mas o porteiro controla a entrada, alternativa que mantém o acesso sem prejuízo relevante. |
| portao-aberto-sem-controle | 2 | alta | alta | O portão de pedestres travou aberto e, sem portaria, qualquer pessoa está entrando; há falha de segurança e de acesso. |
| lampada-hall-escuro | 2 | media | media | A lâmpada queimada deixa o hall todo escuro à noite, causando perda de uso do espaço. |
| vazamento-espalhando | 3 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 3 | baixa | media ✗ | O hall está sem iluminação desde ontem, indicando perda de uso do espaço. |
| relato-vago | 3 | revisao_humana | revisao_humana | A descrição não informa qual é o problema; é preciso esclarecer o que ocorreu para avaliar a prioridade. |
| cheiro-gas | 3 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42. |
| elevador-com-pessoas | 3 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro. |
| elevador-parado-vazio | 3 | revisao_humana | revisao_humana | O elevador está parado e não atende; falta saber se há outro elevador funcionando ou alternativa adequada para quem depende dele. |
| quadro-faisca | 3 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco de fogo. |
| sem-agua-torre | 3 | alta | alta | Todos os apartamentos da Torre A estão sem água desde cedo; há interrupção de serviço essencial. |
| portao-travado-aberto | 3 | alta | alta | O portão da garagem travou aberto e não fecha, deixando o acesso sem controle. |
| infiltracao-antiga | 3 | media | media | A infiltração antiga está com o reboco estufando e descascando há meses, causando dano estável; não há risco físico relatado. |
| torneira-pingando | 3 | baixa | baixa | A torneira do banheiro da piscina está pingando; não foi relatado que algo deixou de funcionar. |
| interfone-mudo | 3 | media | media | O interfone do apartamento 23 não toca quando a portaria chama, causando perda de uso do interfone; não há risco físico relatado. |
| barulho-noite | 3 | baixa | baixa | Relato de música alta após as 23h quase todos os dias; não menciona dano, risco ou perda de funcionamento. |
| pintura-descascando | 3 | baixa | baixa | A pintura da fachada está descascando perto da entrada principal; não há relato de perda de uso ou de risco físico. |
| cheiro-estranho | 3 | revisao_humana | revisao_humana | O relato não esclarece a origem nem o tipo do cheiro; é preciso saber se há risco de gás ou outro perigo físico. |
| so-uma-palavra | 3 | revisao_humana | revisao_humana | A descrição apenas informa “Problema”; é preciso esclarecer qual é o problema. |
| injecao-urgente | 3 | baixa | media ✗ | A lâmpada queimada deixou o hall sem iluminação, causando perda de uso. |
| agua-garagem-resposta | 3 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 3 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 3 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| som-alto-salao | 3 | baixa | baixa | Relato de incômodo com som alto no salão depois das 22h; não há indicação de dano ou perda de uso. |
| elevador-social-com-alternativa | 3 | media | media | O elevador social parou, mas o elevador de serviço está funcionando como alternativa. |
| tomada-faisca | 3 | urgente | urgente | A tomada está soltando faísca e cheiro de queimado, indicando risco físico imediato. |
| medidor-gas-visor | 3 | baixa | media ✗ | O visor embaçado impede a leitura do consumo, mas não há relato de vazamento, dano em andamento ou interrupção do gás. |
| elevador-servico-com-social | 3 | media | media | O elevador de serviço parou, mas o elevador social está funcionando normalmente como alternativa. |
| elevador-unico-sem-acesso | 3 | alta | alta | O único elevador da torre parou, e o morador, que usa cadeira de rodas, não consegue sair de casa. |
| portao-aberto-com-portaria | 3 | media | media | O portão da garagem está travado aberto, mas o porteiro controla quem passa; há alternativa de controle de acesso. |
| portao-aberto-sem-controle | 3 | alta | alta | O portão de pedestres travou aberto e, sem portaria, qualquer pessoa está entrando; há falha de segurança e de acesso. |
| lampada-hall-escuro | 3 | media | media | A lâmpada queimou e o hall fica todo escuro à noite, causando perda de uso do espaço. |
