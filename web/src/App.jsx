
import { BrowserRouter, HashRouter, Routes, Route } from 'react-router-dom'
import RotaProtegida from './components/RotaProtegida'
import Login from './pages/Login'
import Home from './pages/Home'
import NovaOcorrencia from './pages/NovaOcorrencia'
import FilaOcorrencias from './pages/FilaOcorrencias'
import MinhasOcorrencias from './pages/MinhasOcorrencias'
import DetalheMinhaOcorrencia from './pages/DetalheMinhaOcorrencia'
import DetalheOcorrencia from './pages/DetalheOcorrencia'
import Responsaveis from './pages/Responsaveis'

import ControleIdioma from './components/ControleIdioma'
import { demonstracao } from './i18n/idioma'

const Router = demonstracao ? HashRouter : BrowserRouter

function App() {
  return (
    <Router>
      <ControleIdioma />
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/login" element={<Login />} />
        <Route path="/home" element={<Home />} />
        <Route
          path="/ocorrencias/nova"
          element={<RotaProtegida><NovaOcorrencia /></RotaProtegida>}
        />
        <Route
          path="/ocorrencias/fila"
          element={<RotaProtegida><FilaOcorrencias /></RotaProtegida>}
        />
        <Route
          path="/ocorrencias/minhas"
          element={<RotaProtegida><MinhasOcorrencias /></RotaProtegida>}
        />
        <Route
          path="/ocorrencias/minhas/:numero"
          element={<RotaProtegida><DetalheMinhaOcorrencia /></RotaProtegida>}
        />
        <Route
          path="/ocorrencias/:numero"
          element={<RotaProtegida><DetalheOcorrencia /></RotaProtegida>}
        />
        <Route
          path="/responsaveis"
          element={<RotaProtegida><Responsaveis /></RotaProtegida>}
        />
      </Routes>
    </Router>
  )
}

export default App
