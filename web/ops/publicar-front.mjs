import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const modo = process.argv[2]
const { GITHUB_REF, GITHUB_SHA, GITHUB_OUTPUT, BASE, ARVORE } = process.env
const destino = 'refs/heads/deploy/aciona'
const dist = resolve('web/dist')
const demo = 'demo-578c3fa0ad604040a4acfa2e31272cce.html'
const ler = nome => readFileSync(join(dist, nome), 'utf8')
const versao = JSON.stringify({ sha: GITHUB_SHA }) + '\n'

function git(args, env = {}) {
  return execFileSync('git', args, { encoding: 'utf8', env: { ...process.env, ...env } }).trim()
}

function conferirOrigem() {
  if (GITHUB_REF !== 'refs/heads/stage' || !/^[0-9a-f]{40}$/.test(GITHUB_SHA) ||
      git(['rev-parse', 'HEAD']) !== GITHUB_SHA ||
      git(['ls-remote', '--exit-code', 'origin', GITHUB_REF]).split(/\s/)[0] !== GITHUB_SHA) {
    throw new Error('Publicação permitida apenas na ponta da stage.')
  }
}

function conferirPacote() {
  const permitidos = ['index.html', '.htaccess', 'icons.svg', 'favicon.svg', demo, 'versao.json']
  for (const item of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (item.parentPath === dist && item.isDirectory() && item.name === 'assets') continue
    const valido = item.parentPath === dist ? permitidos.includes(item.name) :
      item.parentPath === join(dist, 'assets') && /^[\w-]+\.(js|css|woff2?|png|webp|svg)$/.test(item.name)
    if (!item.isFile() || !valido) throw new Error('Arquivo inesperado no pacote.')
  }
  if (ler('.htaccess') !== readFileSync(new URL('../public/.htaccess', import.meta.url), 'utf8')) {
    throw new Error('Regras de rotas diferentes das do Aciona.')
  }
  const html = ler(demo)
  if (!html.includes('<meta name="aciona-live" content="1">') ||
      !html.includes('connect-src https://api-aciona.techtupa.com.br/demo/ia')) {
    throw new Error('Demonstração online ausente ou inválida.')
  }
  const entradas = [...ler('index.html').matchAll(/(?:src|href)="\/(assets\/[\w-]+\.(?:js|css))"/g)]
  if (!entradas.some(([, nome]) => nome.endsWith('.js')) || entradas.some(([, nome]) => !ler(nome))) {
    throw new Error('Entrada do front incompleta.')
  }
  if (modo === 'previa') writeFileSync(join(dist, 'versao.json'), versao)
  if (ler('versao.json') !== versao) throw new Error('Versão do artefato inválida.')
}

// Índice separado e vazio. A árvore contém somente dist, sem trocar o checkout da stage.
function montarArvore() {
  const tmp = mkdtempSync(join(tmpdir(), 'aciona-indice-'))
  const env = { GIT_INDEX_FILE: join(tmp, 'index') }
  try {
    git(['-c', 'core.autocrlf=false', '--work-tree=' + dist, 'add', '-f', '--', '.'], env)
    return git(['write-tree'], env)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

function publicar() {
  if (!['previa', 'publicar'].includes(modo)) throw new Error('Escolha previa ou publicar.')
  conferirOrigem()
  conferirPacote()
  const arvore = montarArvore()
  git(['fetch', '--no-tags', '--depth=1', 'origin', destino])
  const base = git(['rev-parse', 'FETCH_HEAD'])
  const anterior = git(['rev-parse', base + '^{tree}'])
  if (modo === 'previa') {
    console.log(git(['diff', '--name-status', anterior, arvore]))
    appendFileSync(GITHUB_OUTPUT, 'BASE=' + base + '\nARVORE=' + arvore + '\n')
    return
  }
  if (arvore !== ARVORE) throw new Error('O artefato difere da prévia.')
  if (anterior === arvore) {
    console.log('Pacote já publicado em', base)
    return
  }
  if (base !== BASE) throw new Error('O destino mudou. Gere outra prévia.')
  const commit = git(['-c', 'user.name=github-actions[bot]',
    '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
    'commit-tree', arvore, '-p', base, '-m', 'Publica o front da stage ' + GITHUB_SHA])
  conferirOrigem()
  git(['push', 'origin', commit + ':' + destino])
  console.log('Commit enviado para a Hostinger via Git:', commit)
}

publicar()
