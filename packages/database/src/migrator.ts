/**
 * Aplicacao das migrations ja geradas.
 *
 * Mora aqui, e nao em `apps/api`, porque `drizzle-orm` e dependencia deste
 * pacote: a fronteira do ADR-007 mantem Drizzle e SQL na camada de
 * persistencia, e a API fala so com este contrato.
 *
 * Nao gera migration nenhuma — isso continua sendo `pnpm db:generate`, via
 * `drizzle-kit`, na maquina de quem desenvolve. Aqui so aplicamos os arquivos
 * `.sql` que ja estao versionados, que e a unica metade do trabalho que
 * precisa existir em producao.
 */
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import type { Database } from './client.js';

/** Aplica as migrations pendentes encontradas em `migrationsFolder`. */
export function runMigrations(db: Database, migrationsFolder: string): Promise<void> {
  return migrate(db, { migrationsFolder });
}
