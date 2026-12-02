import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'ops', 'publicar-front')
const RELEASE = 'release/2026-12-04'
const BOT = 'github-actions[bot]'

const ambiente = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
}
// Só a preparação do cenário tem identidade; o script precisa trazer a própria.
const identidade = {
  GIT_AUTHOR_NAME: 'Preparação',
  GIT_AUTHOR_EMAIL: 'preparacao@exemplo.invalid',
  GIT_COMMITTER_NAME: 'Preparação',
  GIT_COMMITTER_EMAIL: 'preparacao@exemplo.invalid',
}

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, env: { ...ambiente, ...identidade }, encoding: 'utf8' })
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout.trim()
}

function escrever(base, arquivos) {
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(base, nome)), { recursive: true })
    writeFileSync(join(base, nome), conteudo)
  }
}

describe('web/ops/publicar-front', () => {
  let tmp, bare, url, dist, modelo, shaRelease

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'publicar-front-'))
    bare = join(tmp, 'origem.git')
    url = `file://${bare}`
    git(tmp, 'init', '--quiet', '--bare', '-b', 'main', bare)

    // A branch deploy/aciona de hoje: página antiga, build antigo e um README velho.
    const semente = join(tmp, 'semente')
    git(tmp, 'clone', '--quiet', url, semente)
    git(semente, 'switch', '--quiet', '-c', 'deploy/aciona')
    escrever(semente, {
      '.htaccess': 'conteúdo antigo do .htaccess\n',
      'README.md': 'README antigo\n',
      'index.html': '<title>antigo</title>\n',
      'styles.css': 'body {}\n',
      'assets/hall.jpg': 'imagem antiga',
      'assets/index-ANTIGO.js': 'js antigo',
    })
    git(semente, 'add', '-A')
    git(semente, 'commit', '--quiet', '-m', 'Publica o build revisado do Aciona')
    git(semente, 'push', '--quiet', 'origin', 'deploy/aciona')

    // A branch da release, a partir de outro commit.
    git(semente, 'switch', '--quiet', '--orphan', 'develop')
    escrever(semente, { 'LEIA.md': 'develop\n' })
    git(semente, 'add', 'LEIA.md')
    git(semente, 'commit', '--quiet', '-m', 'Commit da develop')
    git(semente, 'push', '--quiet', 'origin', `HEAD:refs/heads/${RELEASE}`)
    shaRelease = git(semente, 'rev-parse', 'HEAD')

    dist = join(tmp, 'dist')
    escrever(dist, {
      '.htaccess': '# .htaccess do build\nRewriteEngine On\n',
      'index.html': '<title>Aciona</title>\n',
      'assets/index-NOVO.js': 'js novo',
    })
    modelo = join(tmp, 'modelo-README.md')
    writeFileSync(modelo, '# Modelo do README da deploy/aciona\n')
  })

  afterEach(() => rmSync(tmp, { recursive: true, force: true }))

  const publicar = (sha = shaRelease, { release = RELEASE, pasta = dist, extra = {} } = {}) =>
    spawnSync(SCRIPT, [pasta, url, release, sha, modelo], {
      env: { ...ambiente, ...extra },
      encoding: 'utf8',
    })

  const arquivosDaDeploy = () =>
    git(bare, 'ls-tree', '-r', '--name-only', 'deploy/aciona').split('\n').sort()
  const lerDaDeploy = (arquivo) => git(bare, 'show', `deploy/aciona:${arquivo}`)

  test('troca o conteúdo por inteiro: as sobras antigas somem', () => {
    const r = publicar()
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(arquivosDaDeploy(), [
      '.htaccess',
      'README.md',
      'assets/index-NOVO.js',
      'index.html',
      'versao.json',
    ])
  })

  test('o .htaccess vem do build e o README vem do modelo', () => {
    assert.equal(publicar().status, 0)
    assert.equal(lerDaDeploy('.htaccess'), '# .htaccess do build\nRewriteEngine On')
    assert.equal(lerDaDeploy('README.md'), '# Modelo do README da deploy/aciona')
  })

  test('versao.json leva o SHA e o nome da release', () => {
    assert.equal(publicar().status, 0)
    assert.deepEqual(JSON.parse(lerDaDeploy('versao.json')), { sha: shaRelease, release: RELEASE })
  })

  test('o commit registra o SHA de origem e continua o histórico da branch', () => {
    const antes = git(bare, 'rev-parse', 'deploy/aciona')
    assert.equal(publicar().status, 0)
    const mensagem = git(bare, 'log', '-1', '--format=%B', 'deploy/aciona')
    assert.match(mensagem, new RegExp(`^Publica o front da ${RELEASE}$`, 'm'))
    assert.match(mensagem, new RegExp(`^Origem: ${shaRelease}$`, 'm'))
    assert.equal(git(bare, 'log', '-1', '--format=%an', 'deploy/aciona'), BOT)
    assert.equal(git(bare, 'rev-parse', 'deploy/aciona~1'), antes)
  })

  test('push sem force: se a branch mudou no meio, falha e não sobrescreve', () => {
    // Um git de mentira que, antes do push, deixa outra pessoa escrever na branch.
    const intruso = join(tmp, 'intruso')
    git(tmp, 'clone', '--quiet', '--branch', 'deploy/aciona', url, intruso)
    escrever(intruso, { 'manual.txt': 'escrita manual' })
    git(intruso, 'add', '-A')
    git(intruso, 'commit', '--quiet', '-m', 'Escrita manual')
    const gitReal = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim()
    const atalhos = join(tmp, 'atalhos')
    mkdirSync(atalhos)
    const falso = join(atalhos, 'git')
    writeFileSync(
      falso,
      `#!/bin/bash
for a in "$@"; do
  if [[ $a == push ]]; then
    ${gitReal} -C '${intruso}' push --quiet origin HEAD:refs/heads/deploy/aciona
    break
  fi
done
exec ${gitReal} "$@"
`,
    )
    chmodSync(falso, 0o755)

    const r = publicar(shaRelease, {
      extra: { ...identidade, PATH: `${atalhos}:${process.env.PATH}` },
    })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /mudou durante a publicação/)
    assert.deepEqual(arquivosDaDeploy().includes('manual.txt'), true)
    assert.equal(arquivosDaDeploy().includes('versao.json'), false)
  })

  test('recusa um SHA que não é a ponta da release', () => {
    const semente = join(tmp, 'semente')
    escrever(semente, { 'LEIA.md': 'mais um commit\n' })
    git(semente, 'commit', '--quiet', '-am', 'Outro commit da release')
    git(semente, 'push', '--quiet', 'origin', `HEAD:refs/heads/${RELEASE}`)
    const antes = git(bare, 'rev-parse', 'deploy/aciona')

    const r = publicar(shaRelease)
    assert.equal(r.status, 65)
    assert.match(r.stderr, /não é a ponta/)
    assert.equal(git(bare, 'rev-parse', 'deploy/aciona'), antes)
  })

  test('recusa um SHA inexistente, a release com mais de um nível e um SHA mal formado', () => {
    const antes = git(bare, 'rev-parse', 'deploy/aciona')
    assert.equal(publicar('0'.repeat(40)).status, 65)
    assert.equal(publicar(shaRelease, { release: 'release/2026/12-04' }).status, 64)
    assert.equal(publicar('abc123').status, 64)
    assert.equal(git(bare, 'rev-parse', 'deploy/aciona'), antes)
  })

  test('recusa um build sem .htaccess, para o site não perder as rotas', () => {
    rmSync(join(dist, '.htaccess'))
    const antes = git(bare, 'rev-parse', 'deploy/aciona')
    const r = publicar()
    assert.equal(r.status, 66)
    assert.match(r.stderr, /\.htaccess/)
    assert.equal(git(bare, 'rev-parse', 'deploy/aciona'), antes)
  })

  test('repetir a mesma publicação não cria commit', () => {
    assert.equal(publicar().status, 0)
    const depois = git(bare, 'rev-parse', 'deploy/aciona')
    const r = publicar()
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /Nada a publicar/)
    assert.equal(git(bare, 'rev-parse', 'deploy/aciona'), depois)
  })
})
