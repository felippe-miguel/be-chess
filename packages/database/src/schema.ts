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
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import type { Color, Fen, GameOutcome, San, Uci } from '@bechess/chess-core';
import type { GameEndReason, GameStatus, OpponentType } from '@bechess/game-domain';
import type { AnalysisAccuracy } from './repository.js';

/**
 * Jogador, com ou sem conta (ADR-039).
 *
 * `id` nao tem default no banco: as linhas anonimas da ADR-011 nasceram com o
 * UUID do cliente, e o registro reaproveita esse id para as partidas virem
 * junto. `email` e `passwordHash` sao nulos juntos numa linha anonima.
 */
export const players = pgTable(
  'players',
  {
    id: uuid('id').primaryKey(),
    displayName: text('display_name'),
    email: text('email'),
    passwordHash: text('password_hash'),
    bio: text('bio'),
    /** Nomes do jogador nos PGN importados: dizem de que lado ele jogou. */
    importNames: jsonb('import_names').$type<string[]>().notNull().default([]),
    boardTheme: text('board_theme'),
    pieceSet: text('piece_set'),
    classificationMode: text('classification_mode'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('players_email_idx').on(table.email)],
);

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

/** Em tabela propria para a imagem nunca vir junto nas consultas de jogador. */
export const playerAvatars = pgTable('player_avatars', {
  playerId: uuid('player_id')
    .primaryKey()
    .references(() => players.id, { onDelete: 'cascade' }),
  mime: text('mime').notNull(),
  data: bytea('data').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Progresso do jogador em cada item de estudo. */
export const studyProgress = pgTable(
  'study_progress',
  {
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    attempts: integer('attempts').notNull(),
    /** Primeiro acerto; nunca volta a null. */
    solvedAt: timestamp('solved_at', { withTimezone: true }),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.itemId] })],
);

/** Sessao de login (ADR-039). Guarda o hash do token: o banco nao serve de cookie. */
export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('sessions_player_id_idx').on(table.playerId)],
);

/** Convite de cadastro, de uso unico (ADR-051). So o hash; gasto, a linha some. */
export const signupInvites = pgTable('signup_invites', {
  codeHash: text('code_hash').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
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
    opponentType: text('opponent_type').notNull().$type<OpponentType>(),
    /**
     * Cor que o CRIADOR da partida joga; online, o adversario tem a outra.
     * Null no hot-seat, onde o dono joga os dois lados.
     */
    playerColor: text('player_color').$type<Color>(),
    /** Quem aceitou o convite; so em partida online. */
    opponentId: uuid('opponent_id').references(() => players.id, {
      onDelete: 'set null',
    }),
    inviteCode: text('invite_code'),
    drawOfferedBy: text('draw_offered_by').$type<Color>(),
    rematchGameId: uuid('rematch_game_id').references((): AnyPgColumn => games.id, {
      onDelete: 'set null',
    }),
    /**
     * Preenchidas apenas quando `opponentType = 'engine'` (ADR-013). A
     * coerencia entre essas colunas e `opponentType` e invariante do futuro
     * `game-domain`, nao do schema — por isso nao ha check cruzada aqui.
     */
    engineName: text('engine_name'),
    engineElo: integer('engine_elo'),
    engineLevel: text('engine_level'),
    /** Do cabecalho do PGN importado; null em partida jogada aqui. */
    whiteName: text('white_name'),
    blackName: text('black_name'),
    whiteElo: integer('white_elo'),
    blackElo: integer('black_elo'),
    sourcePgn: text('source_pgn'),
    initialFen: text('initial_fen').notNull().$type<Fen>(),
    /**
     * Cache do FEN corrente (ADR-012) para evitar replay do historico a cada
     * lance. A fonte de verdade permanece em `game_moves`; divergencia entre
     * este cache e o replay e bug, nao estado valido.
     */
    currentFen: text('current_fen').notNull().$type<Fen>(),
    status: text('status').notNull().$type<GameStatus>().default('in_progress'),
    result: text('result').$type<GameOutcome>(),
    resultReason: text('result_reason').$type<GameEndReason>(),
    /**
     * Controle de tempo e relogio (ADR-017), colunas achatadas. Preenchidas
     * so quando a partida tem relogio; `clockRunning: null` com
     * `clockRunningSince: null` e relogio parado, nao ausencia de relogio —
     * quem decide se ha relogio e `timeControl` (null ou nao). A coerencia
     * entre `time_control_*` e `clock_*` e invariante do `game-domain`, nao
     * do schema — mesma justificativa que ja vale para `opponent_type` e as
     * colunas de engine, acima.
     */
    timeControlInitialMs: integer('time_control_initial_ms'),
    timeControlIncrementMs: integer('time_control_increment_ms'),
    clockWhiteMs: integer('clock_white_ms'),
    clockBlackMs: integer('clock_black_ms'),
    clockRunning: text('clock_running').$type<Color>(),
    clockRunningSince: timestamp('clock_running_since', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('games_player_id_idx').on(table.playerId),
    index('games_opponent_id_idx').on(table.opponentId),
    uniqueIndex('games_invite_code_idx').on(table.inviteCode),
    check(
      'games_opponent_type_check',
      sql`${table.opponentType} in ('human', 'engine', 'online')`,
    ),
    check('games_draw_offered_by_check', sql`${table.drawOfferedBy} in ('w', 'b')`),
    check('games_player_color_check', sql`${table.playerColor} in ('w', 'b')`),
    check(
      'games_status_check',
      sql`${table.status} in ('waiting', 'in_progress', 'finished', 'abandoned')`,
    ),
    check('games_result_check', sql`${table.result} in ('1-0', '0-1', '1/2-1/2')`),
    check(
      'games_result_reason_check',
      sql`${table.resultReason} in ('checkmate', 'stalemate', 'insufficient_material', 'threefold_repetition', 'fifty_move_rule', 'timeout', 'resignation', 'agreement', 'abandonment')`,
    ),
    check('games_time_control_initial_ms_check', sql`${table.timeControlInitialMs} > 0`),
    check(
      'games_time_control_increment_ms_check',
      sql`${table.timeControlIncrementMs} >= 0`,
    ),
    check('games_clock_running_check', sql`${table.clockRunning} in ('w', 'b')`),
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
    /** Tempo que sobrou para quem fez o lance, com incremento somado. Null em partida sem relogio. */
    clockRemainingMs: integer('clock_remaining_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('game_moves_game_id_ply_idx').on(table.gameId, table.ply),
    index('game_moves_game_id_idx').on(table.gameId),
    check('game_moves_ply_check', sql`${table.ply} > 0`),
    check('game_moves_clock_remaining_ms_check', sql`${table.clockRemainingMs} >= 0`),
  ],
);

/**
 * Analise do review feita no navegador (ADR-044), uma por jogador (ADR-052).
 * JSON opaco para o banco: quem define e valida o formato e a API.
 */
export const gameAnalyses = pgTable(
  'game_analyses',
  {
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    positions: jsonb('positions').notNull(),
    /** Resumo por lado; null enquanto a analise nao cobre a partida toda. */
    accuracy: jsonb('accuracy').$type<AnalysisAccuracy>(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.playerId] })],
);

export type Player = typeof players.$inferSelect;
export type NewPlayer = typeof players.$inferInsert;

export type Game = typeof games.$inferSelect;
export type NewGame = typeof games.$inferInsert;

export type GameMove = typeof gameMoves.$inferSelect;
export type NewGameMove = typeof gameMoves.$inferInsert;
