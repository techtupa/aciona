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
