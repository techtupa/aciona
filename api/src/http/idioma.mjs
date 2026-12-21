// Apenas dois valores conhecidos chegam às instruções da IA.
export function idiomaDoPedido(request) {
  const [primeiro] = (request.headers['accept-language'] ?? '').split(',', 1);
  const [idioma, peso] = primeiro.toLowerCase().split(';');
  if (peso && /^q\s*=\s*0(?:\.0+)?$/.test(peso.trim())) return 'pt-BR';
  return /^en(?:-[a-z]{2})?$/.test(idioma.trim()) ? 'en' : 'pt-BR';
}
