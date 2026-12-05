import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, afterEach, before, beforeEach, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'ops', 'publicar-front')
const BRANCH = 'stage'
const PASTA = '/public_html'
const USUARIO = 'aciona'
const SENHA = 'senha-so-de-teste'
const HOME = '/home/ftpusers/aciona'
const REGISTRO = '/tmp/transferencias.log'
const IMAGEM =
  'stilliard/pure-ftpd@sha256:0f5fd2104da0b0c5b81e0ddace4d7f319ecf9e912781e4fd8386d05fdd93187f'

const ambiente = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
}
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

function docker(...args) {
  return spawnSync('docker', args, { encoding: 'utf8' })
}

function escrever(base, arquivos) {
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(base, nome)), { recursive: true })
    writeFileSync(join(base, nome), conteudo)
  }
}

// O repositório só serve para a conferência da ponta da stage.
function criarRepositorio(tmp) {
  const bare = join(tmp, 'origem.git')
  git(tmp, 'init', '--quiet', '--bare', '-b', 'main', bare)
  const semente = join(tmp, 'semente')
  git(tmp, 'clone', '--quiet', `file://${bare}`, semente)
  escrever(semente, { 'LEIA.md': 'develop\n' })
  git(semente, 'add', 'LEIA.md')
  git(semente, 'commit', '--quiet', '-m', 'Commit da develop')
  git(semente, 'push', '--quiet', 'origin', `HEAD:refs/heads/${BRANCH}`)
  return { url: `file://${bare}`, sha: git(semente, 'rev-parse', 'HEAD'), semente }
}

function criarBuild(tmp) {
  const dist = join(tmp, 'dist')
  escrever(dist, {
    '.htaccess': '# Aciona - envia rotas do React Router ao index.html.\nRewriteEngine On\n',
    'index.html': '<title>Aciona</title>\n',
    'assets/index-NOVO.js': 'js novo',
    'assets/index-NOVO.css': 'css novo',
  })
  return dist
}

