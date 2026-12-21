import { useLocation, useNavigate } from 'react-router-dom'
import ControleIdioma from './ControleIdioma.jsx'
import { idioma } from '../i18n/idioma'
import { entrar, papelAtual, reiniciar } from '../demo/sessao'

function BarraDemo() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const en = idioma === 'en'
  const inicio = ['/', '/login'].includes(pathname)
  const morador = !inicio && papelAtual() === 'morador'

  function trocar() {
    entrar(morador ? 'sindico' : 'morador')
    navigate(morador ? '/ocorrencias/fila' : '/ocorrencias/minhas', { replace: true })
  }

  function reset() {
    if (!window.confirm(en ? 'Clear all reports and restore the sample?' : 'Apagar os relatos e restaurar o exemplo?')) return
    reiniciar()
    navigate('/', { replace: true })
  }

  return (
    <ControleIdioma>
      <span>{en ? 'Demo · Fictional data · Simulated AI' : 'Demo · Dados fictícios · IA simulada'}</span>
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
