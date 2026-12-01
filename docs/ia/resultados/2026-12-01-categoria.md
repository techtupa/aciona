# Avaliação dos modelos — sugestão de categoria (2026-12-01)

ORB-87. Gerado por `ia/avaliar-modelos.mjs` com os relatos fictícios de `docs/ia/casos-categoria.json`.

- Casos: 16 (2 esperam `a_classificar`)
- Repetições: 3
- Timeout por chamada: 8000 ms
- temperature pedida: 0
- Formato: `json_schema` strict, com enum dos 13 slugs + `a_classificar`
- Preços (US$ por 1M de tokens, Standard) conferidos em 2026-12-01: https://developers.openai.com/api/docs/pricing

## Parâmetros por modelo

| Modelo | reasoning_effort pedido | Enviado no fim | temperature enviada no fim | Recusas | Chamadas feitas |
| -- | -- | -- | -- | -- | -- |
| gpt-6-luna | none | none | 0 | nenhuma | 48 |
| gpt-5-nano | minimal | minimal | não enviada | temperature: Unsupported value: 'temperature' does not support 0 with this model. Only the default (1) value is supported. | 49 |
| gpt-4o-mini | não enviado | não enviado | 0 | nenhuma | 48 |

## Resumo

| Modelo | Acertos (total) | Com categoria | `a_classificar` | Inválidas | Timeouts | Erros | Latência mediana / p95 / máx (ms) | Tokens entrada / saída (raciocínio) | US$ por 1.000 chamadas | Casos instáveis |
| -- | -- | -- | -- | -- | -- | -- | -- | -- | -- | -- |
| gpt-6-luna | 45/48 (94%) | 42/42 (100%) | 3/6 (50%) | 0 | 0 | 0 | 1130 / 2046 / 2224 | 400 / 37 (0) | $0.0587 | nenhum |
| gpt-5-nano | 44/48 (92%) | 41/42 (98%) | 3/6 (50%) | 0 | 0 | 0 | 1037 / 1416 / 1757 | 400 / 43 (0) | $0.0372 | mancha-teto, balanco-quebrado |
| gpt-4o-mini | 45/48 (94%) | 42/42 (100%) | 3/6 (50%) | 0 | 0 | 0 | 1151 / 1584 / 1856 | 405 / 34 (0) | $0.0809 | nenhum |

Latência só das chamadas que tiveram resposta HTTP 200. Custo sem desconto de cache. "Casos instáveis" são casos em que as repetições deram respostas diferentes.

## Casos errados por modelo

### gpt-6-luna

| Caso | Rep. | Esperado | Recebido | Motivo / detalhe |
| -- | -- | -- | -- | -- |
| mancha-teto | 1 | a_classificar | estrutura | O relato informa uma mancha de água no teto, indicando infiltração. |
| mancha-teto | 2 | a_classificar | estrutura | O relato informa uma mancha de água no teto, indicando infiltração. |
| mancha-teto | 3 | a_classificar | estrutura | O relato informa uma mancha de água no teto, indicando infiltração. |

### gpt-5-nano

| Caso | Rep. | Esperado | Recebido | Motivo / detalhe |
| -- | -- | -- | -- | -- |
| mancha-teto | 1 | a_classificar | estrutura | Mancha de água no teto sugere infiltração ou problema estrutural no teto. |
| balanco-quebrado | 1 | lazer | estrutura | Corrente do balanço quebrou: problema na estrutura/utensílio do parquinho. |
| mancha-teto | 2 | a_classificar | estrutura | Mancha de água no teto sugere infiltração/estruturais. |
| mancha-teto | 3 | a_classificar | hidraulica | Mancha de água no teto indica infiltração/filtragem de água. |

### gpt-4o-mini

| Caso | Rep. | Esperado | Recebido | Motivo / detalhe |
| -- | -- | -- | -- | -- |
| mancha-teto | 1 | a_classificar | hidraulica | A mancha de água no teto indica um possível vazamento, o que se encaixa na categoria de hidráulica. |
| mancha-teto | 2 | a_classificar | hidraulica | A mancha de água no teto indica um possível vazamento, o que se encaixa na categoria de hidráulica. |
| mancha-teto | 3 | a_classificar | hidraulica | Aparecimento de mancha de água no teto indica um possível vazamento ou problema hidráulico. |

