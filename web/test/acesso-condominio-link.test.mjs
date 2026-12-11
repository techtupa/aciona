import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  TEXTOS_ACESSO_CONDOMINIO,
  formatarNomeCondominio,
  lerCondominioIdDaUrl,
  resolverCondominioDoLink,
} from '../src/condominios/acesso-link.js'

const VISTA = { id: 1, nome: 'Vista' }
const AURORA = { id: 2, nome: 'Aurora' }
const IPE = { id: '8', name: 'Ipê' }

describe('lerCondominioIdDaUrl', () => {
  test('aceita inteiros positivos de 1 a 9 dígitos e devolve string', () => {
    assert.equal(lerCondominioIdDaUrl('1'), '1')
    assert.equal(lerCondominioIdDaUrl('2'), '2')
    assert.equal(lerCondominioIdDaUrl('123456789'), '123456789')
  })

  test('recusa valores ausentes, vazios, não numéricos, zero, negativos ou acima do limite', () => {
    for (const valor of [null, undefined, '', '   ', '0', '01', '-1', 'abc', '1.5', '1000000000', 2]) {
      assert.equal(lerCondominioIdDaUrl(valor), null, `esperava null para ${String(valor)}`)
    }
  })
})

describe('formatarNomeCondominio', () => {
  test('adiciona o prefixo Condomínio quando ainda não existe', () => {
    assert.equal(formatarNomeCondominio('Aurora'), 'Condomínio Aurora')
    assert.equal(formatarNomeCondominio('  Vista  '), 'Condomínio Vista')
  })

  test('não duplica o prefixo quando o nome já começa com Condomínio', () => {
    assert.equal(formatarNomeCondominio('Condomínio Aurora'), 'Condomínio Aurora')
    assert.equal(formatarNomeCondominio('condominio Ipê'), 'condominio Ipê')
  })
})

describe('resolverCondominioDoLink', () => {
  test('sem parâmetro na URL, devolve o primeiro condomínio autorizado', () => {
    assert.deepEqual(
      resolverCondominioDoLink({ condominios: [AURORA], parametroUrl: null }),
      { tipo: 'sem_parametro', condominio: AURORA },
    )
    assert.deepEqual(
      resolverCondominioDoLink({ condominios: [VISTA, AURORA], parametroUrl: null }),
      { tipo: 'sem_parametro', condominio: VISTA },
    )
  })

  test('lista vazia sem parâmetro não gera aviso (a página mantém o redirecionamento atual)', () => {
    assert.deepEqual(
      resolverCondominioDoLink({ condominios: [], parametroUrl: null }),
      { tipo: 'sem_parametro', condominio: null },
    )
  })

  test('parâmetro autorizado abre o condomínio indicado, comparando id como string', () => {
    assert.deepEqual(
      resolverCondominioDoLink({ condominios: [VISTA, AURORA], parametroUrl: '2' }),
      { tipo: 'autorizado', condominio: AURORA },
    )
    assert.deepEqual(
      resolverCondominioDoLink({ condominios: [IPE], parametroUrl: '8' }),
      { tipo: 'autorizado', condominio: IPE },
    )
  })

  test('parâmetro fora do vínculo com 1 condomínio autorizado oferece recuperação única', () => {
    assert.deepEqual(
      resolverCondominioDoLink({ condominios: [AURORA], parametroUrl: '1' }),
      { tipo: 'indisponivel', recuperacao: 'unico', destino: AURORA },
    )
  })

  test('parâmetro fora do vínculo com 2+ condomínios autorizados oferece escolha entre as opções permitidas', () => {
    assert.deepEqual(
      resolverCondominioDoLink({ condominios: [VISTA, AURORA], parametroUrl: '3' }),
      { tipo: 'indisponivel', recuperacao: 'escolher', opcoes: [VISTA, AURORA] },
    )
  })

  test('parâmetro fora do vínculo com 0 condomínios autorizados informa indisponibilidade sem opções', () => {
    assert.deepEqual(
      resolverCondominioDoLink({ condominios: [], parametroUrl: '1' }),
      { tipo: 'indisponivel', recuperacao: 'sem_opcoes' },
    )
  })

  test('identificador inválido, vazio ou inexistente cai no mesmo estado indisponível sem expor o valor pedido', () => {
    for (const parametroUrl of ['', 'abc', '0', '-1', '999']) {
      const resultado = resolverCondominioDoLink({ condominios: [AURORA], parametroUrl })
      assert.deepEqual(resultado, {
        tipo: 'indisponivel',
        recuperacao: 'unico',
        destino: AURORA,
      })
    }
  })

  test('textos padrão seguem o card ORB-112', () => {
    assert.equal(TEXTOS_ACESSO_CONDOMINIO.tituloAviso, 'Condomínio indisponível')
    assert.equal(
      TEXTOS_ACESSO_CONDOMINIO.mensagemAviso,
      'Sua conta não tem acesso ao condomínio deste link.',
    )
    assert.equal(TEXTOS_ACESSO_CONDOMINIO.botaoEscolher, 'Escolher condomínio')
  })
})
