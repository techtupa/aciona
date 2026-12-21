// A escolha é por chamada. Nunca incorporar cabeçalhos ou texto do usuário às instruções.
export function instruirIdioma(sistema, idioma) {
  if (idioma !== 'en') return sistema;
  return sistema + '\n\nWrite all user-facing text in English, even when the source report is in another language. '
    + 'Preserve JSON keys, enum values, category slugs and reference numbers exactly.';
}
