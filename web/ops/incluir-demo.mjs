import { readFile, writeFile } from 'node:fs/promises'

// O espelho FTPS remove arquivos ausentes. Manter a mesma URL em cada publicação.
// O endereço não é segredo. A página precisa ser segura para qualquer visitante.
const destino = 'dist/demo-578c3fa0ad604040a4acfa2e31272cce.html'
const html = await readFile('dist-demo/index.html', 'utf8')
const fim = html.indexOf('</head>')
const cabecalho = html.slice(0, fim)
if (fim < 0 || !cabecalho.includes('<html lang="en">') ||
    !cabecalho.includes('http-equiv="Content-Security-Policy"') ||
    !cabecalho.includes("connect-src 'none'")) {
  throw new Error('Demonstração sem isolamento ou idioma inicial incorreto.')
}
const robots = '<meta name="robots" content="noindex, nofollow, noarchive">'
const online = cabecalho.replace("connect-src 'none'", 'connect-src https://api-aciona.techtupa.com.br/demo/ia')
await writeFile(destino, online + robots + '<meta name="aciona-live" content="1">' + html.slice(fim))
