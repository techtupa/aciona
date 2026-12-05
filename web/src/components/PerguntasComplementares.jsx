import Textarea from './Textarea'
import './PerguntasComplementares.css'

function PerguntasComplementares({
    perguntas = [],
    respostas = {},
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
                <h3 id="complementary-questions-title">
                    Podemos entender um pouquinho melhor?
                </h3>

                <p>
                    Suas respostas são opcionais e podem ajudar a administração
                    a compreender melhor o ocorrido.
                </p>
            </div>

            <div className="complementary-questions__list">
                {perguntas.slice(0, 2).map((pergunta, indice) => (
                    <div
                        className="complementary-questions__item"
                        key={indice}
                    >
                        <Textarea
                            label={pergunta}
                            id={`resposta-${indice}`}
                            name={`resposta-${indice}`}
                            placeholder="Escreva sua resposta (opcional)"
                            value={respostas[indice] ?? ''}
                            onChange={(event) => {
                                onRespostaChange?.(indice, event.target.value)
                            }}
                            rows={2}
                            maxLength={500}
                        />
                    </div>
                ))}
            </div>

            <p className="complementary-questions__hint">
                Você também pode enviar a ocorrência sem responder.
            </p>
        </section>
    )
}

export default PerguntasComplementares
