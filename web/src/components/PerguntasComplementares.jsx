import { t } from '../i18n/idioma.js'

import Textarea from './Textarea'
import { LIMITE_RESPOSTA, MAX_PERGUNTAS } from '../ocorrencias/perguntas'
import './PerguntasComplementares.css'

function PerguntasComplementares({
    perguntas = [],
    respostas = {},
    erros = {},
    erroGeral = '',
    readOnly = false,
    titleRef,
    onRespostaChange,
}) {
    if (!Array.isArray(perguntas) || perguntas.length === 0) {
        return null
    }

    return (
        <section
            className="complementary-questions"
            aria-labelledby="complementary-questions-title"
        >
            <div className="complementary-questions__header">
                <h3
                    id="complementary-questions-title"
                    ref={titleRef}
                    tabIndex={titleRef ? -1 : undefined}
                >
                    {t('Perguntas complementares')}
                </h3>

                <p>
                    {t('Se quiser, responda antes de enviar.')}
                </p>
            </div>

            <div className="complementary-questions__list">
                {perguntas.slice(0, MAX_PERGUNTAS).map((pergunta) => (
                    <div
                        className="complementary-questions__item"
                        key={pergunta.id}
                    >
                        <Textarea
                            label={pergunta.texto}
                            id={`resposta-${pergunta.id}`}
                            name={`resposta-${pergunta.id}`}
                            placeholder={t('Escreva sua resposta (opcional)')}
                            value={respostas[pergunta.id] ?? ''}
                            onChange={(event) => {
                                onRespostaChange?.(pergunta.id, event.target.value)
                            }}
                            maxLength={LIMITE_RESPOSTA}
                            readOnly={readOnly}
                            error={erros[pergunta.id]}
                            rows={2}
                        />
                    </div>
                ))}
            </div>

            {erroGeral && (
                <p className="complementary-questions__error" role="alert">
                    {erroGeral}
                </p>
            )}
        </section>
    )
}

export default PerguntasComplementares
