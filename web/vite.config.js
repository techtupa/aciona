import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

const fonte = caminho => fileURLToPath(new URL('./src/' + caminho, import.meta.url))

// O build normal mantém o login e o transporte originais. Apenas a demo usa HashRouter,
// dados locais e uma página autocontida, sem acesso a serviços externos.
export default defineConfig(({ mode }) => {
  if (mode !== 'demo') return { plugins: [react()] }
  return {
    base: './',
    publicDir: false,
    resolve: {
      alias: [
        { find: /^\.\.\/lib\/supabase(?:\.js)?$/, replacement: fonte('demo/sessao.js') },
        { find: /^\.\/transporte\.js$/, replacement: fonte('demo/transporte.js') },
        { find: /^\.\/pages\/Login$/, replacement: fonte('pages/LoginDemo.jsx') },
        { find: /^\.\/components\/ControleIdioma$/, replacement: fonte('components/BarraDemo.jsx') },
      ],
    },
    build: {
      outDir: 'dist-demo',
      assetsInlineLimit: () => true,
      cssCodeSplit: false,
      rolldownOptions: { output: { codeSplitting: false } },
    },
    plugins: [react(), {
      name: 'aciona-demo-offline',
      enforce: 'post',
      generateBundle(_, bundle) {
        const html = bundle['index.html']
        const arquivos = Object.values(bundle)
        const js = arquivos.find(a => a.type === 'chunk')
        const css = arquivos.find(a => a.fileName.endsWith('.css'))
        if (arquivos.length !== 3 || !html || !js || !css || js.imports.length || js.dynamicImports.length ||
          /supabase\.co|auth\/v1|Bearer |@teste\.local|VITE_API_URL/.test(js.code)) {
          this.error('O build da demo deve ser isolado, sem cliente de rede ou dependências externas.')
        }
        html.source = html.source
          .replace('lang="pt-BR"', 'lang="en"')
          .replace(/<link rel="icon"[^>]+>/, '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; connect-src \'none\'; form-action \'none\'; base-uri \'none\'"><link rel="icon" href="data:,">')
          .replace(/<script [^>]+src=[^>]*><\/script>/, '')
          .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + css.source + '</style>')
          .replace('</body>', () => '<script type="module">' + js.code.replace(/<\/script/gi, '<\\/script') + '</script></body>')
        if (!html.source.includes('<style>') || html.source.includes('src="./assets/')) this.error('HTML incompleto')
        delete bundle[js.fileName]
        delete bundle[css.fileName]
      },
    }],
  }
})
