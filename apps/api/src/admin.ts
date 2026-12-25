/** Entrypoint da CLI de administracao no bundle: `node dist/admin.mjs ...`. */
import { closeDb, createDb, DrizzleGameRepository } from '@chesslab/database';

import { runAdmin } from './admin-commands.js';
import { loadConfig } from './config.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createDb(config.DATABASE_URL);

  try {
    console.log(
      await runAdmin(
        process.argv.slice(2),
        new DrizzleGameRepository(db),
        config.PUBLIC_URL,
      ),
    );
  } finally {
    await closeDb(db);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
