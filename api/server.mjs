import { createServer } from 'node:http';
import { rotaAreas } from './src/areas/rotas.mjs';
import { rotaMeusCondominios } from './src/condominios/rotas.mjs';
import { port } from './src/config.mjs';
import { criarRoteador } from './src/http/roteador.mjs';
import { rotaOcorrencias } from './src/ocorrencias/rotas.mjs';
import { rotaSaude } from './src/saude/rotas.mjs';

const server = createServer(criarRoteador([rotaSaude, rotaMeusCondominios, rotaAreas, rotaOcorrencias]));

server.listen(port, '0.0.0.0', () => {
  console.log(`Aciona API listening on port ${port}`);
});
