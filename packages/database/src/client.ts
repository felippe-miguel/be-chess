/**
 * Fabrica do cliente de banco de dados.
 *
 * Sem singleton e sem leitura de `process.env` aqui: a connection string e
 * responsabilidade de quem chama (tipicamente a configuracao da API),
 * para manter este pacote testavel e livre de efeito colateral no import.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

/** Instancia do Drizzle ja tipada com o schema deste pacote. */
export type Database = ReturnType<typeof createDb>;

/** Cria uma instancia do Drizzle a partir de uma connection string do Postgres. */
export function createDb(connectionString: string) {
  const client = postgres(connectionString);
  return drizzle(client, { schema });
}

/**
 * Encerra a conexao subjacente a uma instancia criada por `createDb`, para
 * uso no shutdown gracioso da API. Recebe a propria `Database` (nao o client
 * postgres.js separadamente) porque o driver postgres-js do Drizzle expoe o
 * client em `db.$client` — assim quem chama `createDb` so precisa guardar
 * uma referencia, nao duas.
 */
export function closeDb(db: Database): Promise<void> {
  return db.$client.end();
}
