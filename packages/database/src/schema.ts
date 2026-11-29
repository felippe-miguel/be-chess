/**
 * Schema Drizzle do banco de partidas.
 *
 * Enums de dominio sao modelados como `text` com check constraint, nao
 * `pgEnum` — alterar os valores aceitos nao exige migration de tipo do
 * Postgres, so troca a check. O tipo TS exato vem de `.$type<...>()`.
 */
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  Color,
  Fen,
  GameOutcome,
  GameOverReason,
  San,
  Uci,
} from '@chesslab/chess-core';

/**
 * Jogador local, identificado por um UUID gerado no cliente (ADR-011).
 *
 * `id` nao tem default no banco: e o cliente quem gera o UUID na primeira
 * visita e o envia em toda requisicao, entao a API faz upsert usando esse id
 * — gerar aqui seria descartado a cada upsert. Sem autenticacao nesta fase:
 * o id identifica, nao autentica.
 */
export const players = pgTable('players', {
  id: uuid('id').primaryKey(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Uma partida, seja contra outro humano (hot-seat) ou contra o Stockfish
 * (ADR-013) — um unico modelo evita duplicar listagem, import/export e o
 * caminho de analise da Fase 3 para um metadado de poucas colunas.
 */
export const games = pgTable(
  'games',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    opponentType: text('opponent_type').notNull().$type<'human' | 'engine'>(),
    /**
     * Cor que o DONO da partida joga. Null no hot-seat, onde o dono joga os
     * dois lados e a nocao de "cor do jogador" nao se aplica.
     */
    playerColor: text('player_color').$type<Color>(),
    /**
     * Preenchidas apenas quando `opponentType = 'engine'` (ADR-013). A
     * coerencia entre essas colunas e `opponentType` e invariante do futuro
     * `game-domain`, nao do schema — por isso nao ha check cruzada aqui.
     */
    engineName: text('engine_name'),
    engineElo: integer('engine_elo'),
    engineLevel: text('engine_level'),
    initialFen: text('initial_fen').notNull().$type<Fen>(),
    /**
     * Cache do FEN corrente (ADR-012) para evitar replay do historico a cada
     * lance. A fonte de verdade permanece em `game_moves`; divergencia entre
     * este cache e o replay e bug, nao estado valido.
     */
    currentFen: text('current_fen').notNull().$type<Fen>(),
    status: text('status')
      .notNull()
      .$type<'in_progress' | 'finished' | 'abandoned'>()
      .default('in_progress'),
    result: text('result').$type<GameOutcome>(),
    resultReason: text('result_reason').$type<GameOverReason>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('games_player_id_idx').on(table.playerId),
    check('games_opponent_type_check', sql`${table.opponentType} in ('human', 'engine')`),
    check('games_player_color_check', sql`${table.playerColor} in ('w', 'b')`),
    check(
      'games_status_check',
      sql`${table.status} in ('in_progress', 'finished', 'abandoned')`,
    ),
    check('games_result_check', sql`${table.result} in ('1-0', '0-1', '1/2-1/2')`),
    check(
      'games_result_reason_check',
      sql`${table.resultReason} in ('checkmate', 'stalemate', 'insufficient_material', 'threefold_repetition', 'fifty_move_rule')`,
    ),
  ],
);

/**
 * Sequencia de lances de uma partida — a fonte de verdade do ADR-012. A
 * unique `(game_id, ply)` e o que protege o invariante: sem buraco, sem
 * duplicata, qualquer posicao reconstruivel a partir daqui.
 */
export const gameMoves = pgTable(
  'game_moves',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    /** AppliedMove.ply do chess-core comeca em 1, nunca 0. */
    ply: integer('ply').notNull(),
    uci: text('uci').notNull().$type<Uci>(),
    san: text('san').notNull().$type<San>(),
    fenBefore: text('fen_before').notNull().$type<Fen>(),
    fenAfter: text('fen_after').notNull().$type<Fen>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('game_moves_game_id_ply_idx').on(table.gameId, table.ply),
    index('game_moves_game_id_idx').on(table.gameId),
    check('game_moves_ply_check', sql`${table.ply} > 0`),
  ],
);

export type Player = typeof players.$inferSelect;
export type NewPlayer = typeof players.$inferInsert;

export type Game = typeof games.$inferSelect;
export type NewGame = typeof games.$inferInsert;

export type GameMove = typeof gameMoves.$inferSelect;
export type NewGameMove = typeof gameMoves.$inferInsert;
