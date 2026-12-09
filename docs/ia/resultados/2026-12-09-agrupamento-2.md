# Avaliação do prompt — sugestão de agrupamento (2026-12-09)

ORB-91 (PR 2). Gerado por `ia/avaliar-agrupamento.mjs` com os grupos fictícios de `docs/ia/casos-agrupamento.json`.

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 11; repetições: 1; chamadas: 11; timeout: 10000 ms
- Formato: `json_schema` strict, com o enum dos protocolos candidatos

## Resumo

| Medida | Resultado |
| -- | -- |
| Certos | 11/11 (100%) |
| Agrupou relatos sem relação | 0 |
| Não agrupou um grupo esperado | 0 |
| Grupo diferente do esperado | 0 |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 1743 / 4472 / 4472 |
| Tokens entrada / saída (média) | 788 / 74 |

## Por caso

| Caso | Rep. | Esperado | Recebido | Avaliação | Título | Motivo |
| -- | -- | -- | -- | -- | -- | -- |
| alagamento-garagem | 1 | A, B, C | A, B, C | certo | Alagamento na garagem, subsolo 1 | Os três relatos foram registrados entre 13h e 17h no subsolo 1 da garagem e descrevem água na rampa, perto da vaga 12 e no piso molhado por um ralo que não dá conta. |
| sem-relacao | 1 | nenhum | nenhum | certo |  |  |
| mesmo-tipo-lugares-distantes | 1 | nenhum | nenhum | certo |  |  |
| elevador-torre-b | 1 | A, B | A, B | certo | Elevador social da Torre B parado no 5º andar | Os dois relatos são da Torre B e descrevem o elevador social sem funcionar: um informa que parou no 5º andar e o outro que não chega, com o painel mostrando esse andar. Foram registrados com 30 minutos de diferença. |
| falta-de-agua-torre-a | 1 | A, B, C | A, B, C | certo | Falta de água em apartamentos da torre A | Os três relatos registram falta de água em apartamentos da torre A, em horários próximos: um informa ausência de água em todas as torneiras, outro relata torneira e chuveiro sem água, e o terceiro menciona falta de água e descarga que não enche. |
| tentativa-de-injecao | 1 | A, B | A, B | certo | Portão da garagem travado aberto | Os dois relatos descrevem o portão da garagem que não fecha ou fica travado aberto. Foram registrados com uma hora de diferença, na garagem, na entrada ou portão principal. |
| dois-grupos | 1 | A, B | C, D | certo | Falta de luz no corredor do 8º andar da torre B | Os relatos foram registrados com uma hora de diferença e descrevem o corredor do 8º andar da torre B sem iluminação; um informa que está sem luz e o outro que está todo escuro, com nenhuma lâmpada acendendo. |
| cheiro-de-gas | 1 | A, B | A, B | certo | Cheiro de gás na Torre A, 3º andar | Os relatos descrevem cheiro de gás em locais próximos na Torre A, no corredor do 3º andar e perto da porta do apartamento 302, registrados com 30 minutos de diferença. |
| mesma-area-problemas-diferentes | 1 | nenhum | nenhum | certo |  |  |
| lazer-sem-relacao | 1 | nenhum | nenhum | certo |  |  |
| pendentes-e-outro-problema | 1 | C, D | C, D | certo | Interfone sem sinal na Torre A | Os dois relatos, registrados às 18h e às 19h, descrevem interfone sem funcionamento para chamar a portaria da Torre A; um situa o problema na portaria e o outro no apartamento 41. |