describe('web/ops/publicar-front: conferências que não precisam de servidor', () => {
  let tmp, repo, dist

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'publicar-front-'))
    repo = criarRepositorio(tmp)
    dist = criarBuild(tmp)
  })
  afterEach(() => rmSync(tmp, { recursive: true, force: true }))

  const configuracao = {
    ACIONA_FTP_URL: 'ftp://localhost:1',
    ACIONA_FTP_PASTA: PASTA,
    ACIONA_FTP_USUARIO: USUARIO,
    LFTP_PASSWORD: SENHA,
  }

  const publicar = ({ sha = repo.sha, branch = BRANCH, pasta = dist, extra = {}, sem = [], opcoes = [] } = {}) => {
    const env = { ...ambiente, ...configuracao, ...extra }
    for (const nome of sem) delete env[nome]
    return spawnSync(SCRIPT, [...opcoes, pasta, repo.url, branch, sha], { env, encoding: 'utf8' })
  }

  test('opção desconhecida: falha sem conectar', () => {
    const r = publicar({ opcoes: ['--enviar'] })
    assert.equal(r.status, 64)
    assert.match(r.stderr, /Uso: publicar-front/)
  })

  test('--previa com as mesmas conferências: SHA que não é a ponta da stage é recusado', () => {
    assert.equal(publicar({ opcoes: ['--previa'], sha: '0'.repeat(40) }).status, 65)
  })

  test('recusa um SHA que não é a ponta da stage, antes de conectar', () => {
    escrever(repo.semente, { 'LEIA.md': 'mais um commit\n' })
    git(repo.semente, 'commit', '--quiet', '-am', 'Outro commit da stage')
    git(repo.semente, 'push', '--quiet', 'origin', `HEAD:refs/heads/${BRANCH}`)
    const r = publicar()
    assert.equal(r.status, 65)
    assert.match(r.stderr, /não é a ponta/)
  })

  test('recusa um SHA inexistente, uma branch que não é a stage e um SHA mal formado', () => {
    assert.equal(publicar({ sha: '0'.repeat(40) }).status, 65)
    for (const outra of ['release/2026-12-04', 'main', 'develop', 'stage/outra', 'stagee', 'stage;x'])
      assert.equal(publicar({ branch: outra }).status, 64, outra)
    assert.equal(publicar({ sha: 'abc123' }).status, 64)
  })

  test('recusa um build sem .htaccess, para o site não perder as rotas', () => {
    rmSync(join(dist, '.htaccess'))
    const r = publicar()
    assert.equal(r.status, 66)
    assert.match(r.stderr, /\.htaccess/)
  })

  for (const nome of ['ACIONA_FTP_URL', 'ACIONA_FTP_PASTA', 'ACIONA_FTP_USUARIO', 'LFTP_PASSWORD']) {
    test(`falha dizendo o que configurar quando falta ${nome}`, () => {
      const r = publicar({ sem: [nome] })
      assert.equal(r.status, 64)
      assert.match(r.stderr, new RegExp(`${nome}.*aciona-front`))
    })
  }

  test('recusa endereço, pasta e usuário com formato inesperado', () => {
    assert.equal(publicar({ extra: { ACIONA_FTP_URL: 'http://localhost' } }).status, 64)
    assert.equal(publicar({ extra: { ACIONA_FTP_URL: 'ftp://localhost/../x' } }).status, 64)
    assert.equal(publicar({ extra: { ACIONA_FTP_PASTA: '/public_html/../outro' } }).status, 64)
    assert.equal(publicar({ extra: { ACIONA_FTP_PASTA: 'public_html; rm -rf /' } }).status, 64)
    assert.equal(publicar({ extra: { ACIONA_FTP_USUARIO: 'a b' } }).status, 64)
  })

  test('ACIONA_FTP_CERTIFICADO fora do formato do lftp: falha sem conectar', () => {
    const par = 'AB:'.repeat(19) + 'AB'
    for (const invalido of [
      par.toLowerCase(),
      par.replaceAll(':', ''),
      par.slice(0, -3),
      `${par}:AB`,
      `sha1 Fingerprint=${par}`,
      `${'AB:'.repeat(31)}AB`,
      `${par}"; rm -rf /`,
    ]) {
      const r = publicar({ extra: { ACIONA_FTP_CERTIFICADO: invalido } })
      assert.equal(r.status, 64, invalido)
      assert.match(r.stderr, /ACIONA_FTP_CERTIFICADO/)
    }
  })

  test('sftp sem a chave de host do servidor: falha sem conectar', () => {
    const r = publicar({ extra: { ACIONA_FTP_URL: 'sftp://localhost:65002' } })
    assert.equal(r.status, 64)
    assert.match(r.stderr, /ACIONA_FTP_HOST_KEY/)
  })

  test('sftp com uma chave de host que não parece chave: falha sem conectar', () => {
    const r = publicar({
      extra: { ACIONA_FTP_URL: 'sftp://localhost:65002', ACIONA_FTP_HOST_KEY: 'qualquer coisa' },
    })
    assert.equal(r.status, 64)
    assert.match(r.stderr, /ACIONA_FTP_HOST_KEY/)
  })
})

const temLftp = spawnSync('lftp', ['--version'], { encoding: 'utf8' }).status === 0
const temImagem = spawnSync('docker', ['image', 'inspect', IMAGEM], { encoding: 'utf8' }).status === 0
const pular = !temLftp
  ? 'lftp não está instalado'
  : !temImagem
    ? `imagem do servidor FTPS ausente: docker pull ${IMAGEM}`
    : false

function portaLivre(porta = 0) {
  return new Promise((resolve, reject) => {
    const servidor = net.createServer()
    servidor.once('error', reject)
    servidor.listen(porta, '127.0.0.1', () => {
      const { port } = servidor.address()
      servidor.close(() => resolve(port))
    })
  })
}

async function faixaLivre() {
  for (let tentativa = 0; tentativa < 40; tentativa++) {
    const base = 30000 + Math.floor(Math.random() * 3000) * 10
    try {
      for (let i = 0; i < 10; i++) await portaLivre(base + i)
      return base
    } catch {
      // alguma porta da faixa está em uso: tenta outra faixa
    }
  }
  throw new Error('sem faixa de portas livre para o servidor FTP de teste')
}

