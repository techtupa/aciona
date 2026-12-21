import test from 'node:test'
import assert from 'node:assert/strict'
import { simular, estadoInicial } from '../src/demo/simulador.js'

const chamada = (estado, papel, rota, method = 'GET', body) =>
  simular(estado, rota, papel, { method, body: JSON.stringify(body) })

test('registro, revisão com conflito, encaminhamento e conclusão sem acesso a dados internos pelo morador', () => {
  const estado = estadoInicial()
  const morador = (...args) => chamada(estado, 'morador', ...args)
  const sindico = (...args) => chamada(estado, 'sindico', ...args)
  const corpo = { local: 'Ramp', descricao: 'Water leak', condominio_id: 1, id_solicitacao: '1' }
  const { numero } = morador('/ocorrencias', 'POST', corpo).dados
  assert.equal(numero, 'AC-0018')
  assert.equal(morador('/ocorrencias', 'POST', corpo).dados.ja_existia, true)
  assert.equal(morador('/ocorrencias', 'POST', { ...corpo, condominio_id: 2 }).status, 403)
  const url = '/ocorrencias/' + numero
  const prioridade = { nivel: 'alta', justificativa: 'Slippery floor', versao: sindico(url).dados.prioridade.versao }
  assert.equal(morador(url + '/prioridade', 'PATCH', prioridade).status, 403)
  assert.equal(sindico(url + '/prioridade', 'PATCH', prioridade).dados.prioridade.vigente.nivel, 'alta')
  assert.equal(sindico(url + '/prioridade', 'PATCH', prioridade).status, 409)
  assert.equal(sindico(url + '/categoria', 'PATCH', { categoria: 'hidraulica' }).dados.classificacao.estado, 'confirmada')
  assert.equal(sindico(url + '/encaminhamento', 'PUT', { acao: 'assumir' }).dados.status, 'em_andamento')
  assert.equal(sindico(url + '/conclusao', 'POST', { nota: 'Repaired.' }).dados.status, 'resolvida')
  assert.equal(sindico(url + '/conclusao', 'POST', { nota: 'Replay' }).status, 409)
  assert.equal(morador(url).dados.conclusao.nota, 'Repaired.')
  assert.equal(morador(url).dados.historico, undefined)
  assert.equal(morador('/ocorrencias?condominio_id=1').dados.ocorrencias[0].prioridade, undefined)
  assert.equal(sindico(url).dados.historico.length, 4)
  assert.equal(chamada(estadoInicial(), 'sindico', url).status, 404)
})

test('demonstração rejeita outra sessão, condomínio e rotas desconhecidas', () => {
  const estado = estadoInicial()
  assert.equal(chamada(estado, null, '/meu-perfil').status, 401)
  assert.equal(chamada(estado, 'sindico', '/ocorrencias?condominio_id=2').status, 403)
  assert.equal(chamada(estado, 'morador', '/condominios/1/responsaveis').status, 403)
  assert.equal(chamada(estado, 'sindico', '/externo').status, 404)
})

test('trocar de idioma localiza o exemplo e preserva texto livre do avaliador', () => {
  const estado = estadoInicial()
  const relato = { local: 'Hall', descricao: 'Torneira', id_solicitacao: 'abc' }
  chamada(estado, 'morador', '/ocorrencias', 'POST', relato)
  const { dados } = simular(estado, '/ocorrencias?condominio_id=1', 'sindico', {}, 'en')
  assert.equal(dados.ocorrencias[0].resumo, 'Torneira')
  assert.equal(dados.ocorrencias[1].local, 'Garage ramp')
  assert.match(dados.ocorrencias[1].prioridade.motivo, /Simulated/)
  assert.equal(chamada(estado, 'sindico', '/ocorrencias/AC-0017').dados.local, 'Rampa da garagem')
})
