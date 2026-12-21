import { createServer } from 'node:http';
import {
  rotaAnalisarAgrupamento, rotaConfirmacaoAgrupamento, rotaIncidentes, rotaRejeicaoAgrupamento, rotaSugestoesAgrupamento,
} from './src/agrupamento/rotas.mjs';
import { rotaAreas } from './src/areas/rotas.mjs';
import {
  rotaMeusCondominios, rotaPessoasElegiveis, rotaResponsaveis, rotaResponsavelDaArea,
} from './src/condominios/rotas.mjs';
import { rotaDemo } from './src/demo/rotas.mjs';
import { port } from './src/config.mjs';
import { criarRoteador } from './src/http/roteador.mjs';
import {
  rotaCategoria, rotaConclusao, rotaDetalhe, rotaEncaminhamento, rotaOcorrencias, rotaPrioridade,
  rotaSugestaoCategoria, rotaSugestaoPerguntas, rotaSugestaoPrioridade,
} from './src/ocorrencias/rotas.mjs';
import { rotaPerfil } from './src/perfis/rotas.mjs';
import { rotaSaude } from './src/saude/rotas.mjs';

const server = createServer(criarRoteador([
  rotaDemo, rotaSaude, rotaMeusCondominios, rotaPerfil, rotaPessoasElegiveis, rotaResponsaveis, rotaResponsavelDaArea, rotaAreas,
  rotaOcorrencias, rotaSugestaoPerguntas, rotaSugestaoCategoria, rotaSugestaoPrioridade, rotaPrioridade, rotaCategoria,
  rotaDetalhe, rotaEncaminhamento, rotaConclusao, rotaSugestoesAgrupamento, rotaAnalisarAgrupamento,
  rotaConfirmacaoAgrupamento, rotaRejeicaoAgrupamento, rotaIncidentes,
]));

server.listen(port, '0.0.0.0', () => {
  console.log(`Aciona API listening on port ${port}`);
});
