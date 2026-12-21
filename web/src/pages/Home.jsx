import { t } from '../i18n/idioma.js'

function Home() {
  return (
    <main>
      <h1>Aciona</h1>
      <p>{t('Plataforma de gestão de ocorrências condominiais.')}</p>
      <p>{t('Prévia simplificada da página inicial')}</p>
    </main>
  )
}

export default Home
