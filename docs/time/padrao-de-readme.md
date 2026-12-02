# Padrão de README

É a estrutura que os READMEs de `api/` e de `supabase/` já seguem.

1. **Título e uma frase** do que a pasta guarda.
2. **O que tem aqui** (ou "Estrutura"): as pastas e os arquivos principais, um por linha.
3. **Como rodar e testar**: os comandos num bloco `sh`, na ordem em que se digitam, e o que cada um faz.
4. **Uma seção por assunto**, com o card no título, por exemplo `## Classificação das ocorrências (ORB-87)`. Dentro dela, as decisões, os riscos aceitos e o que os testes cobrem.

Regras de escrita:

- Em português, com frases curtas.
- Link relativo para o arquivo real, em vez de copiar o conteúdo dele. Contrato de rota fica em [api/CONTRATOS.md](../../api/CONTRATOS.md) e decisão em [docs/decisoes](../decisoes/).
- Regra para quem muda o código fica no `AGENTS.md` da pasta, não no README.
