# Aciona · English and Portuguese

## Publicação pelo fluxo do site

### IA online (ORB-155)

Apenas a página publicada na origem do Aciona recebe o marcador e a permissão de rede para POST /demo/ia. O exemplo AC-0017 é simulado. Novos relatos fictícios usam a OpenAI para perguntas, categoria e prioridade. A barra identifica a última consulta e avisa quando entra a simulação. As justificativas e perguntas já produzidas mantêm o idioma original. Trocar de idioma antes de registrar um novo relato. Incidentes agrupados e notificações não fazem parte desta demonstração.

A API limita o conjunto de visitantes a 60 chamadas por dia de Brasília e 12 por minuto. Cada envio novo usa até três chamadas. A contagem sobrevive a reinícios. Os registros ficam na aba. Local, descrição e complementos necessários seguem para o provedor. Usar somente dados fictícios. O HTML offline segue sem rede.

O comando de produção `npm run build` gera o aplicativo normal e inclui uma cópia da demo isolada em `dist/`, com o nome estável definido em `ops/incluir-demo.mjs`. A cópia usa `noindex`, limita conexões à rota de IA da demonstração e não aparece no menu do site. O link é público e compartilhável. Nenhuma credencial é necessária. A versão em `dist-demo/index.html` continua disponível para distribuição offline.

## Offline reviewer walkthrough

Run `npm ci` and `npm run build:demo` in `web/` with the project's Node version. Open `dist-demo/index.html` in a browser with JavaScript and session storage enabled. The HTML is self-contained. No credentials, environment variables, external services or network connection are needed to use it. English is selected on first use. Choose Português to switch.

1. Choose **Resident** and open **AC-0017**, or choose **Report an issue**. Enter a fictional location and description, select **Submit report**, answer or skip the optional question, and select **Submit report** again. Note the reference number.
2. In the same tab, select **Switch to Property Manager** and open the same reference. Select **Confirm category**, then **Review priority**. Choose **High**, enter a reason and select **Save priority**. Check the change from Medium to High in **Priority history**.
3. Select **Take ownership**, then **Confirm ownership**. Enter the work performed and select **Resolve report**.
4. Select **Switch to Resident** and open the report. Check the resolution note. The private priority history is absent from this view. **Reset demo** restores the sample in the selected language.

This build uses the application screens with local data and simulated suggestions. It demonstrates the workflow. It cannot validate live authentication, database permissions, real AI quality, incident grouping or notifications. Any person who opens it can switch roles. Use fictional information only. The regular build keeps its original authentication and API. Never deploy the demo in place of the regular build.

## Operação e cadastros

O produto e a demonstração abrem em inglês. O produto guarda a escolha no navegador. A demonstração guarda a escolha e os registros na aba. Evite recarregar o formulário antes de enviar. Os botões de troca de perfil e reinício pertencem somente à demonstração.

As migrações de `categorias` e `areas_atendimento` definem 13 categorias e 11 áreas. O catálogo de interface em `src/i18n/en.js` cobre os nomes originais desses cadastros. Os IDs, slugs, vínculos, históricos e valores aceitos pela API permanecem iguais. Ao cadastrar ou renomear uma área ou categoria, atualize o catálogo. Um nome sem tradução permanece no idioma original.

Se as traduções passarem a ser administráveis no banco, mantenha o nome original como alternativa e associe uma tradução por chave estável e idioma. Separe as traduções de áreas e categorias para preservar as chaves estrangeiras. Para um catálogo próprio do condomínio, inclua o condomínio na chave e nas políticas de acesso. Não duplique contas ou vínculos.

As instruções para novas respostas de IA seguem o idioma do pedido. Textos livres e respostas reais já gravadas ficam no idioma de origem. Uma tradução futura desses conteúdos deve conservar o original, a versão e o idioma da tradução. A demo localiza o exemplo e as sugestões simuladas sem alterar os textos digitados pelo avaliador.
