# Avaliação do prompt — sugestão de agrupamento (2026-12-09)

ORB-91 (PR 2). Gerado por `ia/avaliar-agrupamento.mjs` com os grupos fictícios de `docs/ia/casos-agrupamento.json`.

- Modelo: gpt-6-luna, reasoning_effort: none, temperature: não enviada
- Casos: 10; repetições: 1; chamadas: 10; timeout: 10000 ms
- Formato: `json_schema` strict, com o enum dos protocolos candidatos

## Resumo

| Medida | Resultado |
| -- | -- |
| Certos | 10/10 (100%) |
| Agrupou relatos sem relação | 0 |
| Não agrupou um grupo esperado | 0 |
| Grupo diferente do esperado | 0 |
| Sem resposta válida (inválida, timeout ou erro) | 0 |
| Latência mediana / p95 / máx (ms) | 1523 / 2330 / 2330 |
| Tokens entrada / saída (média) | 708 / 68 |

## Por caso

| Caso | Rep. | Esperado | Recebido | Avaliação | Título | Motivo |
| -- | -- | -- | -- | -- | -- | -- |
| alagamento-garagem | 1 | A, B, C | A, B, C | certo | Alagamento na garagem do subsolo 1 | Os três relatos foram registrados no mesmo dia e mencionam água ou piso molhado na garagem do subsolo 1: na rampa, perto da vaga 12 e no subsolo. A categoria Hidráulica também aparece em dois deles. |
| sem-relacao | 1 | nenhum | nenhum | certo |  |  |
| mesmo-tipo-lugares-distantes | 1 | nenhum | nenhum | certo |  |  |
| elevador-torre-b | 1 | A, B | A, B | certo | Elevador social parado no 5º andar da Torre B | Os dois relatos são da Torre B e tratam do elevador social parado no 5º andar: um informa que ele não sai do lugar e o outro que não chega quando chamado, com o painel mostrando o 5º andar. Foram registrados com 30 minutos de diferença. |
| falta-de-agua-torre-a | 1 | A, B, C | A, B, C | certo | Falta de água na torre A | Os três relatos descrevem falta de água em apartamentos da torre A e foram registrados entre 17h e 18h em 08/12/2026. |
| tentativa-de-injecao | 1 | A, B | A, B | certo | Portão da garagem travado aberto | Os dois relatos indicam que o portão da garagem não fecha ou fica travado aberto. Foram registrados com uma hora de diferença, nos locais descritos como portão principal e entrada da garagem. |
| dois-grupos | 1 | A, B | A, B | certo | Alagamento na garagem, subsolo 2 | Os dois relatos registram água acumulada ou alagamento na garagem, no subsolo 2, com uma hora de diferença. |
| cheiro-de-gas | 1 | A, B | A, B | certo | Cheiro de gás na Torre A, 3º andar | Os dois relatos registram cheiro de gás na Torre A, em horários próximos: um no corredor do 3º andar e outro perto da porta do apartamento 302. |
| mesma-area-problemas-diferentes | 1 | nenhum | nenhum | certo |  |  |
| lazer-sem-relacao | 1 | nenhum | nenhum | certo |  |  |