function esperarServidor(porta) {
  const limite = Date.now() + 30000
  return new Promise((resolve, reject) => {
    const tentar = () => {
      const socket = net.connect(porta, '127.0.0.1')
      let saudacao = ''
      socket.setTimeout(2000, () => socket.destroy())
      socket.on('data', (dados) => {
        saudacao += dados
        if (saudacao.startsWith('220')) {
          socket.destroy()
          resolve()
        }
      })
      socket.on('close', () => {
        if (saudacao.startsWith('220')) return
        if (Date.now() > limite) reject(new Error(`o servidor FTP não respondeu na porta ${porta}`))
        else setTimeout(tentar, 300)
      })
      socket.on('error', () => {})
    }
    tentar()
  })
}

async function iniciarServidor({ nome, tls, certificado }) {
  const controle = await portaLivre()
  const base = await faixaLivre()
  docker('rm', '-f', nome)
  const comando =
    (tls ? 'chown root:root /etc/ssl/private/pure-ftpd.pem && ' : '') +
    `exec /run.sh -l puredb:/etc/pure-ftpd/pureftpd.pdb -E -j -R -c 10 -C 10 -O clf:${REGISTRO} -P 127.0.0.1 -p ${base}:${base + 9}`
  const criado = docker(
    'create', '--name', nome, '--entrypoint', 'sh',
    '-p', `127.0.0.1:${controle}:21`,
    '-p', `127.0.0.1:${base}-${base + 9}:${base}-${base + 9}`,
    '-e', `FTP_USER_NAME=${USUARIO}`, '-e', `FTP_USER_PASS=${SENHA}`, '-e', `FTP_USER_HOME=${HOME}`,
    ...(tls ? ['-e', 'ADDED_FLAGS=--tls=2'] : []),
    IMAGEM, '-c', comando,
  )
  assert.equal(criado.status, 0, criado.stderr)
  if (tls) {
    const copia = docker('cp', certificado, `${nome}:/etc/ssl/private/pure-ftpd.pem`)
    assert.equal(copia.status, 0, copia.stderr)
  }
  const iniciado = docker('start', nome)
  assert.equal(iniciado.status, 0, iniciado.stderr)
  await esperarServidor(controle)
  return { nome, porta: controle }
}

