/**
 * Entrypoint de migration para a imagem de producao.
 *
 * Existe porque a imagem da API nao carrega mais `node_modules` (ADR-023): sem
 * pnpm e sem `drizzle-kit` dentro do container, o comando de migration
 * documentado no Dockerfile deixaria de existir. O trabalho em si vive em
 * `@chesslab/database` (`runMigrations`); aqui so montamos o processo —
 * configuracao, conexao, codigo de saida.
 */
import { closeDb, createDb, runMigrations } from '@chesslab/database';
import { loadConfig } from './config.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createDb(config.DATABASE_URL);

  try {
    await runMigrations(db, config.MIGRATIONS_DIR);
    console.log(`Migrations applied from ${config.MIGRATIONS_DIR}`);
  } finally {
    await closeDb(db);
  }
}

main().catch((err: unknown) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
