import { t } from '../i18n/idioma.js'
import { useEffect, useRef } from 'react'
import Button from './Button'
import FeedbackMessage from './FeedbackMessage'
import {
  TEXTOS_ACESSO_CONDOMINIO,
  formatarNomeCondominio,
} from '../condominios/acesso-link'
import './CondominioIndisponivel.css'

function nomeDoCondominio(item) {
  return formatarNomeCondominio(item?.nome ?? item?.name)
}

function CondominioIndisponivel({
  estado,
  escolhendo = false,
  onIniciarEscolha,
  onSelecionar,
  acaoSemOpcoes,
}) {
  const avisoTituloRef = useRef(null)
  const mostrandoEscolha = escolhendo && estado?.recuperacao === 'escolher'

  useEffect(() => {
    if (!mostrandoEscolha) {
      avisoTituloRef.current?.focus()
    }
  }, [mostrandoEscolha])

  if (mostrandoEscolha) {
    return (
      <div className="condominio-indisponivel condominio-indisponivel--escolha">
        <div className="condominio-indisponivel__opcoes">
          {estado.opcoes.map((opcao) => (
            <Button
              key={String(opcao.id)}
              type="button"
              variant="secondary"
              onClick={() => onSelecionar(String(opcao.id))}
            >
              {nomeDoCondominio(opcao)}
            </Button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="condominio-indisponivel">
      <FeedbackMessage
        variant="error"
        title={TEXTOS_ACESSO_CONDOMINIO.tituloAviso}
        titleRef={avisoTituloRef}
      >
        <p>{TEXTOS_ACESSO_CONDOMINIO.mensagemAviso}</p>
        {estado?.recuperacao === 'sem_opcoes' && (
          <p>{TEXTOS_ACESSO_CONDOMINIO.mensagemSemOpcoes}</p>
        )}
      </FeedbackMessage>

      {estado?.recuperacao === 'unico' && (
        <div className="condominio-indisponivel__acao">
          <Button
            type="button"
            variant="primary"
            onClick={() => onSelecionar(String(estado.destino.id))}
          >
            {t('Ir para o {}', nomeDoCondominio(estado.destino))}
          </Button>
        </div>
      )}

      {estado?.recuperacao === 'escolher' && (
        <div className="condominio-indisponivel__acao">
          <Button
            type="button"
            variant="primary"
            onClick={onIniciarEscolha}
          >
            {TEXTOS_ACESSO_CONDOMINIO.botaoEscolher}
          </Button>
        </div>
      )}

      {estado?.recuperacao === 'sem_opcoes' && acaoSemOpcoes && (
        <div className="condominio-indisponivel__acao">
          <Button
            type="button"
            variant="secondary"
            onClick={acaoSemOpcoes.onClick}
          >
            {acaoSemOpcoes.rotulo}
          </Button>
        </div>
      )}
    </div>
  )
}

export default CondominioIndisponivel
