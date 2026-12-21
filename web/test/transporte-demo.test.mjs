import { test } from 'node:test'
import assert from 'node:assert/strict'

test('reseta durante envio, não repete a triagem e mantém simulação na falta de cota', async t => {
  const memoria = new Map()
  for (const [k,v] of Object.entries({
    document:{querySelector:()=>true}, location:{origin:'https://aciona.techtupa.com.br'},
    sessionStorage:{getItem:k=>memoria.get(k)??null,setItem:(k,v)=>memoria.set(k,v),removeItem:k=>memoria.delete(k)},
  })) {
    globalThis[k]=v
    t.after(()=>{delete globalThis[k]})
  }
  const { chamarApi } = await import('../src/demo/transporte.js')
  const { entrar, reiniciar, lerDados } = await import('../src/demo/sessao.js')
  const { modoAtual } = await import('../src/demo/ia.js')
  const original = globalThis.fetch
  t.after(()=>{globalThis.fetch=original})
  let chamadas = 0
  let responder
  globalThis.fetch = () => {
    chamadas++
    return new Promise(resolve=>{responder = () => resolve({ok:false,status:429})})
  }
  entrar('morador')
  const op = {method:'POST',body:JSON.stringify({id_solicitacao:crypto.randomUUID(),local:'Hall',descricao:'Pipe'})}
  const criar = () => chamarApi('/ocorrencias','morador',op)
  const a = criar()
  const b = criar()
  assert.equal(chamadas,1)
  reiniciar()
  entrar('morador')
  responder()
  assert.equal((await a).ok,false)
  assert.equal((await b).ok,false)
  assert.equal(lerDados(),null)
  const c = criar()
  responder()
  assert.equal((await c).ok,true)
  assert.equal(modoAtual(),'cota')
  assert.equal((await criar()).dados.ja_existia,true)
  assert.equal(chamadas,2)
  assert.equal(lerDados().relatos.length,2)
})
