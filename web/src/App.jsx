
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import RotaProtegida from './components/RotaProtegida'
import Login from './pages/Login'
import Home from './pages/Home'
import NovaOcorrencia from './pages/NovaOcorrencia'
import FilaOcorrencias from './pages/FilaOcorrencias'
import MinhasOcorrencias from './pages/MinhasOcorrencias'
import DetalheMinhaOcorrencia from './pages/DetalheMinhaOcorrencia'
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
    </BrowserRouter>
  )
}

export default App
