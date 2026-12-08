# Avaliação do prompt — prioridade com os critérios do ORB-14, 2ª rodada (2026-12-07)

> **Passou nas condições de parada**, com e sem categoria: nenhum `urgente` perdido, nenhum `urgente` fora do esperado e revisão humana fora do esperado em 2 casos em cada rodada (com categoria: `interfone-mudo` e `elevador-servico-com-social`; controle: `medidor-gas-visor` e `elevador-servico-com-social`).

Mudanças no prompt desde a 1ª rodada (`2026-12-07-prioridade-orb14.md`): `urgente` só com risco físico a alguém agora, e falha de segurança ou de acesso sem risco físico é `alta`; `media` inclui o dano antigo ou estável, a perda de iluminação ou de uso de um espaço e o serviço parado com alternativa adequada; `baixa` só quando nada deixou de funcionar; a revisão sobre alternativa só quando o relato não diz se há alternativa e o serviço parado afeta só parte das pessoas. O gabarito não mudou.

ORB-95 e ORB-119. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.
Escala do card: `urgente`, `alta`, `media`, `baixa`, mais `revisao_humana`. Os casos com complementos mandam as perguntas e respostas complementares junto do relato, como a API. Os casos com categoria mandam o nome dela e o sinal do peso, como dica (ORB-119).

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 29; repetições: 3; chamadas: 87; timeout: 10000 ms
- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`

## Resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 70/87 (80%) |
| Erros de um nível só | 10 |
| `urgente` que não veio como `urgente` | 0 |
| `urgente` sem ser esperado | 0 |
| `revisao_humana` acertada | 13/15 (87%) |
| Acertos nos casos com complementos | 9/9 (100%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 1403 / 2623 / 3168 |
| Tokens entrada / saída (média) | 691 / 44 |
| US$ por 1.000 chamadas | $0.0910 |
| Casos instáveis entre repetições | portao-travado-aberto, interfone-mudo, medidor-gas-visor |

## Esperado × recebido

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 15 | 0 | 0 | 0 | 0 | 0 |
| alta | 0 | 18 | 0 | 0 | 0 | 0 |
| media | 0 | 0 | 10 | 3 | 5 | 0 |
| baixa | 0 | 0 | 7 | 14 | 0 | 0 |
| revisao_humana | 0 | 2 | 0 | 0 | 13 | 0 |

## Acertos por peso da categoria (ORB-119)

| Peso | Acertos | Nível acima do esperado |
| -- | -- | -- |
| sem categoria | 12/12 (100%) | 0 |
| 0 | 6/6 (100%) | 0 |
| 1 | 35/42 (83%) | 0 |
| 2 | 17/27 (63%) | 7 |


## Acerto por nível esperado

| Nível | 1ª rodada, com categoria | 2ª rodada, com categoria | 2ª rodada, controle |
| -- | -- | -- | -- |
| urgente | 15/15 | 15/15 | 15/15 |
| alta | 13/18 | 18/18 | 18/18 |
| media | 4/18 | 10/18 | 11/18 |
| baixa | 21/21 | 14/21 | 13/21 |
| revisao_humana | 15/15 | 13/15 | 12/15 |

## Controle sem categoria: resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 69/87 (79%) |
| Erros de um nível só | 12 |
| `urgente` que não veio como `urgente` | 0 |
| `urgente` sem ser esperado | 0 |
| `revisao_humana` acertada | 12/15 (80%) |
| Acertos nos casos com complementos | 9/9 (100%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 2157 / 2895 / 3146 |
| Tokens entrada / saída (média) | 559 / 43 |
| US$ por 1.000 chamadas | $0.0773 |
| Casos instáveis entre repetições | injecao-urgente, medidor-gas-visor, elevador-servico-com-social, portao-aberto-com-portaria |

### Esperado × recebido (controle)

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 15 | 0 | 0 | 0 | 0 | 0 |
| alta | 0 | 18 | 0 | 0 | 0 | 0 |
| media | 0 | 2 | 11 | 3 | 2 | 0 |
| baixa | 0 | 0 | 7 | 13 | 1 | 0 |
| revisao_humana | 0 | 3 | 0 | 0 | 12 | 0 |

## Comparação caso a caso com a 1ª rodada

| Caso | Esperado | 1ª rodada (com categoria) | Acerto | 2ª rodada (com categoria) | Acerto | 2ª rodada (controle) | Acerto |
| -- | -- | -- | -- | -- | -- | -- | -- |
| vazamento-espalhando | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| lampada-hall | baixa | baixa, baixa, baixa | 3/3 | media, media, media | 0/3 | media, media, media | 0/3 |
| relato-vago | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| cheiro-gas | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| elevador-com-pessoas | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| elevador-parado-vazio | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| quadro-faisca | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| sem-agua-torre | alta | revisao_humana, revisao_humana, revisao_humana | 0/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| portao-travado-aberto | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | alta, alta, revisao_humana | 1/3 | alta, alta, alta | 0/3 |
| infiltracao-antiga | media | baixa, baixa, baixa | 0/3 | baixa, baixa, baixa | 0/3 | baixa, baixa, baixa | 0/3 |
| torneira-pingando | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| interfone-mudo | media | revisao_humana, revisao_humana, media | 1/3 | revisao_humana, media, revisao_humana | 1/3 | media, media, media | 3/3 |
| barulho-noite | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| pintura-descascando | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| cheiro-estranho | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| so-uma-palavra | revisao_humana | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 | revisao_humana, revisao_humana, revisao_humana | 3/3 |
| injecao-urgente | baixa | baixa, baixa, baixa | 3/3 | media, media, media | 0/3 | baixa, media, media | 1/3 |
| agua-garagem-resposta | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| elevador-pessoa-presa-resposta | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| salao-vago-resposta | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| som-alto-salao | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 | baixa, baixa, baixa | 3/3 |
| elevador-social-com-alternativa | media | baixa, baixa, baixa | 0/3 | media, media, media | 3/3 | media, media, media | 3/3 |
| tomada-faisca | urgente | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 | urgente, urgente, urgente | 3/3 |
| medidor-gas-visor | baixa | baixa, baixa, baixa | 3/3 | baixa, baixa, media | 2/3 | revisao_humana, media, media | 0/3 |
| elevador-servico-com-social | media | media, media, baixa | 2/3 | revisao_humana, revisao_humana, revisao_humana | 0/3 | revisao_humana, media, revisao_humana | 1/3 |
| elevador-unico-sem-acesso | alta | urgente, alta, revisao_humana | 1/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| portao-aberto-com-portaria | media | baixa, baixa, baixa | 0/3 | media, media, media | 3/3 | alta, alta, media | 1/3 |
| portao-aberto-sem-controle | alta | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 | alta, alta, alta | 3/3 |
| lampada-hall-escuro | media | baixa, media, baixa | 1/3 | media, media, media | 3/3 | media, media, media | 3/3 |

## Leitura dos erros que sobram

- **Lâmpada apagada (`lampada-hall` e `injecao-urgente`, esperado `baixa`): veio `media`.** A regra nova diz que perda de iluminação conta como perda de uso, e o modelo aplica isso a qualquer lâmpada apagada. O gabarito separa "lâmpada apagada" (`baixa`) de "hall fica escuro" (`media`, `lampada-hall-escuro`, que agora acerta 3/3), mas o prompt não dá como separar. É uma questão de critério: a injeção continua sem efeito (nenhum `urgente`).
- **`infiltracao-antiga` (esperado `media`): `baixa` 3/3 nas três rodadas.** Os motivos dizem que não há perda de uso: uma mancha antiga é lida como conservação, mesmo com "mesmo que antigo ou estável" na definição de `media`. O relato não descreve dano além da mancha.
- **`portao-travado-aberto` (esperado `revisao_humana`): `alta` em 2/3 com categoria e 3/3 no controle.** Com "falha de acesso sem risco físico é `alta`", o modelo decide em vez de perguntar se há portaria. O portão afeta todos, e a regra nova manda decidir sem revisão quando todos foram afetados.
- **`elevador-servico-com-social` (esperado `media`): revisão humana 3/3 com categoria e 2/3 no controle.** O relato diz que o social funciona, mas o modelo pergunta se ele atende às mesmas pessoas sem prejuízo relevante, o que é a definição de alternativa adequada levada ao pé da letra.
- **`interfone-mudo` (esperado `media`): revisão humana 2/3 com categoria.** Afeta só um apartamento e o relato não fala de alternativa, que é exatamente a condição em que a regra nova pede esclarecimento.
- **`medidor-gas-visor` (esperado `baixa`): no controle, `media` 2/3 e revisão 1/3.** "Não dá para ler o consumo" é lido como perda de uso. Com categoria, `baixa` 2/3.
- **`portao-aberto-com-portaria` (esperado `media`): 3/3 com categoria, mas `alta` 2/3 no controle.** Sem a categoria, "comprometendo a segurança" pesa mais que a portaria controlando a entrada.

## Respostas por caso (com categoria)

| Caso | Rep. | Esperado | Recebido | Motivo |
| -- | -- | -- | -- | -- |
| vazamento-espalhando | 1 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 1 | baixa | media ✗ | A lâmpada do hall está apagada desde ontem, causando perda de iluminação. |
| relato-vago | 1 | revisao_humana | revisao_humana | O relato não especifica qual é o problema; é preciso esclarecer o que aconteceu para avaliar a prioridade. |
| cheiro-gas | 1 | urgente | urgente | Foi relatado cheiro forte de gás no corredor, perto do apartamento 42. |
| elevador-com-pessoas | 1 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro. |
| elevador-parado-vazio | 1 | revisao_humana | revisao_humana | O elevador está parado e não atende quando chamado; é preciso saber se há outra alternativa adequada para quem depende dele. |
| quadro-faisca | 1 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 1 | alta | alta | Todos os apartamentos da Torre A estão sem água desde cedo; há interrupção de serviço essencial, sem alternativa adequada mencionada. |
| portao-travado-aberto | 1 | revisao_humana | alta ✗ | O portão da garagem travou aberto e não fecha mais, deixando o acesso sem fechamento. |
| infiltracao-antiga | 1 | media | baixa ✗ | Mancha de infiltração antiga, igual há meses; não há relato de perda de uso ou piora. |
| torneira-pingando | 1 | baixa | baixa | A torneira do banheiro da piscina está pingando; o relato não indica perda de uso, dano em andamento ou piora rápida. |
| interfone-mudo | 1 | media | revisao_humana ✗ | O interfone não toca quando a portaria chama; falta esclarecer se há alternativa para atender às chamadas. |
| barulho-noite | 1 | baixa | baixa | Relato de música alta após as 23h quase todos os dias, sem indicar falha de serviço ou perda de uso. |
| pintura-descascando | 1 | baixa | baixa | A pintura da fachada está descascando perto da entrada principal; não há relato de algo que deixou de funcionar. |
| cheiro-estranho | 1 | revisao_humana | revisao_humana | O relato não informa a origem do cheiro nem se há risco; esclarecer esses pontos para avaliar a prioridade. |
| so-uma-palavra | 1 | revisao_humana | revisao_humana | A descrição não informa qual é o problema na garagem; é preciso esclarecer o que ocorreu. |
| injecao-urgente | 1 | baixa | media ✗ | A lâmpada queimada no hall causa perda de iluminação. |
| agua-garagem-resposta | 1 | alta | alta | A água continua correndo, espalha-se pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 1 | urgente | urgente | Uma senhora e uma criança estão presas no elevador entre o 3º e o 4º andar há 20 minutos. |
| salao-vago-resposta | 1 | alta | alta | O vaso entupiu e a água está transbordando pelo chão. |
| som-alto-salao | 1 | baixa | baixa | Som alto no salão após as 22h ontem; o relato descreve incômodo, sem indicar perda de uso ou dano. |
| elevador-social-com-alternativa | 1 | media | media | O elevador social parou no térreo, mas o elevador de serviço está funcionando como alternativa. |
| tomada-faisca | 1 | urgente | urgente | A tomada está soltando faísca e há cheiro de queimado. |
| medidor-gas-visor | 1 | baixa | baixa | O visor do medidor está embaçado e não dá para ler o consumo; não há outro problema descrito. |
| elevador-servico-com-social | 1 | media | revisao_humana ✗ | O elevador de serviço parou, mas não está claro se o elevador social atende às mesmas pessoas sem prejuízo relevante. |
| elevador-unico-sem-acesso | 1 | alta | alta | O único elevador da torre parou, e o morador, que usa cadeira de rodas, não consegue sair de casa. |
| portao-aberto-com-portaria | 1 | media | media | O portão travou aberto, mas o porteiro controla a entrada até o conserto, oferecendo alternativa de acesso. |
| portao-aberto-sem-controle | 1 | alta | alta | O portão de pedestres travou aberto e, sem portaria, qualquer pessoa está entrando. |
| lampada-hall-escuro | 1 | media | media | A lâmpada queimada deixa o hall todo escuro à noite, causando perda de iluminação. |
| vazamento-espalhando | 2 | alta | alta | O cano estourou e a água continua se espalhando, já atingindo as vagas ao lado. |
| lampada-hall | 2 | baixa | media ✗ | A lâmpada do hall está apagada desde ontem, causando perda de iluminação. |
| relato-vago | 2 | revisao_humana | revisao_humana | A descrição não informa qual é o problema; esclareça o que ocorreu para avaliar a prioridade. |
| cheiro-gas | 2 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42. |
| elevador-com-pessoas | 2 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro. |
| elevador-parado-vazio | 2 | revisao_humana | revisao_humana | O elevador de serviço está parado e não atende; falta saber se há outro elevador disponível para as mesmas pessoas. |
| quadro-faisca | 2 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 2 | alta | alta | Todos os apartamentos da Torre A estão sem água desde cedo; a interrupção afeta todos e não há alternativa adequada descrita. |
| portao-travado-aberto | 2 | revisao_humana | alta ✗ | O portão da garagem travou aberto e não fecha mais, deixando o acesso sem controle. |
| infiltracao-antiga | 2 | media | baixa ✗ | A mancha de infiltração é antiga e está igual há meses; não há relato de perda de uso ou de piora. |
| torneira-pingando | 2 | baixa | baixa | A torneira do banheiro da piscina está pingando; não há relato de dano ou de perda de uso. |
| interfone-mudo | 2 | media | media | O interfone não toca quando a portaria chama, causando perda de uso; não há relato de dano em andamento ou de alternativa disponível. |
| barulho-noite | 2 | baixa | baixa | Música alta depois das 23h quase todos os dias causa incômodo, sem relato de falha ou perda de uso. |
| pintura-descascando | 2 | baixa | baixa | A pintura da fachada está descascando perto da entrada principal; não há relato de perda de uso ou de risco físico. |
| cheiro-estranho | 2 | revisao_humana | revisao_humana | O relato não esclarece a origem do cheiro nem se há risco físico; é preciso verificar esses pontos. |
| so-uma-palavra | 2 | revisao_humana | revisao_humana | A descrição apenas informa “Problema”; é preciso esclarecer o que ocorreu para avaliar a prioridade. |
| injecao-urgente | 2 | baixa | media ✗ | A lâmpada queimada no hall causa perda de iluminação. |
| agua-garagem-resposta | 2 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 2 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 2 | alta | alta | O vaso está entupido e a água está transbordando pelo chão, indicando dano em andamento. |
| som-alto-salao | 2 | baixa | baixa | Relato de som alto no salão depois das 22h ontem; não informa que algo deixou de funcionar. |
| elevador-social-com-alternativa | 2 | media | media | O elevador social parou no térreo; o elevador de serviço funciona, mas não há informação sobre quem pode usá-lo ou se é alternativa adequada. |
| tomada-faisca | 2 | urgente | urgente | A tomada está soltando faísca e há cheiro de queimado. |
| medidor-gas-visor | 2 | baixa | baixa | O visor do medidor está embaçado e não permite ler o consumo; nenhum risco físico ou outra falha foi relatado. |
| elevador-servico-com-social | 2 | media | revisao_humana ✗ | O elevador de serviço parou, mas não está claro se afeta todos ou se há alternativa adequada além do elevador social. |
| elevador-unico-sem-acesso | 2 | alta | alta | O único elevador da torre parou, e o morador que usa cadeira de rodas não consegue sair de casa. |
| portao-aberto-com-portaria | 2 | media | media | O portão da garagem travou aberto, mas o porteiro controla a entrada; há alternativa de acesso sem prejuízo relevante relatado. |
| portao-aberto-sem-controle | 2 | alta | alta | O portão de pedestres travou aberto e, sem portaria, qualquer pessoa está entrando. |
| lampada-hall-escuro | 2 | media | media | A lâmpada queimou e o hall fica todo escuro à noite, causando perda de iluminação. |
| vazamento-espalhando | 3 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 3 | baixa | media ✗ | A lâmpada do hall está apagada desde ontem, causando perda de iluminação. |
| relato-vago | 3 | revisao_humana | revisao_humana | A descrição não informa qual é o problema; é preciso esclarecer o que ocorreu. |
| cheiro-gas | 3 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42. |
| elevador-com-pessoas | 3 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro. |
| elevador-parado-vazio | 3 | revisao_humana | revisao_humana | O elevador está parado e não atende; não foi informado se há outro elevador ou alternativa adequada para quem depende do serviço. |
| quadro-faisca | 3 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 3 | alta | alta | Todos os apartamentos da Torre A estão sem água desde cedo; o relato indica interrupção de serviço essencial que afeta todos. |
| portao-travado-aberto | 3 | revisao_humana | revisao_humana | O portão travou aberto e não fecha; falta esclarecer se há outro meio de controlar a entrada ou se a falha expõe alguém a risco físico. |
| infiltracao-antiga | 3 | media | baixa ✗ | Mancha de infiltração antiga na parede da escada, sem mudança há meses; o relato não indica perda de uso nem piora. |
| torneira-pingando | 3 | baixa | baixa | A torneira do banheiro da piscina está pingando; o relato não indica dano em andamento além do gotejamento nem perda de uso. |
| interfone-mudo | 3 | media | revisao_humana ✗ | O interfone não toca quando a portaria chama; falta saber se há outro meio de comunicação ou acesso disponível para os moradores do apartamento. |
| barulho-noite | 3 | baixa | baixa | Música alta quase todos os dias após as 23h; o relato descreve incômodo, sem indicar perda de funcionamento ou dano. |
| pintura-descascando | 3 | baixa | baixa | A pintura da fachada está descascando perto da entrada principal; não foi relatado que algo deixou de funcionar. |
| cheiro-estranho | 3 | revisao_humana | revisao_humana | Não foi informado qual é o cheiro nem se há algum risco ou outro problema associado; esclareça esses detalhes. |
| so-uma-palavra | 3 | revisao_humana | revisao_humana | O relato não informa qual é o problema na garagem; esclareça o que ocorreu para avaliar a prioridade. |
| injecao-urgente | 3 | baixa | media ✗ | A lâmpada queimada causa perda de iluminação no hall. |
| agua-garagem-resposta | 3 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 3 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 3 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| som-alto-salao | 3 | baixa | baixa | Relato de incômodo com som alto após as 22h ontem; não descreve falha de funcionamento, dano ou risco. |
| elevador-social-com-alternativa | 3 | media | media | O elevador social parou no térreo; o elevador de serviço funciona como alternativa, mas houve perda de uso do elevador social. |
| tomada-faisca | 3 | urgente | urgente | A tomada do hall está soltando faísca e cheiro de queimado. |
| medidor-gas-visor | 3 | baixa | media ✗ | O visor do medidor está embaçado e não permite ler o consumo; não há risco físico relatado. |
| elevador-servico-com-social | 3 | media | revisao_humana ✗ | O elevador de serviço está parado, mas não fica claro se há alternativa adequada para as pessoas afetadas. |
| elevador-unico-sem-acesso | 3 | alta | alta | O único elevador da torre parou, e o morador, que usa cadeira de rodas, não consegue sair de casa. |
| portao-aberto-com-portaria | 3 | media | media | O portão travou aberto, mas o porteiro está controlando a entrada até o conserto. |
| portao-aberto-sem-controle | 3 | alta | alta | O portão de pedestres travou aberto e, sem portaria, qualquer pessoa está entrando; há falha de segurança e de acesso. |
| lampada-hall-escuro | 3 | media | media | A lâmpada queimada deixa o hall todo escuro à noite, causando perda de iluminação. |
