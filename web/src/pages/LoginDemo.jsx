import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, House, Building2 } from 'lucide-react'
import Brand from '../components/Brand'
import hero from '../assets/hero.png'
import { online } from '../demo/ia.js'
import { entrar } from '../demo/sessao'
import { idioma, t } from '../i18n/idioma'
import './LoginDemo.css'

function LoginDemo() {
  const navigate = useNavigate()
  const en = idioma === 'en'
  const [erro, setErro] = useState(false)
  function abrir(papel) {
    try {
      entrar(papel)
      navigate(papel === 'morador' ? '/ocorrencias/minhas' : '/ocorrencias/fila')
    } catch {
      setErro(true)
    }
  }
  return (
    <main className="demo-acesso">
      <section>
        <Brand />
        <h1>{en ? 'From report to resolution' : 'Do relato à solução'}</h1>
        <p>{en ? 'A pipe is leaking at Vista Park. Follow AC-0017 from both sides or submit a new report.'
          : 'Um cano está vazando no Vista Park. Acompanhe a AC-0017 pelos dois perfis ou registre uma nova ocorrência.'}</p>
        <button type="button" onClick={() => abrir('morador')}>
          <House aria-hidden="true" />
          <span><strong>{t('Morador')}</strong>{en ? 'Report an issue and track progress' : 'Registre e acompanhe uma ocorrência'}</span>
          <ArrowRight aria-hidden="true" />
        </button>
        <button type="button" onClick={() => abrir('sindico')}>
          <Building2 aria-hidden="true" />
          <span><strong>{t('Síndico')}</strong>{en ? 'Review priority, assign and resolve' : 'Revise a prioridade, encaminhe e resolva'}</span>
          <ArrowRight aria-hidden="true" />
        </button>
        <p className="demo-acesso__ajuda">{en
          ? 'No password required. Switch roles in this tab to see your changes. Use fictional information only.'
          : 'Sem senha. Troque de perfil nesta aba para ver as alterações. Use apenas dados fictícios.'}</p>
        {online && <p className="demo-acesso__ajuda">{en
          ? 'OpenAI processes new reports and follow-up answers. The sample report and suggestions after the limit are simulated.'
          : 'A OpenAI processa novos relatos e respostas complementares. O exemplo e as sugestões após o limite são simulados.'}</p>}
        {erro && <p role="alert">{en ? 'Enable browser storage to start.' : 'Habilite o armazenamento do navegador.'}</p>}
      </section>
      <img src={hero} alt="" />
    </main>
  )
}
export default LoginDemo
