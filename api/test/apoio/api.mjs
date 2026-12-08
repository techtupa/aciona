import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { iniciarSupabaseFalso } from './supabase-falso.mjs';

export const ORIGEM = 'https://aciona.teste';
export const CHAVE = 'sb_publishable_ficticia';
export const TOKEN = 'token-da-pessoa';
export const REVISAO = 'revisao-de-teste';

const SERVIDOR = fileURLToPath(new URL('../../server.mjs', import.meta.url));

async function portaLivre() {
  const sonda = createServer().listen(0, '0.0.0.0');
  await once(sonda, 'listening');
  const { port } = sonda.address();
  sonda.close();
  await once(sonda, 'close');
  return port;
}

// Sobe o server.mjs como processo filho, só com as variáveis de ambiente informadas.
export async function iniciarApi(ambiente = {}) {
  const porta = await portaLivre();
  const processo = spawn(process.execPath, [SERVIDOR], {
    env: { PORT: String(porta), ...ambiente },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const matar = () => processo.kill();
  process.on('exit', matar);
  const saiu = once(processo, 'exit');
  let saida = '';
  processo.stderr.setEncoding('utf8').on('data', (texto) => { saida += texto; });

  await new Promise((resolve, reject) => {
    const prazo = setTimeout(() => {
      matar();
      reject(new Error(`A API não subiu em 10 s:\n${saida}`));
    }, 10000);
    processo.stdout.setEncoding('utf8').on('data', (texto) => {
      saida += texto;
      if (saida.includes(`listening on port ${porta}`)) {
        clearTimeout(prazo);
        resolve();
      }
    });
    saiu.then(([codigo]) => {
      clearTimeout(prazo);
      reject(new Error(`A API encerrou ao subir (código ${codigo}):\n${saida}`));
    });
  });

  return {
    porta,
    // O que a API escreveu no stdout e no stderr até agora (ex.: a telemetria da IA).
    lerSaida: () => saida,
    // Por padrão o pedido sai como o do navegador logado: origem permitida e token. null omite o item.
    pedir(caminho, { token = TOKEN, origem = ORIGEM, headers = {}, ...opcoes } = {}) {
      return fetch(`http://127.0.0.1:${porta}${caminho}`, {
        signal: AbortSignal.timeout(12000),
        ...opcoes,
        headers: {
          ...(origem ? { Origin: origem } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
      });
    },
    async encerrar() {
      matar();
      await saiu;
      process.off('exit', matar);
    },
  };
}

// A API configurada para falar com um Supabase falso. ambiente acrescenta variáveis (ex.: as da IA).
export async function iniciarCenario(ambiente = {}) {
  const supabase = await iniciarSupabaseFalso();
  const api = await iniciarApi({
    SUPABASE_URL: supabase.url,
    SUPABASE_PUBLISHABLE_KEY: CHAVE,
    ALLOWED_ORIGIN: ORIGEM,
    ACIONA_REVISION: REVISAO,
    ...ambiente,
  });
  return {
    supabase,
    api,
    async encerrar() {
      await api.encerrar();
      await supabase.encerrar();
    },
  };
}
