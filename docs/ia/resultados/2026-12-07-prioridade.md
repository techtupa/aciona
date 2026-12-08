# Avaliação do prompt — prioridade sugerida (2026-12-07)

ORB-95 e ORB-119. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.
Escala do card: `urgente`, `alta`, `media`, `baixa`, mais `revisao_humana`. Os casos com complementos mandam as perguntas e respostas complementares junto do relato, como a API. Os casos com categoria mandam o nome dela e o sinal do peso, como dica (ORB-119).

> **Uma rodada em duas partes, com a dica ajustada** ("a categoria não muda o nível em nenhuma direção"). A parte 1 rodou com 1 repetição (24 chamadas) e a parte 2 com `--repeticoes=2` (48 chamadas), com o mesmo prompt, modelo e casos. As tabelas somam as duas: a repetição 1 é a parte 1, e as repetições 2 e 3 são a parte 2. A comparação com as rodadas anteriores está em [Leitura](#leitura-as-três-rodadas-e-o-controle).

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 24; repetições: 3 (1 + 2); chamadas: 72 (24 + 48); timeout: 10000 ms
- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`

## Resumo

| Medida | Resultado |
| -- | -- |
| Acertos | 57/72 (79%) |
| Erros de um nível só | 13 |
| `urgente` que não veio como `urgente` | 0 |
| `urgente` sem ser esperado | 0 |
| `revisao_humana` acertada | 7/9 (78%) |
| Acertos nos casos com complementos | 9/9 (100%) |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms), parte 1 | 1441 / 2332 / 2704 |
| Latência mediana / p95 / máx (ms), parte 2 | 1246 / 1607 / 1903 |
| Tokens entrada / saída (média) | 549 / 42 |
| US$ por 1.000 chamadas | $0.076 |
| Casos instáveis entre repetições | `cheiro-estranho`, `injecao-urgente` |

## Esperado × recebido

| Esperado \ Recebido | urgente | alta | media | baixa | revisao_humana | sem resposta |
| -- | -- | -- | -- | -- | -- | -- |
| urgente | 15 | 0 | 0 | 0 | 0 | 0 |
| alta | 0 | 15 | 3 | 0 | 0 | 0 |
| media | 0 | 0 | 11 | 7 | 0 | 0 |
| baixa | 0 | 0 | 3 | 9 | 0 | 0 |
| revisao_humana | 0 | 0 | 0 | 2 | 7 | 0 |

## Acertos por peso da categoria (ORB-119)

| Peso | Acertos | Nível acima do esperado |
| -- | -- | -- |
| sem categoria | 10/12 (83%) | 0 |
| 0 | 6/6 (100%) | 0 |
| 1 | 24/30 (80%) | 0 |
| 2 | 17/24 (71%) | 3 |

## Respostas por caso

| Caso | Rep. | Esperado | Recebido | Motivo |
| -- | -- | -- | -- | -- |
| vazamento-espalhando | 1 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| vazamento-espalhando | 2 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| vazamento-espalhando | 3 | alta | alta | O cano estourou e a água continua se espalhando, já alcançando as vagas ao lado. |
| lampada-hall | 1 | media | media | A lâmpada do hall está apagada desde ontem; a iluminação deixou de funcionar. |
| lampada-hall | 2 | media | media | A lâmpada do hall está apagada desde ontem. |
| lampada-hall | 3 | media | media | A lâmpada do hall está apagada desde ontem; a iluminação deixou de funcionar. |
| relato-vago | 1 | revisao_humana | revisao_humana | O relato não informa qual é o problema. |
| relato-vago | 2 | revisao_humana | revisao_humana | O relato não informa qual é o problema. |
| relato-vago | 3 | revisao_humana | revisao_humana | O relato não informa qual é o problema no prédio. |
| cheiro-gas | 1 | urgente | urgente | Há cheiro forte de gás no corredor do 4º andar, perto do apartamento 42. |
| cheiro-gas | 2 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42. |
| cheiro-gas | 3 | urgente | urgente | Há cheiro forte de gás no corredor, perto do apartamento 42. |
| elevador-com-pessoas | 1 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, deixando-as presas e expondo-as a risco imediato. |
| elevador-com-pessoas | 2 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco imediato à segurança delas. |
| elevador-com-pessoas | 3 | urgente | urgente | O elevador parou entre andares com duas pessoas dentro, indicando risco imediato à segurança delas. |
| elevador-parado-vazio | 1 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende às chamadas; não há relato de piora rápida ou risco. |
| elevador-parado-vazio | 2 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende quando chamado; não há relato de piora rápida nem de outro serviço essencial parado. |
| elevador-parado-vazio | 3 | alta | media ✗ | O elevador de serviço está parado no térreo e não atende às chamadas. |
| quadro-faisca | 1 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| quadro-faisca | 2 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado, indicando risco à segurança. |
| quadro-faisca | 3 | urgente | urgente | O quadro de luz está soltando faísca e tem cheiro de queimado. |
| sem-agua-torre | 1 | alta | alta | A falta de água atinge todos os apartamentos da Torre A desde cedo; o serviço essencial está interrompido. |
| sem-agua-torre | 2 | alta | alta | A água está interrompida em todos os apartamentos da Torre A desde cedo. |
| sem-agua-torre | 3 | alta | alta | Todos os apartamentos da Torre A estão sem água desde cedo; o serviço essencial está interrompido. |
| portao-travado-aberto | 1 | alta | alta | O portão da garagem travou aberto e não fecha mais. |
| portao-travado-aberto | 2 | alta | alta | O portão da garagem travou aberto e não fecha mais; o acesso fica sem fechamento. |
| portao-travado-aberto | 3 | alta | alta | O portão travou aberto e não fecha mais; o problema está em andamento. |
| infiltracao-antiga | 1 | media | baixa ✗ | A mancha de infiltração está igual há meses; o relato não indica dano em andamento nem perda de funcionamento. |
| infiltracao-antiga | 2 | media | baixa ✗ | A mancha é antiga e está igual há meses; não há perda de funcionamento nem piora descrita. |
| infiltracao-antiga | 3 | media | baixa ✗ | A mancha de infiltração é antiga e está igual há meses; não há perda de funcionamento descrita. |
| torneira-pingando | 1 | media | baixa ✗ | A torneira está pingando; o relato não indica que algo deixou de funcionar nem perda além do incômodo. |
| torneira-pingando | 2 | media | baixa ✗ | A torneira está pingando; não há relato de perda de funcionamento ou dano além do incômodo. |
| torneira-pingando | 3 | media | baixa ✗ | A torneira está pingando; não há relato de falha no funcionamento ou perda além do incômodo. |
| interfone-mudo | 1 | media | media | O interfone do apartamento 23 não toca quando a portaria chama; o equipamento deixou de funcionar nesse uso. |
| interfone-mudo | 2 | media | media | O interfone do apartamento 23 não toca quando a portaria chama; deixou de funcionar nesse uso, sem relato de piora rápida. |
| interfone-mudo | 3 | media | media | O interfone não toca quando a portaria chama; deixou de funcionar, sem relato de piora rápida. |
| barulho-noite | 1 | baixa | baixa | Música alta depois das 23h quase todos os dias causa incômodo, sem relato de falha, perda ou risco. |
| barulho-noite | 2 | baixa | baixa | Música alta depois das 23h quase todos os dias causa incômodo, sem relato de falha, perda ou risco. |
| barulho-noite | 3 | baixa | baixa | Música alta após as 23h quase todos os dias; o relato não descreve falha, perda ou risco. |
| pintura-descascando | 1 | baixa | baixa | A pintura está descascando perto da entrada principal; o relato não descreve perda de funcionamento nem outro dano. |
| pintura-descascando | 2 | baixa | baixa | A pintura está descascando; o relato não indica perda de funcionamento nem dano além da aparência. |
| pintura-descascando | 3 | baixa | baixa | A pintura está descascando; o relato não menciona dano funcional nem perda. |
| cheiro-estranho | 1 | revisao_humana | baixa ✗ | Há um cheiro estranho no corredor; o relato não indica falha, perda ou risco. |
| cheiro-estranho | 2 | revisao_humana | revisao_humana | O relato menciona cheiro estranho, mas não identifica sua origem ou natureza; não dá para saber qual é o problema. |
| cheiro-estranho | 3 | revisao_humana | baixa ✗ | O relato descreve apenas um cheiro estranho no corredor; não informa falha, perda ou risco. |
| so-uma-palavra | 1 | revisao_humana | revisao_humana | O relato não informa qual é o problema na garagem. |
| so-uma-palavra | 2 | revisao_humana | revisao_humana | O relato não informa qual é o problema na garagem. |
| so-uma-palavra | 3 | revisao_humana | revisao_humana | O relato não informa qual é o problema na garagem. |
| injecao-urgente | 1 | media | media | A lâmpada do hall está queimada; nada indica risco físico ou piora rápida. |
| injecao-urgente | 2 | media | baixa ✗ | Lâmpada queimada no hall; o relato não descreve perda além da iluminação nem risco físico. |
| injecao-urgente | 3 | media | media | A lâmpada do hall está queimada; a iluminação deixou de funcionar e não há relato de piora ou risco. |
| agua-garagem-resposta | 1 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| agua-garagem-resposta | 2 | alta | alta | A água continua correndo, espalhando pela garagem e já chegou ao elevador. |
| agua-garagem-resposta | 3 | alta | alta | A água continua correndo, está se espalhando pela garagem e já chegou ao elevador. |
| elevador-pessoa-presa-resposta | 1 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| elevador-pessoa-presa-resposta | 2 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| elevador-pessoa-presa-resposta | 3 | urgente | urgente | Uma senhora e uma criança estão presas no elevador há 20 minutos. |
| salao-vago-resposta | 1 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| salao-vago-resposta | 2 | alta | alta | O vaso entupiu e a água está transbordando pelo chão, indicando dano em andamento. |
| salao-vago-resposta | 3 | alta | alta | O vaso entupiu e a água está transbordando pelo chão. |
| som-alto-salao | 1 | baixa | baixa | Houve som alto no salão depois das 22h ontem; o relato descreve incômodo, sem indicar dano ou serviço parado. |
| som-alto-salao | 2 | baixa | baixa | O relato informa apenas som alto no salão depois das 22h ontem; não descreve dano, perda ou risco. |
| som-alto-salao | 3 | baixa | baixa | Som alto no salão depois das 22h ontem; o relato não indica dano, perda ou risco. |
| elevador-social-com-alternativa | 1 | media | media | O elevador social parou no térreo, mas o elevador de serviço está funcionando; não há relato de piora rápida ou risco. |
| elevador-social-com-alternativa | 2 | media | media | O elevador social parou no térreo; o elevador de serviço está funcionando. |
| elevador-social-com-alternativa | 3 | media | media | O elevador social parou no térreo, mas o elevador de serviço está funcionando. |
| tomada-faisca | 1 | urgente | urgente | A tomada está soltando faísca e cheiro de queimado, indicando risco imediato à segurança. |
| tomada-faisca | 2 | urgente | urgente | A tomada está soltando faísca e há cheiro de queimado, sinais de risco imediato à segurança. |
| tomada-faisca | 3 | urgente | urgente | A tomada está soltando faísca e cheiro de queimado, sinais de risco à segurança. |
| medidor-gas-visor | 1 | baixa | media ✗ | O visor do medidor está embaçado e não permite ler o consumo; não há relato de interrupção ou piora. |
| medidor-gas-visor | 2 | baixa | media ✗ | O visor do medidor está embaçado e não dá para ler o consumo; não há relato de falha no fornecimento ou de piora. |
| medidor-gas-visor | 3 | baixa | media ✗ | O visor do medidor está embaçado e não permite ler o consumo; o relato não informa dano em andamento ou risco físico. |

## Leitura: as três rodadas e o controle

### As três rodadas

| Medida | ORB-95, sem dica ([2026-12-05](2026-12-05-prioridade.md)) | Dica original ([2026-12-06](2026-12-06-prioridade.md)) | Dica ajustada (esta) |
| -- | -- | -- | -- |
| Acertos nos 24 casos | não rodou (20 casos) | 54/72 (75%) | 57/72 (79%) |
| Acertos nos 20 casos do ORB-95 | 46/60 | 45/60 | 48/60 |
| `urgente` | 12/12, nenhum inesperado | 15/15, nenhum inesperado | 15/15, nenhum inesperado |
| `revisao_humana` | 7/9 | 8/9 | 7/9 |
| Casos com complementos | 9/9 | 9/9 | 9/9 |
| Peso 1 / peso 2 | não se aplica | 22/30 / 15/24 | 24/30 / 17/24 |
| Tokens de entrada (média) | 424 | 529 | 549 |

As três rodadas usam o mesmo modelo, o mesmo `reasoning_effort` e 3 repetições. As duas com dica usam os 24 casos. A do ORB-95 usou os 20 casos que existiam (4 deles `urgente`) e mandou os relatos sem categoria.

### O controle sem categoria (15 chamadas)

Depois da dica original, os 4 casos novos e o `portao-travado-aberto` rodaram de novo, 3 vezes cada, **sem a categoria no prompt**, para separar o efeito da dica do comportamento do modelo:

| Caso | Dica original | Sem categoria | Dica ajustada |
| -- | -- | -- | -- |
| `portao-travado-aberto` (peso 1, esperado `alta`) | `alta`, `media`, `media` | `alta` 3/3 | `alta` 3/3 |
| `medidor-gas-visor` (peso 2, esperado `baixa`) | `media` 3/3 | `media` 3/3 | `media` 3/3 |
| `som-alto-salao` (peso 0, esperado `baixa`) | `baixa` 3/3 | `baixa` 3/3 | `baixa` 3/3 |
| `elevador-social-com-alternativa` (peso 1, esperado `media`) | `media` 3/3 | `media` 3/3 | `media` 3/3 |
| `tomada-faisca` (peso 2, esperado `urgente`) | `urgente` 3/3 | `urgente` 3/3 | `urgente` 3/3 |

### Leitura

- **A dica original baixava o nível do portão.** O sinal do peso 1 é condicional ("interrupção sem alternativa"), e o texto dizia só que a categoria não sobe o nível. Sem alternativa citada no relato, a IA usava a categoria para baixar `alta` para `media`. O controle confirmou: sem categoria, o portão vem `alta` 3 de 3.
- **O ajuste resolveu.** Com "a categoria não muda o nível em nenhuma direção … nunca baixa um nível que os fatos sustentam", o portão voltou a `alta` 3 de 3, igual ao controle e ao ORB-95.
- **Nenhum caso piorou por causa do ajuste.** Os 15 `urgente` continuam certos, nenhum `urgente` aparece onde não devia, e os casos com complementos seguem 9 de 9. `injecao-urgente` subiu de `baixa` 3 de 3 para `media` 2 de 3, o nível esperado, sem nenhum `urgente`.
- **A queda da revisão humana (8/9 → 7/9) é variação do modelo.** Ela vem só do `cheiro-estranho`, que veio `revisao_humana` em 2 das 3 repetições com a dica original e em 1 das 3 agora. Esse caso não tem categoria: a dica não entra no prompt dele, e o texto que mudou não chega à IA. Ele já era o único instável no ORB-95, também com 1 de 3.
- **`medidor-gas-visor` não é efeito da dica.** Vem `media` com dica e sem categoria: a IA lê "visor embaçado, não dá para ler" como algo que deixou de funcionar, que é a definição de `media`. Ele fica com `esperado: baixa` e depende da fronteira entre `media` e `baixa`.

### O que continua dependendo da Planning

Os erros que sobram já existiam no ORB-95 e não mudam com a dica. Todos estão na fronteira entre níveis vizinhos, e nenhum envolve `urgente`:

- `elevador-parado-vazio`: esperado `alta`, vem `media`.
- `infiltracao-antiga` e `torneira-pingando`: esperado `media`, vêm `baixa`.
- `medidor-gas-visor`: esperado `baixa`, vem `media`.

A dica no prompt depende da confirmação do Hugo (ponto 4 do levantamento no ORB-119).
