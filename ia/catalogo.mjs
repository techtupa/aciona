// ORB-87: catálogo de categorias usado só na avaliação dos modelos.
// A fonte da verdade é a tabela `categorias` (migração 20261117181303_criar_categorias.sql).
// O teste `catalogo.test.mjs` confere esta lista contra a migração, para as duas não se separarem.
// Na API (etapa 2) o catálogo vem do banco e este arquivo sai.
export const CATEGORIAS = [
  { slug: 'eletrica', nome: 'Elétrica e iluminação' },
  { slug: 'hidraulica', nome: 'Vazamentos e hidráulica' },
  { slug: 'elevador', nome: 'Elevadores' },
  { slug: 'estrutura', nome: 'Estrutura (trincas e infiltração)' },
  { slug: 'gas', nome: 'Gás' },
  { slug: 'portaria', nome: 'Portaria e acesso' },
  { slug: 'seguranca', nome: 'Segurança e câmeras' },
  { slug: 'limpeza', nome: 'Limpeza e lixo' },
  { slug: 'barulho', nome: 'Barulho e convivência' },
  { slug: 'garagem', nome: 'Garagem e vagas' },
  { slug: 'lazer', nome: 'Áreas de lazer' },
  { slug: 'jardim', nome: 'Jardinagem' },
  { slug: 'outros', nome: 'Outros' },
];

// ORB-119: peso de prioridade de cada categoria, só para a avaliação da prioridade (ia/avaliar-prioridade.mjs).
// A fonte da verdade é a coluna `categorias.peso_prioridade` (20261206163125_peso_prioridade.sql), e o
// `catalogo.test.mjs` confere esta lista contra a migração. Na API, o peso vem do banco.
export const PESOS_PRIORIDADE = {
  eletrica: 2,
  hidraulica: 1,
  elevador: 1,
  estrutura: 2,
  gas: 2,
  portaria: 1,
  seguranca: 2,
  limpeza: 0,
  barulho: 0,
  garagem: 1,
  lazer: 0,
  jardim: 0,
  outros: 0,
};
