import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estadoInicial, simular, aplicarTriagem } from '../src/demo/simulador.js'
import { consultarDemo } from '../src/demo/ia.js'

test('preserva justificativas reais depois de trocar de perfil e idioma', () => {
  const estado = estadoInicial()
  const dados = { local:'Hall', descricao:'Leak', id_solicitacao:'1', complementos:[{pergunta:'Where?',resposta:'Here'}] }
  simular(estado, '/ocorrencias','morador',{method:'POST',body:JSON.stringify(dados)})
  aplicarTriagem(estado.relatos[0], {categoria:{categoria:'hidraulica',motivo:'Pipe'}, prioridade:{prioridade:'alta',motivo:'Damage'}})
  const rota = '/ocorrencias/AC-0018'
  const { dados: r } = simular(estado, rota, 'sindico', {}, 'pt-BR')
  assert.equal(r.prioridade.vigente.nivel,'alta')
  assert.equal(r.prioridade.sugestao.motivo,'Damage')
  assert.equal(r.classificacao.sugestao.motivo,'Pipe')
  assert.equal(r.complementos[0].pergunta,'Where?')
  assert.equal(simular(estado,rota,'morador').dados.prioridade,undefined)
})

test('envia apenas os campos necessários e identifica cota e falha', async () => {
  const fake = async (url,op) => {
    assert.equal(url,'https://api-aciona.techtupa.com.br/demo/ia')
    assert.equal(op.credentials,'omit')
    assert.equal(op.headers['Accept-Language'],'en')
    assert.deepEqual(Object.keys(JSON.parse(op.body)).sort(),['descricao','etapa','id','local'])
    return {status:429,ok:false}
  }
  const dados = {local:'Lobby',descricao:'Leak',token:'privado',condominio_id:123}
  assert.equal((await consultarDemo('perguntas',dados,'en',fake)).modo,'cota')
  assert.equal((await consultarDemo('perguntas',dados,'en',async()=>{ throw Error() })).modo,'simulada')
})

test('uma revisão humana não inventa categoria ou prioridade e permite decisão posterior', () => {
  const estado = estadoInicial()
  const item = estado.relatos[0]
  aplicarTriagem(item,{categoria:{categoria:'a_classificar'},prioridade:{prioridade:'revisao_humana',motivo:'Check'}})
  assert.equal(item.prioridade.vigente,null)
  assert.equal(item.classificacao.sugestao,null)
  const r = simular(estado,'/ocorrencias/AC-0017/categoria','sindico',{method:'PATCH',body:'{"categoria":"outros"}'})
  assert.equal(r.dados.classificacao.estado,'corrigida')
})
