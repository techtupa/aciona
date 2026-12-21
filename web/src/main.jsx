import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { idioma } from './i18n/idioma.js'
import App from './App.jsx'

document.documentElement.lang = idioma
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
