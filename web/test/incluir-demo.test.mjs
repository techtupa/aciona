import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../ops/incluir-demo.mjs', import.meta.url))

test('a demonstração tem URL estável, libera somente a rota da demonstração e não substitui o login', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'aciona-demo-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  await mkdir(join(cwd, 'dist'))
  await mkdir(join(cwd, 'dist-demo'))
  const login = join(cwd, 'dist', 'index.html')
  const origem = join(cwd, 'dist-demo', 'index.html')
  const executar = () => spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' })
  await writeFile(login, 'login')
  await writeFile(origem, '<html lang="en"><head></head><body>sem isolamento</body></html>')
  assert.notEqual(executar().status, 0)
  assert.deepEqual(await readdir(join(cwd, 'dist')), ['index.html'])
  const pagina = '<html lang="en"><head><meta http-equiv="Content-Security-Policy" content="connect-src \'none\'"></head><body>Demo</body></html>'
  await writeFile(origem, pagina)
  const resultado = executar()
  assert.equal(resultado.status, 0, resultado.stderr)
  const arquivos = await readdir(join(cwd, 'dist'))
  assert.equal(arquivos.length, 2)
  const demo = arquivos.find(f => /^demo-[a-f0-9]{32}\.html$/.test(f))
  assert.ok(demo)
  const html = await readFile(join(cwd, 'dist', demo), 'utf8')
  assert.match(html, /name="robots" content="noindex, nofollow, noarchive"/)
  assert.ok(html.includes('connect-src https://api-aciona.techtupa.com.br/demo/ia"'))
  assert.match(html, /name="aciona-live"/)
  assert.equal(await readFile(origem, 'utf8'), pagina)
  assert.equal(executar().status, 0)
  assert.deepEqual(await readdir(join(cwd, 'dist')), arquivos)
  assert.equal(await readFile(login, 'utf8'), 'login')
})
