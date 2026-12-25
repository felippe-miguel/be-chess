import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // Default 3100, e nao 3000, pelo mesmo motivo do `API_PORT` do compose: a
  // 3000 ja e usada por outro projeto nesta maquina (um container publica
  // 127.0.0.1:3000), e no Windows um bind em 127.0.0.1 tem precedencia sobre
  // o nosso 0.0.0.0 — o processo subia sem erro e as requisicoes iam para o
  // outro projeto. Dentro do compose o `PORT: 3000` do ambiente sobrepoe este
  // default, entao o nginx continua falando com `api:3000`.
  PORT: z.coerce.number().int().positive().default(3100),
  HOST: z.string().min(1).default('0.0.0.0'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  // `invite`: cadastro so com convite (ADR-051).
  REGISTRATION: z.enum(['open', 'invite']).default('open'),
  // Endereco que o navegador usa; so a CLI de admin monta links com ele.
  PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  // Quantos proxies a frente acrescentam X-Forwarded-For; 0 ignora o cabecalho.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  // Default aponta para a porta que o docker compose expoe no host (5433),
  // para que `pnpm dev` funcione sem `.env`.
  DATABASE_URL: z
    .string()
    .url()
    .default('postgresql://chesslab:chesslab@localhost:5433/chesslab'),
  // Usado so pelo `migrate.ts`. E relativo ao diretorio de trabalho do
  // processo: na imagem a WORKDIR e `/app` e as migrations ficam em
  // `/app/infrastructure/migrations`, entao o default vale nos dois lados
  // desde que o comando rode da raiz do repositorio (ou da imagem).
  MIGRATIONS_DIR: z.string().min(1).default('infrastructure/migrations'),
  // Reportada pelo `/health`. O build da imagem injeta a versao do manifesto
  // aqui; em dev o default basta, porque o manifesto tambem marca `0.0.0`.
  API_VERSION: z.string().min(1).default('0.0.0'),
});

export type Config = Readonly<z.infer<typeof envSchema>>;

/**
 * Parses `process.env` against the schema above.
 *
 * This is a pure function (no `process.exit`) so it stays safe to call from
 * tests. `loadConfig` below is the side-effecting entry point used by the
 * actual process.
 */
export function parseConfig(env: NodeJS.ProcessEnv): z.ZodSafeParseResult<Config> {
  return envSchema.safeParse(env);
}

/**
 * Parses `process.env`, and on failure prints a human-readable message and
 * exits the process. Only call this from the real server entry point
 * (`server.ts`) — never from `app.ts` or test files, so importing those
 * modules never has the side effect of killing the process.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = parseConfig(env);
  if (!result.success) {
    console.error('Invalid environment configuration:');
    console.error(z.prettifyError(result.error));
    process.exit(1);
  }
  return result.data;
}
