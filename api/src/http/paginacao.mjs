const POR_PAGINA_PADRAO = 20;
const POR_PAGINA_MAXIMO = 100;

// Lê ?pagina= e ?por_pagina= da URL. Sem eles, vale a primeira página com 20 itens.
export function lerPaginacao(parametros) {
  const numero = (nome, padrao, formato) => {
    const texto = parametros.get(nome);
    if (texto === null) return padrao;
    return formato.test(texto) ? Number(texto) : null;
  };
  const pagina = numero('pagina', 1, /^[1-9][0-9]{0,5}$/);
  const porPagina = numero('por_pagina', POR_PAGINA_PADRAO, /^[1-9][0-9]{0,2}$/);

  const campos = {};
  if (pagina === null) campos.pagina = 'Use um número inteiro a partir de 1.';
  if (porPagina === null || porPagina > POR_PAGINA_MAXIMO) {
    campos.por_pagina = `Use um número de 1 a ${POR_PAGINA_MAXIMO}.`;
  }
  if (Object.keys(campos).length > 0) return { campos };

  return { pagina, porPagina, intervalo: `&limit=${porPagina}&offset=${(pagina - 1) * porPagina}` };
}
