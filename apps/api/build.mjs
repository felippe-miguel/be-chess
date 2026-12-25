/**
 * Bundle de producao da API (ADR-023).
 *
 * Gera `dist/server.mjs`, `dist/migrate.mjs` e `dist/admin.mjs` como arquivos unicos e
 * autocontidos, para que a imagem nao precise de `node_modules`, pnpm nem do
 * toolchain do TypeScript em runtime.
 *
 * Isto e um script, e nao um `esbuild ...` direto no `package.json`, por causa
 * do banner: ele carrega aspas simples dentro de aspas duplas, e o mesmo
 * comando teria de sobreviver ao `sh` do Docker e ao `cmd` do Windows com
 * regras de escape diferentes.
 */
import { build } from 'esbuild';

/**
 * O output ESM do esbuild substitui `require` por um stub que lanca. O
 * `avvio` — carregador de plugins do Fastify — chama `require('node:events')`
 * dinamicamente, entao sem este banner o servidor morre no primeiro
 * `Fastify()`. Reinjetar um `require` real resolve para todo o grafo.
 */
const banner =
  "import { createRequire as __nodeCreateRequire } from 'node:module';\n" +
  'const require = __nodeCreateRequire(import.meta.url);';

await build({
  entryPoints: ['src/server.ts', 'src/migrate.ts', 'src/admin.ts'],
  outdir: 'dist',
  // `.mjs`, e nao `.js`: a imagem de producao copia so o `dist/`, sem
  // `package.json` ao lado, e sem o `"type": "module"` de la o Node trataria
  // um `.js` como CommonJS e morreria no primeiro `import` do bundle.
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  banner: { js: banner },
  logLevel: 'info',
});
