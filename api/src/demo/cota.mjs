import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

const calendario = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });

// Reserva antes do envio. Cada tentativa, até um timeout, consome sua vaga.
// A transação é curta e nunca fica aberta enquanto a OpenAI responde.
export function reservar(arquivo, id, custo, agora = Date.now()) {
  const db = new DatabaseSync(arquivo);
  try {
    const dia = calendario.format(agora);
    const hash = createHash('sha256').update(id).digest('hex');
    db.exec(`CREATE TABLE IF NOT EXISTS reservas (
      hash TEXT PRIMARY KEY, dia TEXT NOT NULL, instante INTEGER NOT NULL, custo INTEGER NOT NULL
    ); BEGIN IMMEDIATE`);
    db.prepare('DELETE FROM reservas WHERE dia < ? AND instante <= ?').run(dia, agora - 60000);
    if (db.prepare('SELECT 1 FROM reservas WHERE hash = ?').get(hash)) return 409;
    const uso = db.prepare(`SELECT
      coalesce(sum(custo) FILTER (WHERE dia = ?), 0) AS hoje,
      coalesce(sum(custo) FILTER (WHERE instante > ?), 0) AS minuto FROM reservas`).get(dia, agora - 60000);
    if (uso.hoje + custo > 60 || uso.minuto + custo > 12) return 429;
    db.prepare('INSERT INTO reservas VALUES (?, ?, ?, ?)').run(hash, dia, agora, custo);
    db.exec('COMMIT');
    return 200;
  } finally {
    db.close();
  }
}
