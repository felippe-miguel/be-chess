import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import {
  closeDb,
  createDb,
  DrizzleGameRepository,
  type AccountRepository,
  type GameRepository,
} from '@chesslab/database';
import { healthRoutes } from './routes/health.js';
import { gameRoutes } from './routes/games.js';
import { onlineRoutes } from './routes/online.js';
import { authRoutes } from './routes/auth.js';
import { meRoutes } from './routes/me.js';
import { playerRoutes } from './routes/players.js';
import { GameHub } from './game-hub.js';
import { loadConfig } from './config.js';

interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
  };
}

export interface BuildAppOptions {
  /**
   * Repositorio injetado (ADR-014). Quando ausente, `buildApp` cria sua
   * propria conexao com o Postgres via `createDb` e a encerra no `onClose`
   * do Fastify. Os testes injetam `InMemoryGameRepository` para nunca
   * depender de um Postgres rodando.
   */
  repository?: GameRepository & AccountRepository;
}

function resolveLoggerOptions(nodeEnv: string): boolean | Record<string, unknown> {
  if (nodeEnv === 'test') {
    return false;
  }
  if (nodeEnv === 'development') {
    return {
      transport: {
        target: 'pino-pretty',
        options: {
          translateTime: 'HH:MM:ss Z',
          ignore: 'pid,hostname',
        },
      },
    };
  }
  return true;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const config = loadConfig();

  const app = Fastify({
    logger: resolveLoggerOptions(config.NODE_ENV),
    // Funcao, e nao o numero: o Fastify 5 recusa todo mundo com `trustProxy: n`.
    // Com 0, nenhum salto e confiavel.
    trustProxy: (_address: string, hop: number) => hop < config.TRUST_PROXY_HOPS,
  });

  await app.register(cors, {
    origin: config.CORS_ORIGIN,
  });

  let repository = options.repository;
  if (repository === undefined) {
    const db = createDb(config.DATABASE_URL);
    repository = new DrizzleGameRepository(db);
    app.addHook('onClose', async () => {
      await closeDb(db);
    });
  }

  // `setErrorHandler`/`setNotFoundHandler` precisam vir ANTES do registro das
  // rotas: o Fastify resolve o error handler de uma rota a partir do contexto
  // vigente no momento em que ela e declarada, nao dinamicamente a cada
  // requisicao — handlers definidos depois de uma rota ja registrada nunca
  // valem para ela.
  app.setErrorHandler<FastifyError>((error, _request, reply) => {
    const statusCode = error.statusCode ?? 500;

    if (statusCode >= 500) {
      app.log.error(error);
      const message =
        config.NODE_ENV === 'production' ? 'Internal Server Error' : error.message;
      const body: ErrorEnvelope = {
        error: { code: 'INTERNAL_SERVER_ERROR', message },
      };
      reply.status(statusCode).send(body);
      return;
    }

    const body: ErrorEnvelope = {
      error: { code: error.code ?? 'BAD_REQUEST', message: error.message },
    };
    reply.status(statusCode).send(body);
  });

  app.setNotFoundHandler((request, reply) => {
    const body: ErrorEnvelope = {
      error: {
        code: 'NOT_FOUND',
        message: `Route ${request.method} ${request.url} not found`,
      },
    };
    reply.status(404).send(body);
  });

  await app.register(healthRoutes, { prefix: '/api/v1', version: config.API_VERSION });
  await app.register(authRoutes, {
    prefix: '/api/v1',
    repository,
    registration: config.REGISTRATION,
  });
  await app.register(meRoutes, { prefix: '/api/v1', repository });
  await app.register(playerRoutes, { prefix: '/api/v1', repository });
  const hub = new GameHub();
  // As conexoes de eventos nao terminam sozinhas e travariam o `close`.
  app.addHook('preClose', async () => hub.closeAll());
  await app.register(gameRoutes, { prefix: '/api/v1', repository, hub });
  await app.register(onlineRoutes, { prefix: '/api/v1', repository, hub });

  return app;
}
