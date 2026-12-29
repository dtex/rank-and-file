-- What the chess engine made of each game: one evaluation per position. A player's mistakes are
-- worked out from these when asked for, so changing how mistakes are sorted needs no engine time.
create table game_analysis (
  user_id uuid not null,
  uuid text not null,
  -- Which engine and depth read the game (ANALYSIS_VERSION). An older row is read again.
  version int not null,
  -- How many plies the game held when it was read. A game stored again with more is read again.
  plies int not null,
  -- One entry per position: [centipawns for White, moves to mate or null, the engine's move, the line it expects],
  -- or null where the game ended.
  evals jsonb not null,
  analysed_at timestamptz not null default now(),
  primary key (user_id, uuid),
  foreign key (user_id, uuid) references games (user_id, uuid) on delete cascade
);
