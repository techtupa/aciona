
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import RotaProtegida from './components/RotaProtegida'
import Login from './pages/Login'
import Home from './pages/Home'
import NovaOcorrencia from './pages/NovaOcorrencia'
import FilaOcorrencias from './pages/FilaOcorrencias'
import DetalheOcorrencia from './pages/DetalheOcorrencia'
import Responsaveis from './pages/Responsaveis'

function App() {
  return (
    <BrowserRouter>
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
          path="/ocorrencias/:numero"
          element={<RotaProtegida><DetalheOcorrencia /></RotaProtegida>}
        />
        <Route
          path="/responsaveis"
          element={<RotaProtegida><Responsaveis /></RotaProtegida>}
        />
      </Routes>
    </BrowserRouter>
  )
}

export default App