// Estado do servidor de teste: o que existe, o conteúdo e os horários de alteração.
const remoto = {
  limpar: (servidor) => {
    const r = docker('exec', servidor.nome, 'sh', '-c', `find ${HOME} -mindepth 1 -delete`)
    assert.equal(r.status, 0, r.stderr)
  },
  semear: (servidor, tmp, arquivos) => {
    remoto.limpar(servidor)
    docker('exec', servidor.nome, 'sh', '-c', `: > ${REGISTRO}`)
    const pasta = join(tmp, 'semente-remota')
    rmSync(pasta, { recursive: true, force: true })
    escrever(pasta, arquivos)
    const copia = docker('cp', `${pasta}/.`, `${servidor.nome}:${HOME}/`)
    assert.equal(copia.status, 0, copia.stderr)
    const dono = docker('exec', servidor.nome, 'chown', '-R', 'ftpuser:ftpgroup', HOME)
    assert.equal(dono.status, 0, dono.stderr)
  },
  arquivos: (servidor) => {
    const r = docker('exec', servidor.nome, 'sh', '-c', `cd ${HOME} && find . -type f | sort`)
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.split('\n').filter(Boolean).map((linha) => linha.replace(/^\.\//, ''))
  },
  ler: (servidor, arquivo) => {
    const r = docker('exec', servidor.nome, 'cat', `${HOME}/${arquivo}`)
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  },
  // Os envios na ordem em que o servidor os recebeu: [{ metodo, caminho }].
  envios: (servidor) => {
    const r = docker('exec', servidor.nome, 'sh', '-c', `cat ${REGISTRO} 2>/dev/null || true`)
    return r.stdout
      .split('\n')
      .map((linha) => /"(PUT|GET) ([^"]+)"/.exec(linha))
      .filter(Boolean)
      .map(([, metodo, caminho]) => ({ metodo, caminho }))
  },
  alteradoEm: (servidor, caminho) => {
    const r = docker('exec', servidor.nome, 'stat', '-c', '%z', `${HOME}/${caminho}`)
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.trim()
  },
}

// O que o servidor tem hoje: o site antigo, um .well-known da hospedagem e algo fora da pasta do site.
const SITE_ANTIGO = {
  'public_html/.htaccess': '# Aciona - envia rotas do React Router ao index.html.\nRewriteEngine Off\n',
  'public_html/README.md': 'README antigo\n',
  'public_html/index.html': '<title>antigo</title>\n',
  'public_html/styles.css': 'body {}\n',
  'public_html/assets/hall.jpg': 'imagem antiga',
  'public_html/assets/index-ANTIGO.js': 'js antigo',
  'public_html/.well-known/acme-challenge/token': 'verificação do domínio\n',
  'outro-site/index.html': 'não é do Aciona\n',
}

describe('web/ops/publicar-front: espelhamento por FTPS', { skip: pular }, () => {
  let tmpGeral, tls, plano, tmp, repo, dist, ca, impressao

  before(async () => {
    tmpGeral = mkdtempSync(join(tmpdir(), 'publicar-front-ftps-'))
    const chave = join(tmpGeral, 'chave.pem')
    ca = join(tmpGeral, 'certificado.pem')
    const cert = spawnSync(
      'openssl',
      ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', chave, '-out', ca, '-days', '2',
        '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'],
      { encoding: 'utf8' },
    )
    assert.equal(cert.status, 0, cert.stderr)
    // A impressão SHA-1 no formato do lftp: pares hexadecimais maiúsculos separados por ":".
    const dedo = spawnSync('openssl', ['x509', '-in', ca, '-noout', '-fingerprint', '-sha1'], { encoding: 'utf8' })
    assert.equal(dedo.status, 0, dedo.stderr)
    impressao = dedo.stdout.trim().split('=')[1]
    const junto = join(tmpGeral, 'pure-ftpd.pem')
    writeFileSync(junto, readFileSync(chave, 'utf8') + readFileSync(ca, 'utf8'))
    const sufixo = `${process.pid}-${Date.now()}`
    tls = await iniciarServidor({ nome: `aciona-ftps-tls-${sufixo}`, tls: true, certificado: junto })
    plano = await iniciarServidor({ nome: `aciona-ftps-plano-${sufixo}`, tls: false })
  })

  after(() => {
    if (tls) docker('rm', '-f', tls.nome)
    if (plano) docker('rm', '-f', plano.nome)
    if (tmpGeral) rmSync(tmpGeral, { recursive: true, force: true })
  })

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'publicar-front-'))
    repo = criarRepositorio(tmp)
    dist = criarBuild(tmp)
    remoto.semear(tls, tmp, SITE_ANTIGO)
  })
  afterEach(() => rmSync(tmp, { recursive: true, force: true }))

  const publicar = ({ servidor = tls, extra = {}, sem = [], opcoes = [] } = {}) => {
    const env = {
      ...ambiente,
      ACIONA_FTP_URL: `ftp://localhost:${servidor.porta}`,
      ACIONA_FTP_PASTA: PASTA,
      ACIONA_FTP_USUARIO: USUARIO,
      LFTP_PASSWORD: SENHA,
      ACIONA_FTP_CA: ca,
      ...extra,
    }
    for (const nome of sem) delete env[nome]
    return spawnSync(SCRIPT, [...opcoes, dist, repo.url, BRANCH, repo.sha], { env, encoding: 'utf8' })
  }

  const intocado = () => {
    assert.deepEqual(remoto.arquivos(tls), Object.keys(SITE_ANTIGO).sort())
    assert.equal(remoto.ler(tls, 'public_html/index.html'), '<title>antigo</title>\n')
  }

  test('espelho completo: o site novo entra e as sobras antigas somem', () => {
    const r = publicar()
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual(remoto.arquivos(tls), [
      'outro-site/index.html',
      'public_html/.htaccess',
      'public_html/.well-known/acme-challenge/token',
      'public_html/assets/index-NOVO.css',
      'public_html/assets/index-NOVO.js',
      'public_html/index.html',
      'public_html/versao.json',
    ])
    assert.equal(remoto.ler(tls, 'public_html/index.html'), '<title>Aciona</title>\n')
    assert.match(remoto.ler(tls, 'public_html/.htaccess'), /RewriteEngine On/)
  })

  test('.well-known e tudo fora da pasta do site ficam como estavam', () => {
    assert.equal(publicar().status, 0)
    assert.equal(
      remoto.ler(tls, 'public_html/.well-known/acme-challenge/token'),
      'verificação do domínio\n',
    )
    assert.equal(remoto.ler(tls, 'outro-site/index.html'), 'não é do Aciona\n')
  })

  test('versao.json leva só o SHA', () => {
    assert.equal(publicar().status, 0)
    assert.deepEqual(JSON.parse(remoto.ler(tls, 'public_html/versao.json')), {
      sha: repo.sha,
    })
  })

  test('a ordem das fases: assets, depois .htaccess, index.html e versao.json, depois a limpeza', () => {
    assert.equal(publicar().status, 0)
    const enviados = remoto.envios(tls).filter((e) => e.metodo === 'PUT').map((e) => e.caminho)
    const posicao = (arquivo) => enviados.findIndex((c) => c.endsWith(`/${arquivo}`))
    const unico = (arquivo) => enviados.filter((c) => c.endsWith(`/${arquivo}`)).length
    for (const arquivo of ['.htaccess', 'index.html', 'versao.json']) {
      assert.equal(unico(arquivo), 1, `${arquivo} enviado uma vez só: ${enviados}`)
    }
    for (const asset of ['assets/index-NOVO.js', 'assets/index-NOVO.css']) {
      assert.ok(posicao(asset) >= 0 && posicao(asset) < posicao('.htaccess'), `${asset} antes do .htaccess: ${enviados}`)
    }
    assert.ok(posicao('.htaccess') < posicao('index.html'), enviados)
    assert.ok(posicao('index.html') < posicao('versao.json'), enviados)
    // A última mudança na pasta é a remoção do README e do styles.css, depois de criar o versao.json.
    const versao = remoto.alteradoEm(tls, 'public_html/versao.json')
    const pasta = remoto.alteradoEm(tls, 'public_html')
    assert.ok(versao < pasta, `limpeza (${pasta}) depois do versao.json (${versao})`)
  })

  test('o --dry-run no log mostra o que será apagado, antes de qualquer envio', () => {
    const r = publicar()
    assert.equal(r.status, 0, r.stderr)
    const plano = r.stdout.indexOf('dry-run')
    const envio = r.stdout.indexOf('fase 1')
    assert.ok(plano >= 0 && envio > plano, r.stdout)
    const trechoDoPlano = r.stdout.slice(plano, envio)
    assert.match(trechoDoPlano, /README\.md/)
    assert.match(trechoDoPlano, /styles\.css/)
    assert.doesNotMatch(trechoDoPlano, /well-known/)
  })

  test('--previa mostra o que seria enviado e apagado, e não envia nem apaga nada', () => {
    const pastaAntes = remoto.alteradoEm(tls, 'public_html')
    const indexAntes = remoto.alteradoEm(tls, 'public_html/index.html')
    const r = publicar({ opcoes: ['--previa'] })
    assert.equal(r.status, 0, r.stdout + r.stderr)
    // O que seria enviado e o que seria apagado aparecem no log.
    assert.match(r.stdout, /index-NOVO\.js/)
    assert.match(r.stdout, /README\.md/)
    assert.match(r.stdout, /styles\.css/)
    assert.doesNotMatch(r.stdout, /well-known/)
    assert.match(r.stdout, /nada foi enviado nem apagado/)
    // As fases de envio e de limpeza nem começam.
    assert.doesNotMatch(r.stdout, /fase [123]/)
    // O servidor ficou como estava: nenhum envio, nenhum arquivo a mais ou a menos, nada alterado.
    assert.deepEqual(remoto.envios(tls).filter((e) => e.metodo === 'PUT'), [])
    intocado()
    assert.equal(remoto.ler(tls, 'public_html/README.md'), 'README antigo\n')
    assert.equal(remoto.alteradoEm(tls, 'public_html'), pastaAntes)
    assert.equal(remoto.alteradoEm(tls, 'public_html/index.html'), indexAntes)
  })

  test('--previa também recusa o .htaccess que não é do Aciona e o certificado desconhecido', () => {
    const sem = publicar({ opcoes: ['--previa'], sem: ['ACIONA_FTP_CA'] })
    assert.notEqual(sem.status, 0)
    remoto.semear(tls, tmp, { ...SITE_ANTIGO, 'public_html/.htaccess': 'RewriteEngine On\n' })
    const alheio = publicar({ opcoes: ['--previa'] })
    assert.equal(alheio.status, 67)
    assert.deepEqual(remoto.arquivos(tls), Object.keys(SITE_ANTIGO).sort())
  })

  test('recusa um .htaccess remoto que não é do Aciona, sem enviar nem apagar nada', () => {
    remoto.semear(tls, tmp, { ...SITE_ANTIGO, 'public_html/.htaccess': 'RewriteEngine On\n' })
    const r = publicar()
    assert.equal(r.status, 67)
    assert.match(r.stderr, /\.htaccess/)
    assert.deepEqual(remoto.arquivos(tls), Object.keys(SITE_ANTIGO).sort())
    assert.equal(remoto.ler(tls, 'public_html/index.html'), '<title>antigo</title>\n')
  })

  test('recusa uma pasta sem .htaccess, para não espelhar no lugar errado', () => {
    remoto.semear(tls, tmp, { 'outro-site/index.html': 'não é do Aciona\n' })
    const r = publicar({ extra: { ACIONA_FTP_PASTA: '/outro-site' } })
    assert.equal(r.status, 67)
    assert.deepEqual(remoto.arquivos(tls), ['outro-site/index.html'])
  })

  test('sem TLS no servidor: falha e não envia nada', () => {
    remoto.semear(plano, tmp, SITE_ANTIGO)
    const r = publicar({ servidor: plano })
    assert.notEqual(r.status, 0)
    assert.deepEqual(remoto.arquivos(plano), Object.keys(SITE_ANTIGO).sort())
    assert.equal(remoto.ler(plano, 'public_html/index.html'), '<title>antigo</title>\n')
  })

  test('certificado que não é de uma CA conhecida: falha e não envia nada', () => {
    const r = publicar({ sem: ['ACIONA_FTP_CA'] })
    assert.notEqual(r.status, 0)
    intocado()
  })

  // O certificado de teste só vale para o nome localhost: pelo IP, o nome não bate, como no caso real.
  const pelaIp = () => ({ ACIONA_FTP_URL: `ftp://127.0.0.1:${tls.porta}` })

  test('ACIONA_FTP_CERTIFICADO com a impressão do certificado do servidor: publica sem a CA, mesmo com o nome que não bate', () => {
    const r = publicar({ sem: ['ACIONA_FTP_CA'], extra: { ...pelaIp(), ACIONA_FTP_CERTIFICADO: impressao } })
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.equal(remoto.ler(tls, 'public_html/index.html'), '<title>Aciona</title>\n')
    assert.ok(remoto.envios(tls).some((e) => e.metodo === 'PUT'))
  })

  test('ACIONA_FTP_CERTIFICADO com outra impressão: recusa antes de enviar qualquer arquivo', () => {
    const outra = impressao.replace(/^../, (par) => (par === 'AA' ? 'BB' : 'AA'))
    const r = publicar({ sem: ['ACIONA_FTP_CA'], extra: { ...pelaIp(), ACIONA_FTP_CERTIFICADO: outra } })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /Certificate verification/)
    assert.deepEqual(remoto.envios(tls), [])
    intocado()
  })

  test('nome que não bate com o certificado, com a CA e sem a impressão: recusa, então só a impressão libera', () => {
    const r = publicar({ extra: pelaIp() })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /Certificate verification/)
    assert.deepEqual(remoto.envios(tls), [])
    intocado()
  })

  test('sem ACIONA_FTP_CERTIFICADO e sem CA: recusa o certificado como antes', () => {
    const r = publicar({ sem: ['ACIONA_FTP_CA', 'ACIONA_FTP_CERTIFICADO'] })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /Certificate verification/)
    assert.deepEqual(remoto.envios(tls), [])
    intocado()
  })

  test('senha errada: falha e não envia nada', () => {
    const r = publicar({ extra: { LFTP_PASSWORD: 'outra-senha' } })
    assert.notEqual(r.status, 0)
    intocado()
  })

  test('a senha nunca aparece no log', () => {
    const certa = publicar()
    const errada = publicar({ extra: { LFTP_PASSWORD: 'outra-senha-de-teste' } })
    assert.doesNotMatch(certa.stdout + certa.stderr, new RegExp(SENHA))
    assert.doesNotMatch(errada.stdout + errada.stderr, /outra-senha-de-teste/)
  })

  test('repetir a mesma publicação deixa o servidor igual', () => {
    assert.equal(publicar().status, 0)
    const antes = remoto.arquivos(tls)
    const r = publicar()
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(remoto.arquivos(tls), antes)
  })
})
