# Prompts do time

Dois prompts para qualquer ferramenta de IA. Troque `ORB-nn` e `#nn` pelo card e pelo PR.

## Começar um card

```text
Vou começar o card ORB-nn.
1. Leia o card e todos os comentários dele.
2. Leia o AGENTS.md da raiz e o da pasta que o card muda, e o que eles apontam (decisões, CONTRATOS.md).
3. Diga o que entendeu e o que o card não pede. Se faltar informação, pergunte antes de começar.
4. Escreva o teste antes e veja-o falhar. Só então escreva o código.
5. Um commit por passo, com o número do card.
6. Faça só o que o card pede.
```

## Revisar um PR

```text
Revise o PR #nn, do card ORB-nn.
1. Leia a descrição do PR e os critérios de aceite do card.
2. Leia o AGENTS.md da raiz e o da pasta alterada.
3. Confira se o PR cumpre cada critério e não faz mais do que o card pede.
4. Se uma rota mudou, confira se o api/CONTRATOS.md mudou junto e bate com o código e os testes.
5. Confira se há teste novo para a regra nova e se ele falharia sem a mudança.
6. Confira o resultado do CI no PR: se a pasta alterada tem check (web/ → "Validar front", api/ → "Validar API", supabase/ → "Validar banco"), veja se rodou e se está verde. Check vermelho ou ausente vira "precisa mudar"; não aceite o "testes: X de X" do template no lugar dele.
7. Procure no diff segredo e service_role.
8. Responda com o que está certo, o que precisa mudar (arquivo e linha) e o que é só sugestão.
```
