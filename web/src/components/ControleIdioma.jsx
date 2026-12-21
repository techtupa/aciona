import { idioma, escolherIdioma } from '../i18n/idioma'
import './ControleIdioma.css'

function ControleIdioma({ children }) {
  return (
    <div className="idioma">
      {children}
      <div className="idioma__opcoes" role="group" aria-label={idioma === 'en' ? 'Language' : 'Idioma'}>
        {['en', 'pt-BR'].map(lang => (
          <button key={lang} lang={lang} type="button" aria-pressed={lang === idioma}
            onClick={() => escolherIdioma(lang)}>
            {lang === 'en' ? 'English' : 'Português'}
          </button>
        ))}
      </div>
    </div>
  )
}

export default ControleIdioma
