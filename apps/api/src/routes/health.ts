import type { FastifyPluginAsync } from 'fastify';

export interface HealthRoutesOptions {
  /**
   * Versao reportada pelo endpoint. Vem da configuracao (`API_VERSION`) em vez
   * de ser lida do `package.json` em runtime: a imagem de producao roda um
   * bundle sem manifesto ao lado (ADR-023), entao qualquer leitura por caminho
   * relativo quebraria la — e so la, o que e o pior lugar para descobrir.
   */
  version: string;
}

interface HealthResponse {
  status: 'ok';
  uptime: number;
  version: string;
}

const healthResponseSchema = {
  200: {
    type: 'object',
    required: ['status', 'uptime', 'version'],
    properties: {
      status: { type: 'string', const: 'ok' },
      uptime: { type: 'number' },
      version: { type: 'string' },
    },
    additionalProperties: false,
  },
};

export const healthRoutes: FastifyPluginAsync<HealthRoutesOptions> = async (
  fastify,
  options,
) => {
  fastify.get(
    '/health',
    {
      schema: {
        response: healthResponseSchema,
      },
    },
    async (): Promise<HealthResponse> => {
      return {
        status: 'ok',
        uptime: process.uptime(),
        version: options.version,
      };
    },
  );
};
