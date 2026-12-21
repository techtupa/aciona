import { reservar } from './cota.mjs';
import * as perguntas from '../ocorrencias/sugestao-perguntas.mjs';
import * as categoria from '../ocorrencias/sugestao-categoria.mjs';
import * as prioridade from '../ocorrencias/sugestao-prioridade.mjs';

// Mesmas opções que o síndico pode confirmar e corrigir na demonstração.
const categorias = [
  { slug: 'hidraulica', nome: 'Vazamentos e hidráulica' },
  { slug: 'eletrica', nome: 'Elétrica e iluminação' },
  { slug: 'outros', nome: 'Outros' },
];
const texto = (valor, max) => typeof valor === 'string' && valor.trim().length > 0 && valor.length <= max;
const campos = ['id', 'etapa', 'local', 'descricao', 'complementos'];

function valido(dados) {
  if (!dados || Object.keys(dados).some(k => !campos.includes(k))) return false;
  const { id, etapa, local, descricao, complementos = [] } = dados;
  return typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
    && ['perguntas','triagem'].includes(etapa) && texto(local,120) && texto(descricao,2000)
    && Array.isArray(complementos) && complementos.length <= (etapa === 'triagem' ? 2 : 0)
    && complementos.every(c => c && Object.keys(c).length === 2 && texto(c.pergunta,160) && texto(c.resposta,500));
}

export async function avaliar({ arquivo, origem, ia }, solicitante, dados, idioma) {
  if (!origem || solicitante !== origem) return { status: 403 };
  if (!valido(dados)) return { status: 400 };
  if (!arquivo || !ia.ativa) return { status: 503 };

  const perguntar = dados.etapa === 'perguntas';
  try {
    const status = reservar(arquivo, dados.id, perguntar ? 1 : 2);
    if (status !== 200) return { status };
    async function consultar(modulo) {
      const resposta = await ia.completar({
        mensagens: modulo.montarMensagens({ ...dados, categorias }, idioma),
        formato: modulo.formatoResposta(categorias),
      });
      if (resposta.status !== 'ok') return null;
      const validada = modulo.validarResposta(resposta.conteudo, categorias);
      return validada.ok ? validada : null;
    }
    if (perguntar) {
      const lista = await consultar(perguntas);
      if (!lista) return { status: 503 };
      return { status: 200, dados: { perguntas: lista.perguntas } };
    }
    const [cat, nivel] = await Promise.all([consultar(categoria), consultar(prioridade)]);
    if (!cat || !nivel) return { status: 503 };
    return { status: 200, dados: { categoria: cat, prioridade: nivel } };
  } catch {
    // Falha fechada inclusive se o volume estiver indisponível.
    return { status: 503 };
  }
}
