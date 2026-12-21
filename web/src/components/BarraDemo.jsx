import { useSyncExternalStore } from 'react'
import { acompanhar, modoAtual, informar, online } from '../demo/ia.js'
import { useLocation, useNavigate } from 'react-router-dom'
import ControleIdioma from './ControleIdioma.jsx'
import { idioma } from '../i18n/idioma'
import { entrar, papelAtual, reiniciar } from '../demo/sessao'

function BarraDemo() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const en = idioma === 'en'
  const modo = useSyncExternalStore(acompanhar, modoAtual)
  const aviso = {
    online: en ? 'New reports use live AI' : 'Novos relatos usam IA real',
    real: en ? 'Live AI' : 'IA real',
    simulada: en ? 'Simulated AI' : 'IA simulada',
    cota: en ? 'Limit reached · Simulated AI' : 'Limite atingido · IA simulada',
  }[modo]
  const inicio = ['/', '/login'].includes(pathname)
  const morador = !inicio && papelAtual() === 'morador'

  function trocar() {
    entrar(morador ? 'sindico' : 'morador')
    navigate(morador ? '/ocorrencias/fila' : '/ocorrencias/minhas', { replace: true })
  }

  function reset() {
    if (!window.confirm(en ? 'Clear all reports and restore the sample?' : 'Apagar os relatos e restaurar o exemplo?')) return
    reiniciar()
    informar(online ? 'online' : 'simulada')
    navigate('/', { replace: true })
  }

  return (
    <ControleIdioma>
      <span role="status">{en ? 'Demo · Fictional data · ' : 'Demo · Dados fictícios · '}{aviso}</span>
      {!inicio && (
        <div className="idioma__acoes">
          <button type="button" onClick={trocar}>
            {morador ? (en ? 'Switch to Property Manager' : 'Trocar para síndico')
              : (en ? 'Switch to Resident' : 'Trocar para morador')}
          </button>
          <button type="button" onClick={reset}>{en ? 'Reset demo' : 'Reiniciar demo'}</button>
        </div>
      )}
    </ControleIdioma>
  )
}
export default BarraDemo
