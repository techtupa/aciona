import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const programa = fileURLToPath(new URL('../ops/publicar-front.mjs', import.meta.url))
const destino = 'refs/heads/deploy/aciona'
const demo = 'demo-578c3fa0ad604040a4acfa2e31272cce.html'
const regras = readFileSync(new URL('../public/.htaccess', import.meta.url))

function preparar(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'aciona-git-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(cwd, 'config-vazia'),
    GIT_ALLOW_PROTOCOL: 'file', GITHUB_OUTPUT: join(cwd, 'saida') }
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const gravar = (nome, texto) => writeFileSync(join(cwd, 'web/dist', nome), texto)
  git('init', '-q', '-b', 'stage')
  git('config', 'user.name', 'Teste')
  git('config', 'user.email', 'teste@example.invalid')
  git('init', '-q', '--bare', 'remoto.git')
  git('remote', 'add', 'origin', join(cwd, 'remoto.git'))
  writeFileSync(join(cwd, 'fonte.txt'), 'fora do build')
  git('add', 'fonte.txt')
  git('commit', '-qm', 'stage')
  git('push', 'origin', 'stage')
  const sha = git('rev-parse', 'HEAD')
  const inicial = git('commit-tree', git('mktree', '--missing'), '-m', 'anterior')
  git('push', 'origin', inicial + ':' + destino)
  const ponta = () => git('ls-remote', 'origin', destino).split(/\s/)[0]
  mkdirSync(join(cwd, 'web/dist/assets'), { recursive: true })
  gravar('index.html', '<script src="/assets/index-ABC.js"></script>')
  gravar('.htaccess', regras)
  gravar('assets/index-ABC.js', 'console.log("ok")')
  gravar(demo, '<meta name="aciona-live" content="1"> connect-src https://api-aciona.techtupa.com.br/demo/ia')
  const executar = (modo, opcoes = {}) => {
    const r = spawnSync(process.execPath, [programa, modo], { cwd, encoding: 'utf8',
      env: { ...env, GITHUB_REF: 'refs/heads/stage', GITHUB_SHA: sha, ...opcoes } })
    return { status: r.status, log: r.stdout + r.stderr }
  }
  const previa = () => {
    const r = executar('previa')
    assert.equal(r.status, 0, r.log)
    assert.match(r.log, /index-ABC.js/)
    assert.equal(ponta(), inicial)
    return Object.fromEntries(readFileSync(env.GITHUB_OUTPUT, 'utf8').trim().split(/\r?\n/).map(l => l.split('=')))
  }
  return { executar, git, gravar, previa, ponta, sha, inicial }
}

test('a prévia não envia e a publicação avança só o destino com o pacote aprovado', t => {
  const { previa, executar, git, ponta, sha, inicial } = preparar(t)
  const aprovado = previa()
  const r = executar('publicar', aprovado)
  assert.equal(r.status, 0, r.log)
  const novo = ponta()
  assert.equal(git('rev-parse', novo + '^'), inicial)
  assert.equal(git('rev-parse', novo + '^{tree}'), aprovado.ARVORE)
  assert.deepEqual(git('ls-tree', '-r', '--name-only', novo).split('\n'),
    ['.htaccess', 'assets/index-ABC.js', demo, 'index.html', 'versao.json'])
  assert.equal(JSON.parse(git('show', novo + ':versao.json')).sha, sha)
  assert.equal(git('ls-files'), 'fonte.txt')
  assert.equal(git('rev-parse', 'HEAD'), sha)
  assert.equal(executar('publicar', aprovado).status, 0)
  assert.equal(ponta(), novo)
})

test('recusa origem errada, revisão obsoleta, pacote incompleto e arquivos não previstos', t => {
  const { executar, gravar, ponta, inicial } = preparar(t)
  assert.notEqual(executar('previa', { GITHUB_REF: 'refs/heads/develop' }).status, 0)
  assert.notEqual(executar('previa', { GITHUB_SHA: 'a'.repeat(40) }).status, 0)
  gravar(demo, 'offline')
  assert.match(executar('previa').log, /Demonstração/)
  gravar('.env', 'PROIBIDO=sim')
  assert.match(executar('previa').log, /inesperado/)
  assert.equal(ponta(), inicial)
})

test('bloqueia troca do artefato, corrida no destino e avanço da stage após a prévia', t => {
  const { previa, executar, gravar, git, ponta, inicial } = preparar(t)
  const aprovado = previa()
  gravar('assets/index-ABC.js', 'outro')
  assert.match(executar('publicar', aprovado).log, /artefato/)
  assert.equal(ponta(), inicial)
  gravar('assets/index-ABC.js', 'console.log("ok")')
  const concorrente = git('commit-tree', git('rev-parse', 'HEAD^{tree}'), '-p', inicial, '-m', 'outro')
  git('push', 'origin', concorrente + ':' + destino)
  assert.match(executar('publicar', aprovado).log, /destino/)
  const nova = git('commit-tree', git('rev-parse', 'HEAD^{tree}'), '-p', 'HEAD', '-m', 'proxima')
  git('push', 'origin', nova + ':refs/heads/stage')
  assert.match(executar('publicar', aprovado).log, /ponta da stage/)
  assert.equal(ponta(), concorrente)
})
