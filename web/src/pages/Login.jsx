import { t } from '../i18n/idioma.js'

import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Button from '../components/Button'
import FeedbackMessage from '../components/FeedbackMessage'
import Input from '../components/Input'
import Brand from '../components/Brand'
import { supabase } from '../lib/supabase'
import { buscarMeusCondominios } from '../services/api'
import { destinoDaEntrada } from '../login/entrada'
import {
  BOTOES,
  ESTADO_LOGIN,
  MENSAGENS,
  botaoDeEntrar,
  estadoDoAviso,
  estadoDoErroDeLogin,
} from '../login/mensagens'
import hero from '../assets/hero.png'
import './Login.css'
import { UserRound, Building2, Eye, EyeOff } from 'lucide-react'

const CONTAS = {
  morador: { nome: t('Morador'), email: 'morador.vista@teste.local' },
  sindico: { nome: t('Síndico'), email: 'sindico.vista@teste.local' },
}

function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const campoEmail = useRef(null)
  const campoSenha = useRef(null)
  const botaoOutraConta = useRef(null)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [senhaVisivel, setSenhaVisivel] = useState(false)
  const [errosCampos, setErrosCampos] = useState({ email: '', senha: '' })
  // Aviso da tela: um dos ESTADO_LOGIN, ou null. Pode vir de outra tela, no state da navegação.
  const [estado, setEstado] = useState(() => estadoDoAviso(location.state?.aviso))
  const [entrando, setEntrando] = useState(false)
  const [contaEscolhida, setContaEscolhida] = useState(null)
  const [aviso, setAviso] = useState('')

  // O aviso que outra tela mandou já está no estado: limpa o histórico para um reload não mostrá-lo de novo.
  useEffect(() => {
    if (location.state?.aviso) navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  // O aviso de prestador leva o foco para o botão que sai dele.
  useEffect(() => {
    if (estado === ESTADO_LOGIN.PRESTADOR) botaoOutraConta.current?.focus()
  }, [estado])

  // Preenche só o e-mail: a senha é sempre digitada por quem entra.
  function escolherConta(perfil) {
    setEmail(CONTAS[perfil].email)
    setErrosCampos({ email: '', senha: '' })
    setEstado(null)
    setContaEscolhida(perfil)
    setAviso(t('E-mail de {} preenchido. Digite a senha e use o botão Entrar.', CONTAS[perfil].nome))
    campoSenha.current.focus()
  }

  // Encerra a sessão e mostra o motivo, para ninguém ficar logado sem acesso.
  async function falhar(novoEstado) {
    await supabase.auth.signOut({ scope: 'local' })
    setEntrando(false)
    setEstado(novoEstado)
  }

  function usarOutraConta() {
    setEmail('')
    setSenha('')
    setErrosCampos({ email: '', senha: '' })
    setEstado(null)
    setContaEscolhida(null)
    setAviso('')
    campoEmail.current.focus()
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (entrando) return
    setEstado(null)

    const emailValido = event.currentTarget.elements.email.validity.valid && email.trim() !== ''
    const novosErros = {
      email: emailValido ? '' : t('Informe um e-mail válido.'),
      senha: senha ? '' : t('Informe a senha.'),
    }
    setErrosCampos(novosErros)
    if (novosErros.email || novosErros.senha) {
      event.currentTarget.elements[novosErros.email ? 'email' : 'senha'].focus()
      return
    }

    setEntrando(true)
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
    if (error) {
      setEntrando(false)
      setEstado(estadoDoErroDeLogin(error))
      return
    }

    // O papel decide a primeira tela, e o condomínio vai na URL para a página saber qual abrir,
    // mesmo depois de recarregar.
    const destino = await destinoDaEntrada((papel) =>
      buscarMeusCondominios(data.session.access_token, { papel, porPagina: 1 }),
    )
    if (destino.tipo === 'falha') {
      await falhar(ESTADO_LOGIN.FALHA)
      return
    }
    if (destino.tipo === 'fila' || destino.tipo === 'formulario') {
      const rota = destino.tipo === 'fila' ? '/ocorrencias/fila' : '/ocorrencias/nova'
      navigate(`${rota}?condominio=${destino.condominioId}`)
      return
    }
    // Nos estados de prestador e de acesso indisponível a senha sai da tela; no segundo, o e-mail também.
    setSenha('')
    if (destino.tipo === 'sem-acesso') setEmail('')
    await falhar(destino.tipo === 'aviso-prestador' ? ESTADO_LOGIN.PRESTADOR : ESTADO_LOGIN.SEM_ACESSO)
  }

  const entrar = botaoDeEntrar(estado, entrando)

  // Credenciais incorretas marcam os dois campos e os ligam à mensagem.
  const camposInvalidos = estado === ESTADO_LOGIN.CREDENCIAIS
    ? { 'aria-invalid': true, 'aria-describedby': 'login-feedback' }
    : {}

  return (
    <main className="login-page">
      <header className="login-header">
        <Brand />
      </header>
      <section className="login-panel">
        <div className="login-form-container">
          <h1>{t('Entre no Aciona')}</h1>
          <p className="login-subtitle">
            {t('Acesse sua conta para continuar.')}
          </p>

          {estado && (
            <div className="login-feedback">
              <FeedbackMessage id="login-feedback" variant={MENSAGENS[estado].variante} title={MENSAGENS[estado].titulo}>
                {MENSAGENS[estado].texto}
              </FeedbackMessage>
            </div>
          )}

          <form onSubmit={handleSubmit} className="login-form" noValidate>
            <Input
              id="email"
              name="email"
              label={t('E-mail')}
              type="email"
              placeholder={t('seu@email.com')}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                setErrosCampos((atuais) => ({ ...atuais, email: '' }))
              }}
              autoComplete="email"
              required
              error={errosCampos.email}
              ref={campoEmail}
              {...camposInvalidos}
            />

            <Input
              id="senha"
              name="senha"
              label={t('Senha')}
              type={senhaVisivel ? 'text' : 'password'}
              placeholder={t('Digite sua senha')}
              value={senha}
              onChange={(event) => {
                setSenha(event.target.value)
                setErrosCampos((atuais) => ({ ...atuais, senha: '' }))
              }}
              autoComplete="current-password"
              required
              error={errosCampos.senha}
              ref={campoSenha}
              {...camposInvalidos}
              adornment={
                <button
                  type="button"
                  aria-label={senhaVisivel ? t('Ocultar senha') : t('Mostrar senha')}
                  onClick={() => setSenhaVisivel((visivel) => !visivel)}
                >
                  {senhaVisivel ? (
                    <EyeOff size={20} aria-hidden="true" />
                  ) : (
                    <Eye size={20} aria-hidden="true" />
                  )}
                </button>
              }
            />

            {/* As keys evitam que o React reaproveite o mesmo <button> e troque o type para submit no meio do clique. */}
            {estado === ESTADO_LOGIN.PRESTADOR ? (
              <Button key="outra-conta" variant="secondary" onClick={usarOutraConta} ref={botaoOutraConta}>
                {BOTOES.outraConta}
              </Button>
            ) : (
              // Segue focável durante a entrada; quem impede a segunda é o handleSubmit.
              <Button key="entrar" type="submit" aria-disabled={entrar.indisponivel || undefined}>
                {entrar.texto}
              </Button>
            )}
          </form>

          <div className="login-demo">
            <p className="login-demo-title">{t('Contas de demonstração')}</p>

            <div className="login-demo-options">
              <button
                type="button"
                className={`login-demo-card ${contaEscolhida === 'morador' ? 'is-selected' : ''}`}
                aria-pressed={contaEscolhida === 'morador'}
                onClick={() => escolherConta('morador')}
              >
                <div className="login-demo-card-heading">
                  <UserRound size={16} aria-hidden="true" />
                  <strong>{CONTAS.morador.nome}</strong>
                </div>
                <span>{CONTAS.morador.email}</span>
              </button>

              <button
                type="button"
                className={`login-demo-card ${contaEscolhida === 'sindico' ? 'is-selected' : ''}`}
                aria-pressed={contaEscolhida === 'sindico'}
                onClick={() => escolherConta('sindico')}
              >
                <div className="login-demo-card-heading">
                  <Building2 size={16} aria-hidden="true" />
                  <strong>{CONTAS.sindico.nome}</strong>
                </div>
                <span>{CONTAS.sindico.email}</span>
              </button>
            </div>

            <p className="login-demo-notice" role="status">{aviso}</p>
          </div>
        </div>
      </section>

      <aside className="login-visual">
        <img
          src={hero}
          alt=""
          className="login-hero"
        />

        <div className="login-visual-text">
          <p>{t('Tudo começa')}<br />{t('com um relato.')}</p>
        </div>
      </aside>
    </main>
  )
}

export default Login
